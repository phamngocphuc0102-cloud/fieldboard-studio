import { chromium } from 'playwright-core';
import fs from 'node:fs/promises';
import path from 'node:path';

const BASE_URL = 'http://localhost:3000';
const CHROME_PATH = 'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe';
const OUT_DIR = 'C:\\Users\\phamn\\Desktop\\studio-taskflow\\huong-dan-su-dung\\anh-huong-dan';

async function getBoundingRect(locator) {
  const count = await locator.count();
  if (count === 0) return null;
  const rects = await locator.evaluateAll((els) =>
    els
      .map((el) => {
        const r = el.getBoundingClientRect();
        const style = window.getComputedStyle(el);
        if (
          r.width <= 0 ||
          r.height <= 0 ||
          style.visibility === 'hidden' ||
          style.display === 'none'
        ) {
          return null;
        }
        return { left: r.left, top: r.top, right: r.right, bottom: r.bottom };
      })
      .filter(Boolean)
  );
  if (rects.length === 0) return null;
  let left = Infinity;
  let top = Infinity;
  let right = -Infinity;
  let bottom = -Infinity;
  for (const r of rects) {
    if (r.left < left) left = r.left;
    if (r.top < top) top = r.top;
    if (r.right > right) right = r.right;
    if (r.bottom > bottom) bottom = r.bottom;
  }
  return {
    left,
    top,
    right,
    bottom,
    width: right - left,
    height: bottom - top,
  };
}

async function resolveRect(page, item) {
  if (item.rect) {
    const { left, top, width, height } = item.rect;
    return { left, top, right: left + width, bottom: top + height, width, height };
  }
  const locators = Array.isArray(item.locators) ? item.locators : [item.locator];
  const pad = item.pad ?? 4;
  let left = Infinity;
  let top = Infinity;
  let right = -Infinity;
  let bottom = -Infinity;
  let found = false;

  for (const loc of locators) {
    const r = await getBoundingRect(loc);
    if (!r) continue;
    found = true;
    if (r.left < left) left = r.left;
    if (r.top < top) top = r.top;
    if (r.right > right) right = r.right;
    if (r.bottom > bottom) bottom = r.bottom;
  }

  if (!found) {
    throw new Error(`No visible element found for annotation #${item.num} (${item.label ?? ''})`);
  }

  left = Math.max(2, left - pad);
  top = Math.max(2, top - pad);
  right = Math.min(1438, right + pad);
  bottom = Math.min(898, bottom + pad);

  return {
    left,
    top,
    right,
    bottom,
    width: right - left,
    height: bottom - top,
  };
}

/**
 * Computes union bounding boxes, injects temporary #__guide-overlay, waits for fonts + 200ms,
 * saves PNG, and removes #__guide-overlay.
 */
async function annotateAndCapture(page, annotations, filename) {
  await page.evaluate(() => document.fonts.ready);
  await page.waitForTimeout(200);

  const resolved = [];
  for (const item of annotations) {
    const boxes = [];
    if (item.multiBoxes) {
      for (const sub of item.multiBoxes) {
        boxes.push(await resolveRect(page, { ...sub, num: item.num, label: item.label }));
      }
    } else {
      boxes.push(await resolveRect(page, item));
    }

    const primary = item.badgeBoxIndex !== undefined ? boxes[item.badgeBoxIndex] : boxes[0];
    const anchor = item.anchor ?? 'tl';
    const dx = item.dx ?? 0;
    const dy = item.dy ?? 0;

    let bx = primary.left - 14;
    let by = primary.top - 14;
    if (anchor === 'tr') {
      bx = primary.right - 14;
      by = primary.top - 14;
    } else if (anchor === 'bl') {
      bx = primary.left - 14;
      by = primary.bottom - 14;
    } else if (anchor === 'br') {
      bx = primary.right - 14;
      by = primary.bottom - 14;
    }

    bx += dx;
    by += dy;

    resolved.push({
      num: item.num,
      boxes,
      bx,
      by,
    });
  }

  await page.evaluate((items) => {
    const existing = document.getElementById('__guide-overlay');
    if (existing) existing.remove();

    const vw = window.innerWidth;
    const vh = window.innerHeight;

    const overlay = document.createElement('div');
    overlay.id = '__guide-overlay';
    overlay.style.cssText =
      'position: fixed; inset: 0; pointer-events: none; z-index: 999999;';

    for (const item of items) {
      for (const b of item.boxes) {
        const box = document.createElement('div');
        box.style.cssText = [
          'position: fixed',
          `left: ${Math.round(b.left)}px`,
          `top: ${Math.round(b.top)}px`,
          `width: ${Math.round(b.width)}px`,
          `height: ${Math.round(b.height)}px`,
          'border: 2.5px solid #EA6C1E',
          'background: rgba(234, 108, 30, 0.07)',
          'border-radius: 4px',
          'box-sizing: border-box',
        ].join(';');
        overlay.appendChild(box);
      }

      const clampedX = Math.max(6, Math.min(vw - 34, Math.round(item.bx)));
      const clampedY = Math.max(6, Math.min(vh - 34, Math.round(item.by)));

      const badge = document.createElement('div');
      badge.textContent = String(item.num);
      badge.style.cssText = [
        'position: fixed',
        `left: ${clampedX}px`,
        `top: ${clampedY}px`,
        'width: 28px',
        'height: 28px',
        'border-radius: 9999px',
        'background: #142133',
        'color: #FFFFFF',
        'font-family: system-ui, -apple-system, sans-serif',
        'font-weight: 700',
        'font-size: 15px',
        'line-height: 23px',
        'text-align: center',
        'border: 2.5px solid #FFFFFF',
        'box-shadow: 0 2px 8px rgba(20, 33, 51, 0.4)',
        'box-sizing: border-box',
        'display: flex',
        'align-items: center',
        'justify-content: center',
      ].join(';');
      overlay.appendChild(badge);
    }

    document.body.appendChild(overlay);
  }, resolved);

  await page.evaluate(() => document.fonts.ready);
  await page.waitForTimeout(200);

  const outPath = path.join(OUT_DIR, filename);
  await page.screenshot({ path: outPath });

  await page.evaluate(() => {
    const existing = document.getElementById('__guide-overlay');
    if (existing) existing.remove();
  });
  console.log(`Captured: ${filename}`);
}

async function run() {
  await fs.mkdir(OUT_DIR, { recursive: true });

  const browser = await chromium.launch({
    executablePath: CHROME_PATH,
    headless: true,
  });

  const context = await browser.newContext({
    viewport: { width: 1440, height: 900 },
    deviceScaleFactor: 1,
  });

  const page = await context.newPage();

  try {
    // ---------------------------------------------------------
    // Step 1: /login
    // ---------------------------------------------------------
    await page.goto(`${BASE_URL}/login`, { waitUntil: 'networkidle' });
    await page.locator('[role="tablist"]').waitFor({ state: 'visible' });

    await annotateAndCapture(
      page,
      [
        {
          num: 1,
          label: 'Tab Đăng nhập / Đăng ký',
          locator: page.locator('div[role="tablist"][aria-label="Chọn hình thức xác thực"]'),
          anchor: 'tl',
          dx: -16,
          dy: -6,
        },
        {
          num: 2,
          label: 'Ô nhập Email & Mật khẩu',
          locators: [
            page.locator('form > div:has(#auth-email)'),
            page.locator('form > div:has(#auth-password)'),
          ],
          anchor: 'tr',
          dx: 12,
          dy: -6,
        },
        {
          num: 3,
          label: 'Nút cam Vào bảng làm việc',
          locator: page.locator('form button[type="submit"]'),
          anchor: 'tr',
          dx: 12,
          dy: -6,
        },
        {
          num: 4,
          label: 'Hai nút đăng nhập nhanh tài khoản mẫu',
          locators: [
            page.locator('button:has-text("Trưởng nhóm: minh@fieldboard.vn")'),
            page.locator('button:has-text("Thành viên: lan@fieldboard.vn")'),
          ],
          anchor: 'tr',
          dx: 12,
          dy: -6,
        },
      ],
      'buoc-01-dang-nhap.png'
    );

    // ---------------------------------------------------------
    // Step 2: /dashboard as Leader minh@fieldboard.vn
    // ---------------------------------------------------------
    await page.locator('button:has-text("Trưởng nhóm: minh@fieldboard.vn")').click();
    await page.waitForURL('**/dashboard', { waitUntil: 'commit' });
    await page.locator('h1:has-text("Tổng quan công việc")').waitFor({ state: 'visible' });
    await page.waitForTimeout(300);

    // Scroll slightly or check if section 5 is visible at 1440x900
    await annotateAndCapture(
      page,
      [
        {
          num: 1,
          label: 'Tài khoản & Đăng xuất',
          locator: page.locator('header .flex.items-center.gap-3:has(button:has-text("Đăng xuất"))'),
          anchor: 'bl',
          dx: -8,
          dy: 8,
        },
        {
          num: 2,
          label: 'Nút + Tạo dự án mới',
          locator: page.locator('header button:has-text("Tạo dự án mới")'),
          anchor: 'tl',
          dx: -14,
          dy: -10,
        },
        {
          num: 3,
          label: 'Thanh 4 chỉ số KPI',
          locator: page.locator('section[aria-label="Chỉ số tổng quan"]'),
          anchor: 'tl',
          dx: -10,
          dy: -10,
        },
        {
          num: 4,
          label: 'Khu vực Dự án của bạn',
          locator: page.locator('section[aria-labelledby="projects-heading"]'),
          anchor: 'tl',
          dx: -10,
          dy: -10,
        },
        {
          num: 5,
          label: 'Danh mục công việc cá nhân',
          locator: page.locator('section[aria-labelledby="mytasks-heading"]'),
          anchor: 'tl',
          dx: -10,
          dy: -10,
        },
      ],
      'buoc-02-tong-quan-dashboard.png'
    );

    // ---------------------------------------------------------
    // Step 3: Dashboard with "+ Tạo dự án mới" modal open
    // ---------------------------------------------------------
    await page.locator('header button:has-text("Tạo dự án mới")').click();
    await page.locator('#create-project-title').waitFor({ state: 'visible' });

    await annotateAndCapture(
      page,
      [
        {
          num: 1,
          label: 'Nhập Tên & Mô tả dự án',
          locators: [
            page.locator('div[role="dialog"] form > div:has(#new-project-name)'),
            page.locator('div[role="dialog"] form > div:has(#new-project-desc)'),
          ],
          anchor: 'tr',
          dx: 12,
          dy: -6,
        },
        {
          num: 2,
          label: 'Chọn Ảnh bìa Studio',
          locator: page.locator('div[role="dialog"] form > div:has-text("Ảnh bìa kỹ thuật Studio")'),
          anchor: 'tr',
          dx: 12,
          dy: -6,
        },
        {
          num: 3,
          label: 'Nút Tạo dự án',
          locator: page.locator('div[role="dialog"] button[type="submit"]:has-text("Tạo dự án")'),
          anchor: 'tr',
          dx: 12,
          dy: -6,
        },
      ],
      'buoc-03-tao-du-an-moi.png'
    );

    // Close modal without submitting
    await page.locator('div[role="dialog"] button:has-text("Hủy bỏ")').click();
    await page.locator('#create-project-title').waitFor({ state: 'hidden' });

    // ---------------------------------------------------------
    // Step 4: /projects/[id]/board for "Ra mắt FieldBoard v1.0"
    // ---------------------------------------------------------
    const projectCard = page.locator('article', { hasText: 'Ra mắt FieldBoard v1.0' });
    await Promise.all([
      page.waitForURL('**/projects/*/board', { waitUntil: 'commit' }),
      projectCard.locator('a:has-text("Mở Kanban")').click({ noWaitAfter: true }),
    ]);
    await page.locator('h1:has-text("Ra mắt FieldBoard v1.0")').waitFor({ state: 'visible' });
    await page.locator('section[aria-label^="Danh sách "]').first().waitFor({ state: 'visible' });
    await page.locator('header span:has-text("Đồng bộ trực tiếp")').waitFor({ state: 'visible', timeout: 5000 }).catch(() => {});
    await page.waitForTimeout(300);

    await annotateAndCapture(
      page,
      [
        {
          num: 1,
          label: 'Nút quay lại Tổng quan + Đồng bộ trực tiếp + Vai trò',
          multiBoxes: [
            { locator: page.locator('header nav[aria-label="Đường dẫn"]'), pad: 4 },
            {
              locators: [
                page.locator('header span[title*="SSE"]'),
                page.locator('header div.flex.flex-wrap.items-center.gap-3 > span:has-text("Trưởng nhóm")'),
              ],
              pad: 4,
            },
          ],
          anchor: 'bl',
          dx: -8,
          dy: 8,
        },
        {
          num: 2,
          label: 'Chuyển đổi Bảng Kanban / Bảng dữ liệu',
          locator: page.locator('div[role="navigation"][aria-label="Chế độ hiển thị dự án"]'),
          anchor: 'tl',
          dx: -10,
          dy: -10,
        },
        {
          num: 3,
          label: 'Nút Thành viên, Nhật ký và + Giao việc mới',
          locators: [
            page.locator('header button:has-text("Thành viên")'),
            page.locator('header button:has-text("Nhật ký")'),
            page.locator('header button:has-text("Giao việc mới")'),
          ],
          anchor: 'tr',
          dx: 8,
          dy: -10,
        },
        {
          num: 4,
          label: 'Thanh tìm kiếm & bộ lọc 1 hàng',
          locator: page.locator('header div:has(> select[aria-label="Lọc theo thành viên"])'),
          anchor: 'tl',
          dx: -12,
          dy: -6,
        },
        {
          num: 5,
          label: 'Các cột Kanban & nút + Thêm danh sách khác',
          locators: [
            page.locator('section[aria-label^="Danh sách "]'),
            page.locator('button:has-text("Thêm danh sách khác")'),
          ],
          anchor: 'tl',
          dx: -12,
          dy: -6,
        },
      ],
      'buoc-04-ban-do-bang-kanban.png'
    );

    // ---------------------------------------------------------
    // Step 5: Kanban column/card anatomy
    // ---------------------------------------------------------
    // Pick column "Chờ duyệt" where rich card + "+ Thêm thẻ" are all 100% visible in 900px height
    const richCard = page.locator('article', {
      hasText: 'Kiểm tra luồng đăng nhập & phiên cookie HMAC-SHA256',
    });
    const richCol = page.locator('section[aria-label^="Danh sách "]', {
      has: richCard,
    });

    await annotateAndCapture(
      page,
      [
        {
          num: 1,
          label: 'Đầu cột',
          locator: richCol.locator('> div').first(),
          anchor: 'tl',
          dx: -10,
          dy: -10,
          pad: 2,
        },
        {
          num: 2,
          label: 'Thẻ công việc',
          locator: richCard,
          anchor: 'tr',
          dx: 10,
          dy: -4,
          pad: 2,
        },
        {
          num: 3,
          label: 'Nút + Thêm thẻ ở đáy cột',
          locator: richCol.locator('button:has-text("Thêm thẻ")'),
          anchor: 'bl',
          dx: -10,
          dy: 8,
          pad: 2,
        },
        {
          num: 4,
          label: 'Nút + Thêm danh sách khác bên phải',
          locator: page.locator('button:has-text("Thêm danh sách khác")'),
          anchor: 'tl',
          dx: -10,
          dy: -10,
          pad: 2,
        },
      ],
      'buoc-05-cau-truc-the-va-them-nhanh.png'
    );

    // ---------------------------------------------------------
    // Step 6: "+ Giao việc mới" modal open
    // ---------------------------------------------------------
    await page.locator('header button:has-text("Giao việc mới")').click();
    await page.locator('#create-task-title').waitFor({ state: 'visible' });

    await annotateAndCapture(
      page,
      [
        {
          num: 1,
          label: 'Tiêu đề & Mô tả công việc',
          locators: [
            page.locator('div[role="dialog"] form > div:has(#create-task-name)'),
            page.locator('div[role="dialog"] form > div:has(#create-task-desc)'),
          ],
          anchor: 'tl',
          dx: -14,
          dy: -2,
          pad: 2,
        },
        {
          num: 2,
          label: 'Cột trạng thái, Mức ưu tiên & Hạn chót',
          locator: page.locator('div[role="dialog"] form > div:has(#create-task-col)'),
          anchor: 'tr',
          dx: 14,
          dy: 0,
          pad: 2,
        },
        {
          num: 3,
          label: 'Chọn người thực hiện & Nhãn/Ảnh bìa',
          locators: [
            page.locator('div[role="dialog"] form > div:has-text("Giao cho thành viên")'),
            page.locator('div[role="dialog"] form > div:has-text("Nhãn phân loại")'),
            page.locator('div[role="dialog"] form > div:has-text("Ảnh bìa thẻ")'),
          ],
          anchor: 'tl',
          dx: -14,
          dy: 0,
          pad: 2,
        },
        {
          num: 4,
          label: 'Nút Tạo công việc',
          locator: page.locator('div[role="dialog"] button[type="submit"]:has-text("Tạo công việc")'),
          anchor: 'tr',
          dx: 14,
          dy: -4,
          pad: 2,
        },
      ],
      'buoc-06-giao-viec-moi.png'
    );

    // Close CreateTaskModal without submitting
    await page.locator('div[role="dialog"] button:has-text("Hủy bỏ")').click();
    await page.locator('#create-task-title').waitFor({ state: 'hidden' });

    // ---------------------------------------------------------
    // Step 7: CardDetailModal open for seeded card
    // ---------------------------------------------------------
    const detailCard = page.locator('article', {
      hasText: 'Thiết kế luồng phân công giao việc nhanh từ Dashboard',
    });
    await detailCard.click();
    await page.locator('#card-detail-heading').waitFor({ state: 'visible' });
    await page.evaluate(() => {
      const dlg = document.querySelector('div[role="dialog"]');
      if (dlg) dlg.scrollTop = 185;
    });
    await page.waitForTimeout(200);

    await annotateAndCapture(
      page,
      [
        {
          num: 1,
          label: 'Tiêu đề thẻ & Mô tả công việc',
          multiBoxes: [
            { locator: page.locator('div[role="dialog"] #card-detail-heading'), pad: 2 },
            { locator: page.locator('div[role="dialog"] section:has(#card-desc-input)'), pad: 2 },
          ],
          anchor: 'tl',
          dx: -14,
          dy: -4,
        },
        {
          num: 2,
          label: 'Danh sách kiểm tra',
          locator: page.locator('div[role="dialog"] section:has-text("Danh sách kiểm tra")'),
          anchor: 'tl',
          dx: -14,
          dy: -4,
          pad: 2,
        },
        {
          num: 3,
          label: 'Thảo luận / Bình luận',
          locator: page.locator('div[role="dialog"] section:has-text("Thảo luận")'),
          anchor: 'tl',
          dx: -14,
          dy: -4,
          pad: 2,
        },
        {
          num: 4,
          label: 'Đổi cột nhanh, Mức ưu tiên & Hạn chót',
          locators: [
            page.locator('div[role="dialog"] aside > div:has(#detail-col-select)'),
            page.locator('div[role="dialog"] aside > div:has-text("Mức độ ưu tiên")'),
            page.locator('div[role="dialog"] aside > div:has(#detail-due-input)'),
          ],
          anchor: 'tr',
          dx: 14,
          dy: -4,
          pad: 2,
        },
        {
          num: 5,
          label: 'Phân công & Giao việc + Nhãn + Ảnh bìa + Xóa thẻ',
          locators: [
            page.locator('div[role="dialog"] aside > div:has-text("Phân công & Giao việc")'),
            page.locator('div[role="dialog"] aside > div:has-text("Nhãn thẻ")'),
            page.locator('div[role="dialog"] aside > div:has-text("Ảnh bìa thẻ")'),
            page.locator('div[role="dialog"] aside button:has-text("Xóa thẻ công việc")'),
          ],
          anchor: 'tr',
          dx: 14,
          dy: 2,
          pad: 2,
        },
      ],
      'buoc-07-chi-tiet-the-phan-chia-viec.png'
    );

    await page.locator('button[aria-label="Đóng chi tiết thẻ"]').click();
    await page.locator('#card-detail-heading').waitFor({ state: 'hidden' });

    // ---------------------------------------------------------
    // Step 8: MembersModal open
    // ---------------------------------------------------------
    await page.locator('header button:has-text("Thành viên")').click();
    await page.locator('#members-modal-title').waitFor({ state: 'visible' });

    await annotateAndCapture(
      page,
      [
        {
          num: 1,
          label: 'Danh sách thành viên & vai trò',
          locator: page.locator('div[role="dialog"] .studio-set'),
          anchor: 'tl',
          dx: -12,
          dy: -6,
        },
        {
          num: 2,
          label: 'Đổi vai trò / Xóa thành viên',
          locator: page.locator('div[role="dialog"] .studio-set > div:nth-child(2) > div:last-child'),
          anchor: 'tr',
          dx: 12,
          dy: -6,
        },
        {
          num: 3,
          label: 'Form mời thành viên mới bằng email',
          locator: page.locator('div[role="dialog"] form:has-text("Mời thêm thành viên")'),
          anchor: 'tr',
          dx: 12,
          dy: -6,
        },
      ],
      'buoc-08-quan-ly-thanh-vien.png'
    );

    await page.locator('button[aria-label="Đóng hộp thoại thành viên"]').click();
    await page.locator('#members-modal-title').waitFor({ state: 'hidden' });

    // ---------------------------------------------------------
    // Step 9: ActivityDrawer open
    // ---------------------------------------------------------
    await page.locator('header button:has-text("Nhật ký")').click();
    await page.locator('#activity-drawer-title').waitFor({ state: 'visible' });

    await annotateAndCapture(
      page,
      [
        {
          num: 1,
          label: 'Danh sách nhật ký hoạt động',
          locator: page.locator('div[role="dialog"][aria-labelledby="activity-drawer-title"] aside > div:nth-child(2)'),
          anchor: 'tl',
          dx: -14,
          dy: 12,
        },
        {
          num: 2,
          label: 'Nút đóng ngăn trượt',
          locator: page.locator('button[aria-label="Đóng nhật ký"]'),
          anchor: 'tl',
          dx: -18,
          dy: -2,
        },
      ],
      'buoc-09-nhat-ky-hoat-dong.png'
    );

    await page.locator('button[aria-label="Đóng nhật ký"]').click();
    await page.locator('#activity-drawer-title').waitFor({ state: 'hidden' });

    // ---------------------------------------------------------
    // Step 10: /projects/[id]/table
    // ---------------------------------------------------------
    await Promise.all([
      page.waitForURL('**/projects/*/table', { waitUntil: 'commit' }),
      page.locator('div[role="navigation"][aria-label="Chế độ hiển thị dự án"] a:has-text("Bảng dữ liệu")').click({ noWaitAfter: true }),
    ]);
    await page.locator('table thead').waitFor({ state: 'visible' });
    await page.locator('table tbody tr').first().waitFor({ state: 'visible' });
    await page.waitForTimeout(300);

    await annotateAndCapture(
      page,
      [
        {
          num: 1,
          label: 'Tab Bảng dữ liệu đang bật',
          locator: page.locator('div[role="navigation"][aria-label="Chế độ hiển thị dự án"] a:has-text("Bảng dữ liệu")'),
          anchor: 'tl',
          dx: -10,
          dy: -10,
        },
        {
          num: 2,
          label: 'Tiêu đề cột có sắp xếp',
          locator: page.locator('table thead tr'),
          anchor: 'tl',
          dx: -12,
          dy: -6,
        },
        {
          num: 3,
          label: 'Ô đổi Trạng thái trực tiếp từng dòng',
          locators: [
            page.locator('table tbody tr:nth-child(1) td:nth-child(2) select'),
            page.locator('table tbody tr:nth-child(2) td:nth-child(2) select'),
            page.locator('table tbody tr:nth-child(3) td:nth-child(2) select'),
          ],
          anchor: 'bl',
          dx: -10,
          dy: 8,
        },
        {
          num: 4,
          label: 'Cột Người phụ trách & Người giao',
          locators: [
            page.locator('table tbody tr:nth-child(1) td:nth-child(4)'),
            page.locator('table tbody tr:nth-child(1) td:nth-child(5)'),
            page.locator('table tbody tr:nth-child(2) td:nth-child(4)'),
            page.locator('table tbody tr:nth-child(2) td:nth-child(5)'),
          ],
          anchor: 'br',
          dx: 10,
          dy: 8,
        },
      ],
      'buoc-10-che-do-bang-du-lieu.png'
    );

    // ---------------------------------------------------------
    // Step 11: Member RBAC view (lan@fieldboard.vn)
    // ---------------------------------------------------------
    await Promise.all([
      page.waitForURL('**/dashboard', { waitUntil: 'commit' }),
      page.locator('header a[href="/dashboard"]').click({ noWaitAfter: true }),
    ]);
    await page.locator('header button:has-text("Đăng xuất")').click();
    await page.waitForURL('**/login', { waitUntil: 'commit' });
    await page.locator('button:has-text("Thành viên: lan@fieldboard.vn")').click();
    await page.waitForURL('**/dashboard', { waitUntil: 'commit' });
    await Promise.all([
      page.waitForURL('**/projects/*/board', { waitUntil: 'commit' }),
      page.locator('article', { hasText: 'Ra mắt FieldBoard v1.0' }).locator('a:has-text("Mở Kanban")').click({ noWaitAfter: true }),
    ]);
    await page.locator('h1:has-text("Ra mắt FieldBoard v1.0")').waitFor({ state: 'visible' });
    await page.locator('section[aria-label^="Danh sách "]').first().waitFor({ state: 'visible' });
    await page.locator('header span:has-text("Đồng bộ trực tiếp")').waitFor({ state: 'visible', timeout: 5000 }).catch(() => {});
    await page.waitForTimeout(300);

    const col3 = page.locator('section[aria-label="Danh sách Chờ duyệt"]');
    const lastCol = page.locator('section[aria-label^="Danh sách "]').last();
    const lastColBox = await getBoundingRect(lastCol);
    const missingAddListRect = lastColBox
      ? { left: lastColBox.right + 16, top: lastColBox.top, width: 220, height: 48 }
      : { left: 1180, top: 230, width: 220, height: 48 };

    await annotateAndCapture(
      page,
      [
        {
          num: 1,
          label: 'Nhãn vai trò Thành viên',
          locator: page.locator('header div.flex.flex-wrap.items-center.gap-3 > span:has-text("Thành viên")'),
          anchor: 'bl',
          dx: -8,
          dy: 8,
        },
        {
          num: 2,
          label: 'Khu vực thẻ & cột',
          locators: [
            col3.locator('> div').nth(1),
            col3.locator('button:has-text("Thêm thẻ")'),
          ],
          anchor: 'bl',
          dx: -10,
          dy: 8,
        },
        {
          num: 3,
          label: 'Vùng đầu cột & cuối bảng ẩn quyền Trưởng nhóm',
          multiBoxes: [
            { locator: lastCol.locator('> div').first(), pad: 4 },
            { rect: missingAddListRect, pad: 0 },
          ],
          badgeBoxIndex: 1,
          anchor: 'tl',
          dx: -8,
          dy: -10,
        },
      ],
      'buoc-11-goc-nhin-thanh-vien-rbac.png'
    );
  } finally {
    await browser.close();
  }
}

run().catch((err) => {
  console.error(err);
  process.exit(1);
});
