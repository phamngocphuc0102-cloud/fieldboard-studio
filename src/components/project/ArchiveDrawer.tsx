'use client';

import { useEffect, useRef, useState } from 'react';
import { Archive, Calendar, RotateCcw, Trash2, X } from 'lucide-react';
import type { Column, ProjectRole, Task } from '@/lib/types';
import { ConfirmDialog } from '@/components/studio/ConfirmDialog';
import {
  PRIORITY_META,
  formatDateTime,
  formatShortDate,
} from '@/components/studio/StudioFormatting';

interface ArchiveDrawerProps {
  open: boolean;
  archivedTasks: Task[];
  columns: Column[];
  myRole: ProjectRole;
  onClose: () => void;
  onRestored: (task: Task) => void;
  onDeleted: (taskId: string) => void;
}

export function ArchiveDrawer({
  open,
  archivedTasks,
  columns,
  myRole,
  onClose,
  onRestored,
  onDeleted,
}: ArchiveDrawerProps) {
  const [busyId, setBusyId] = useState<string | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<Task | null>(null);
  const [deleting, setDeleting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const onCloseRef = useRef(onClose);
  onCloseRef.current = onClose;

  useEffect(() => {
    if (!open) return;
    setError(null);
  }, [open]);

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !deleteTarget) {
        onCloseRef.current();
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, deleteTarget]);

  if (!open) return null;

  const columnMap = new Map(columns.map((c) => [c.id, c.title]));
  const sortedArchived = [...archivedTasks].sort(
    (a, b) => Date.parse(b.updatedAt) - Date.parse(a.updatedAt)
  );

  const handleRestore = async (task: Task) => {
    setBusyId(task.id);
    setError(null);
    try {
      const res = await fetch(`/api/tasks/${encodeURIComponent(task.id)}/archive`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ isArchived: false }),
      });
      const body = (await res.json()) as { task?: Task; error?: string };
      if (!res.ok || !body.task) {
        setError(body.error ?? 'Không thể khôi phục thẻ công việc.');
        return;
      }
      onRestored(body.task);
    } catch {
      setError('Lỗi kết nối khi khôi phục thẻ.');
    } finally {
      setBusyId(null);
    }
  };

  const handleConfirmDelete = async () => {
    if (!deleteTarget) return;
    setDeleting(true);
    setError(null);
    try {
      const res = await fetch(`/api/tasks/${encodeURIComponent(deleteTarget.id)}`, {
        method: 'DELETE',
      });
      if (!res.ok) {
        const body = (await res.json()) as { error?: string };
        setError(body.error ?? 'Không thể xóa vĩnh viễn thẻ.');
        setDeleteTarget(null);
        return;
      }
      onDeleted(deleteTarget.id);
      setDeleteTarget(null);
    } catch {
      setError('Lỗi kết nối khi xóa thẻ.');
      setDeleteTarget(null);
    } finally {
      setDeleting(false);
    }
  };

  return (
    <>
      <div
        className="fixed inset-0 z-50 flex justify-end bg-[var(--color-ink)]/35"
        role="dialog"
        aria-modal="true"
        aria-labelledby="archive-drawer-title"
        onClick={onClose}
      >
        <aside
          className="h-full w-full max-w-md border-l border-[var(--color-ink)] bg-[var(--color-paper-hi)] shadow-[var(--shadow-sheet)] flex flex-col"
          onClick={(e) => e.stopPropagation()}
        >
          <div className="flex items-center justify-between border-b border-[var(--color-rule)] px-5 py-4">
            <div className="flex items-center gap-2">
              <Archive className="h-4 w-4 text-[var(--color-accent)]" />
              <h2 id="archive-drawer-title" className="font-display text-xl text-[var(--color-ink)]">
                Kho lưu trữ ({sortedArchived.length})
              </h2>
            </div>
            <button
              type="button"
              onClick={onClose}
              aria-label="Đóng kho lưu trữ"
              className="rounded-[2px] p-1 text-[var(--color-muted)] hover:bg-[var(--color-paper-2)] hover:text-[var(--color-ink)]"
            >
              <X className="h-4 w-4" />
            </button>
          </div>

          {error && (
            <div
              role="alert"
              className="mx-5 mt-4 rounded-[3px] border border-[var(--color-danger)] bg-[var(--color-danger)]/10 px-3 py-2 text-xs text-[var(--color-ink)]"
            >
              {error}
            </div>
          )}

          <div className="flex-1 overflow-y-auto px-5 py-4">
            {sortedArchived.length === 0 ? (
              <div className="rounded-[3px] border border-dashed border-[var(--color-rule)] bg-[var(--color-paper)] p-6 text-center text-sm text-[var(--color-muted)]">
                Chưa có thẻ công việc nào được lưu trữ.
              </div>
            ) : (
              <div className="studio-set">
                {sortedArchived.map((task) => {
                  const priorityMeta = PRIORITY_META[task.priority];
                  const colTitle = columnMap.get(task.columnId) ?? 'Danh sách';
                  const isBusy = busyId === task.id;
                  return (
                    <div key={task.id} className="py-3.5 space-y-2.5">
                      <div className="flex flex-wrap items-center gap-1.5">
                        <span
                          className={`inline-flex items-center rounded-[3px] border px-1.5 py-0.5 text-[11px] font-medium ${priorityMeta.borderClass} ${priorityMeta.bgClass} ${priorityMeta.textClass}`}
                        >
                          {priorityMeta.label}
                        </span>
                        <span className="rounded-[3px] border border-[var(--color-rule)] bg-[var(--color-paper)] px-1.5 py-0.5 text-[11px] text-[var(--color-ink-2)]">
                          {colTitle}
                        </span>
                        {task.dueDate && (
                          <span className="inline-flex items-center gap-1 text-[11px] text-[var(--color-muted)] tabular-nums">
                            <Calendar className="h-3 w-3" />
                            <span>{formatShortDate(task.dueDate)}</span>
                          </span>
                        )}
                      </div>

                      <div className="text-sm font-medium text-[var(--color-ink)]">
                        {task.title}
                      </div>

                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <span className="text-[11px] text-[var(--color-muted)] tabular-nums">
                          Lưu trữ lúc {formatDateTime(task.updatedAt)}
                        </span>

                        <div className="flex items-center gap-1.5">
                          <button
                            type="button"
                            disabled={isBusy}
                            onClick={() => void handleRestore(task)}
                            className="studio-btn min-h-[30px] px-2.5 text-xs"
                          >
                            <RotateCcw className="h-3.5 w-3.5 text-[var(--color-accent)]" />
                            <span>{isBusy ? 'Đang khôi phục...' : 'Khôi phục'}</span>
                          </button>

                          {myRole === 'leader' && (
                            <button
                              type="button"
                              disabled={isBusy}
                              onClick={() => setDeleteTarget(task)}
                              aria-label={`Xóa vĩnh viễn thẻ ${task.title}`}
                              title="Xóa vĩnh viễn (chỉ Trưởng nhóm)"
                              className="rounded-[2px] border border-[var(--color-rule)] p-1.5 text-[var(--color-muted)] hover:border-[var(--color-danger)] hover:text-[var(--color-danger)]"
                            >
                              <Trash2 className="h-3.5 w-3.5" />
                            </button>
                          )}
                        </div>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        </aside>
      </div>

      <ConfirmDialog
        open={Boolean(deleteTarget)}
        title="Xóa vĩnh viễn thẻ lưu trữ"
        description={`Bạn sắp xóa vĩnh viễn thẻ “${deleteTarget?.title ?? ''}” khỏi cơ sở dữ liệu. Thao tác này không thể hoàn tác.`}
        confirmLabel="Xóa vĩnh viễn"
        busy={deleting}
        onConfirm={() => void handleConfirmDelete()}
        onCancel={() => setDeleteTarget(null)}
      />
    </>
  );
}
