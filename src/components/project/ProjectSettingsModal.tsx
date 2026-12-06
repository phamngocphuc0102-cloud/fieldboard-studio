'use client';

import { useEffect, useRef, useState, type FormEvent } from 'react';
import { Check, Settings, X } from 'lucide-react';
import type { Project } from '@/lib/types';
import { COVER_OPTIONS } from '@/components/studio/StudioFormatting';

interface ProjectSettingsModalProps {
  open: boolean;
  project: Project;
  onClose: () => void;
  onUpdated: (project: Project) => void;
}

export function ProjectSettingsModal({
  open,
  project,
  onClose,
  onUpdated,
}: ProjectSettingsModalProps) {
  const [name, setName] = useState(project.name);
  const [description, setDescription] = useState(project.description);
  const [cover, setCover] = useState<string | null>(project.cover);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const onCloseRef = useRef(onClose);
  onCloseRef.current = onClose;

  useEffect(() => {
    if (open) {
      setName(project.name);
      setDescription(project.description);
      setCover(project.cover);
      setError(null);
    }
  }, [open, project]);

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !saving) {
        onCloseRef.current();
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, saving]);

  if (!open) return null;

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    const trimmed = name.trim();
    if (!trimmed) {
      setError('Tên dự án không được để trống.');
      return;
    }
    setSaving(true);
    setError(null);
    try {
      const res = await fetch(`/api/projects/${encodeURIComponent(project.id)}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          name: trimmed,
          description: description.trim(),
          cover,
        }),
      });
      const data = (await res.json()) as { project?: Project; error?: string };
      if (!res.ok || !data.project) {
        setError(data.error ?? 'Không thể cập nhật thông tin dự án.');
        return;
      }
      onUpdated(data.project);
      onClose();
    } catch {
      setError('Không thể kết nối máy chủ khi lưu cài đặt bảng.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/45 p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="project-settings-title"
      onClick={(e) => {
        if (e.target === e.currentTarget && !saving) onClose();
      }}
    >
      <div className="w-full max-w-lg rounded-[3px] border border-[var(--color-ink)] bg-[var(--color-paper-hi)] shadow-[var(--shadow-sheet)] overflow-hidden">
        <div className="flex items-center justify-between border-b border-[var(--color-ink)] bg-[var(--color-paper-2)] px-5 py-3.5">
          <div className="flex items-center gap-2">
            <Settings className="h-4 w-4 text-[var(--color-ink)]" />
            <h2
              id="project-settings-title"
              className="font-display text-xl text-[var(--color-ink)]"
            >
              Cài đặt bảng dự án
            </h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            disabled={saving}
            aria-label="Đóng cài đặt bảng"
            className="rounded-[2px] p-1 text-[var(--color-muted)] hover:bg-[var(--color-paper)] hover:text-[var(--color-ink)]"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="p-5 space-y-4">
          {error && (
            <div
              role="alert"
              className="rounded-[3px] border border-[var(--color-danger)] bg-[var(--color-danger)]/10 px-3 py-2 text-xs text-[var(--color-ink)]"
            >
              {error}
            </div>
          )}

          <div>
            <label
              htmlFor="settings-project-name"
              className="block text-xs font-medium text-[var(--color-ink)] mb-1.5"
            >
              Tên dự án
            </label>
            <div className="crop-field">
              <input
                id="settings-project-name"
                type="text"
                required
                value={name}
                onChange={(e) => setName(e.target.value)}
                className="studio-input"
              />
            </div>
          </div>

          <div>
            <label
              htmlFor="settings-project-desc"
              className="block text-xs font-medium text-[var(--color-ink)] mb-1.5"
            >
              Mô tả mục tiêu dự án
            </label>
            <div className="crop-field">
              <textarea
                id="settings-project-desc"
                rows={3}
                value={description}
                onChange={(e) => setDescription(e.target.value)}
                className="studio-input min-h-[82px]"
              />
            </div>
          </div>

          <div>
            <div className="block text-xs font-medium text-[var(--color-ink)] mb-2">
              Ảnh bìa kỹ thuật Studio
            </div>
            <div className="grid grid-cols-2 sm:grid-cols-5 gap-2">
              <button
                type="button"
                onClick={() => setCover(null)}
                className={`flex h-16 flex-col items-center justify-center rounded-[3px] border text-[11px] transition-colors ${
                  cover === null
                    ? 'border-[var(--color-ink)] bg-[var(--color-paper-2)] font-medium text-[var(--color-ink)]'
                    : 'border-[var(--color-rule)] bg-[var(--color-paper)] text-[var(--color-muted)] hover:border-[var(--color-ink)]'
                }`}
              >
                <span>Không bìa</span>
              </button>
              {COVER_OPTIONS.map((opt) => {
                const selected = cover === opt.value;
                return (
                  <button
                    key={opt.value}
                    type="button"
                    onClick={() => setCover(opt.value)}
                    title={opt.label}
                    className={`relative h-16 overflow-hidden rounded-[3px] border transition-colors ${
                      selected
                        ? 'border-[var(--color-ink)] ring-1 ring-[var(--color-ink)]'
                        : 'border-[var(--color-rule)] hover:border-[var(--color-ink)]'
                    }`}
                  >
                    <img
                      src={opt.value}
                      alt={opt.label}
                      className="h-full w-full object-cover"
                    />
                    {selected && (
                      <span className="absolute right-1 top-1 rounded-full bg-[var(--color-ink)] p-0.5 text-[var(--color-paper-hi)]">
                        <Check className="h-2.5 w-2.5" />
                      </span>
                    )}
                  </button>
                );
              })}
            </div>
          </div>

          <div className="flex items-center justify-end gap-2 border-t border-[var(--color-rule)] pt-4">
            <button
              type="button"
              onClick={onClose}
              disabled={saving}
              className="studio-btn min-h-[38px] px-4 text-xs"
            >
              Hủy
            </button>
            <button
              type="submit"
              disabled={saving}
              className="studio-btn-primary min-h-[38px] px-4 text-xs"
            >
              {saving ? 'Đang lưu...' : 'Lưu cài đặt'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
