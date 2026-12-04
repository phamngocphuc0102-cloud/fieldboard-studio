import { NextRequest, NextResponse } from 'next/server';
import { query } from '@/lib/db';
import { requireProjectMember, requireUser } from '@/lib/auth';
import { getTaskById } from '@/lib/queries';
import { logActivity } from '@/lib/activity';
import { emitProjectEvent } from '@/lib/realtime';

export const dynamic = 'force-dynamic';

export async function PATCH(
  req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  const auth = await requireUser(req);
  if (auth.error) return auth.error;

  const { id } = await context.params;
  const existing = await getTaskById(id);
  if (!existing) {
    return NextResponse.json({ error: 'Không tìm thấy công việc.' }, { status: 404 });
  }

  const memberCheck = await requireProjectMember(existing.projectId, auth.user.id);
  if (memberCheck.error) return memberCheck.error;

  try {
    const body = (await req.json()) as { isArchived?: boolean };
    if (typeof body.isArchived !== 'boolean') {
      return NextResponse.json(
        { error: 'Trường isArchived phải là kiểu boolean.' },
        { status: 400 }
      );
    }

    const updatedAt = new Date().toISOString();
    await query(
      'UPDATE public.tasks SET is_archived = $1, updated_at = $2 WHERE id = $3',
      [body.isArchived, updatedAt, id]
    );
    await query('UPDATE public.projects SET updated_at = $1 WHERE id = $2', [
      updatedAt,
      existing.projectId,
    ]);

    const task = (await getTaskById(id))!;
    await logActivity(
      existing.projectId,
      auth.user.id,
      body.isArchived ? 'task.archived' : 'task.restored',
      {
        taskId: id,
        taskTitle: task.title,
      }
    );
    emitProjectEvent(existing.projectId, 'task:updated', task);

    return NextResponse.json({ task }, { status: 200 });
  } catch {
    return NextResponse.json(
      { error: 'Không thể cập nhật trạng thái lưu trữ của thẻ.' },
      { status: 400 }
    );
  }
}
