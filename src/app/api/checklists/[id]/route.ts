import { NextRequest, NextResponse } from 'next/server';
import { query } from '@/lib/db';
import { requireProjectMember, requireUser } from '@/lib/auth';
import { getTaskById } from '@/lib/queries';
import { logActivity } from '@/lib/activity';
import { emitProjectEvent } from '@/lib/realtime';
import type { ChecklistItem } from '@/lib/types';

export const dynamic = 'force-dynamic';

export async function PATCH(
  req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  const auth = await requireUser(req);
  if (auth.error) return auth.error;

  const { id } = await context.params;
  const existingRes = await query<{
    id: string;
    task_id: string;
    content: string;
    is_done: boolean;
    position: number;
    created_at: string;
    project_id: string;
    task_title: string;
  }>(
    `SELECT cl.id, cl.task_id, cl.content, cl.is_done, cl.position, cl.created_at,
            t.project_id, t.title AS task_title
     FROM public.task_checklists cl
     JOIN public.tasks t ON t.id = cl.task_id
     WHERE cl.id = $1`,
    [id]
  );
  const existing = existingRes.rows[0];
  if (!existing) {
    return NextResponse.json(
      { error: 'Không tìm thấy mục kiểm tra.' },
      { status: 404 }
    );
  }

  const memberCheck = await requireProjectMember(existing.project_id, auth.user.id);
  if (memberCheck.error) return memberCheck.error;

  try {
    const body = (await req.json()) as {
      isDone?: boolean;
      is_done?: boolean;
      content?: string;
      position?: number;
    };

    const nextIsDone =
      typeof body.isDone === 'boolean'
        ? body.isDone
        : typeof body.is_done === 'boolean'
          ? body.is_done
          : Boolean(existing.is_done);

    const nextContent =
      body.content !== undefined ? body.content.trim() : existing.content;
    if (!nextContent) {
      return NextResponse.json(
        { error: 'Nội dung mục kiểm tra không được để trống.' },
        { status: 400 }
      );
    }

    const nextPosition =
      typeof body.position === 'number' && Number.isFinite(body.position)
        ? body.position
        : Number(existing.position);
    const now = new Date().toISOString();

    await query(
      `UPDATE public.task_checklists
       SET content = $1, is_done = $2, position = $3
       WHERE id = $4`,
      [nextContent, nextIsDone, nextPosition, id]
    );

    await query('UPDATE public.tasks SET updated_at = $1 WHERE id = $2', [
      now,
      existing.task_id,
    ]);
    await query('UPDATE public.projects SET updated_at = $1 WHERE id = $2', [
      now,
      existing.project_id,
    ]);

    const item: ChecklistItem = {
      id: existing.id,
      taskId: existing.task_id,
      content: nextContent,
      isDone: nextIsDone,
      position: nextPosition,
      createdAt: String(existing.created_at),
    };

    const task = (await getTaskById(existing.task_id))!;
    await logActivity(existing.project_id, auth.user.id, 'checklist.updated', {
      taskId: existing.task_id,
      taskTitle: existing.task_title,
      content: nextContent,
      isDone: nextIsDone,
    });
    emitProjectEvent(existing.project_id, 'task:updated', task);

    return NextResponse.json({ item, task }, { status: 200 });
  } catch {
    return NextResponse.json(
      { error: 'Không thể cập nhật mục kiểm tra.' },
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
  const existingRes = await query<{
    id: string;
    task_id: string;
    content: string;
    project_id: string;
    task_title: string;
  }>(
    `SELECT cl.id, cl.task_id, cl.content, t.project_id, t.title AS task_title
     FROM public.task_checklists cl
     JOIN public.tasks t ON t.id = cl.task_id
     WHERE cl.id = $1`,
    [id]
  );
  const existing = existingRes.rows[0];
  if (!existing) {
    return NextResponse.json(
      { error: 'Không tìm thấy mục kiểm tra.' },
      { status: 404 }
    );
  }

  const memberCheck = await requireProjectMember(existing.project_id, auth.user.id);
  if (memberCheck.error) return memberCheck.error;

  const now = new Date().toISOString();
  await query('DELETE FROM public.task_checklists WHERE id = $1', [id]);
  await query('UPDATE public.tasks SET updated_at = $1 WHERE id = $2', [
    now,
    existing.task_id,
  ]);
  await query('UPDATE public.projects SET updated_at = $1 WHERE id = $2', [
    now,
    existing.project_id,
  ]);

  const task = (await getTaskById(existing.task_id))!;
  await logActivity(existing.project_id, auth.user.id, 'checklist.deleted', {
    taskId: existing.task_id,
    taskTitle: existing.task_title,
    content: existing.content,
  });
  emitProjectEvent(existing.project_id, 'task:updated', task);

  return NextResponse.json({ ok: true, taskId: existing.task_id }, { status: 200 });
}
