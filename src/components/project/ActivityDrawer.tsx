'use client';

import { useEffect, useRef } from 'react';
import { History, X } from 'lucide-react';
import type { ActivityLog } from '@/lib/types';
import { UserAvatar } from '@/components/studio/UserAvatar';
import {
  formatActivityMessage,
  formatDateTime,
} from '@/components/studio/StudioFormatting';

interface ActivityDrawerProps {
  open: boolean;
  activities: ActivityLog[];
  onClose: () => void;
}

export function ActivityDrawer({ open, activities, onClose }: ActivityDrawerProps) {
  const onCloseRef = useRef(onClose);
  onCloseRef.current = onClose;

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onCloseRef.current();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open]);

  if (!open) return null;

  return (
    <div
      className="fixed inset-0 z-50 flex justify-end bg-[var(--color-ink)]/35"
      role="dialog"
      aria-modal="true"
      aria-labelledby="activity-drawer-title"
      onClick={onClose}
    >
      <aside
        className="h-full w-full max-w-md border-l border-[var(--color-ink)] bg-[var(--color-paper-hi)] shadow-[var(--shadow-sheet)] flex flex-col"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between border-b border-[var(--color-rule)] px-5 py-4">
          <div className="flex items-center gap-2">
            <History className="h-4 w-4 text-[var(--color-accent)]" />
            <h2 id="activity-drawer-title" className="font-display text-xl text-[var(--color-ink)]">
              Nhật ký hoạt động
            </h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Đóng nhật ký"
            className="rounded-[2px] p-1 text-[var(--color-muted)] hover:bg-[var(--color-paper-2)] hover:text-[var(--color-ink)]"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="flex-1 overflow-y-auto px-5 py-4">
          {activities.length === 0 ? (
            <p className="text-sm text-[var(--color-muted)]">
              Chưa có hoạt động nào được ghi nhận trong dự án này.
            </p>
          ) : (
            <div className="studio-set">
              {activities.map((log) => (
                <div key={log.id} className="flex items-start gap-3 py-3">
                  {log.actor ? (
                    <UserAvatar user={log.actor} size="xs" tone="paper" />
                  ) : (
                    <span className="h-6 w-6 shrink-0 rounded-[3px] border border-[var(--color-rule)] bg-[var(--color-paper-2)]" />
                  )}
                  <div className="min-w-0 flex-1">
                    <p className="text-xs text-[var(--color-ink-2)] leading-relaxed">
                      <strong className="font-medium text-[var(--color-ink)]">
                        {log.actor?.fullName ?? 'Hệ thống'}
                      </strong>{' '}
                      {formatActivityMessage(log)}
                    </p>
                    <span className="mt-1 block text-[11px] text-[var(--color-muted)] tabular-nums">
                      {formatDateTime(log.createdAt)}
                    </span>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      </aside>
    </div>
  );
}
