'use client';

import { useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
import { AlertTriangle, ArrowLeft, Loader2, RefreshCw } from 'lucide-react';
import {
  clearPendingAuthRedirect,
  readPendingAuthRedirect,
  sanitizeNextPath,
} from './authStorage';

export function AuthCallbackClient() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const [error, setError] = useState<string | null>(null);
  const [statusText, setStatusText] = useState('Đang xác thực phiên Google (Gmail)...');
  const [retrying, setRetrying] = useState(false);

  const runSync = useCallback(async () => {
    const errParam = searchParams.get('error');
    const errDesc = searchParams.get('error_description');
    if (errParam) {
      setError(
        errDesc || 'Quá trình đăng nhập Google đã bị hủy hoặc không hợp lệ.'
      );
      return;
    }

    const verifier = searchParams.get('neon_auth_session_verifier')?.trim() || null;
    const urlInvite = searchParams.get('invite')?.trim() || null;
    const urlNext = sanitizeNextPath(searchParams.get('next'));
    const stored = readPendingAuthRedirect();

    const inviteToken = urlInvite || stored.inviteToken;
    const nextPath = urlNext || stored.next;

    setError(null);
    setStatusText('Đang đồng bộ tài khoản vào không gian làm việc...');

    try {
      const res = await fetch('/api/auth/google-sync', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          inviteToken,
          neon_auth_session_verifier: verifier,
        }),
      });
      const data = (await res.json()) as {
        joinedProjectId?: string | null;
        error?: string;
      };

      if (!res.ok) {
        setError(
          data.error ??
            'Không tìm thấy phiên Google hợp lệ. Vui lòng thử đăng nhập lại.'
        );
        return;
      }

      clearPendingAuthRedirect();
      const target = data.joinedProjectId
        ? `/projects/${encodeURIComponent(data.joinedProjectId)}/board`
        : nextPath || '/dashboard';

      router.replace(target);
      router.refresh();
    } catch {
      setError('Không thể kết nối máy chủ để hoàn tất đăng nhập Google.');
    }
  }, [searchParams, router]);

  useEffect(() => {
    void runSync();
  }, [runSync]);

  const handleRetry = async () => {
    setRetrying(true);
    await runSync();
    setRetrying(false);
  };

  return (
    <main className="studio-proof-screen min-h-screen flex items-center justify-center px-4 py-12">
      <div className="w-full max-w-[440px]">
        <div className="mb-6">
          <div className="flex items-baseline justify-between">
            <span className="font-display text-3xl text-[var(--color-ink)]">
              FieldBoard
            </span>
            <span className="text-xs text-[var(--color-muted)]">Xác thực Google</span>
          </div>
          <div className="studio-guide mt-3 w-full" aria-hidden="true" />
        </div>

        <section className="studio-sheet crop-marks p-6 sm:p-8">
          {error ? (
            <div>
              <div className="flex items-start gap-3 border-b border-[var(--color-rule)] pb-4">
                <AlertTriangle className="h-5 w-5 shrink-0 text-[var(--color-danger)] mt-0.5" />
                <div>
                  <h1 className="font-display text-2xl text-[var(--color-ink)]">
                    Không thể hoàn tất đăng nhập
                  </h1>
                  <p className="mt-1.5 text-sm text-[var(--color-ink-2)]">{error}</p>
                </div>
              </div>

              <div className="mt-5 flex flex-wrap items-center gap-3">
                <button
                  type="button"
                  disabled={retrying}
                  onClick={() => void handleRetry()}
                  className="studio-btn min-h-[40px] text-xs"
                >
                  <RefreshCw className="h-3.5 w-3.5" />
                  <span>{retrying ? 'Đang thử lại...' : 'Thử đồng bộ lại'}</span>
                </button>
                <Link href="/login" className="studio-btn-primary min-h-[40px] text-xs">
                  <ArrowLeft className="h-3.5 w-3.5" />
                  <span>Quay lại trang đăng nhập</span>
                </Link>
              </div>
            </div>
          ) : (
            <div className="py-4 text-center">
              <Loader2 className="mx-auto h-6 w-6 animate-spin text-[var(--color-accent)]" />
              <h1 className="mt-4 font-display text-2xl text-[var(--color-ink)]">
                Đang thiết lập bảng làm việc
              </h1>
              <p className="mt-2 text-sm text-[var(--color-ink-2)]">{statusText}</p>
            </div>
          )}
        </section>
      </div>
    </main>
  );
}
