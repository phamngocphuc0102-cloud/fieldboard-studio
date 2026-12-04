'use client';

import { useMemo, useState } from 'react';
import { Calendar, CheckCircle2, ChevronLeft, ChevronRight } from 'lucide-react';
import type { Column, Task } from '@/lib/types';
import { AvatarStack } from '@/components/studio/UserAvatar';
import {
  PRIORITY_META,
  toLocalDateKey,
} from '@/components/studio/StudioFormatting';

const DONE_REGEX = /hoàn thành|hoàn tất|done|xong|completed/i;
const WEEKDAYS = ['T2', 'T3', 'T4', 'T5', 'T6', 'T7', 'CN'] as const;

interface CalendarViewProps {
  columns: Column[];
  filteredTasks: Task[];
  onSelectTask: (task: Task) => void;
}

function makeDateKey(d: Date): string {
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

export function CalendarView({
  columns,
  filteredTasks,
  onSelectTask,
}: CalendarViewProps) {
  const [monthCursor, setMonthCursor] = useState<Date>(() => {
    const now = new Date();
    return new Date(now.getFullYear(), now.getMonth(), 1);
  });

  const todayKey = useMemo(() => makeDateKey(new Date()), []);

  const doneColumnIds = useMemo(
    () => new Set(columns.filter((c) => DONE_REGEX.test(c.title)).map((c) => c.id)),
    [columns]
  );
  const columnMap = useMemo(
    () => new Map(columns.map((c) => [c.id, c.title])),
    [columns]
  );

  const { tasksByDate, unscheduledTasks, scheduledCount } = useMemo(() => {
    const map = new Map<string, Task[]>();
    const noDue: Task[] = [];
    let withDue = 0;

    for (const t of filteredTasks) {
      const key = toLocalDateKey(t.dueDate);
      if (!key) {
        noDue.push(t);
        continue;
      }
      withDue += 1;
      const list = map.get(key) ?? [];
      list.push(t);
      map.set(key, list);
    }

    return {
      tasksByDate: map,
      unscheduledTasks: noDue,
      scheduledCount: withDue,
    };
  }, [filteredTasks]);

  const calendarCells = useMemo(() => {
    const year = monthCursor.getFullYear();
    const month = monthCursor.getMonth();
    const firstOfMonth = new Date(year, month, 1);
    const lastOfMonth = new Date(year, month + 1, 0);

    // Monday = 0 ... Sunday = 6
    const startOffset = (firstOfMonth.getDay() + 6) % 7;
    const totalDaysInMonth = lastOfMonth.getDate();
    const totalCells = Math.ceil((startOffset + totalDaysInMonth) / 7) * 7;

    const cells: Array<{
      date: Date;
      dateKey: string;
      inCurrentMonth: boolean;
      isToday: boolean;
    }> = [];

    for (let i = 0; i < totalCells; i++) {
      const cellDate = new Date(year, month, 1 - startOffset + i);
      const dateKey = makeDateKey(cellDate);
      cells.push({
        date: cellDate,
        dateKey,
        inCurrentMonth: cellDate.getMonth() === month,
        isToday: dateKey === todayKey,
      });
    }

    return cells;
  }, [monthCursor, todayKey]);

  const monthLabel = `Tháng ${monthCursor.getMonth() + 1}, ${monthCursor.getFullYear()}`;

  const goPrevMonth = () => {
    setMonthCursor((d) => new Date(d.getFullYear(), d.getMonth() - 1, 1));
  };

  const goNextMonth = () => {
    setMonthCursor((d) => new Date(d.getFullYear(), d.getMonth() + 1, 1));
  };

  const goToday = () => {
    const now = new Date();
    setMonthCursor(new Date(now.getFullYear(), now.getMonth(), 1));
  };

  const priorityHairlineClass = (priority: Task['priority']) => {
    switch (priority) {
      case 'urgent':
        return 'border-l-[var(--color-accent)]';
      case 'high':
        return 'border-l-[var(--color-ink)]';
      case 'medium':
        return 'border-l-[var(--color-muted)]';
      default:
        return 'border-l-[var(--color-rule)]';
    }
  };

  return (
    <div className="mx-auto max-w-[1440px] px-4 sm:px-8 py-6 space-y-8">
      {/* Month Controls Toolbar */}
      <div className="flex flex-wrap items-center justify-between gap-4 border-b border-[var(--color-ink)] pb-3.5">
        <div className="flex flex-wrap items-baseline gap-4">
          <h2 className="font-display text-2xl sm:text-3xl leading-none text-[var(--color-ink)]">
            {monthLabel}
          </h2>
          <div className="flex items-center gap-3 text-xs text-[var(--color-muted)] tabular-nums">
            <span>{scheduledCount} thẻ có hạn chót</span>
            <span aria-hidden="true">/</span>
            <span>{unscheduledTasks.length} thẻ chưa đặt hạn</span>
          </div>
        </div>

        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={goPrevMonth}
            aria-label="Tháng trước"
            className="studio-btn min-h-[34px] px-2.5 text-xs"
          >
            <ChevronLeft className="h-4 w-4" />
          </button>
          <button
            type="button"
            onClick={goToday}
            className="studio-btn min-h-[34px] px-3 text-xs"
          >
            Hôm nay
          </button>
          <button
            type="button"
            onClick={goNextMonth}
            aria-label="Tháng sau"
            className="studio-btn min-h-[34px] px-2.5 text-xs"
          >
            <ChevronRight className="h-4 w-4" />
          </button>
        </div>
      </div>

      {/* Monthly Hairline Calendar Grid */}
      <div className="overflow-x-auto rounded-[3px] border border-[var(--color-ink)] bg-[var(--color-paper-hi)]">
        <div className="min-w-[840px]">
          <div className="grid grid-cols-7 border-b border-[var(--color-ink)] bg-[var(--color-paper-2)]">
            {WEEKDAYS.map((day, idx) => (
              <div
                key={day}
                className={`px-3 py-2 text-xs font-medium text-[var(--color-muted)] ${
                  idx > 0 ? 'border-l border-[var(--color-rule)]' : ''
                }`}
              >
                {day}
              </div>
            ))}
          </div>

          <div className="grid grid-cols-7">
            {calendarCells.map((cell, idx) => {
              const dayTasks = tasksByDate.get(cell.dateKey) ?? [];
              const colIdx = idx % 7;
              const rowIdx = Math.floor(idx / 7);

              return (
                <div
                  key={cell.dateKey}
                  className={`min-h-[126px] p-2 flex flex-col ${
                    colIdx > 0 ? 'border-l border-[var(--color-rule)]' : ''
                  } ${rowIdx > 0 ? 'border-t border-[var(--color-rule)]' : ''} ${
                    cell.isToday
                      ? 'bg-[var(--color-paper)]'
                      : cell.inCurrentMonth
                      ? 'bg-[var(--color-paper-hi)]'
                      : 'bg-[var(--color-paper-2)]/55'
                  }`}
                >
                  {cell.isToday && (
                    <div className="-mx-2 -mt-2 mb-1.5 h-[2px] bg-[var(--color-accent)]" />
                  )}

                  <div className="flex items-center justify-between gap-1 mb-1.5">
                    <span
                      className={`inline-flex h-6 min-w-[24px] items-center justify-center rounded-[2px] px-1 text-xs tabular-nums ${
                        cell.isToday
                          ? 'bg-[var(--color-ink)] text-[var(--color-paper-hi)] font-medium'
                          : cell.inCurrentMonth
                          ? 'text-[var(--color-ink)] font-medium'
                          : 'text-[var(--color-muted)]'
                      }`}
                    >
                      {cell.date.getDate()}
                    </span>

                    {dayTasks.length > 0 && (
                      <span className="text-[10px] text-[var(--color-muted)] tabular-nums">
                        {dayTasks.length} thẻ
                      </span>
                    )}
                  </div>

                  <div className="space-y-1 flex-1">
                    {dayTasks.map((task) => {
                      const isDone = doneColumnIds.has(task.columnId);
                      return (
                        <button
                          key={task.id}
                          type="button"
                          onClick={() => onSelectTask(task)}
                          className={`flex w-full items-center gap-1.5 rounded-[2px] border border-[var(--color-rule)] border-l-2 bg-[var(--color-paper-hi)] px-2 py-1 text-left text-[11px] transition-colors hover:border-[var(--color-ink)] hover:bg-[var(--color-paper-2)]/70 ${priorityHairlineClass(
                            task.priority
                          )}`}
                        >
                          {isDone && (
                            <CheckCircle2 className="h-3 w-3 shrink-0 text-[var(--color-accent)]" />
                          )}
                          <span
                            className={`truncate flex-1 ${
                              isDone
                                ? 'line-through text-[var(--color-muted)]'
                                : 'text-[var(--color-ink)] font-medium'
                            }`}
                          >
                            {task.title}
                          </span>
                        </button>
                      );
                    })}
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      </div>

      {/* Unscheduled Tasks Panel */}
      <section aria-labelledby="unscheduled-heading">
        <div className="flex items-center justify-between gap-4 border-b border-[var(--color-ink)] pb-2.5">
          <div className="flex items-center gap-2">
            <Calendar className="h-4 w-4 text-[var(--color-accent)]" />
            <h3 id="unscheduled-heading" className="font-display text-xl text-[var(--color-ink)]">
              Công việc chưa đặt hạn chót ({unscheduledTasks.length})
            </h3>
          </div>
          <span className="text-xs text-[var(--color-muted)]">
            Nhấn vào thẻ để mở chi tiết và gắn ngày hoàn thành
          </span>
        </div>

        {unscheduledTasks.length === 0 ? (
          <div className="mt-4 rounded-[3px] border border-[var(--color-rule)] bg-[var(--color-paper-hi)] p-6 text-center text-sm text-[var(--color-muted)]">
            Tất cả công việc khớp bộ lọc hiện tại đều đã được gắn hạn chót.
          </div>
        ) : (
          <div className="mt-4 studio-set bg-[var(--color-paper-hi)]">
            {unscheduledTasks.map((task) => {
              const priorityMeta = PRIORITY_META[task.priority];
              const colName = columnMap.get(task.columnId) ?? 'Danh sách';
              return (
                <button
                  key={task.id}
                  type="button"
                  onClick={() => onSelectTask(task)}
                  className="flex w-full flex-wrap items-center justify-between gap-3 px-4 py-3 text-left transition-colors hover:bg-[var(--color-paper-2)]/60"
                >
                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-2 mb-1">
                      <span
                        className={`inline-flex items-center rounded-[3px] border px-2 py-0.5 text-[11px] font-medium ${priorityMeta.borderClass} ${priorityMeta.bgClass} ${priorityMeta.textClass}`}
                      >
                        {priorityMeta.label}
                      </span>
                      <span className="text-xs text-[var(--color-muted)]">{colName}</span>
                    </div>
                    <div className="text-sm font-medium text-[var(--color-ink)] truncate">
                      {task.title}
                    </div>
                  </div>

                  <AvatarStack users={task.assignees.map((a) => a.user)} max={3} size="xs" />
                </button>
              );
            })}
          </div>
        )}
      </section>
    </div>
  );
}
