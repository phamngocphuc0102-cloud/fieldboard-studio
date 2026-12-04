import { NextRequest, NextResponse } from 'next/server';
import { clearSessionCookie } from '@/lib/auth';
import { getNeonAuth, hasNeonAuthConfig, hasNeonAuthCookies } from '@/lib/neon-auth';

export const dynamic = 'force-dynamic';

export async function POST(req: NextRequest) {
  if (hasNeonAuthConfig() && hasNeonAuthCookies(req.headers.get('cookie'))) {
    try {
      await getNeonAuth().signOut();
    } catch {
      // Proceed to clear cookies even if upstream signOut fails
    }
  }

  const res = NextResponse.json({ ok: true }, { status: 200 });
  clearSessionCookie(res);

  // Ensure Neon Auth cookies are also cleared in browser
  for (const cookieName of [
    '__Secure-neon-auth.session_token',
    '__Secure-neon-auth.local.session_data',
    '__Secure-neon-auth.session_challenge',
  ]) {
    res.cookies.set(cookieName, '', {
      httpOnly: true,
      sameSite: 'lax',
      path: '/',
      maxAge: 0,
      secure: true,
    });
  }

  return res;
}
