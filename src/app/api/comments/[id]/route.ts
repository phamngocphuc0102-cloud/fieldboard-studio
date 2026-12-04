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
    user_id: string;
    project_id: string;
    task_title: string;
  }>(
    `SELECT tc.id, tc.task_id, tc.user_id, t.project_id, t.title AS task_title
     FROM public.task_comments tc
     JOIN public.tasks t ON t.id = tc.task_id
     WHERE tc.id = $1`,
    [id]
  );
  const existing = existingRes.rows[0];
  if (!existing) {
    return NextResponse.json({ error: 'Không tìm thấy bình luận.' }, { status: 404 });
  }

  const memberCheck = await requireProjectMember(existing.project_id, auth.user.id);
  if (memberCheck.error) return memberCheck.error;

  if (existing.user_id !== auth.user.id && memberCheck.role !== 'leader') {
    return NextResponse.json(
      {
        error:
          'Bạn chỉ có thể xóa bình luận của chính mình hoặc khi là Trưởng nhóm.',
      },
      { status: 403 }
    );
  }

  const now = new Date().toISOString();
  await query('DELETE FROM public.task_comments WHERE id = $1', [id]);
  await query('UPDATE public.tasks SET updated_at = $1 WHERE id = $2', [
    now,
    existing.task_id,
  ]);
  await query('UPDATE public.projects SET updated_at = $1 WHERE id = $2', [
    now,
    existing.project_id,
  ]);

  const task = (await getTaskById(existing.task_id))!;
  await logActivity(existing.project_id, auth.user.id, 'comment.deleted', {
    taskId: existing.task_id,
    taskTitle: existing.task_title,
  });
  emitProjectEvent(existing.project_id, 'task:updated', task);

  return NextResponse.json({ ok: true, taskId: existing.task_id }, { status: 200 });
}
