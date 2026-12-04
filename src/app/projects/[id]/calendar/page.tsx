import { Suspense } from 'react';
import Link from 'next/link';
import { redirect } from 'next/navigation';
import { getCurrentUser, requireProjectMember } from '@/lib/auth';
import { getProjectDetailData } from '@/lib/queries';
import { ProjectWorkspaceClient } from '@/components/project/ProjectWorkspaceClient';

export const dynamic = 'force-dynamic';

export default async function ProjectCalendarPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const user = await getCurrentUser();
  if (!user) {
    redirect('/login');
  }

  const { id } = await params;
  const memberCheck = await requireProjectMember(id, user.id);
  if (memberCheck.error) {
    return (
      <main className="studio-proof-screen min-h-screen flex items-center justify-center p-6">
        <div className="studio-sheet crop-marks max-w-md p-6 text-center">
          <h1 className="font-display text-2xl text-[var(--color-ink)]">
            Không thể truy cập dự án
          </h1>
          <p className="mt-2 text-sm text-[var(--color-ink-2)]">
            Dự án này không tồn tại hoặc bạn chưa được thêm vào danh sách thành viên.
          </p>
          <Link href="/dashboard" className="studio-btn-primary mt-5">
            Quay về Tổng quan
          </Link>
        </div>
      </main>
    );
  }

  const data = await getProjectDetailData(id, memberCheck.role);
  if (!data) {
    redirect('/dashboard');
  }

  return (
    <Suspense fallback={null}>
      <ProjectWorkspaceClient
        initialData={data}
        currentUser={user}
        view="calendar"
      />
    </Suspense>
  );
}
