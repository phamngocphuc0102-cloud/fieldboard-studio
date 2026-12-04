'use client';

import { useEffect, useState, type FormEvent } from 'react';
import { useRouter, useSearchParams } from 'next/navigation';
import { ArrowRight, KeyRound, Loader2, MailCheck, ShieldCheck, UserPlus } from 'lucide-react';
import { neonAuthClient } from '@/lib/auth-client';
import { GoogleGLogo } from './GoogleGLogo';
import {
  clearPendingAuthRedirect,
  readPendingAuthRedirect,
  sanitizeNextPath,
  savePendingAuthRedirect,
} from './authStorage';

type AuthMode = 'login' | 'register';

export function LoginClient() {
  const router = useRouter();
  const searchParams = useSearchParams();

  const [mode, setMode] = useState<AuthMode>('login');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [fullName, setFullName] = useState('');
  const [roleTitle, setRoleTitle] = useState('Thành viên');
  const [loading, setLoading] = useState(false);
  const [googleLoading, setGoogleLoading] = useState(false);
  const [syncingGoogle, setSyncingGoogle] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [inviteToken, setInviteToken] = useState<string | null>(null);
  const [nextPath, setNextPath] = useState<string | null>(null);

  useEffect(() => {
    const urlInvite = searchParams.get('invite')?.trim() || null;
    const urlNext = sanitizeNextPath(searchParams.get('next'));
    const stored = readPendingAuthRedirect();

    const effectiveInvite = urlInvite || stored.inviteToken;
    const effectiveNext = urlNext || stored.next;

    if (urlInvite || urlNext) {
      savePendingAuthRedirect({ inviteToken: urlInvite, next: urlNext });
    }
    setInviteToken(effectiveInvite);
    setNextPath(effectiveNext);

    const oauthParam = searchParams.get('oauth');
    const oauthError = searchParams.get('error');
    const verifier = searchParams.get('neon_auth_session_verifier')?.trim() || null;

    if (oauthParam === 'google_error' || oauthError) {
      setError('Đăng nhập Google không thành công hoặc đã bị hủy. Vui lòng thử lại.');
      return;
    }

    if (verifier || oauthParam === 'google') {
      let cancelled = false;
      setSyncingGoogle(true);
      setError(null);

      void (async () => {
        try {
          const res = await fetch('/api/auth/google-sync', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
              inviteToken: effectiveInvite,
              neon_auth_session_verifier: verifier,
            }),
          });
          const data = (await res.json()) as {
            joinedProjectId?: string | null;
            error?: string;
          };
          if (cancelled) return;
          if (!res.ok) {
            setError(
              data.error ?? 'Không thể xác thực tài khoản Google. Vui lòng thử đăng nhập lại.'
            );
            setSyncingGoogle(false);
            return;
          }
          clearPendingAuthRedirect();
          const target = data.joinedProjectId
            ? `/projects/${encodeURIComponent(data.joinedProjectId)}/board`
            : effectiveNext || '/dashboard';
          router.replace(target);
          router.refresh();
        } catch {
          if (!cancelled) {
            setError('Lỗi kết nối khi đồng bộ phiên Google.');
            setSyncingGoogle(false);
          }
        }
      })();

      return () => {
        cancelled = true;
      };
    }
  }, [searchParams, router]);

  const navigateAfterAuth = (joinedProjectId?: string | null) => {
    const stored = readPendingAuthRedirect();
    const resolvedNext = nextPath || stored.next;
    clearPendingAuthRedirect();
    if (joinedProjectId) {
      router.push(`/projects/${encodeURIComponent(joinedProjectId)}/board`);
    } else if (resolvedNext) {
      router.push(resolvedNext);
    } else {
      router.push('/dashboard');
    }
    router.refresh();
  };

  const handleGoogleLogin = async () => {
    setError(null);
    setGoogleLoading(true);
    savePendingAuthRedirect({ inviteToken, next: nextPath });
    try {
      const result = await neonAuthClient.signIn.social({
        provider: 'google',
        callbackURL: '/auth/callback',
        errorCallbackURL: '/login?oauth=google_error',
      });
      if (result && 'error' in result && result.error) {
        setError(
          result.error.message ||
            'Không thể khởi tạo đăng nhập Google. Vui lòng thử lại.'
        );
        setGoogleLoading(false);
        return;
      }
      if (result && 'data' in result && result.data && typeof result.data === 'object') {
        const maybeUrl = (result.data as { url?: string }).url;
        if (maybeUrl) {
          window.location.href = maybeUrl;
        }
      }
    } catch {
      setError('Không thể kết nối dịch vụ đăng nhập Google (Gmail).');
      setGoogleLoading(false);
    }
  };

  const performLogin = async (loginEmail: string, loginPassword: string) => {
    setError(null);
    setLoading(true);
    try {
      const activeInvite = inviteToken || readPendingAuthRedirect().inviteToken;
      const res = await fetch('/api/auth/login', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          email: loginEmail,
          password: loginPassword,
          inviteToken: activeInvite,
        }),
      });
      const data = (await res.json()) as {
        error?: string;
        joinedProjectId?: string | null;
      };
      if (!res.ok) {
        setError(data.error ?? 'Đăng nhập thất bại.');
        return;
      }
      navigateAfterAuth(data.joinedProjectId);
    } catch {
      setError('Không thể kết nối máy chủ. Vui lòng thử lại.');
    } finally {
      setLoading(false);
    }
  };

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    if (mode === 'login') {
      await performLogin(email, password);
      return;
    }

    setError(null);
    setLoading(true);
    try {
      const activeInvite = inviteToken || readPendingAuthRedirect().inviteToken;
      const res = await fetch('/api/auth/register', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          email,
          password,
          fullName,
          roleTitle,
          inviteToken: activeInvite,
        }),
      });
      const data = (await res.json()) as {
        error?: string;
        joinedProjectId?: string | null;
      };
      if (!res.ok) {
        setError(data.error ?? 'Đăng ký thất bại.');
        return;
      }
      navigateAfterAuth(data.joinedProjectId);
    } catch {
      setError('Không thể kết nối máy chủ. Vui lòng thử lại.');
    } finally {
      setLoading(false);
    }
  };

  const busy = loading || googleLoading || syncingGoogle;

  return (
    <main className="studio-proof-screen min-h-screen flex items-center justify-center px-4 py-12">
      <div className="w-full max-w-[460px]">
        <header className="mb-8">
          <div className="flex items-baseline justify-between gap-4">
            <h1 className="font-display text-4xl leading-none text-[var(--color-ink)]">
              FieldBoard
            </h1>
            <span className="text-xs font-medium text-[var(--color-muted)] tabular-nums">
              Phiên bản 2.0 / Studio Cloud
            </span>
          </div>
          <div className="studio-guide mt-3 w-full" aria-hidden="true" />
          <p className="mt-3 text-sm text-[var(--color-ink-2)]">
            Không gian điều phối công việc nhóm Kanban, phân quyền minh bạch và đồng bộ thời gian thực.
          </p>
        </header>

        <section className="studio-sheet crop-marks p-6 sm:p-8">
          <div
            className="grid grid-cols-2 border-b border-[var(--color-rule)] mb-6"
            role="tablist"
            aria-label="Chọn hình thức xác thực"
          >
            <button
              type="button"
              role="tab"
              aria-selected={mode === 'login'}
              onClick={() => {
                setMode('login');
                setError(null);
              }}
              className={`pb-3 text-sm font-medium border-b-2 transition-colors ${
                mode === 'login'
                  ? 'border-[var(--color-accent)] text-[var(--color-ink)]'
                  : 'border-transparent text-[var(--color-muted)] hover:text-[var(--color-ink)]'
              }`}
            >
              Đăng nhập
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={mode === 'register'}
              onClick={() => {
                setMode('register');
                setError(null);
              }}
              className={`pb-3 text-sm font-medium border-b-2 transition-colors ${
                mode === 'register'
                  ? 'border-[var(--color-accent)] text-[var(--color-ink)]'
                  : 'border-transparent text-[var(--color-muted)] hover:text-[var(--color-ink)]'
              }`}
            >
              Đăng ký tài khoản
            </button>
          </div>

          {inviteToken && (
            <div className="mb-5 flex items-start gap-2.5 rounded-[3px] border border-[var(--color-ink)] bg-[var(--color-paper)] px-3.5 py-2.5 text-xs text-[var(--color-ink)]">
              <MailCheck className="h-4 w-4 shrink-0 text-[var(--color-accent)] mt-0.5" />
              <span>
                Bạn đang có lời mời tham gia dự án. Hãy đăng nhập hoặc đăng ký để vào thẳng bảng công việc.
              </span>
            </div>
          )}

          {syncingGoogle && (
            <div className="mb-5 flex items-center gap-2.5 rounded-[3px] border border-[var(--color-ink)] bg-[var(--color-paper)] px-3.5 py-3 text-sm text-[var(--color-ink)]">
              <Loader2 className="h-4 w-4 shrink-0 animate-spin text-[var(--color-accent)]" />
              <span>Đang đồng bộ tài khoản Google (Gmail)...</span>
            </div>
          )}

          {error && (
            <div
              role="alert"
              className="mb-5 rounded-[3px] border border-[var(--color-danger)] bg-[var(--color-danger)]/10 px-3.5 py-2.5 text-sm text-[var(--color-ink)]"
            >
              {error}
            </div>
          )}

          {/* Prominent Google OAuth CTA on top of BOTH Login and Register tabs */}
          <div className="mb-5">
            <button
              type="button"
              disabled={busy}
              onClick={() => void handleGoogleLogin()}
              className="studio-btn studio-btn-double w-full min-h-[46px] justify-center gap-3 text-sm font-medium"
            >
              <GoogleGLogo className="h-4 w-4 shrink-0" />
              <span>
                {googleLoading
                  ? 'Đang chuyển hướng Google...'
                  : 'Tiếp tục với Google (Gmail)'}
              </span>
            </button>

            <div className="mt-5 flex items-center gap-3">
              <div className="h-[1px] flex-1 bg-[var(--color-rule)]" aria-hidden="true" />
              <span className="text-xs text-[var(--color-muted)]">
                {mode === 'login' ? 'hoặc đăng nhập bằng email' : 'hoặc đăng ký bằng email'}
              </span>
              <div className="h-[1px] flex-1 bg-[var(--color-rule)]" aria-hidden="true" />
            </div>
          </div>

          <form onSubmit={handleSubmit} className="space-y-4">
            {mode === 'register' && (
              <>
                <div>
                  <label
                    htmlFor="auth-fullname"
                    className="block text-[13px] font-medium text-[var(--color-muted)] mb-1.5"
                  >
                    Họ và tên
                  </label>
                  <div className="crop-field">
                    <input
                      id="auth-fullname"
                      type="text"
                      required
                      value={fullName}
                      onChange={(e) => setFullName(e.target.value)}
                      placeholder="Ví dụ: Nguyễn Minh"
                      className="studio-input"
                    />
                  </div>
                </div>

                <div>
                  <label
                    htmlFor="auth-roletitle"
                    className="block text-[13px] font-medium text-[var(--color-muted)] mb-1.5"
                  >
                    Chức danh chuyên môn
                  </label>
                  <div className="crop-field">
                    <input
                      id="auth-roletitle"
                      type="text"
                      value={roleTitle}
                      onChange={(e) => setRoleTitle(e.target.value)}
                      placeholder="Thiết kế UI, Backend, QA..."
                      className="studio-input"
                    />
                  </div>
                </div>
              </>
            )}

            <div>
              <label
                htmlFor="auth-email"
                className="block text-[13px] font-medium text-[var(--color-muted)] mb-1.5"
              >
                Địa chỉ email
              </label>
              <div className="crop-field">
                <input
                  id="auth-email"
                  type="email"
                  required
                  autoComplete="email"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="minh@fieldboard.vn"
                  className="studio-input"
                />
              </div>
            </div>

            <div>
              <label
                htmlFor="auth-password"
                className="block text-[13px] font-medium text-[var(--color-muted)] mb-1.5"
              >
                Mật khẩu
              </label>
              <div className="crop-field">
                <input
                  id="auth-password"
                  type="password"
                  required
                  minLength={6}
                  autoComplete={mode === 'login' ? 'current-password' : 'new-password'}
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder="Tối thiểu 6 ký tự"
                  className="studio-input"
                />
              </div>
            </div>

            <div className="pt-2">
              <button
                type="submit"
                disabled={busy}
                className="studio-btn-primary w-full"
              >
                {mode === 'login' ? (
                  <>
                    <KeyRound className="h-4 w-4" />
                    <span>{loading ? 'Đang xác thực...' : 'Vào bảng làm việc'}</span>
                  </>
                ) : (
                  <>
                    <UserPlus className="h-4 w-4" />
                    <span>{loading ? 'Đang tạo tài khoản...' : 'Tạo tài khoản mới'}</span>
                  </>
                )}
              </button>
            </div>
          </form>

          <div className="mt-7 border-t border-[var(--color-rule)] pt-5">
            <div className="flex items-center justify-between mb-3">
              <span className="text-[13px] font-medium text-[var(--color-muted)]">
                Đăng nhập nhanh tài khoản mẫu (mật khẩu 123456)
              </span>
            </div>

            <div className="space-y-2.5">
              <button
                type="button"
                disabled={busy}
                onClick={() => {
                  setMode('login');
                  setEmail('minh@fieldboard.vn');
                  setPassword('123456');
                  void performLogin('minh@fieldboard.vn', '123456');
                }}
                className="studio-btn w-full justify-between px-3.5 text-left"
              >
                <span className="flex items-center gap-2 min-w-0 truncate">
                  <ShieldCheck className="h-4 w-4 shrink-0 text-[var(--color-accent)]" />
                  <span className="truncate">Trưởng nhóm: minh@fieldboard.vn</span>
                </span>
                <ArrowRight className="h-4 w-4 shrink-0 text-[var(--color-muted)]" />
              </button>

              <button
                type="button"
                disabled={busy}
                onClick={() => {
                  setMode('login');
                  setEmail('lan@fieldboard.vn');
                  setPassword('123456');
                  void performLogin('lan@fieldboard.vn', '123456');
                }}
                className="studio-btn w-full justify-between px-3.5 text-left"
              >
                <span className="flex items-center gap-2 min-w-0 truncate">
                  <KeyRound className="h-4 w-4 shrink-0 text-[var(--color-ink-2)]" />
                  <span className="truncate">Thành viên: lan@fieldboard.vn</span>
                </span>
                <ArrowRight className="h-4 w-4 shrink-0 text-[var(--color-muted)]" />
              </button>
            </div>
          </div>
        </section>
      </div>
    </main>
  );
}
