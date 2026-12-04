import { NextRequest, NextResponse } from 'next/server';
import { query } from '@/lib/db';
import { requireProjectLeader, requireProjectMember, requireUser } from '@/lib/auth';
import { getProjectDetailData } from '@/lib/queries';
import { logActivity } from '@/lib/activity';
import { emitProjectEvent } from '@/lib/realtime';

export const dynamic = 'force-dynamic';

export async function GET(
  req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  const auth = await requireUser(req);
  if (auth.error) return auth.error;

  const { id } = await context.params;
  const memberCheck = await requireProjectMember(id, auth.user.id);
  if (memberCheck.error) return memberCheck.error;

  const includeArchived = req.nextUrl.searchParams.get('includeArchived') === 'true';
  const data = await getProjectDetailData(id, memberCheck.role, { includeArchived });
  if (!data) {
    return NextResponse.json({ error: 'Không tìm thấy dự án.' }, { status: 404 });
  }

  return NextResponse.json(data, { status: 200 });
}

export async function PATCH(
  req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  const auth = await requireUser(req);
  if (auth.error) return auth.error;

  const { id } = await context.params;
  const leaderCheck = await requireProjectLeader(id, auth.user.id);
  if (leaderCheck.error) return leaderCheck.error;

  try {
    const body = (await req.json()) as {
      name?: string;
      description?: string;
      cover?: string | null;
    };

    const existingRes = await query<{
      id: string;
      name: string;
      description: string;
      cover: string | null;
      owner_id: string;
      created_at: string;
      updated_at: string;
    }>(
      `SELECT id, name, description, cover, owner_id, created_at, updated_at
       FROM public.projects WHERE id = $1`,
      [id]
    );
    const existing = existingRes.rows[0];
    if (!existing) {
      return NextResponse.json({ error: 'Không tìm thấy dự án.' }, { status: 404 });
    }

    const nextName = body.name !== undefined ? body.name.trim() : existing.name;
    if (!nextName) {
      return NextResponse.json(
        { error: 'Tên dự án không được để trống.' },
        { status: 400 }
      );
    }
    const nextDescription =
      body.description !== undefined ? body.description.trim() : existing.description;
    const nextCover = body.cover !== undefined ? body.cover : existing.cover;
    const updatedAt = new Date().toISOString();

    await query(
      `UPDATE public.projects
       SET name = $1, description = $2, cover = $3, updated_at = $4
       WHERE id = $5`,
      [nextName, nextDescription, nextCover, updatedAt, id]
    );

    const project = {
      id: existing.id,
      name: nextName,
      description: nextDescription,
      cover: nextCover,
      ownerId: existing.owner_id,
      createdAt: String(existing.created_at),
      updatedAt,
    };

    await logActivity(id, auth.user.id, 'project.updated', { projectName: nextName });
    emitProjectEvent(id, 'project:updated', project);

    return NextResponse.json({ project }, { status: 200 });
  } catch {
    return NextResponse.json({ error: 'Không thể cập nhật dự án.' }, { status: 400 });
  }
}

export async function DELETE(
  req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  const auth = await requireUser(req);
  if (auth.error) return auth.error;

  const { id } = await context.params;
  const leaderCheck = await requireProjectLeader(id, auth.user.id);
  if (leaderCheck.error) return leaderCheck.error;

  emitProjectEvent(id, 'project:deleted', { projectId: id });
  await query('DELETE FROM public.projects WHERE id = $1', [id]);

  return NextResponse.json({ ok: true }, { status: 200 });
}
