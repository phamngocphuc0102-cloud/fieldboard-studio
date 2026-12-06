'use client';

import { useCallback, useEffect, useMemo, useState } from 'react';
import { useRouter, useSearchParams } from 'next/navigation';
import { X } from 'lucide-react';
import type {
  ActivityLog,
  Column,
  Member,
  Project,
  ProjectDetailData,
  Task,
  User,
} from '@/lib/types';
import { ConfirmDialog } from '@/components/studio/ConfirmDialog';
import { getDueStatus } from '@/components/studio/StudioFormatting';
import {
  broadcastProjectSync,
  useProjectRealtime,
} from '@/components/studio/useProjectRealtime';
import { ProjectHeader, type ProjectFilters } from './ProjectHeader';
import { KanbanBoard } from './KanbanBoard';
import { TaskTableView } from './TaskTableView';
import { CalendarView } from './CalendarView';
import { CardDetailModal } from './CardDetailModal';
import { CreateTaskModal } from './CreateTaskModal';
import { MembersModal } from './MembersModal';
import { ActivityDrawer } from './ActivityDrawer';
import { ArchiveDrawer } from './ArchiveDrawer';
import { ProjectSettingsModal } from './ProjectSettingsModal';

const DONE_REGEX = /hoàn thành|hoàn tất|done|xong|completed/i;

interface ProjectWorkspaceClientProps {
  initialData: ProjectDetailData;
  currentUser: User;
  view: 'board' | 'table' | 'calendar';
}

export function ProjectWorkspaceClient({
  initialData,
  currentUser,
  view,
}: ProjectWorkspaceClientProps) {
  const router = useRouter();
  const searchParams = useSearchParams();

  const [project, setProject] = useState<Project>(initialData.project);
  const [myRole, setMyRole] = useState(initialData.myRole);
  const [members, setMembers] = useState<Member[]>(initialData.members);
  const [columns, setColumns] = useState<Column[]>(initialData.columns);
  const [tasks, setTasks] = useState<Task[]>(initialData.tasks);
  const [archivedTasks, setArchivedTasks] = useState<Task[]>(
    initialData.archivedTasks ?? []
  );
  const [activities, setActivities] = useState<ActivityLog[]>(initialData.activities);

  const [filters, setFilters] = useState<ProjectFilters>({
    search: '',
    memberId: '',
    priority: '',
    due: '',
  });

  const [selectedTaskId, setSelectedTaskId] = useState<string | null>(() =>
    searchParams.get('task')
  );
  const [createTaskOpen, setCreateTaskOpen] = useState(false);
  const [membersOpen, setMembersOpen] = useState(false);
  const [archiveOpen, setArchiveOpen] = useState(false);
  const [activityOpen, setActivityOpen] = useState(false);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [deleteColTarget, setDeleteColTarget] = useState<Column | null>(null);
  const [deletingCol, setDeletingCol] = useState(false);
  const [errorBanner, setErrorBanner] = useState<string | null>(null);

  // Sync ?task= query param on navigation
  useEffect(() => {
    const qTask = searchParams.get('task');
    if (qTask) {
      setSelectedTaskId(qTask);
    }
  }, [searchParams]);

  const upsertTask = useCallback((incoming: Task) => {
    if (incoming.isArchived) {
      setTasks((prev) => prev.filter((t) => t.id !== incoming.id));
      setArchivedTasks((prev) => {
        const idx = prev.findIndex((t) => t.id === incoming.id);
        if (idx === -1) return [incoming, ...prev];
        const next = [...prev];
        next[idx] = incoming;
        return next;
      });
      setSelectedTaskId((curr) => (curr === incoming.id ? null : curr));
      return;
    }

    setArchivedTasks((prev) => prev.filter((t) => t.id !== incoming.id));
    setTasks((prev) => {
      const idx = prev.findIndex((t) => t.id === incoming.id);
      if (idx === -1) return [...prev, incoming];
      const next = [...prev];
      next[idx] = incoming;
      return next;
    });
  }, []);

  const handleFullSync = useCallback((data: ProjectDetailData) => {
    setProject(data.project);
    setMyRole(data.myRole);
    setMembers(data.members);
    setColumns(data.columns);
    setTasks(data.tasks);
    setArchivedTasks(data.archivedTasks ?? []);
    setActivities(data.activities);
  }, []);

  const realtimeStatus = useProjectRealtime(project.id, {
    initialUpdatedAt: initialData.project.updatedAt,
    onFullSync: handleFullSync,
    onTaskCreated: (task) => upsertTask(task),
    onTaskUpdated: (task) => upsertTask(task),
    onTaskMoved: (task) => upsertTask(task),
    onTaskDeleted: ({ id }) => {
      setTasks((prev) => prev.filter((t) => t.id !== id));
      setArchivedTasks((prev) => prev.filter((t) => t.id !== id));
      setSelectedTaskId((curr) => (curr === id ? null : curr));
    },
    onColumnCreated: (col) => {
      setColumns((prev) =>
        prev.some((c) => c.id === col.id) ? prev : [...prev, col]
      );
    },
    onColumnUpdated: (col) => {
      setColumns((prev) => prev.map((c) => (c.id === col.id ? col : c)));
    },
    onColumnDeleted: ({ id }) => {
      setColumns((prev) => prev.filter((c) => c.id !== id));
      setTasks((prev) => prev.filter((t) => t.columnId !== id));
      setArchivedTasks((prev) => prev.filter((t) => t.columnId !== id));
    },
    onMembersUpdated: ({ members: nextMembers }) => {
      setMembers(nextMembers);
      const mine = nextMembers.find((m) => m.userId === currentUser.id);
      if (!mine) {
        router.push('/dashboard');
      } else {
        setMyRole(mine.role);
      }
    },
    onProjectUpdated: (nextProject) => setProject(nextProject),
    onProjectDeleted: () => {
      router.push('/dashboard');
    },
    onActivity: (log) => {
      setActivities((prev) =>
        prev.some((a) => a.id === log.id) ? prev : [log, ...prev].slice(0, 80)
      );
    },
  });

  const doneColumnIds = useMemo(
    () => new Set(columns.filter((c) => DONE_REGEX.test(c.title)).map((c) => c.id)),
    [columns]
  );

  const filteredTasks = useMemo(() => {
    const q = filters.search.trim().toLowerCase();
    return tasks.filter((t) => {
      if (q) {
        const hay = `${t.title} ${t.description} ${t.labels.join(' ')}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      if (filters.memberId) {
        if (!t.assignees.some((a) => a.userId === filters.memberId)) return false;
      }
      if (filters.priority) {
        if (t.priority !== filters.priority) return false;
      }
      if (filters.due) {
        const status = getDueStatus(t.dueDate, doneColumnIds.has(t.columnId));
        if (status !== filters.due) return false;
      }
      return true;
    });
  }, [tasks, filters, doneColumnIds]);

  const selectedTask = useMemo(
    () => (selectedTaskId ? tasks.find((t) => t.id === selectedTaskId) ?? null : null),
    [selectedTaskId, tasks]
  );

  const openTaskModal = useCallback((task: Task) => {
    setSelectedTaskId(task.id);
  }, []);

  const closeTaskModal = useCallback(() => {
    setSelectedTaskId(null);
    if (searchParams.get('task')) {
      const basePath =
        view === 'board'
          ? `/projects/${project.id}/board`
          : view === 'table'
          ? `/projects/${project.id}/table`
          : `/projects/${project.id}/calendar`;
      router.replace(basePath, { scroll: false });
    }
  }, [searchParams, view, project.id, router]);

  const closeCreateTask = useCallback(() => setCreateTaskOpen(false), []);
  const closeMembers = useCallback(() => setMembersOpen(false), []);
  const closeArchive = useCallback(() => setArchiveOpen(false), []);
  const closeActivity = useCallback(() => setActivityOpen(false), []);

  const handlePersistMoveTask = async (
    taskId: string,
    columnId: string,
    position: number,
    rollbackTasks: Task[]
  ) => {
    setErrorBanner(null);
    try {
      const res = await fetch(`/api/tasks/${encodeURIComponent(taskId)}/move`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ columnId, position }),
      });
      const data = (await res.json()) as { task?: Task; error?: string };
      if (!res.ok || !data.task) {
        setTasks(rollbackTasks);
        setErrorBanner(data.error ?? 'Không thể di chuyển thẻ. Đã khôi phục vị trí cũ.');
        return;
      }
      upsertTask(data.task);
      broadcastProjectSync(project.id);
    } catch {
      setTasks(rollbackTasks);
      setErrorBanner('Mất kết nối khi lưu vị trí thẻ. Đã khôi phục.');
    }
  };

  const handleQuickCreateTask = async (columnId: string, title: string) => {
    setErrorBanner(null);
    const res = await fetch(`/api/projects/${encodeURIComponent(project.id)}/tasks`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ columnId, title }),
    });
    const data = (await res.json()) as { task?: Task; error?: string };
    if (!res.ok || !data.task) {
      setErrorBanner(data.error ?? 'Không thể tạo thẻ công việc.');
      return;
    }
    upsertTask(data.task);
    broadcastProjectSync(project.id);
  };

  const handleCreateColumn = async (title: string) => {
    setErrorBanner(null);
    const res = await fetch(`/api/projects/${encodeURIComponent(project.id)}/columns`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ title }),
    });
    const data = (await res.json()) as { column?: Column; error?: string };
    if (!res.ok || !data.column) {
      setErrorBanner(data.error ?? 'Không thể tạo danh sách mới.');
      return;
    }
    setColumns((prev) =>
      prev.some((c) => c.id === data.column!.id) ? prev : [...prev, data.column!]
    );
    broadcastProjectSync(project.id);
  };

  const handleRenameColumn = async (columnId: string, title: string) => {
    setErrorBanner(null);
    const res = await fetch(`/api/columns/${encodeURIComponent(columnId)}`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ title }),
    });
    const data = (await res.json()) as { column?: Column; error?: string };
    if (!res.ok || !data.column) {
      setErrorBanner(data.error ?? 'Không thể đổi tên danh sách.');
      return;
    }
    setColumns((prev) => prev.map((c) => (c.id === columnId ? data.column! : c)));
    broadcastProjectSync(project.id);
  };

  const handleConfirmDeleteColumn = async () => {
    if (!deleteColTarget) return;
    setDeletingCol(true);
    setErrorBanner(null);
    try {
      const res = await fetch(`/api/columns/${encodeURIComponent(deleteColTarget.id)}`, {
        method: 'DELETE',
      });
      const body = (await res.json()) as { error?: string };
      if (!res.ok) {
        setErrorBanner(body.error ?? 'Không thể xóa danh sách.');
      } else {
        setColumns((prev) => prev.filter((c) => c.id !== deleteColTarget.id));
        setTasks((prev) => prev.filter((t) => t.columnId !== deleteColTarget.id));
        setArchivedTasks((prev) => prev.filter((t) => t.columnId !== deleteColTarget.id));
        broadcastProjectSync(project.id);
      }
      setDeleteColTarget(null);
    } finally {
      setDeletingCol(false);
    }
  };

  const handleMoveColumn = async (columnId: string, direction: 'left' | 'right') => {
    const sorted = [...columns].sort((a, b) => a.position - b.position);
    const idx = sorted.findIndex((c) => c.id === columnId);
    if (idx === -1) return;
    const targetIdx = direction === 'left' ? idx - 1 : idx + 1;
    if (targetIdx < 0 || targetIdx >= sorted.length) return;

    const withoutCurrent = sorted.filter((c) => c.id !== columnId);
    const prevCol = targetIdx > 0 ? withoutCurrent[targetIdx - 1] : undefined;
    const nextCol = targetIdx < withoutCurrent.length ? withoutCurrent[targetIdx] : undefined;
    let newPos = 1000;
    if (prevCol && nextCol) {
      newPos = (prevCol.position + nextCol.position) / 2;
    } else if (prevCol) {
      newPos = prevCol.position + 1000;
    } else if (nextCol) {
      newPos = nextCol.position > 1 ? nextCol.position / 2 : nextCol.position - 1000;
    }

    const rollbackCols = columns;
    setErrorBanner(null);
    setColumns((prev) =>
      prev.map((c) => (c.id === columnId ? { ...c, position: newPos } : c))
    );
    try {
      const res = await fetch(`/api/columns/${encodeURIComponent(columnId)}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ position: newPos }),
      });
      const data = (await res.json()) as { column?: Column; error?: string };
      if (!res.ok || !data.column) {
        setColumns(rollbackCols);
        setErrorBanner(data.error ?? 'Không thể di chuyển vị trí danh sách.');
        return;
      }
      setColumns((prev) => prev.map((c) => (c.id === columnId ? data.column! : c)));
      broadcastProjectSync(project.id);
    } catch {
      setColumns(rollbackCols);
      setErrorBanner('Mất kết nối khi đổi thứ tự danh sách.');
    }
  };

  const handleUpdateWipLimit = async (columnId: string, wipLimit: number | null) => {
    setErrorBanner(null);
    const res = await fetch(`/api/columns/${encodeURIComponent(columnId)}`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ wipLimit }),
    });
    const data = (await res.json()) as { column?: Column; error?: string };
    if (!res.ok || !data.column) {
      setErrorBanner(data.error ?? 'Không thể cập nhật giới hạn WIP.');
      return;
    }
    setColumns((prev) => prev.map((c) => (c.id === columnId ? data.column! : c)));
    broadcastProjectSync(project.id);
  };

  const handleQuickCompleteTask = (task: Task) => {
    const doneCol = [...columns]
      .sort((a, b) => a.position - b.position)
      .find((c) => DONE_REGEX.test(c.title));
    if (!doneCol || task.columnId === doneCol.id) return;
    const rollback = tasks;
    const maxPos = tasks
      .filter((t) => t.columnId === doneCol.id)
      .reduce((acc, t) => Math.max(acc, t.position), 0);
    const nextPos = maxPos + 1000;
    setTasks((prev) =>
      prev.map((t) =>
        t.id === task.id ? { ...t, columnId: doneCol.id, position: nextPos } : t
      )
    );
    void handlePersistMoveTask(task.id, doneCol.id, nextPos, rollback);
  };

  const handleQuickArchiveTask = async (task: Task) => {
    setErrorBanner(null);
    const res = await fetch(`/api/tasks/${encodeURIComponent(task.id)}/archive`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ isArchived: true }),
    });
    const data = (await res.json()) as { task?: Task; error?: string };
    if (!res.ok || !data.task) {
      setErrorBanner(data.error ?? 'Không thể lưu trữ thẻ.');
      return;
    }
    upsertTask({ ...data.task, isArchived: true });
    broadcastProjectSync(project.id);
  };

  return (
    <div className="min-h-screen bg-[var(--color-paper)]">
      <ProjectHeader
        project={project}
        currentUser={currentUser}
        myRole={myRole}
        members={members}
        archivedCount={archivedTasks.length}
        activeView={view}
        filters={filters}
        onFiltersChange={setFilters}
        onOpenMembers={() => setMembersOpen(true)}
        onOpenArchive={() => setArchiveOpen(true)}
        onOpenActivity={() => setActivityOpen(true)}
        onOpenSettings={() => setSettingsOpen(true)}
        onOpenCreateTask={() => setCreateTaskOpen(true)}
        realtimeStatus={realtimeStatus}
      />

      {errorBanner && (
        <div className="mx-auto max-w-[1440px] px-4 sm:px-8 pt-4">
          <div
            role="alert"
            className="flex items-center justify-between gap-4 rounded-[3px] border border-[var(--color-danger)] bg-[var(--color-danger)]/10 px-4 py-2.5 text-sm text-[var(--color-ink)]"
          >
            <span>{errorBanner}</span>
            <button
              type="button"
              onClick={() => setErrorBanner(null)}
              aria-label="Đóng cảnh báo"
              className="rounded-[2px] p-1 text-[var(--color-muted)] hover:text-[var(--color-ink)]"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
        </div>
      )}

      <main>
        {view === 'board' ? (
          <KanbanBoard
            columns={columns}
            allTasks={tasks}
            filteredTasks={filteredTasks}
            myRole={myRole}
            onSelectTask={openTaskModal}
            onOptimisticTasksChange={setTasks}
            onPersistMoveTask={handlePersistMoveTask}
            onQuickCreateTask={handleQuickCreateTask}
            onCreateColumn={handleCreateColumn}
            onRenameColumn={handleRenameColumn}
            onRequestDeleteColumn={(col) => setDeleteColTarget(col)}
            onMoveColumn={handleMoveColumn}
            onUpdateWipLimit={handleUpdateWipLimit}
            onQuickCompleteTask={handleQuickCompleteTask}
            onQuickArchiveTask={(t) => void handleQuickArchiveTask(t)}
          />
        ) : view === 'table' ? (
          <TaskTableView
            projectName={project.name}
            columns={columns}
            allTasks={tasks}
            filteredTasks={filteredTasks}
            onSelectTask={openTaskModal}
            onOptimisticTasksChange={setTasks}
            onPersistMoveTask={handlePersistMoveTask}
          />
        ) : (
          <CalendarView
            columns={columns}
            filteredTasks={filteredTasks}
            onSelectTask={openTaskModal}
          />
        )}
      </main>

      <CreateTaskModal
        open={createTaskOpen}
        projectId={project.id}
        columns={columns}
        members={members}
        onClose={closeCreateTask}
        onCreated={(task) => {
          upsertTask(task);
          broadcastProjectSync(project.id);
        }}
      />

      <CardDetailModal
        task={selectedTask}
        columns={columns}
        allTasks={tasks}
        members={members}
        currentUser={currentUser}
        myRole={myRole}
        onClose={closeTaskModal}
        onTaskUpdated={(task) => {
          upsertTask(task);
          broadcastProjectSync(project.id);
        }}
        onTaskDuplicated={(clonedTask) => {
          upsertTask(clonedTask);
          setSelectedTaskId(clonedTask.id);
          broadcastProjectSync(project.id);
        }}
        onTaskArchived={(archivedTask) => {
          upsertTask({ ...archivedTask, isArchived: true });
          closeTaskModal();
          broadcastProjectSync(project.id);
        }}
        onTaskDeleted={(taskId) => {
          setTasks((prev) => prev.filter((t) => t.id !== taskId));
          setArchivedTasks((prev) => prev.filter((t) => t.id !== taskId));
          closeTaskModal();
          broadcastProjectSync(project.id);
        }}
      />

      <MembersModal
        open={membersOpen}
        projectId={project.id}
        members={members}
        currentUser={currentUser}
        myRole={myRole}
        onClose={closeMembers}
        onMembersChanged={(nextMembers) => {
          setMembers(nextMembers);
          broadcastProjectSync(project.id);
        }}
      />

      <ArchiveDrawer
        open={archiveOpen}
        archivedTasks={archivedTasks}
        columns={columns}
        myRole={myRole}
        onClose={closeArchive}
        onRestored={(restoredTask) => {
          upsertTask({ ...restoredTask, isArchived: false });
          broadcastProjectSync(project.id);
        }}
        onDeleted={(taskId) => {
          setArchivedTasks((prev) => prev.filter((t) => t.id !== taskId));
          setTasks((prev) => prev.filter((t) => t.id !== taskId));
          broadcastProjectSync(project.id);
        }}
      />

      <ActivityDrawer
        open={activityOpen}
        activities={activities}
        onClose={closeActivity}
      />

      <ProjectSettingsModal
        open={settingsOpen}
        project={project}
        onClose={() => setSettingsOpen(false)}
        onUpdated={(nextProject) => {
          setProject(nextProject);
          broadcastProjectSync(project.id);
        }}
      />

      <ConfirmDialog
        open={Boolean(deleteColTarget)}
        title="Xác nhận xóa danh sách"
        description={`Xóa danh sách “${deleteColTarget?.title ?? ''}” sẽ xóa toàn bộ thẻ công việc nằm trong danh sách này. Bạn có chắc muốn tiếp tục?`}
        confirmLabel="Xóa danh sách"
        busy={deletingCol}
        onConfirm={() => void handleConfirmDeleteColumn()}
        onCancel={() => setDeleteColTarget(null)}
      />
    </div>
  );
}
