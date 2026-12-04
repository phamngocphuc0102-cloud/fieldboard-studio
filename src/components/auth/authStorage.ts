export const PENDING_INVITE_STORAGE_KEY = 'fb_pending_invite_token';
export const PENDING_NEXT_STORAGE_KEY = 'fb_pending_next';

export function sanitizeNextPath(raw: string | null | undefined): string | null {
  if (!raw) return null;
  const trimmed = raw.trim();
  if (!trimmed.startsWith('/') || trimmed.startsWith('//')) return null;
  if (trimmed === '/login' || trimmed.startsWith('/auth/')) return null;
  return trimmed;
}

export function savePendingAuthRedirect(params: {
  inviteToken?: string | null;
  next?: string | null;
}): void {
  if (typeof window === 'undefined') return;
  try {
    const cleanInvite = params.inviteToken?.trim() || null;
    const cleanNext = sanitizeNextPath(params.next);
    if (cleanInvite) {
      window.sessionStorage.setItem(PENDING_INVITE_STORAGE_KEY, cleanInvite);
    }
    if (cleanNext) {
      window.sessionStorage.setItem(PENDING_NEXT_STORAGE_KEY, cleanNext);
    }
  } catch {
    // Ignore storage errors in restricted browsing contexts
  }
}

export function readPendingAuthRedirect(): {
  inviteToken: string | null;
  next: string | null;
} {
  if (typeof window === 'undefined') {
    return { inviteToken: null, next: null };
  }
  try {
    const inviteToken = window.sessionStorage.getItem(PENDING_INVITE_STORAGE_KEY)?.trim() || null;
    const next = sanitizeNextPath(window.sessionStorage.getItem(PENDING_NEXT_STORAGE_KEY));
    return { inviteToken, next };
  } catch {
    return { inviteToken: null, next: null };
  }
}

export function clearPendingAuthRedirect(): void {
  if (typeof window === 'undefined') return;
  try {
    window.sessionStorage.removeItem(PENDING_INVITE_STORAGE_KEY);
    window.sessionStorage.removeItem(PENDING_NEXT_STORAGE_KEY);
  } catch {
    // Ignore storage errors
  }
}

export function formatGoogleOAuthError(err: unknown): string {
  const code =
    err && typeof err === 'object' && 'code' in err && typeof err.code === 'string'
      ? err.code
      : '';
  const message =
    err && typeof err === 'object' && 'message' in err && typeof err.message === 'string'
      ? err.message
      : typeof err === 'string'
      ? err
      : '';
  const combined = `${code} ${message}`.trim();
  if (/invalid[_\s-]?origin|trusted[_\s-]?domain/i.test(combined)) {
    return 'Domain này chưa được thêm vào Trusted Domains trên Neon Auth Console — bạn có thể thêm domain tại Auth → Configuration → Domains trên Neon hoặc đăng ký trực tiếp bằng Gmail & mật khẩu ngay ở tab bên cạnh.';
  }
  return message || 'Không thể khởi tạo đăng nhập Google. Vui lòng thử lại.';
}
