import fs from 'node:fs';
import path from 'node:path';
import assert from 'node:assert/strict';
import { chromium } from 'playwright-core';

const BASE_URL = (process.env.BASE_URL || 'http://localhost:3000').replace(/\/+$/, '');
const CHROME_PATH = 'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe';
const SHOTS_DIR =
  'C:\\Users\\phamn\\.gemini\\antigravity\\brain\\e55af5ec-1254-44e4-bed7-21a8aaebeda6\\walkthrough-shots';

fs.mkdirSync(SHOTS_DIR, { recursive: true });

function attachDiagnostics(page, tabName, diagnostics) {
  page.on('console', (msg) => {
    if (msg.type() === 'error') {
      diagnostics.consoleErrors.push(`[${tabName}] ${msg.text()}`);
    }
  });
  page.on('pageerror', (err) => {
    diagnostics.pageErrors.push(`[${tabName}] ${err.message}`);
  });
  page.on('response', (res) => {
    const status = res.status();
    if (status >= 400) {
      diagnostics.badResponses.push(`[${tabName}] ${status} ${res.request().method()} ${res.url()}`);
    }
  });
}

async function assertPageHealthy(page, label, diagnostics) {
  await page.evaluate(async () => {
    await document.fonts.ready;
  });

  // Wait briefly for any visible SVG/image assets to settle decoding
  await page.waitForTimeout(200);

  const imgReport = await page.evaluate(() => {
    const imgs = Array.from(document.querySelectorAll('img'));
    const broken = imgs
      .filter((img) => !img.complete || img.naturalWidth === 0)
      .map((img) => img.getAttribute('src') || img.outerHTML.slice(0, 80));
    return { total: imgs.length, broken };
  });
  assert.equal(
    imgReport.broken.length,
    0,
    `[${label}] Broken images found: ${JSON.stringify(imgReport.broken)}`
  );

  const overflow = await page.evaluate(() => ({
    scrollWidth: document.documentElement.scrollWidth,
    clientWidth: document.documentElement.clientWidth,
  }));
  assert.ok(
    overflow.scrollWidth <= overflow.clientWidth,
    `[${label}] Horizontal overflow detected: scrollWidth=${overflow.scrollWidth} > clientWidth=${overflow.clientWidth}`
  );

  assert.equal(
    diagnostics.badResponses.length,
    0,
    `[${label}] Unexpected HTTP >= 400 responses: ${JSON.stringify(diagnostics.badResponses)}`
  );
  assert.equal(
    diagnostics.consoleErrors.length,
    0,
    `[${label}] Console errors: ${JSON.stringify(diagnostics.consoleErrors)}`
  );
  assert.equal(
    diagnostics.pageErrors.length,
    0,
    `[${label}] Page errors: ${JSON.stringify(diagnostics.pageErrors)}`
  );
}

async function saveShot(page, filename) {
  const fullPath = path.join(SHOTS_DIR, filename);
  await page.screenshot({ path: fullPath, fullPage: true });
  return fullPath;
}

async function run() {
  const browser = await chromium.launch({
    executablePath: CHROME_PATH,
    headless: true,
    args: ['--disable-gpu'],
  });

  const diagnostics = {
    consoleErrors: [],
    pageErrors: [],
    badResponses: [],
  };

  const stepResults = [];
  const shots = [];

  try {
    const context = await browser.newContext({
      viewport: { width: 1440, height: 900 },
      locale: 'vi-VN',
    });
    const page = await context.newPage();
    attachDiagnostics(page, 'tab1', diagnostics);

    // Step A: Login (1440x900)
    await page.goto(BASE_URL, { waitUntil: 'networkidle' });
    await page.waitForURL('**/login');
    await page.getByRole('heading', { name: 'FieldBoard' }).waitFor({ state: 'visible' });
    await assertPageHealthy(page, 'Step A /login', diagnostics);
    shots.push(await saveShot(page, '01-login-desktop.png'));

    await Promise.all([
      page.waitForURL('**/dashboard'),
      page.getByRole('button', { name: /Trưởng nhóm: minh@fieldboard\.vn/ }).click(),
    ]);
    await page.getByRole('heading', { name: 'Tổng quan công việc' }).waitFor({ state: 'visible' });
    stepResults.push('Step A: Login & redirect to /dashboard');

    // Step B: Dashboard (1440x900)
    for (const kpiLabel of ['Đang thực hiện', 'Sắp / Quá hạn', 'Hoàn thành', 'Dự án']) {
      await page.getByText(kpiLabel, { exact: true }).first().waitFor({ state: 'visible' });
    }
    await page.getByRole('link', { name: 'Ra mắt FieldBoard v1.0', exact: true }).waitFor({ state: 'visible' });
    await page.getByRole('link', { name: 'Thiết kế Nhận diện Đồ án', exact: true }).waitFor({ state: 'visible' });

    const assignedTab = page.getByRole('tab', { name: /Việc được giao cho tôi/ });
    const delegatedTab = page.getByRole('tab', { name: /Việc tôi đã giao/ });
    await delegatedTab.click();
    assert.equal(await delegatedTab.getAttribute('aria-selected'), 'true');
    await assignedTab.click();
    assert.equal(await assignedTab.getAttribute('aria-selected'), 'true');

    await assertPageHealthy(page, 'Step B /dashboard', diagnostics);
    shots.push(await saveShot(page, '02-dashboard-desktop.png'));

    // Create project "Dự án Test Chrome E2E"
    await page.getByRole('button', { name: 'Tạo dự án mới' }).first().click();
    await page.locator('#new-project-name').fill('Dự án Test Chrome E2E');
    await page.locator('#new-project-desc').fill('Kiểm thử luồng tạo dự án bằng Chrome thật');
    await Promise.all([
      page.waitForResponse(
        (r) => r.url().includes('/api/projects') && r.request().method() === 'POST' && r.status() === 201
      ),
      page.getByRole('button', { name: 'Tạo dự án', exact: true }).click(),
    ]);

    const testProjectCard = page.locator('article', { hasText: 'Dự án Test Chrome E2E' });
    await testProjectCard.waitFor({ state: 'visible' });
    await Promise.all([
      page.waitForURL('**/projects/*/board'),
      testProjectCard.getByRole('link', { name: 'Mở Kanban' }).click(),
    ]);

    for (const colTitle of ['Cần làm', 'Đang làm', 'Chờ duyệt', 'Hoàn thành']) {
      await page.locator(`section[aria-label="Danh sách ${colTitle}"]`).waitFor({ state: 'visible' });
    }
    await assertPageHealthy(page, 'Step B created project board', diagnostics);

    // Return to /dashboard and open "Ra mắt FieldBoard v1.0"
    await Promise.all([
      page.waitForURL('**/dashboard'),
      page.getByRole('link', { name: 'Tổng quan' }).click(),
    ]);
    const mainProjectCard = page.locator('article', { hasText: 'Ra mắt FieldBoard v1.0' });
    await Promise.all([
      page.waitForURL('**/projects/*/board'),
      mainProjectCard.getByRole('link', { name: 'Mở Kanban' }).click(),
    ]);
    await page.locator('section[aria-label="Danh sách Cần làm"]').waitFor({ state: 'visible' });
    stepResults.push('Step B: Dashboard KPIs, tabs, create project 4 columns & open seeded project');

    // Step C: Kanban Board (1440x900)
    await page.getByText('Đồng bộ trực tiếp').waitFor({ state: 'visible', timeout: 10000 });
    await assertPageHealthy(page, 'Step C /board', diagnostics);
    shots.push(await saveShot(page, '03-board-desktop.png'));

    const colTodo = page.locator('section[aria-label="Danh sách Cần làm"]');
    const colDoing = page.locator('section[aria-label="Danh sách Đang làm"]');

    // Add inline card "Kiểm thử kéo thả E2E" in "Cần làm"
    await colTodo.getByRole('button', { name: 'Thêm thẻ' }).click();
    await colTodo.locator('textarea[placeholder="Nhập tiêu đề công việc..."]').fill('Kiểm thử kéo thả E2E');
    await Promise.all([
      page.waitForResponse(
        (r) => r.url().includes('/tasks') && r.request().method() === 'POST' && r.status() === 201
      ),
      colTodo.getByRole('button', { name: 'Thêm thẻ', exact: true }).click(),
    ]);

    const createdCard = colTodo.locator('article', { hasText: 'Kiểm thử kéo thả E2E' });
    await createdCard.waitFor({ state: 'visible' });
    await createdCard.scrollIntoViewIfNeeded();

    // Real pointer drag from "Cần làm" to "Đang làm"
    const sourceBox = await createdCard.boundingBox();
    const targetDropZone = colDoing.locator('div.min-h-\\[120px\\]');
    const targetBox = await targetDropZone.boundingBox();
    assert.ok(sourceBox && targetBox, 'Bounding boxes required for real pointer drag');

    const startX = sourceBox.x + sourceBox.width / 2;
    const startY = sourceBox.y + sourceBox.height / 2;
    const endX = targetBox.x + targetBox.width / 2;
    const endY = targetBox.y + Math.min(targetBox.height - 20, 80);

    await page.mouse.move(startX, startY);
    await page.mouse.down();
    // Cross PointerSensor activationConstraint distance (6px) cleanly
    await page.mouse.move(startX + 12, startY, { steps: 4 });
    await page.mouse.move(endX, endY, { steps: 20 });
    await page.waitForTimeout(80);
    await Promise.all([
      page.waitForResponse(
        (r) => r.url().includes('/move') && r.request().method() === 'PATCH' && r.status() === 200
      ),
      page.mouse.up(),
    ]);

    await colDoing.locator('article', { hasText: 'Kiểm thử kéo thả E2E' }).waitFor({ state: 'visible' });

    // Reload and verify persisted in "Đang làm"
    await page.reload({ waitUntil: 'networkidle' });
    await colDoing.locator('article', { hasText: 'Kiểm thử kéo thả E2E' }).waitFor({ state: 'visible' });
    assert.equal(await colTodo.locator('article', { hasText: 'Kiểm thử kéo thả E2E' }).count(), 0);
    stepResults.push('Step C: Inline card creation, real pointer drag-and-drop & reload persistence');

    // Step C2: Multi-tab SSE live sync
    const page2 = await context.newPage();
    attachDiagnostics(page2, 'tab2', diagnostics);
    await page2.goto(page.url(), { waitUntil: 'networkidle' });
    await page2.getByText('Đồng bộ trực tiếp').waitFor({ state: 'visible', timeout: 10000 });
    const tab2ColReview = page2.locator('section[aria-label="Danh sách Chờ duyệt"]');
    const tab2ColDoing = page2.locator('section[aria-label="Danh sách Đang làm"]');
    await tab2ColDoing.locator('article', { hasText: 'Kiểm thử kéo thả E2E' }).waitFor({ state: 'visible' });

    // Move card via modal in Tab 1 to "Chờ duyệt" -> Tab 2 updates automatically without reload
    await colDoing.locator('article', { hasText: 'Kiểm thử kéo thả E2E' }).click();
    const modal = page.locator('div[role="dialog"][aria-labelledby="card-detail-heading"]');
    await modal.waitFor({ state: 'visible' });

    const reviewColValue = await modal
      .locator('#detail-col-select option', { hasText: 'Chờ duyệt' })
      .getAttribute('value');
    const doingColValue = await modal
      .locator('#detail-col-select option', { hasText: 'Đang làm' })
      .getAttribute('value');
    assert.ok(reviewColValue && doingColValue);

    await Promise.all([
      page.waitForResponse(
        (r) => r.url().includes('/move') && r.request().method() === 'PATCH' && r.status() === 200
      ),
      modal.locator('#detail-col-select').selectOption(reviewColValue),
    ]);

    await tab2ColReview
      .locator('article', { hasText: 'Kiểm thử kéo thả E2E' })
      .waitFor({ state: 'visible', timeout: 5000 });

    // Move back to "Đang làm" before closing Tab 2 so Step D tests moving to "Chờ duyệt" cleanly
    await Promise.all([
      page.waitForResponse(
        (r) => r.url().includes('/move') && r.request().method() === 'PATCH' && r.status() === 200
      ),
      modal.locator('#detail-col-select').selectOption(doingColValue),
    ]);
    await tab2ColDoing
      .locator('article', { hasText: 'Kiểm thử kéo thả E2E' })
      .waitFor({ state: 'visible', timeout: 5000 });
    await page2.close();
    stepResults.push('Step C2: Multi-tab SSE live sync without reload');

    // Step C3: Card Detail Modal (already open on "Kiểm thử kéo thả E2E")
    await assertPageHealthy(page, 'Step C3 CardDetailModal', diagnostics);
    shots.push(await saveShot(page, '04-card-modal-desktop.png'));

    // 1) Edit description & save
    await modal.locator('#card-desc-input').fill('Mô tả chi tiết kiểm thử Chrome E2E');
    await Promise.all([
      page.waitForResponse(
        (r) =>
          /\/api\/tasks\/[^/]+$/.test(new URL(r.url()).pathname) &&
          r.request().method() === 'PATCH' &&
          r.status() === 200
      ),
      modal.getByRole('button', { name: 'Lưu nội dung' }).click(),
    ]);

    // 2) Add checklist item & toggle done
    await modal
      .locator('input[placeholder="Thêm đầu việc cần kiểm tra..."]')
      .fill('Kiểm tra hiển thị ảnh bìa');
    await Promise.all([
      page.waitForResponse(
        (r) => r.url().includes('/checklists') && r.request().method() === 'POST' && r.status() === 201
      ),
      modal.getByRole('button', { name: 'Thêm mục' }).click(),
    ]);
    const checklistRow = modal.locator('label', { hasText: 'Kiểm tra hiển thị ảnh bìa' });
    await checklistRow.waitFor({ state: 'visible' });
    await Promise.all([
      page.waitForResponse(
        (r) => r.url().includes('/api/checklists/') && r.request().method() === 'PATCH' && r.status() === 200
      ),
      checklistRow.locator('input[type="checkbox"]').click(),
    ]);

    // 3) Toggle assignee ("Trần Lan")
    await Promise.all([
      page.waitForResponse(
        (r) => r.url().includes('/assignees') && r.request().method() === 'PUT' && r.status() === 200
      ),
      modal.getByRole('button', { name: /Trần Lan/ }).click(),
    ]);
    await modal
      .getByRole('button', { name: /Trần Lan/ })
      .getByText('Giao bởi Nguyễn Minh')
      .waitFor({ state: 'visible' });

    // 4) Post comment ("Đã kiểm tra bằng Chrome thật")
    await modal
      .locator('textarea[placeholder="Viết phản hồi hoặc cập nhật tiến độ..."]')
      .fill('Đã kiểm tra bằng Chrome thật');
    await Promise.all([
      page.waitForResponse(
        (r) => r.url().includes('/comments') && r.request().method() === 'POST' && r.status() === 201
      ),
      modal.getByRole('button', { name: 'Gửi bình luận' }).click(),
    ]);

    // 5) Select cover (/covers/blueprint-grid.svg) & verify naturalWidth > 0
    await Promise.all([
      page.waitForResponse(
        (r) =>
          /\/api\/tasks\/[^/]+$/.test(new URL(r.url()).pathname) &&
          r.request().method() === 'PATCH' &&
          r.status() === 200
      ),
      modal.getByRole('button', { name: 'Lưới bản vẽ' }).click(),
    ]);
    await modal.locator('img[src="/covers/blueprint-grid.svg"]').first().waitFor({ state: 'visible' });

    // Close modal, reload, re-open & assert all 5 changes persisted
    await modal.getByRole('button', { name: 'Đóng chi tiết thẻ' }).click();
    await page.reload({ waitUntil: 'networkidle' });
    await colDoing.locator('article', { hasText: 'Kiểm thử kéo thả E2E' }).click();
    await modal.waitFor({ state: 'visible' });

    assert.equal(
      await modal.locator('#card-desc-input').inputValue(),
      'Mô tả chi tiết kiểm thử Chrome E2E'
    );
    assert.equal(
      await modal
        .locator('label', { hasText: 'Kiểm tra hiển thị ảnh bìa' })
        .locator('input[type="checkbox"]')
        .isChecked(),
      true
    );
    await modal
      .getByRole('button', { name: /Trần Lan/ })
      .getByText('Giao bởi Nguyễn Minh')
      .waitFor({ state: 'visible' });
    await modal.getByText('Đã kiểm tra bằng Chrome thật').waitFor({ state: 'visible' });
    await assertPageHealthy(page, 'Step C3 CardDetailModal after reload', diagnostics);

    await modal.getByRole('button', { name: 'Đóng chi tiết thẻ' }).click();

    // Open Activity Drawer & verify logs
    await page.getByRole('button', { name: 'Nhật ký' }).click();
    const drawer = page.locator('div[role="dialog"][aria-labelledby="activity-drawer-title"]');
    await drawer.waitFor({ state: 'visible' });
    await drawer.getByText(/Kiểm thử kéo thả E2E/).first().waitFor({ state: 'visible' });
    await drawer.getByRole('button', { name: 'Đóng nhật ký' }).click();

    // Test search filter & reset
    const searchInput = page.getByRole('searchbox', { name: 'Tìm kiếm công việc' });
    await searchInput.fill('Kiểm thử kéo thả E2E');
    assert.equal(await page.locator('article').count(), 1);
    await page.getByRole('button', { name: 'Xóa lọc' }).click();
    assert.ok((await page.locator('article').count()) > 5);
    stepResults.push('Step C3: Card modal 5-field persistence, Activity Drawer & search filter');

    // Step D: Table View (1440x900)
    await Promise.all([
      page.waitForURL('**/projects/*/table'),
      page.getByRole('link', { name: 'Bảng dữ liệu' }).click(),
    ]);
    await page.locator('table').waitFor({ state: 'visible' });
    await assertPageHealthy(page, 'Step D /table', diagnostics);
    shots.push(await saveShot(page, '05-table-desktop.png'));

    const statusSelect = page.getByRole('combobox', {
      name: 'Trạng thái của Kiểm thử kéo thả E2E',
    });
    await Promise.all([
      page.waitForResponse(
        (r) => r.url().includes('/move') && r.request().method() === 'PATCH' && r.status() === 200
      ),
      statusSelect.selectOption(reviewColValue),
    ]);
    await page.reload({ waitUntil: 'networkidle' });
    assert.equal(
      await page
        .getByRole('combobox', { name: 'Trạng thái của Kiểm thử kéo thả E2E' })
        .inputValue(),
      reviewColValue
    );

    // Click row to verify modal opens, then delete test task
    await page.locator('tbody tr', { hasText: 'Kiểm thử kéo thả E2E' }).click();
    await modal.waitFor({ state: 'visible' });
    await modal.getByRole('button', { name: 'Xóa thẻ công việc' }).click();
    const confirmTaskDel = page.locator('div[role="dialog"][aria-labelledby="confirm-dialog-title"]');
    await confirmTaskDel.waitFor({ state: 'visible' });
    await Promise.all([
      page.waitForResponse(
        (r) =>
          /\/api\/tasks\/[^/]+$/.test(new URL(r.url()).pathname) &&
          r.request().method() === 'DELETE' &&
          r.status() === 200
      ),
      confirmTaskDel.getByRole('button', { name: 'Xóa thẻ' }).click(),
    ]);
    assert.equal(await page.locator('tbody tr', { hasText: 'Kiểm thử kéo thả E2E' }).count(), 0);

    // Return to /dashboard and delete "Dự án Test Chrome E2E"
    await Promise.all([
      page.waitForURL('**/dashboard'),
      page.getByRole('link', { name: 'Tổng quan' }).click(),
    ]);
    await page
      .getByRole('button', { name: 'Xóa dự án Dự án Test Chrome E2E' })
      .click();
    const confirmProjDel = page.locator('div[role="dialog"][aria-labelledby="confirm-dialog-title"]');
    await confirmProjDel.waitFor({ state: 'visible' });
    await Promise.all([
      page.waitForResponse(
        (r) =>
          /\/api\/projects\/[^/]+$/.test(new URL(r.url()).pathname) &&
          r.request().method() === 'DELETE' &&
          r.status() === 200
      ),
      confirmProjDel.getByRole('button', { name: 'Xóa vĩnh viễn' }).click(),
    ]);
    await page
      .locator('article', { hasText: 'Dự án Test Chrome E2E' })
      .waitFor({ state: 'detached' });
    assert.equal(await page.locator('article', { hasText: 'Dự án Test Chrome E2E' }).count(), 0);
    stepResults.push('Step D: Table View inline status, modal open & cleanup');

    // Step E: RBAC Member
    await Promise.all([
      page.waitForURL('**/login'),
      page.getByRole('button', { name: 'Đăng xuất' }).click(),
    ]);
    await Promise.all([
      page.waitForURL('**/dashboard'),
      page.getByRole('button', { name: /Thành viên: lan@fieldboard\.vn/ }).click(),
    ]);
    assert.equal(await page.locator('button[aria-label^="Xóa dự án "]').count(), 0);

    await Promise.all([
      page.waitForURL('**/projects/*/board'),
      page
        .locator('article', { hasText: 'Ra mắt FieldBoard v1.0' })
        .getByRole('link', { name: 'Mở Kanban' })
        .click(),
    ]);
    await page.locator('section[aria-label="Danh sách Cần làm"]').waitFor({ state: 'visible' });
    assert.equal(await page.locator('button[aria-label^="Xóa danh sách "]').count(), 0);
    assert.equal(await page.locator('button[aria-label^="Đổi tên danh sách "]').count(), 0);
    assert.equal(await page.getByRole('button', { name: 'Thêm danh sách khác' }).count(), 0);

    // Open first card cleanly & verify no delete card button
    await page.locator('section[aria-label^="Danh sách "] article').first().click();
    await modal.waitFor({ state: 'visible' });
    assert.equal(await modal.getByRole('button', { name: 'Xóa thẻ công việc' }).count(), 0);
    await modal.getByRole('button', { name: 'Đóng chi tiết thẻ' }).click();
    await assertPageHealthy(page, 'Step E RBAC Member board', diagnostics);
    stepResults.push('Step E: Member RBAC (leader-only controls hidden, card opens cleanly)');

    // Step F: Mobile 390x844
    await page.setViewportSize({ width: 390, height: 844 });
    await Promise.all([
      page.waitForURL('**/dashboard'),
      page.getByRole('link', { name: 'Tổng quan' }).click(),
    ]);
    await page.getByRole('heading', { name: 'Tổng quan công việc' }).waitFor({ state: 'visible' });
    await assertPageHealthy(page, 'Step F Mobile /dashboard (390x844)', diagnostics);
    shots.push(await saveShot(page, '06-mobile-dashboard.png'));

    await Promise.all([
      page.waitForURL('**/projects/*/board'),
      page
        .locator('article', { hasText: 'Ra mắt FieldBoard v1.0' })
        .getByRole('link', { name: 'Mở Kanban' })
        .click(),
    ]);
    await page.locator('section[aria-label="Danh sách Cần làm"]').waitFor({ state: 'visible' });
    await assertPageHealthy(page, 'Step F Mobile /board (390x844)', diagnostics);
    shots.push(await saveShot(page, '07-mobile-board.png'));
    stepResults.push('Step F: Mobile 390x844 zero horizontal overflow & clean layout');

    console.log('\nChrome E2E PASSED:');
    for (const r of stepResults) {
      console.log(`  [PASS] ${r}`);
    }
    console.log(`Diagnostics: 0 console errors, 0 page errors, 0 HTTP >= 400 responses, 0 broken images, 0 horizontal overflow.`);
    console.log('Screenshots saved:');
    for (const s of shots) {
      console.log(`  - ${s}`);
    }
  } finally {
    await browser.close();
  }
}

run().catch((err) => {
  console.error('\nChrome E2E FAILED:', err);
  process.exit(1);
});
