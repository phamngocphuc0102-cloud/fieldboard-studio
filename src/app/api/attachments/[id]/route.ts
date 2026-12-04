import { NextRequest, NextResponse } from 'next/server';
import { query } from '@/lib/db';
import { requireProjectMember, requireUser } from '@/lib/auth';
import { getTaskById } from '@/lib/queries';
import { logActivity } from '@/lib/activity';
import { emitProjectEvent } from '@/lib/realtime';

export const dynamic = 'force-dynamic';

export async function DELETE(
  req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  const auth = await requireUser(req);
  if (auth.error) return auth.error;

  const { id } = await context.params;
  const existingRes = await query<{
    id: string;
    task_id: string;
    file_name: string;
    project_id: string;
    task_title: string;
  }>(
    `SELECT att.id, att.task_id, att.file_name, t.project_id, t.title AS task_title
     FROM public.task_attachments att
     JOIN public.tasks t ON t.id = att.task_id
     WHERE att.id = $1`,
    [id]
  );

  const existing = existingRes.rows[0];
  if (!existing) {
    return NextResponse.json(
      { error: 'Không tìm thấy tệp đính kèm.' },
      { status: 404 }
    );
  }

  const memberCheck = await requireProjectMember(existing.project_id, auth.user.id);
  if (memberCheck.error) return memberCheck.error;

  const now = new Date().toISOString();
  await query('DELETE FROM public.task_attachments WHERE id = $1', [id]);
  await query('UPDATE public.tasks SET updated_at = $1 WHERE id = $2', [
    now,
    existing.task_id,
  ]);
  await query('UPDATE public.projects SET updated_at = $1 WHERE id = $2', [
    now,
    existing.project_id,
  ]);

  const task = (await getTaskById(existing.task_id))!;
  await logActivity(existing.project_id, auth.user.id, 'attachment.deleted', {
    taskId: existing.task_id,
    taskTitle: existing.task_title,
    fileName: existing.file_name,
  });
  emitProjectEvent(existing.project_id, 'task:updated', task);

  return NextResponse.json(
    { ok: true, taskId: existing.task_id, task },
    { status: 200 }
  );
}
