import { NextRequest, NextResponse } from 'next/server';
import { query } from '@/lib/db';
import {
  USER_SELECT_COLUMNS,
  hashPassword,
  mapUserRow,
  requireUser,
  verifyPassword,
  type UserRow,
} from '@/lib/auth';

export const dynamic = 'force-dynamic';

const MAX_AVATAR_LEN = 1_500_000;

export async function GET(req: NextRequest) {
  const auth = await requireUser(req);
  if (auth.error) return auth.error;

  return NextResponse.json({ user: auth.user }, { status: 200 });
}

export async function PATCH(req: NextRequest) {
  const auth = await requireUser(req);
  if (auth.error) return auth.error;

  try {
    const body = (await req.json()) as {
      fullName?: string;
      roleTitle?: string;
      avatarUrl?: string | null;
      currentPassword?: string;
      newPassword?: string;
    };

    const currentRes = await query<UserRow & { password_hash: string | null }>(
      `SELECT ${USER_SELECT_COLUMNS}, password_hash
       FROM public.users WHERE id = $1`,
      [auth.user.id]
    );
    const current = currentRes.rows[0];
    if (!current) {
      return NextResponse.json(
        { error: 'Không tìm thấy tài khoản.' },
        { status: 404 }
      );
    }

    const nextFullName =
      body.fullName !== undefined ? body.fullName.trim() : current.full_name;
    if (!nextFullName) {
      return NextResponse.json(
        { error: 'Họ và tên không được để trống.' },
        { status: 400 }
      );
    }

    const nextRoleTitle =
      body.roleTitle !== undefined
        ? body.roleTitle.trim() || 'Thành viên'
        : current.role_title;

    let nextAvatarUrl = current.avatar_url;
    if (body.avatarUrl !== undefined) {
      if (body.avatarUrl === null || body.avatarUrl === '') {
        nextAvatarUrl = null;
      } else if (typeof body.avatarUrl === 'string') {
        if (body.avatarUrl.length > MAX_AVATAR_LEN) {
          return NextResponse.json(
            { error: 'Ảnh đại diện vượt quá kích thước cho phép.' },
            { status: 400 }
          );
        }
        nextAvatarUrl = body.avatarUrl.trim();
      }
    }

    let nextPasswordHash = current.password_hash;
    if (body.newPassword !== undefined && body.newPassword !== '') {
      if (current.auth_provider === 'google' && !current.password_hash) {
        return NextResponse.json(
          { error: 'Tài khoản Google quản lý mật khẩu trực tiếp qua Google.' },
          { status: 400 }
        );
      }

      if (body.newPassword.length < 6) {
        return NextResponse.json(
          { error: 'Mật khẩu mới phải có ít nhất 6 ký tự.' },
          { status: 400 }
        );
      }

      if (current.password_hash) {
        const currPwd = body.currentPassword ?? '';
        if (!currPwd || !verifyPassword(currPwd, current.password_hash)) {
          return NextResponse.json(
            { error: 'Mật khẩu hiện tại không chính xác.' },
            { status: 400 }
          );
        }
      }

      nextPasswordHash = hashPassword(body.newPassword);
    }

    const updated = await query<UserRow>(
      `UPDATE public.users
       SET full_name = $1, role_title = $2, avatar_url = $3, password_hash = $4
       WHERE id = $5
       RETURNING ${USER_SELECT_COLUMNS}`,
      [nextFullName, nextRoleTitle, nextAvatarUrl, nextPasswordHash, auth.user.id]
    );

    const user = mapUserRow(updated.rows[0]);
    return NextResponse.json({ user }, { status: 200 });
  } catch {
    return NextResponse.json(
      { error: 'Không thể cập nhật hồ sơ cá nhân.' },
      { status: 400 }
    );
  }
}
