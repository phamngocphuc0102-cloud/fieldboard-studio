import { NextRequest, NextResponse } from 'next/server';
import { query, withTransaction } from '@/lib/db';
import { requireProjectMember, requireUser } from '@/lib/auth';
import { getTaskById } from '@/lib/queries';
import { logActivity } from '@/lib/activity';
import { createNotificationsForUsers } from '@/lib/notifications';
import { emitProjectEvent } from '@/lib/realtime';

export const dynamic = 'force-dynamic';

export async function PUT(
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
      userIds?: string[];
      toggleUserId?: string;
    };

    const now = new Date().toISOString();
    const previousSet = new Set(existing.assignees.map((a) => a.userId));
    const newlyAssignedIds: string[] = [];

    if (typeof body.toggleUserId === 'string' && body.toggleUserId.trim()) {
      const targetUserId = body.toggleUserId.trim();
      const memberRes = await query<{ user_id: string }>(
        'SELECT user_id FROM public.project_members WHERE project_id = $1 AND user_id = $2',
        [existing.projectId, targetUserId]
      );
      if (!memberRes.rows[0]) {
        return NextResponse.json(
          { error: 'Người dùng không phải thành viên của dự án.' },
          { status: 400 }
        );
      }

      const alreadyRes = await query<{ user_id: string }>(
        'SELECT user_id FROM public.task_assignees WHERE task_id = $1 AND user_id = $2',
        [id, targetUserId]
      );

      if (alreadyRes.rows[0]) {
        await query(
          'DELETE FROM public.task_assignees WHERE task_id = $1 AND user_id = $2',
          [id, targetUserId]
        );
      } else {
        await query(
          `INSERT INTO public.task_assignees (task_id, user_id, assigned_by, assigned_at)
           VALUES ($1, $2, $3, $4)`,
          [id, targetUserId, auth.user.id, now]
        );
        newlyAssignedIds.push(targetUserId);
      }
    } else if (Array.isArray(body.userIds)) {
      const nextIds = Array.from(
        new Set(
          body.userIds.filter((x): x is string => typeof x === 'string' && x.trim().length > 0)
        )
      );

      if (nextIds.length > 0) {
        const memberRows = await query<{ user_id: string }>(
          `SELECT user_id FROM public.project_members
           WHERE project_id = $1 AND user_id = ANY($2::text[])`,
          [existing.projectId, nextIds]
        );
        const validSet = new Set(memberRows.rows.map((m) => m.user_id));
        for (const uid of nextIds) {
          if (!validSet.has(uid)) {
            return NextResponse.json(
              { error: 'Có thành viên không thuộc dự án này.' },
              { status: 400 }
            );
          }
        }
      }

      const existingMap = new Map(existing.assignees.map((a) => [a.userId, a]));

      await withTransaction(async (client) => {
        await client.query('DELETE FROM public.task_assignees WHERE task_id = $1', [id]);
        for (const uid of nextIds) {
          const prev = existingMap.get(uid);
          await client.query(
            `INSERT INTO public.task_assignees (task_id, user_id, assigned_by, assigned_at)
             VALUES ($1, $2, $3, $4)`,
            [id, uid, prev?.assignedBy ?? auth.user.id, prev?.assignedAt ?? now]
          );
          if (!previousSet.has(uid)) {
            newlyAssignedIds.push(uid);
          }
        }
      });
    } else {
      return NextResponse.json(
        { error: 'Cần truyền userIds hoặc toggleUserId.' },
        { status: 400 }
      );
    }

    await query('UPDATE public.tasks SET updated_at = $1 WHERE id = $2', [now, id]);
    await query('UPDATE public.projects SET updated_at = $1 WHERE id = $2', [
      now,
      existing.projectId,
    ]);

    const task = (await getTaskById(id))!;
    await Promise.all([
      logActivity(existing.projectId, auth.user.id, 'task.assigned', {
        taskId: id,
        taskTitle: task.title,
        assigneeNames: task.assignees.map((a) => a.user.fullName),
      }),
      createNotificationsForUsers(newlyAssignedIds, {
        projectId: existing.projectId,
        taskId: id,
        actorId: auth.user.id,
        type: 'task.assigned',
        message: `${auth.user.fullName} đã giao bạn phụ trách thẻ “${task.title}”.`,
      }),
    ]);
    emitProjectEvent(existing.projectId, 'task:updated', task);

    return NextResponse.json({ task, assignees: task.assignees }, { status: 200 });
  } catch {
    return NextResponse.json(
      { error: 'Không thể cập nhật người phụ trách.' },
      { status: 400 }
    );
  }
}
