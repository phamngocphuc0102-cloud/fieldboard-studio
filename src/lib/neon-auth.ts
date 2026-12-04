import { createNeonAuth, type NeonAuth } from '@neondatabase/auth/next/server';

const globalForNeonAuth = globalThis as typeof globalThis & {
  __fieldboardNeonAuth?: NeonAuth;
};

export function hasNeonAuthConfig(): boolean {
  const baseUrl = process.env.NEON_AUTH_BASE_URL;
  const secret = process.env.NEON_AUTH_COOKIE_SECRET;
  return Boolean(baseUrl && secret && secret.length >= 32);
}

export function hasNeonAuthCookies(cookieHeader: string | null | undefined): boolean {
  if (!cookieHeader) return false;
  return cookieHeader.includes('__Secure-neon-auth.');
}

export function getNeonAuth(): NeonAuth {
  if (!globalForNeonAuth.__fieldboardNeonAuth) {
    const baseUrl = process.env.NEON_AUTH_BASE_URL;
    const secret = process.env.NEON_AUTH_COOKIE_SECRET;
    if (!baseUrl) {
      throw new Error('Missing NEON_AUTH_BASE_URL environment variable.');
    }
    if (!secret || secret.length < 32) {
      throw new Error(
        'Missing or invalid NEON_AUTH_COOKIE_SECRET (must be at least 32 characters).'
      );
    }
    globalForNeonAuth.__fieldboardNeonAuth = createNeonAuth({
      baseUrl,
      cookies: {
        secret,
        sessionDataTtl: 300,
        sameSite: 'lax',
      },
    });
  }
  return globalForNeonAuth.__fieldboardNeonAuth;
}
