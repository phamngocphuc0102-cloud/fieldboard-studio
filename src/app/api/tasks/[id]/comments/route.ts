import crypto from 'node:crypto';
import { NextRequest, NextResponse } from 'next/server';
import { query } from '@/lib/db';
import { requireProjectMember, requireUser } from '@/lib/auth';
import { getTaskById } from '@/lib/queries';
import { logActivity } from '@/lib/activity';
import { createNotificationsForUsers } from '@/lib/notifications';
import { emitProjectEvent } from '@/lib/realtime';
import type { Comment } from '@/lib/types';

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
    const body = (await req.json()) as { content?: string };
    const content = body.content?.trim() ?? '';
    if (!content) {
      return NextResponse.json(
        { error: 'Nội dung bình luận không được để trống.' },
        { status: 400 }
      );
    }

    const commentId = crypto.randomUUID();
    const now = new Date().toISOString();

    await query(
      `INSERT INTO public.task_comments (id, task_id, user_id, content, created_at)
       VALUES ($1, $2, $3, $4, $5)`,
      [commentId, taskId, auth.user.id, content, now]
    );

    await query('UPDATE public.tasks SET updated_at = $1 WHERE id = $2', [now, taskId]);
    await query('UPDATE public.projects SET updated_at = $1 WHERE id = $2', [
      now,
      existing.projectId,
    ]);

    const comment: Comment = {
      id: commentId,
      taskId,
      userId: auth.user.id,
      content,
      createdAt: now,
      user: auth.user,
    };

    const recipientIds = [
      existing.createdBy,
      ...existing.assignees.map((a) => a.userId),
    ];

    const task = (await getTaskById(taskId))!;
    await Promise.all([
      logActivity(existing.projectId, auth.user.id, 'comment.created', {
        taskId,
        taskTitle: existing.title,
      }),
      createNotificationsForUsers(recipientIds, {
        projectId: existing.projectId,
        taskId,
        actorId: auth.user.id,
        type: 'comment.created',
        message: `${auth.user.fullName} đã bình luận trong “${existing.title}”.`,
      }),
    ]);
    emitProjectEvent(existing.projectId, 'task:updated', task);

    return NextResponse.json({ comment, task }, { status: 201 });
  } catch {
    return NextResponse.json({ error: 'Không thể gửi bình luận.' }, { status: 400 });
  }
}
