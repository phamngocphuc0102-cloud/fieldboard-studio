'use client';

import { useState, type FormEvent } from 'react';
import { useDroppable } from '@dnd-kit/core';
import { SortableContext, verticalListSortingStrategy } from '@dnd-kit/sortable';
import { Check, Pencil, Plus, Trash2, X } from 'lucide-react';
import type { Column, ProjectRole, Task } from '@/lib/types';
import { TaskCard } from './TaskCard';

export function colDroppableId(columnId: string): string {
  return `col:${columnId}`;
}

interface KanbanColumnProps {
  column: Column;
  tasks: Task[];
  myRole: ProjectRole;
  isDoneColumn: boolean;
  onSelectTask: (task: Task) => void;
  onQuickCreateTask: (columnId: string, title: string) => Promise<void>;
  onRenameColumn: (columnId: string, title: string) => Promise<void>;
  onRequestDeleteColumn: (column: Column) => void;
}

export function KanbanColumn({
  column,
  tasks,
  myRole,
  isDoneColumn,
  onSelectTask,
  onQuickCreateTask,
  onRenameColumn,
  onRequestDeleteColumn,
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
        isOver ? 'border-[var(--color-accent)]' : 'border-[var(--color-rule)]'
      }`}
    >
      {/* Column Header */}
      <div className="flex items-center justify-between gap-2 border-b border-[var(--color-ink)] bg-[var(--color-paper-hi)] px-3.5 py-2.5 rounded-t-[2px]">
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
              <span className="rounded-[3px] border border-[var(--color-rule)] bg-[var(--color-paper)] px-1.5 py-0.5 text-[11px] font-medium text-[var(--color-muted)] tabular-nums">
                {tasks.length}
              </span>
            </div>

            {myRole === 'leader' && (
              <div className="flex items-center gap-1 shrink-0">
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
              </div>
            )}
          </>
        )}
      </div>

      {/* Cards drop zone */}
      <div
        ref={setNodeRef}
        className="flex-1 space-y-2.5 p-2.5 min-h-[120px] max-h-[calc(100vh-300px)] overflow-y-auto"
      >
        <SortableContext
          items={tasks.map((t) => t.id)}
          strategy={verticalListSortingStrategy}
        >
          {tasks.map((task) => (
            <TaskCard
              key={task.id}
              task={task}
              isDoneColumn={isDoneColumn}
              onSelect={onSelectTask}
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
