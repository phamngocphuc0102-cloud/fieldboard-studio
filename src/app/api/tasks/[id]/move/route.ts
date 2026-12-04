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
    const body = (await req.json()) as { columnId?: string; position?: number };
    const targetColumnId = body.columnId?.trim() ?? existing.columnId;
    const targetPosition =
      typeof body.position === 'number' && Number.isFinite(body.position)
        ? body.position
        : existing.position;

    const targetColRes = await query<{ id: string; title: string }>(
      'SELECT id, title FROM public.kanban_columns WHERE id = $1 AND project_id = $2',
      [targetColumnId, existing.projectId]
    );
    const targetCol = targetColRes.rows[0];
    if (!targetCol) {
      return NextResponse.json({ error: 'Cột đích không hợp lệ.' }, { status: 400 });
    }

    const fromColRes = await query<{ title: string }>(
      'SELECT title FROM public.kanban_columns WHERE id = $1',
      [existing.columnId]
    );
    const fromCol = fromColRes.rows[0];

    const updatedAt = new Date().toISOString();
    await query(
      'UPDATE public.tasks SET column_id = $1, position = $2, updated_at = $3 WHERE id = $4',
      [targetColumnId, targetPosition, updatedAt, id]
    );

    await query('UPDATE public.projects SET updated_at = $1 WHERE id = $2', [
      updatedAt,
      existing.projectId,
    ]);

    const task = (await getTaskById(id))!;
    if (targetColumnId !== existing.columnId) {
      await logActivity(existing.projectId, auth.user.id, 'task.moved', {
        taskId: id,
        taskTitle: existing.title,
        fromColumn: fromCol?.title ?? '',
        toColumn: targetCol.title,
      });
    }
    emitProjectEvent(existing.projectId, 'task:moved', task);

    return NextResponse.json({ task }, { status: 200 });
  } catch {
    return NextResponse.json(
      { error: 'Không thể di chuyển công việc.' },
      { status: 400 }
    );
  }
}
