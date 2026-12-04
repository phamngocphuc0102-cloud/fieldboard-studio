import { NextRequest, NextResponse } from 'next/server';
import { query, withTransaction } from '@/lib/db';
import {
  USER_SELECT_COLUMNS,
  mapUserRow,
  requireProjectLeader,
  requireProjectMember,
  requireUser,
  type UserRow,
} from '@/lib/auth';
import { getProjectMembers } from '@/lib/queries';
import { logActivity } from '@/lib/activity';
import { createNotification } from '@/lib/notifications';
import { emitProjectEvent } from '@/lib/realtime';
import type { ProjectRole } from '@/lib/types';

export const dynamic = 'force-dynamic';

export async function GET(
  req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  const auth = await requireUser(req);
  if (auth.error) return auth.error;

  const { id } = await context.params;
  const memberCheck = await requireProjectMember(id, auth.user.id);
  if (memberCheck.error) return memberCheck.error;

  const members = await getProjectMembers(id);
  return NextResponse.json({ members }, { status: 200 });
}

export async function POST(
  req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  const auth = await requireUser(req);
  if (auth.error) return auth.error;

  const { id: projectId } = await context.params;
  const leaderCheck = await requireProjectLeader(projectId, auth.user.id);
  if (leaderCheck.error) return leaderCheck.error;

  try {
    const body = (await req.json()) as { email?: string; role?: ProjectRole };
    const email = body.email?.trim().toLowerCase() ?? '';
    const role: ProjectRole = body.role === 'leader' ? 'leader' : 'member';

    if (!email) {
      return NextResponse.json(
        { error: 'Vui lòng nhập email thành viên.' },
        { status: 400 }
      );
    }

    const userRes = await query<UserRow>(
      `SELECT ${USER_SELECT_COLUMNS} FROM public.users WHERE LOWER(email) = $1 LIMIT 1`,
      [email]
    );
    const targetUserRow = userRes.rows[0];

    if (!targetUserRow) {
      return NextResponse.json(
        { error: 'Không tìm thấy tài khoản với email này.' },
        { status: 404 }
      );
    }

    const existingRes = await query<{ user_id: string }>(
      'SELECT user_id FROM public.project_members WHERE project_id = $1 AND user_id = $2',
      [projectId, targetUserRow.id]
    );
    if (existingRes.rows[0]) {
      return NextResponse.json(
        { error: 'Người dùng này đã là thành viên của dự án.' },
        { status: 409 }
      );
    }

    const joinedAt = new Date().toISOString();
    await query(
      `INSERT INTO public.project_members (project_id, user_id, role, joined_at)
       VALUES ($1, $2, $3, $4)`,
      [projectId, targetUserRow.id, role, joinedAt]
    );
    await query('UPDATE public.projects SET updated_at = $1 WHERE id = $2', [
      joinedAt,
      projectId,
    ]);

    const projRes = await query<{ name: string }>(
      'SELECT name FROM public.projects WHERE id = $1',
      [projectId]
    );
    const projectName = projRes.rows[0]?.name ?? 'dự án';

    const member = {
      projectId,
      userId: targetUserRow.id,
      role,
      joinedAt,
      user: mapUserRow(targetUserRow),
    };

    const members = await getProjectMembers(projectId);
    await Promise.all([
      logActivity(projectId, auth.user.id, 'member.added', {
        memberName: targetUserRow.full_name,
        memberEmail: targetUserRow.email,
        role,
      }),
      createNotification({
        userId: targetUserRow.id,
        projectId,
        actorId: auth.user.id,
        type: 'project.member_added',
        message: `${auth.user.fullName} đã thêm bạn vào dự án “${projectName}”.`,
      }),
    ]);
    emitProjectEvent(projectId, 'member:updated', { members });

    return NextResponse.json({ member, members }, { status: 201 });
  } catch {
    return NextResponse.json({ error: 'Không thể thêm thành viên.' }, { status: 400 });
  }
}

export async function PATCH(
  req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  const auth = await requireUser(req);
  if (auth.error) return auth.error;

  const { id: projectId } = await context.params;
  const leaderCheck = await requireProjectLeader(projectId, auth.user.id);
  if (leaderCheck.error) return leaderCheck.error;

  try {
    const body = (await req.json()) as { userId?: string; role?: ProjectRole };
    const userId = body.userId?.trim() ?? '';
    const role = body.role;

    if (!userId || (role !== 'leader' && role !== 'member')) {
      return NextResponse.json(
        { error: 'Thiếu userId hoặc vai trò không hợp lệ.' },
        { status: 400 }
      );
    }

    const targetRes = await query<{ role: ProjectRole }>(
      'SELECT role FROM public.project_members WHERE project_id = $1 AND user_id = $2',
      [projectId, userId]
    );
    const target = targetRes.rows[0];
    if (!target) {
      return NextResponse.json(
        { error: 'Thành viên không tồn tại trong dự án.' },
        { status: 404 }
      );
    }

    if (target.role === 'leader' && role === 'member') {
      const countRes = await query<{ count: number }>(
        `SELECT COUNT(*)::int AS count
         FROM public.project_members
         WHERE project_id = $1 AND role = 'leader'`,
        [projectId]
      );
      if ((countRes.rows[0]?.count ?? 0) <= 1) {
        return NextResponse.json(
          { error: 'Không thể hạ quyền Trưởng nhóm cuối cùng của dự án.' },
          { status: 400 }
        );
      }
    }

    const updatedAt = new Date().toISOString();
    await query(
      `UPDATE public.project_members SET role = $1 WHERE project_id = $2 AND user_id = $3`,
      [role, projectId, userId]
    );
    await query('UPDATE public.projects SET updated_at = $1 WHERE id = $2', [
      updatedAt,
      projectId,
    ]);

    const members = await getProjectMembers(projectId);
    const updatedMember = members.find((m) => m.userId === userId) ?? null;

    await logActivity(projectId, auth.user.id, 'member.role_updated', {
      memberName: updatedMember?.user.fullName ?? userId,
      role,
    });
    emitProjectEvent(projectId, 'member:updated', { members });

    return NextResponse.json({ member: updatedMember, members }, { status: 200 });
  } catch {
    return NextResponse.json({ error: 'Không thể cập nhật vai trò.' }, { status: 400 });
  }
}

export async function DELETE(
  req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  const auth = await requireUser(req);
  if (auth.error) return auth.error;

  const { id: projectId } = await context.params;
  const leaderCheck = await requireProjectLeader(projectId, auth.user.id);
  if (leaderCheck.error) return leaderCheck.error;

  let userId = req.nextUrl.searchParams.get('userId')?.trim() ?? '';
  if (!userId) {
    try {
      const body = (await req.json()) as { userId?: string };
      userId = body.userId?.trim() ?? '';
    } catch {
      // ignore empty body
    }
  }

  if (!userId) {
    return NextResponse.json({ error: 'Thiếu userId cần xóa.' }, { status: 400 });
  }

  const targetRes = await query<{ role: ProjectRole; full_name: string }>(
    `SELECT pm.role, u.full_name
     FROM public.project_members pm
     JOIN public.users u ON u.id = pm.user_id
     WHERE pm.project_id = $1 AND pm.user_id = $2`,
    [projectId, userId]
  );
  const target = targetRes.rows[0];
  if (!target) {
    return NextResponse.json(
      { error: 'Thành viên không tồn tại trong dự án.' },
      { status: 404 }
    );
  }

  if (target.role === 'leader') {
    const countRes = await query<{ count: number }>(
      `SELECT COUNT(*)::int AS count
       FROM public.project_members
       WHERE project_id = $1 AND role = 'leader'`,
      [projectId]
    );
    if ((countRes.rows[0]?.count ?? 0) <= 1) {
      return NextResponse.json(
        { error: 'Không thể xóa Trưởng nhóm cuối cùng khỏi dự án.' },
        { status: 400 }
      );
    }
  }

  const now = new Date().toISOString();
  await withTransaction(async (client) => {
    await client.query(
      `DELETE FROM public.task_assignees
       WHERE user_id = $1 AND task_id IN (SELECT id FROM public.tasks WHERE project_id = $2)`,
      [userId, projectId]
    );

    await client.query(
      `DELETE FROM public.project_members WHERE project_id = $1 AND user_id = $2`,
      [projectId, userId]
    );

    await client.query('UPDATE public.projects SET updated_at = $1 WHERE id = $2', [
      now,
      projectId,
    ]);
  });

  const members = await getProjectMembers(projectId);
  await logActivity(projectId, auth.user.id, 'member.removed', {
    memberName: target.full_name,
  });
  emitProjectEvent(projectId, 'member:updated', { members });

  return NextResponse.json({ ok: true, members }, { status: 200 });
}
