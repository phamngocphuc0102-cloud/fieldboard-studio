'use client';

import { useState } from 'react';
import type { User } from '@/lib/types';
import { getInitials } from './StudioFormatting';

interface UserAvatarProps {
  user: Pick<User, 'fullName' | 'roleTitle'> & { avatarUrl?: string | null };
  size?: 'xs' | 'sm' | 'md' | 'lg';
  tone?: 'ink' | 'paper' | 'accent';
}

const SIZE_CLASSES: Record<NonNullable<UserAvatarProps['size']>, string> = {
  xs: 'h-6 w-6 text-[10px]',
  sm: 'h-7 w-7 text-[11px]',
  md: 'h-8 w-8 text-xs',
  lg: 'h-14 w-14 text-lg',
};

const TONE_CLASSES: Record<NonNullable<UserAvatarProps['tone']>, string> = {
  ink: 'bg-[var(--color-ink)] text-[var(--color-paper-hi)] border-[var(--color-ink)]',
  paper: 'bg-[var(--color-paper-2)] text-[var(--color-ink)] border-[var(--color-ink)]',
  accent: 'bg-[var(--color-accent)] text-[var(--color-accent-ink)] border-[var(--color-ink)]',
};

export function UserAvatar({ user, size = 'sm', tone = 'paper' }: UserAvatarProps) {
  const [imgFailed, setImgFailed] = useState(false);
  const titleText = `${user.fullName}${user.roleTitle ? ` — ${user.roleTitle}` : ''}`;

  if (user.avatarUrl && !imgFailed) {
    return (
      <img
        src={user.avatarUrl}
        alt={user.fullName}
        title={titleText}
        onError={() => setImgFailed(true)}
        className={`inline-block shrink-0 rounded-[3px] border border-[var(--color-ink)] object-cover select-none ${SIZE_CLASSES[size]}`}
      />
    );
  }

  return (
    <span
      title={titleText}
      className={`inline-flex shrink-0 items-center justify-center rounded-[3px] border font-medium select-none ${SIZE_CLASSES[size]} ${TONE_CLASSES[tone]}`}
    >
      {getInitials(user.fullName)}
    </span>
  );
}

interface AvatarStackProps {
  users: Array<Pick<User, 'id' | 'fullName' | 'roleTitle'> & { avatarUrl?: string | null }>;
  max?: number;
  size?: 'xs' | 'sm';
}

export function AvatarStack({ users, max = 3, size = 'xs' }: AvatarStackProps) {
  if (users.length === 0) return null;
  const visible = users.slice(0, max);
  const extra = users.length - visible.length;

  return (
    <div className="flex items-center gap-1">
      {visible.map((u, idx) => (
        <UserAvatar
          key={u.id}
          user={u}
          size={size}
          tone={idx === 0 ? 'ink' : 'paper'}
        />
      ))}
      {extra > 0 && (
        <span
          className={`inline-flex shrink-0 items-center justify-center rounded-[3px] border border-[var(--color-rule)] bg-[var(--color-paper-2)] text-[var(--color-ink-2)] font-medium tabular-nums ${
            size === 'xs' ? 'h-6 px-1 text-[10px]' : 'h-7 px-1.5 text-[11px]'
          }`}
        >
          +{extra}
        </span>
      )}
    </div>
  );
}
