import { NextRequest, NextResponse } from 'next/server';
import { query } from '@/lib/db';
import { requireProjectMember, requireUser } from '@/lib/auth';
import { getProjectDetailData } from '@/lib/queries';

export const dynamic = 'force-dynamic';

export async function GET(
  req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  const auth = await requireUser(req);
  if (auth.error) return auth.error;

  const { id: projectId } = await context.params;
  const memberCheck = await requireProjectMember(projectId, auth.user.id);
  if (memberCheck.error) return memberCheck.error;

  const sinceRaw = req.nextUrl.searchParams.get('since')?.trim() || null;
  const includeArchived = req.nextUrl.searchParams.get('includeArchived') === 'true';

  if (sinceRaw) {
    const sinceMs = Date.parse(sinceRaw);
    const metaRes = await query<{ updated_at: string }>(
      'SELECT updated_at FROM public.projects WHERE id = $1',
      [projectId]
    );
    const updatedAt = metaRes.rows[0]?.updated_at
      ? String(metaRes.rows[0].updated_at)
      : null;

    if (
      updatedAt &&
      !Number.isNaN(sinceMs) &&
      Date.parse(updatedAt) <= sinceMs
    ) {
      return NextResponse.json(
        { changed: false, updatedAt, projectData: null },
        { status: 200 }
      );
    }
  }

  const projectData = await getProjectDetailData(projectId, memberCheck.role, {
    includeArchived,
  });
  if (!projectData) {
    return NextResponse.json({ error: 'Không tìm thấy dự án.' }, { status: 404 });
  }

  return NextResponse.json(
    {
      changed: true,
      updatedAt: projectData.project.updatedAt,
      projectData,
    },
    { status: 200 }
  );
}
