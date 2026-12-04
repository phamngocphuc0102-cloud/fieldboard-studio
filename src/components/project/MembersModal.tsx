'use client';

import { useCallback, useEffect, useRef, useState, type FormEvent } from 'react';
import {
  Check,
  Copy,
  Link2,
  Mail,
  ShieldCheck,
  Trash2,
  UserPlus,
  X,
} from 'lucide-react';
import type { Member, ProjectInvite, ProjectRole, User } from '@/lib/types';
import { UserAvatar } from '@/components/studio/UserAvatar';
import { formatShortDate } from '@/components/studio/StudioFormatting';

interface MembersModalProps {
  open: boolean;
  projectId: string;
  members: Member[];
  currentUser: User;
  myRole: ProjectRole;
  onClose: () => void;
  onMembersChanged: (nextMembers: Member[]) => void;
}

export function MembersModal({
  open,
  projectId,
  members,
  currentUser,
  myRole,
  onClose,
  onMembersChanged,
}: MembersModalProps) {
  const [email, setEmail] = useState('');
  const [role, setRole] = useState<ProjectRole>('member');
  const [submitting, setSubmitting] = useState(false);
  const [creatingLink, setCreatingLink] = useState(false);
  const [busyUserId, setBusyUserId] = useState<string | null>(null);
  const [busyInviteId, setBusyInviteId] = useState<string | null>(null);
  const [invites, setInvites] = useState<ProjectInvite[]>([]);
  const [loadingInvites, setLoadingInvites] = useState(false);
  const [latestInviteUrl, setLatestInviteUrl] = useState<string | null>(null);
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [statusMessage, setStatusMessage] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const onCloseRef = useRef(onClose);
  onCloseRef.current = onClose;

  const loadInvites = useCallback(async () => {
    if (myRole !== 'leader') return;
    setLoadingInvites(true);
    try {
      const res = await fetch(
        `/api/projects/${encodeURIComponent(projectId)}/invites`,
        { cache: 'no-store' }
      );
      if (res.ok) {
        const body = (await res.json()) as { invites?: ProjectInvite[] };
        if (Array.isArray(body.invites)) {
          setInvites(body.invites);
        }
      }
    } finally {
      setLoadingInvites(false);
    }
  }, [projectId, myRole]);

  useEffect(() => {
    if (!open) return;
    setError(null);
    setStatusMessage(null);
    setLatestInviteUrl(null);
    void loadInvites();
  }, [open, loadInvites]);

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onCloseRef.current();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open]);

  if (!open) return null;

  const copyToClipboard = async (text: string, key: string) => {
    try {
      await navigator.clipboard.writeText(text);
    } catch {
      // Fallback: keep link visible for manual copy
    }
    setCopiedId(key);
    setTimeout(() => {
      setCopiedId((curr) => (curr === key ? null : curr));
    }, 2000);
  };

  const buildInviteUrl = (token: string) => {
    if (typeof window === 'undefined') return `/invite/${token}`;
    return `${window.location.origin}/invite/${token}`;
  };

  const handleInviteByEmail = async (e: FormEvent) => {
    e.preventDefault();
    const trimmedEmail = email.trim();
    if (!trimmedEmail) return;
    setSubmitting(true);
    setError(null);
    setStatusMessage(null);

    try {
      const res = await fetch(
        `/api/projects/${encodeURIComponent(projectId)}/invites`,
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ email: trimmedEmail, role }),
        }
      );
      const body = (await res.json()) as {
        mode?: 'added_directly' | 'invite_created';
        members?: Member[];
        invite?: ProjectInvite;
        inviteUrl?: string;
        error?: string;
      };

      if (!res.ok) {
        setError(body.error ?? 'Không thể gửi lời mời thành viên.');
        return;
      }

      if (body.mode === 'added_directly' && body.members) {
        onMembersChanged(body.members);
        setStatusMessage(`Đã thêm ${trimmedEmail} trực tiếp vào dự án.`);
        setEmail('');
        setRole('member');
        return;
      }

      if (body.mode === 'invite_created' && body.invite) {
        const fullUrl = buildInviteUrl(body.invite.token);
        setInvites((prev) => [body.invite!, ...prev]);
        setLatestInviteUrl(fullUrl);
        setStatusMessage(
          `Đã tạo lời mời cho ${trimmedEmail}. Người nhận sẽ tự động vào dự án khi đăng nhập Google hoặc Email.`
        );
        setEmail('');
        setRole('member');
      }
    } catch {
      setError('Lỗi kết nối máy chủ khi tạo lời mời.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleCreateShareLink = async () => {
    setCreatingLink(true);
    setError(null);
    setStatusMessage(null);
    try {
      const res = await fetch(
        `/api/projects/${encodeURIComponent(projectId)}/invites`,
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ role: 'member' }),
        }
      );
      const body = (await res.json()) as {
        invite?: ProjectInvite;
        inviteUrl?: string;
        error?: string;
      };
      if (!res.ok || !body.invite) {
        setError(body.error ?? 'Không thể tạo liên kết mời.');
        return;
      }
      const fullUrl = buildInviteUrl(body.invite.token);
      setInvites((prev) => [body.invite!, ...prev]);
      setLatestInviteUrl(fullUrl);
      await copyToClipboard(fullUrl, 'latest');
      setStatusMessage('Đã tạo và sao chép liên kết mời tham gia dự án.');
    } catch {
      setError('Lỗi kết nối máy chủ khi tạo liên kết mời.');
    } finally {
      setCreatingLink(false);
    }
  };

  const handleRevokeInvite = async (inviteId: string) => {
    setBusyInviteId(inviteId);
    setError(null);
    try {
      const res = await fetch(
        `/api/projects/${encodeURIComponent(projectId)}/invites?inviteId=${encodeURIComponent(
          inviteId
        )}`,
        { method: 'DELETE' }
      );
      if (!res.ok) {
        const body = (await res.json()) as { error?: string };
        setError(body.error ?? 'Không thể thu hồi lời mời.');
        return;
      }
      setInvites((prev) => prev.filter((inv) => inv.id !== inviteId));
    } finally {
      setBusyInviteId(null);
    }
  };

  const handleChangeRole = async (userId: string, nextRole: ProjectRole) => {
    setBusyUserId(userId);
    setError(null);
    try {
      const res = await fetch(
        `/api/projects/${encodeURIComponent(projectId)}/members`,
        {
          method: 'PATCH',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ userId, role: nextRole }),
        }
      );
      const body = (await res.json()) as { members?: Member[]; error?: string };
      if (!res.ok || !body.members) {
        setError(body.error ?? 'Không thể thay đổi vai trò.');
        return;
      }
      onMembersChanged(body.members);
    } finally {
      setBusyUserId(null);
    }
  };

  const handleRemove = async (userId: string) => {
    setBusyUserId(userId);
    setError(null);
    try {
      const res = await fetch(
        `/api/projects/${encodeURIComponent(projectId)}/members?userId=${encodeURIComponent(
          userId
        )}`,
        { method: 'DELETE' }
      );
      const body = (await res.json()) as { members?: Member[]; error?: string };
      if (!res.ok || !body.members) {
        setError(body.error ?? 'Không thể xóa thành viên.');
        return;
      }
      onMembersChanged(body.members);
    } finally {
      setBusyUserId(null);
    }
  };

  const pendingInvites = invites.filter((inv) => {
    if (inv.acceptedAt) return false;
    if (inv.expiresAt && Date.parse(inv.expiresAt) <= Date.now()) return false;
    return true;
  });

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-[var(--color-ink)]/40 p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="members-modal-title"
      onClick={onClose}
    >
      <div
        className="studio-sheet crop-marks w-full max-w-2xl p-6 max-h-[88vh] overflow-y-auto"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between border-b border-[var(--color-rule)] pb-3">
          <div>
            <h2 id="members-modal-title" className="font-display text-2xl text-[var(--color-ink)]">
              Thành viên & Lời mời dự án
            </h2>
            <p className="text-xs text-[var(--color-muted)] mt-0.5 tabular-nums">
              {members.length} thành viên đang tham gia bảng này
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Đóng hộp thoại thành viên"
            className="rounded-[2px] p-1 text-[var(--color-muted)] hover:bg-[var(--color-paper-2)] hover:text-[var(--color-ink)]"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {error && (
          <div
            role="alert"
            className="mt-4 rounded-[3px] border border-[var(--color-danger)] bg-[var(--color-danger)]/10 px-3 py-2 text-sm text-[var(--color-ink)]"
          >
            {error}
          </div>
        )}

        {statusMessage && (
          <div
            role="status"
            className="mt-4 flex items-center gap-2 rounded-[3px] border border-[var(--color-ink)] bg-[var(--color-paper)] px-3 py-2 text-xs text-[var(--color-ink)]"
          >
            <Check className="h-4 w-4 shrink-0 text-[var(--color-accent)]" />
            <span>{statusMessage}</span>
          </div>
        )}

        {myRole === 'leader' ? (
          <div className="mt-5 space-y-4">
            {/* Invite any Gmail or existing user */}
            <form
              onSubmit={handleInviteByEmail}
              className="rounded-[3px] border border-[var(--color-rule)] bg-[var(--color-paper)] p-4 space-y-3"
            >
              <div className="flex items-center justify-between gap-2 flex-wrap">
                <div className="flex items-center gap-2 text-xs font-medium text-[var(--color-ink)]">
                  <UserPlus className="h-4 w-4 text-[var(--color-accent)]" />
                  <span>Mời thành viên qua Gmail hoặc Email</span>
                </div>
                <button
                  type="button"
                  disabled={creatingLink}
                  onClick={() => void handleCreateShareLink()}
                  className="studio-btn min-h-[32px] px-3 text-xs"
                >
                  <Link2 className="h-3.5 w-3.5 text-[var(--color-accent)]" />
                  <span>
                    {creatingLink ? 'Đang tạo link...' : 'Tạo & sao chép link mời dự án'}
                  </span>
                </button>
              </div>

              <p className="text-[11px] text-[var(--color-muted)]">
                Nếu email đã có tài khoản, thành viên sẽ được thêm ngay; nếu là Gmail mới, hệ thống tạo lời mời chờ kích hoạt khi họ đăng nhập.
              </p>

              <div className="flex flex-wrap gap-2">
                <div className="crop-field flex-1 min-w-[200px]">
                  <input
                    type="email"
                    required
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    placeholder="Ví dụ: dongdoi@gmail.com"
                    aria-label="Email thành viên"
                    className="studio-input min-h-[38px] py-1 text-sm"
                  />
                </div>
                <select
                  value={role}
                  onChange={(e) => setRole(e.target.value as ProjectRole)}
                  aria-label="Vai trò trong dự án"
                  className="studio-input w-auto min-h-[38px] py-1 text-sm"
                >
                  <option value="member">Thành viên</option>
                  <option value="leader">Trưởng nhóm</option>
                </select>
                <button
                  type="submit"
                  disabled={submitting}
                  className="studio-btn-primary min-h-[38px] px-4 text-xs"
                >
                  {submitting ? 'Đang gửi...' : 'Mời vào dự án'}
                </button>
              </div>

              {latestInviteUrl && (
                <div className="pt-2 border-t border-[var(--color-rule)]">
                  <label
                    htmlFor="latest-invite-link"
                    className="block text-[11px] font-medium text-[var(--color-muted)] mb-1"
                  >
                    Liên kết mời tham gia dự án
                  </label>
                  <div className="flex items-center gap-2">
                    <input
                      id="latest-invite-link"
                      type="text"
                      readOnly
                      value={latestInviteUrl}
                      onFocus={(e) => e.currentTarget.select()}
                      className="studio-input min-h-[34px] py-1 px-2.5 text-xs bg-[var(--color-paper-hi)]"
                    />
                    <button
                      type="button"
                      onClick={() => void copyToClipboard(latestInviteUrl, 'latest')}
                      className="studio-btn min-h-[34px] px-3 text-xs shrink-0"
                    >
                      {copiedId === 'latest' ? (
                        <>
                          <Check className="h-3.5 w-3.5 text-[var(--color-accent)]" />
                          <span>Đã sao chép</span>
                        </>
                      ) : (
                        <>
                          <Copy className="h-3.5 w-3.5" />
                          <span>Sao chép</span>
                        </>
                      )}
                    </button>
                  </div>
                </div>
              )}
            </form>

            {/* Pending invites section */}
            {(loadingInvites || pendingInvites.length > 0) && (
              <div className="rounded-[3px] border border-[var(--color-rule)] bg-[var(--color-paper-hi)] p-4">
                <div className="flex items-center justify-between border-b border-[var(--color-rule)] pb-2 mb-2">
                  <div className="flex items-center gap-2 text-xs font-medium text-[var(--color-ink)]">
                    <Mail className="h-3.5 w-3.5 text-[var(--color-accent)]" />
                    <span>Lời mời đang chờ ({pendingInvites.length})</span>
                  </div>
                  {loadingInvites && (
                    <span className="text-[11px] text-[var(--color-muted)]">Đang tải...</span>
                  )}
                </div>

                {pendingInvites.length > 0 && (
                  <div className="divide-y divide-[var(--color-rule)]">
                    {pendingInvites.map((inv) => {
                      const inviteUrl = buildInviteUrl(inv.token);
                      const isCopied = copiedId === inv.id;
                      const isRevoking = busyInviteId === inv.id;
                      return (
                        <div
                          key={inv.id}
                          className="flex flex-wrap items-center justify-between gap-2 py-2.5"
                        >
                          <div className="min-w-0">
                            <div className="flex flex-wrap items-center gap-2">
                              <span className="text-xs font-medium text-[var(--color-ink)] truncate">
                                {inv.email ?? 'Liên kết mời mở (mọi tài khoản)'}
                              </span>
                              <span className="rounded-[2px] border border-[var(--color-rule)] bg-[var(--color-paper-2)] px-1.5 py-0.5 text-[11px] text-[var(--color-ink-2)]">
                                {inv.role === 'leader' ? 'Trưởng nhóm' : 'Thành viên'}
                              </span>
                            </div>
                            <div className="mt-0.5 text-[11px] text-[var(--color-muted)] tabular-nums">
                              {inv.expiresAt
                                ? `Hết hạn ${formatShortDate(inv.expiresAt)}`
                                : 'Không giới hạn ngày hết hạn'}
                            </div>
                          </div>

                          <div className="flex items-center gap-1.5 shrink-0">
                            <button
                              type="button"
                              onClick={() => void copyToClipboard(inviteUrl, inv.id)}
                              className="studio-btn min-h-[30px] px-2.5 text-[11px]"
                            >
                              {isCopied ? (
                                <>
                                  <Check className="h-3 w-3 text-[var(--color-accent)]" />
                                  <span>Đã chép</span>
                                </>
                              ) : (
                                <>
                                  <Copy className="h-3 w-3" />
                                  <span>Sao chép link</span>
                                </>
                              )}
                            </button>
                            <button
                              type="button"
                              disabled={isRevoking}
                              onClick={() => void handleRevokeInvite(inv.id)}
                              aria-label={`Thu hồi lời mời ${inv.email ?? inv.token}`}
                              className="rounded-[2px] border border-[var(--color-rule)] p-1.5 text-[var(--color-muted)] hover:border-[var(--color-danger)] hover:text-[var(--color-danger)]"
                            >
                              <Trash2 className="h-3.5 w-3.5" />
                            </button>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>
            )}
          </div>
        ) : (
          <p className="mt-4 text-xs text-[var(--color-muted)]">
            Chỉ Trưởng nhóm mới có quyền mời thêm, tạo liên kết mời, đổi vai trò hoặc xóa thành viên khỏi dự án.
          </p>
        )}

        <div className="mt-5 studio-set">
          {members.map((m) => {
            const isSelf = m.userId === currentUser.id;
            const busy = busyUserId === m.userId;
            return (
              <div
                key={m.userId}
                className="flex flex-wrap items-center justify-between gap-3 py-3"
              >
                <div className="flex items-center gap-3 min-w-0">
                  <UserAvatar
                    user={m.user}
                    size="md"
                    tone={m.role === 'leader' ? 'ink' : 'paper'}
                  />
                  <div className="min-w-0">
                    <div className="flex items-center gap-2">
                      <span className="text-sm font-medium text-[var(--color-ink)] truncate">
                        {m.user.fullName}
                      </span>
                      {isSelf && (
                        <span className="text-[11px] text-[var(--color-muted)]">(Bạn)</span>
                      )}
                    </div>
                    <div className="flex flex-wrap items-center gap-1.5 text-xs text-[var(--color-muted)] truncate">
                      <span>{m.user.email}</span>
                      <span aria-hidden="true">/</span>
                      <span>{m.user.roleTitle}</span>
                    </div>
                  </div>
                </div>

                <div className="flex items-center gap-2">
                  {myRole === 'leader' ? (
                    <>
                      <select
                        aria-label={`Vai trò của ${m.user.fullName}`}
                        value={m.role}
                        disabled={busy}
                        onChange={(e) =>
                          void handleChangeRole(m.userId, e.target.value as ProjectRole)
                        }
                        className="studio-input w-auto min-h-[32px] py-1 px-2 text-xs"
                      >
                        <option value="leader">Trưởng nhóm</option>
                        <option value="member">Thành viên</option>
                      </select>
                      <button
                        type="button"
                        disabled={busy}
                        onClick={() => void handleRemove(m.userId)}
                        title="Xóa thành viên khỏi dự án"
                        aria-label={`Xóa ${m.user.fullName}`}
                        className="rounded-[2px] p-1.5 text-[var(--color-muted)] hover:bg-[var(--color-paper-2)] hover:text-[var(--color-danger)]"
                      >
                        <Trash2 className="h-4 w-4" />
                      </button>
                    </>
                  ) : (
                    <span className="inline-flex items-center gap-1 rounded-[3px] border border-[var(--color-rule)] bg-[var(--color-paper)] px-2.5 py-1 text-xs font-medium text-[var(--color-ink-2)]">
                      {m.role === 'leader' && (
                        <ShieldCheck className="h-3.5 w-3.5 text-[var(--color-accent)]" />
                      )}
                      <span>{m.role === 'leader' ? 'Trưởng nhóm' : 'Thành viên'}</span>
                    </span>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
}
