import { Suspense } from 'react';
import { redirect } from 'next/navigation';
import { getCurrentUser } from '@/lib/auth';
import { LoginClient } from '@/components/auth/LoginClient';

export const dynamic = 'force-dynamic';

export default async function LoginPage({
  searchParams,
}: {
  searchParams: Promise<{
    invite?: string;
    next?: string;
    neon_auth_session_verifier?: string;
  }>;
}) {
  const sp = await searchParams;
  const user = await getCurrentUser();

  if (user && !sp.neon_auth_session_verifier) {
    if (sp.invite && sp.invite.trim()) {
      redirect(`/invite/${encodeURIComponent(sp.invite.trim())}`);
    }
    if (sp.next && sp.next.startsWith('/') && !sp.next.startsWith('//')) {
      redirect(sp.next);
    }
    redirect('/dashboard');
  }

  return (
    <Suspense fallback={null}>
      <LoginClient />
    </Suspense>
  );
}
