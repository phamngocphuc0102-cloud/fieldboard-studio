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
