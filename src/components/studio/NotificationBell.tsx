'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import { useRouter } from 'next/navigation';
import { Bell, CheckCheck } from 'lucide-react';
import type { NotificationItem } from '@/lib/types';
import { UserAvatar } from '@/components/studio/UserAvatar';
import { formatRelativeTime } from '@/components/studio/StudioFormatting';

export function NotificationBell() {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [notifications, setNotifications] = useState<NotificationItem[]>([]);
  const [unreadCount, setUnreadCount] = useState(0);
  const [loading, setLoading] = useState(false);
  const [markingAll, setMarkingAll] = useState(false);
  const containerRef = useRef<HTMLDivElement>(null);

  const fetchNotifications = useCallback(async () => {
    try {
      const res = await fetch('/api/notifications?limit=25', { cache: 'no-store' });
      if (!res.ok) return;
      const data = (await res.json()) as {
        notifications?: NotificationItem[];
        unreadCount?: number;
      };
      if (Array.isArray(data.notifications)) {
        setNotifications(data.notifications);
      }
      if (typeof data.unreadCount === 'number') {
        setUnreadCount(data.unreadCount);
      }
    } catch {
      // Ignore network hiccup during background refresh
    }
  }, []);

  useEffect(() => {
    setLoading(true);
    void fetchNotifications().finally(() => setLoading(false));

    const timer = setInterval(() => {
      if (document.visibilityState === 'visible') {
        void fetchNotifications();
      }
    }, 25000);

    const handleRefreshEvent = () => {
      void fetchNotifications();
    };
    const handleVisibility = () => {
      if (document.visibilityState === 'visible') {
        void fetchNotifications();
      }
    };

    window.addEventListener('fieldboard:notifications-refresh', handleRefreshEvent);
    window.addEventListener('focus', handleRefreshEvent);
    document.addEventListener('visibilitychange', handleVisibility);

    return () => {
      clearInterval(timer);
      window.removeEventListener('fieldboard:notifications-refresh', handleRefreshEvent);
      window.removeEventListener('focus', handleRefreshEvent);
      document.removeEventListener('visibilitychange', handleVisibility);
    };
  }, [fetchNotifications]);

  useEffect(() => {
    if (!open) return;
    const handleOutside = (e: MouseEvent) => {
      if (containerRef.current && !containerRef.current.contains(e.target as Node)) {
        setOpen(false);
      }
    };
    const handleKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setOpen(false);
      }
    };
    document.addEventListener('mousedown', handleOutside);
    window.addEventListener('keydown', handleKey);
    return () => {
      document.removeEventListener('mousedown', handleOutside);
      window.removeEventListener('keydown', handleKey);
    };
  }, [open]);

  const handleMarkAllRead = async () => {
    if (markingAll || unreadCount === 0) return;
    setMarkingAll(true);
    try {
      const res = await fetch('/api/notifications', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ markAll: true }),
      });
      if (res.ok) {
        const data = (await res.json()) as {
          notifications?: NotificationItem[];
          unreadCount?: number;
        };
        if (Array.isArray(data.notifications)) {
          setNotifications(data.notifications);
        } else {
          setNotifications((prev) => prev.map((n) => ({ ...n, isRead: true })));
        }
        setUnreadCount(typeof data.unreadCount === 'number' ? data.unreadCount : 0);
      }
    } finally {
      setMarkingAll(false);
    }
  };

  const handleOpenNotification = async (item: NotificationItem) => {
    if (!item.isRead) {
      setNotifications((prev) =>
        prev.map((n) => (n.id === item.id ? { ...n, isRead: true } : n))
      );
      setUnreadCount((curr) => Math.max(0, curr - 1));
      try {
        await fetch('/api/notifications', {
          method: 'PATCH',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ id: item.id }),
        });
      } catch {
        // Ignore non-fatal mark-read failure before navigation
      }
    }

    setOpen(false);
    if (item.projectId) {
      const target = item.taskId
        ? `/projects/${encodeURIComponent(item.projectId)}/board?task=${encodeURIComponent(
            item.taskId
          )}`
        : `/projects/${encodeURIComponent(item.projectId)}/board`;
      router.push(target);
    }
  };

  return (
    <div ref={containerRef} className="relative">
      <button
        type="button"
        onClick={() => {
          const next = !open;
          setOpen(next);
          if (next) void fetchNotifications();
        }}
        aria-label={
          unreadCount > 0 ? `Thông báo (${unreadCount} chưa đọc)` : 'Thông báo'
        }
        aria-expanded={open}
        aria-haspopup="dialog"
        className="studio-btn min-h-[36px] px-2.5 text-xs tabular-nums"
      >
        <Bell className="h-4 w-4 text-[var(--color-ink)]" />
        {unreadCount > 0 && (
          <span className="inline-flex min-w-[18px] h-[18px] items-center justify-center rounded-[2px] border border-[var(--color-ink)] bg-[var(--color-accent)] px-1 text-[11px] font-medium leading-none text-[var(--color-accent-ink)] tabular-nums">
            {unreadCount > 99 ? '99+' : unreadCount}
          </span>
        )}
      </button>

      {open && (
        <div
          role="dialog"
          aria-label="Hộp thông báo"
          className="studio-sheet crop-marks absolute right-0 top-full mt-2.5 z-50 w-[340px] sm:w-[380px] max-w-[calc(100dvw-2rem)] overflow-hidden"
        >
          <div className="flex items-center justify-between gap-2 border-b border-[var(--color-ink)] bg-[var(--color-paper)] px-4 py-3">
            <div className="flex items-baseline gap-2">
              <h2 className="font-display text-lg leading-none text-[var(--color-ink)]">
                Thông báo
              </h2>
              <span className="text-xs text-[var(--color-muted)] tabular-nums">
                {unreadCount > 0 ? `${unreadCount} chưa đọc` : 'Đã xem hết'}
              </span>
            </div>
            {unreadCount > 0 && (
              <button
                type="button"
                disabled={markingAll}
                onClick={() => void handleMarkAllRead()}
                className="studio-link inline-flex items-center gap-1 text-xs font-medium text-[var(--color-ink)] disabled:opacity-50"
              >
                <CheckCheck className="h-3.5 w-3.5 text-[var(--color-accent)]" />
                <span>Đánh dấu tất cả đã đọc</span>
              </button>
            )}
          </div>

          <div className="max-h-[380px] overflow-y-auto divide-y divide-[var(--color-rule)]">
            {loading && notifications.length === 0 ? (
              <div className="px-4 py-8 text-center text-xs text-[var(--color-muted)]">
                Đang tải thông báo...
              </div>
            ) : notifications.length === 0 ? (
              <div className="px-4 py-8 text-center text-xs text-[var(--color-muted)]">
                Bạn chưa có thông báo nào.
              </div>
            ) : (
              notifications.map((item) => (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => void handleOpenNotification(item)}
                  className={`flex w-full items-start gap-3 px-4 py-3 text-left transition-colors hover:bg-[var(--color-paper-2)]/70 ${
                    !item.isRead
                      ? 'border-l-2 border-l-[var(--color-accent)] bg-[var(--color-paper)]'
                      : 'border-l-2 border-l-transparent bg-[var(--color-paper-hi)]'
                  }`}
                >
                  {item.actor ? (
                    <UserAvatar user={item.actor} size="xs" tone="paper" />
                  ) : (
                    <span className="inline-flex h-6 w-6 shrink-0 items-center justify-center rounded-[3px] border border-[var(--color-rule)] bg-[var(--color-paper-2)] text-[10px] font-medium text-[var(--color-ink)]">
                      FB
                    </span>
                  )}

                  <div className="min-w-0 flex-1">
                    <p
                      className={`text-xs leading-relaxed ${
                        !item.isRead
                          ? 'font-medium text-[var(--color-ink)]'
                          : 'text-[var(--color-ink-2)]'
                      }`}
                    >
                      {item.message}
                    </p>
                    <div className="mt-1 flex flex-wrap items-center gap-2 text-[11px] text-[var(--color-muted)] tabular-nums">
                      <span>{formatRelativeTime(item.createdAt)}</span>
                      {item.projectName && (
                        <span className="rounded-[2px] border border-[var(--color-rule)] bg-[var(--color-paper-hi)] px-1.5 py-0.5 text-[10px] text-[var(--color-ink-2)] truncate max-w-[160px]">
                          {item.projectName}
                        </span>
                      )}
                    </div>
                  </div>
                </button>
              ))
            )}
          </div>
        </div>
      )}
    </div>
  );
}
