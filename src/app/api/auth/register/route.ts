import crypto from 'node:crypto';
import { NextRequest, NextResponse } from 'next/server';
import { withTransaction } from '@/lib/db';
import {
  USER_SELECT_COLUMNS,
  acceptInvitesAndEnsureStarterProject,
  hashPassword,
  mapUserRow,
  setSessionCookie,
  type UserRow,
} from '@/lib/auth';

export const dynamic = 'force-dynamic';

export async function POST(req: NextRequest) {
  try {
    const body = (await req.json()) as {
      email?: string;
      password?: string;
      fullName?: string;
      roleTitle?: string;
      inviteToken?: string;
    };

    const email = body.email?.trim().toLowerCase() ?? '';
    const password = body.password ?? '';
    const fullName = body.fullName?.trim() ?? '';
    const roleTitle = body.roleTitle?.trim() || 'Thành viên';
    const inviteToken = body.inviteToken?.trim() || null;

    if (!email || !password || !fullName) {
      return NextResponse.json(
        { error: 'Vui lòng nhập họ tên, email và mật khẩu.' },
        { status: 400 }
      );
    }

    if (password.length < 6) {
      return NextResponse.json(
        { error: 'Mật khẩu phải có ít nhất 6 ký tự.' },
        { status: 400 }
      );
    }

    const id = crypto.randomUUID();
    const createdAt = new Date().toISOString();
    const passwordHash = hashPassword(password);

    const outcome = await withTransaction(async (client) => {
      const existing = await client.query<{ id: string }>(
        'SELECT id FROM public.users WHERE LOWER(email) = $1 LIMIT 1',
        [email]
      );
      if (existing.rows[0]) {
        return { conflict: true as const };
      }

      const inserted = await client.query<UserRow>(
        `INSERT INTO public.users
           (id, email, password_hash, auth_provider, full_name, avatar_url, role_title, created_at)
         VALUES ($1, $2, $3, 'local', $4, NULL, $5, $6)
         RETURNING ${USER_SELECT_COLUMNS}`,
        [id, email, passwordHash, fullName, roleTitle, createdAt]
      );

      const { joinedProjectId } = await acceptInvitesAndEnsureStarterProject(client, {
        userId: id,
        email,
        fullName,
        inviteToken,
      });

      return {
        conflict: false as const,
        user: mapUserRow(inserted.rows[0]),
        joinedProjectId,
      };
    });

    if (outcome.conflict) {
      return NextResponse.json(
        { error: 'Email này đã được đăng ký.' },
        { status: 409 }
      );
    }

    const res = NextResponse.json(
      { user: outcome.user, joinedProjectId: outcome.joinedProjectId },
      { status: 201 }
    );
    setSessionCookie(res, outcome.user.id);
    return res;
  } catch {
    return NextResponse.json(
      { error: 'Không thể đăng ký tài khoản.' },
      { status: 400 }
    );
  }
}
