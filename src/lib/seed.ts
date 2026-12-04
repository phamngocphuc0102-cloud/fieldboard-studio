import crypto from 'node:crypto';
import type { Pool } from 'pg';
import { hashPassword } from './password';

function daysFromNowIso(days: number): string {
  return new Date(Date.now() + days * 24 * 60 * 60 * 1000).toISOString();
}

function hoursAgoIso(hours: number): string {
  return new Date(Date.now() - hours * 60 * 60 * 1000).toISOString();
}

export async function seedIfEmpty(pool: Pool): Promise<void> {
  const check = await pool.query<{ count: number }>(
    'SELECT COUNT(*)::int AS count FROM public.users'
  );
  if ((check.rows[0]?.count ?? 0) > 0) return;

  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    await client.query('SELECT pg_advisory_xact_lock(948271)');

    const recheck = await client.query<{ count: number }>(
      'SELECT COUNT(*)::int AS count FROM public.users'
    );
    if ((recheck.rows[0]?.count ?? 0) > 0) {
      await client.query('COMMIT');
      return;
    }

    const passwordHash = hashPassword('123456');

    const users = [
      {
        id: '11111111-1111-4111-8111-111111111101',
        email: 'minh@fieldboard.vn',
        fullName: 'Nguyễn Minh',
        roleTitle: 'Trưởng nhóm',
        avatarUrl: null,
      },
      {
        id: '11111111-1111-4111-8111-111111111102',
        email: 'lan@fieldboard.vn',
        fullName: 'Trần Lan',
        roleTitle: 'Thiết kế UI',
        avatarUrl: null,
      },
      {
        id: '11111111-1111-4111-8111-111111111103',
        email: 'hung@fieldboard.vn',
        fullName: 'Lê Hùng',
        roleTitle: 'Backend',
        avatarUrl: null,
      },
      {
        id: '11111111-1111-4111-8111-111111111104',
        email: 'thao@fieldboard.vn',
        fullName: 'Phạm Thảo',
        roleTitle: 'Kiểm thử QA',
        avatarUrl: null,
      },
    ];

    const [minh, lan, hung, thao] = users;

    const proj1Id = '22222222-2222-4222-8222-222222222201';
    const proj2Id = '22222222-2222-4222-8222-222222222202';

    const p1Cols = {
      todo: '33333333-3333-4333-8333-333333333101',
      doing: '33333333-3333-4333-8333-333333333102',
      review: '33333333-3333-4333-8333-333333333103',
      done: '33333333-3333-4333-8333-333333333104',
    };

    const p2Cols = {
      idea: '33333333-3333-4333-8333-333333333201',
      design: '33333333-3333-4333-8333-333333333202',
      done: '33333333-3333-4333-8333-333333333203',
    };

    for (const u of users) {
      await client.query(
        `INSERT INTO public.users (id, email, password_hash, auth_provider, full_name, avatar_url, role_title, created_at)
         VALUES ($1, $2, $3, 'local', $4, $5, $6, $7)
         ON CONFLICT (id) DO NOTHING`,
        [u.id, u.email, passwordHash, u.fullName, u.avatarUrl, u.roleTitle, hoursAgoIso(120)]
      );
    }

    await client.query(
      `INSERT INTO public.projects (id, name, description, cover, owner_id, created_at, updated_at)
       VALUES ($1, $2, $3, $4, $5, $6, $7)
       ON CONFLICT (id) DO NOTHING`,
      [
        proj1Id,
        'Ra mắt FieldBoard v1.0',
        'Bảng điều phối tổng lực cho phiên bản phát hành chính thức: hoàn thiện Kanban Cloud, phân quyền Leader/Member, đăng nhập Google và cộng tác trực tuyến.',
        '/covers/blueprint-grid.svg',
        minh.id,
        hoursAgoIso(96),
        hoursAgoIso(1),
      ]
    );

    await client.query(
      `INSERT INTO public.projects (id, name, description, cover, owner_id, created_at, updated_at)
       VALUES ($1, $2, $3, $4, $5, $6, $7)
       ON CONFLICT (id) DO NOTHING`,
      [
        proj2Id,
        'Thiết kế Nhận diện Đồ án',
        'Xây dựng hệ thống nhận diện thị giác theo phong cách kiến trúc tối giản, bộ chữ specimen, ảnh bìa kỹ thuật và ấn phẩm thuyết trình.',
        '/covers/type-specimen.svg',
        minh.id,
        hoursAgoIso(72),
        hoursAgoIso(3),
      ]
    );

    const members: Array<[string, string, 'leader' | 'member', number]> = [
      [proj1Id, minh.id, 'leader', 96],
      [proj1Id, lan.id, 'member', 94],
      [proj1Id, hung.id, 'member', 94],
      [proj1Id, thao.id, 'member', 92],
      [proj2Id, minh.id, 'leader', 72],
      [proj2Id, lan.id, 'member', 70],
      [proj2Id, hung.id, 'member', 68],
    ];
    for (const [pid, uid, role, ago] of members) {
      await client.query(
        `INSERT INTO public.project_members (project_id, user_id, role, joined_at)
         VALUES ($1, $2, $3, $4)
         ON CONFLICT (project_id, user_id) DO NOTHING`,
        [pid, uid, role, hoursAgoIso(ago)]
      );
    }

    const columns: Array<[string, string, string, number, number]> = [
      [p1Cols.todo, proj1Id, 'Cần làm', 1000, 96],
      [p1Cols.doing, proj1Id, 'Đang làm', 2000, 96],
      [p1Cols.review, proj1Id, 'Chờ duyệt', 3000, 96],
      [p1Cols.done, proj1Id, 'Hoàn thành', 4000, 96],
      [p2Cols.idea, proj2Id, 'Ý tưởng', 1000, 72],
      [p2Cols.design, proj2Id, 'Đang thiết kế', 2000, 72],
      [p2Cols.done, proj2Id, 'Hoàn tất', 3000, 72],
    ];
    for (const [cid, pid, title, pos, ago] of columns) {
      await client.query(
        `INSERT INTO public.kanban_columns (id, project_id, title, position, created_at)
         VALUES ($1, $2, $3, $4, $5)
         ON CONFLICT (id) DO NOTHING`,
        [cid, pid, title, pos, hoursAgoIso(ago)]
      );
    }

    const p1Tasks = [
      {
        id: '44444444-4444-4444-8444-444444444101',
        projectId: proj1Id,
        colId: p1Cols.todo,
        title: 'Thiết kế luồng phân công giao việc nhanh từ Dashboard',
        description:
          'Cho phép Leader gắn nhanh thành viên ngay trên thẻ công việc hoặc trong bảng chi tiết, hiển thị rõ người giao và trạng thái phản hồi.',
        priority: 'high',
        labels: ['UI/UX', 'Phân quyền'],
        cover: '/covers/blueprint-grid.svg',
        dueDate: daysFromNowIso(1),
        position: 1000,
        createdBy: minh.id,
        assignees: [lan.id, minh.id],
        checklists: [
          { content: 'Thiết kế popover chọn thành viên nhiều người', isDone: true },
          { content: 'Hiển thị avatar xếp chồng tối đa 3 người', isDone: false },
          { content: 'Bổ sung badge người giao việc (Leader)', isDone: false },
        ],
        comments: [
          {
            userId: minh.id,
            content: 'Lan ưu tiên phần popover chọn nhanh để thao tác bằng bàn phím mượt hơn nhé.',
            hoursAgo: 18,
          },
          {
            userId: lan.id,
            content: 'Em đã xong wireframe, chiều nay sẽ ráp vào modal chi tiết thẻ.',
            hoursAgo: 12,
          },
        ],
      },
      {
        id: '44444444-4444-4444-8444-444444444102',
        projectId: proj1Id,
        colId: p1Cols.todo,
        title: 'Bổ sung bộ lọc hạn chót & mức độ ưu tiên trên Board',
        description:
          'Lọc nhanh các thẻ quá hạn, sắp đến hạn trong 48 giờ, hoặc theo từng thành viên được giao.',
        priority: 'medium',
        labels: ['Frontend', 'Kanban'],
        cover: null,
        dueDate: daysFromNowIso(4),
        position: 2000,
        createdBy: minh.id,
        assignees: [lan.id],
        checklists: [
          { content: 'Thanh lọc nhanh theo thành viên', isDone: false },
          { content: 'Chip lọc trạng thái quá hạn / khẩn cấp', isDone: false },
        ],
        comments: [],
      },
      {
        id: '44444444-4444-4444-8444-444444444103',
        projectId: proj1Id,
        colId: p1Cols.todo,
        title: 'Rà soát kịch bản kiểm thử hồi quy phân quyền Leader/Member',
        description:
          'Đảm bảo thành viên thường không thể xóa dự án, xóa thẻ hoặc thay đổi vai trò của Trưởng nhóm cuối cùng.',
        priority: 'urgent',
        labels: ['QA', 'Bảo mật'],
        cover: '/covers/architectural-lines.svg',
        dueDate: daysFromNowIso(-1),
        position: 3000,
        createdBy: minh.id,
        assignees: [thao.id, hung.id],
        checklists: [
          { content: 'Test API DELETE /api/projects/[id] với role member -> 403', isDone: true },
          { content: 'Test xóa thành viên Leader duy nhất -> chặn 400', isDone: false },
          { content: 'Test thành viên cập nhật checklist & bình luận -> 200', isDone: false },
        ],
        comments: [
          {
            userId: thao.id,
            content: 'Mình đang viết bộ checklist test case cho các endpoint quan trọng.',
            hoursAgo: 8,
          },
        ],
      },
      {
        id: '44444444-4444-4444-8444-444444444104',
        projectId: proj1Id,
        colId: p1Cols.doing,
        title: 'Đồng bộ đám mây Neon PostgreSQL & polling thời gian thực',
        description:
          'Khi một thành viên kéo thẻ sang cột mới hoặc đổi vị trí fractional indexing, các trình duyệt khác tự động đồng bộ qua Cloud DB.',
        priority: 'urgent',
        labels: ['Backend', 'Realtime'],
        cover: '/covers/monolith-study.svg',
        dueDate: daysFromNowIso(-2),
        position: 1000,
        createdBy: minh.id,
        assignees: [hung.id],
        checklists: [
          { content: 'Kết nối Neon PostgreSQL pool với SSL', isDone: true },
          { content: 'Cung cấp endpoint /api/projects/[id]/sync', isDone: true },
          { content: 'Kiểm thử kéo thả đa trình duyệt trên Vercel', isDone: false },
        ],
        comments: [
          {
            userId: hung.id,
            content: 'Endpoint đồng bộ Cloud đã sẵn sàng cho môi trường serverless Vercel.',
            hoursAgo: 5,
          },
          {
            userId: minh.id,
            content: 'Tuyệt, nhớ kiểm tra thêm thông báo chuông khi bình luận nhé Hùng.',
            hoursAgo: 4,
          },
        ],
      },
      {
        id: '44444444-4444-4444-8444-444444444105',
        projectId: proj1Id,
        colId: p1Cols.doing,
        title: 'Chuẩn hóa hệ thống lưới và bảng màu giấy kỹ thuật Studio',
        description:
          'Áp dụng nền giấy ấm #F7F5F0, đường viền nét mảnh #E2DDD3 và bộ typography rõ ràng cho bảng Kanban.',
        priority: 'high',
        labels: ['Design System', 'UI/UX'],
        cover: '/covers/type-specimen.svg',
        dueDate: daysFromNowIso(1),
        position: 2000,
        createdBy: minh.id,
        assignees: [lan.id],
        checklists: [
          { content: 'Định nghĩa token màu & khoảng cách chuẩn', isDone: true },
          { content: 'Tạo 4 ảnh bìa SVG kiến trúc cho thẻ', isDone: true },
          { content: 'Kiểm tra độ tương phản chữ trên nhãn ưu tiên', isDone: false },
        ],
        comments: [
          {
            userId: lan.id,
            content: 'Bộ 4 cover SVG đã sẵn sàng trong thư mục public/covers.',
            hoursAgo: 9,
          },
        ],
      },
      {
        id: '44444444-4444-4444-8444-444444444106',
        projectId: proj1Id,
        colId: p1Cols.doing,
        title: 'Tối ưu truy vấn PostgreSQL và dữ liệu KPI Dashboard',
        description:
          'Tính toán chính xác số lượng việc đang làm, sắp đến hạn/quá hạn, đã hoàn thành và danh sách việc tôi giao.',
        priority: 'medium',
        labels: ['Backend', 'Database'],
        cover: null,
        dueDate: daysFromNowIso(3),
        position: 3000,
        createdBy: minh.id,
        assignees: [hung.id, minh.id],
        checklists: [
          { content: 'Thiết lập 12 bảng PostgreSQL trên Neon Cloud', isDone: true },
          { content: 'Tối ưu query assignedToMe và delegatedByMe', isDone: true },
        ],
        comments: [],
      },
      {
        id: '44444444-4444-4444-8444-444444444107',
        projectId: proj1Id,
        colId: p1Cols.review,
        title: 'Kiểm tra luồng đăng nhập Google OAuth & phiên cookie HMAC-SHA256',
        description:
          'Đảm bảo đăng nhập Gmail qua Neon Auth tự động tạo hồ sơ cục bộ, khớp lời mời và giữ cookie HttpOnly an toàn.',
        priority: 'high',
        labels: ['Bảo mật', 'QA'],
        cover: '/covers/architectural-lines.svg',
        dueDate: daysFromNowIso(2),
        position: 1000,
        createdBy: minh.id,
        assignees: [thao.id, hung.id],
        checklists: [
          { content: 'Hash mật khẩu bằng scryptSync + random salt', isDone: true },
          { content: 'Kiểm tra timingSafeEqual khi verify mật khẩu & token', isDone: true },
          { content: 'Xác nhận đồng bộ user Google vào Neon DB', isDone: true },
        ],
        comments: [
          {
            userId: thao.id,
            content: 'Đã kiểm thử toàn bộ 4 tài khoản mẫu và luồng đăng nhập Gmail.',
            hoursAgo: 3,
          },
        ],
      },
      {
        id: '44444444-4444-4444-8444-444444444108',
        projectId: proj1Id,
        colId: p1Cols.review,
        title: 'Hoàn thiện modal chi tiết công việc (Checklist, Tệp đính kèm, Bình luận)',
        description:
          'Đồng bộ ngay lập tức thanh tiến độ checklist, tệp đính kèm và nhật ký hoạt động khi thành viên cập nhật.',
        priority: 'medium',
        labels: ['UI/UX', 'Frontend'],
        cover: '/covers/blueprint-grid.svg',
        dueDate: daysFromNowIso(5),
        position: 2000,
        createdBy: minh.id,
        assignees: [lan.id, thao.id],
        checklists: [
          { content: 'Thêm/xóa/tick checklist inline', isDone: true },
          { content: 'Gửi bình luận và hiển thị thời gian tương đối', isDone: true },
          { content: 'Hỗ trợ đính kèm hình ảnh & tài liệu dưới 3MB', isDone: false },
        ],
        comments: [
          {
            userId: minh.id,
            content: 'Giao diện modal rất gọn, Thảo kiểm tra thêm thao tác nhân bản & lưu trữ thẻ nhé.',
            hoursAgo: 2,
          },
        ],
      },
      {
        id: '44444444-4444-4444-8444-444444444109',
        projectId: proj1Id,
        colId: p1Cols.done,
        title: 'Thiết lập cấu trúc schema 12 bảng PostgreSQL trên Neon Cloud',
        description:
          'Đồng bộ schema 12 bảng bao gồm dự án, lời mời, tệp đính kèm, thông báo và nhật ký hoạt động.',
        priority: 'high',
        labels: ['Database', 'Kiến trúc'],
        cover: '/covers/monolith-study.svg',
        dueDate: daysFromNowIso(-3),
        position: 1000,
        createdBy: minh.id,
        assignees: [hung.id],
        checklists: [
          { content: 'Chốt schema 12 bảng và khóa ngoại CASCADE', isDone: true },
          { content: 'Viết script seed dữ liệu mẫu tiếng Việt idempotent', isDone: true },
        ],
        comments: [
          {
            userId: hung.id,
            content: 'Đã hoàn tất schema.sql và module db.ts dùng pg Pool trên Neon.',
            hoursAgo: 24,
          },
        ],
      },
      {
        id: '44444444-4444-4444-8444-444444444110',
        projectId: proj1Id,
        colId: p1Cols.done,
        title: 'Cấu hình triển khai Vercel Production & biến môi trường bảo mật',
        description:
          'Liên kết dự án Vercel với Neon Cloud Singapore (sin1) và đồng bộ đầy đủ khóa bí mật.',
        priority: 'low',
        labels: ['DevOps'],
        cover: null,
        dueDate: daysFromNowIso(-4),
        position: 2000,
        createdBy: minh.id,
        assignees: [minh.id, hung.id],
        checklists: [
          { content: 'Cấu hình DATABASE_URL và NEON_AUTH_BASE_URL', isDone: true },
          { content: 'Xác minh build Next.js sạch trên Vercel', isDone: true },
        ],
        comments: [],
      },
    ];

    const p2Tasks = [
      {
        id: '44444444-4444-4444-8444-444444444201',
        projectId: proj2Id,
        colId: p2Cols.idea,
        title: 'Nghiên cứu bảng chữ tiêu đề Be Vietnam Pro & JetBrains Mono',
        description:
          'Thử nghiệm cặp font tiếng Việt sắc nét cho tiêu đề dự án và font monospace cho mã thẻ, thời hạn.',
        priority: 'medium',
        labels: ['Typography', 'Nghiên cứu'],
        cover: '/covers/type-specimen.svg',
        dueDate: daysFromNowIso(6),
        position: 1000,
        createdBy: minh.id,
        assignees: [lan.id],
        checklists: [
          { content: 'Kiểm tra dấu tiếng Việt ở weight 500/600/700', isDone: true },
          { content: 'So sánh tỉ lệ line-height trên thẻ Kanban', isDone: false },
        ],
        comments: [],
      },
      {
        id: '44444444-4444-4444-8444-444444444202',
        projectId: proj2Id,
        colId: p2Cols.design,
        title: 'Vẽ bộ 4 ảnh bìa kỹ thuật SVG cho thẻ công việc',
        description:
          'Bao gồm blueprint-grid, type-specimen, architectural-lines và monolith-study đồng bộ bảng màu studio.',
        priority: 'high',
        labels: ['Minh họa', 'SVG'],
        cover: '/covers/blueprint-grid.svg',
        dueDate: daysFromNowIso(1),
        position: 1000,
        createdBy: minh.id,
        assignees: [lan.id, minh.id],
        checklists: [
          { content: 'Xuất file SVG tối ưu dưới 5KB mỗi ảnh', isDone: true },
          { content: 'Kiểm tra hiển thị tỉ lệ 16:9 trên đầu thẻ', isDone: false },
        ],
        comments: [
          {
            userId: lan.id,
            content: 'Em đã chỉnh lại độ mảnh nét vẽ 1px để nhìn sắc hơn trên màn Retina.',
            hoursAgo: 6,
          },
        ],
      },
      {
        id: '44444444-4444-4444-8444-444444444203',
        projectId: proj2Id,
        colId: p2Cols.design,
        title: 'Thiết kế slide báo cáo đồ án và sơ đồ kiến trúc hệ thống',
        description:
          'Trình bày luồng dữ liệu Neon PostgreSQL, Neon Auth Google OAuth và mô hình phân quyền Leader/Member.',
        priority: 'medium',
        labels: ['Tài liệu', 'Thuyết trình'],
        cover: '/covers/architectural-lines.svg',
        dueDate: daysFromNowIso(7),
        position: 2000,
        createdBy: minh.id,
        assignees: [hung.id, lan.id],
        checklists: [
          { content: 'Vẽ sơ đồ kiến trúc 3 tầng', isDone: false },
          { content: 'Chụp màn hình demo các trạng thái Kanban', isDone: false },
        ],
        comments: [],
      },
      {
        id: '44444444-4444-4444-8444-444444444204',
        projectId: proj2Id,
        colId: p2Cols.done,
        title: 'Chốt logo chữ FieldBoard và biểu tượng lưới bàn làm việc',
        description:
          'Logo tối giản kết hợp khung lưới 3 cột đặc trưng của Kanban studio.',
        priority: 'low',
        labels: ['Thương hiệu'],
        cover: '/covers/monolith-study.svg',
        dueDate: daysFromNowIso(-2),
        position: 1000,
        createdBy: minh.id,
        assignees: [lan.id],
        checklists: [
          { content: 'Phiên bản ngang cho thanh điều hướng', isDone: true },
          { content: 'Favicon SVG đơn sắc', isDone: true },
        ],
        comments: [],
      },
    ];

    for (const t of [...p1Tasks, ...p2Tasks]) {
      await client.query(
        `INSERT INTO public.tasks (id, project_id, column_id, title, description, priority, labels, cover, due_date, position, is_archived, created_by, created_at, updated_at)
         VALUES ($1, $2, $3, $4, $5, $6, $7::jsonb, $8, $9, $10, FALSE, $11, $12, $13)
         ON CONFLICT (id) DO NOTHING`,
        [
          t.id,
          t.projectId,
          t.colId,
          t.title,
          t.description,
          t.priority,
          JSON.stringify(t.labels),
          t.cover,
          t.dueDate,
          t.position,
          t.createdBy,
          hoursAgoIso(48),
          hoursAgoIso(2),
        ]
      );

      for (const uid of t.assignees) {
        await client.query(
          `INSERT INTO public.task_assignees (task_id, user_id, assigned_by, assigned_at)
           VALUES ($1, $2, $3, $4)
           ON CONFLICT (task_id, user_id) DO NOTHING`,
          [t.id, uid, minh.id, hoursAgoIso(40)]
        );
      }

      for (let idx = 0; idx < t.checklists.length; idx++) {
        const item = t.checklists[idx];
        await client.query(
          `INSERT INTO public.task_checklists (id, task_id, content, is_done, position, created_at)
           VALUES ($1, $2, $3, $4, $5, $6)
           ON CONFLICT (id) DO NOTHING`,
          [
            crypto.randomUUID(),
            t.id,
            item.content,
            item.isDone,
            (idx + 1) * 1000,
            hoursAgoIso(36),
          ]
        );
      }

      for (const c of t.comments) {
        await client.query(
          `INSERT INTO public.task_comments (id, task_id, user_id, content, created_at)
           VALUES ($1, $2, $3, $4, $5)
           ON CONFLICT (id) DO NOTHING`,
          [crypto.randomUUID(), t.id, c.userId, c.content, hoursAgoIso(c.hoursAgo)]
        );
      }
    }

    // Sample starter SVG wireframe attachment on task 101
    const sampleSvg = `<svg xmlns="http://www.w3.org/2000/svg" width="480" height="240" viewBox="0 0 480 240"><rect width="480" height="240" fill="#F7F5F0"/><rect x="24" y="24" width="432" height="192" rx="4" fill="#FFFFFF" stroke="#1E1D1B" stroke-width="1.5"/><text x="44" y="64" font-family="sans-serif" font-size="16" font-weight="600" fill="#1E1D1B">FieldBoard Popover Wireframe</text><rect x="44" y="88" width="180" height="32" rx="3" fill="#F0EDE6" stroke="#D5CFC3"/><rect x="44" y="132" width="392" height="60" rx="3" fill="#FAF9F6" stroke="#D5CFC3"/></svg>`;
    const sampleDataUrl = `data:image/svg+xml;base64,${Buffer.from(sampleSvg, 'utf8').toString('base64')}`;

    await client.query(
      `INSERT INTO public.task_attachments (id, task_id, uploaded_by, file_name, mime_type, file_size, data_url, created_at)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8)
       ON CONFLICT (id) DO NOTHING`,
      [
        '55555555-5555-4555-8555-555555555101',
        '44444444-4444-4444-8444-444444444101',
        lan.id,
        'wireframe-popover.svg',
        'image/svg+xml',
        Buffer.byteLength(sampleSvg, 'utf8'),
        sampleDataUrl,
        hoursAgoIso(11),
      ]
    );

    const starterNotifications = [
      {
        id: '66666666-6666-4666-8666-666666666101',
        userId: minh.id,
        projectId: proj1Id,
        taskId: '44444444-4444-4444-8444-444444444101',
        actorId: lan.id,
        type: 'comment.created',
        message: 'Trần Lan đã bình luận trong “Thiết kế luồng phân công giao việc nhanh từ Dashboard”',
        hoursAgo: 12,
      },
      {
        id: '66666666-6666-4666-8666-666666666102',
        userId: lan.id,
        projectId: proj1Id,
        taskId: '44444444-4444-4444-8444-444444444101',
        actorId: minh.id,
        type: 'task.assigned',
        message: 'Nguyễn Minh đã giao bạn phụ trách thẻ “Thiết kế luồng phân công giao việc nhanh từ Dashboard”',
        hoursAgo: 18,
      },
      {
        id: '66666666-6666-4666-8666-666666666103',
        userId: hung.id,
        projectId: proj1Id,
        taskId: '44444444-4444-4444-8444-444444444104',
        actorId: minh.id,
        type: 'comment.created',
        message: 'Nguyễn Minh đã nhắc tới bạn trong “Đồng bộ đám mây Neon PostgreSQL & polling thời gian thực”',
        hoursAgo: 4,
      },
      {
        id: '66666666-6666-4666-8666-666666666104',
        userId: thao.id,
        projectId: proj1Id,
        taskId: '44444444-4444-4444-8444-444444444103',
        actorId: minh.id,
        type: 'task.assigned',
        message: 'Nguyễn Minh đã giao bạn phụ trách thẻ “Rà soát kịch bản kiểm thử hồi quy phân quyền Leader/Member”',
        hoursAgo: 20,
      },
    ];

    for (const n of starterNotifications) {
      await client.query(
        `INSERT INTO public.notifications (id, user_id, project_id, task_id, actor_id, type, message, is_read, created_at)
         VALUES ($1, $2, $3, $4, $5, $6, $7, FALSE, $8)
         ON CONFLICT (id) DO NOTHING`,
        [
          n.id,
          n.userId,
          n.projectId,
          n.taskId,
          n.actorId,
          n.type,
          n.message,
          hoursAgoIso(n.hoursAgo),
        ]
      );
    }

    const activities = [
      {
        projectId: proj1Id,
        actorId: minh.id,
        action: 'project.created',
        metadata: { projectName: 'Ra mắt FieldBoard v1.0' },
        hoursAgo: 96,
      },
      {
        projectId: proj1Id,
        actorId: minh.id,
        action: 'task.assigned',
        metadata: {
          taskTitle: 'Đồng bộ đám mây Neon PostgreSQL & polling thời gian thực',
          assigneeNames: ['Lê Hùng'],
        },
        hoursAgo: 40,
      },
      {
        projectId: proj1Id,
        actorId: hung.id,
        action: 'task.moved',
        metadata: {
          taskTitle: 'Thiết lập cấu trúc schema 12 bảng PostgreSQL trên Neon Cloud',
          fromColumn: 'Chờ duyệt',
          toColumn: 'Hoàn thành',
        },
        hoursAgo: 24,
      },
      {
        projectId: proj1Id,
        actorId: lan.id,
        action: 'comment.created',
        metadata: {
          taskTitle: 'Chuẩn hóa hệ thống lưới và bảng màu giấy kỹ thuật Studio',
        },
        hoursAgo: 9,
      },
      {
        projectId: proj1Id,
        actorId: thao.id,
        action: 'task.moved',
        metadata: {
          taskTitle: 'Kiểm tra luồng đăng nhập Google OAuth & phiên cookie HMAC-SHA256',
          fromColumn: 'Đang làm',
          toColumn: 'Chờ duyệt',
        },
        hoursAgo: 3,
      },
      {
        projectId: proj2Id,
        actorId: minh.id,
        action: 'project.created',
        metadata: { projectName: 'Thiết kế Nhận diện Đồ án' },
        hoursAgo: 72,
      },
      {
        projectId: proj2Id,
        actorId: lan.id,
        action: 'task.moved',
        metadata: {
          taskTitle: 'Chốt logo chữ FieldBoard và biểu tượng lưới bàn làm việc',
          fromColumn: 'Đang thiết kế',
          toColumn: 'Hoàn tất',
        },
        hoursAgo: 10,
      },
    ];

    for (const act of activities) {
      await client.query(
        `INSERT INTO public.activity_logs (id, project_id, actor_id, action, metadata, created_at)
         VALUES ($1, $2, $3, $4, $5::jsonb, $6)`,
        [
          crypto.randomUUID(),
          act.projectId,
          act.actorId,
          act.action,
          JSON.stringify(act.metadata),
          hoursAgoIso(act.hoursAgo),
        ]
      );
    }

    await client.query('COMMIT');
  } catch (err) {
    try {
      await client.query('ROLLBACK');
    } catch {
      // ignore rollback failure
    }
    throw err;
  } finally {
    client.release();
  }
}
