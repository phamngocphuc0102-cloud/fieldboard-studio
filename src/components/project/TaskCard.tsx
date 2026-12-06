'use client';

import { useSortable } from '@dnd-kit/sortable';
import { CSS } from '@dnd-kit/utilities';
import { Archive, Calendar, CheckCircle2, CheckSquare, MessageSquare, Paperclip } from 'lucide-react';
import type { Task } from '@/lib/types';
import { AvatarStack } from '@/components/studio/UserAvatar';
import {
  PRIORITY_META,
  formatShortDate,
  getDueStatus,
} from '@/components/studio/StudioFormatting';

interface TaskCardProps {
  task: Task;
  isDoneColumn: boolean;
  onSelect: (task: Task) => void;
  isOverlay?: boolean;
  canQuickComplete?: boolean;
  onQuickComplete?: (task: Task) => void;
  onQuickArchive?: (task: Task) => void;
}

export function TaskCard({
  task,
  isDoneColumn,
  onSelect,
  isOverlay = false,
  canQuickComplete = false,
  onQuickComplete,
  onQuickArchive,
}: TaskCardProps) {
  const {
    attributes,
    listeners,
    setNodeRef,
    transform,
    transition,
    isDragging,
  } = useSortable({
    id: task.id,
    data: { type: 'task', task },
    disabled: isOverlay,
  });

  const style = isOverlay
    ? undefined
    : {
        transform: CSS.Transform.toString(transform),
        transition,
      };

  const priorityMeta = PRIORITY_META[task.priority];
  const dueStatus = getDueStatus(task.dueDate, isDoneColumn);
  const checklistTotal = task.checklists.length;
  const checklistDone = task.checklists.filter((c) => c.isDone).length;
  const checklistPct =
    checklistTotal > 0 ? Math.round((checklistDone / checklistTotal) * 100) : 0;
  const attachmentCount = task.attachments?.length ?? 0;

  const delegatorName = task.assignees.find((a) => a.assignedByName)?.assignedByName;

  return (
    <article
      ref={isOverlay ? undefined : setNodeRef}
      style={style}
      {...(isOverlay ? {} : attributes)}
      {...(isOverlay ? {} : listeners)}
      onClick={() => {
        if (!isOverlay) onSelect(task);
      }}
      onKeyDown={(e) => {
        if (!isOverlay && (e.key === 'Enter' || e.key === ' ')) {
          e.preventDefault();
          onSelect(task);
        }
      }}
      className={`group rounded-[3px] border bg-[var(--color-paper-hi)] text-left select-none cursor-pointer transition-colors ${
        isOverlay
          ? 'border-[var(--color-ink)] shadow-[var(--shadow-sheet)]'
          : isDragging
          ? 'opacity-40 border-[var(--color-ink)]'
          : 'border-[var(--color-rule)] hover:border-[var(--color-ink)]'
      }`}
    >
      {task.cover && (
        <div className="border-b border-[var(--color-rule)] bg-[var(--color-paper)] overflow-hidden rounded-t-[2px]">
          <img
            src={task.cover}
            alt=""
            className="h-24 w-full object-cover pointer-events-none"
          />
        </div>
      )}

      <div className="p-3.5 relative">
        {!isOverlay && ((canQuickComplete && !isDoneColumn && onQuickComplete) || onQuickArchive) && (
          <div
            onPointerDown={(e) => e.stopPropagation()}
            onClick={(e) => e.stopPropagation()}
            className="absolute right-2.5 top-2.5 z-10 flex items-center gap-1 rounded-[3px] border border-[var(--color-rule)] bg-[var(--color-paper-hi)]/95 px-1 py-0.5 opacity-0 group-hover:opacity-100 focus-within:opacity-100 transition-opacity"
          >
            {canQuickComplete && !isDoneColumn && onQuickComplete && (
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  onQuickComplete(task);
                }}
                title="Đánh dấu hoàn thành"
                aria-label={`Hoàn thành nhanh ${task.title}`}
                className="rounded-[2px] p-1 text-[var(--color-muted)] hover:bg-[var(--color-paper-2)] hover:text-[var(--color-ink)]"
              >
                <CheckCircle2 className="h-3.5 w-3.5" />
              </button>
            )}
            {onQuickArchive && (
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  onQuickArchive(task);
                }}
                title="Lưu trữ thẻ nhanh"
                aria-label={`Lưu trữ nhanh ${task.title}`}
                className="rounded-[2px] p-1 text-[var(--color-muted)] hover:bg-[var(--color-paper-2)] hover:text-[var(--color-ink)]"
              >
                <Archive className="h-3.5 w-3.5" />
              </button>
            )}
          </div>
        )}

        <div className="flex flex-wrap items-center gap-1.5 mb-2">
          <span
            className={`inline-flex items-center rounded-[3px] border px-1.5 py-0.5 text-[11px] font-medium ${priorityMeta.borderClass} ${priorityMeta.bgClass} ${priorityMeta.textClass}`}
          >
            {priorityMeta.label}
          </span>
          {task.labels.slice(0, 3).map((label) => (
            <span
              key={label}
              className="inline-flex items-center rounded-[3px] border border-[var(--color-rule)] bg-[var(--color-paper-2)] px-1.5 py-0.5 text-[11px] font-medium text-[var(--color-ink-2)]"
            >
              {label}
            </span>
          ))}
          {task.labels.length > 3 && (
            <span className="text-[11px] text-[var(--color-muted)] tabular-nums">
              +{task.labels.length - 3}
            </span>
          )}
        </div>

        <h4 className="font-body text-sm font-medium leading-snug text-[var(--color-ink)]">
          {task.title}
        </h4>

        {delegatorName && (
          <p className="mt-1 text-[11px] text-[var(--color-muted)]">
            Giao bởi {delegatorName}
          </p>
        )}

        {checklistTotal > 0 && (
          <div className="mt-2.5">
            <div className="h-[1px] w-full bg-[var(--color-rule)]">
              <div
                className="h-full bg-[var(--color-accent)]"
                style={{ width: `${checklistPct}%` }}
              />
            </div>
          </div>
        )}

        <div className="mt-3 flex items-center justify-between gap-2">
          <div className="flex flex-wrap items-center gap-2 text-[11px] text-[var(--color-muted)] tabular-nums">
            {task.dueDate && (
              <span
                className={`inline-flex items-center gap-1 rounded-[3px] border px-1.5 py-0.5 ${
                  dueStatus === 'overdue'
                    ? 'border-[var(--color-danger)] bg-[var(--color-danger)]/10 text-[var(--color-ink)] font-medium'
                    : dueStatus === 'soon'
                    ? 'border-[var(--color-accent)] bg-[var(--color-accent)]/15 text-[var(--color-ink)] font-medium'
                    : 'border-[var(--color-rule)] bg-[var(--color-paper)] text-[var(--color-muted)]'
                }`}
              >
                <Calendar className="h-3 w-3" />
                <span>{formatShortDate(task.dueDate)}</span>
              </span>
            )}

            {checklistTotal > 0 && (
              <span className="inline-flex items-center gap-1">
                <CheckSquare className="h-3 w-3" />
                <span>
                  {checklistDone}/{checklistTotal}
                </span>
              </span>
            )}

            {task.comments.length > 0 && (
              <span className="inline-flex items-center gap-1">
                <MessageSquare className="h-3 w-3" />
                <span>{task.comments.length}</span>
              </span>
            )}

            {attachmentCount > 0 && (
              <span
                className="inline-flex items-center gap-1"
                title={`${attachmentCount} tệp đính kèm`}
              >
                <Paperclip className="h-3 w-3" />
                <span>{attachmentCount}</span>
              </span>
            )}
          </div>

          <AvatarStack users={task.assignees.map((a) => a.user)} max={3} size="xs" />
        </div>
      </div>
    </article>
  );
}
