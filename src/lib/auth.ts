import crypto from 'node:crypto';
import os from 'node:os';
import type { PoolClient } from 'pg';
import { cookies } from 'next/headers';
import { NextRequest, NextResponse } from 'next/server';
import { query, withTransaction } from './db';
import { getNeonAuth, hasNeonAuthConfig, hasNeonAuthCookies } from './neon-auth';
import type { AuthProvider, ProjectRole, User } from './types';

export { hashPassword, verifyPassword } from './password';

export const SESSION_COOKIE_NAME = 'fb_session';
const SESSION_MAX_AGE_SECONDS = 60 * 60 * 24 * 7; // 7 days

function getSessionSecret(): string {
  const envSecret = process.env.FIELDBOARD_SECRET || process.env.SESSION_SECRET;
  if (envSecret && envSecret.length >= 16) {
    return envSecret;
  }
  const machineSeed = `fieldboard-v1:${os.hostname()}:${process.cwd()}`;
  return crypto.createHash('sha256').update(machineSeed).digest('hex');
}

function isCookieSecure(): boolean {
  return process.env.VERCEL === '1' || process.env.COOKIE_SECURE === 'true';
}

interface SessionPayload {
  uid: string;
  exp: number;
}

export function signSessionToken(userId: string): string {
  const payload: SessionPayload = {
    uid: userId,
    exp: Math.floor(Date.now() / 1000) + SESSION_MAX_AGE_SECONDS,
  };
  const encoded = Buffer.from(JSON.stringify(payload), 'utf8').toString('base64url');
  const sig = crypto
    .createHmac('sha256', getSessionSecret())
    .update(encoded)
    .digest('base64url');
  return `${encoded}.${sig}`;
}

export function verifySessionToken(token: string): SessionPayload | null {
  const parts = token.split('.');
  if (parts.length !== 2) return null;
  const [encoded, sig] = parts;
  if (!encoded || !sig) return null;

  const expectedSig = crypto
    .createHmac('sha256', getSessionSecret())
    .update(encoded)
    .digest('base64url');

  const sigBuf = Buffer.from(sig, 'utf8');
  const expectedBuf = Buffer.from(expectedSig, 'utf8');
  if (sigBuf.length !== expectedBuf.length) return null;
  if (!crypto.timingSafeEqual(sigBuf, expectedBuf)) return null;

  try {
    const parsed = JSON.parse(
      Buffer.from(encoded, 'base64url').toString('utf8')
    ) as SessionPayload;
    if (!parsed.uid || typeof parsed.exp !== 'number') return null;
    if (parsed.exp < Math.floor(Date.now() / 1000)) return null;
    return parsed;
  } catch {
    return null;
  }
}

export function setSessionCookie(res: NextResponse, userId: string): void {
  const token = signSessionToken(userId);
  res.cookies.set(SESSION_COOKIE_NAME, token, {
    httpOnly: true,
    sameSite: 'lax',
    path: '/',
    maxAge: SESSION_MAX_AGE_SECONDS,
    secure: isCookieSecure(),
  });
}

export function clearSessionCookie(res: NextResponse): void {
  res.cookies.set(SESSION_COOKIE_NAME, '', {
    httpOnly: true,
    sameSite: 'lax',
    path: '/',
    maxAge: 0,
    secure: isCookieSecure(),
  });
}

export interface UserRow {
  id: string;
  email: string;
  full_name: string;
  avatar_url: string | null;
  role_title: string;
  auth_provider?: AuthProvider | null;
  google_id?: string | null;
  created_at: string;
}

export function mapUserRow(row: UserRow): User {
  return {
    id: row.id,
    email: row.email,
    fullName: row.full_name,
    avatarUrl: row.avatar_url,
    roleTitle: row.role_title,
    authProvider: row.auth_provider ?? 'local',
    googleId: row.google_id ?? null,
    createdAt: String(row.created_at),
  };
}

export const USER_SELECT_COLUMNS =
  'id, email, full_name, avatar_url, role_title, auth_provider, google_id, created_at';

async function createStarterWorkspaceForUser(
  client: PoolClient,
  userId: string,
  fullName: string
): Promise<string> {
  const projectId = crypto.randomUUID();
  const now = new Date().toISOString();
  const projectName = `Không gian làm việc của ${fullName}`;

  await client.query(
    `INSERT INTO public.projects (id, name, description, cover, owner_id, created_at, updated_at)
     VALUES ($1, $2, $3, $4, $5, $6, $7)`,
    [
      projectId,
      projectName,
      'Bảng khởi đầu cá nhân giúp bạn tổ chức công việc, phân công cộng tác viên và theo dõi tiến độ theo phong cách Kanban.',
      '/covers/blueprint-grid.svg',
      userId,
      now,
      now,
    ]
  );

  await client.query(
    `INSERT INTO public.project_members (project_id, user_id, role, joined_at)
     VALUES ($1, $2, 'leader', $3)
     ON CONFLICT (project_id, user_id) DO NOTHING`,
    [projectId, userId, now]
  );

  const colNames = ['Cần làm', 'Đang làm', 'Chờ duyệt', 'Hoàn thành'];
  const colIds: string[] = [];

  for (let i = 0; i < colNames.length; i++) {
    const colId = crypto.randomUUID();
    colIds.push(colId);
    await client.query(
      `INSERT INTO public.kanban_columns (id, project_id, title, position, created_at)
       VALUES ($1, $2, $3, $4, $5)`,
      [colId, projectId, colNames[i], (i + 1) * 1000, now]
    );
  }

  const starterTasks = [
    {
      columnId: colIds[0],
      title: 'Tạo thẻ công việc đầu tiên và gắn hạn chót',
      description:
        'Nhấn "+ Thêm thẻ" để tạo công việc mới, bổ sung checklist, tệp đính kèm và phân công thành viên phụ trách.',
      priority: 'high',
      labels: ['Bắt đầu', 'Hướng dẫn'],
      cover: '/covers/blueprint-grid.svg',
      dueDate: new Date(Date.now() + 2 * 24 * 60 * 60 * 1000).toISOString(),
      position: 1000,
      checklists: [
        { content: 'Mở chi tiết thẻ để thử thêm checklist', isDone: false },
        { content: 'Thử kéo thả thẻ sang cột Đang làm', isDone: false },
      ],
    },
    {
      columnId: colIds[1],
      title: 'Mời đồng đội tham gia bảng qua email hoặc liên kết',
      description:
        'Trong mục Thành viên, Trưởng nhóm có thể tạo liên kết mời hoặc gửi lời mời theo Gmail để cộng tác trực tiếp.',
      priority: 'medium',
      labels: ['Cộng tác'],
      cover: '/covers/type-specimen.svg',
      dueDate: new Date(Date.now() + 4 * 24 * 60 * 60 * 1000).toISOString(),
      position: 1000,
      checklists: [
        { content: 'Mở hộp thoại Thành viên & Lời mời', isDone: false },
        { content: 'Sao chép liên kết mời gửi cho nhóm', isDone: false },
      ],
    },
    {
      columnId: colIds[3],
      title: 'Kích hoạt không gian làm việc FieldBoard Cloud',
      description:
        'Tài khoản của bạn đã được kết nối thành công với cơ sở dữ liệu đám mây Neon PostgreSQL.',
      priority: 'low',
      labels: ['Hệ thống'],
      cover: null,
      dueDate: null,
      position: 1000,
      checklists: [{ content: 'Khởi tạo 4 danh sách Kanban mặc định', isDone: true }],
    },
  ];

  for (const t of starterTasks) {
    const taskId = crypto.randomUUID();
    await client.query(
      `INSERT INTO public.tasks
         (id, project_id, column_id, title, description, priority, labels, cover, due_date, position, is_archived, created_by, created_at, updated_at)
       VALUES ($1, $2, $3, $4, $5, $6, $7::jsonb, $8, $9, $10, FALSE, $11, $12, $13)`,
      [
        taskId,
        projectId,
        t.columnId,
        t.title,
        t.description,
        t.priority,
        JSON.stringify(t.labels),
        t.cover,
        t.dueDate,
        t.position,
        userId,
        now,
        now,
      ]
    );

    await client.query(
      `INSERT INTO public.task_assignees (task_id, user_id, assigned_by, assigned_at)
       VALUES ($1, $2, $3, $4)
       ON CONFLICT (task_id, user_id) DO NOTHING`,
      [taskId, userId, userId, now]
    );

    for (let idx = 0; idx < t.checklists.length; idx++) {
      await client.query(
        `INSERT INTO public.task_checklists (id, task_id, content, is_done, position, created_at)
         VALUES ($1, $2, $3, $4, $5, $6)`,
        [
          crypto.randomUUID(),
          taskId,
          t.checklists[idx].content,
          t.checklists[idx].isDone,
          (idx + 1) * 1000,
          now,
        ]
      );
    }
  }

  await client.query(
    `INSERT INTO public.activity_logs (id, project_id, actor_id, action, metadata, created_at)
     VALUES ($1, $2, $3, 'project.created', $4::jsonb, $5)`,
    [crypto.randomUUID(), projectId, userId, JSON.stringify({ projectName }), now]
  );

  return projectId;
}

export async function acceptInvitesAndEnsureStarterProject(
  client: PoolClient,
  params: {
    userId: string;
    email: string;
    fullName: string;
    inviteToken?: string | null;
  }
): Promise<{ joinedProjectId: string | null }> {
  const normalizedEmail = params.email.trim().toLowerCase();
  const now = new Date().toISOString();
  let joinedProjectId: string | null = null;

  // 1) Accept any matching pending email invites
  const pendingEmailInvites = await client.query<{
    id: string;
    project_id: string;
    role: ProjectRole;
    invited_by: string | null;
    project_name: string;
  }>(
    `SELECT pi.id, pi.project_id, pi.role, pi.invited_by, p.name AS project_name
     FROM public.project_invites pi
     JOIN public.projects p ON p.id = pi.project_id
     WHERE pi.email IS NOT NULL
       AND LOWER(pi.email) = $1
       AND pi.accepted_at IS NULL
       AND (pi.expires_at IS NULL OR pi.expires_at > NOW())`,
    [normalizedEmail]
  );

  for (const inv of pendingEmailInvites.rows) {
    const inserted = await client.query(
      `INSERT INTO public.project_members (project_id, user_id, role, joined_at)
       VALUES ($1, $2, $3, $4)
       ON CONFLICT (project_id, user_id) DO NOTHING
       RETURNING project_id`,
      [inv.project_id, params.userId, inv.role, now]
    );

    await client.query(
      `UPDATE public.project_invites SET accepted_at = $1 WHERE id = $2`,
      [now, inv.id]
    );

    if (!joinedProjectId) {
      joinedProjectId = inv.project_id;
    }

    if ((inserted.rowCount ?? 0) > 0) {
      await client.query(`UPDATE public.projects SET updated_at = $1 WHERE id = $2`, [
        now,
        inv.project_id,
      ]);
      await client.query(
        `INSERT INTO public.activity_logs (id, project_id, actor_id, action, metadata, created_at)
         VALUES ($1, $2, $3, 'member.added', $4::jsonb, $5)`,
        [
          crypto.randomUUID(),
          inv.project_id,
          params.userId,
          JSON.stringify({
            memberName: params.fullName,
            memberEmail: normalizedEmail,
            role: inv.role,
            viaInvite: true,
          }),
          now,
        ]
      );
      if (inv.invited_by && inv.invited_by !== params.userId) {
        await client.query(
          `INSERT INTO public.notifications (id, user_id, project_id, task_id, actor_id, type, message, is_read, created_at)
           VALUES ($1, $2, $3, NULL, $4, 'invite.accepted', $5, FALSE, $6)`,
          [
            crypto.randomUUID(),
            inv.invited_by,
            inv.project_id,
            params.userId,
            `${params.fullName} đã chấp nhận lời mời tham gia dự án “${inv.project_name}”.`,
            now,
          ]
        );
      }
    }
  }

  // 2) Accept explicit inviteToken if supplied
  const token = params.inviteToken?.trim();
  if (token) {
    const tokenRes = await client.query<{
      id: string;
      project_id: string;
      email: string | null;
      role: ProjectRole;
      invited_by: string | null;
      expires_at: string | null;
      accepted_at: string | null;
      project_name: string;
    }>(
      `SELECT pi.id, pi.project_id, pi.email, pi.role, pi.invited_by, pi.expires_at, pi.accepted_at,
              p.name AS project_name
       FROM public.project_invites pi
       JOIN public.projects p ON p.id = pi.project_id
       WHERE pi.token = $1`,
      [token]
    );
    const inv = tokenRes.rows[0];
    if (inv) {
      const expired = inv.expires_at ? Date.parse(String(inv.expires_at)) <= Date.now() : false;
      const emailOk = !inv.email || inv.email.trim().toLowerCase() === normalizedEmail;
      const canUse = !expired && !inv.accepted_at && emailOk;

      if (canUse) {
        const inserted = await client.query(
          `INSERT INTO public.project_members (project_id, user_id, role, joined_at)
           VALUES ($1, $2, $3, $4)
           ON CONFLICT (project_id, user_id) DO NOTHING
           RETURNING project_id`,
          [inv.project_id, params.userId, inv.role, now]
        );

        if (inv.email) {
          await client.query(
            `UPDATE public.project_invites SET accepted_at = $1 WHERE id = $2`,
            [now, inv.id]
          );
        }

        joinedProjectId = inv.project_id;

        if ((inserted.rowCount ?? 0) > 0) {
          await client.query(`UPDATE public.projects SET updated_at = $1 WHERE id = $2`, [
            now,
            inv.project_id,
          ]);
          await client.query(
            `INSERT INTO public.activity_logs (id, project_id, actor_id, action, metadata, created_at)
             VALUES ($1, $2, $3, 'member.added', $4::jsonb, $5)`,
            [
              crypto.randomUUID(),
              inv.project_id,
              params.userId,
              JSON.stringify({
                memberName: params.fullName,
                memberEmail: normalizedEmail,
                role: inv.role,
                viaInvite: true,
              }),
              now,
            ]
          );
          if (inv.invited_by && inv.invited_by !== params.userId) {
            await client.query(
              `INSERT INTO public.notifications (id, user_id, project_id, task_id, actor_id, type, message, is_read, created_at)
               VALUES ($1, $2, $3, NULL, $4, 'invite.accepted', $5, FALSE, $6)`,
              [
                crypto.randomUUID(),
                inv.invited_by,
                inv.project_id,
                params.userId,
                `${params.fullName} đã tham gia dự án “${inv.project_name}” qua liên kết mời.`,
                now,
              ]
            );
          }
        }
      }
    }
  }

  // 3) Ensure user belongs to at least one project
  const countRes = await client.query<{ count: number }>(
    `SELECT COUNT(*)::int AS count FROM public.project_members WHERE user_id = $1`,
    [params.userId]
  );
  if ((countRes.rows[0]?.count ?? 0) === 0) {
    await createStarterWorkspaceForUser(client, params.userId, params.fullName);
  }

  return { joinedProjectId };
}

export interface SyncExternalUserInput {
  email: string;
  fullName?: string | null;
  avatarUrl?: string | null;
  googleId?: string | null;
  inviteToken?: string | null;
}

export async function syncExternalUserToLocalDb(
  input: SyncExternalUserInput
): Promise<{ user: User; joinedProjectId: string | null }> {
  const normalizedEmail = input.email.trim().toLowerCase();
  if (!normalizedEmail) {
    throw new Error('Email is required to sync user.');
  }

  const fallbackName = normalizedEmail.split('@')[0] || 'Thành viên';
  const cleanName = input.fullName?.trim() || fallbackName;
  const cleanAvatar = input.avatarUrl?.trim() || null;
  const cleanGoogleId = input.googleId?.trim() || null;

  return withTransaction(async (client) => {
    const existingRes = await client.query<UserRow>(
      `SELECT ${USER_SELECT_COLUMNS}
       FROM public.users
       WHERE LOWER(email) = $1
       LIMIT 1`,
      [normalizedEmail]
    );

    let userRow: UserRow;
    if (existingRes.rows[0]) {
      const existing = existingRes.rows[0];
      const nextAvatar = existing.avatar_url || cleanAvatar;
      const nextGoogleId = existing.google_id || cleanGoogleId;
      const nextProvider: AuthProvider = existing.auth_provider ?? 'local';

      const updated = await client.query<UserRow>(
        `UPDATE public.users
         SET avatar_url = $1,
             google_id = $2,
             auth_provider = $3
         WHERE id = $4
         RETURNING ${USER_SELECT_COLUMNS}`,
        [nextAvatar, nextGoogleId, nextProvider, existing.id]
      );
      userRow = updated.rows[0];
    } else {
      const newId = crypto.randomUUID();
      const now = new Date().toISOString();
      const inserted = await client.query<UserRow>(
        `INSERT INTO public.users
           (id, email, password_hash, auth_provider, google_id, full_name, avatar_url, role_title, created_at)
         VALUES ($1, $2, NULL, 'google', $3, $4, $5, 'Thành viên', $6)
         RETURNING ${USER_SELECT_COLUMNS}`,
        [newId, normalizedEmail, cleanGoogleId, cleanName, cleanAvatar, now]
      );
      userRow = inserted.rows[0];
    }

    const { joinedProjectId } = await acceptInvitesAndEnsureStarterProject(client, {
      userId: userRow.id,
      email: normalizedEmail,
      fullName: userRow.full_name,
      inviteToken: input.inviteToken,
    });

    return {
      user: mapUserRow(userRow),
      joinedProjectId,
    };
  });
}

async function extractRequestCookiesInfo(req?: NextRequest | Request): Promise<{
  sessionToken?: string;
  hasNeonAuth: boolean;
}> {
  if (req && 'cookies' in req && typeof req.cookies?.get === 'function') {
    const sessionToken = req.cookies.get(SESSION_COOKIE_NAME)?.value;
    const all = typeof req.cookies.getAll === 'function' ? req.cookies.getAll() : [];
    const hasNeonAuth =
      all.some((c) => c.name.startsWith('__Secure-neon-auth.')) ||
      hasNeonAuthCookies(req.headers.get('cookie'));
    return { sessionToken, hasNeonAuth };
  }

  if (req) {
    const cookieHeader = req.headers.get('cookie') ?? '';
    const match = cookieHeader
      .split(';')
      .map((part) => part.trim())
      .find((part) => part.startsWith(`${SESSION_COOKIE_NAME}=`));
    const sessionToken = match
      ? decodeURIComponent(match.slice(SESSION_COOKIE_NAME.length + 1))
      : undefined;
    return {
      sessionToken,
      hasNeonAuth: hasNeonAuthCookies(cookieHeader),
    };
  }

  const cookieStore = await cookies();
  const sessionToken = cookieStore.get(SESSION_COOKIE_NAME)?.value;
  const hasNeonAuth = cookieStore
    .getAll()
    .some((c) => c.name.startsWith('__Secure-neon-auth.'));
  return { sessionToken, hasNeonAuth };
}

export async function getCurrentUser(req?: NextRequest | Request): Promise<User | null> {
  const { sessionToken, hasNeonAuth } = await extractRequestCookiesInfo(req);

  if (sessionToken) {
    const payload = verifySessionToken(sessionToken);
    if (payload) {
      const res = await query<UserRow>(
        `SELECT ${USER_SELECT_COLUMNS} FROM public.users WHERE id = $1`,
        [payload.uid]
      );
      if (res.rows[0]) {
        return mapUserRow(res.rows[0]);
      }
    }
  }

  if (hasNeonAuth && hasNeonAuthConfig()) {
    try {
      const { data } = await getNeonAuth().getSession();
      if (data?.user?.email) {
        const synced = await syncExternalUserToLocalDb({
          email: data.user.email,
          fullName: data.user.name,
          avatarUrl: data.user.image ?? null,
          googleId: data.user.id,
        });
        return synced.user;
      }
    } catch {
      // Fall through and return null if Neon Auth session lookup fails
    }
  }

  return null;
}

export async function requireUser(
  req?: NextRequest | Request
): Promise<{ user: User; error?: never } | { user?: never; error: NextResponse }> {
  const user = await getCurrentUser(req);
  if (!user) {
    return {
      error: NextResponse.json(
        { error: 'Bạn chưa đăng nhập. Vui lòng đăng nhập để tiếp tục.' },
        { status: 401 }
      ),
    };
  }
  return { user };
}

export async function requireProjectMember(
  projectId: string,
  userId: string
): Promise<{ role: ProjectRole; error?: never } | { role?: never; error: NextResponse }> {
  const projRes = await query<{ id: string }>(
    `SELECT id FROM public.projects WHERE id = $1`,
    [projectId]
  );

  if (!projRes.rows[0]) {
    return {
      error: NextResponse.json({ error: 'Không tìm thấy dự án.' }, { status: 404 }),
    };
  }

  const memberRes = await query<{ role: ProjectRole }>(
    `SELECT role FROM public.project_members WHERE project_id = $1 AND user_id = $2`,
    [projectId, userId]
  );

  if (!memberRes.rows[0]) {
    return {
      error: NextResponse.json(
        { error: 'Bạn không phải thành viên của dự án này.' },
        { status: 403 }
      ),
    };
  }

  return { role: memberRes.rows[0].role };
}

export async function requireProjectLeader(
  projectId: string,
  userId: string
): Promise<{ role: 'leader'; error?: never } | { role?: never; error: NextResponse }> {
  const memberCheck = await requireProjectMember(projectId, userId);
  if (memberCheck.error) {
    return memberCheck;
  }
  if (memberCheck.role !== 'leader') {
    return {
      error: NextResponse.json(
        { error: 'Chỉ Trưởng nhóm mới có quyền thực hiện thao tác này.' },
        { status: 403 }
      ),
    };
  }
  return { role: 'leader' };
}
