import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';
import assert from 'node:assert/strict';
import { chromium } from 'playwright-core';
import { Pool } from 'pg';

const BASE_URL = (process.env.BASE_URL || 'https://fieldboard-studio.vercel.app').replace(/\/+$/, '');
const CHROME_PATH = 'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe';
const SHOTS_DIR =
  'C:\\Users\\phamn\\.gemini\\antigravity\\brain\\e55af5ec-1254-44e4-bed7-21a8aaebeda6\\prod-shots';

fs.mkdirSync(SHOTS_DIR, { recursive: true });

function loadDatabaseUrl() {
  if (process.env.DATABASE_URL) return process.env.DATABASE_URL;
  const envPath = path.resolve(process.cwd(), '.env.local');
  if (!fs.existsSync(envPath)) {
    throw new Error('Missing .env.local and DATABASE_URL env var for Neon cleanup');
  }
  const raw = fs.readFileSync(envPath, 'utf8');
  for (const line of raw.split(/\r?\n/)) {
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith('#')) continue;
    const eq = trimmed.indexOf('=');
    if (eq === -1) continue;
    const key = trimmed.slice(0, eq).trim();
    if (key !== 'DATABASE_URL') continue;
    let val = trimmed.slice(eq + 1).trim();
    if (
      (val.startsWith('"') && val.endsWith('"')) ||
      (val.startsWith("'") && val.endsWith("'"))
    ) {
      val = val.slice(1, -1);
    }
    return val;
  }
  throw new Error('DATABASE_URL not found in .env.local');
}

function crc32(buf) {
  let c = 0xffffffff;
  for (let i = 0; i < buf.length; i++) {
    c ^= buf[i];
    for (let k = 0; k < 8; k++) {
      c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    }
  }
  return (c ^ 0xffffffff) >>> 0;
}

function pngChunk(type, data) {
  const typeBuf = Buffer.from(type, 'ascii');
  const lenBuf = Buffer.alloc(4);
  lenBuf.writeUInt32BE(data.length, 0);
  const crcBuf = Buffer.alloc(4);
  const combined = Buffer.concat([typeBuf, data]);
  crcBuf.writeUInt32BE(crc32(combined), 0);
  return Buffer.concat([lenBuf, combined, crcBuf]);
}

function createSolidPngBuffer(width = 96, height = 54, rgba = [217, 78, 40, 255]) {
  const signature = Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]);

  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(width, 0);
  ihdr.writeUInt32BE(height, 4);
  ihdr[8] = 8; // bit depth
  ihdr[9] = 6; // RGBA
  ihdr[10] = 0;
  ihdr[11] = 0;
  ihdr[12] = 0;

  const stride = 1 + width * 4;
  const raw = Buffer.alloc(stride * height);
  for (let y = 0; y < height; y++) {
    const rowStart = y * stride;
    raw[rowStart] = 0; // filter None
    for (let x = 0; x < width; x++) {
      const px = rowStart + 1 + x * 4;
      const border = x < 3 || y < 3 || x >= width - 3 || y >= height - 3;
      if (border) {
        raw[px] = 24;
        raw[px + 1] = 24;
        raw[px + 2] = 27;
        raw[px + 3] = 255;
      } else {
        raw[px] = rgba[0];
        raw[px + 1] = rgba[1];
        raw[px + 2] = rgba[2];
        raw[px + 3] = rgba[3];
      }
    }
  }

  const compressed = zlib.deflateSync(raw);
  return Buffer.concat([
    signature,
    pngChunk('IHDR', ihdr),
    pngChunk('IDAT', compressed),
    pngChunk('IEND', Buffer.alloc(0)),
  ]);
}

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

  // Wait for visible/mounted images over WAN to finish decoding (up to 20s)
  await page
    .waitForFunction(
      () => Array.from(document.querySelectorAll('img')).every((img) => img.complete && img.naturalWidth > 0),
      null,
      { timeout: 20000 }
    )
    .catch(() => null);
  await page.waitForTimeout(150);

  const imgReport = await page.evaluate(() => {
    const imgs = Array.from(document.querySelectorAll('img'));
    const broken = imgs
      .filter((img) => !img.complete || img.naturalWidth === 0)
      .map((img) => img.getAttribute('src')?.slice(0, 80) || img.outerHTML.slice(0, 80));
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
    `[${label}] Horizontal overflow: scrollWidth=${overflow.scrollWidth} > clientWidth=${overflow.clientWidth}`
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

async function cleanupNeonTestData(pool, { qaEmail, pendingEmail, inviteTokens, testStartIso }) {
  const client = await pool.connect();
  try {
    await client.query('BEGIN');

    const userRes = await client.query(
      `SELECT id FROM public.users
       WHERE LOWER(email) = $1 OR LOWER(email) LIKE 'qa.test.%@gmail.com'`,
      [qaEmail.toLowerCase()]
    );
    const qaUserIds = userRes.rows.map((r) => r.id);

    if (qaUserIds.length > 0) {
      await client.query('DELETE FROM public.projects WHERE owner_id = ANY($1::text[])', [
        qaUserIds,
      ]);
      await client.query(
        'DELETE FROM public.notifications WHERE user_id = ANY($1::text[]) OR actor_id = ANY($1::text[])',
        [qaUserIds]
      );
      await client.query('DELETE FROM public.activity_logs WHERE actor_id = ANY($1::text[])', [
        qaUserIds,
      ]);
      await client.query('DELETE FROM public.users WHERE id = ANY($1::text[])', [qaUserIds]);
    }

    await client.query(
      `DELETE FROM public.project_invites
       WHERE LOWER(email) = $1
          OR LOWER(email) LIKE 'pending.%@gmail.com'
          OR created_at >= $2`,
      [pendingEmail.toLowerCase(), testStartIso]
    );
    if (inviteTokens.length > 0) {
      await client.query('DELETE FROM public.project_invites WHERE token = ANY($1::text[])', [
        inviteTokens,
      ]);
    }

    await client.query(
      `DELETE FROM public.tasks WHERE title LIKE 'Thẻ kiểm thử Production%'`
    );
    await client.query(
      `DELETE FROM public.activity_logs
       WHERE metadata::text LIKE '%Thẻ kiểm thử Production%'
          OR metadata::text LIKE '%qa.test.%@gmail.com%'
          OR metadata::text LIKE '%pending.%@gmail.com%'
          OR metadata::text LIKE $1
          OR metadata::text LIKE $2`,
      [`%${qaEmail}%`, `%${pendingEmail}%`]
    );

    await client.query('COMMIT');
    return { cleanedUserIds: qaUserIds };
  } catch (err) {
    await client.query('ROLLBACK');
    throw err;
  } finally {
    client.release();
  }
}

async function run() {
  const testStartIso = new Date().toISOString();
  const ts = Date.now();
  const qaEmail = `qa.test.${ts}@gmail.com`;
  const qaName = 'Người dùng Gmail Thử nghiệm';
  const pendingEmail = `pending.${ts}@gmail.com`;
  const inviteTokens = [];

  const pool = new Pool({
    connectionString: loadDatabaseUrl(),
    ssl: { rejectUnauthorized: false },
    max: 3,
  });

  const browser = await chromium.launch({
    executablePath: CHROME_PATH,
    headless: true,
    args: ['--disable-gpu', '--disable-quic', '--disable-http2'],
  });

  const diagnostics = {
    consoleErrors: [],
    pageErrors: [],
    badResponses: [],
  };

  const stepResults = [];
  const shots = [];
  let oauthProbeResult = null;

  try {
    // =========================================================================
    // Scenario 1: /login & Google OAuth Probe (1440x900)
    // =========================================================================
    const context = await browser.newContext({
      viewport: { width: 1440, height: 900 },
      locale: 'vi-VN',
      permissions: ['clipboard-read', 'clipboard-write'],
    });
    const page = await context.newPage();
    attachDiagnostics(page, 'main', diagnostics);

    await page.goto(BASE_URL, { waitUntil: 'networkidle' });
    await page.waitForURL('**/login');
    await page.getByRole('heading', { name: 'FieldBoard' }).waitFor({ state: 'visible' });
    const googleBtn = page.getByRole('button', { name: /Tiếp tục với Google \(Gmail\)/ });
    await googleBtn.waitFor({ state: 'visible' });
    await assertPageHealthy(page, 'Scenario 1 /login', diagnostics);
    shots.push(await saveShot(page, '01-prod-login.png'));

    // Fresh isolated probe context for Google OAuth
    const probeContext = await browser.newContext({
      viewport: { width: 1440, height: 900 },
      locale: 'vi-VN',
    });
    const probePage = await probeContext.newPage();
    let socialStatus = null;
    let socialBody = null;
    let socialLocation = null;

    probePage.on('response', async (res) => {
      const u = res.url();
      if (u.includes('/api/auth/sign-in/social')) {
        socialStatus = res.status();
        socialLocation = res.headers()['location'] || null;
        try {
          socialBody = await res.text();
        } catch {
          socialBody = '<unreadable>';
        }
      }
    });

    await probePage.goto(`${BASE_URL}/login`, { waitUntil: 'networkidle' });
    await Promise.all([
      probePage.waitForResponse((r) => r.url().includes('/api/auth/sign-in/social')),
      probePage.getByRole('button', { name: /Tiếp tục với Google \(Gmail\)/ }).click(),
    ]);

    // Give browser time to follow any redirect or render any error banner
    await Promise.race([
      probePage.waitForURL((url) => !url.href.startsWith(BASE_URL), { timeout: 6000 }).catch(() => null),
      probePage.locator('section [role="alert"]').waitFor({ state: 'visible', timeout: 6000 }).catch(() => null),
      probePage.waitForTimeout(4000),
    ]);

    const probeAlertText = await probePage
      .locator('section [role="alert"]')
      .first()
      .textContent()
      .catch(() => null);

    oauthProbeResult = {
      status: socialStatus,
      locationHeader: socialLocation,
      body: socialBody ? socialBody.slice(0, 500) : null,
      finalUrl: probePage.url(),
      alertText: probeAlertText?.trim() || null,
    };
    await probeContext.close();

    stepResults.push(
      `Scenario 1 (/login & OAuth Probe): Google button visible; POST /api/auth/sign-in/social -> HTTP ${oauthProbeResult.status}, finalUrl=${oauthProbeResult.finalUrl}`
    );

    // =========================================================================
    // Scenario 2: New Gmail Registration + Neon Postgres Persistence
    // =========================================================================
    await page.getByRole('tab', { name: 'Đăng ký tài khoản' }).click();
    await page.locator('#auth-fullname').fill(qaName);
    await page.locator('#auth-email').fill(qaEmail);
    await page.locator('#auth-password').fill('TestPass123!');

    await Promise.all([
      page.waitForResponse(
        (r) => r.url().includes('/api/auth/register') && r.request().method() === 'POST' && r.status() === 201
      ),
      page.waitForURL('**/dashboard'),
      page.getByRole('button', { name: 'Tạo tài khoản mới' }).click(),
    ]);

    const starterProjectName = `Không gian làm việc của ${qaName}`;
    const starterCard = page.locator('article', { hasText: starterProjectName });
    await starterCard.waitFor({ state: 'visible' });

    // Reload to verify Neon Postgres persistence
    await page.reload({ waitUntil: 'networkidle' });
    await starterCard.waitFor({ state: 'visible' });
    await assertPageHealthy(page, 'Scenario 2 /dashboard new user', diagnostics);

    await Promise.all([
      page.waitForURL('**/projects/*/board'),
      starterCard.getByRole('link', { name: 'Mở Kanban' }).click(),
    ]);
    for (const colTitle of ['Cần làm', 'Đang làm', 'Chờ duyệt', 'Hoàn thành']) {
      await page.locator(`section[aria-label="Danh sách ${colTitle}"]`).waitFor({ state: 'visible' });
    }
    await assertPageHealthy(page, 'Scenario 2 starter board', diagnostics);
    stepResults.push(
      `Scenario 2 (Registration + Neon persistence): ${qaEmail} created starter workspace & 4 columns`
    );

    // =========================================================================
    // Scenario 3: Leader Workflow — Dashboard, Notifications, Profile
    // =========================================================================
    await Promise.all([
      page.waitForURL('**/dashboard'),
      page.getByRole('link', { name: 'Tổng quan' }).click(),
    ]);
    await Promise.all([
      page.waitForURL('**/login'),
      page.getByRole('button', { name: 'Đăng xuất' }).click(),
    ]);

    await Promise.all([
      page.waitForURL('**/dashboard'),
      page.getByRole('button', { name: /Trưởng nhóm: minh@fieldboard\.vn/ }).click(),
    ]);
    await page.getByRole('heading', { name: 'Tổng quan công việc' }).waitFor({ state: 'visible' });
    await page
      .locator('article', { hasText: 'Ra mắt FieldBoard v1.0' })
      .waitFor({ state: 'visible' });
    await assertPageHealthy(page, 'Scenario 3 /dashboard leader', diagnostics);
    shots.push(await saveShot(page, '02-prod-dashboard.png'));

    // NotificationBell open & check
    await page.locator('button[aria-label^="Thông báo"]').click();
    const notifDialog = page.locator('div[role="dialog"][aria-label="Hộp thông báo"]');
    await notifDialog.waitFor({ state: 'visible' });
    await assertPageHealthy(page, 'Scenario 3 NotificationBell', diagnostics);
    await page.keyboard.press('Escape');
    await notifDialog.waitFor({ state: 'detached' });

    // Profile update -> reload -> verify -> restore
    await Promise.all([
      page.waitForURL('**/profile'),
      page.locator('a[href="/profile"]').click(),
    ]);
    await page.getByRole('heading', { name: 'Hồ sơ cá nhân' }).waitFor({ state: 'visible' });

    const roleInput = page.locator('#profile-roletitle');
    await roleInput.fill('Trưởng nhóm Studio QA');
    await Promise.all([
      page.waitForResponse(
        (r) => r.url().includes('/api/profile') && r.request().method() === 'PATCH' && r.status() === 200
      ),
      page.getByRole('button', { name: 'Lưu thay đổi hồ sơ' }).click(),
    ]);
    await page.getByText('Đã lưu thông tin hồ sơ cá nhân.').waitFor({ state: 'visible' });

    await page.reload({ waitUntil: 'networkidle' });
    assert.equal(await page.locator('#profile-roletitle').inputValue(), 'Trưởng nhóm Studio QA');

    await page.locator('#profile-roletitle').fill('Trưởng nhóm');
    await Promise.all([
      page.waitForResponse(
        (r) => r.url().includes('/api/profile') && r.request().method() === 'PATCH' && r.status() === 200
      ),
      page.getByRole('button', { name: 'Lưu thay đổi hồ sơ' }).click(),
    ]);
    await page.getByText('Đã lưu thông tin hồ sơ cá nhân.').waitFor({ state: 'visible' });
    await assertPageHealthy(page, 'Scenario 3 /profile', diagnostics);
    shots.push(await saveShot(page, '03-prod-profile.png'));

    await Promise.all([
      page.waitForURL('**/dashboard'),
      page.getByRole('link', { name: 'Quay về Tổng quan' }).click(),
    ]);
    stepResults.push(
      'Scenario 3 (Leader Dashboard, NotificationBell & Profile): persisted roleTitle update & restored cleanly'
    );

    // =========================================================================
    // Scenario 4: Live Kanban Board, DnD, Attachments, Duplicate, Archive/Restore
    // =========================================================================
    const mainProjectCard = page.locator('article', { hasText: 'Ra mắt FieldBoard v1.0' });
    await Promise.all([
      page.waitForURL('**/projects/*/board'),
      mainProjectCard.getByRole('link', { name: 'Mở Kanban' }).click(),
    ]);
    const projectIdMatch = page.url().match(/\/projects\/([^/]+)\/board/);
    assert.ok(projectIdMatch, 'Expected projectId in board URL');
    const mainProjectId = projectIdMatch[1];

    const colTodo = page.locator('section[aria-label="Danh sách Cần làm"]');
    const colDoing = page.locator('section[aria-label="Danh sách Đang làm"]');
    await colTodo.waitFor({ state: 'visible' });
    await assertPageHealthy(page, 'Scenario 4 /board initial', diagnostics);
    shots.push(await saveShot(page, '04-prod-board.png'));

    // Add temporary card "Thẻ kiểm thử Production"
    await colTodo.getByRole('button', { name: 'Thêm thẻ' }).click();
    await colTodo
      .locator('textarea[placeholder="Nhập tiêu đề công việc..."]')
      .fill('Thẻ kiểm thử Production');
    await Promise.all([
      page.waitForResponse(
        (r) => r.url().includes('/tasks') && r.request().method() === 'POST' && r.status() === 201
      ),
      colTodo.getByRole('button', { name: 'Thêm thẻ', exact: true }).click(),
    ]);

    const tempCard = colTodo.locator('article', { hasText: 'Thẻ kiểm thử Production' });
    await tempCard.waitFor({ state: 'visible' });
    await tempCard.scrollIntoViewIfNeeded();

    // Real pointer drag from "Cần làm" -> "Đang làm"
    const srcBox = await tempCard.boundingBox();
    const dropZone = colDoing.locator('div.min-h-\\[120px\\]');
    const dstBox = await dropZone.boundingBox();
    assert.ok(srcBox && dstBox, 'Bounding boxes required for DnD');

    const startX = srcBox.x + srcBox.width / 2;
    const startY = srcBox.y + srcBox.height / 2;
    const endX = dstBox.x + dstBox.width / 2;
    const endY = dstBox.y + Math.min(dstBox.height - 20, 80);

    await page.mouse.move(startX, startY);
    await page.mouse.down();
    await page.mouse.move(startX + 12, startY, { steps: 4 });
    await page.mouse.move(endX, endY, { steps: 20 });
    await page.waitForTimeout(80);
    await Promise.all([
      page.waitForResponse(
        (r) => r.url().includes('/move') && r.request().method() === 'PATCH' && r.status() === 200
      ),
      page.mouse.up(),
    ]);

    await colDoing.locator('article', { hasText: 'Thẻ kiểm thử Production' }).waitFor({ state: 'visible' });

    // Reload & verify persisted in Neon Postgres
    await page.reload({ waitUntil: 'networkidle' });
    await colDoing.locator('article', { hasText: 'Thẻ kiểm thử Production' }).waitFor({ state: 'visible' });
    assert.equal(await colTodo.locator('article', { hasText: 'Thẻ kiểm thử Production' }).count(), 0);

    // Open Card Detail Modal & upload valid PNG attachment
    await colDoing.locator('article', { hasText: 'Thẻ kiểm thử Production' }).click();
    const modal = page.locator('div[role="dialog"][aria-labelledby="card-detail-heading"]');
    await modal.waitFor({ state: 'visible' });

    const pngBuf = createSolidPngBuffer(120, 64, [217, 78, 40, 255]);
    await Promise.all([
      page.waitForResponse(
        (r) => r.url().includes('/attachments') && r.request().method() === 'POST' && r.status() === 201
      ),
      modal.locator('input[type="file"]').setInputFiles({
        name: 'qa-prod-shot.png',
        mimeType: 'image/png',
        buffer: pngBuf,
      }),
    ]);

    const attImg = modal.locator('img[alt="qa-prod-shot.png"]');
    await attImg.waitFor({ state: 'visible' });
    const attImgReady = await attImg.evaluate((el) => el.complete && el.naturalWidth > 0);
    assert.equal(attImgReady, true, 'Attachment PNG thumbnail must have naturalWidth > 0');
    await assertPageHealthy(page, 'Scenario 4 attachment modal', diagnostics);
    shots.push(await saveShot(page, '05-prod-card-attachment.png'));

    // Duplicate card
    await Promise.all([
      page.waitForResponse(
        (r) => r.url().includes('/duplicate') && r.request().method() === 'POST' && r.status() === 201
      ),
      modal.getByRole('button', { name: 'Nhân bản thẻ' }).click(),
    ]);
    await page.waitForFunction(
      () => {
        const el = document.querySelector('#card-detail-heading');
        return el && el.value === 'Thẻ kiểm thử Production (Bản sao)';
      },
      null,
      { timeout: 5000 }
    );

    // Archive cloned card
    await Promise.all([
      page.waitForResponse(
        (r) => r.url().includes('/archive') && r.request().method() === 'PATCH' && r.status() === 200
      ),
      modal.getByRole('button', { name: 'Lưu trữ thẻ' }).click(),
    ]);
    await modal.waitFor({ state: 'detached' });
    assert.equal(
      await colDoing.locator('article', { hasText: 'Thẻ kiểm thử Production (Bản sao)' }).count(),
      0
    );

    // Open Archive Drawer -> Restore cloned card
    await page.getByRole('button', { name: /^Lưu trữ \(/ }).click();
    const archiveDrawer = page.locator('div[role="dialog"][aria-labelledby="archive-drawer-title"]');
    await archiveDrawer.waitFor({ state: 'visible' });
    await archiveDrawer.getByText('Thẻ kiểm thử Production (Bản sao)').waitFor({ state: 'visible' });
    await Promise.all([
      page.waitForResponse(
        (r) => r.url().includes('/archive') && r.request().method() === 'PATCH' && r.status() === 200
      ),
      archiveDrawer.getByRole('button', { name: 'Khôi phục' }).first().click(),
    ]);
    await archiveDrawer.getByRole('button', { name: 'Đóng kho lưu trữ' }).click();
    await colDoing
      .locator('article', { hasText: 'Thẻ kiểm thử Production (Bản sao)' })
      .waitFor({ state: 'visible' });

    // Clean up both temporary cards via UI
    for (const tempTitle of ['Thẻ kiểm thử Production (Bản sao)', 'Thẻ kiểm thử Production']) {
      const card = page.locator('article', { hasText: tempTitle }).first();
      await card.click();
      await modal.waitFor({ state: 'visible' });
      await modal.getByRole('button', { name: 'Xóa thẻ công việc' }).click();
      const confirmDel = page.locator('div[role="dialog"][aria-labelledby="confirm-dialog-title"]');
      await confirmDel.waitFor({ state: 'visible' });
      await Promise.all([
        page.waitForResponse(
          (r) =>
            /\/api\/tasks\/[^/]+$/.test(new URL(r.url()).pathname) &&
            r.request().method() === 'DELETE' &&
            r.status() === 200
        ),
        confirmDel.getByRole('button', { name: 'Xóa thẻ' }).click(),
      ]);
      await modal.waitFor({ state: 'detached' });
    }
    assert.equal(await page.locator('article', { hasText: 'Thẻ kiểm thử Production' }).count(), 0);
    stepResults.push(
      'Scenario 4 (Board DnD, PNG Attachment, Duplicate, Archive/Restore & cleanup): all persisted in Neon Postgres'
    );

    // =========================================================================
    // Scenario 5: Invites & Pending Gmail + Invite Link Join
    // =========================================================================
    await page.getByRole('button', { name: /^Thành viên \(/ }).click();
    const membersModal = page.locator('div[role="dialog"][aria-labelledby="members-modal-title"]');
    await membersModal.waitFor({ state: 'visible' });

    // Create pending Gmail invite
    await membersModal.getByLabel('Email thành viên').fill(pendingEmail);
    await Promise.all([
      page.waitForResponse(
        (r) => r.url().includes('/invites') && r.request().method() === 'POST' && r.status() === 201
      ),
      membersModal.getByRole('button', { name: 'Mời vào dự án' }).click(),
    ]);
    await membersModal.getByText(/Lời mời đang chờ/).waitFor({ state: 'visible' });
    await membersModal.getByText(pendingEmail, { exact: true }).waitFor({ state: 'visible' });

    // Create & copy shareable invite link
    await Promise.all([
      page.waitForResponse(
        (r) => r.url().includes('/invites') && r.request().method() === 'POST' && r.status() === 201
      ),
      membersModal.getByRole('button', { name: /Tạo & sao chép link mời dự án/ }).click(),
    ]);

    const shareInviteInput = membersModal.locator('#latest-invite-link');
    await shareInviteInput.waitFor({ state: 'visible' });
    const shareInviteUrl = await shareInviteInput.inputValue();
    assert.ok(shareInviteUrl.includes('/invite/'), `Expected /invite/ URL, got ${shareInviteUrl}`);
    const shareToken = shareInviteUrl.split('/invite/').pop();
    if (shareToken) inviteTokens.push(shareToken);

    await assertPageHealthy(page, 'Scenario 5 MembersModal invites', diagnostics);
    shots.push(await saveShot(page, '06-prod-members-invites.png'));

    // Revoke pending Gmail invite
    await Promise.all([
      page.waitForResponse(
        (r) => r.url().includes('/invites') && r.request().method() === 'DELETE' && r.status() === 200
      ),
      membersModal.getByRole('button', { name: `Thu hồi lời mời ${pendingEmail}` }).click(),
    ]);
    assert.equal(await membersModal.getByText(pendingEmail, { exact: true }).count(), 0);
    await membersModal.getByRole('button', { name: 'Đóng hộp thoại thành viên' }).click();

    // 2nd browser context logged in as qa.test.<ts>@gmail.com accepts shareable link
    const ctx2 = await browser.newContext({
      viewport: { width: 1440, height: 900 },
      locale: 'vi-VN',
    });
    const page2 = await ctx2.newPage();
    attachDiagnostics(page2, 'invited_user', diagnostics);

    await page2.goto(`${BASE_URL}/login`, { waitUntil: 'networkidle' });
    await page2.locator('#auth-email').fill(qaEmail);
    await page2.locator('#auth-password').fill('TestPass123!');
    await Promise.all([
      page2.waitForResponse(
        (r) => r.url().includes('/api/auth/login') && r.request().method() === 'POST' && r.status() === 200
      ),
      page2.waitForURL('**/dashboard', { waitUntil: 'commit' }),
      page2.getByRole('button', { name: 'Vào bảng làm việc' }).click(),
    ]);
    await page2.getByRole('heading', { name: 'Tổng quan công việc' }).waitFor({ state: 'visible' });

    await page2.goto(shareInviteUrl, { waitUntil: 'networkidle' });
    await page2.getByRole('heading', { name: 'Ra mắt FieldBoard v1.0' }).waitFor({ state: 'visible' });
    const joinBtn = page2.getByRole('button', { name: 'Tham gia dự án ngay' });
    await joinBtn.waitFor({ state: 'visible' });
    await assertPageHealthy(page2, 'Scenario 5 /invite/[token]', diagnostics);
    shots.push(await saveShot(page2, '08-prod-invite.png'));

    await Promise.all([
      page2.waitForResponse(
        (r) => r.url().includes('/api/invites/') && r.request().method() === 'POST' && r.status() === 200
      ),
      page2.waitForURL(`**/projects/${mainProjectId}/board`),
      joinBtn.click(),
    ]);
    await page2.getByRole('heading', { name: 'Ra mắt FieldBoard v1.0' }).waitFor({ state: 'visible' });
    await page2.getByText('Thành viên', { exact: true }).first().waitFor({ state: 'visible' });
    await assertPageHealthy(page2, 'Scenario 5 joined board as Thành viên', diagnostics);
    await ctx2.close();

    // Remove test user & open invite from project via Leader UI
    await page.reload({ waitUntil: 'networkidle' });
    await page.getByRole('button', { name: /^Thành viên \(/ }).click();
    await membersModal.waitFor({ state: 'visible' });
    await Promise.all([
      page.waitForResponse(
        (r) => r.url().includes('/members') && r.request().method() === 'DELETE' && r.status() === 200
      ),
      membersModal.getByRole('button', { name: `Xóa ${qaName}` }).click(),
    ]);
    if (shareToken) {
      const revokeOpenBtn = membersModal.getByRole('button', {
        name: `Thu hồi lời mời ${shareToken}`,
      });
      if ((await revokeOpenBtn.count()) > 0) {
        await Promise.all([
          page.waitForResponse(
            (r) =>
              r.url().includes('/invites') && r.request().method() === 'DELETE' && r.status() === 200
          ),
          revokeOpenBtn.click(),
        ]);
      }
    }
    await membersModal.getByRole('button', { name: 'Đóng hộp thoại thành viên' }).click();
    stepResults.push(
      'Scenario 5 (Pending Gmail Invite, Shareable Invite Link, 2nd Context Join & Revoke): passed'
    );

    // =========================================================================
    // Scenario 6: Calendar View & Table View
    // =========================================================================
    await Promise.all([
      page.waitForURL(`**/projects/${mainProjectId}/calendar`),
      page.getByRole('link', { name: 'Lịch' }).click(),
    ]);
    await page.locator('h2', { hasText: /^Tháng / }).waitFor({ state: 'visible' });

    const calTaskBtns = page.locator('div.min-w-\\[840px\\] .grid.grid-cols-7 button');
    const calCount = await calTaskBtns.count();
    assert.ok(calCount > 0, 'Expected tasks plotted on Calendar View');

    await assertPageHealthy(page, 'Scenario 6 /calendar', diagnostics);
    shots.push(await saveShot(page, '07-prod-calendar.png'));

    // Click a plotted task to verify modal opens
    await calTaskBtns.first().click();
    await modal.waitFor({ state: 'visible' });
    await modal.getByRole('button', { name: 'Đóng chi tiết thẻ' }).click();
    await modal.waitFor({ state: 'detached' });

    // Open Table View
    await Promise.all([
      page.waitForURL(`**/projects/${mainProjectId}/table`),
      page.getByRole('link', { name: 'Bảng dữ liệu' }).click(),
    ]);
    await page.locator('table').waitFor({ state: 'visible' });
    assert.ok((await page.locator('tbody tr').count()) > 0, 'Expected tasks in Table View');
    await assertPageHealthy(page, 'Scenario 6 /table', diagnostics);
    stepResults.push(
      `Scenario 6 (Calendar View & Table View): ${calCount} plotted tasks in calendar, modal opens, table clean`
    );

    // =========================================================================
    // Scenario 7: Mobile 390x844
    // =========================================================================
    await page.setViewportSize({ width: 390, height: 844 });
    await Promise.all([
      page.waitForURL('**/dashboard'),
      page.getByRole('link', { name: 'Tổng quan' }).click(),
    ]);
    await page.getByRole('heading', { name: 'Tổng quan công việc' }).waitFor({ state: 'visible' });
    await assertPageHealthy(page, 'Scenario 7 Mobile /dashboard (390x844)', diagnostics);

    await Promise.all([
      page.waitForURL(`**/projects/${mainProjectId}/board`),
      page
        .locator('article', { hasText: 'Ra mắt FieldBoard v1.0' })
        .getByRole('link', { name: 'Mở Kanban' })
        .click(),
    ]);
    await page.locator('section[aria-label="Danh sách Cần làm"]').waitFor({ state: 'visible' });
    await assertPageHealthy(page, 'Scenario 7 Mobile /board (390x844)', diagnostics);
    shots.push(await saveShot(page, '09-prod-mobile-board.png'));
    stepResults.push('Scenario 7 (Mobile 390x844 /dashboard & /board): 0 horizontal overflow');

    await context.close();

    console.log('\n============================================================');
    console.log(`PRODUCTION CHROME E2E PASSED AGAINST: ${BASE_URL}`);
    console.log('============================================================');
    for (const r of stepResults) {
      console.log(`  [PASS] ${r}`);
    }
    console.log('\nGoogle OAuth Probe Details:');
    console.log(JSON.stringify(oauthProbeResult, null, 2));
    console.log(
      '\nDiagnostics: 0 console errors, 0 page errors, 0 unexpected HTTP >= 400 responses, 0 broken images, 0 horizontal overflow.'
    );
    console.log('Screenshots saved:');
    for (const s of shots) {
      console.log(`  - ${s}`);
    }
  } finally {
    await browser.close();
    const cleanupInfo = await cleanupNeonTestData(pool, {
      qaEmail,
      pendingEmail,
      inviteTokens,
      testStartIso,
    }).catch((err) => ({ error: err.message }));
    console.log('\nNeon DB Cleanup:', JSON.stringify(cleanupInfo));
    await pool.end();
  }
}

run().catch((err) => {
  console.error('\nPRODUCTION CHROME E2E FAILED:', err);
  process.exit(1);
});
