import crypto from 'node:crypto';
import { NextRequest, NextResponse } from 'next/server';
import { query } from '@/lib/db';
import {
  USER_SELECT_COLUMNS,
  mapUserRow,
  requireProjectLeader,
  requireUser,
  type UserRow,
} from '@/lib/auth';
import { getProjectMembers } from '@/lib/queries';
import { logActivity } from '@/lib/activity';
import { createNotification } from '@/lib/notifications';
import { emitProjectEvent } from '@/lib/realtime';
import type { ProjectInvite, ProjectRole } from '@/lib/types';

export const dynamic = 'force-dynamic';

interface InviteJoinRow {
  id: string;
  project_id: string;
  token: string;
  email: string | null;
  role: ProjectRole;
  invited_by: string | null;
  inviter_name: string | null;
  expires_at: string | null;
  accepted_at: string | null;
  created_at: string;
}

function mapInviteRow(r: InviteJoinRow): ProjectInvite {
  return {
    id: r.id,
    projectId: r.project_id,
    token: r.token,
    email: r.email,
    role: r.role,
    invitedBy: r.invited_by,
    inviterName: r.inviter_name,
    expiresAt: r.expires_at ? String(r.expires_at) : null,
    acceptedAt: r.accepted_at ? String(r.accepted_at) : null,
    createdAt: String(r.created_at),
  };
}

export async function GET(
  req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  const auth = await requireUser(req);
  if (auth.error) return auth.error;

  const { id: projectId } = await context.params;
  const leaderCheck = await requireProjectLeader(projectId, auth.user.id);
  if (leaderCheck.error) return leaderCheck.error;

  const res = await query<InviteJoinRow>(
    `SELECT
       pi.id, pi.project_id, pi.token, pi.email, pi.role, pi.invited_by,
       u.full_name AS inviter_name, pi.expires_at, pi.accepted_at, pi.created_at
     FROM public.project_invites pi
     LEFT JOIN public.users u ON u.id = pi.invited_by
     WHERE pi.project_id = $1
     ORDER BY pi.created_at DESC`,
    [projectId]
  );

  return NextResponse.json(
    { invites: res.rows.map(mapInviteRow) },
    { status: 200 }
  );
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
    const body = (await req.json()) as {
      email?: string | null;
      role?: ProjectRole;
      expiresInDays?: number;
    };

    const rawEmail = body.email?.trim().toLowerCase() || null;
    const role: ProjectRole = body.role === 'leader' ? 'leader' : 'member';
    const expiresDays =
      typeof body.expiresInDays === 'number' &&
      body.expiresInDays > 0 &&
      body.expiresInDays <= 90
        ? body.expiresInDays
        : 7;

    if (rawEmail) {
      const userRes = await query<UserRow>(
        `SELECT ${USER_SELECT_COLUMNS} FROM public.users WHERE LOWER(email) = $1 LIMIT 1`,
        [rawEmail]
      );
      const existingUser = userRes.rows[0];
      if (existingUser) {
        const memRes = await query<{ user_id: string }>(
          'SELECT user_id FROM public.project_members WHERE project_id = $1 AND user_id = $2',
          [projectId, existingUser.id]
        );
        if (memRes.rows[0]) {
          return NextResponse.json(
            { error: 'Người dùng này đã là thành viên của dự án.' },
            { status: 409 }
          );
        }

        const joinedAt = new Date().toISOString();
        await query(
          `INSERT INTO public.project_members (project_id, user_id, role, joined_at)
           VALUES ($1, $2, $3, $4)`,
          [projectId, existingUser.id, role, joinedAt]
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
          userId: existingUser.id,
          role,
          joinedAt,
          user: mapUserRow(existingUser),
        };
        const members = await getProjectMembers(projectId);

        await Promise.all([
          logActivity(projectId, auth.user.id, 'member.added', {
            memberName: existingUser.full_name,
            memberEmail: existingUser.email,
            role,
          }),
          createNotification({
            userId: existingUser.id,
            projectId,
            actorId: auth.user.id,
            type: 'project.member_added',
            message: `${auth.user.fullName} đã thêm bạn vào dự án “${projectName}”.`,
          }),
        ]);
        emitProjectEvent(projectId, 'member:updated', { members });

        return NextResponse.json(
          { mode: 'added_directly', member, members },
          { status: 201 }
        );
      }
    }

    const inviteId = crypto.randomUUID();
    const token = crypto.randomBytes(24).toString('base64url');
    const now = new Date().toISOString();
    const expiresAt = new Date(Date.now() + expiresDays * 24 * 60 * 60 * 1000).toISOString();

    await query(
      `INSERT INTO public.project_invites
         (id, project_id, token, email, role, invited_by, expires_at, accepted_at, created_at)
       VALUES ($1, $2, $3, $4, $5, $6, $7, NULL, $8)`,
      [inviteId, projectId, token, rawEmail, role, auth.user.id, expiresAt, now]
    );

    const invite: ProjectInvite = {
      id: inviteId,
      projectId,
      token,
      email: rawEmail,
      role,
      invitedBy: auth.user.id,
      inviterName: auth.user.fullName,
      expiresAt,
      acceptedAt: null,
      createdAt: now,
    };

    await logActivity(projectId, auth.user.id, 'invite.created', {
      email: rawEmail,
      role,
    });

    return NextResponse.json(
      {
        mode: 'invite_created',
        invite,
        inviteUrl: `/invite/${token}`,
      },
      { status: 201 }
    );
  } catch {
    return NextResponse.json(
      { error: 'Không thể tạo lời mời tham gia dự án.' },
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

  const { id: projectId } = await context.params;
  const leaderCheck = await requireProjectLeader(projectId, auth.user.id);
  if (leaderCheck.error) return leaderCheck.error;

  let inviteId = req.nextUrl.searchParams.get('inviteId')?.trim() ?? '';
  if (!inviteId) {
    try {
      const body = (await req.json()) as { inviteId?: string };
      inviteId = body.inviteId?.trim() ?? '';
    } catch {
      // ignore empty body
    }
  }

  if (!inviteId) {
    return NextResponse.json(
      { error: 'Thiếu inviteId cần thu hồi.' },
      { status: 400 }
    );
  }

  const res = await query(
    'DELETE FROM public.project_invites WHERE id = $1 AND project_id = $2',
    [inviteId, projectId]
  );

  if ((res.rowCount ?? 0) === 0) {
    return NextResponse.json(
      { error: 'Không tìm thấy lời mời cần thu hồi.' },
      { status: 404 }
    );
  }

  return NextResponse.json({ ok: true }, { status: 200 });
}
