import crypto from 'node:crypto';
import { NextRequest, NextResponse } from 'next/server';
import { query } from '@/lib/db';
import { requireProjectMember, requireUser } from '@/lib/auth';
import { getTaskById } from '@/lib/queries';
import { logActivity } from '@/lib/activity';
import { emitProjectEvent } from '@/lib/realtime';
import type { ChecklistItem } from '@/lib/types';

export const dynamic = 'force-dynamic';

export async function POST(
  req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  const auth = await requireUser(req);
  if (auth.error) return auth.error;

  const { id: taskId } = await context.params;
  const existing = await getTaskById(taskId);
  if (!existing) {
    return NextResponse.json({ error: 'Không tìm thấy công việc.' }, { status: 404 });
  }

  const memberCheck = await requireProjectMember(existing.projectId, auth.user.id);
  if (memberCheck.error) return memberCheck.error;

  try {
    const body = (await req.json()) as { content?: string; position?: number };
    const content = body.content?.trim() ?? '';
    if (!content) {
      return NextResponse.json(
        { error: 'Nội dung mục kiểm tra không được để trống.' },
        { status: 400 }
      );
    }

    let position =
      typeof body.position === 'number' && Number.isFinite(body.position)
        ? body.position
        : null;
    if (position === null) {
      const maxRes = await query<{ max_pos: number }>(
        `SELECT COALESCE(MAX(position), 0)::double precision AS max_pos
         FROM public.task_checklists WHERE task_id = $1`,
        [taskId]
      );
      position = Number(maxRes.rows[0]?.max_pos ?? 0) + 1000;
    }

    const itemId = crypto.randomUUID();
    const now = new Date().toISOString();

    await query(
      `INSERT INTO public.task_checklists (id, task_id, content, is_done, position, created_at)
       VALUES ($1, $2, $3, FALSE, $4, $5)`,
      [itemId, taskId, content, position, now]
    );

    await query('UPDATE public.tasks SET updated_at = $1 WHERE id = $2', [now, taskId]);
    await query('UPDATE public.projects SET updated_at = $1 WHERE id = $2', [
      now,
      existing.projectId,
    ]);

    const item: ChecklistItem = {
      id: itemId,
      taskId,
      content,
      isDone: false,
      position,
      createdAt: now,
    };

    const task = (await getTaskById(taskId))!;
    await logActivity(existing.projectId, auth.user.id, 'checklist.added', {
      taskId,
      taskTitle: existing.title,
      content,
    });
    emitProjectEvent(existing.projectId, 'task:updated', task);

    return NextResponse.json({ item, task }, { status: 201 });
  } catch {
    return NextResponse.json(
      { error: 'Không thể thêm mục kiểm tra.' },
      { status: 400 }
    );
  }
}
