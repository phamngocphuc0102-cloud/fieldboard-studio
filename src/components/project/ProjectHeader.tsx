'use client';

import { useEffect, useRef } from 'react';
import Link from 'next/link';
import {
  Archive,
  ArrowLeft,
  CalendarDays,
  History,
  LayoutGrid,
  Plus,
  Radio,
  Search,
  Settings,
  Table2,
  Users,
  X,
} from 'lucide-react';
import type { Member, Project, ProjectRole, TaskPriority, User } from '@/lib/types';
import type { RealtimeStatus } from '@/components/studio/useProjectRealtime';
import { NotificationBell } from '@/components/studio/NotificationBell';
import { UserAvatar } from '@/components/studio/UserAvatar';

export interface ProjectFilters {
  search: string;
  memberId: string;
  priority: '' | TaskPriority;
  due: '' | 'overdue' | 'soon' | 'none';
}

interface ProjectHeaderProps {
  project: Project;
  currentUser: User;
  myRole: ProjectRole;
  members: Member[];
  archivedCount: number;
  activeView: 'board' | 'table' | 'calendar';
  filters: ProjectFilters;
  onFiltersChange: (next: ProjectFilters) => void;
  onOpenMembers: () => void;
  onOpenArchive: () => void;
  onOpenActivity: () => void;
  onOpenSettings?: () => void;
  onOpenCreateTask: () => void;
  realtimeStatus: RealtimeStatus;
}

export function ProjectHeader({
  project,
  currentUser,
  myRole,
  members,
  archivedCount,
  activeView,
  filters,
  onFiltersChange,
  onOpenMembers,
  onOpenArchive,
  onOpenActivity,
  onOpenSettings,
  onOpenCreateTask,
  realtimeStatus,
}: ProjectHeaderProps) {
  const searchInputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        searchInputRef.current?.focus();
        searchInputRef.current?.select();
        return;
      }

      if (!e.ctrlKey && !e.metaKey && !e.altKey) {
        const target = e.target as HTMLElement | null;
        const tag = target?.tagName?.toLowerCase() ?? '';
        const isTyping =
          tag === 'input' ||
          tag === 'textarea' ||
          tag === 'select' ||
          Boolean(target?.isContentEditable);
        if (!isTyping) {
          if (e.key === '/') {
            e.preventDefault();
            searchInputRef.current?.focus();
            searchInputRef.current?.select();
          } else if (e.key.toLowerCase() === 'n' && !document.querySelector('[role="dialog"]')) {
            e.preventDefault();
            onOpenCreateTask();
          }
        }
      }
    };

    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [onOpenCreateTask]);

  const hasActiveFilters =
    Boolean(filters.search.trim()) ||
    Boolean(filters.memberId) ||
    Boolean(filters.priority) ||
    Boolean(filters.due);

  return (
    <header className="studio-proof-band">
      <div className="mx-auto max-w-[1440px] px-4 sm:px-8 py-5">
        {/* Top row: breadcrumb, realtime badge, notifications, user */}
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[var(--color-rule)] pb-3.5">
          <nav aria-label="Đường dẫn" className="flex items-center gap-2 text-xs text-[var(--color-muted)]">
            <Link
              href="/dashboard"
              className="studio-link inline-flex items-center gap-1.5 font-medium text-[var(--color-ink-2)]"
            >
              <ArrowLeft className="h-3.5 w-3.5" />
              <span>Tổng quan</span>
            </Link>
            <span aria-hidden="true">/</span>
            <span className="text-[var(--color-ink)] font-medium truncate max-w-[260px]">
              {project.name}
            </span>
          </nav>

          <div className="flex flex-wrap items-center gap-2.5">
            <span
              className="inline-flex items-center gap-1.5 rounded-[3px] border border-[var(--color-rule)] bg-[var(--color-paper-hi)] px-2.5 py-1 text-xs text-[var(--color-ink-2)]"
              title="Trạng thái kết nối cập nhật thời gian thực"
            >
              <Radio
                className={`h-3.5 w-3.5 ${
                  realtimeStatus === 'connected'
                    ? 'text-[var(--color-accent)]'
                    : 'text-[var(--color-muted)]'
                }`}
              />
              <span>
                {realtimeStatus === 'connected'
                  ? 'Đồng bộ trực tiếp'
                  : realtimeStatus === 'reconnecting'
                  ? 'Đang kết nối lại...'
                  : 'Đang kết nối...'}
              </span>
            </span>

            <span className="rounded-[3px] border border-[var(--color-rule)] bg-[var(--color-paper-hi)] px-2.5 py-1 text-xs font-medium text-[var(--color-ink)]">
              {myRole === 'leader' ? 'Trưởng nhóm' : 'Thành viên'}
            </span>

            <NotificationBell />

            <Link
              href="/profile"
              title="Hồ sơ cá nhân"
              className="inline-flex items-center gap-2 rounded-[3px] border border-[var(--color-rule)] bg-[var(--color-paper-hi)] px-2.5 py-1 transition-colors hover:border-[var(--color-ink)]"
            >
              <UserAvatar user={currentUser} size="xs" tone="ink" />
              <span className="hidden sm:inline text-xs font-medium text-[var(--color-ink)]">
                {currentUser.fullName}
              </span>
            </Link>
          </div>
        </div>

        {/* Middle row: Serif project title & main actions */}
        <div className="mt-4 flex flex-wrap items-end justify-between gap-4">
          <div className="min-w-0 flex-1">
            <h1 className="font-display text-3xl sm:text-4xl leading-tight text-[var(--color-ink)]">
              {project.name}
            </h1>
            {project.description && (
              <p className="mt-1 max-w-2xl text-sm text-[var(--color-ink-2)] line-clamp-1">
                {project.description}
              </p>
            )}
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <div
              className="inline-flex rounded-[2px] border border-[var(--color-ink)] bg-[var(--color-paper-hi)] p-0.5"
              role="navigation"
              aria-label="Chế độ hiển thị dự án"
            >
              <Link
                href={`/projects/${project.id}/board`}
                className={`inline-flex items-center gap-1.5 rounded-[2px] px-3 py-1.5 text-xs font-medium transition-colors ${
                  activeView === 'board'
                    ? 'bg-[var(--color-ink)] text-[var(--color-paper-hi)]'
                    : 'text-[var(--color-ink-2)] hover:bg-[var(--color-paper-2)]'
                }`}
              >
                <LayoutGrid className="h-3.5 w-3.5" />
                <span>Bảng Kanban</span>
              </Link>
              <Link
                href={`/projects/${project.id}/table`}
                className={`inline-flex items-center gap-1.5 rounded-[2px] px-3 py-1.5 text-xs font-medium transition-colors ${
                  activeView === 'table'
                    ? 'bg-[var(--color-ink)] text-[var(--color-paper-hi)]'
                    : 'text-[var(--color-ink-2)] hover:bg-[var(--color-paper-2)]'
                }`}
              >
                <Table2 className="h-3.5 w-3.5" />
                <span>Bảng dữ liệu</span>
              </Link>
              <Link
                href={`/projects/${project.id}/calendar`}
                className={`inline-flex items-center gap-1.5 rounded-[2px] px-3 py-1.5 text-xs font-medium transition-colors ${
                  activeView === 'calendar'
                    ? 'bg-[var(--color-ink)] text-[var(--color-paper-hi)]'
                    : 'text-[var(--color-ink-2)] hover:bg-[var(--color-paper-2)]'
                }`}
              >
                <CalendarDays className="h-3.5 w-3.5" />
                <span>Lịch</span>
              </Link>
            </div>

            <button
              type="button"
              onClick={onOpenMembers}
              className="studio-btn min-h-[38px] px-3 text-xs tabular-nums"
            >
              <Users className="h-3.5 w-3.5" />
              <span>Thành viên ({members.length})</span>
            </button>

            <button
              type="button"
              onClick={onOpenArchive}
              className="studio-btn min-h-[38px] px-3 text-xs tabular-nums"
            >
              <Archive className="h-3.5 w-3.5" />
              <span>Lưu trữ ({archivedCount})</span>
            </button>

            <button
              type="button"
              onClick={onOpenActivity}
              className="studio-btn min-h-[38px] px-3 text-xs"
            >
              <History className="h-3.5 w-3.5" />
              <span>Nhật ký</span>
            </button>

            {myRole === 'leader' && onOpenSettings && (
              <button
                type="button"
                onClick={onOpenSettings}
                title="Cài đặt bảng dự án"
                className="studio-btn min-h-[38px] px-3 text-xs"
              >
                <Settings className="h-3.5 w-3.5" />
                <span>Cài đặt</span>
              </button>
            )}

            <button
              type="button"
              onClick={onOpenCreateTask}
              className="studio-btn-primary min-h-[38px] px-3.5 text-xs"
            >
              <Plus className="h-4 w-4" />
              <span>Giao việc mới</span>
            </button>
          </div>
        </div>

        {/* Bottom row: search and filters */}
        <div className="mt-4 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-[1.5fr_1fr_1fr_1fr_auto] items-center gap-2.5 border-t border-[var(--color-rule)] pt-3.5">
          <div className="crop-field relative min-w-0 sm:col-span-2 lg:col-span-1">
            <Search className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-[var(--color-muted)]" />
            <input
              ref={searchInputRef}
              type="search"
              value={filters.search}
              onChange={(e) => onFiltersChange({ ...filters, search: e.target.value })}
              placeholder="Tìm tên thẻ, nhãn... (/ hoặc Ctrl+K)"
              aria-label="Tìm kiếm công việc"
              style={{ paddingLeft: '2.25rem' }}
              className="studio-input min-h-[36px] py-1 pl-9 pr-3 text-xs"
            />
          </div>

          <select
            aria-label="Lọc theo thành viên"
            value={filters.memberId}
            onChange={(e) => onFiltersChange({ ...filters, memberId: e.target.value })}
            className="studio-input min-h-[36px] py-1 px-2.5 text-xs"
          >
            <option value="">Tất cả thành viên</option>
            {members.map((m) => (
              <option key={m.userId} value={m.userId}>
                {m.user.fullName}
              </option>
            ))}
          </select>

          <select
            aria-label="Lọc theo mức độ ưu tiên"
            value={filters.priority}
            onChange={(e) =>
              onFiltersChange({
                ...filters,
                priority: e.target.value as '' | TaskPriority,
              })
            }
            className="studio-input min-h-[36px] py-1 px-2.5 text-xs"
          >
            <option value="">Mọi mức ưu tiên</option>
            <option value="urgent">Khẩn cấp</option>
            <option value="high">Cao</option>
            <option value="medium">Trung bình</option>
            <option value="low">Thấp</option>
          </select>

          <select
            aria-label="Lọc theo hạn chót"
            value={filters.due}
            onChange={(e) =>
              onFiltersChange({
                ...filters,
                due: e.target.value as ProjectFilters['due'],
              })
            }
            className="studio-input min-h-[36px] py-1 px-2.5 text-xs"
          >
            <option value="">Tất cả hạn chót</option>
            <option value="overdue">Đã quá hạn</option>
            <option value="soon">Sắp đến hạn (48h)</option>
            <option value="none">Chưa đặt hạn</option>
          </select>

          {hasActiveFilters && (
            <button
              type="button"
              onClick={() =>
                onFiltersChange({ search: '', memberId: '', priority: '', due: '' })
              }
              className="inline-flex min-h-[36px] items-center justify-center gap-1 rounded-[3px] border border-[var(--color-rule)] bg-[var(--color-paper-hi)] px-3 py-1.5 text-xs text-[var(--color-ink-2)] hover:bg-[var(--color-paper-2)] whitespace-nowrap"
            >
              <X className="h-3.5 w-3.5" />
              <span>Xóa lọc</span>
            </button>
          )}
        </div>
      </div>
    </header>
  );
}
