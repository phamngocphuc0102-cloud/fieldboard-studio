import { NextRequest, NextResponse } from 'next/server';
import { query, withTransaction } from '@/lib/db';
import {
  USER_SELECT_COLUMNS,
  acceptInvitesAndEnsureStarterProject,
  mapUserRow,
  setSessionCookie,
  verifyPassword,
  type UserRow,
} from '@/lib/auth';

export const dynamic = 'force-dynamic';

export async function POST(req: NextRequest) {
  try {
    const body = (await req.json()) as {
      email?: string;
      password?: string;
      inviteToken?: string;
    };
    const email = body.email?.trim().toLowerCase() ?? '';
    const password = body.password ?? '';
    const inviteToken = body.inviteToken?.trim() || null;

    if (!email || !password) {
      return NextResponse.json(
        { error: 'Vui lòng nhập đầy đủ email và mật khẩu.' },
        { status: 400 }
      );
    }

    const resDb = await query<UserRow & { password_hash: string | null }>(
      `SELECT ${USER_SELECT_COLUMNS}, password_hash
       FROM public.users
       WHERE LOWER(email) = $1
       LIMIT 1`,
      [email]
    );

    const row = resDb.rows[0];
    if (!row) {
      return NextResponse.json(
        { error: 'Email hoặc mật khẩu không chính xác.' },
        { status: 401 }
      );
    }

    if (!row.password_hash) {
      return NextResponse.json(
        {
          error:
            'Tài khoản này sử dụng đăng nhập Google. Vui lòng chọn “Tiếp tục với Google”.',
        },
        { status: 401 }
      );
    }

    if (!verifyPassword(password, row.password_hash)) {
      return NextResponse.json(
        { error: 'Email hoặc mật khẩu không chính xác.' },
        { status: 401 }
      );
    }

    let joinedProjectId: string | null = null;
    if (inviteToken) {
      const inviteRes = await withTransaction((client) =>
        acceptInvitesAndEnsureStarterProject(client, {
          userId: row.id,
          email: row.email,
          fullName: row.full_name,
          inviteToken,
        })
      );
      joinedProjectId = inviteRes.joinedProjectId;
    }

    const user = mapUserRow(row);
    const res = NextResponse.json({ user, joinedProjectId }, { status: 200 });
    setSessionCookie(res, user.id);
    return res;
  } catch {
    return NextResponse.json(
      { error: 'Yêu cầu đăng nhập không hợp lệ.' },
      { status: 400 }
    );
  }
}
