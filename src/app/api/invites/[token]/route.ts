import { NextRequest, NextResponse } from 'next/server';
import { query, withTransaction } from '@/lib/db';
import { requireUser } from '@/lib/auth';
import { getProjectMembers } from '@/lib/queries';
import { logActivity } from '@/lib/activity';
import { createNotification } from '@/lib/notifications';
import { emitProjectEvent } from '@/lib/realtime';
import type { InvitePreview, ProjectRole } from '@/lib/types';

export const dynamic = 'force-dynamic';

interface InviteLookupRow {
  id: string;
  project_id: string;
  token: string;
  email: string | null;
  role: ProjectRole;
  invited_by: string | null;
  expires_at: string | null;
  accepted_at: string | null;
  project_name: string;
  inviter_name: string | null;
}

async function findInviteByToken(token: string): Promise<InviteLookupRow | null> {
  const res = await query<InviteLookupRow>(
    `SELECT
       pi.id, pi.project_id, pi.token, pi.email, pi.role, pi.invited_by,
       pi.expires_at, pi.accepted_at,
       p.name AS project_name,
       u.full_name AS inviter_name
     FROM public.project_invites pi
     JOIN public.projects p ON p.id = pi.project_id
     LEFT JOIN public.users u ON u.id = pi.invited_by
     WHERE pi.token = $1
     LIMIT 1`,
    [token]
  );
  return res.rows[0] ?? null;
}

export async function GET(
  _req: NextRequest,
  context: { params: Promise<{ token: string }> }
) {
  const { token } = await context.params;
  const inv = await findInviteByToken(token.trim());

  if (!inv) {
    const emptyPreview: InvitePreview = {
      valid: false,
      projectName: '',
      inviterName: null,
      role: 'member',
      expired: false,
      alreadyAccepted: false,
      restrictedEmail: null,
    };
    return NextResponse.json(
      { ...emptyPreview, error: 'Liên kết mời không tồn tại hoặc đã bị thu hồi.' },
      { status: 404 }
    );
  }

  const expired = inv.expires_at
    ? Date.parse(String(inv.expires_at)) <= Date.now()
    : false;
  const alreadyAccepted = Boolean(inv.accepted_at);
  const valid = !expired && !alreadyAccepted;

  const preview: InvitePreview = {
    valid,
    projectId: inv.project_id,
    projectName: inv.project_name,
    inviterName: inv.inviter_name,
    role: inv.role,
    expired,
    alreadyAccepted,
    restrictedEmail: inv.email,
  };

  return NextResponse.json(preview, { status: 200 });
}

export async function POST(
  req: NextRequest,
  context: { params: Promise<{ token: string }> }
) {
  const auth = await requireUser(req);
  if (auth.error) return auth.error;

  const { token } = await context.params;
  const inv = await findInviteByToken(token.trim());

  if (!inv) {
    return NextResponse.json(
      { error: 'Liên kết mời không tồn tại hoặc đã bị thu hồi.' },
      { status: 404 }
    );
  }

  if (inv.expires_at && Date.parse(String(inv.expires_at)) <= Date.now()) {
    return NextResponse.json(
      { error: 'Liên kết mời này đã hết hạn.' },
      { status: 410 }
    );
  }

  if (inv.accepted_at) {
    // Allow idempotent re-entry if this user is already a member of the project
    const alreadyMember = await query<{ user_id: string }>(
      'SELECT user_id FROM public.project_members WHERE project_id = $1 AND user_id = $2',
      [inv.project_id, auth.user.id]
    );
    if (alreadyMember.rows[0]) {
      return NextResponse.json({ ok: true, projectId: inv.project_id }, { status: 200 });
    }
    return NextResponse.json(
      { error: 'Lời mời này đã được sử dụng.' },
      { status: 409 }
    );
  }

  if (inv.email && inv.email.trim().toLowerCase() !== auth.user.email.trim().toLowerCase()) {
    return NextResponse.json(
      {
        error: `Lời mời này chỉ dành riêng cho tài khoản ${inv.email}.`,
      },
      { status: 403 }
    );
  }

  const now = new Date().toISOString();
  const newlyJoined = await withTransaction(async (client) => {
    const inserted = await client.query(
      `INSERT INTO public.project_members (project_id, user_id, role, joined_at)
       VALUES ($1, $2, $3, $4)
       ON CONFLICT (project_id, user_id) DO NOTHING
       RETURNING user_id`,
      [inv.project_id, auth.user.id, inv.role, now]
    );

    if (inv.email) {
      await client.query(
        'UPDATE public.project_invites SET accepted_at = $1 WHERE id = $2',
        [now, inv.id]
      );
    }

    await client.query('UPDATE public.projects SET updated_at = $1 WHERE id = $2', [
      now,
      inv.project_id,
    ]);

    return (inserted.rowCount ?? 0) > 0;
  });

  if (newlyJoined) {
    const members = await getProjectMembers(inv.project_id);
    await Promise.all([
      logActivity(inv.project_id, auth.user.id, 'member.added', {
        memberName: auth.user.fullName,
        memberEmail: auth.user.email,
        role: inv.role,
        viaInvite: true,
      }),
      inv.invited_by
        ? createNotification({
            userId: inv.invited_by,
            projectId: inv.project_id,
            actorId: auth.user.id,
            type: 'invite.accepted',
            message: `${auth.user.fullName} đã tham gia dự án “${inv.project_name}” qua liên kết mời.`,
          })
        : Promise.resolve(null),
    ]);
    emitProjectEvent(inv.project_id, 'member:updated', { members });
  }

  return NextResponse.json({ ok: true, projectId: inv.project_id }, { status: 200 });
}
