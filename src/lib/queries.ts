import { query } from './db';
import { mapUserRow } from './auth';
import type {
  ActivityLog,
  Assignee,
  AuthProvider,
  ChecklistItem,
  Column,
  Comment,
  DashboardData,
  DashboardTaskSummary,
  Member,
  Project,
  ProjectDetailData,
  ProjectRole,
  ProjectSummary,
  Task,
  TaskAttachment,
  TaskPriority,
  User,
} from './types';

export const DONE_COLUMN_REGEX = /hoàn thành|hoàn tất|done|xong|completed/i;

export function isDoneColumnTitle(title: string): boolean {
  return DONE_COLUMN_REGEX.test(title.trim());
}

function parseJsonArray(raw: unknown): string[] {
  if (Array.isArray(raw)) {
    return raw.filter((x): x is string => typeof x === 'string');
  }
  if (typeof raw === 'string') {
    try {
      const parsed = JSON.parse(raw);
      return Array.isArray(parsed)
        ? parsed.filter((x): x is string => typeof x === 'string')
        : [];
    } catch {
      return [];
    }
  }
  return [];
}

function parseJsonObject(raw: unknown): Record<string, unknown> {
  if (raw && typeof raw === 'object' && !Array.isArray(raw)) {
    return raw as Record<string, unknown>;
  }
  if (typeof raw === 'string') {
    try {
      const parsed = JSON.parse(raw);
      return parsed && typeof parsed === 'object' && !Array.isArray(parsed)
        ? (parsed as Record<string, unknown>)
        : {};
    } catch {
      return {};
    }
  }
  return {};
}

interface RawUserJoin {
  u_id: string;
  u_email: string;
  u_full_name: string;
  u_avatar_url: string | null;
  u_role_title: string;
  u_auth_provider?: AuthProvider | null;
  u_google_id?: string | null;
  u_created_at: string;
}

function userFromJoin(r: RawUserJoin): User {
  return mapUserRow({
    id: r.u_id,
    email: r.u_email,
    full_name: r.u_full_name,
    avatar_url: r.u_avatar_url,
    role_title: r.u_role_title,
    auth_provider: r.u_auth_provider ?? 'local',
    google_id: r.u_google_id ?? null,
    created_at: String(r.u_created_at),
  });
}

export async function getAssigneesForTaskIds(
  taskIds: string[]
): Promise<Map<string, Assignee[]>> {
  const result = new Map<string, Assignee[]>();
  if (taskIds.length === 0) return result;

  const res = await query<
    RawUserJoin & {
      task_id: string;
      user_id: string;
      assigned_by: string | null;
      assigned_at: string;
      assigned_by_name: string | null;
    }
  >(
    `SELECT
       ta.task_id, ta.user_id, ta.assigned_by, ta.assigned_at,
       ab.full_name AS assigned_by_name,
       u.id AS u_id, u.email AS u_email, u.full_name AS u_full_name,
       u.avatar_url AS u_avatar_url, u.role_title AS u_role_title,
       u.auth_provider AS u_auth_provider, u.google_id AS u_google_id, u.created_at AS u_created_at
     FROM public.task_assignees ta
     JOIN public.users u ON u.id = ta.user_id
     LEFT JOIN public.users ab ON ab.id = ta.assigned_by
     WHERE ta.task_id = ANY($1::text[])
     ORDER BY ta.assigned_at ASC`,
    [taskIds]
  );

  for (const r of res.rows) {
    const list = result.get(r.task_id) ?? [];
    list.push({
      taskId: r.task_id,
      userId: r.user_id,
      assignedBy: r.assigned_by,
      assignedByName: r.assigned_by_name,
      assignedAt: String(r.assigned_at),
      user: userFromJoin(r),
    });
    result.set(r.task_id, list);
  }
  return result;
}

export async function getAttachmentsForTaskIds(
  taskIds: string[]
): Promise<Map<string, TaskAttachment[]>> {
  const result = new Map<string, TaskAttachment[]>();
  if (taskIds.length === 0) return result;

  const res = await query<{
    id: string;
    task_id: string;
    uploaded_by: string | null;
    uploaded_by_name: string | null;
    file_name: string;
    mime_type: string;
    file_size: number;
    data_url: string;
    created_at: string;
  }>(
    `SELECT
       att.id, att.task_id, att.uploaded_by, u.full_name AS uploaded_by_name,
       att.file_name, att.mime_type, att.file_size, att.data_url, att.created_at
     FROM public.task_attachments att
     LEFT JOIN public.users u ON u.id = att.uploaded_by
     WHERE att.task_id = ANY($1::text[])
     ORDER BY att.created_at ASC`,
    [taskIds]
  );

  for (const a of res.rows) {
    const list = result.get(a.task_id) ?? [];
    list.push({
      id: a.id,
      taskId: a.task_id,
      uploadedBy: a.uploaded_by,
      uploadedByName: a.uploaded_by_name,
      fileName: a.file_name,
      mimeType: a.mime_type,
      fileSize: Number(a.file_size),
      dataUrl: a.data_url,
      createdAt: String(a.created_at),
    });
    result.set(a.task_id, list);
  }

  return result;
}

export async function getTaskById(taskId: string): Promise<Task | null> {
  const taskRes = await query<{
    id: string;
    project_id: string;
    column_id: string;
    title: string;
    description: string;
    priority: TaskPriority;
    labels: unknown;
    cover: string | null;
    due_date: string | null;
    position: number;
    is_archived: boolean;
    created_by: string;
    created_at: string;
    updated_at: string;
  }>(
    `SELECT id, project_id, column_id, title, description, priority, labels, cover,
            due_date, position, is_archived, created_by, created_at, updated_at
     FROM public.tasks WHERE id = $1`,
    [taskId]
  );

  const row = taskRes.rows[0];
  if (!row) return null;

  const [assigneesMap, attachmentsMap, clRes, cmRes] = await Promise.all([
    getAssigneesForTaskIds([taskId]),
    getAttachmentsForTaskIds([taskId]),
    query<{
      id: string;
      task_id: string;
      content: string;
      is_done: boolean;
      position: number;
      created_at: string;
    }>(
      `SELECT id, task_id, content, is_done, position, created_at
       FROM public.task_checklists WHERE task_id = $1
       ORDER BY position ASC, created_at ASC`,
      [taskId]
    ),
    query<
      RawUserJoin & {
        id: string;
        task_id: string;
        user_id: string;
        content: string;
        created_at: string;
      }
    >(
      `SELECT
         tc.id, tc.task_id, tc.user_id, tc.content, tc.created_at,
         u.id AS u_id, u.email AS u_email, u.full_name AS u_full_name,
         u.avatar_url AS u_avatar_url, u.role_title AS u_role_title,
         u.auth_provider AS u_auth_provider, u.google_id AS u_google_id, u.created_at AS u_created_at
       FROM public.task_comments tc
       JOIN public.users u ON u.id = tc.user_id
       WHERE tc.task_id = $1
       ORDER BY tc.created_at ASC`,
      [taskId]
    ),
  ]);

  const checklists: ChecklistItem[] = clRes.rows.map((c) => ({
    id: c.id,
    taskId: c.task_id,
    content: c.content,
    isDone: Boolean(c.is_done),
    position: Number(c.position),
    createdAt: String(c.created_at),
  }));

  const comments: Comment[] = cmRes.rows.map((c) => ({
    id: c.id,
    taskId: c.task_id,
    userId: c.user_id,
    content: c.content,
    createdAt: String(c.created_at),
    user: userFromJoin(c),
  }));

  return {
    id: row.id,
    projectId: row.project_id,
    columnId: row.column_id,
    title: row.title,
    description: row.description,
    priority: row.priority,
    labels: parseJsonArray(row.labels),
    cover: row.cover,
    dueDate: row.due_date ? String(row.due_date) : null,
    position: Number(row.position),
    isArchived: Boolean(row.is_archived),
    createdBy: row.created_by,
    createdAt: String(row.created_at),
    updatedAt: String(row.updated_at),
    assignees: assigneesMap.get(taskId) ?? [],
    checklists,
    comments,
    attachments: attachmentsMap.get(taskId) ?? [],
  };
}

export async function getProjectActivities(
  projectId: string,
  limit = 50
): Promise<ActivityLog[]> {
  const safeLimit = Number.isFinite(limit) && limit > 0 ? Math.min(limit, 200) : 50;
  const res = await query<{
    id: string;
    project_id: string;
    actor_id: string | null;
    action: string;
    metadata: unknown;
    created_at: string;
    u_id: string | null;
    u_email: string | null;
    u_full_name: string | null;
    u_avatar_url: string | null;
    u_role_title: string | null;
    u_auth_provider: AuthProvider | null;
    u_google_id: string | null;
    u_created_at: string | null;
  }>(
    `SELECT
       al.id, al.project_id, al.actor_id, al.action, al.metadata, al.created_at,
       u.id AS u_id, u.email AS u_email, u.full_name AS u_full_name,
       u.avatar_url AS u_avatar_url, u.role_title AS u_role_title,
       u.auth_provider AS u_auth_provider, u.google_id AS u_google_id, u.created_at AS u_created_at
     FROM public.activity_logs al
     LEFT JOIN public.users u ON u.id = al.actor_id
     WHERE al.project_id = $1
     ORDER BY al.created_at DESC
     LIMIT $2`,
    [projectId, safeLimit]
  );

  return res.rows.map((r) => ({
    id: r.id,
    projectId: r.project_id,
    actorId: r.actor_id,
    action: r.action,
    metadata: parseJsonObject(r.metadata),
    createdAt: String(r.created_at),
    actor: r.u_id
      ? mapUserRow({
          id: r.u_id,
          email: r.u_email!,
          full_name: r.u_full_name!,
          avatar_url: r.u_avatar_url,
          role_title: r.u_role_title!,
          auth_provider: r.u_auth_provider ?? 'local',
          google_id: r.u_google_id ?? null,
          created_at: String(r.u_created_at!),
        })
      : null,
  }));
}

export async function getProjectMembers(projectId: string): Promise<Member[]> {
  const res = await query<
    RawUserJoin & {
      project_id: string;
      user_id: string;
      role: ProjectRole;
      joined_at: string;
    }
  >(
    `SELECT
       pm.project_id, pm.user_id, pm.role, pm.joined_at,
       u.id AS u_id, u.email AS u_email, u.full_name AS u_full_name,
       u.avatar_url AS u_avatar_url, u.role_title AS u_role_title,
       u.auth_provider AS u_auth_provider, u.google_id AS u_google_id, u.created_at AS u_created_at
     FROM public.project_members pm
     JOIN public.users u ON u.id = pm.user_id
     WHERE pm.project_id = $1
     ORDER BY CASE WHEN pm.role = 'leader' THEN 0 ELSE 1 END, pm.joined_at ASC`,
    [projectId]
  );

  return res.rows.map((r) => ({
    projectId: r.project_id,
    userId: r.user_id,
    role: r.role,
    joinedAt: String(r.joined_at),
    user: userFromJoin(r),
  }));
}

export async function getProjectDetailData(
  projectId: string,
  myRole: ProjectRole,
  options?: { includeArchived?: boolean }
): Promise<ProjectDetailData | null> {
  const projRes = await query<{
    id: string;
    name: string;
    description: string;
    cover: string | null;
    owner_id: string;
    created_at: string;
    updated_at: string;
  }>(
    `SELECT id, name, description, cover, owner_id, created_at, updated_at
     FROM public.projects WHERE id = $1`,
    [projectId]
  );

  const projRow = projRes.rows[0];
  if (!projRow) return null;

  const project: Project = {
    id: projRow.id,
    name: projRow.name,
    description: projRow.description,
    cover: projRow.cover,
    ownerId: projRow.owner_id,
    createdAt: String(projRow.created_at),
    updatedAt: String(projRow.updated_at),
  };

  const [members, colRes, taskRes, activities] = await Promise.all([
    getProjectMembers(projectId),
    query<{
      id: string;
      project_id: string;
      title: string;
      position: number;
      is_archived: boolean;
      wip_limit: number | null;
      created_at: string;
    }>(
      `SELECT id, project_id, title, position, is_archived, wip_limit, created_at
       FROM public.kanban_columns
       WHERE project_id = $1 AND is_archived = FALSE
       ORDER BY position ASC, created_at ASC`,
      [projectId]
    ),
    query<{
      id: string;
      project_id: string;
      column_id: string;
      title: string;
      description: string;
      priority: TaskPriority;
      labels: unknown;
      cover: string | null;
      due_date: string | null;
      position: number;
      is_archived: boolean;
      created_by: string;
      created_at: string;
      updated_at: string;
    }>(
      `SELECT id, project_id, column_id, title, description, priority, labels, cover,
              due_date, position, is_archived, created_by, created_at, updated_at
       FROM public.tasks
       WHERE project_id = $1
       ORDER BY position ASC, created_at ASC`,
      [projectId]
    ),
    getProjectActivities(projectId, 50),
  ]);

  const columns: Column[] = colRes.rows.map((c) => ({
    id: c.id,
    projectId: c.project_id,
    title: c.title,
    position: Number(c.position),
    isArchived: Boolean(c.is_archived),
    wipLimit: c.wip_limit !== null && c.wip_limit !== undefined ? Number(c.wip_limit) : null,
    createdAt: String(c.created_at),
  }));

  const taskRows = taskRes.rows;
  const taskIds = taskRows.map((t) => t.id);

  const checklistsMap = new Map<string, ChecklistItem[]>();
  const commentsMap = new Map<string, Comment[]>();

  const [assigneesMap, attachmentsMap] = await Promise.all([
    getAssigneesForTaskIds(taskIds),
    getAttachmentsForTaskIds(taskIds),
  ]);

  if (taskIds.length > 0) {
    const [clRes, cmRes] = await Promise.all([
      query<{
        id: string;
        task_id: string;
        content: string;
        is_done: boolean;
        position: number;
        created_at: string;
      }>(
        `SELECT id, task_id, content, is_done, position, created_at
         FROM public.task_checklists
         WHERE task_id = ANY($1::text[])
         ORDER BY position ASC, created_at ASC`,
        [taskIds]
      ),
      query<
        RawUserJoin & {
          id: string;
          task_id: string;
          user_id: string;
          content: string;
          created_at: string;
        }
      >(
        `SELECT
           tc.id, tc.task_id, tc.user_id, tc.content, tc.created_at,
           u.id AS u_id, u.email AS u_email, u.full_name AS u_full_name,
           u.avatar_url AS u_avatar_url, u.role_title AS u_role_title,
           u.auth_provider AS u_auth_provider, u.google_id AS u_google_id, u.created_at AS u_created_at
         FROM public.task_comments tc
         JOIN public.users u ON u.id = tc.user_id
         WHERE tc.task_id = ANY($1::text[])
         ORDER BY tc.created_at ASC`,
        [taskIds]
      ),
    ]);

    for (const c of clRes.rows) {
      const list = checklistsMap.get(c.task_id) ?? [];
      list.push({
        id: c.id,
        taskId: c.task_id,
        content: c.content,
        isDone: Boolean(c.is_done),
        position: Number(c.position),
        createdAt: String(c.created_at),
      });
      checklistsMap.set(c.task_id, list);
    }

    for (const c of cmRes.rows) {
      const list = commentsMap.get(c.task_id) ?? [];
      list.push({
        id: c.id,
        taskId: c.task_id,
        userId: c.user_id,
        content: c.content,
        createdAt: String(c.created_at),
        user: userFromJoin(c),
      });
      commentsMap.set(c.task_id, list);
    }
  }

  const allMappedTasks: Task[] = taskRows.map((t) => ({
    id: t.id,
    projectId: t.project_id,
    columnId: t.column_id,
    title: t.title,
    description: t.description,
    priority: t.priority,
    labels: parseJsonArray(t.labels),
    cover: t.cover,
    dueDate: t.due_date ? String(t.due_date) : null,
    position: Number(t.position),
    isArchived: Boolean(t.is_archived),
    createdBy: t.created_by,
    createdAt: String(t.created_at),
    updatedAt: String(t.updated_at),
    assignees: assigneesMap.get(t.id) ?? [],
    checklists: checklistsMap.get(t.id) ?? [],
    comments: commentsMap.get(t.id) ?? [],
    attachments: attachmentsMap.get(t.id) ?? [],
  }));

  const archivedTasks = allMappedTasks.filter((t) => t.isArchived);
  const tasks = options?.includeArchived
    ? allMappedTasks
    : allMappedTasks.filter((t) => !t.isArchived);

  return {
    project,
    myRole,
    members,
    columns,
    tasks,
    archivedTasks,
    activities,
  };
}

export async function listProjectsForUser(userId: string): Promise<ProjectSummary[]> {
  const projRes = await query<{
    id: string;
    name: string;
    description: string;
    cover: string | null;
    owner_id: string;
    created_at: string;
    updated_at: string;
    my_role: ProjectRole;
    member_count: number;
    task_count: number;
  }>(
    `SELECT
       p.id, p.name, p.description, p.cover, p.owner_id, p.created_at, p.updated_at,
       pm.role AS my_role,
       (SELECT COUNT(*)::int FROM public.project_members pm2 WHERE pm2.project_id = p.id) AS member_count,
       (SELECT COUNT(*)::int FROM public.tasks t WHERE t.project_id = p.id AND t.is_archived = FALSE) AS task_count
     FROM public.projects p
     JOIN public.project_members pm ON pm.project_id = p.id AND pm.user_id = $1
     ORDER BY p.updated_at DESC`,
    [userId]
  );

  const projectRows = projRes.rows;
  if (projectRows.length === 0) return [];

  const projectIds = projectRows.map((p) => p.id);
  const taskColsRes = await query<{ project_id: string; column_title: string }>(
    `SELECT t.project_id, kc.title AS column_title
     FROM public.tasks t
     JOIN public.kanban_columns kc ON kc.id = t.column_id
     WHERE t.project_id = ANY($1::text[]) AND t.is_archived = FALSE`,
    [projectIds]
  );

  const doneCountByProject = new Map<string, number>();
  for (const row of taskColsRes.rows) {
    if (isDoneColumnTitle(row.column_title)) {
      doneCountByProject.set(
        row.project_id,
        (doneCountByProject.get(row.project_id) ?? 0) + 1
      );
    }
  }

  return projectRows.map((p) => ({
    id: p.id,
    name: p.name,
    description: p.description,
    cover: p.cover,
    ownerId: p.owner_id,
    createdAt: String(p.created_at),
    updatedAt: String(p.updated_at),
    role: p.my_role,
    memberCount: Number(p.member_count),
    taskCount: Number(p.task_count),
    doneCount: doneCountByProject.get(p.id) ?? 0,
  }));
}

async function mapDashboardTaskSummaries(
  rows: Array<{
    id: string;
    project_id: string;
    project_name: string;
    column_id: string;
    column_title: string;
    title: string;
    priority: TaskPriority;
    labels: unknown;
    cover: string | null;
    due_date: string | null;
    updated_at: string;
    checklist_total: number;
    checklist_done: number;
    comment_count: number;
  }>
): Promise<DashboardTaskSummary[]> {
  const taskIds = rows.map((r) => r.id);
  const assigneesMap = await getAssigneesForTaskIds(taskIds);

  return rows.map((r) => ({
    id: r.id,
    projectId: r.project_id,
    projectName: r.project_name,
    columnId: r.column_id,
    columnTitle: r.column_title,
    isDone: isDoneColumnTitle(r.column_title),
    title: r.title,
    priority: r.priority,
    labels: parseJsonArray(r.labels),
    cover: r.cover,
    dueDate: r.due_date ? String(r.due_date) : null,
    updatedAt: String(r.updated_at),
    assignees: assigneesMap.get(r.id) ?? [],
    checklistTotal: Number(r.checklist_total),
    checklistDone: Number(r.checklist_done),
    commentCount: Number(r.comment_count),
  }));
}

export async function getDashboardData(user: User): Promise<DashboardData> {
  const projects = await listProjectsForUser(user.id);
  const projectIds = projects.map((p) => p.id);

  let inProgress = 0;
  let dueSoonOrOverdue = 0;
  let completed = 0;

  if (projectIds.length > 0) {
    const allTasksRes = await query<{
      due_date: string | null;
      column_title: string;
    }>(
      `SELECT t.due_date, kc.title AS column_title
       FROM public.tasks t
       JOIN public.kanban_columns kc ON kc.id = t.column_id
       WHERE t.project_id = ANY($1::text[]) AND t.is_archived = FALSE`,
      [projectIds]
    );

    const soonThreshold = Date.now() + 48 * 60 * 60 * 1000;
    for (const t of allTasksRes.rows) {
      if (isDoneColumnTitle(t.column_title)) {
        completed += 1;
      } else {
        inProgress += 1;
        if (t.due_date) {
          const dueMs = Date.parse(String(t.due_date));
          if (!Number.isNaN(dueMs) && dueMs <= soonThreshold) {
            dueSoonOrOverdue += 1;
          }
        }
      }
    }
  }

  type DashboardRow = {
    id: string;
    project_id: string;
    project_name: string;
    column_id: string;
    column_title: string;
    title: string;
    priority: TaskPriority;
    labels: unknown;
    cover: string | null;
    due_date: string | null;
    updated_at: string;
    checklist_total: number;
    checklist_done: number;
    comment_count: number;
  };

  const [assignedRes, delegatedRes] = await Promise.all([
    query<DashboardRow>(
      `SELECT
         t.id, t.project_id, p.name AS project_name, t.column_id, kc.title AS column_title,
         t.title, t.priority, t.labels, t.cover, t.due_date, t.updated_at,
         (SELECT COUNT(*)::int FROM public.task_checklists cl WHERE cl.task_id = t.id) AS checklist_total,
         (SELECT COUNT(*)::int FROM public.task_checklists cl WHERE cl.task_id = t.id AND cl.is_done = TRUE) AS checklist_done,
         (SELECT COUNT(*)::int FROM public.task_comments cm WHERE cm.task_id = t.id) AS comment_count
       FROM public.task_assignees ta
       JOIN public.tasks t ON t.id = ta.task_id
       JOIN public.projects p ON p.id = t.project_id
       JOIN public.kanban_columns kc ON kc.id = t.column_id
       JOIN public.project_members pm ON pm.project_id = t.project_id AND pm.user_id = $1
       WHERE ta.user_id = $2 AND t.is_archived = FALSE
       ORDER BY CASE WHEN t.due_date IS NULL THEN 1 ELSE 0 END, t.due_date ASC, t.updated_at DESC`,
      [user.id, user.id]
    ),
    query<DashboardRow>(
      `SELECT
         t.id, t.project_id, p.name AS project_name, t.column_id, kc.title AS column_title,
         t.title, t.priority, t.labels, t.cover, t.due_date, t.updated_at,
         (SELECT COUNT(*)::int FROM public.task_checklists cl WHERE cl.task_id = t.id) AS checklist_total,
         (SELECT COUNT(*)::int FROM public.task_checklists cl WHERE cl.task_id = t.id AND cl.is_done = TRUE) AS checklist_done,
         (SELECT COUNT(*)::int FROM public.task_comments cm WHERE cm.task_id = t.id) AS comment_count
       FROM public.tasks t
       JOIN public.projects p ON p.id = t.project_id
       JOIN public.kanban_columns kc ON kc.id = t.column_id
       JOIN public.project_members pm ON pm.project_id = t.project_id AND pm.user_id = $1
       WHERE t.is_archived = FALSE
         AND EXISTS (
           SELECT 1 FROM public.task_assignees ta
           WHERE ta.task_id = t.id AND ta.assigned_by = $2 AND ta.user_id != $3
         )
       ORDER BY CASE WHEN t.due_date IS NULL THEN 1 ELSE 0 END, t.due_date ASC, t.updated_at DESC`,
      [user.id, user.id, user.id]
    ),
  ]);

  const [assignedToMe, delegatedByMe] = await Promise.all([
    mapDashboardTaskSummaries(assignedRes.rows),
    mapDashboardTaskSummaries(delegatedRes.rows),
  ]);

  assignedToMe.sort((a, b) => Number(a.isDone) - Number(b.isDone));
  delegatedByMe.sort((a, b) => Number(a.isDone) - Number(b.isDone));

  return {
    user,
    kpis: {
      inProgress,
      dueSoonOrOverdue,
      completed,
      totalProjects: projects.length,
    },
    projects,
    assignedToMe,
    delegatedByMe,
  };
}
