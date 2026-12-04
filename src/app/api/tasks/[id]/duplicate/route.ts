import crypto from 'node:crypto';
import { NextRequest, NextResponse } from 'next/server';
import { withTransaction } from '@/lib/db';
import { requireProjectMember, requireUser } from '@/lib/auth';
import { getTaskById } from '@/lib/queries';
import { logActivity } from '@/lib/activity';
import { emitProjectEvent } from '@/lib/realtime';

export const dynamic = 'force-dynamic';

export async function POST(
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

  let customTitle: string | undefined;
  try {
    const body = (await req.json()) as { title?: string };
    if (typeof body.title === 'string' && body.title.trim()) {
      customTitle = body.title.trim();
    }
  } catch {
    // Optional body
  }

  const newTaskId = crypto.randomUUID();
  const newTitle = customTitle || `${existing.title} (Bản sao)`;
  const now = new Date().toISOString();

  await withTransaction(async (client) => {
    const nextRes = await client.query<{ next_pos: number | null }>(
      `SELECT MIN(position)::double precision AS next_pos
       FROM public.tasks
       WHERE column_id = $1 AND is_archived = FALSE AND position > $2`,
      [existing.columnId, existing.position]
    );
    const nextPos = nextRes.rows[0]?.next_pos;
    const position =
      nextPos !== null && nextPos !== undefined && Number.isFinite(Number(nextPos))
        ? (existing.position + Number(nextPos)) / 2
        : existing.position + 500;

    await client.query(
      `INSERT INTO public.tasks
         (id, project_id, column_id, title, description, priority, labels, cover, due_date, position, is_archived, created_by, created_at, updated_at)
       VALUES ($1, $2, $3, $4, $5, $6, $7::jsonb, $8, $9, $10, FALSE, $11, $12, $13)`,
      [
        newTaskId,
        existing.projectId,
        existing.columnId,
        newTitle,
        existing.description,
        existing.priority,
        JSON.stringify(existing.labels),
        existing.cover,
        existing.dueDate,
        position,
        auth.user.id,
        now,
        now,
      ]
    );

    for (const item of existing.checklists) {
      await client.query(
        `INSERT INTO public.task_checklists (id, task_id, content, is_done, position, created_at)
         VALUES ($1, $2, $3, $4, $5, $6)`,
        [crypto.randomUUID(), newTaskId, item.content, item.isDone, item.position, now]
      );
    }

    await client.query('UPDATE public.projects SET updated_at = $1 WHERE id = $2', [
      now,
      existing.projectId,
    ]);
  });

  const task = (await getTaskById(newTaskId))!;
  await logActivity(existing.projectId, auth.user.id, 'task.duplicated', {
    taskId: newTaskId,
    taskTitle: task.title,
    sourceTaskId: id,
    sourceTitle: existing.title,
  });
  emitProjectEvent(existing.projectId, 'task:created', task);

  return NextResponse.json({ task }, { status: 201 });
}
