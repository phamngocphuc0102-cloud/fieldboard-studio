'use client';

import { useEffect, useMemo, useRef, useState, type FormEvent } from 'react';
import { Check, Plus, X } from 'lucide-react';
import type { Column, Member, Task, TaskPriority } from '@/lib/types';
import {
  COVER_OPTIONS,
  LABEL_SUGGESTIONS,
  PRIORITY_META,
  fromDateInputValue,
} from '@/components/studio/StudioFormatting';
import { UserAvatar } from '@/components/studio/UserAvatar';

interface CreateTaskModalProps {
  open: boolean;
  projectId: string;
  columns: Column[];
  members: Member[];
  onClose: () => void;
  onCreated: (task: Task) => void;
}

export function CreateTaskModal({
  open,
  projectId,
  columns,
  members,
  onClose,
  onCreated,
}: CreateTaskModalProps) {
  const sortedColumns = useMemo(
    () => [...columns].sort((a, b) => a.position - b.position),
    [columns]
  );
  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');
  const [columnId, setColumnId] = useState(sortedColumns[0]?.id ?? '');
  const [priority, setPriority] = useState<TaskPriority>('medium');
  const [dueDateStr, setDueDateStr] = useState('');
  const [labels, setLabels] = useState<string[]>([]);
  const [cover, setCover] = useState<string | null>(null);
  const [assigneeIds, setAssigneeIds] = useState<string[]>([]);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const onCloseRef = useRef(onClose);
  onCloseRef.current = onClose;

  useEffect(() => {
    if (open) {
      setError(null);
    }
  }, [open]);

  useEffect(() => {
    if (open && !columnId && sortedColumns[0]?.id) {
      setColumnId(sortedColumns[0].id);
    }
  }, [open, columnId, sortedColumns]);

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !submitting) onCloseRef.current();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, submitting]);

  if (!open) return null;

  const toggleAssignee = (uid: string) => {
    setAssigneeIds((prev) =>
      prev.includes(uid) ? prev.filter((id) => id !== uid) : [...prev, uid]
    );
  };

  const toggleLabel = (label: string) => {
    setLabels((prev) =>
      prev.includes(label) ? prev.filter((l) => l !== label) : [...prev, label]
    );
  };

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    if (!title.trim()) {
      setError('Tiêu đề công việc không được để trống.');
      return;
    }
    setSubmitting(true);
    setError(null);
    try {
      const res = await fetch(`/api/projects/${encodeURIComponent(projectId)}/tasks`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          title: title.trim(),
          description: description.trim(),
          columnId: columnId || sortedColumns[0]?.id,
          priority,
          dueDate: fromDateInputValue(dueDateStr),
          labels,
          cover,
          assigneeIds,
        }),
      });
      const body = (await res.json()) as { task?: Task; error?: string };
      if (!res.ok || !body.task) {
        setError(body.error ?? 'Không thể tạo công việc mới.');
        return;
      }
      onCreated(body.task);
      setTitle('');
      setDescription('');
      setPriority('medium');
      setDueDateStr('');
      setLabels([]);
      setCover(null);
      setAssigneeIds([]);
      onClose();
    } catch {
      setError('Lỗi kết nối máy chủ.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-[var(--color-ink)]/40 p-4 overflow-y-auto"
      role="dialog"
      aria-modal="true"
      aria-labelledby="create-task-title"
      onClick={() => !submitting && onClose()}
    >
      <div
        className="studio-sheet crop-marks my-auto w-full max-w-2xl p-6 max-h-[90vh] overflow-y-auto"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between border-b border-[var(--color-rule)] pb-3">
          <h2 id="create-task-title" className="font-display text-2xl text-[var(--color-ink)]">
            Giao việc mới
          </h2>
          <button
            type="button"
            onClick={onClose}
            disabled={submitting}
            aria-label="Đóng hộp thoại"
            className="rounded-[2px] p-1 text-[var(--color-muted)] hover:bg-[var(--color-paper-2)] hover:text-[var(--color-ink)]"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {error && (
          <div
            role="alert"
            className="mt-4 rounded-[3px] border border-[var(--color-danger)] bg-[var(--color-danger)]/10 px-3 py-2 text-sm text-[var(--color-ink)]"
          >
            {error}
          </div>
        )}

        <form onSubmit={handleSubmit} className="mt-5 space-y-4">
          <div>
            <label
              htmlFor="create-task-name"
              className="block text-[13px] font-medium text-[var(--color-muted)] mb-1.5"
            >
              Tiêu đề công việc
            </label>
            <div className="crop-field">
              <input
                id="create-task-name"
                type="text"
                required
                autoFocus
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                placeholder="Ví dụ: Hoàn thiện màn hình bảng Kanban và bộ lọc hạn chót"
                className="studio-input"
              />
            </div>
          </div>

          <div>
            <label
              htmlFor="create-task-desc"
              className="block text-[13px] font-medium text-[var(--color-muted)] mb-1.5"
            >
              Mô tả chi tiết
            </label>
            <div className="crop-field">
              <textarea
                id="create-task-desc"
                rows={3}
                value={description}
                onChange={(e) => setDescription(e.target.value)}
                placeholder="Yêu cầu kỹ thuật, tiêu chí nghiệm thu, liên kết tài liệu..."
                className="studio-input min-h-[80px] py-2"
              />
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <div>
              <label
                htmlFor="create-task-col"
                className="block text-[13px] font-medium text-[var(--color-muted)] mb-1.5"
              >
                Danh sách
              </label>
              <select
                id="create-task-col"
                value={columnId}
                onChange={(e) => setColumnId(e.target.value)}
                className="studio-input"
              >
                {sortedColumns.map((col) => (
                  <option key={col.id} value={col.id}>
                    {col.title}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label
                htmlFor="create-task-priority"
                className="block text-[13px] font-medium text-[var(--color-muted)] mb-1.5"
              >
                Mức độ ưu tiên
              </label>
              <select
                id="create-task-priority"
                value={priority}
                onChange={(e) => setPriority(e.target.value as TaskPriority)}
                className="studio-input"
              >
                {(['low', 'medium', 'high', 'urgent'] as TaskPriority[]).map((p) => (
                  <option key={p} value={p}>
                    {PRIORITY_META[p].label}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label
                htmlFor="create-task-due"
                className="block text-[13px] font-medium text-[var(--color-muted)] mb-1.5"
              >
                Hạn chót
              </label>
              <input
                id="create-task-due"
                type="date"
                value={dueDateStr}
                onChange={(e) => setDueDateStr(e.target.value)}
                className="studio-input"
              />
            </div>
          </div>

          {/* Multi-assignee delegation */}
          <div>
            <span className="block text-[13px] font-medium text-[var(--color-muted)] mb-2">
              Giao cho thành viên ({assigneeIds.length} đã chọn)
            </span>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
              {members.map((m) => {
                const selected = assigneeIds.includes(m.userId);
                return (
                  <button
                    key={m.userId}
                    type="button"
                    onClick={() => toggleAssignee(m.userId)}
                    className={`flex items-center justify-between gap-2 rounded-[3px] border px-3 py-2 text-left text-xs transition-colors ${
                      selected
                        ? 'border-[var(--color-ink)] bg-[var(--color-paper-2)]'
                        : 'border-[var(--color-rule)] bg-[var(--color-paper-hi)] hover:bg-[var(--color-paper-2)]/50'
                    }`}
                  >
                    <span className="flex items-center gap-2 min-w-0">
                      <UserAvatar user={m.user} size="xs" tone={selected ? 'ink' : 'paper'} />
                      <span className="min-w-0">
                        <span className="block font-medium text-[var(--color-ink)] truncate">
                          {m.user.fullName}
                        </span>
                        <span className="block text-[11px] text-[var(--color-muted)] truncate">
                          {m.user.roleTitle}
                        </span>
                      </span>
                    </span>
                    {selected && <Check className="h-4 w-4 shrink-0 text-[var(--color-accent)]" />}
                  </button>
                );
              })}
            </div>
          </div>

          {/* Labels */}
          <div>
            <span className="block text-[13px] font-medium text-[var(--color-muted)] mb-2">
              Nhãn phân loại
            </span>
            <div className="flex flex-wrap gap-1.5">
              {LABEL_SUGGESTIONS.map((lbl) => {
                const active = labels.includes(lbl);
                return (
                  <button
                    key={lbl}
                    type="button"
                    onClick={() => toggleLabel(lbl)}
                    className={`rounded-[3px] border px-2.5 py-1 text-xs font-medium transition-colors ${
                      active
                        ? 'border-[var(--color-ink)] bg-[var(--color-ink)] text-[var(--color-paper-hi)]'
                        : 'border-[var(--color-rule)] bg-[var(--color-paper-hi)] text-[var(--color-ink-2)] hover:bg-[var(--color-paper-2)]'
                    }`}
                  >
                    {lbl}
                  </button>
                );
              })}
            </div>
          </div>

          {/* SVG cover picker */}
          <div>
            <span className="block text-[13px] font-medium text-[var(--color-muted)] mb-2">
              Ảnh bìa thẻ
            </span>
            <div className="grid grid-cols-2 sm:grid-cols-5 gap-2">
              <button
                type="button"
                onClick={() => setCover(null)}
                className={`flex items-center justify-center rounded-[3px] border p-2 text-xs font-medium transition-colors ${
                  cover === null
                    ? 'border-[var(--color-accent)] ring-1 ring-[var(--color-accent)] text-[var(--color-ink)]'
                    : 'border-[var(--color-rule)] text-[var(--color-muted)] hover:border-[var(--color-ink)]'
                }`}
              >
                Không dùng
              </button>
              {COVER_OPTIONS.map((opt) => (
                <button
                  key={opt.value}
                  type="button"
                  onClick={() => setCover(opt.value)}
                  className={`overflow-hidden rounded-[3px] border text-left transition-colors ${
                    cover === opt.value
                      ? 'border-[var(--color-accent)] ring-1 ring-[var(--color-accent)]'
                      : 'border-[var(--color-rule)] hover:border-[var(--color-ink)]'
                  }`}
                >
                  <img
                    src={opt.value}
                    alt={opt.label}
                    className="h-10 w-full object-cover border-b border-[var(--color-rule)]"
                  />
                  <div className="px-1.5 py-1 text-[11px] font-medium text-[var(--color-ink)] truncate">
                    {opt.label}
                  </div>
                </button>
              ))}
            </div>
          </div>

          <div className="flex items-center justify-end gap-3 border-t border-[var(--color-rule)] pt-4">
            <button
              type="button"
              onClick={onClose}
              disabled={submitting}
              className="studio-btn"
            >
              Hủy bỏ
            </button>
            <button type="submit" disabled={submitting} className="studio-btn-primary">
              <Plus className="h-4 w-4" />
              <span>{submitting ? 'Đang lưu...' : 'Tạo công việc'}</span>
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
