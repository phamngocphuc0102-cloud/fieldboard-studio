import { redirect } from 'next/navigation';
import { getCurrentUser } from '@/lib/auth';
import { getDashboardData } from '@/lib/queries';
import { DashboardClient } from '@/components/dashboard/DashboardClient';

export const dynamic = 'force-dynamic';

export default async function DashboardPage() {
  const user = await getCurrentUser();
  if (!user) {
    redirect('/login');
  }

  const data = await getDashboardData(user);
  if (!data) {
    redirect('/login');
  }

  return <DashboardClient initialData={data} />;
}
