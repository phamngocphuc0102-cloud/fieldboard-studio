import crypto from 'node:crypto';
import { query } from './db';
import { mapUserRow, type UserRow } from './auth';
import { emitProjectEvent } from './realtime';
import type { ActivityLog, User } from './types';

export async function logActivity(
  projectId: string,
  actorId: string | null,
  action: string,
  metadata: Record<string, unknown> = {}
): Promise<ActivityLog> {
  const id = crypto.randomUUID();
  const createdAt = new Date().toISOString();

  await query(
    `INSERT INTO public.activity_logs (id, project_id, actor_id, action, metadata, created_at)
     VALUES ($1, $2, $3, $4, $5::jsonb, $6)`,
    [id, projectId, actorId, action, JSON.stringify(metadata), createdAt]
  );

  let actor: User | null = null;
  if (actorId) {
    const actorRes = await query<UserRow>(
      `SELECT id, email, full_name, avatar_url, role_title, auth_provider, google_id, created_at
       FROM public.users WHERE id = $1`,
      [actorId]
    );
    if (actorRes.rows[0]) {
      actor = mapUserRow(actorRes.rows[0]);
    }
  }

  const log: ActivityLog = {
    id,
    projectId,
    actorId,
    action,
    metadata,
    createdAt,
    actor,
  };

  emitProjectEvent(projectId, 'activity', log);
  return log;
}
