'use client';

import { useState, type FormEvent } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import {
  ArrowUpRight,
  Calendar,
  CheckSquare,
  FolderPlus,
  LogOut,
  Plus,
  Trash2,
  Users,
  X,
} from 'lucide-react';
import type { DashboardData, DashboardTaskSummary, ProjectSummary } from '@/lib/types';
import { ConfirmDialog } from '@/components/studio/ConfirmDialog';
import { NotificationBell } from '@/components/studio/NotificationBell';
import { AvatarStack, UserAvatar } from '@/components/studio/UserAvatar';
import {
  COVER_OPTIONS,
  PRIORITY_META,
  formatShortDate,
  getDueStatus,
} from '@/components/studio/StudioFormatting';

interface DashboardClientProps {
  initialData: DashboardData;
}

export function DashboardClient({ initialData }: DashboardClientProps) {
  const router = useRouter();
  const [data, setData] = useState<DashboardData>(initialData);
  const [activeTaskTab, setActiveTaskTab] = useState<'assigned' | 'delegated'>('assigned');
  const [createOpen, setCreateOpen] = useState(false);
  const [newName, setNewName] = useState('');
  const [newDesc, setNewDesc] = useState('');
  const [newCover, setNewCover] = useState<string>('/covers/blueprint-grid.svg');
  const [creating, setCreating] = useState(false);
  const [createError, setCreateError] = useState<string | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<ProjectSummary | null>(null);
  const [deleting, setDeleting] = useState(false);
  const [loggingOut, setLoggingOut] = useState(false);
  const [bannerMessage, setBannerMessage] = useState<string | null>(null);

  const refreshDashboard = async () => {
    const res = await fetch('/api/dashboard', { cache: 'no-store' });
    if (res.status === 401) {
      router.push('/login');
      return;
    }
    if (res.ok) {
      const next = (await res.json()) as DashboardData;
      setData(next);
    }
  };

  const handleLogout = async () => {
    setLoggingOut(true);
    try {
      await fetch('/api/auth/logout', { method: 'POST' });
      router.push('/login');
      router.refresh();
    } finally {
      setLoggingOut(false);
    }
  };

  const handleCreateProject = async (e: FormEvent) => {
    e.preventDefault();
    if (!newName.trim()) {
      setCreateError('Tên dự án không được để trống.');
      return;
    }
    setCreating(true);
    setCreateError(null);
    try {
      const res = await fetch('/api/projects', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          name: newName.trim(),
          description: newDesc.trim(),
          cover: newCover || null,
        }),
      });
      const body = (await res.json()) as { error?: string; project?: { id: string; name: string } };
      if (!res.ok) {
        setCreateError(body.error ?? 'Không thể tạo dự án.');
        return;
      }
      setNewName('');
      setNewDesc('');
      setNewCover('/covers/blueprint-grid.svg');
      setCreateOpen(false);
      setBannerMessage(`Đã tạo dự án “${body.project?.name ?? ''}” với 4 danh sách mặc định.`);
      await refreshDashboard();
    } catch {
      setCreateError('Lỗi kết nối khi tạo dự án.');
    } finally {
      setCreating(false);
    }
  };

  const handleDeleteProject = async () => {
    if (!deleteTarget) return;
    setDeleting(true);
    try {
      const res = await fetch(`/api/projects/${encodeURIComponent(deleteTarget.id)}`, {
        method: 'DELETE',
      });
      if (res.ok) {
        setBannerMessage(`Đã xóa dự án “${deleteTarget.name}”.`);
        setDeleteTarget(null);
        await refreshDashboard();
      }
    } finally {
      setDeleting(false);
    }
  };

  const currentTasks: DashboardTaskSummary[] =
    activeTaskTab === 'assigned' ? data.assignedToMe : data.delegatedByMe;

  const kpiItems = [
    {
      label: 'Đang thực hiện',
      value: data.kpis.inProgress,
      note: 'Công việc mở trên các bảng',
    },
    {
      label: 'Sắp / Quá hạn',
      value: data.kpis.dueSoonOrOverdue,
      note: 'Cần xử lý trong 48 giờ tới',
    },
    {
      label: 'Hoàn thành',
      value: data.kpis.completed,
      note: 'Đã về cột kết thúc',
    },
    {
      label: 'Dự án',
      value: data.kpis.totalProjects,
      note: 'Không gian đang tham gia',
    },
  ];

  return (
    <div className="min-h-screen bg-[var(--color-paper)]">
      {/* Studio proof dot-grid header band */}
      <header className="studio-proof-band">
        <div className="mx-auto max-w-[1320px] px-4 sm:px-8 py-6">
          <div className="flex flex-wrap items-center justify-between gap-4 border-b border-[var(--color-rule)] pb-4">
            <div className="flex items-baseline gap-4 min-w-0">
              <Link
                href="/dashboard"
                className="font-display text-2xl sm:text-3xl leading-none text-[var(--color-ink)]"
              >
                FieldBoard
              </Link>
              <span className="hidden sm:inline text-xs font-medium text-[var(--color-muted)]">
                Bàn điều phối công việc Studio
              </span>
            </div>

            <div className="flex items-center gap-3">
              <NotificationBell />

              <Link
                href="/profile"
                title="Hồ sơ cá nhân"
                className="flex items-center gap-2.5 rounded-[3px] border border-[var(--color-rule)] bg-[var(--color-paper-hi)] px-3 py-1.5 transition-colors hover:border-[var(--color-ink)]"
              >
                <UserAvatar user={data.user} size="xs" tone="ink" />
                <div className="leading-tight">
                  <div className="text-xs font-medium text-[var(--color-ink)]">
                    {data.user.fullName}
                  </div>
                  <div className="text-[11px] text-[var(--color-muted)]">
                    {data.user.roleTitle}
                  </div>
                </div>
              </Link>

              <button
                type="button"
                onClick={handleLogout}
                disabled={loggingOut}
                className="studio-btn min-h-[36px] px-3 text-xs"
              >
                <LogOut className="h-3.5 w-3.5" />
                <span>{loggingOut ? 'Đang thoát...' : 'Đăng xuất'}</span>
              </button>
            </div>
          </div>

          <div className="mt-6 flex flex-wrap items-end justify-between gap-4">
            <div>
              <h1 className="font-display text-3xl sm:text-4xl leading-tight text-[var(--color-ink)]">
                Tổng quan công việc
              </h1>
              <p className="mt-1.5 text-sm text-[var(--color-ink-2)]">
                Theo dõi tiến độ các dự án, công việc được phân công và danh mục bạn đã giao cho nhóm.
              </p>
            </div>

            <button
              type="button"
              onClick={() => {
                setCreateError(null);
                setCreateOpen(true);
              }}
              className="studio-btn-primary"
            >
              <Plus className="h-4 w-4" />
              <span>Tạo dự án mới</span>
            </button>
          </div>
        </div>
      </header>

      <main className="mx-auto max-w-[1320px] px-4 sm:px-8 py-8 space-y-10">
        {bannerMessage && (
          <div className="flex items-center justify-between gap-4 rounded-[3px] border border-[var(--color-ink)] bg-[var(--color-paper-hi)] px-4 py-2.5 text-sm text-[var(--color-ink)]">
            <span>{bannerMessage}</span>
            <button
              type="button"
              onClick={() => setBannerMessage(null)}
              aria-label="Đóng thông báo"
              className="rounded-[2px] p-1 text-[var(--color-muted)] hover:bg-[var(--color-paper-2)] hover:text-[var(--color-ink)]"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
        )}

        {/* Serif KPI strip */}
        <section aria-label="Chỉ số tổng quan">
          <div className="grid grid-cols-2 lg:grid-cols-4 border-t border-b border-[var(--color-ink)] bg-[var(--color-paper-hi)]">
            {kpiItems.map((item, idx) => (
              <div
                key={item.label}
                className={`p-5 ${
                  idx > 0 ? 'border-l border-[var(--color-rule)]' : ''
                } ${idx >= 2 ? 'border-t lg:border-t-0 border-[var(--color-rule)]' : ''}`}
              >
                <div className="text-[13px] font-medium text-[var(--color-muted)]">
                  {item.label}
                </div>
                <div className="mt-2 font-display text-4xl leading-none text-[var(--color-ink)] tabular-nums">
                  {item.value}
                </div>
                <div className="studio-guide mt-3 w-12" aria-hidden="true" />
                <div className="mt-2 text-xs text-[var(--color-muted)]">{item.note}</div>
              </div>
            ))}
          </div>
        </section>

        {/* Projects Grid */}
        <section aria-labelledby="projects-heading">
          <div className="flex flex-wrap items-baseline justify-between gap-4 border-b border-[var(--color-ink)] pb-3">
            <h2 id="projects-heading" className="font-display text-2xl text-[var(--color-ink)]">
              Dự án của bạn
            </h2>
            <span className="text-xs font-medium text-[var(--color-muted)] tabular-nums">
              {data.projects.length} dự án đang hoạt động
            </span>
          </div>

          {data.projects.length === 0 ? (
            <div className="mt-6 rounded-[3px] border border-[var(--color-rule)] bg-[var(--color-paper-hi)] p-8 text-center">
              <p className="text-sm text-[var(--color-ink-2)]">
                Bạn chưa tham gia dự án nào. Hãy khởi tạo dự án đầu tiên để bắt đầu phân công.
              </p>
              <button
                type="button"
                onClick={() => setCreateOpen(true)}
                className="studio-btn-primary mt-4"
              >
                <FolderPlus className="h-4 w-4" />
                <span>Tạo dự án mới</span>
              </button>
            </div>
          ) : (
            <div className="mt-5 grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-5">
              {data.projects.map((project) => {
                const progressPct =
                  project.taskCount > 0
                    ? Math.round((project.doneCount / project.taskCount) * 100)
                    : 0;
                return (
                  <article
                    key={project.id}
                    className="group flex flex-col rounded-[3px] border border-[var(--color-ink)] bg-[var(--color-paper-hi)] overflow-hidden transition-colors hover:bg-[var(--color-paper-2)]/40"
                  >
                    {project.cover && (
                      <Link
                        href={`/projects/${project.id}/board`}
                        className="block border-b border-[var(--color-rule)] bg-[var(--color-paper)]"
                      >
                        <img
                          src={project.cover}
                          alt={`Ảnh bìa dự án ${project.name}`}
                          className="h-28 w-full object-cover"
                        />
                      </Link>
                    )}

                    <div className="flex flex-1 flex-col p-5">
                      <div className="flex items-start justify-between gap-2">
                        <span
                          className={`inline-flex items-center rounded-[3px] border px-2 py-0.5 text-xs font-medium ${
                            project.role === 'leader'
                              ? 'border-[var(--color-ink)] bg-[var(--color-paper-2)] text-[var(--color-ink)]'
                              : 'border-[var(--color-rule)] bg-[var(--color-paper)] text-[var(--color-muted)]'
                          }`}
                        >
                          {project.role === 'leader' ? 'Trưởng nhóm' : 'Thành viên'}
                        </span>

                        {project.role === 'leader' && (
                          <button
                            type="button"
                            onClick={() => setDeleteTarget(project)}
                            aria-label={`Xóa dự án ${project.name}`}
                            title="Xóa dự án (chỉ Trưởng nhóm)"
                            className="rounded-[2px] p-1.5 text-[var(--color-muted)] hover:bg-[var(--color-paper-2)] hover:text-[var(--color-danger)]"
                          >
                            <Trash2 className="h-4 w-4" />
                          </button>
                        )}
                      </div>

                      <h3 className="mt-3 font-display text-2xl leading-snug text-[var(--color-ink)]">
                        <Link
                          href={`/projects/${project.id}/board`}
                          className="studio-link inline-flex items-center gap-1.5"
                        >
                          <span>{project.name}</span>
                        </Link>
                      </h3>

                      <p className="mt-2 line-clamp-2 text-sm text-[var(--color-ink-2)] flex-1">
                        {project.description || 'Chưa có mô tả chi tiết cho dự án này.'}
                      </p>

                      {/* 1px orange progress hairline */}
                      <div className="mt-5">
                        <div className="flex items-center justify-between text-xs text-[var(--color-muted)] mb-1.5 tabular-nums">
                          <span>Tiến độ hoàn thành</span>
                          <span>
                            {project.doneCount}/{project.taskCount} thẻ ({progressPct}%)
                          </span>
                        </div>
                        <div className="h-[2px] w-full bg-[var(--color-rule)]">
                          <div
                            className="h-full bg-[var(--color-accent)]"
                            style={{ width: `${progressPct}%` }}
                          />
                        </div>
                      </div>

                      <div className="mt-4 flex items-center justify-between border-t border-[var(--color-rule)] pt-3 text-xs text-[var(--color-muted)]">
                        <div className="flex items-center gap-4 tabular-nums">
                          <span className="inline-flex items-center gap-1.5">
                            <Users className="h-3.5 w-3.5" />
                            <span>{project.memberCount} thành viên</span>
                          </span>
                        </div>

                        <div className="flex items-center gap-3">
                          <Link
                            href={`/projects/${project.id}/table`}
                            className="studio-link font-medium text-[var(--color-ink-2)]"
                          >
                            Bảng dữ liệu
                          </Link>
                          <Link
                            href={`/projects/${project.id}/board`}
                            className="studio-link inline-flex items-center gap-1 font-medium text-[var(--color-ink)]"
                          >
                            <span>Mở Kanban</span>
                            <ArrowUpRight className="h-3.5 w-3.5" />
                          </Link>
                        </div>
                      </div>
                    </div>
                  </article>
                );
              })}
            </div>
          )}
        </section>

        {/* My Tasks 2-tab panel */}
        <section aria-labelledby="mytasks-heading">
          <div className="flex flex-wrap items-end justify-between gap-4 border-b border-[var(--color-ink)] pb-3">
            <div>
              <h2 id="mytasks-heading" className="font-display text-2xl text-[var(--color-ink)]">
                Danh mục công việc cá nhân
              </h2>
              <p className="mt-1 text-xs text-[var(--color-muted)]">
                Nhấn vào bất kỳ công việc nào để mở trực tiếp chi tiết thẻ trên bảng dự án.
              </p>
            </div>

            <div
              className="flex items-center gap-2"
              role="tablist"
              aria-label="Phân loại công việc cá nhân"
            >
              <button
                type="button"
                role="tab"
                aria-selected={activeTaskTab === 'assigned'}
                onClick={() => setActiveTaskTab('assigned')}
                className={`rounded-[3px] border px-3.5 py-2 text-xs font-medium transition-colors tabular-nums ${
                  activeTaskTab === 'assigned'
                    ? 'border-[var(--color-ink)] bg-[var(--color-ink)] text-[var(--color-paper-hi)]'
                    : 'border-[var(--color-rule)] bg-[var(--color-paper-hi)] text-[var(--color-ink-2)] hover:bg-[var(--color-paper-2)]'
                }`}
              >
                Việc được giao cho tôi ({data.assignedToMe.length})
              </button>
              <button
                type="button"
                role="tab"
                aria-selected={activeTaskTab === 'delegated'}
                onClick={() => setActiveTaskTab('delegated')}
                className={`rounded-[3px] border px-3.5 py-2 text-xs font-medium transition-colors tabular-nums ${
                  activeTaskTab === 'delegated'
                    ? 'border-[var(--color-ink)] bg-[var(--color-ink)] text-[var(--color-paper-hi)]'
                    : 'border-[var(--color-rule)] bg-[var(--color-paper-hi)] text-[var(--color-ink-2)] hover:bg-[var(--color-paper-2)]'
                }`}
              >
                Việc tôi đã giao ({data.delegatedByMe.length})
              </button>
            </div>
          </div>

          {currentTasks.length === 0 ? (
            <div className="mt-4 rounded-[3px] border border-[var(--color-rule)] bg-[var(--color-paper-hi)] p-8 text-center text-sm text-[var(--color-muted)]">
              {activeTaskTab === 'assigned'
                ? 'Hiện chưa có công việc nào được phân công trực tiếp cho bạn.'
                : 'Bạn chưa phân công công việc nào cho các thành viên khác.'}
            </div>
          ) : (
            <div className="mt-4 studio-set bg-[var(--color-paper-hi)]">
              {currentTasks.map((task) => {
                const priorityMeta = PRIORITY_META[task.priority];
                const dueStatus = getDueStatus(task.dueDate, task.isDone);
                const myAssignment = task.assignees.find((a) => a.userId === data.user.id);
                const assignedByName =
                  myAssignment?.assignedByName ??
                  task.assignees[0]?.assignedByName ??
                  'Trưởng nhóm';

                return (
                  <Link
                    key={task.id}
                    href={`/projects/${task.projectId}/board?task=${task.id}`}
                    className="flex flex-wrap items-center justify-between gap-4 px-4 py-3.5 transition-colors hover:bg-[var(--color-paper-2)]/60"
                  >
                    <div className="min-w-0 flex-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <span
                          className={`inline-flex items-center rounded-[3px] border px-2 py-0.5 text-[11px] font-medium ${priorityMeta.borderClass} ${priorityMeta.bgClass} ${priorityMeta.textClass}`}
                        >
                          {priorityMeta.label}
                        </span>
                        <span className="text-xs font-medium text-[var(--color-muted)]">
                          {task.projectName}
                        </span>
                        <span className="text-xs text-[var(--color-rule)]">/</span>
                        <span className="text-xs text-[var(--color-ink-2)]">
                          {task.columnTitle}
                        </span>
                      </div>

                      <div className="mt-1.5 text-sm font-medium text-[var(--color-ink)]">
                        {task.title}
                      </div>

                      <div className="mt-1 flex flex-wrap items-center gap-4 text-xs text-[var(--color-muted)]">
                        {activeTaskTab === 'assigned' ? (
                          <span>
                            Người giao: <strong className="font-medium text-[var(--color-ink-2)]">{assignedByName}</strong>
                          </span>
                        ) : (
                          <span>
                            Phụ trách:{' '}
                            <strong className="font-medium text-[var(--color-ink-2)]">
                              {task.assignees.map((a) => a.user.fullName).join(', ') || 'Chưa gán'}
                            </strong>
                          </span>
                        )}

                        {task.checklistTotal > 0 && (
                          <span className="inline-flex items-center gap-1 tabular-nums">
                            <CheckSquare className="h-3.5 w-3.5" />
                            <span>
                              {task.checklistDone}/{task.checklistTotal}
                            </span>
                          </span>
                        )}
                      </div>
                    </div>

                    <div className="flex items-center gap-4 shrink-0">
                      <AvatarStack users={task.assignees.map((a) => a.user)} max={3} size="xs" />

                      <div
                        className={`inline-flex items-center gap-1.5 rounded-[3px] border px-2.5 py-1 text-xs tabular-nums ${
                          dueStatus === 'overdue'
                            ? 'border-[var(--color-danger)] bg-[var(--color-danger)]/10 text-[var(--color-ink)] font-medium'
                            : dueStatus === 'soon'
                            ? 'border-[var(--color-accent)] bg-[var(--color-accent)]/15 text-[var(--color-ink)] font-medium'
                            : 'border-[var(--color-rule)] bg-[var(--color-paper)] text-[var(--color-muted)]'
                        }`}
                      >
                        <Calendar className="h-3.5 w-3.5" />
                        <span>
                          {task.dueDate
                            ? `${formatShortDate(task.dueDate)}${
                                dueStatus === 'overdue' ? ' · Quá hạn' : ''
                              }`
                            : 'Không hạn'}
                        </span>
                      </div>
                    </div>
                  </Link>
                );
              })}
            </div>
          )}
        </section>
      </main>

      {/* Create Project Modal */}
      {createOpen && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-[var(--color-ink)]/40 p-4"
          role="dialog"
          aria-modal="true"
          aria-labelledby="create-project-title"
          onClick={() => !creating && setCreateOpen(false)}
        >
          <div
            className="studio-sheet crop-marks w-full max-w-lg p-6"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between border-b border-[var(--color-rule)] pb-3">
              <h2 id="create-project-title" className="font-display text-2xl text-[var(--color-ink)]">
                Khởi tạo dự án mới
              </h2>
              <button
                type="button"
                onClick={() => !creating && setCreateOpen(false)}
                aria-label="Đóng hộp thoại"
                className="rounded-[2px] p-1 text-[var(--color-muted)] hover:bg-[var(--color-paper-2)] hover:text-[var(--color-ink)]"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            {createError && (
              <div
                role="alert"
                className="mt-4 rounded-[3px] border border-[var(--color-danger)] bg-[var(--color-danger)]/10 px-3 py-2 text-sm text-[var(--color-ink)]"
              >
                {createError}
              </div>
            )}

            <form onSubmit={handleCreateProject} className="mt-5 space-y-4">
              <div>
                <label
                  htmlFor="new-project-name"
                  className="block text-[13px] font-medium text-[var(--color-muted)] mb-1.5"
                >
                  Tên dự án
                </label>
                <div className="crop-field">
                  <input
                    id="new-project-name"
                    type="text"
                    required
                    value={newName}
                    onChange={(e) => setNewName(e.target.value)}
                    placeholder="Ví dụ: Ra mắt Cổng Khách Hàng Q4"
                    className="studio-input"
                  />
                </div>
              </div>

              <div>
                <label
                  htmlFor="new-project-desc"
                  className="block text-[13px] font-medium text-[var(--color-muted)] mb-1.5"
                >
                  Mô tả mục tiêu
                </label>
                <div className="crop-field">
                  <textarea
                    id="new-project-desc"
                    rows={3}
                    value={newDesc}
                    onChange={(e) => setNewDesc(e.target.value)}
                    placeholder="Phạm vi, đầu mối phụ trách và mục tiêu bàn giao..."
                    className="studio-input min-h-[84px] py-2"
                  />
                </div>
              </div>

              <div>
                <span className="block text-[13px] font-medium text-[var(--color-muted)] mb-2">
                  Ảnh bìa kỹ thuật Studio
                </span>
                <div className="grid grid-cols-2 gap-2.5">
                  {COVER_OPTIONS.map((opt) => (
                    <button
                      key={opt.value}
                      type="button"
                      onClick={() => setNewCover(opt.value)}
                      className={`overflow-hidden rounded-[3px] border text-left transition-colors ${
                        newCover === opt.value
                          ? 'border-[var(--color-accent)] ring-1 ring-[var(--color-accent)]'
                          : 'border-[var(--color-rule)] hover:border-[var(--color-ink)]'
                      }`}
                    >
                      <img
                        src={opt.value}
                        alt={opt.label}
                        className="h-14 w-full object-cover border-b border-[var(--color-rule)]"
                      />
                      <div className="px-2.5 py-1.5 text-xs font-medium text-[var(--color-ink)]">
                        {opt.label}
                      </div>
                    </button>
                  ))}
                </div>
              </div>

              <div className="flex items-center justify-end gap-3 border-t border-[var(--color-rule)] pt-4">
                <button
                  type="button"
                  onClick={() => setCreateOpen(false)}
                  disabled={creating}
                  className="studio-btn"
                >
                  Hủy bỏ
                </button>
                <button type="submit" disabled={creating} className="studio-btn-primary">
                  <FolderPlus className="h-4 w-4" />
                  <span>{creating ? 'Đang khởi tạo...' : 'Tạo dự án'}</span>
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      <ConfirmDialog
        open={Boolean(deleteTarget)}
        title="Xác nhận xóa dự án"
        description={`Bạn sắp xóa vĩnh viễn dự án “${deleteTarget?.name ?? ''}” cùng toàn bộ cột Kanban, thẻ công việc và bình luận liên quan. Thao tác này không thể hoàn tác.`}
        confirmLabel="Xóa vĩnh viễn"
        busy={deleting}
        onConfirm={handleDeleteProject}
        onCancel={() => setDeleteTarget(null)}
      />
    </div>
  );
}
