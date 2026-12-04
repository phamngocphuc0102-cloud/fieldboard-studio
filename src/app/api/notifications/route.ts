import { NextRequest, NextResponse } from 'next/server';
import { requireUser } from '@/lib/auth';
import {
  listNotificationsForUser,
  markAllNotificationsRead,
  markNotificationRead,
} from '@/lib/notifications';

export const dynamic = 'force-dynamic';

export async function GET(req: NextRequest) {
  const auth = await requireUser(req);
  if (auth.error) return auth.error;

  const rawLimit = Number(req.nextUrl.searchParams.get('limit') ?? '30');
  const data = await listNotificationsForUser(auth.user.id, rawLimit);

  return NextResponse.json(data, { status: 200 });
}

export async function PATCH(req: NextRequest) {
  const auth = await requireUser(req);
  if (auth.error) return auth.error;

  try {
    const body = (await req.json()) as { id?: string; markAll?: boolean };

    if (body.markAll === true) {
      await markAllNotificationsRead(auth.user.id);
    } else if (typeof body.id === 'string' && body.id.trim()) {
      await markNotificationRead(auth.user.id, body.id.trim());
    } else {
      return NextResponse.json(
        { error: 'Cần truyền id thông báo hoặc markAll: true.' },
        { status: 400 }
      );
    }

    const data = await listNotificationsForUser(auth.user.id, 30);
    return NextResponse.json({ ok: true, ...data }, { status: 200 });
  } catch {
    return NextResponse.json(
      { error: 'Không thể cập nhật thông báo.' },
      { status: 400 }
    );
  }
}
