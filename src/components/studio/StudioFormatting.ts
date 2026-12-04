import type { ActivityLog, TaskPriority } from '@/lib/types';

export const COVER_OPTIONS = [
  { value: '/covers/blueprint-grid.svg', label: 'Lưới bản vẽ' },
  { value: '/covers/type-specimen.svg', label: 'Mẫu chữ Studio' },
  { value: '/covers/architectural-lines.svg', label: 'Mặt cắt kiến trúc' },
  { value: '/covers/monolith-study.svg', label: 'Khối hình học' },
] as const;

export const LABEL_SUGGESTIONS = [
  'UI/UX',
  'Frontend',
  'Backend',
  'Phân quyền',
  'QA',
  'Bảo mật',
  'Kanban',
  'Realtime',
  'Tài liệu',
] as const;

export const PRIORITY_META: Record<
  TaskPriority,
  { label: string; borderClass: string; bgClass: string; textClass: string }
> = {
  low: {
    label: 'Thấp',
    borderClass: 'border-[var(--color-rule)]',
    bgClass: 'bg-[var(--color-paper-2)]',
    textClass: 'text-[var(--color-muted)]',
  },
  medium: {
    label: 'Trung bình',
    borderClass: 'border-[var(--color-rule)]',
    bgClass: 'bg-[var(--color-paper-hi)]',
    textClass: 'text-[var(--color-ink-2)]',
  },
  high: {
    label: 'Cao',
    borderClass: 'border-[var(--color-ink)]',
    bgClass: 'bg-[var(--color-paper-2)]',
    textClass: 'text-[var(--color-ink)]',
  },
  urgent: {
    label: 'Khẩn cấp',
    borderClass: 'border-[var(--color-accent)]',
    bgClass: 'bg-[var(--color-accent)]/15',
    textClass: 'text-[var(--color-ink)]',
  },
};

export function getInitials(fullName: string): string {
  const parts = fullName.trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return '?';
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return `${parts[0][0] ?? ''}${parts[parts.length - 1][0] ?? ''}`.toUpperCase();
}

export type DueStatus = 'none' | 'overdue' | 'soon' | 'normal';

export function getDueStatus(dueDate: string | null, isDone = false): DueStatus {
  if (!dueDate) return 'none';
  if (isDone) return 'normal';
  const dueMs = new Date(dueDate).getTime();
  if (Number.isNaN(dueMs)) return 'none';
  const nowMs = Date.now();
  if (dueMs < nowMs) return 'overdue';
  if (dueMs - nowMs <= 48 * 60 * 60 * 1000) return 'soon';
  return 'normal';
}

export function formatShortDate(iso: string | null): string {
  if (!iso) return '—';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '—';
  const day = String(d.getDate()).padStart(2, '0');
  const month = String(d.getMonth() + 1).padStart(2, '0');
  return `${day}/${month}`;
}

export function formatDateTime(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '';
  const day = String(d.getDate()).padStart(2, '0');
  const month = String(d.getMonth() + 1).padStart(2, '0');
  const hours = String(d.getHours()).padStart(2, '0');
  const mins = String(d.getMinutes()).padStart(2, '0');
  return `${day}/${month} ${hours}:${mins}`;
}

export function toDateInputValue(iso: string | null): string {
  if (!iso) return '';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '';
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

export function toLocalDateKey(iso: string | null): string | null {
  if (!iso) return null;
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return null;
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

export function formatRelativeTime(iso: string): string {
  const ms = new Date(iso).getTime();
  if (Number.isNaN(ms)) return '';
  const diffSec = Math.max(0, Math.floor((Date.now() - ms) / 1000));
  if (diffSec < 60) return 'Vừa xong';
  const diffMin = Math.floor(diffSec / 60);
  if (diffMin < 60) return `${diffMin} phút trước`;
  const diffHours = Math.floor(diffMin / 60);
  if (diffHours < 24) return `${diffHours} giờ trước`;
  const diffDays = Math.floor(diffHours / 24);
  if (diffDays < 7) return `${diffDays} ngày trước`;
  return formatShortDate(iso);
}

export function formatFileSize(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes <= 0) return '0 B';
  if (bytes < 1024) return `${bytes} B`;
  const kb = bytes / 1024;
  if (kb < 1024) return `${Math.round(kb)} KB`;
  const mb = kb / 1024;
  return `${mb.toFixed(1)} MB`;
}

export function fromDateInputValue(val: string): string | null {
  if (!val.trim()) return null;
  const d = new Date(`${val}T17:00:00`);
  if (Number.isNaN(d.getTime())) return null;
  return d.toISOString();
}

export function formatActivityMessage(log: ActivityLog): string {
  const m = log.metadata ?? {};
  const taskTitle = typeof m.taskTitle === 'string' ? `“${m.taskTitle}”` : 'công việc';
  const colTitle = typeof m.columnTitle === 'string' ? `“${m.columnTitle}”` : 'cột';

  switch (log.action) {
    case 'project.created':
      return `đã khởi tạo dự án ${typeof m.projectName === 'string' ? `“${m.projectName}”` : ''}`.trim();
    case 'project.updated':
      return `đã cập nhật thông tin dự án ${typeof m.projectName === 'string' ? `“${m.projectName}”` : ''}`.trim();
    case 'member.added':
      return `đã thêm ${typeof m.memberName === 'string' ? m.memberName : 'thành viên'} vào dự án`;
    case 'member.role_updated':
      return `đã đổi vai trò của ${typeof m.memberName === 'string' ? m.memberName : 'thành viên'} thành ${m.role === 'leader' ? 'Trưởng nhóm' : 'Thành viên'}`;
    case 'member.removed':
      return `đã xóa ${typeof m.memberName === 'string' ? m.memberName : 'thành viên'} khỏi dự án`;
    case 'invite.created':
      return typeof m.email === 'string' && m.email
        ? `đã gửi lời mời tham gia cho ${m.email}`
        : 'đã tạo liên kết mời tham gia dự án';
    case 'column.created':
      return `đã tạo danh sách ${colTitle}`;
    case 'column.updated':
      return `đã đổi tên danh sách thành ${colTitle}`;
    case 'column.deleted':
      return `đã xóa danh sách ${colTitle}`;
    case 'task.created':
      return `đã tạo thẻ ${taskTitle}`;
    case 'task.updated':
      return `đã cập nhật thẻ ${taskTitle}`;
    case 'task.duplicated':
      return `đã nhân bản thẻ ${taskTitle}`;
    case 'task.archived':
      return `đã lưu trữ thẻ ${taskTitle}`;
    case 'task.restored':
      return `đã khôi phục thẻ ${taskTitle} từ mục lưu trữ`;
    case 'task.moved':
      return `đã chuyển thẻ ${taskTitle} từ “${String(m.fromColumn ?? '')}” sang “${String(m.toColumn ?? '')}”`;
    case 'task.deleted':
      return `đã xóa thẻ ${taskTitle}`;
    case 'attachment.added':
      return `đã đính kèm tệp “${String(m.fileName ?? '')}” vào ${taskTitle}`;
    case 'attachment.deleted':
      return `đã gỡ tệp “${String(m.fileName ?? '')}” khỏi ${taskTitle}`;
    case 'task.assigned': {
      const names = Array.isArray(m.assigneeNames) ? (m.assigneeNames as string[]) : [];
      if (names.length === 0) return `đã gỡ toàn bộ người phụ trách khỏi thẻ ${taskTitle}`;
      return `đã giao thẻ ${taskTitle} cho ${names.join(', ')}`;
    }
    case 'checklist.added':
      return `đã thêm mục kiểm tra vào ${taskTitle}`;
    case 'checklist.updated':
      return `đã cập nhật mục kiểm tra ở ${taskTitle}`;
    case 'checklist.deleted':
      return `đã xóa mục kiểm tra ở ${taskTitle}`;
    case 'comment.created':
      return `đã bình luận trong ${taskTitle}`;
    case 'comment.deleted':
      return `đã xóa bình luận ở ${taskTitle}`;
    default:
      return `đã thực hiện thao tác ${log.action}`;
  }
}
