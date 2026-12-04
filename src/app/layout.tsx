import type { Metadata } from 'next';
import { Geist, Hedvig_Letters_Serif } from 'next/font/google';
import './globals.css';

const hedvig = Hedvig_Letters_Serif({
  weight: '400',
  subsets: ['latin', 'latin-ext'],
  variable: '--font-hedvig',
  display: 'swap',
});

const geist = Geist({
  weight: ['400', '500'],
  subsets: ['latin', 'latin-ext'],
  variable: '--font-geist',
  display: 'swap',
});

export const metadata: Metadata = {
  title: 'FieldBoard — Quản lý công việc theo phong cách Studio',
  description:
    'Hệ thống Kanban điều phối công việc nhóm, giao việc minh bạch và cập nhật thời gian thực.',
  icons: {
    icon: '/favicon.ico',
  },
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="vi" className={`${hedvig.variable} ${geist.variable}`}>
      <body className="min-h-screen antialiased selection:bg-[var(--color-accent)] selection:text-[var(--color-accent-ink)]">
        {children}
      </body>
    </html>
  );
}
