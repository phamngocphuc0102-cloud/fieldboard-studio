'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import {
  AlertTriangle,
  ArrowRight,
  CheckCircle2,
  KeyRound,
  Loader2,
  LogOut,
  Mail,
  ShieldCheck,
  Users,
} from 'lucide-react';
import type { InvitePreview, User } from '@/lib/types';
import { neonAuthClient } from '@/lib/auth-client';
import { GoogleGLogo } from '@/components/auth/GoogleGLogo';
import { savePendingAuthRedirect } from '@/components/auth/authStorage';

interface InviteClientProps {
  token: string;
  currentUser: User | null;
}

export function InviteClient({ token, currentUser }: InviteClientProps) {
  const router = useRouter();
  const [preview, setPreview] = useState<InvitePreview | null>(null);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [joining, setJoining] = useState(false);
  const [googleBusy, setGoogleBusy] = useState(false);
  const [actionError, setActionError] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    setLoadError(null);

    void (async () => {
      try {
        const res = await fetch(`/api/invites/${encodeURIComponent(token)}`, {
          cache: 'no-store',
        });
        const data = (await res.json()) as InvitePreview & { error?: string };
        if (cancelled) return;
        if (!res.ok) {
          setLoadError(
            data.error ?? 'Liên kết mời không tồn tại hoặc đã bị thu hồi.'
          );
          setPreview(null);
        } else {
          setPreview(data);
        }
      } catch {
        if (!cancelled) {
          setLoadError('Không thể tải thông tin lời mời.');
        }
      } finally {
        if (!cancelled) {
          setLoading(false);
        }
      }
    })();

    return () => {
      cancelled = true;
    };
  }, [token]);

  const handleAcceptInvite = async () => {
    setJoining(true);
    setActionError(null);
    try {
      const res = await fetch(`/api/invites/${encodeURIComponent(token)}`, {
        method: 'POST',
      });
      const data = (await res.json()) as {
        ok?: boolean;
        projectId?: string;
        error?: string;
      };
      if (!res.ok || !data.projectId) {
        setActionError(data.error ?? 'Không thể tham gia dự án lúc này.');
        return;
      }
      router.push(`/projects/${encodeURIComponent(data.projectId)}/board`);
      router.refresh();
    } catch {
      setActionError('Lỗi kết nối khi xác nhận tham gia dự án.');
    } finally {
      setJoining(false);
    }
  };

  const handleGoogleJoin = async () => {
    setActionError(null);
    setGoogleBusy(true);
    savePendingAuthRedirect({
      inviteToken: token,
      next: preview?.projectId
        ? `/projects/${encodeURIComponent(preview.projectId)}/board`
        : null,
    });
    try {
      const result = await neonAuthClient.signIn.social({
        provider: 'google',
        callbackURL: '/auth/callback',
        errorCallbackURL: `/login?invite=${encodeURIComponent(token)}&oauth=google_error`,
      });
      if (result && 'error' in result && result.error) {
        setActionError(
          result.error.message || 'Không thể khởi tạo đăng nhập Google.'
        );
        setGoogleBusy(false);
        return;
      }
      if (result && 'data' in result && result.data && typeof result.data === 'object') {
        const maybeUrl = (result.data as { url?: string }).url;
        if (maybeUrl) {
          window.location.href = maybeUrl;
        }
      }
    } catch {
      setActionError('Không thể kết nối đăng nhập Google (Gmail).');
      setGoogleBusy(false);
    }
  };

  const handleSwitchAccount = async () => {
    await fetch('/api/auth/logout', { method: 'POST' });
    router.push(`/login?invite=${encodeURIComponent(token)}`);
    router.refresh();
  };

  const restrictedMismatch =
    Boolean(preview?.restrictedEmail) &&
    Boolean(currentUser) &&
    preview!.restrictedEmail!.trim().toLowerCase() !==
      currentUser!.email.trim().toLowerCase();

  return (
    <main className="studio-proof-screen min-h-screen flex items-center justify-center px-4 py-12">
      <div className="w-full max-w-[500px]">
        <header className="mb-7">
          <div className="flex items-baseline justify-between gap-4">
            <Link
              href={currentUser ? '/dashboard' : '/login'}
              className="font-display text-3xl leading-none text-[var(--color-ink)]"
            >
              FieldBoard
            </Link>
            <span className="text-xs font-medium text-[var(--color-muted)]">
              Thư mời tham gia dự án
            </span>
          </div>
          <div className="studio-guide mt-3 w-full" aria-hidden="true" />
        </header>

        <section className="studio-sheet crop-marks p-6 sm:p-8">
          {loading ? (
            <div className="py-8 text-center">
              <Loader2 className="mx-auto h-6 w-6 animate-spin text-[var(--color-accent)]" />
              <p className="mt-3 text-sm text-[var(--color-ink-2)]">
                Đang kiểm tra liên kết mời...
              </p>
            </div>
          ) : loadError || !preview ? (
            <div className="space-y-5">
              <div className="flex items-start gap-3 border-b border-[var(--color-rule)] pb-4">
                <AlertTriangle className="h-5 w-5 shrink-0 text-[var(--color-danger)] mt-0.5" />
                <div>
                  <h1 className="font-display text-2xl text-[var(--color-ink)]">
                    Liên kết mời không khả dụng
                  </h1>
                  <p className="mt-1.5 text-sm text-[var(--color-ink-2)]">
                    {loadError ?? 'Liên kết mời không tồn tại hoặc đã bị thu hồi.'}
                  </p>
                </div>
              </div>

              <div className="flex flex-wrap gap-3">
                <Link
                  href={currentUser ? '/dashboard' : '/login'}
                  className="studio-btn-primary"
                >
                  <span>{currentUser ? 'Về Tổng quan' : 'Đến trang đăng nhập'}</span>
                  <ArrowRight className="h-4 w-4" />
                </Link>
              </div>
            </div>
          ) : (
            <div className="space-y-6">
              <div className="border-b border-[var(--color-rule)] pb-4">
                <div className="flex flex-wrap items-center justify-between gap-2 mb-2">
                  <span className="inline-flex items-center gap-1.5 rounded-[3px] border border-[var(--color-ink)] bg-[var(--color-paper-2)] px-2.5 py-0.5 text-xs font-medium text-[var(--color-ink)]">
                    <ShieldCheck className="h-3.5 w-3.5 text-[var(--color-accent)]" />
                    <span>
                      Vai trò: {preview.role === 'leader' ? 'Trưởng nhóm' : 'Thành viên'}
                    </span>
                  </span>

                  {preview.expired && (
                    <span className="rounded-[3px] border border-[var(--color-danger)] bg-[var(--color-danger)]/10 px-2.5 py-0.5 text-xs font-medium text-[var(--color-ink)]">
                      Đã hết hạn
                    </span>
                  )}
                  {!preview.expired && preview.alreadyAccepted && (
                    <span className="rounded-[3px] border border-[var(--color-rule)] bg-[var(--color-paper)] px-2.5 py-0.5 text-xs font-medium text-[var(--color-muted)]">
                      Đã sử dụng
                    </span>
                  )}
                </div>

                <h1 className="font-display text-3xl leading-snug text-[var(--color-ink)]">
                  {preview.projectName}
                </h1>
                <p className="mt-1.5 text-sm text-[var(--color-ink-2)]">
                  {preview.inviterName
                    ? `${preview.inviterName} mời bạn tham gia cộng tác trên bảng Kanban của dự án này.`
                    : 'Bạn được mời tham gia cộng tác trên bảng Kanban của dự án này.'}
                </p>
              </div>

              {preview.restrictedEmail && (
                <div className="flex items-start gap-2.5 rounded-[3px] border border-[var(--color-rule)] bg-[var(--color-paper)] px-3.5 py-2.5 text-xs text-[var(--color-ink-2)]">
                  <Mail className="h-4 w-4 shrink-0 text-[var(--color-accent)] mt-0.5" />
                  <span>
                    Lời mời này được cấp riêng cho email{' '}
                    <strong className="font-medium text-[var(--color-ink)]">
                      {preview.restrictedEmail}
                    </strong>
                    .
                  </span>
                </div>
              )}

              {actionError && (
                <div
                  role="alert"
                  className="rounded-[3px] border border-[var(--color-danger)] bg-[var(--color-danger)]/10 px-3.5 py-2.5 text-sm text-[var(--color-ink)]"
                >
                  {actionError}
                </div>
              )}

              {preview.expired ? (
                <div className="space-y-4">
                  <p className="text-sm text-[var(--color-ink-2)]">
                    Liên kết mời đã quá hạn hiệu lực. Vui lòng liên hệ Trưởng nhóm để nhận liên kết mới.
                  </p>
                  <Link
                    href={currentUser ? '/dashboard' : '/login'}
                    className="studio-btn"
                  >
                    <span>{currentUser ? 'Về Tổng quan' : 'Về trang đăng nhập'}</span>
                  </Link>
                </div>
              ) : preview.alreadyAccepted ? (
                <div className="space-y-4">
                  <div className="flex items-center gap-2 text-sm text-[var(--color-ink-2)]">
                    <CheckCircle2 className="h-4 w-4 text-[var(--color-accent)] shrink-0" />
                    <span>Lời mời này đã được kích hoạt trước đó.</span>
                  </div>
                  <div className="flex flex-wrap gap-3">
                    {currentUser && preview.projectId ? (
                      <button
                        type="button"
                        disabled={joining}
                        onClick={() => void handleAcceptInvite()}
                        className="studio-btn-primary"
                      >
                        <Users className="h-4 w-4" />
                        <span>{joining ? 'Đang mở...' : 'Mở bảng dự án'}</span>
                      </button>
                    ) : null}
                    <Link
                      href={currentUser ? '/dashboard' : '/login'}
                      className="studio-btn"
                    >
                      <span>{currentUser ? 'Về Tổng quan' : 'Đăng nhập tài khoản'}</span>
                    </Link>
                  </div>
                </div>
              ) : currentUser ? (
                <div className="space-y-4">
                  <div className="rounded-[3px] border border-[var(--color-rule)] bg-[var(--color-paper)] px-3.5 py-2.5 text-xs text-[var(--color-ink-2)]">
                    Đang đăng nhập với tài khoản{' '}
                    <strong className="font-medium text-[var(--color-ink)]">
                      {currentUser.fullName} ({currentUser.email})
                    </strong>
                  </div>

                  {restrictedMismatch ? (
                    <div className="space-y-3">
                      <p className="text-xs text-[var(--color-danger)]">
                        Email hiện tại không khớp với email được mời ({preview.restrictedEmail}).
                      </p>
                      <button
                        type="button"
                        onClick={() => void handleSwitchAccount()}
                        className="studio-btn w-full"
                      >
                        <LogOut className="h-4 w-4" />
                        <span>Đăng xuất để đổi tài khoản</span>
                      </button>
                    </div>
                  ) : (
                    <button
                      type="button"
                      disabled={joining}
                      onClick={() => void handleAcceptInvite()}
                      className="studio-btn-primary w-full"
                    >
                      <Users className="h-4 w-4" />
                      <span>
                        {joining ? 'Đang tham gia dự án...' : 'Tham gia dự án ngay'}
                      </span>
                    </button>
                  )}
                </div>
              ) : (
                <div className="space-y-3">
                  <button
                    type="button"
                    disabled={googleBusy}
                    onClick={() => void handleGoogleJoin()}
                    className="studio-btn studio-btn-double w-full min-h-[46px] justify-center gap-3 text-sm font-medium"
                  >
                    <GoogleGLogo className="h-4 w-4 shrink-0" />
                    <span>
                      {googleBusy
                        ? 'Đang chuyển hướng Google...'
                        : 'Đăng nhập Google (Gmail) để tham gia'}
                    </span>
                  </button>

                  <Link
                    href={`/login?invite=${encodeURIComponent(token)}`}
                    className="studio-btn-primary w-full"
                  >
                    <KeyRound className="h-4 w-4" />
                    <span>Đăng nhập / Đăng ký bằng Email</span>
                  </Link>
                </div>
              )}
            </div>
          )}
        </section>
      </div>
    </main>
  );
}
