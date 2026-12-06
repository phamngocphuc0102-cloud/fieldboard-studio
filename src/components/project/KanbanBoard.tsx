'use client';

import { useMemo, useRef, useState, type FormEvent } from 'react';
import {
  DndContext,
  DragOverlay,
  KeyboardSensor,
  PointerSensor,
  closestCorners,
  useSensor,
  useSensors,
  type DragCancelEvent,
  type DragEndEvent,
  type DragOverEvent,
  type DragStartEvent,
} from '@dnd-kit/core';
import { arrayMove, sortableKeyboardCoordinates } from '@dnd-kit/sortable';
import { Plus } from 'lucide-react';
import type { Column, ProjectRole, Task } from '@/lib/types';
import { KanbanColumn, colDroppableId } from './KanbanColumn';
import { TaskCard } from './TaskCard';

const DONE_REGEX = /hoàn thành|hoàn tất|done|xong|completed/i;

interface KanbanBoardProps {
  columns: Column[];
  allTasks: Task[];
  filteredTasks: Task[];
  myRole: ProjectRole;
  onSelectTask: (task: Task) => void;
  onOptimisticTasksChange: (nextTasks: Task[]) => void;
  onPersistMoveTask: (
    taskId: string,
    columnId: string,
    position: number,
    rollbackTasks: Task[]
  ) => Promise<void>;
  onQuickCreateTask: (columnId: string, title: string) => Promise<void>;
  onCreateColumn: (title: string) => Promise<void>;
  onRenameColumn: (columnId: string, title: string) => Promise<void>;
  onRequestDeleteColumn: (column: Column) => void;
  onMoveColumn?: (columnId: string, direction: 'left' | 'right') => Promise<void>;
  onUpdateWipLimit?: (columnId: string, wipLimit: number | null) => Promise<void>;
  onQuickCompleteTask?: (task: Task) => void;
  onQuickArchiveTask?: (task: Task) => void;
}

export function KanbanBoard({
  columns,
  allTasks,
  filteredTasks,
  myRole,
  onSelectTask,
  onOptimisticTasksChange,
  onPersistMoveTask,
  onQuickCreateTask,
  onCreateColumn,
  onRenameColumn,
  onRequestDeleteColumn,
  onMoveColumn,
  onUpdateWipLimit,
  onQuickCompleteTask,
  onQuickArchiveTask,
}: KanbanBoardProps) {
  const [activeTaskId, setActiveTaskId] = useState<string | null>(null);
  const snapshotRef = useRef<Task[] | null>(null);

  const [addingColumn, setAddingColumn] = useState(false);
  const [newColTitle, setNewColTitle] = useState('');
  const [creatingCol, setCreatingCol] = useState(false);

  const sensors = useSensors(
    useSensor(PointerSensor, {
      activationConstraint: { distance: 6 },
    }),
    useSensor(KeyboardSensor, {
      coordinateGetter: sortableKeyboardCoordinates,
    })
  );

  const sortedColumns = useMemo(
    () => [...columns].sort((a, b) => a.position - b.position),
    [columns]
  );

  const doneColumnId = useMemo(
    () => sortedColumns.find((c) => DONE_REGEX.test(c.title))?.id ?? null,
    [sortedColumns]
  );

  const visibleTaskIds = useMemo(
    () => new Set(filteredTasks.map((t) => t.id)),
    [filteredTasks]
  );

  const tasksByColumn = useMemo(() => {
    const map = new Map<string, Task[]>();
    for (const col of sortedColumns) {
      map.set(col.id, []);
    }
    const sortedAll = [...allTasks].sort((a, b) => a.position - b.position);
    for (const t of sortedAll) {
      if (!visibleTaskIds.has(t.id) && t.id !== activeTaskId) continue;
      const list = map.get(t.columnId);
      if (list) list.push(t);
    }
    return map;
  }, [allTasks, sortedColumns, visibleTaskIds, activeTaskId]);

  const activeTask = useMemo(
    () => (activeTaskId ? allTasks.find((t) => t.id === activeTaskId) ?? null : null),
    [activeTaskId, allTasks]
  );

  const resolveColumnIdFromOver = (overId: string): string | null => {
    if (overId.startsWith('col:')) {
      return overId.slice(4);
    }
    const targetTask = allTasks.find((t) => t.id === overId);
    return targetTask?.columnId ?? null;
  };

  const handleDragStart = (event: DragStartEvent) => {
    const id = String(event.active.id);
    snapshotRef.current = allTasks;
    setActiveTaskId(id);
  };

  const handleDragOver = (event: DragOverEvent) => {
    const { active, over } = event;
    if (!over) return;

    const activeId = String(active.id);
    const overId = String(over.id);
    if (activeId === overId) return;

    const movingTask = allTasks.find((t) => t.id === activeId);
    if (!movingTask) return;

    const targetColumnId = resolveColumnIdFromOver(overId);
    if (!targetColumnId || movingTask.columnId === targetColumnId) return;

    // Move optimistically into target column so user sees live Trello slot
    const targetColTasks = allTasks
      .filter((t) => t.columnId === targetColumnId && t.id !== activeId)
      .sort((a, b) => a.position - b.position);

    let insertIndex = targetColTasks.length;
    if (!overId.startsWith('col:')) {
      const overIdx = targetColTasks.findIndex((t) => t.id === overId);
      if (overIdx >= 0) insertIndex = overIdx;
    }

    const prev = insertIndex > 0 ? targetColTasks[insertIndex - 1] : undefined;
    const next =
      insertIndex < targetColTasks.length ? targetColTasks[insertIndex] : undefined;

    let tempPos = 1000;
    if (prev && next) {
      tempPos = (prev.position + next.position) / 2;
    } else if (prev) {
      tempPos = prev.position + 1000;
    } else if (next) {
      tempPos = next.position > 1 ? next.position / 2 : next.position - 1000;
    }

    const updated = allTasks.map((t) =>
      t.id === activeId ? { ...t, columnId: targetColumnId, position: tempPos } : t
    );
    onOptimisticTasksChange(updated);
  };

  const handleDragCancel = (_event: DragCancelEvent) => {
    if (snapshotRef.current) {
      onOptimisticTasksChange(snapshotRef.current);
    }
    snapshotRef.current = null;
    setActiveTaskId(null);
  };

  const handleDragEnd = (event: DragEndEvent) => {
    const { active, over } = event;
    const rollback = snapshotRef.current ?? allTasks;
    snapshotRef.current = null;
    setActiveTaskId(null);

    if (!over) {
      onOptimisticTasksChange(rollback);
      return;
    }

    const activeId = String(active.id);
    const overId = String(over.id);

    const currentTask = allTasks.find((t) => t.id === activeId);
    if (!currentTask) return;

    const targetColumnId = resolveColumnIdFromOver(overId) ?? currentTask.columnId;
    const colTasks = allTasks
      .filter((t) => t.columnId === targetColumnId)
      .sort((a, b) => a.position - b.position);

    const oldIndex = colTasks.findIndex((t) => t.id === activeId);
    let newIndex = colTasks.length - 1;

    if (!overId.startsWith('col:')) {
      const overIdx = colTasks.findIndex((t) => t.id === overId);
      if (overIdx >= 0) {
        newIndex = overIdx;
      }
    }

    const reordered =
      oldIndex >= 0 && newIndex >= 0 && oldIndex !== newIndex
        ? arrayMove(colTasks, oldIndex, newIndex)
        : colTasks;

    const finalIdx = reordered.findIndex((t) => t.id === activeId);
    const prev = finalIdx > 0 ? reordered[finalIdx - 1] : undefined;
    const next = finalIdx < reordered.length - 1 ? reordered[finalIdx + 1] : undefined;

    let newPosition = 1000;
    if (prev && next) {
      newPosition = (prev.position + next.position) / 2;
    } else if (prev) {
      newPosition = prev.position + 1000;
    } else if (next) {
      newPosition = next.position > 1 ? next.position / 2 : next.position - 1000;
    }

    const origTask = rollback.find((t) => t.id === activeId);
    if (
      origTask &&
      origTask.columnId === targetColumnId &&
      Math.abs(origTask.position - newPosition) < 1e-6 &&
      oldIndex === newIndex
    ) {
      return;
    }

    const nextTasks = allTasks.map((t) =>
      t.id === activeId ? { ...t, columnId: targetColumnId, position: newPosition } : t
    );
    onOptimisticTasksChange(nextTasks);
    void onPersistMoveTask(activeId, targetColumnId, newPosition, rollback);
  };

  const handleAddColumn = async (e: FormEvent) => {
    e.preventDefault();
    const trimmed = newColTitle.trim();
    if (!trimmed) return;
    setCreatingCol(true);
    try {
      await onCreateColumn(trimmed);
      setNewColTitle('');
      setAddingColumn(false);
    } finally {
      setCreatingCol(false);
    }
  };

  return (
    <div className="mx-auto max-w-[1440px] px-4 sm:px-8 py-6">
      <DndContext
        sensors={sensors}
        collisionDetection={closestCorners}
        onDragStart={handleDragStart}
        onDragOver={handleDragOver}
        onDragEnd={handleDragEnd}
        onDragCancel={handleDragCancel}
      >
        <div className="flex items-start gap-4 overflow-x-auto pb-4">
          {sortedColumns.map((col, idx) => (
            <KanbanColumn
              key={col.id}
              column={col}
              columnIndex={idx}
              totalColumns={sortedColumns.length}
              tasks={tasksByColumn.get(col.id) ?? []}
              myRole={myRole}
              isDoneColumn={DONE_REGEX.test(col.title)}
              doneColumnId={doneColumnId}
              onSelectTask={onSelectTask}
              onQuickCreateTask={onQuickCreateTask}
              onRenameColumn={onRenameColumn}
              onRequestDeleteColumn={onRequestDeleteColumn}
              onMoveColumn={onMoveColumn}
              onUpdateWipLimit={onUpdateWipLimit}
              onQuickCompleteTask={onQuickCompleteTask}
              onQuickArchiveTask={onQuickArchiveTask}
            />
          ))}

          {myRole === 'leader' && (
            <div className="w-[240px] shrink-0">
              {addingColumn ? (
                <form
                  onSubmit={handleAddColumn}
                  className="rounded-[3px] border border-[var(--color-ink)] bg-[var(--color-paper-hi)] p-3 space-y-2.5"
                >
                  <label
                    htmlFor="new-column-title"
                    className="block text-xs font-medium text-[var(--color-muted)]"
                  >
                    Tên danh sách mới
                  </label>
                  <div className="crop-field">
                    <input
                      id="new-column-title"
                      type="text"
                      required
                      autoFocus
                      value={newColTitle}
                      onChange={(e) => setNewColTitle(e.target.value)}
                      placeholder="Ví dụ: Đang kiểm thử"
                      className="studio-input min-h-[36px] py-1 text-xs"
                    />
                  </div>
                  <div className="flex items-center gap-2">
                    <button
                      type="submit"
                      disabled={creatingCol}
                      className="studio-btn-primary min-h-[34px] px-3 text-xs"
                    >
                      {creatingCol ? 'Đang tạo...' : 'Tạo danh sách'}
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setAddingColumn(false);
                        setNewColTitle('');
                      }}
                      className="studio-btn min-h-[34px] px-2.5 text-xs"
                    >
                      Hủy
                    </button>
                  </div>
                </form>
              ) : (
                <button
                  type="button"
                  onClick={() => setAddingColumn(true)}
                  className="flex w-full min-h-[44px] items-center justify-start gap-2 rounded-[3px] border border-dashed border-[var(--color-muted)] bg-[var(--color-paper-hi)]/75 px-3.5 py-3 text-xs font-medium text-[var(--color-ink)] hover:border-[var(--color-ink)] hover:bg-[var(--color-paper-hi)] transition-colors whitespace-nowrap"
                >
                  <Plus className="h-4 w-4 shrink-0" />
                  <span>Thêm danh sách khác</span>
                </button>
              )}
            </div>
          )}
        </div>

        <DragOverlay>
          {activeTask ? (
            <div className="w-[290px] rotate-[1deg]">
              <TaskCard
                task={activeTask}
                isDoneColumn={false}
                onSelect={() => {}}
                isOverlay
              />
            </div>
          ) : null}
        </DragOverlay>
      </DndContext>
    </div>
  );
}

export { colDroppableId };
