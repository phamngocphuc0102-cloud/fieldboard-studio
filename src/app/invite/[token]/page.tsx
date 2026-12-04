import { getCurrentUser } from '@/lib/auth';
import { InviteClient } from '@/components/invite/InviteClient';

export const dynamic = 'force-dynamic';

export default async function InvitePage({
  params,
}: {
  params: Promise<{ token: string }>;
}) {
  const [{ token }, currentUser] = await Promise.all([params, getCurrentUser()]);
  return <InviteClient token={token} currentUser={currentUser} />;
}
