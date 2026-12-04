import { Pool, types, type PoolClient, type QueryResult, type QueryResultRow } from 'pg';
import { seedIfEmpty } from './seed';

const globalForPg = globalThis as typeof globalThis & {
  __fieldboardPgPool?: Pool;
  __fieldboardInitPromise?: Promise<void>;
  __fieldboardTypesConfigured?: boolean;
};

function configurePgTypes(): void {
  if (globalForPg.__fieldboardTypesConfigured) return;
  types.setTypeParser(1184, (val: string) => new Date(val).toISOString());
  types.setTypeParser(1114, (val: string) => new Date(`${val}Z`).toISOString());
  globalForPg.__fieldboardTypesConfigured = true;
}

export function getPool(): Pool {
  configurePgTypes();
  if (!globalForPg.__fieldboardPgPool) {
    const connectionString = process.env.DATABASE_URL || process.env.POSTGRES_URL;
    if (!connectionString) {
      throw new Error(
        'DATABASE_URL environment variable is missing. Run vercel env pull or configure Neon Postgres.'
      );
    }
    globalForPg.__fieldboardPgPool = new Pool({
      connectionString,
      ssl: { rejectUnauthorized: false },
      max: 10,
      idleTimeoutMillis: 30_000,
      connectionTimeoutMillis: 15_000,
    });
  }
  return globalForPg.__fieldboardPgPool;
}

const SCHEMA_SQL = `
  CREATE TABLE IF NOT EXISTS public.users (
    id TEXT PRIMARY KEY,
    email TEXT UNIQUE NOT NULL,
    password_hash TEXT,
    auth_provider TEXT NOT NULL DEFAULT 'local',
    google_id TEXT,
    full_name TEXT NOT NULL,
    avatar_url TEXT,
    role_title TEXT NOT NULL DEFAULT 'Thành viên',
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
  );

  CREATE TABLE IF NOT EXISTS public.projects (
    id TEXT PRIMARY KEY,
    name TEXT NOT NULL,
    description TEXT NOT NULL DEFAULT '',
    cover TEXT,
    owner_id TEXT NOT NULL REFERENCES public.users(id) ON DELETE CASCADE,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
  );

  CREATE TABLE IF NOT EXISTS public.project_members (
    project_id TEXT NOT NULL REFERENCES public.projects(id) ON DELETE CASCADE,
    user_id TEXT NOT NULL REFERENCES public.users(id) ON DELETE CASCADE,
    role TEXT NOT NULL CHECK (role IN ('leader', 'member')) DEFAULT 'member',
    joined_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    PRIMARY KEY (project_id, user_id)
  );

  CREATE TABLE IF NOT EXISTS public.project_invites (
    id TEXT PRIMARY KEY,
    project_id TEXT NOT NULL REFERENCES public.projects(id) ON DELETE CASCADE,
    token TEXT UNIQUE NOT NULL,
    email TEXT,
    role TEXT NOT NULL CHECK (role IN ('leader', 'member')) DEFAULT 'member',
    invited_by TEXT REFERENCES public.users(id) ON DELETE SET NULL,
    expires_at TIMESTAMPTZ,
    accepted_at TIMESTAMPTZ,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
  );

  CREATE TABLE IF NOT EXISTS public.kanban_columns (
    id TEXT PRIMARY KEY,
    project_id TEXT NOT NULL REFERENCES public.projects(id) ON DELETE CASCADE,
    title TEXT NOT NULL,
    position DOUBLE PRECISION NOT NULL DEFAULT 1000,
    is_archived BOOLEAN NOT NULL DEFAULT FALSE,
    wip_limit INTEGER,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
  );

  CREATE TABLE IF NOT EXISTS public.tasks (
    id TEXT PRIMARY KEY,
    project_id TEXT NOT NULL REFERENCES public.projects(id) ON DELETE CASCADE,
    column_id TEXT NOT NULL REFERENCES public.kanban_columns(id) ON DELETE CASCADE,
    title TEXT NOT NULL,
    description TEXT NOT NULL DEFAULT '',
    priority TEXT NOT NULL CHECK (priority IN ('low', 'medium', 'high', 'urgent')) DEFAULT 'medium',
    labels JSONB NOT NULL DEFAULT '[]'::jsonb,
    cover TEXT,
    due_date TIMESTAMPTZ,
    position DOUBLE PRECISION NOT NULL DEFAULT 1000,
    is_archived BOOLEAN NOT NULL DEFAULT FALSE,
    created_by TEXT NOT NULL REFERENCES public.users(id) ON DELETE CASCADE,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
  );

  CREATE TABLE IF NOT EXISTS public.task_assignees (
    task_id TEXT NOT NULL REFERENCES public.tasks(id) ON DELETE CASCADE,
    user_id TEXT NOT NULL REFERENCES public.users(id) ON DELETE CASCADE,
    assigned_by TEXT REFERENCES public.users(id) ON DELETE SET NULL,
    assigned_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    PRIMARY KEY (task_id, user_id)
  );

  CREATE TABLE IF NOT EXISTS public.task_checklists (
    id TEXT PRIMARY KEY,
    task_id TEXT NOT NULL REFERENCES public.tasks(id) ON DELETE CASCADE,
    content TEXT NOT NULL,
    is_done BOOLEAN NOT NULL DEFAULT FALSE,
    position DOUBLE PRECISION NOT NULL DEFAULT 1000,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
  );

  CREATE TABLE IF NOT EXISTS public.task_comments (
    id TEXT PRIMARY KEY,
    task_id TEXT NOT NULL REFERENCES public.tasks(id) ON DELETE CASCADE,
    user_id TEXT NOT NULL REFERENCES public.users(id) ON DELETE CASCADE,
    content TEXT NOT NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
  );

  CREATE TABLE IF NOT EXISTS public.task_attachments (
    id TEXT PRIMARY KEY,
    task_id TEXT NOT NULL REFERENCES public.tasks(id) ON DELETE CASCADE,
    uploaded_by TEXT REFERENCES public.users(id) ON DELETE SET NULL,
    file_name TEXT NOT NULL,
    mime_type TEXT NOT NULL,
    file_size INTEGER NOT NULL,
    data_url TEXT NOT NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
  );

  CREATE TABLE IF NOT EXISTS public.notifications (
    id TEXT PRIMARY KEY,
    user_id TEXT NOT NULL REFERENCES public.users(id) ON DELETE CASCADE,
    project_id TEXT REFERENCES public.projects(id) ON DELETE CASCADE,
    task_id TEXT REFERENCES public.tasks(id) ON DELETE CASCADE,
    actor_id TEXT REFERENCES public.users(id) ON DELETE SET NULL,
    type TEXT NOT NULL,
    message TEXT NOT NULL,
    is_read BOOLEAN NOT NULL DEFAULT FALSE,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
  );

  CREATE TABLE IF NOT EXISTS public.activity_logs (
    id TEXT PRIMARY KEY,
    project_id TEXT NOT NULL REFERENCES public.projects(id) ON DELETE CASCADE,
    actor_id TEXT REFERENCES public.users(id) ON DELETE SET NULL,
    action TEXT NOT NULL,
    metadata JSONB NOT NULL DEFAULT '{}'::jsonb,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
  );

  ALTER TABLE public.users ADD COLUMN IF NOT EXISTS auth_provider TEXT NOT NULL DEFAULT 'local';
  ALTER TABLE public.users ADD COLUMN IF NOT EXISTS google_id TEXT;
  ALTER TABLE public.users ALTER COLUMN password_hash DROP NOT NULL;

  ALTER TABLE public.kanban_columns ADD COLUMN IF NOT EXISTS is_archived BOOLEAN NOT NULL DEFAULT FALSE;
  ALTER TABLE public.kanban_columns ADD COLUMN IF NOT EXISTS wip_limit INTEGER;

  ALTER TABLE public.tasks ADD COLUMN IF NOT EXISTS is_archived BOOLEAN NOT NULL DEFAULT FALSE;

  CREATE INDEX IF NOT EXISTS idx_users_email_lower ON public.users (LOWER(email));
  CREATE INDEX IF NOT EXISTS idx_project_invites_token ON public.project_invites(token);
  CREATE INDEX IF NOT EXISTS idx_project_invites_email ON public.project_invites (LOWER(email));
  CREATE INDEX IF NOT EXISTS idx_kanban_columns_project ON public.kanban_columns(project_id, position);
  CREATE INDEX IF NOT EXISTS idx_tasks_project_col ON public.tasks(project_id, column_id, position);
  CREATE INDEX IF NOT EXISTS idx_tasks_archived ON public.tasks(project_id, is_archived);
  CREATE INDEX IF NOT EXISTS idx_task_assignees_user ON public.task_assignees(user_id);
  CREATE INDEX IF NOT EXISTS idx_task_checklists_task ON public.task_checklists(task_id, position);
  CREATE INDEX IF NOT EXISTS idx_task_comments_task ON public.task_comments(task_id, created_at);
  CREATE INDEX IF NOT EXISTS idx_task_attachments_task ON public.task_attachments(task_id, created_at);
  CREATE INDEX IF NOT EXISTS idx_notifications_user_read ON public.notifications(user_id, is_read, created_at DESC);
  CREATE INDEX IF NOT EXISTS idx_activity_logs_project ON public.activity_logs(project_id, created_at DESC);
`;

export function ensureSchema(): Promise<void> {
  if (!globalForPg.__fieldboardInitPromise) {
    globalForPg.__fieldboardInitPromise = (async () => {
      const pool = getPool();

      const checkRes = await pool.query<{
        has_users: boolean;
        has_att: boolean;
        has_notif: boolean;
        has_invites: boolean;
      }>(`
        SELECT
          (to_regclass('public.users') IS NOT NULL) AS has_users,
          (to_regclass('public.task_attachments') IS NOT NULL) AS has_att,
          (to_regclass('public.notifications') IS NOT NULL) AS has_notif,
          (to_regclass('public.project_invites') IS NOT NULL) AS has_invites
      `);
      const checkRow = checkRes.rows[0];

      if (
        checkRow?.has_users &&
        checkRow.has_att &&
        checkRow.has_notif &&
        checkRow.has_invites
      ) {
        const seedRes = await pool.query<{ has_seed: boolean }>(
          `SELECT EXISTS(SELECT 1 FROM public.users LIMIT 1) AS has_seed`
        );
        if (seedRes.rows[0]?.has_seed) {
          return;
        }
      }

      const client = await pool.connect();
      try {
        await client.query('BEGIN');
        await client.query('SELECT pg_advisory_xact_lock(948270)');
        await client.query(SCHEMA_SQL);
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
      await seedIfEmpty(pool);
    })().catch((err) => {
      globalForPg.__fieldboardInitPromise = undefined;
      throw err;
    });
  }
  return globalForPg.__fieldboardInitPromise;
}

export async function query<T extends QueryResultRow = QueryResultRow>(
  text: string,
  params?: unknown[]
): Promise<QueryResult<T>> {
  await ensureSchema();
  return getPool().query<T>(text, params);
}

export async function withTransaction<T>(
  fn: (client: PoolClient) => Promise<T>
): Promise<T> {
  await ensureSchema();
  const client = await getPool().connect();
  try {
    await client.query('BEGIN');
    const result = await fn(client);
    await client.query('COMMIT');
    return result;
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
