'use client';

import { useEffect, useMemo, useRef, useState, type FormEvent } from 'react';
import { useDroppable } from '@dnd-kit/core';
import { SortableContext, verticalListSortingStrategy } from '@dnd-kit/sortable';
import {
  AlertTriangle,
  ArrowLeft,
  ArrowRight,
  ArrowUpDown,
  Check,
  MoreHorizontal,
  Pencil,
  Plus,
  Trash2,
  X,
} from 'lucide-react';
import type { Column, ProjectRole, Task, TaskPriority } from '@/lib/types';
import { TaskCard } from './TaskCard';

export function colDroppableId(columnId: string): string {
  return `col:${columnId}`;
}

type ColumnSortMode = 'default' | 'priority' | 'dueDate';

const PRIORITY_RANK: Record<TaskPriority, number> = {
  urgent: 4,
  high: 3,
  medium: 2,
  low: 1,
};

interface KanbanColumnProps {
  column: Column;
  columnIndex: number;
  totalColumns: number;
  tasks: Task[];
  myRole: ProjectRole;
  isDoneColumn: boolean;
  doneColumnId?: string | null;
  onSelectTask: (task: Task) => void;
  onQuickCreateTask: (columnId: string, title: string) => Promise<void>;
  onRenameColumn: (columnId: string, title: string) => Promise<void>;
  onRequestDeleteColumn: (column: Column) => void;
  onMoveColumn?: (columnId: string, direction: 'left' | 'right') => Promise<void>;
  onUpdateWipLimit?: (columnId: string, wipLimit: number | null) => Promise<void>;
  onQuickCompleteTask?: (task: Task) => void;
  onQuickArchiveTask?: (task: Task) => void;
}

export function KanbanColumn({
  column,
  columnIndex,
  totalColumns,
  tasks,
  myRole,
  isDoneColumn,
  doneColumnId,
  onSelectTask,
  onQuickCreateTask,
  onRenameColumn,
  onRequestDeleteColumn,
  onMoveColumn,
  onUpdateWipLimit,
  onQuickCompleteTask,
  onQuickArchiveTask,
}: KanbanColumnProps) {
  const { setNodeRef, isOver } = useDroppable({
    id: colDroppableId(column.id),
    data: { type: 'column', columnId: column.id },
  });

  const [addingCard, setAddingCard] = useState(false);
  const [newTitle, setNewTitle] = useState('');
  const [submittingCard, setSubmittingCard] = useState(false);

  const [editingTitle, setEditingTitle] = useState(false);
  const [draftTitle, setDraftTitle] = useState(column.title);
  const [savingTitle, setSavingTitle] = useState(false);

  const [menuOpen, setMenuOpen] = useState(false);
  const [sortMode, setSortMode] = useState<ColumnSortMode>('default');
  const [wipDraft, setWipDraft] = useState(column.wipLimit ? String(column.wipLimit) : '');
  const [savingMenu, setSavingMenu] = useState(false);
  const menuRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    setWipDraft(column.wipLimit ? String(column.wipLimit) : '');
  }, [column.wipLimit]);

  useEffect(() => {
    if (!menuOpen) return;
    const onOutside = (e: MouseEvent) => {
      if (menuRef.current && !menuRef.current.contains(e.target as Node)) {
        setMenuOpen(false);
      }
    };
    const onEsc = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setMenuOpen(false);
    };
    window.addEventListener('mousedown', onOutside);
    window.addEventListener('keydown', onEsc);
    return () => {
      window.removeEventListener('mousedown', onOutside);
      window.removeEventListener('keydown', onEsc);
    };
  }, [menuOpen]);

  const displayTasks = useMemo(() => {
    if (sortMode === 'default') return tasks;
    const copy = [...tasks];
    if (sortMode === 'priority') {
      copy.sort(
        (a, b) =>
          PRIORITY_RANK[b.priority] - PRIORITY_RANK[a.priority] || a.position - b.position
      );
    } else if (sortMode === 'dueDate') {
      copy.sort((a, b) => {
        const da = a.dueDate ? new Date(a.dueDate).getTime() : Number.MAX_SAFE_INTEGER;
        const db = b.dueDate ? new Date(b.dueDate).getTime() : Number.MAX_SAFE_INTEGER;
        return da - db || a.position - b.position;
      });
    }
    return copy;
  }, [tasks, sortMode]);

  const isOverWip =
    typeof column.wipLimit === 'number' &&
    column.wipLimit > 0 &&
    tasks.length > column.wipLimit;

  const handleSaveWip = async (nextLimit: number | null) => {
    if (!onUpdateWipLimit) return;
    setSavingMenu(true);
    try {
      await onUpdateWipLimit(column.id, nextLimit);
      setMenuOpen(false);
    } finally {
      setSavingMenu(false);
    }
  };

  const handleCreateCard = async (e: FormEvent) => {
    e.preventDefault();
    const trimmed = newTitle.trim();
    if (!trimmed) return;
    setSubmittingCard(true);
    try {
      await onQuickCreateTask(column.id, trimmed);
      setNewTitle('');
      setAddingCard(false);
    } finally {
      setSubmittingCard(false);
    }
  };

  const handleSaveTitle = async () => {
    const trimmed = draftTitle.trim();
    if (!trimmed || trimmed === column.title) {
      setDraftTitle(column.title);
      setEditingTitle(false);
      return;
    }
    setSavingTitle(true);
    try {
      await onRenameColumn(column.id, trimmed);
      setEditingTitle(false);
    } finally {
      setSavingTitle(false);
    }
  };

  return (
    <section
      aria-label={`Danh sách ${column.title}`}
      className={`flex w-[268px] shrink-0 flex-col rounded-[3px] border bg-[var(--color-paper-2)] transition-colors ${
        isOverWip
          ? 'border-[var(--color-danger)]'
          : isOver
          ? 'border-[var(--color-accent)]'
          : 'border-[var(--color-rule)]'
      }`}
    >
      {/* Column Header */}
      <div className="relative flex items-center justify-between gap-2 border-b border-[var(--color-ink)] bg-[var(--color-paper-hi)] px-3.5 py-2.5 rounded-t-[2px]">
        {editingTitle ? (
          <div className="flex flex-1 items-center gap-1.5">
            <input
              type="text"
              value={draftTitle}
              onChange={(e) => setDraftTitle(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter') {
                  e.preventDefault();
                  void handleSaveTitle();
                } else if (e.key === 'Escape') {
                  setDraftTitle(column.title);
                  setEditingTitle(false);
                }
              }}
              autoFocus
              disabled={savingTitle}
              aria-label="Tên danh sách"
              className="studio-input min-h-[30px] py-0.5 px-2 text-xs font-medium"
            />
            <button
              type="button"
              onClick={() => void handleSaveTitle()}
              disabled={savingTitle}
              aria-label="Lưu tên danh sách"
              className="rounded-[2px] p-1 text-[var(--color-ink)] hover:bg-[var(--color-paper-2)]"
            >
              <Check className="h-3.5 w-3.5" />
            </button>
            <button
              type="button"
              onClick={() => {
                setDraftTitle(column.title);
                setEditingTitle(false);
              }}
              aria-label="Hủy đổi tên"
              className="rounded-[2px] p-1 text-[var(--color-muted)] hover:bg-[var(--color-paper-2)]"
            >
              <X className="h-3.5 w-3.5" />
            </button>
          </div>
        ) : (
          <>
            <div className="flex items-center gap-2 min-w-0">
              <h3
                onDoubleClick={() => {
                  if (myRole === 'leader') {
                    setDraftTitle(column.title);
                    setEditingTitle(true);
                  }
                }}
                className="font-body text-sm font-medium text-[var(--color-ink)] truncate"
              >
                {column.title}
              </h3>
              <span
                className={`rounded-[3px] border px-1.5 py-0.5 text-[11px] font-medium tabular-nums ${
                  isOverWip
                    ? 'border-[var(--color-danger)] bg-[var(--color-danger)]/10 text-[var(--color-ink)]'
                    : 'border-[var(--color-rule)] bg-[var(--color-paper)] text-[var(--color-muted)]'
                }`}
                title={
                  column.wipLimit
                    ? `Giới hạn WIP tối đa ${column.wipLimit} thẻ`
                    : 'Số thẻ hiện có'
                }
              >
                {column.wipLimit ? `${tasks.length}/${column.wipLimit}` : tasks.length}
              </span>
            </div>

            <div className="flex items-center gap-0.5 shrink-0" ref={menuRef}>
              {myRole === 'leader' && (
                <>
                  <button
                    type="button"
                    onClick={() => {
                      setDraftTitle(column.title);
                      setEditingTitle(true);
                    }}
                    title="Đổi tên danh sách"
                    aria-label={`Đổi tên danh sách ${column.title}`}
                    className="rounded-[2px] p-1 text-[var(--color-muted)] hover:bg-[var(--color-paper-2)] hover:text-[var(--color-ink)]"
                  >
                    <Pencil className="h-3.5 w-3.5" />
                  </button>
                  <button
                    type="button"
                    onClick={() => onRequestDeleteColumn(column)}
                    title="Xóa danh sách"
                    aria-label={`Xóa danh sách ${column.title}`}
                    className="rounded-[2px] p-1 text-[var(--color-muted)] hover:bg-[var(--color-paper-2)] hover:text-[var(--color-danger)]"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                  </button>
                </>
              )}

              <button
                type="button"
                onClick={() => setMenuOpen((o) => !o)}
                title="Tùy chọn danh sách"
                aria-label={`Tùy chọn danh sách ${column.title}`}
                aria-expanded={menuOpen}
                className="rounded-[2px] p-1 text-[var(--color-muted)] hover:bg-[var(--color-paper-2)] hover:text-[var(--color-ink)]"
              >
                <MoreHorizontal className="h-3.5 w-3.5" />
              </button>

              {menuOpen && (
                <div className="absolute right-2 top-full z-30 mt-1 w-60 rounded-[3px] border border-[var(--color-ink)] bg-[var(--color-paper-hi)] p-2 shadow-[var(--shadow-sheet)] text-xs">
                  <div className="px-1.5 py-1 text-[11px] font-medium text-[var(--color-muted)] flex items-center gap-1.5">
                    <ArrowUpDown className="h-3 w-3" />
                    <span>Sắp xếp thẻ trong cột</span>
                  </div>
                  {(
                    [
                      ['default', 'Thứ tự kéo thả (mặc định)'],
                      ['priority', 'Ưu tiên cao trước'],
                      ['dueDate', 'Hạn chót gần nhất'],
                    ] as const
                  ).map(([mode, label]) => (
                    <button
                      key={mode}
                      type="button"
                      onClick={() => {
                        setSortMode(mode);
                        setMenuOpen(false);
                      }}
                      className={`flex w-full items-center justify-between rounded-[2px] px-2 py-1.5 text-left transition-colors ${
                        sortMode === mode
                          ? 'bg-[var(--color-paper-2)] font-medium text-[var(--color-ink)]'
                          : 'text-[var(--color-ink-2)] hover:bg-[var(--color-paper)]'
                      }`}
                    >
                      <span>{label}</span>
                      {sortMode === mode && <Check className="h-3 w-3" />}
                    </button>
                  ))}

                  {myRole === 'leader' && (
                    <>
                      <div className="my-1.5 border-t border-[var(--color-rule)]" />
                      {onMoveColumn && (
                        <div className="grid grid-cols-2 gap-1 mb-1.5">
                          <button
                            type="button"
                            disabled={columnIndex === 0 || savingMenu}
                            onClick={() => {
                              setMenuOpen(false);
                              void onMoveColumn(column.id, 'left');
                            }}
                            className="inline-flex items-center justify-center gap-1 rounded-[2px] border border-[var(--color-rule)] px-2 py-1 text-[11px] text-[var(--color-ink)] hover:border-[var(--color-ink)] disabled:opacity-40"
                          >
                            <ArrowLeft className="h-3 w-3" />
                            <span>Sang trái</span>
                          </button>
                          <button
                            type="button"
                            disabled={columnIndex >= totalColumns - 1 || savingMenu}
                            onClick={() => {
                              setMenuOpen(false);
                              void onMoveColumn(column.id, 'right');
                            }}
                            className="inline-flex items-center justify-center gap-1 rounded-[2px] border border-[var(--color-rule)] px-2 py-1 text-[11px] text-[var(--color-ink)] hover:border-[var(--color-ink)] disabled:opacity-40"
                          >
                            <span>Sang phải</span>
                            <ArrowRight className="h-3 w-3" />
                          </button>
                        </div>
                      )}

                      {onUpdateWipLimit && (
                        <div className="rounded-[2px] border border-[var(--color-rule)] bg-[var(--color-paper)] p-2 space-y-1.5">
                          <label
                            htmlFor={`wip-${column.id}`}
                            className="block text-[11px] font-medium text-[var(--color-ink)]"
                          >
                            Giới hạn WIP (số thẻ tối đa)
                          </label>
                          <div className="flex items-center gap-1">
                            <input
                              id={`wip-${column.id}`}
                              type="number"
                              min={1}
                              max={99}
                              value={wipDraft}
                              onChange={(e) => setWipDraft(e.target.value)}
                              placeholder="Ví dụ: 5"
                              className="studio-input min-h-[28px] py-0.5 px-2 text-xs"
                            />
                            <button
                              type="button"
                              disabled={savingMenu}
                              onClick={() => {
                                const parsed = parseInt(wipDraft, 10);
                                void handleSaveWip(
                                  Number.isInteger(parsed) && parsed > 0 ? parsed : null
                                );
                              }}
                              className="studio-btn-primary min-h-[28px] px-2.5 text-[11px]"
                            >
                              Lưu
                            </button>
                          </div>
                          {column.wipLimit && (
                            <button
                              type="button"
                              disabled={savingMenu}
                              onClick={() => {
                                setWipDraft('');
                                void handleSaveWip(null);
                              }}
                              className="text-[11px] text-[var(--color-muted)] hover:text-[var(--color-ink)] underline"
                            >
                              Xóa giới hạn WIP
                            </button>
                          )}
                        </div>
                      )}
                    </>
                  )}
                </div>
              )}
            </div>
          </>
        )}
      </div>

      {isOverWip && (
        <div className="flex items-center gap-1.5 border-b border-[var(--color-danger)] bg-[var(--color-danger)]/10 px-3 py-1 text-[11px] font-medium text-[var(--color-ink)]">
          <AlertTriangle className="h-3.5 w-3.5 shrink-0 text-[var(--color-danger)]" />
          <span>Vượt giới hạn WIP ({tasks.length}/{column.wipLimit})</span>
        </div>
      )}

      {sortMode !== 'default' && (
        <div className="flex items-center justify-between border-b border-[var(--color-rule)] bg-[var(--color-paper)] px-3 py-1 text-[11px] text-[var(--color-muted)]">
          <span>
            Đang xếp theo {sortMode === 'priority' ? 'Ưu tiên' : 'Hạn chót'}
          </span>
          <button
            type="button"
            onClick={() => setSortMode('default')}
            className="underline hover:text-[var(--color-ink)]"
          >
            Mặc định
          </button>
        </div>
      )}

      {/* Cards drop zone */}
      <div
        ref={setNodeRef}
        className="flex-1 space-y-2.5 p-2.5 min-h-[120px] max-h-[calc(100vh-300px)] overflow-y-auto"
      >
        <SortableContext
          items={displayTasks.map((t) => t.id)}
          strategy={verticalListSortingStrategy}
        >
          {displayTasks.map((task) => (
            <TaskCard
              key={task.id}
              task={task}
              isDoneColumn={isDoneColumn}
              onSelect={onSelectTask}
              canQuickComplete={Boolean(doneColumnId && onQuickCompleteTask)}
              onQuickComplete={onQuickCompleteTask}
              onQuickArchive={onQuickArchiveTask}
            />
          ))}
        </SortableContext>

        {tasks.length === 0 && !addingCard && (
          <div className="rounded-[3px] border border-dashed border-[var(--color-rule)] px-3 py-6 text-center text-xs text-[var(--color-muted)]">
            Kéo thẻ vào đây hoặc thêm thẻ mới
          </div>
        )}
      </div>

      {/* Inline "+ Thêm thẻ" composer */}
      <div className="border-t border-[var(--color-rule)] p-2.5">
        {addingCard ? (
          <form onSubmit={handleCreateCard} className="space-y-2">
            <div className="crop-field">
              <textarea
                rows={2}
                required
                autoFocus
                value={newTitle}
                onChange={(e) => setNewTitle(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' && !e.shiftKey) {
                    e.preventDefault();
                    void handleCreateCard(e);
                  } else if (e.key === 'Escape') {
                    setAddingCard(false);
                    setNewTitle('');
                  }
                }}
                placeholder="Nhập tiêu đề công việc..."
                className="studio-input min-h-[60px] py-1.5 px-2.5 text-xs"
              />
            </div>
            <div className="flex items-center gap-2">
              <button
                type="submit"
                disabled={submittingCard}
                className="studio-btn-primary min-h-[32px] px-3 text-xs"
              >
                {submittingCard ? 'Đang thêm...' : 'Thêm thẻ'}
              </button>
              <button
                type="button"
                onClick={() => {
                  setAddingCard(false);
                  setNewTitle('');
                }}
                className="studio-btn min-h-[32px] px-2.5 text-xs"
              >
                Hủy
              </button>
            </div>
          </form>
        ) : (
          <button
            type="button"
            onClick={() => setAddingCard(true)}
            className="flex w-full items-center gap-1.5 rounded-[3px] px-2.5 py-1.5 text-xs font-medium text-[var(--color-ink-2)] hover:bg-[var(--color-paper-3)]/60 hover:text-[var(--color-ink)] transition-colors"
          >
            <Plus className="h-3.5 w-3.5" />
            <span>Thêm thẻ</span>
          </button>
        )}
      </div>
    </section>
  );
}
