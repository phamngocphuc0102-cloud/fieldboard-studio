'use client';

import { useMemo, useState } from 'react';
import { ArrowDown, ArrowUp, ArrowUpDown, Calendar, CheckSquare, Download } from 'lucide-react';
import type { Column, Task } from '@/lib/types';
import { AvatarStack } from '@/components/studio/UserAvatar';
import {
  PRIORITY_META,
  formatShortDate,
  getDueStatus,
} from '@/components/studio/StudioFormatting';

const DONE_REGEX = /hoàn thành|hoàn tất|done|xong|completed/i;

type SortField = 'title' | 'column' | 'priority' | 'dueDate';
type SortDir = 'asc' | 'desc';

const PRIORITY_WEIGHT: Record<Task['priority'], number> = {
  low: 1,
  medium: 2,
  high: 3,
  urgent: 4,
};

interface TaskTableViewProps {
  projectName?: string;
  columns: Column[];
  allTasks: Task[];
  filteredTasks: Task[];
  onSelectTask: (task: Task) => void;
  onOptimisticTasksChange: (nextTasks: Task[]) => void;
  onPersistMoveTask: (
    taskId: string,
    columnId: string,
    position: number,
    rollbackTasks: Task[]
  ) => Promise<void>;
}

function escapeCsvCell(val: string): string {
  const str = val.replace(/\r?\n/g, ' ');
  if (/[",]/.test(str)) {
    return `"${str.replace(/"/g, '""')}"`;
  }
  return str;
}

export function TaskTableView({
  projectName = 'fieldboard',
  columns,
  allTasks,
  filteredTasks,
  onSelectTask,
  onOptimisticTasksChange,
  onPersistMoveTask,
}: TaskTableViewProps) {
  const [sortField, setSortField] = useState<SortField>('column');
  const [sortDir, setSortDir] = useState<SortDir>('asc');

  const sortedColumns = useMemo(
    () => [...columns].sort((a, b) => a.position - b.position),
    [columns]
  );

  const columnMap = useMemo(() => {
    const map = new Map<string, Column>();
    for (const c of sortedColumns) {
      map.set(c.id, c);
    }
    return map;
  }, [sortedColumns]);

  const toggleSort = (field: SortField) => {
    if (sortField === field) {
      setSortDir((d) => (d === 'asc' ? 'desc' : 'asc'));
    } else {
      setSortField(field);
      setSortDir('asc');
    }
  };

  const sortedTasks = useMemo(() => {
    const list = [...filteredTasks];
    list.sort((a, b) => {
      let cmp = 0;
      if (sortField === 'title') {
        cmp = a.title.localeCompare(b.title, 'vi');
      } else if (sortField === 'column') {
        const ca = columnMap.get(a.columnId)?.position ?? 0;
        const cb = columnMap.get(b.columnId)?.position ?? 0;
        cmp = ca - cb || a.position - b.position;
      } else if (sortField === 'priority') {
        cmp = PRIORITY_WEIGHT[a.priority] - PRIORITY_WEIGHT[b.priority];
      } else if (sortField === 'dueDate') {
        const da = a.dueDate ? new Date(a.dueDate).getTime() : Number.MAX_SAFE_INTEGER;
        const db = b.dueDate ? new Date(b.dueDate).getTime() : Number.MAX_SAFE_INTEGER;
        cmp = da - db;
      }
      return sortDir === 'asc' ? cmp : -cmp;
    });
    return list;
  }, [filteredTasks, sortField, sortDir, columnMap]);

  const handleInlineStatusChange = (task: Task, targetColumnId: string) => {
    if (targetColumnId === task.columnId) return;
    const rollback = allTasks;
    const targetColTasks = allTasks.filter((t) => t.columnId === targetColumnId);
    const maxPos = targetColTasks.reduce((acc, t) => Math.max(acc, t.position), 0);
    const nextPos = maxPos + 1000;

    const nextTasks = allTasks.map((t) =>
      t.id === task.id ? { ...t, columnId: targetColumnId, position: nextPos } : t
    );
    onOptimisticTasksChange(nextTasks);
    void onPersistMoveTask(task.id, targetColumnId, nextPos, rollback);
  };

  const renderSortIcon = (field: SortField) => {
    if (sortField !== field) {
      return <ArrowUpDown className="h-3.5 w-3.5 text-[var(--color-muted)]" />;
    }
    return sortDir === 'asc' ? (
      <ArrowUp className="h-3.5 w-3.5 text-[var(--color-accent)]" />
    ) : (
      <ArrowDown className="h-3.5 w-3.5 text-[var(--color-accent)]" />
    );
  };

  const handleExportCsv = () => {
    const header = [
      'Tiêu đề',
      'Trạng thái',
      'Ưu tiên',
      'Nhãn',
      'Người phụ trách',
      'Người giao',
      'Checklist',
      'Hạn chót',
    ];
    const lines = [header.map(escapeCsvCell).join(',')];
    for (const task of sortedTasks) {
      const col = columnMap.get(task.columnId);
      const priorityLabel = PRIORITY_META[task.priority].label;
      const assignees = task.assignees.map((a) => a.user.fullName).join('; ');
      const delegators = Array.from(
        new Set(task.assignees.map((a) => a.assignedByName).filter(Boolean))
      ).join('; ');
      const checklistDone = task.checklists.filter((c) => c.isDone).length;
      const checklistStr =
        task.checklists.length > 0 ? `${checklistDone}/${task.checklists.length}` : '';
      const dueStr = task.dueDate ? formatShortDate(task.dueDate) : '';
      lines.push(
        [
          task.title,
          col?.title ?? '',
          priorityLabel,
          task.labels.join('; '),
          assignees,
          delegators,
          checklistStr,
          dueStr,
        ]
          .map((c) => escapeCsvCell(String(c)))
          .join(',')
      );
    }
    const bom = '\uFEFF';
    const blob = new Blob([bom + lines.join('\r\n')], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const slug =
      projectName
        .toLowerCase()
        .replace(/[^a-z0-9]+/gi, '-')
        .replace(/^-|-$/g, '') || 'fieldboard';
    const a = document.createElement('a');
    a.href = url;
    a.download = `${slug}-tasks.csv`;
    a.click();
    URL.revokeObjectURL(url);
  };

  return (
    <div className="mx-auto max-w-[1440px] px-4 sm:px-8 py-6 space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <span className="text-xs font-medium text-[var(--color-muted)] tabular-nums">
          Hiển thị {sortedTasks.length} công việc
        </span>
        <button
          type="button"
          onClick={handleExportCsv}
          disabled={sortedTasks.length === 0}
          className="studio-btn min-h-[34px] px-3 text-xs disabled:opacity-50"
        >
          <Download className="h-3.5 w-3.5" />
          <span>Xuất CSV</span>
        </button>
      </div>

      <div className="overflow-x-auto rounded-[3px] border border-[var(--color-ink)] bg-[var(--color-paper-hi)]">
        <table className="w-full border-collapse text-left font-body text-sm">
          <thead>
            <tr className="border-b border-[var(--color-ink)] bg-[var(--color-paper-2)] text-[13px] font-medium text-[var(--color-muted)]">
              <th className="py-3 pl-4 pr-3">
                <button
                  type="button"
                  onClick={() => toggleSort('title')}
                  className="inline-flex items-center gap-1.5 hover:text-[var(--color-ink)]"
                >
                  <span>Công việc</span>
                  {renderSortIcon('title')}
                </button>
              </th>
              <th className="py-3 px-3">
                <button
                  type="button"
                  onClick={() => toggleSort('column')}
                  className="inline-flex items-center gap-1.5 hover:text-[var(--color-ink)]"
                >
                  <span>Trạng thái</span>
                  {renderSortIcon('column')}
                </button>
              </th>
              <th className="py-3 px-3">
                <button
                  type="button"
                  onClick={() => toggleSort('priority')}
                  className="inline-flex items-center gap-1.5 hover:text-[var(--color-ink)]"
                >
                  <span>Ưu tiên</span>
                  {renderSortIcon('priority')}
                </button>
              </th>
              <th className="py-3 px-3">Người phụ trách</th>
              <th className="py-3 px-3">Người giao</th>
              <th className="py-3 px-3">Kiểm tra</th>
              <th className="py-3 pl-3 pr-4">
                <button
                  type="button"
                  onClick={() => toggleSort('dueDate')}
                  className="inline-flex items-center gap-1.5 hover:text-[var(--color-ink)]"
                >
                  <span>Hạn chót</span>
                  {renderSortIcon('dueDate')}
                </button>
              </th>
            </tr>
          </thead>

          <tbody>
            {sortedTasks.length === 0 ? (
              <tr>
                <td
                  colSpan={7}
                  className="px-4 py-10 text-center text-sm text-[var(--color-muted)]"
                >
                  Không có công việc nào khớp bộ lọc hiện tại.
                </td>
              </tr>
            ) : (
              sortedTasks.map((task) => {
                const col = columnMap.get(task.columnId);
                const isDone = col ? DONE_REGEX.test(col.title) : false;
                const priorityMeta = PRIORITY_META[task.priority];
                const dueStatus = getDueStatus(task.dueDate, isDone);
                const checklistTotal = task.checklists.length;
                const checklistDone = task.checklists.filter((c) => c.isDone).length;
                const delegatorNames = Array.from(
                  new Set(
                    task.assignees
                      .map((a) => a.assignedByName)
                      .filter((n): n is string => Boolean(n))
                  )
                );

                return (
                  <tr
                    key={task.id}
                    onClick={() => onSelectTask(task)}
                    className="border-b border-[var(--color-rule)] last:border-b-0 cursor-pointer transition-colors hover:bg-[var(--color-paper-2)]/55"
                  >
                    <td className="py-3 pl-4 pr-3 max-w-[360px]">
                      <div className="font-medium text-[var(--color-ink)]">
                        {task.title}
                      </div>
                      {task.labels.length > 0 && (
                        <div className="mt-1 flex flex-wrap gap-1">
                          {task.labels.map((lbl) => (
                            <span
                              key={lbl}
                              className="inline-flex rounded-[3px] border border-[var(--color-rule)] bg-[var(--color-paper)] px-1.5 py-0.5 text-[11px] text-[var(--color-muted)]"
                            >
                              {lbl}
                            </span>
                          ))}
                        </div>
                      )}
                    </td>

                    <td
                      className="py-3 px-3"
                      onClick={(e) => e.stopPropagation()}
                    >
                      <select
                        aria-label={`Trạng thái của ${task.title}`}
                        value={task.columnId}
                        onChange={(e) => handleInlineStatusChange(task, e.target.value)}
                        className="studio-input w-auto min-h-[32px] py-1 px-2 text-xs"
                      >
                        {sortedColumns.map((c) => (
                          <option key={c.id} value={c.id}>
                            {c.title}
                          </option>
                        ))}
                      </select>
                    </td>

                    <td className="py-3 px-3 whitespace-nowrap">
                      <span
                        className={`inline-flex items-center rounded-[3px] border px-2 py-0.5 text-xs font-medium ${priorityMeta.borderClass} ${priorityMeta.bgClass} ${priorityMeta.textClass}`}
                      >
                        {priorityMeta.label}
                      </span>
                    </td>

                    <td className="py-3 px-3">
                      {task.assignees.length > 0 ? (
                        <div className="flex items-center gap-2">
                          <AvatarStack
                            users={task.assignees.map((a) => a.user)}
                            max={3}
                            size="xs"
                          />
                          <span className="text-xs text-[var(--color-ink-2)] truncate max-w-[140px]">
                            {task.assignees.map((a) => a.user.fullName).join(', ')}
                          </span>
                        </div>
                      ) : (
                        <span className="text-xs text-[var(--color-muted)]">Chưa gán</span>
                      )}
                    </td>

                    <td className="py-3 px-3 text-xs text-[var(--color-ink-2)] whitespace-nowrap">
                      {delegatorNames.length > 0 ? delegatorNames.join(', ') : '—'}
                    </td>

                    <td className="py-3 px-3 whitespace-nowrap">
                      {checklistTotal > 0 ? (
                        <span className="inline-flex items-center gap-1.5 text-xs text-[var(--color-ink-2)] tabular-nums">
                          <CheckSquare className="h-3.5 w-3.5 text-[var(--color-accent)]" />
                          <span>
                            {checklistDone}/{checklistTotal}
                          </span>
                        </span>
                      ) : (
                        <span className="text-xs text-[var(--color-muted)]">—</span>
                      )}
                    </td>

                    <td className="py-3 pl-3 pr-4 whitespace-nowrap">
                      <span
                        className={`inline-flex items-center gap-1.5 rounded-[3px] border px-2 py-0.5 text-xs tabular-nums ${
                          dueStatus === 'overdue'
                            ? 'border-[var(--color-danger)] bg-[var(--color-danger)]/10 text-[var(--color-ink)] font-medium'
                            : dueStatus === 'soon'
                            ? 'border-[var(--color-accent)] bg-[var(--color-accent)]/15 text-[var(--color-ink)] font-medium'
                            : 'border-[var(--color-rule)] bg-[var(--color-paper)] text-[var(--color-muted)]'
                        }`}
                      >
                        <Calendar className="h-3 w-3" />
                        <span>
                          {task.dueDate
                            ? `${formatShortDate(task.dueDate)}${
                                dueStatus === 'overdue' ? ' · Quá hạn' : ''
                              }`
                            : '—'}
                        </span>
                      </span>
                    </td>
                  </tr>
                );
              })
            )}
          </tbody>
        </table>
      </div>
    </div>
  );
}
