import crypto from 'node:crypto';
import { NextRequest, NextResponse } from 'next/server';
import { query, withTransaction } from '@/lib/db';
import { requireProjectMember, requireUser } from '@/lib/auth';
import { getTaskById } from '@/lib/queries';
import { logActivity } from '@/lib/activity';
import { createNotificationsForUsers } from '@/lib/notifications';
import { emitProjectEvent } from '@/lib/realtime';
import type { TaskPriority } from '@/lib/types';

export const dynamic = 'force-dynamic';

const VALID_PRIORITIES = new Set<TaskPriority>(['low', 'medium', 'high', 'urgent']);

export async function POST(
  req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  const auth = await requireUser(req);
  if (auth.error) return auth.error;

  const { id: projectId } = await context.params;
  const memberCheck = await requireProjectMember(projectId, auth.user.id);
  if (memberCheck.error) return memberCheck.error;

  try {
    const body = (await req.json()) as {
      title?: string;
      columnId?: string;
      description?: string;
      priority?: TaskPriority;
      labels?: string[];
      cover?: string | null;
      dueDate?: string | null;
      position?: number;
      assigneeIds?: string[];
    };

    const title = body.title?.trim() ?? '';
    if (!title) {
      return NextResponse.json(
        { error: 'Tiêu đề công việc không được để trống.' },
        { status: 400 }
      );
    }

    let columnId = body.columnId?.trim() ?? '';
    if (!columnId) {
      const firstColRes = await query<{ id: string }>(
        `SELECT id FROM public.kanban_columns
         WHERE project_id = $1 AND is_archived = FALSE
         ORDER BY position ASC, created_at ASC LIMIT 1`,
        [projectId]
      );
      if (!firstColRes.rows[0]) {
        return NextResponse.json(
          { error: 'Dự án chưa có cột Kanban nào.' },
          { status: 400 }
        );
      }
      columnId = firstColRes.rows[0].id;
    } else {
      const colRes = await query<{ id: string }>(
        `SELECT id FROM public.kanban_columns
         WHERE id = $1 AND project_id = $2`,
        [columnId, projectId]
      );
      if (!colRes.rows[0]) {
        return NextResponse.json(
          { error: 'Cột Kanban không hợp lệ.' },
          { status: 400 }
        );
      }
    }

    const priority: TaskPriority =
      body.priority && VALID_PRIORITIES.has(body.priority) ? body.priority : 'medium';
    const description = body.description?.trim() ?? '';
    const labels = Array.isArray(body.labels)
      ? body.labels.filter((x): x is string => typeof x === 'string' && x.trim().length > 0)
      : [];
    const cover = body.cover ?? null;
    const dueDate = body.dueDate ?? null;

    let position =
      typeof body.position === 'number' && Number.isFinite(body.position)
        ? body.position
        : null;
    if (position === null) {
      const maxRes = await query<{ max_pos: number }>(
        `SELECT COALESCE(MAX(position), 0)::double precision AS max_pos
         FROM public.tasks WHERE column_id = $1 AND is_archived = FALSE`,
        [columnId]
      );
      position = Number(maxRes.rows[0]?.max_pos ?? 0) + 1000;
    }

    const assigneeIds = Array.isArray(body.assigneeIds)
      ? Array.from(
          new Set(body.assigneeIds.filter((x): x is string => typeof x === 'string'))
        )
      : [];

    if (assigneeIds.length > 0) {
      const memberRows = await query<{ user_id: string }>(
        `SELECT user_id FROM public.project_members
         WHERE project_id = $1 AND user_id = ANY($2::text[])`,
        [projectId, assigneeIds]
      );
      const validSet = new Set(memberRows.rows.map((m) => m.user_id));
      for (const uid of assigneeIds) {
        if (!validSet.has(uid)) {
          return NextResponse.json(
            { error: 'Có thành viên được giao không thuộc dự án này.' },
            { status: 400 }
          );
        }
      }
    }

    const taskId = crypto.randomUUID();
    const now = new Date().toISOString();

    await withTransaction(async (client) => {
      await client.query(
        `INSERT INTO public.tasks
           (id, project_id, column_id, title, description, priority, labels, cover, due_date, position, is_archived, created_by, created_at, updated_at)
         VALUES ($1, $2, $3, $4, $5, $6, $7::jsonb, $8, $9, $10, FALSE, $11, $12, $13)`,
        [
          taskId,
          projectId,
          columnId,
          title,
          description,
          priority,
          JSON.stringify(labels),
          cover,
          dueDate,
          position,
          auth.user.id,
          now,
          now,
        ]
      );

      for (const uid of assigneeIds) {
        await client.query(
          `INSERT INTO public.task_assignees (task_id, user_id, assigned_by, assigned_at)
           VALUES ($1, $2, $3, $4)`,
          [taskId, uid, auth.user.id, now]
        );
      }

      await client.query('UPDATE public.projects SET updated_at = $1 WHERE id = $2', [
        now,
        projectId,
      ]);
    });

    const task = (await getTaskById(taskId))!;
    await Promise.all([
      logActivity(projectId, auth.user.id, 'task.created', {
        taskId,
        taskTitle: title,
      }),
      createNotificationsForUsers(assigneeIds, {
        projectId,
        taskId,
        actorId: auth.user.id,
        type: 'task.assigned',
        message: `${auth.user.fullName} đã giao bạn công việc “${title}”.`,
      }),
    ]);
    emitProjectEvent(projectId, 'task:created', task);

    return NextResponse.json({ task }, { status: 201 });
  } catch {
    return NextResponse.json(
      { error: 'Không thể tạo công việc mới.' },
      { status: 400 }
    );
  }
}
