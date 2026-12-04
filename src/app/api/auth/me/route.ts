import { NextRequest, NextResponse } from 'next/server';
import { SESSION_COOKIE_NAME, getCurrentUser, setSessionCookie } from '@/lib/auth';

export const dynamic = 'force-dynamic';

export async function GET(req: NextRequest) {
  const user = await getCurrentUser(req);
  if (!user) {
    return NextResponse.json({ user: null }, { status: 200 });
  }
  const res = NextResponse.json({ user }, { status: 200 });
  if (!req.cookies.get(SESSION_COOKIE_NAME)?.value) {
    setSessionCookie(res, user.id);
  }
  return res;
}
