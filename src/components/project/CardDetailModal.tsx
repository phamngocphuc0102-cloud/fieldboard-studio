'use client';

import { useEffect, useRef, useState, type ChangeEvent, type FormEvent } from 'react';
import {
  Archive,
  Calendar,
  Check,
  CheckSquare,
  Copy,
  Download,
  FileText,
  Image as ImageIcon,
  MessageSquare,
  Paperclip,
  Plus,
  Send,
  Trash2,
  Upload,
  UserCheck,
  X,
} from 'lucide-react';
import type { Column, Member, ProjectRole, Task, TaskPriority, User } from '@/lib/types';
import { ConfirmDialog } from '@/components/studio/ConfirmDialog';
import { UserAvatar } from '@/components/studio/UserAvatar';
import {
  COVER_OPTIONS,
  LABEL_SUGGESTIONS,
  PRIORITY_META,
  formatDateTime,
  formatFileSize,
  fromDateInputValue,
  toDateInputValue,
} from '@/components/studio/StudioFormatting';

const MAX_ATTACHMENT_BYTES = 3 * 1024 * 1024; // 3MB

interface CardDetailModalProps {
  task: Task | null;
  columns: Column[];
  allTasks: Task[];
  members: Member[];
  currentUser: User;
  myRole: ProjectRole;
  onClose: () => void;
  onTaskUpdated: (task: Task) => void;
  onTaskDuplicated: (task: Task) => void;
  onTaskArchived: (task: Task) => void;
  onTaskDeleted: (taskId: string) => void;
}

export function CardDetailModal({
  task,
  columns,
  allTasks,
  members,
  currentUser,
  myRole,
  onClose,
  onTaskUpdated,
  onTaskDuplicated,
  onTaskArchived,
  onTaskDeleted,
}: CardDetailModalProps) {
  const fileInputRef = useRef<HTMLInputElement>(null);
  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');
  const [customLabel, setCustomLabel] = useState('');
  const [newChecklistText, setNewChecklistText] = useState('');
  const [newCommentText, setNewCommentText] = useState('');
  const [savingMeta, setSavingMeta] = useState(false);
  const [savingChecklist, setSavingChecklist] = useState(false);
  const [savingComment, setSavingComment] = useState(false);
  const [uploadingAttachment, setUploadingAttachment] = useState(false);
  const [busyAttachmentId, setBusyAttachmentId] = useState<string | null>(null);
  const [duplicating, setDuplicating] = useState(false);
  const [archiving, setArchiving] = useState(false);
  const [confirmDeleteOpen, setConfirmDeleteOpen] = useState(false);
  const [deletingTask, setDeletingTask] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const onCloseRef = useRef(onClose);
  onCloseRef.current = onClose;

  useEffect(() => {
    if (task) {
      setError(null);
    }
  }, [task?.id]);

  useEffect(() => {
    if (task) {
      setTitle(task.title);
      setDescription(task.description);
    }
  }, [task?.id, task?.title, task?.description]);

  const hasTask = Boolean(task);
  useEffect(() => {
    if (!hasTask) return;
    const handleKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !confirmDeleteOpen) {
        onCloseRef.current();
      }
    };
    window.addEventListener('keydown', handleKey);
    return () => window.removeEventListener('keydown', handleKey);
  }, [hasTask, confirmDeleteOpen]);

  if (!task) return null;

  const sortedColumns = [...columns].sort((a, b) => a.position - b.position);
  const checklistTotal = task.checklists.length;
  const checklistDone = task.checklists.filter((c) => c.isDone).length;
  const checklistPct =
    checklistTotal > 0 ? Math.round((checklistDone / checklistTotal) * 100) : 0;
  const attachments = task.attachments ?? [];

  const patchTask = async (patch: Record<string, unknown>) => {
    setSavingMeta(true);
    setError(null);
    try {
      const res = await fetch(`/api/tasks/${encodeURIComponent(task.id)}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(patch),
      });
      const data = (await res.json()) as { task?: Task; error?: string };
      if (!res.ok || !data.task) {
        setError(data.error ?? 'Không thể cập nhật công việc.');
        return;
      }
      onTaskUpdated(data.task);
    } catch {
      setError('Lỗi kết nối khi cập nhật.');
    } finally {
      setSavingMeta(false);
    }
  };

  const handleMoveColumn = async (targetColumnId: string) => {
    if (targetColumnId === task.columnId) return;
    setError(null);
    const colTasks = allTasks.filter((t) => t.columnId === targetColumnId);
    const maxPos = colTasks.reduce((acc, t) => Math.max(acc, t.position), 0);
    const position = maxPos + 1000;

    const res = await fetch(`/api/tasks/${encodeURIComponent(task.id)}/move`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ columnId: targetColumnId, position }),
    });
    const data = (await res.json()) as { task?: Task; error?: string };
    if (!res.ok || !data.task) {
      setError(data.error ?? 'Không thể chuyển danh sách.');
      return;
    }
    onTaskUpdated(data.task);
  };

  const handleToggleAssignee = async (userId: string) => {
    setError(null);
    const res = await fetch(`/api/tasks/${encodeURIComponent(task.id)}/assignees`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ toggleUserId: userId }),
    });
    const data = (await res.json()) as { task?: Task; error?: string };
    if (!res.ok || !data.task) {
      setError(data.error ?? 'Không thể cập nhật người phụ trách.');
      return;
    }
    onTaskUpdated(data.task);
  };

  const handleToggleLabel = async (label: string) => {
    const nextLabels = task.labels.includes(label)
      ? task.labels.filter((l) => l !== label)
      : [...task.labels, label];
    await patchTask({ labels: nextLabels });
  };

  const handleAddCustomLabel = async (e: FormEvent) => {
    e.preventDefault();
    const trimmed = customLabel.trim();
    if (!trimmed) return;
    if (!task.labels.includes(trimmed)) {
      await patchTask({ labels: [...task.labels, trimmed] });
    }
    setCustomLabel('');
  };

  const handleAddChecklist = async (e: FormEvent) => {
    e.preventDefault();
    const content = newChecklistText.trim();
    if (!content) return;
    setSavingChecklist(true);
    setError(null);
    try {
      const res = await fetch(`/api/tasks/${encodeURIComponent(task.id)}/checklists`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ content }),
      });
      const data = (await res.json()) as { task?: Task; error?: string };
      if (!res.ok || !data.task) {
        setError(data.error ?? 'Không thể thêm mục kiểm tra.');
        return;
      }
      setNewChecklistText('');
      onTaskUpdated(data.task);
    } finally {
      setSavingChecklist(false);
    }
  };

  const handleToggleChecklistItem = async (itemId: string, currentDone: boolean) => {
    const res = await fetch(`/api/checklists/${encodeURIComponent(itemId)}`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ isDone: !currentDone }),
    });
    const data = (await res.json()) as { task?: Task; error?: string };
    if (res.ok && data.task) {
      onTaskUpdated(data.task);
    }
  };

  const handleDeleteChecklistItem = async (itemId: string) => {
    const res = await fetch(`/api/checklists/${encodeURIComponent(itemId)}`, {
      method: 'DELETE',
    });
    if (res.ok) {
      const nextChecklists = task.checklists.filter((c) => c.id !== itemId);
      onTaskUpdated({ ...task, checklists: nextChecklists });
    }
  };

  const handleAttachmentPick = (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setError(null);

    if (file.size > MAX_ATTACHMENT_BYTES) {
      setError('Tệp đính kèm vượt quá giới hạn tối đa 3MB.');
      if (fileInputRef.current) fileInputRef.current.value = '';
      return;
    }

    setUploadingAttachment(true);
    const reader = new FileReader();
    reader.onload = async () => {
      try {
        const dataUrl = typeof reader.result === 'string' ? reader.result : '';
        if (!dataUrl) {
          setError('Không thể đọc nội dung tệp đính kèm.');
          return;
        }
        const res = await fetch(`/api/tasks/${encodeURIComponent(task.id)}/attachments`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            fileName: file.name,
            mimeType: file.type || 'application/octet-stream',
            dataUrl,
          }),
        });
        const data = (await res.json()) as { task?: Task; error?: string };
        if (!res.ok || !data.task) {
          setError(data.error ?? 'Không thể tải tệp đính kèm lên.');
          return;
        }
        onTaskUpdated(data.task);
      } catch {
        setError('Lỗi kết nối khi tải tệp đính kèm.');
      } finally {
        setUploadingAttachment(false);
        if (fileInputRef.current) fileInputRef.current.value = '';
      }
    };
    reader.onerror = () => {
      setError('Không thể đọc tệp từ thiết bị.');
      setUploadingAttachment(false);
      if (fileInputRef.current) fileInputRef.current.value = '';
    };
    reader.readAsDataURL(file);
  };

  const handleDeleteAttachment = async (attachmentId: string) => {
    setBusyAttachmentId(attachmentId);
    setError(null);
    try {
      const res = await fetch(`/api/attachments/${encodeURIComponent(attachmentId)}`, {
        method: 'DELETE',
      });
      const data = (await res.json()) as { task?: Task; error?: string };
      if (!res.ok || !data.task) {
        setError(data.error ?? 'Không thể xóa tệp đính kèm.');
        return;
      }
      onTaskUpdated(data.task);
    } catch {
      setError('Lỗi kết nối khi xóa tệp đính kèm.');
    } finally {
      setBusyAttachmentId(null);
    }
  };

  const handleDuplicateTask = async () => {
    setDuplicating(true);
    setError(null);
    try {
      const res = await fetch(`/api/tasks/${encodeURIComponent(task.id)}/duplicate`, {
        method: 'POST',
      });
      const data = (await res.json()) as { task?: Task; error?: string };
      if (!res.ok || !data.task) {
        setError(data.error ?? 'Không thể nhân bản thẻ công việc.');
        return;
      }
      onTaskDuplicated(data.task);
    } catch {
      setError('Lỗi kết nối khi nhân bản thẻ.');
    } finally {
      setDuplicating(false);
    }
  };

  const handleArchiveTask = async () => {
    setArchiving(true);
    setError(null);
    try {
      const res = await fetch(`/api/tasks/${encodeURIComponent(task.id)}/archive`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ isArchived: true }),
      });
      const data = (await res.json()) as { task?: Task; error?: string };
      if (!res.ok || !data.task) {
        setError(data.error ?? 'Không thể lưu trữ thẻ công việc.');
        return;
      }
      onTaskArchived(data.task);
    } catch {
      setError('Lỗi kết nối khi lưu trữ thẻ.');
    } finally {
      setArchiving(false);
    }
  };

  const handleAddComment = async (e: FormEvent) => {
    e.preventDefault();
    const content = newCommentText.trim();
    if (!content) return;
    setSavingComment(true);
    setError(null);
    try {
      const res = await fetch(`/api/tasks/${encodeURIComponent(task.id)}/comments`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ content }),
      });
      const data = (await res.json()) as { task?: Task; error?: string };
      if (!res.ok || !data.task) {
        setError(data.error ?? 'Không thể gửi bình luận.');
        return;
      }
      setNewCommentText('');
      onTaskUpdated(data.task);
    } finally {
      setSavingComment(false);
    }
  };

  const handleDeleteComment = async (commentId: string) => {
    const res = await fetch(`/api/comments/${encodeURIComponent(commentId)}`, {
      method: 'DELETE',
    });
    if (res.ok) {
      onTaskUpdated({
        ...task,
        comments: task.comments.filter((c) => c.id !== commentId),
      });
    }
  };

  const handleDeleteTask = async () => {
    setDeletingTask(true);
    try {
      const res = await fetch(`/api/tasks/${encodeURIComponent(task.id)}`, {
        method: 'DELETE',
      });
      if (res.ok) {
        setConfirmDeleteOpen(false);
        onTaskDeleted(task.id);
      } else {
        const body = (await res.json()) as { error?: string };
        setError(body.error ?? 'Không thể xóa thẻ công việc.');
        setConfirmDeleteOpen(false);
      }
    } finally {
      setDeletingTask(false);
    }
  };

  const titleOrDescDirty =
    title.trim() !== task.title || description !== task.description;

  return (
    <div
      className="fixed inset-0 z-50 flex items-start justify-center bg-[var(--color-ink)]/45 p-4 overflow-y-auto"
      role="dialog"
      aria-modal="true"
      aria-labelledby="card-detail-heading"
      onClick={onClose}
    >
      <div
        className="studio-sheet crop-marks my-6 w-full max-w-4xl overflow-hidden"
        onClick={(e) => e.stopPropagation()}
      >
        {task.cover && (
          <div className="border-b border-[var(--color-rule)] bg-[var(--color-paper)]">
            <img
              src={task.cover}
              alt="Ảnh bìa thẻ công việc"
              className="h-36 w-full object-cover"
            />
          </div>
        )}

        {/* Modal Top Bar */}
        <div className="flex items-start justify-between gap-4 border-b border-[var(--color-rule)] px-6 py-4">
          <div className="flex-1 min-w-0">
            <div className="flex flex-wrap items-center gap-2 text-xs text-[var(--color-muted)] mb-2">
              <span>Chi tiết thẻ công việc</span>
              <span>/</span>
              <span className="tabular-nums">Cập nhật {formatDateTime(task.updatedAt)}</span>
            </div>
            <div className="crop-field">
              <input
                id="card-detail-heading"
                type="text"
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                onBlur={() => {
                  if (title.trim() && title.trim() !== task.title) {
                    void patchTask({ title: title.trim() });
                  }
                }}
                className="font-display w-full rounded-[3px] border border-transparent bg-transparent px-1.5 py-1 text-2xl leading-snug text-[var(--color-ink)] hover:border-[var(--color-rule)] focus:border-[var(--color-ink)] focus:bg-[var(--color-paper-hi)]"
              />
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            aria-label="Đóng chi tiết thẻ"
            className="rounded-[2px] p-1.5 text-[var(--color-muted)] hover:bg-[var(--color-paper-2)] hover:text-[var(--color-ink)]"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        {error && (
          <div
            role="alert"
            className="mx-6 mt-4 rounded-[3px] border border-[var(--color-danger)] bg-[var(--color-danger)]/10 px-3.5 py-2 text-sm text-[var(--color-ink)]"
          >
            {error}
          </div>
        )}

        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 p-6">
          {/* Left main column */}
          <div className="lg:col-span-8 space-y-6">
            {/* Description */}
            <section>
              <div className="flex items-center justify-between mb-2">
                <label
                  htmlFor="card-desc-input"
                  className="text-[13px] font-medium text-[var(--color-muted)]"
                >
                  Mô tả công việc
                </label>
                {titleOrDescDirty && (
                  <button
                    type="button"
                    disabled={savingMeta}
                    onClick={() => {
                      if (title.trim()) {
                        void patchTask({ title: title.trim(), description });
                      }
                    }}
                    className="studio-btn-primary min-h-[30px] px-3 text-xs"
                  >
                    {savingMeta ? 'Đang lưu...' : 'Lưu nội dung'}
                  </button>
                )}
              </div>
              <div className="crop-field">
                <textarea
                  id="card-desc-input"
                  rows={4}
                  value={description}
                  onChange={(e) => setDescription(e.target.value)}
                  placeholder="Thêm mô tả chi tiết, tài liệu tham khảo hoặc tiêu chí hoàn thành..."
                  className="studio-input min-h-[100px] py-2 text-sm"
                />
              </div>
            </section>

            {/* Checklist */}
            <section className="border-t border-[var(--color-rule)] pt-5">
              <div className="flex items-center justify-between mb-2">
                <div className="flex items-center gap-2 text-sm font-medium text-[var(--color-ink)]">
                  <CheckSquare className="h-4 w-4 text-[var(--color-accent)]" />
                  <span>Danh sách kiểm tra</span>
                </div>
                <span className="text-xs font-medium text-[var(--color-muted)] tabular-nums">
                  {checklistDone}/{checklistTotal} hoàn thành ({checklistPct}%)
                </span>
              </div>

              {/* Live 1px orange progress bar */}
              <div className="h-[2px] w-full bg-[var(--color-rule)] mb-4">
                <div
                  className="h-full bg-[var(--color-accent)]"
                  style={{ width: `${checklistPct}%` }}
                />
              </div>

              <div className="space-y-2 mb-3">
                {task.checklists.map((item) => (
                  <div
                    key={item.id}
                    className="flex items-center justify-between gap-3 rounded-[3px] border border-[var(--color-rule)] bg-[var(--color-paper)] px-3 py-2"
                  >
                    <label className="flex flex-1 items-center gap-2.5 cursor-pointer text-sm">
                      <input
                        type="checkbox"
                        checked={item.isDone}
                        onChange={() => void handleToggleChecklistItem(item.id, item.isDone)}
                        className="h-4 w-4 accent-[var(--color-accent)] rounded-[2px]"
                      />
                      <span
                        className={
                          item.isDone
                            ? 'line-through text-[var(--color-muted)]'
                            : 'text-[var(--color-ink)]'
                        }
                      >
                        {item.content}
                      </span>
                    </label>
                    <button
                      type="button"
                      onClick={() => void handleDeleteChecklistItem(item.id)}
                      aria-label={`Xóa mục ${item.content}`}
                      className="rounded-[2px] p-1 text-[var(--color-muted)] hover:bg-[var(--color-paper-2)] hover:text-[var(--color-danger)]"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  </div>
                ))}
              </div>

              <form onSubmit={handleAddChecklist} className="flex items-center gap-2">
                <div className="crop-field flex-1">
                  <input
                    type="text"
                    value={newChecklistText}
                    onChange={(e) => setNewChecklistText(e.target.value)}
                    placeholder="Thêm đầu việc cần kiểm tra..."
                    className="studio-input min-h-[36px] py-1 text-xs"
                  />
                </div>
                <button
                  type="submit"
                  disabled={savingChecklist}
                  className="studio-btn min-h-[36px] px-3 text-xs"
                >
                  <Plus className="h-3.5 w-3.5" />
                  <span>Thêm mục</span>
                </button>
              </form>
            </section>

            {/* Attachments */}
            <section className="border-t border-[var(--color-rule)] pt-5">
              <div className="flex flex-wrap items-center justify-between gap-2 mb-3">
                <div className="flex items-center gap-2 text-sm font-medium text-[var(--color-ink)]">
                  <Paperclip className="h-4 w-4 text-[var(--color-accent)]" />
                  <span>Tệp & Ảnh đính kèm ({attachments.length})</span>
                </div>

                <label className="studio-btn min-h-[34px] px-3 text-xs cursor-pointer">
                  <Upload className="h-3.5 w-3.5" />
                  <span>
                    {uploadingAttachment ? 'Đang tải lên...' : 'Tải tệp lên (≤ 3MB)'}
                  </span>
                  <input
                    ref={fileInputRef}
                    type="file"
                    accept="image/*,.pdf,.doc,.docx,.txt,.zip"
                    disabled={uploadingAttachment}
                    onChange={handleAttachmentPick}
                    className="sr-only"
                  />
                </label>
              </div>

              {attachments.length === 0 ? (
                <p className="text-xs text-[var(--color-muted)]">
                  Chưa có tệp hoặc ảnh nào được đính kèm vào thẻ này.
                </p>
              ) : (
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  {attachments.map((att) => {
                    const isImage = att.mimeType.startsWith('image/');
                    const isCover = task.cover === att.dataUrl;
                    const busy = busyAttachmentId === att.id;
                    return (
                      <div
                        key={att.id}
                        className="flex flex-col rounded-[3px] border border-[var(--color-rule)] bg-[var(--color-paper)] overflow-hidden"
                      >
                        {isImage ? (
                          <div className="border-b border-[var(--color-rule)] bg-[var(--color-paper-hi)]">
                            <img
                              src={att.dataUrl}
                              alt={att.fileName}
                              className="h-28 w-full object-cover"
                            />
                          </div>
                        ) : (
                          <div className="flex h-20 items-center justify-center border-b border-[var(--color-rule)] bg-[var(--color-paper-2)]/60">
                            <FileText className="h-7 w-7 text-[var(--color-muted)]" />
                          </div>
                        )}

                        <div className="flex flex-1 flex-col justify-between p-3 gap-2">
                          <div className="min-w-0">
                            <div className="text-xs font-medium text-[var(--color-ink)] truncate">
                              {att.fileName}
                            </div>
                            <div className="mt-0.5 flex flex-wrap items-center gap-2 text-[11px] text-[var(--color-muted)] tabular-nums">
                              <span>{formatFileSize(att.fileSize)}</span>
                              {att.uploadedByName && <span>{att.uploadedByName}</span>}
                            </div>
                          </div>

                          <div className="flex flex-wrap items-center justify-between gap-1.5 border-t border-[var(--color-rule)] pt-2">
                            <div className="flex items-center gap-1.5">
                              {isImage && (
                                <button
                                  type="button"
                                  disabled={savingMeta}
                                  onClick={() =>
                                    void patchTask({
                                      cover: isCover ? null : att.dataUrl,
                                    })
                                  }
                                  className={`inline-flex items-center gap-1 rounded-[2px] border px-2 py-1 text-[11px] font-medium transition-colors ${
                                    isCover
                                      ? 'border-[var(--color-accent)] bg-[var(--color-accent)]/15 text-[var(--color-ink)]'
                                      : 'border-[var(--color-rule)] bg-[var(--color-paper-hi)] text-[var(--color-ink-2)] hover:border-[var(--color-ink)]'
                                  }`}
                                >
                                  <ImageIcon className="h-3 w-3" />
                                  <span>
                                    {isCover ? 'Đang làm ảnh bìa' : 'Đặt làm ảnh bìa'}
                                  </span>
                                </button>
                              )}

                              <a
                                href={att.dataUrl}
                                download={att.fileName}
                                className="inline-flex items-center gap-1 rounded-[2px] border border-[var(--color-rule)] bg-[var(--color-paper-hi)] px-2 py-1 text-[11px] font-medium text-[var(--color-ink-2)] hover:border-[var(--color-ink)]"
                              >
                                <Download className="h-3 w-3" />
                                <span>Tải xuống</span>
                              </a>
                            </div>

                            <button
                              type="button"
                              disabled={busy}
                              onClick={() => void handleDeleteAttachment(att.id)}
                              aria-label={`Xóa tệp ${att.fileName}`}
                              className="rounded-[2px] p-1 text-[var(--color-muted)] hover:bg-[var(--color-paper-2)] hover:text-[var(--color-danger)]"
                            >
                              <Trash2 className="h-3.5 w-3.5" />
                            </button>
                          </div>
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </section>

            {/* Comments */}
            <section className="border-t border-[var(--color-rule)] pt-5">
              <div className="flex items-center gap-2 text-sm font-medium text-[var(--color-ink)] mb-3">
                <MessageSquare className="h-4 w-4 text-[var(--color-ink-2)]" />
                <span>Thảo luận ({task.comments.length})</span>
              </div>

              <form onSubmit={handleAddComment} className="flex items-start gap-2.5 mb-4">
                <UserAvatar user={currentUser} size="sm" tone="ink" />
                <div className="flex-1 space-y-2">
                  <div className="crop-field">
                    <textarea
                      rows={2}
                      value={newCommentText}
                      onChange={(e) => setNewCommentText(e.target.value)}
                      placeholder="Viết phản hồi hoặc cập nhật tiến độ..."
                      className="studio-input min-h-[60px] py-1.5 text-sm"
                    />
                  </div>
                  <button
                    type="submit"
                    disabled={savingComment || !newCommentText.trim()}
                    className="studio-btn-primary min-h-[34px] px-3 text-xs"
                  >
                    <Send className="h-3.5 w-3.5" />
                    <span>{savingComment ? 'Đang gửi...' : 'Gửi bình luận'}</span>
                  </button>
                </div>
              </form>

              <div className="space-y-3">
                {task.comments.length === 0 ? (
                  <p className="text-xs text-[var(--color-muted)]">
                    Chưa có bình luận nào trên thẻ này.
                  </p>
                ) : (
                  task.comments.map((c) => {
                    const canDelete = c.userId === currentUser.id || myRole === 'leader';
                    return (
                      <div
                        key={c.id}
                        className="flex items-start gap-2.5 rounded-[3px] border border-[var(--color-rule)] bg-[var(--color-paper)] p-3"
                      >
                        <UserAvatar user={c.user} size="xs" tone="paper" />
                        <div className="flex-1 min-w-0">
                          <div className="flex items-center justify-between gap-2">
                            <div className="flex items-baseline gap-2">
                              <span className="text-xs font-medium text-[var(--color-ink)]">
                                {c.user.fullName}
                              </span>
                              <span className="text-[11px] text-[var(--color-muted)] tabular-nums">
                                {formatDateTime(c.createdAt)}
                              </span>
                            </div>
                            {canDelete && (
                              <button
                                type="button"
                                onClick={() => void handleDeleteComment(c.id)}
                                aria-label="Xóa bình luận"
                                className="rounded-[2px] p-1 text-[var(--color-muted)] hover:bg-[var(--color-paper-2)] hover:text-[var(--color-danger)]"
                              >
                                <Trash2 className="h-3 w-3" />
                              </button>
                            )}
                          </div>
                          <p className="mt-1 text-sm text-[var(--color-ink-2)] whitespace-pre-wrap">
                            {c.content}
                          </p>
                        </div>
                      </div>
                    );
                  })
                )}
              </div>
            </section>
          </div>

          {/* Right properties sidebar */}
          <aside className="lg:col-span-4 space-y-5 border-t lg:border-t-0 lg:border-l border-[var(--color-rule)] pt-5 lg:pt-0 lg:pl-6">
            {/* Column move */}
            <div>
              <label
                htmlFor="detail-col-select"
                className="block text-[13px] font-medium text-[var(--color-muted)] mb-1.5"
              >
                Danh sách hiện tại
              </label>
              <select
                id="detail-col-select"
                value={task.columnId}
                onChange={(e) => void handleMoveColumn(e.target.value)}
                className="studio-input min-h-[38px] text-sm"
              >
                {sortedColumns.map((col) => (
                  <option key={col.id} value={col.id}>
                    {col.title}
                  </option>
                ))}
              </select>
            </div>

            {/* Priority */}
            <div>
              <span className="block text-[13px] font-medium text-[var(--color-muted)] mb-1.5">
                Mức độ ưu tiên
              </span>
              <div className="grid grid-cols-2 gap-1.5">
                {(['low', 'medium', 'high', 'urgent'] as TaskPriority[]).map((p) => {
                  const active = task.priority === p;
                  return (
                    <button
                      key={p}
                      type="button"
                      onClick={() => void patchTask({ priority: p })}
                      className={`rounded-[3px] border px-2.5 py-1.5 text-xs font-medium transition-colors ${
                        active
                          ? 'border-[var(--color-ink)] bg-[var(--color-ink)] text-[var(--color-paper-hi)]'
                          : 'border-[var(--color-rule)] bg-[var(--color-paper-hi)] text-[var(--color-ink-2)] hover:bg-[var(--color-paper-2)]'
                      }`}
                    >
                      {PRIORITY_META[p].label}
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Due date */}
            <div>
              <div className="flex items-center justify-between mb-1.5">
                <label
                  htmlFor="detail-due-input"
                  className="inline-flex items-center gap-1.5 text-[13px] font-medium text-[var(--color-muted)]"
                >
                  <Calendar className="h-3.5 w-3.5" />
                  <span>Hạn chót</span>
                </label>
                {task.dueDate && (
                  <button
                    type="button"
                    onClick={() => void patchTask({ dueDate: null })}
                    className="text-xs text-[var(--color-muted)] hover:text-[var(--color-ink)] underline"
                  >
                    Xóa hạn
                  </button>
                )}
              </div>
              <input
                id="detail-due-input"
                type="date"
                value={toDateInputValue(task.dueDate)}
                onChange={(e) =>
                  void patchTask({ dueDate: fromDateInputValue(e.target.value) })
                }
                className="studio-input min-h-[38px] text-sm"
              />
            </div>

            {/* Multi-assignees & delegation */}
            <div>
              <div className="flex items-center gap-1.5 text-[13px] font-medium text-[var(--color-muted)] mb-2">
                <UserCheck className="h-3.5 w-3.5" />
                <span>Phân công & Giao việc</span>
              </div>
              <div className="space-y-1.5">
                {members.map((m) => {
                  const assignedEntry = task.assignees.find((a) => a.userId === m.userId);
                  const isAssigned = Boolean(assignedEntry);
                  return (
                    <button
                      key={m.userId}
                      type="button"
                      onClick={() => void handleToggleAssignee(m.userId)}
                      className={`flex w-full items-center justify-between gap-2 rounded-[3px] border px-2.5 py-2 text-left text-xs transition-colors ${
                        isAssigned
                          ? 'border-[var(--color-ink)] bg-[var(--color-paper-2)]'
                          : 'border-[var(--color-rule)] bg-[var(--color-paper-hi)] hover:bg-[var(--color-paper-2)]/50'
                      }`}
                    >
                      <span className="flex items-center gap-2 min-w-0">
                        <UserAvatar
                          user={m.user}
                          size="xs"
                          tone={isAssigned ? 'ink' : 'paper'}
                        />
                        <span className="min-w-0">
                          <span className="block font-medium text-[var(--color-ink)] truncate">
                            {m.user.fullName}
                          </span>
                          <span className="block text-[11px] text-[var(--color-muted)] truncate">
                            {isAssigned && assignedEntry?.assignedByName
                              ? `Giao bởi ${assignedEntry.assignedByName}`
                              : m.user.roleTitle}
                          </span>
                        </span>
                      </span>
                      {isAssigned && (
                        <Check className="h-4 w-4 shrink-0 text-[var(--color-accent)]" />
                      )}
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Labels */}
            <div>
              <span className="block text-[13px] font-medium text-[var(--color-muted)] mb-2">
                Nhãn thẻ
              </span>
              <div className="flex flex-wrap gap-1.5 mb-2">
                {Array.from(new Set([...LABEL_SUGGESTIONS, ...task.labels])).map((lbl) => {
                  const active = task.labels.includes(lbl);
                  return (
                    <button
                      key={lbl}
                      type="button"
                      onClick={() => void handleToggleLabel(lbl)}
                      className={`rounded-[3px] border px-2 py-0.5 text-[11px] font-medium transition-colors ${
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
              <form onSubmit={handleAddCustomLabel} className="flex items-center gap-1.5">
                <input
                  type="text"
                  value={customLabel}
                  onChange={(e) => setCustomLabel(e.target.value)}
                  placeholder="Nhãn mới..."
                  className="studio-input min-h-[32px] py-1 px-2 text-xs"
                />
                <button type="submit" className="studio-btn min-h-[32px] px-2.5 text-xs">
                  Thêm
                </button>
              </form>
            </div>

            {/* Cover Selector */}
            <div>
              <span className="block text-[13px] font-medium text-[var(--color-muted)] mb-2">
                Ảnh bìa thẻ
              </span>
              <div className="grid grid-cols-2 gap-1.5">
                <button
                  type="button"
                  onClick={() => void patchTask({ cover: null })}
                  className={`col-span-2 rounded-[3px] border py-1.5 text-xs font-medium transition-colors ${
                    task.cover === null
                      ? 'border-[var(--color-accent)] bg-[var(--color-paper-2)] text-[var(--color-ink)]'
                      : 'border-[var(--color-rule)] text-[var(--color-muted)] hover:border-[var(--color-ink)]'
                  }`}
                >
                  Không dùng ảnh bìa
                </button>
                {COVER_OPTIONS.map((opt) => (
                  <button
                    key={opt.value}
                    type="button"
                    onClick={() => void patchTask({ cover: opt.value })}
                    className={`overflow-hidden rounded-[3px] border text-left transition-colors ${
                      task.cover === opt.value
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

            {/* Card Actions: Duplicate, Archive, Leader Delete */}
            <div className="border-t border-[var(--color-rule)] pt-4 space-y-2">
              <button
                type="button"
                disabled={duplicating || archiving}
                onClick={() => void handleDuplicateTask()}
                className="studio-btn w-full justify-center text-xs"
              >
                <Copy className="h-3.5 w-3.5" />
                <span>{duplicating ? 'Đang nhân bản...' : 'Nhân bản thẻ'}</span>
              </button>

              <button
                type="button"
                disabled={archiving || duplicating}
                onClick={() => void handleArchiveTask()}
                className="studio-btn w-full justify-center text-xs"
              >
                <Archive className="h-3.5 w-3.5" />
                <span>{archiving ? 'Đang lưu trữ...' : 'Lưu trữ thẻ'}</span>
              </button>

              {myRole === 'leader' && (
                <button
                  type="button"
                  onClick={() => setConfirmDeleteOpen(true)}
                  className="studio-btn w-full justify-center border-[var(--color-danger)] text-[var(--color-danger)] hover:bg-[var(--color-danger)]/10 text-xs"
                >
                  <Trash2 className="h-3.5 w-3.5" />
                  <span>Xóa thẻ công việc</span>
                </button>
              )}
            </div>
          </aside>
        </div>
      </div>

      <ConfirmDialog
        open={confirmDeleteOpen}
        title="Xác nhận xóa thẻ công việc"
        description={`Bạn sắp xóa vĩnh viễn thẻ “${task.title}” cùng toàn bộ checklist, tệp đính kèm và bình luận. Thao tác này chỉ Trưởng nhóm mới được thực hiện.`}
        confirmLabel="Xóa thẻ"
        busy={deletingTask}
        onConfirm={() => void handleDeleteTask()}
        onCancel={() => setConfirmDeleteOpen(false)}
      />
    </div>
  );
}
