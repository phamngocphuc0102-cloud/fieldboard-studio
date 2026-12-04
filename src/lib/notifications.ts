import crypto from 'node:crypto';
import { query } from './db';
import { emitProjectEvent } from './realtime';
import type { AuthProvider, NotificationItem, User } from './types';

export interface CreateNotificationInput {
  userId: string;
  projectId?: string | null;
  taskId?: string | null;
  actorId?: string | null;
  type: string;
  message: string;
}

interface NotificationJoinRow {
  id: string;
  user_id: string;
  project_id: string | null;
  project_name: string | null;
  task_id: string | null;
  task_title: string | null;
  actor_id: string | null;
  type: string;
  message: string;
  is_read: boolean;
  created_at: string;
  u_id: string | null;
  u_email: string | null;
  u_full_name: string | null;
  u_avatar_url: string | null;
  u_role_title: string | null;
  u_auth_provider: AuthProvider | null;
  u_google_id: string | null;
  u_created_at: string | null;
}

function mapNotificationRow(r: NotificationJoinRow): NotificationItem {
  const actor: User | null = r.u_id
    ? {
        id: r.u_id,
        email: r.u_email!,
        fullName: r.u_full_name!,
        avatarUrl: r.u_avatar_url,
        roleTitle: r.u_role_title!,
        authProvider: r.u_auth_provider ?? 'local',
        googleId: r.u_google_id,
        createdAt: String(r.u_created_at!),
      }
    : null;

  return {
    id: r.id,
    userId: r.user_id,
    projectId: r.project_id,
    projectName: r.project_name,
    taskId: r.task_id,
    taskTitle: r.task_title,
    actorId: r.actor_id,
    actor,
    type: r.type,
    message: r.message,
    isRead: Boolean(r.is_read),
    createdAt: String(r.created_at),
  };
}

export async function createNotification(
  input: CreateNotificationInput
): Promise<NotificationItem | null> {
  if (!input.userId) return null;
  if (input.actorId && input.actorId === input.userId) return null;

  const id = crypto.randomUUID();
  const createdAt = new Date().toISOString();

  await query(
    `INSERT INTO public.notifications
       (id, user_id, project_id, task_id, actor_id, type, message, is_read, created_at)
     VALUES ($1, $2, $3, $4, $5, $6, $7, FALSE, $8)`,
    [
      id,
      input.userId,
      input.projectId ?? null,
      input.taskId ?? null,
      input.actorId ?? null,
      input.type,
      input.message,
      createdAt,
    ]
  );

  const res = await query<NotificationJoinRow>(
    `SELECT
       n.id, n.user_id, n.project_id, p.name AS project_name,
       n.task_id, t.title AS task_title, n.actor_id, n.type, n.message, n.is_read, n.created_at,
       u.id AS u_id, u.email AS u_email, u.full_name AS u_full_name,
       u.avatar_url AS u_avatar_url, u.role_title AS u_role_title,
       u.auth_provider AS u_auth_provider, u.google_id AS u_google_id, u.created_at AS u_created_at
     FROM public.notifications n
     LEFT JOIN public.projects p ON p.id = n.project_id
     LEFT JOIN public.tasks t ON t.id = n.task_id
     LEFT JOIN public.users u ON u.id = n.actor_id
     WHERE n.id = $1`,
    [id]
  );

  const item = res.rows[0] ? mapNotificationRow(res.rows[0]) : null;
  if (item && input.projectId) {
    emitProjectEvent(input.projectId, 'notification:created', item);
  }
  return item;
}

export async function createNotificationsForUsers(
  userIds: string[],
  input: Omit<CreateNotificationInput, 'userId'>
): Promise<void> {
  const uniqueIds = Array.from(
    new Set(userIds.filter((uid) => Boolean(uid) && uid !== input.actorId))
  );
  if (uniqueIds.length === 0) return;

  await Promise.all(
    uniqueIds.map((userId) =>
      createNotification({
        ...input,
        userId,
      })
    )
  );
}

export async function listNotificationsForUser(
  userId: string,
  limit = 30
): Promise<{ notifications: NotificationItem[]; unreadCount: number }> {
  const safeLimit = Number.isFinite(limit) && limit > 0 ? Math.min(limit, 100) : 30;

  const [listRes, countRes] = await Promise.all([
    query<NotificationJoinRow>(
      `SELECT
         n.id, n.user_id, n.project_id, p.name AS project_name,
         n.task_id, t.title AS task_title, n.actor_id, n.type, n.message, n.is_read, n.created_at,
         u.id AS u_id, u.email AS u_email, u.full_name AS u_full_name,
         u.avatar_url AS u_avatar_url, u.role_title AS u_role_title,
         u.auth_provider AS u_auth_provider, u.google_id AS u_google_id, u.created_at AS u_created_at
       FROM public.notifications n
       LEFT JOIN public.projects p ON p.id = n.project_id
       LEFT JOIN public.tasks t ON t.id = n.task_id
       LEFT JOIN public.users u ON u.id = n.actor_id
       WHERE n.user_id = $1
       ORDER BY n.created_at DESC
       LIMIT $2`,
      [userId, safeLimit]
    ),
    query<{ count: number }>(
      `SELECT COUNT(*)::int AS count
       FROM public.notifications
       WHERE user_id = $1 AND is_read = FALSE`,
      [userId]
    ),
  ]);

  return {
    notifications: listRes.rows.map(mapNotificationRow),
    unreadCount: Number(countRes.rows[0]?.count ?? 0),
  };
}

export async function markNotificationRead(
  userId: string,
  notificationId: string
): Promise<boolean> {
  const res = await query(
    `UPDATE public.notifications
     SET is_read = TRUE
     WHERE id = $1 AND user_id = $2`,
    [notificationId, userId]
  );
  return (res.rowCount ?? 0) > 0;
}

export async function markAllNotificationsRead(userId: string): Promise<number> {
  const res = await query(
    `UPDATE public.notifications
     SET is_read = TRUE
     WHERE user_id = $1 AND is_read = FALSE`,
    [userId]
  );
  return res.rowCount ?? 0;
}
