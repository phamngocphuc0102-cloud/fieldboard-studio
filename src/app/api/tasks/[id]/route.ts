import { NextRequest, NextResponse } from 'next/server';
import { query } from '@/lib/db';
import { requireProjectLeader, requireProjectMember, requireUser } from '@/lib/auth';
import { getTaskById } from '@/lib/queries';
import { logActivity } from '@/lib/activity';
import { emitProjectEvent } from '@/lib/realtime';
import type { TaskPriority } from '@/lib/types';

export const dynamic = 'force-dynamic';

const VALID_PRIORITIES = new Set<TaskPriority>(['low', 'medium', 'high', 'urgent']);

export async function GET(
  req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  const auth = await requireUser(req);
  if (auth.error) return auth.error;

  const { id } = await context.params;
  const task = await getTaskById(id);
  if (!task) {
    return NextResponse.json({ error: 'Không tìm thấy công việc.' }, { status: 404 });
  }

  const memberCheck = await requireProjectMember(task.projectId, auth.user.id);
  if (memberCheck.error) return memberCheck.error;

  return NextResponse.json({ task }, { status: 200 });
}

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
    const body = (await req.json()) as {
      title?: string;
      description?: string;
      priority?: TaskPriority;
      labels?: string[];
      cover?: string | null;
      dueDate?: string | null;
      columnId?: string;
      position?: number;
      isArchived?: boolean;
    };

    const nextTitle = body.title !== undefined ? body.title.trim() : existing.title;
    if (!nextTitle) {
      return NextResponse.json(
        { error: 'Tiêu đề công việc không được để trống.' },
        { status: 400 }
      );
    }

    const nextDescription =
      body.description !== undefined ? body.description : existing.description;
    const nextPriority: TaskPriority =
      body.priority && VALID_PRIORITIES.has(body.priority)
        ? body.priority
        : existing.priority;
    const nextLabels = Array.isArray(body.labels)
      ? body.labels.filter((x): x is string => typeof x === 'string' && x.trim().length > 0)
      : existing.labels;
    const nextCover = body.cover !== undefined ? body.cover : existing.cover;
    const nextDueDate = body.dueDate !== undefined ? body.dueDate : existing.dueDate;

    let nextColumnId = existing.columnId;
    if (body.columnId !== undefined && body.columnId !== existing.columnId) {
      const colRes = await query<{ id: string }>(
        'SELECT id FROM public.kanban_columns WHERE id = $1 AND project_id = $2',
        [body.columnId, existing.projectId]
      );
      if (!colRes.rows[0]) {
        return NextResponse.json(
          { error: 'Cột Kanban không hợp lệ.' },
          { status: 400 }
        );
      }
      nextColumnId = colRes.rows[0].id;
    }

    const nextPosition =
      typeof body.position === 'number' && Number.isFinite(body.position)
        ? body.position
        : existing.position;
    const nextIsArchived =
      typeof body.isArchived === 'boolean'
        ? body.isArchived
        : Boolean(existing.isArchived);
    const updatedAt = new Date().toISOString();

    await query(
      `UPDATE public.tasks
       SET title = $1, description = $2, priority = $3, labels = $4::jsonb, cover = $5,
           due_date = $6, column_id = $7, position = $8, is_archived = $9, updated_at = $10
       WHERE id = $11`,
      [
        nextTitle,
        nextDescription,
        nextPriority,
        JSON.stringify(nextLabels),
        nextCover,
        nextDueDate,
        nextColumnId,
        nextPosition,
        nextIsArchived,
        updatedAt,
        id,
      ]
    );

    await query('UPDATE public.projects SET updated_at = $1 WHERE id = $2', [
      updatedAt,
      existing.projectId,
    ]);

    const task = (await getTaskById(id))!;
    await logActivity(existing.projectId, auth.user.id, 'task.updated', {
      taskId: id,
      taskTitle: nextTitle,
    });
    emitProjectEvent(existing.projectId, 'task:updated', task);

    return NextResponse.json({ task }, { status: 200 });
  } catch {
    return NextResponse.json(
      { error: 'Không thể cập nhật công việc.' },
      { status: 400 }
    );
  }
}

export async function DELETE(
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

  const leaderCheck = await requireProjectLeader(existing.projectId, auth.user.id);
  if (leaderCheck.error) return leaderCheck.error;

  const now = new Date().toISOString();
  await query('DELETE FROM public.tasks WHERE id = $1', [id]);
  await query('UPDATE public.projects SET updated_at = $1 WHERE id = $2', [
    now,
    existing.projectId,
  ]);

  await logActivity(existing.projectId, auth.user.id, 'task.deleted', {
    taskId: id,
    taskTitle: existing.title,
  });
  emitProjectEvent(existing.projectId, 'task:deleted', {
    id,
    projectId: existing.projectId,
    columnId: existing.columnId,
  });

  return NextResponse.json({ ok: true, id }, { status: 200 });
}
