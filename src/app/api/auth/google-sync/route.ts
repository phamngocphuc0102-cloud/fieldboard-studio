import { NextRequest, NextResponse } from 'next/server';
import { handleAuthProxyRequest } from '@neondatabase/auth/server';
import { setSessionCookie, syncExternalUserToLocalDb } from '@/lib/auth';
import { getNeonAuth, hasNeonAuthConfig } from '@/lib/neon-auth';

export const dynamic = 'force-dynamic';

function safeRelativeRedirect(raw: string | null): string | null {
  if (!raw) return null;
  if (raw.startsWith('/') && !raw.startsWith('//')) {
    return raw;
  }
  return null;
}

interface AuthSessionUser {
  id?: string;
  email?: string;
  name?: string | null;
  image?: string | null;
}

async function resolveNeonAuthUser(
  req: NextRequest,
  verifier: string | null
): Promise<{ authUser: AuthSessionUser | null; extraSetCookies: string[] }> {
  if (verifier) {
    const proxyUrl = new URL(req.url);
    proxyUrl.searchParams.set('neon_auth_session_verifier', verifier);
    const proxyHeaders = new Headers();
    const cookieHeader = req.headers.get('cookie');
    if (cookieHeader) proxyHeaders.set('cookie', cookieHeader);
    const originHeader = req.headers.get('origin');
    if (originHeader) proxyHeaders.set('origin', originHeader);
    const refererHeader = req.headers.get('referer');
    if (refererHeader) proxyHeaders.set('referer', refererHeader);

    const proxyRes = await handleAuthProxyRequest({
      request: new Request(proxyUrl.toString(), {
        method: 'GET',
        headers: proxyHeaders,
      }),
      path: 'get-session',
      baseUrl: process.env.NEON_AUTH_BASE_URL!,
      cookieSecret: process.env.NEON_AUTH_COOKIE_SECRET!,
      sameSite: 'lax',
    });

    const extraSetCookies = proxyRes.headers.getSetCookie();
    if (proxyRes.ok) {
      const payload = (await proxyRes.json().catch(() => null)) as {
        user?: AuthSessionUser | null;
      } | null;
      if (payload?.user?.email) {
        return { authUser: payload.user, extraSetCookies };
      }
    }
    return { authUser: null, extraSetCookies };
  }

  const sessionRes = await getNeonAuth().getSession();
  return {
    authUser: sessionRes?.data?.user ?? null,
    extraSetCookies: [],
  };
}

async function handleGoogleSync(
  req: NextRequest,
  options: { inviteToken?: string | null; verifier?: string | null }
) {
  if (!hasNeonAuthConfig()) {
    return NextResponse.json(
      { error: 'Neon Auth chưa được cấu hình.' },
      { status: 503 }
    );
  }

  const verifier =
    options.verifier?.trim() ||
    req.nextUrl.searchParams.get('neon_auth_session_verifier')?.trim() ||
    null;

  const { authUser, extraSetCookies } = await resolveNeonAuthUser(req, verifier);
  if (!authUser || !authUser.email) {
    return NextResponse.json(
      { error: 'Không tìm thấy phiên đăng nhập Google hợp lệ.' },
      { status: 401 }
    );
  }

  const { user, joinedProjectId } = await syncExternalUserToLocalDb({
    email: authUser.email,
    fullName: authUser.name,
    avatarUrl: authUser.image ?? null,
    googleId: authUser.id ?? null,
    inviteToken: options.inviteToken ?? null,
  });

  return { user, joinedProjectId, extraSetCookies };
}

function attachCookies(
  res: NextResponse,
  userId: string,
  extraSetCookies: string[]
): NextResponse {
  setSessionCookie(res, userId);
  for (const cookie of extraSetCookies) {
    res.headers.append('Set-Cookie', cookie);
  }
  return res;
}

export async function POST(req: NextRequest) {
  try {
    let inviteToken: string | null = null;
    let verifier: string | null = null;
    try {
      const body = (await req.json()) as {
        inviteToken?: string;
        neon_auth_session_verifier?: string;
      };
      inviteToken = body.inviteToken?.trim() || null;
      verifier = body.neon_auth_session_verifier?.trim() || null;
    } catch {
      // Optional JSON body
    }

    const result = await handleGoogleSync(req, { inviteToken, verifier });
    if (result instanceof NextResponse) return result;

    const res = NextResponse.json(
      { user: result.user, joinedProjectId: result.joinedProjectId },
      { status: 200 }
    );
    return attachCookies(res, result.user.id, result.extraSetCookies);
  } catch {
    return NextResponse.json(
      { error: 'Không thể đồng bộ tài khoản Google.' },
      { status: 500 }
    );
  }
}

export async function GET(req: NextRequest) {
  try {
    const inviteToken = req.nextUrl.searchParams.get('inviteToken')?.trim() || null;
    const redirectTarget = safeRelativeRedirect(req.nextUrl.searchParams.get('redirect'));

    const result = await handleGoogleSync(req, { inviteToken });
    if (result instanceof NextResponse) return result;

    if (redirectTarget) {
      const targetUrl = new URL(redirectTarget, req.url);
      const res = NextResponse.redirect(targetUrl);
      return attachCookies(res, result.user.id, result.extraSetCookies);
    }

    const res = NextResponse.json(
      { user: result.user, joinedProjectId: result.joinedProjectId },
      { status: 200 }
    );
    return attachCookies(res, result.user.id, result.extraSetCookies);
  } catch {
    return NextResponse.json(
      { error: 'Không thể đồng bộ tài khoản Google.' },
      { status: 500 }
    );
  }
}
