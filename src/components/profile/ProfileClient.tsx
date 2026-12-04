'use client';

import { useState, type ChangeEvent, type FormEvent } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import {
  ArrowLeft,
  Check,
  KeyRound,
  LogOut,
  Mail,
  RotateCcw,
  Save,
  ShieldCheck,
  Upload,
} from 'lucide-react';
import type { User } from '@/lib/types';
import { NotificationBell } from '@/components/studio/NotificationBell';
import { UserAvatar } from '@/components/studio/UserAvatar';
import { formatShortDate } from '@/components/studio/StudioFormatting';

interface ProfileClientProps {
  initialUser: User;
}

const MAX_AVATAR_BYTES = 1024 * 1024; // 1MB client limit (API allows ~1.5M base64 chars)

export function ProfileClient({ initialUser }: ProfileClientProps) {
  const router = useRouter();
  const [user, setUser] = useState<User>(initialUser);
  const [fullName, setFullName] = useState(initialUser.fullName);
  const [roleTitle, setRoleTitle] = useState(initialUser.roleTitle);
  const [avatarUrl, setAvatarUrl] = useState<string | null>(initialUser.avatarUrl);

  const [savingProfile, setSavingProfile] = useState(false);
  const [profileMsg, setProfileMsg] = useState<string | null>(null);
  const [profileErr, setProfileErr] = useState<string | null>(null);

  const [currentPassword, setCurrentPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [savingPwd, setSavingPwd] = useState(false);
  const [pwdMsg, setPwdMsg] = useState<string | null>(null);
  const [pwdErr, setPwdErr] = useState<string | null>(null);
  const [loggingOut, setLoggingOut] = useState(false);

  const isLocalAuth = (user.authProvider ?? 'local') === 'local';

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

  const handleAvatarFile = (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setProfileErr(null);
    setProfileMsg(null);
    if (!file.type.startsWith('image/')) {
      setProfileErr('Vui lòng chọn tệp hình ảnh hợp lệ.');
      return;
    }
    if (file.size > MAX_AVATAR_BYTES) {
      setProfileErr('Ảnh đại diện không được vượt quá 1MB.');
      return;
    }
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === 'string') {
        setAvatarUrl(reader.result);
      }
    };
    reader.readAsDataURL(file);
  };

  const handleSaveProfile = async (e: FormEvent) => {
    e.preventDefault();
    if (!fullName.trim()) {
      setProfileErr('Họ và tên không được để trống.');
      return;
    }
    setSavingProfile(true);
    setProfileErr(null);
    setProfileMsg(null);
    try {
      const res = await fetch('/api/profile', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          fullName: fullName.trim(),
          roleTitle: roleTitle.trim() || 'Thành viên',
          avatarUrl,
        }),
      });
      const data = (await res.json()) as { user?: User; error?: string };
      if (!res.ok || !data.user) {
        setProfileErr(data.error ?? 'Không thể cập nhật hồ sơ.');
        return;
      }
      setUser(data.user);
      setFullName(data.user.fullName);
      setRoleTitle(data.user.roleTitle);
      setAvatarUrl(data.user.avatarUrl);
      setProfileMsg('Đã lưu thông tin hồ sơ cá nhân.');
      router.refresh();
    } catch {
      setProfileErr('Lỗi kết nối khi lưu hồ sơ.');
    } finally {
      setSavingProfile(false);
    }
  };

  const handleChangePassword = async (e: FormEvent) => {
    e.preventDefault();
    setPwdErr(null);
    setPwdMsg(null);

    if (!currentPassword) {
      setPwdErr('Vui lòng nhập mật khẩu hiện tại.');
      return;
    }
    if (newPassword.length < 6) {
      setPwdErr('Mật khẩu mới phải có ít nhất 6 ký tự.');
      return;
    }
    if (newPassword !== confirmPassword) {
      setPwdErr('Mật khẩu xác nhận không khớp.');
      return;
    }

    setSavingPwd(true);
    try {
      const res = await fetch('/api/profile', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          currentPassword,
          newPassword,
        }),
      });
      const data = (await res.json()) as { user?: User; error?: string };
      if (!res.ok) {
        setPwdErr(data.error ?? 'Không thể đổi mật khẩu.');
        return;
      }
      setCurrentPassword('');
      setNewPassword('');
      setConfirmPassword('');
      setPwdMsg('Đã cập nhật mật khẩu mới thành công.');
    } catch {
      setPwdErr('Lỗi kết nối khi đổi mật khẩu.');
    } finally {
      setSavingPwd(false);
    }
  };

  return (
    <div className="min-h-screen bg-[var(--color-paper)]">
      <header className="studio-proof-band">
        <div className="mx-auto max-w-[960px] px-4 sm:px-8 py-5">
          <div className="flex flex-wrap items-center justify-between gap-4 border-b border-[var(--color-rule)] pb-4">
            <Link
              href="/dashboard"
              className="studio-link inline-flex items-center gap-2 text-xs font-medium text-[var(--color-ink)]"
            >
              <ArrowLeft className="h-3.5 w-3.5" />
              <span>Quay về Tổng quan</span>
            </Link>

            <div className="flex items-center gap-3">
              <NotificationBell />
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

          <div className="mt-5 flex flex-wrap items-end justify-between gap-4">
            <div>
              <h1 className="font-display text-3xl sm:text-4xl leading-tight text-[var(--color-ink)]">
                Hồ sơ cá nhân
              </h1>
              <p className="mt-1.5 text-sm text-[var(--color-ink-2)]">
                Quản lý thông tin hiển thị trên thẻ công việc, chức danh chuyên môn và bảo mật tài khoản.
              </p>
            </div>
            <Link href="/dashboard" className="studio-btn min-h-[38px] text-xs">
              <ArrowLeft className="h-3.5 w-3.5" />
              <span>Mở Tổng quan dự án</span>
            </Link>
          </div>
        </div>
      </header>

      <main className="mx-auto max-w-[960px] px-4 sm:px-8 py-8 space-y-8">
        {/* Identity Summary & Profile Edit Sheet */}
        <section className="studio-sheet crop-marks p-6 sm:p-8">
          <div className="flex flex-wrap items-center justify-between gap-4 border-b border-[var(--color-rule)] pb-6">
            <div className="flex items-center gap-4 min-w-0">
              <UserAvatar
                user={{ fullName, roleTitle, avatarUrl }}
                size="lg"
                tone="ink"
              />
              <div className="min-w-0">
                <h2 className="font-display text-2xl leading-snug text-[var(--color-ink)] truncate">
                  {user.fullName}
                </h2>
                <div className="mt-1 flex flex-wrap items-center gap-2 text-xs text-[var(--color-ink-2)]">
                  <span className="inline-flex items-center gap-1.5">
                    <Mail className="h-3.5 w-3.5 text-[var(--color-muted)]" />
                    <span>{user.email}</span>
                  </span>
                  <span className="text-[var(--color-rule)]">/</span>
                  <span className="text-[var(--color-muted)] tabular-nums">
                    Tham gia từ {formatShortDate(user.createdAt)}
                  </span>
                </div>
              </div>
            </div>

            <span
              className={`inline-flex items-center gap-1.5 rounded-[3px] border px-3 py-1.5 text-xs font-medium ${
                user.authProvider === 'google'
                  ? 'border-[var(--color-ink)] bg-[var(--color-paper)] text-[var(--color-ink)]'
                  : 'border-[var(--color-rule)] bg-[var(--color-paper-2)] text-[var(--color-ink-2)]'
              }`}
            >
              <ShieldCheck className="h-3.5 w-3.5 text-[var(--color-accent)]" />
              <span>
                {user.authProvider === 'google'
                  ? 'Tài khoản Google (Gmail)'
                  : 'Email & Mật khẩu'}
              </span>
            </span>
          </div>

          {profileErr && (
            <div
              role="alert"
              className="mt-5 rounded-[3px] border border-[var(--color-danger)] bg-[var(--color-danger)]/10 px-3.5 py-2.5 text-sm text-[var(--color-ink)]"
            >
              {profileErr}
            </div>
          )}

          {profileMsg && (
            <div
              role="status"
              className="mt-5 flex items-center gap-2 rounded-[3px] border border-[var(--color-ink)] bg-[var(--color-paper)] px-3.5 py-2.5 text-sm text-[var(--color-ink)]"
            >
              <Check className="h-4 w-4 text-[var(--color-accent)] shrink-0" />
              <span>{profileMsg}</span>
            </div>
          )}

          <form onSubmit={handleSaveProfile} className="mt-6 space-y-5">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <label
                  htmlFor="profile-fullname"
                  className="block text-[13px] font-medium text-[var(--color-muted)] mb-1.5"
                >
                  Họ và tên
                </label>
                <div className="crop-field">
                  <input
                    id="profile-fullname"
                    type="text"
                    required
                    value={fullName}
                    onChange={(e) => setFullName(e.target.value)}
                    placeholder="Nhập họ và tên của bạn"
                    className="studio-input"
                  />
                </div>
              </div>

              <div>
                <label
                  htmlFor="profile-roletitle"
                  className="block text-[13px] font-medium text-[var(--color-muted)] mb-1.5"
                >
                  Chức danh chuyên môn
                </label>
                <div className="crop-field">
                  <input
                    id="profile-roletitle"
                    type="text"
                    value={roleTitle}
                    onChange={(e) => setRoleTitle(e.target.value)}
                    placeholder="Ví dụ: Thiết kế UI, Quản lý dự án..."
                    className="studio-input"
                  />
                </div>
              </div>
            </div>

            <div className="flex flex-wrap items-center justify-between gap-3 rounded-[3px] border border-[var(--color-rule)] bg-[var(--color-paper)] px-4 py-3">
              <div>
                <div className="text-xs font-medium text-[var(--color-ink)]">
                  Ảnh đại diện
                </div>
                <div className="text-[11px] text-[var(--color-muted)]">
                  Tải ảnh cá nhân (tối đa 1MB) hoặc giữ chữ cái viết tắt Studio.
                </div>
              </div>
              <div className="flex items-center gap-2">
                <label className="studio-btn min-h-[34px] px-3 text-xs cursor-pointer">
                  <Upload className="h-3.5 w-3.5" />
                  <span>Chọn ảnh</span>
                  <input
                    type="file"
                    accept="image/*"
                    onChange={handleAvatarFile}
                    className="sr-only"
                  />
                </label>
                {avatarUrl && (
                  <button
                    type="button"
                    onClick={() => setAvatarUrl(null)}
                    className="studio-btn min-h-[34px] px-3 text-xs"
                  >
                    <RotateCcw className="h-3.5 w-3.5" />
                    <span>Gỡ ảnh</span>
                  </button>
                )}
              </div>
            </div>

            <div className="flex items-center justify-end border-t border-[var(--color-rule)] pt-4">
              <button
                type="submit"
                disabled={savingProfile}
                className="studio-btn-primary"
              >
                <Save className="h-4 w-4" />
                <span>{savingProfile ? 'Đang lưu...' : 'Lưu thay đổi hồ sơ'}</span>
              </button>
            </div>
          </form>
        </section>

        {/* Password Change Form — ONLY for local accounts */}
        {isLocalAuth ? (
          <section className="studio-sheet crop-marks p-6 sm:p-8">
            <div className="border-b border-[var(--color-rule)] pb-4">
              <div className="flex items-center gap-2">
                <KeyRound className="h-4 w-4 text-[var(--color-accent)]" />
                <h2 className="font-display text-2xl text-[var(--color-ink)]">
                  Đổi mật khẩu đăng nhập
                </h2>
              </div>
              <p className="mt-1 text-xs text-[var(--color-muted)]">
                Nhập mật khẩu hiện tại trước khi thiết lập mật khẩu mới (tối thiểu 6 ký tự).
              </p>
            </div>

            {pwdErr && (
              <div
                role="alert"
                className="mt-4 rounded-[3px] border border-[var(--color-danger)] bg-[var(--color-danger)]/10 px-3.5 py-2.5 text-sm text-[var(--color-ink)]"
              >
                {pwdErr}
              </div>
            )}

            {pwdMsg && (
              <div
                role="status"
                className="mt-4 flex items-center gap-2 rounded-[3px] border border-[var(--color-ink)] bg-[var(--color-paper)] px-3.5 py-2.5 text-sm text-[var(--color-ink)]"
              >
                <Check className="h-4 w-4 text-[var(--color-accent)] shrink-0" />
                <span>{pwdMsg}</span>
              </div>
            )}

            <form onSubmit={handleChangePassword} className="mt-5 space-y-4">
              <div>
                <label
                  htmlFor="pwd-current"
                  className="block text-[13px] font-medium text-[var(--color-muted)] mb-1.5"
                >
                  Mật khẩu hiện tại
                </label>
                <div className="crop-field">
                  <input
                    id="pwd-current"
                    type="password"
                    required
                    autoComplete="current-password"
                    value={currentPassword}
                    onChange={(e) => setCurrentPassword(e.target.value)}
                    className="studio-input"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label
                    htmlFor="pwd-new"
                    className="block text-[13px] font-medium text-[var(--color-muted)] mb-1.5"
                  >
                    Mật khẩu mới
                  </label>
                  <div className="crop-field">
                    <input
                      id="pwd-new"
                      type="password"
                      required
                      minLength={6}
                      autoComplete="new-password"
                      value={newPassword}
                      onChange={(e) => setNewPassword(e.target.value)}
                      placeholder="Tối thiểu 6 ký tự"
                      className="studio-input"
                    />
                  </div>
                </div>

                <div>
                  <label
                    htmlFor="pwd-confirm"
                    className="block text-[13px] font-medium text-[var(--color-muted)] mb-1.5"
                  >
                    Xác nhận mật khẩu mới
                  </label>
                  <div className="crop-field">
                    <input
                      id="pwd-confirm"
                      type="password"
                      required
                      minLength={6}
                      autoComplete="new-password"
                      value={confirmPassword}
                      onChange={(e) => setConfirmPassword(e.target.value)}
                      placeholder="Nhập lại mật khẩu mới"
                      className="studio-input"
                    />
                  </div>
                </div>
              </div>

              <div className="flex items-center justify-end border-t border-[var(--color-rule)] pt-4">
                <button
                  type="submit"
                  disabled={savingPwd}
                  className="studio-btn min-h-[42px]"
                >
                  <KeyRound className="h-4 w-4" />
                  <span>{savingPwd ? 'Đang cập nhật...' : 'Cập nhật mật khẩu'}</span>
                </button>
              </div>
            </form>
          </section>
        ) : (
          <section className="rounded-[3px] border border-[var(--color-rule)] bg-[var(--color-paper-hi)] p-5 text-xs text-[var(--color-ink-2)]">
            Tài khoản này xác thực trực tiếp qua Google (Gmail). Mật khẩu và bảo mật hai lớp được quản lý trong cài đặt tài khoản Google của bạn.
          </section>
        )}
      </main>
    </div>
  );
}
