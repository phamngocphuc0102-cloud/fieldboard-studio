import { NextRequest, NextResponse } from 'next/server';
import { requireProjectMember, requireUser } from '@/lib/auth';
import { getProjectActivities } from '@/lib/queries';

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

  const rawLimit = Number(req.nextUrl.searchParams.get('limit') ?? '50');
  const limit = Number.isFinite(rawLimit) && rawLimit > 0 ? Math.min(rawLimit, 200) : 50;

  const activities = await getProjectActivities(projectId, limit);
  return NextResponse.json({ activities }, { status: 200 });
}
