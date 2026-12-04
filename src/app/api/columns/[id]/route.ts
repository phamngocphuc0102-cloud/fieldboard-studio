import { NextRequest, NextResponse } from 'next/server';
import { query } from '@/lib/db';
import { requireProjectLeader, requireUser } from '@/lib/auth';
import { logActivity } from '@/lib/activity';
import { emitProjectEvent } from '@/lib/realtime';
import type { Column } from '@/lib/types';

export const dynamic = 'force-dynamic';

export async function PATCH(
  req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  const auth = await requireUser(req);
  if (auth.error) return auth.error;

  const { id } = await context.params;
  const existingRes = await query<{
    id: string;
    project_id: string;
    title: string;
    position: number;
    is_archived: boolean;
    wip_limit: number | null;
    created_at: string;
  }>(
    `SELECT id, project_id, title, position, is_archived, wip_limit, created_at
     FROM public.kanban_columns WHERE id = $1`,
    [id]
  );
  const existing = existingRes.rows[0];
  if (!existing) {
    return NextResponse.json({ error: 'Không tìm thấy cột.' }, { status: 404 });
  }

  const leaderCheck = await requireProjectLeader(existing.project_id, auth.user.id);
  if (leaderCheck.error) return leaderCheck.error;

  try {
    const body = (await req.json()) as {
      title?: string;
      position?: number;
      wipLimit?: number | null;
      isArchived?: boolean;
    };
    const nextTitle = body.title !== undefined ? body.title.trim() : existing.title;
    if (!nextTitle) {
      return NextResponse.json(
        { error: 'Tên cột không được để trống.' },
        { status: 400 }
      );
    }
    const nextPosition =
      typeof body.position === 'number' && Number.isFinite(body.position)
        ? body.position
        : Number(existing.position);
    const nextWipLimit =
      body.wipLimit === undefined
        ? existing.wip_limit
        : body.wipLimit === null
          ? null
          : typeof body.wipLimit === 'number' &&
              Number.isInteger(body.wipLimit) &&
              body.wipLimit > 0
            ? body.wipLimit
            : existing.wip_limit;
    const nextIsArchived =
      typeof body.isArchived === 'boolean' ? body.isArchived : Boolean(existing.is_archived);
    const now = new Date().toISOString();

    await query(
      `UPDATE public.kanban_columns
       SET title = $1, position = $2, wip_limit = $3, is_archived = $4
       WHERE id = $5`,
      [nextTitle, nextPosition, nextWipLimit, nextIsArchived, id]
    );
    await query('UPDATE public.projects SET updated_at = $1 WHERE id = $2', [
      now,
      existing.project_id,
    ]);

    const column: Column = {
      id: existing.id,
      projectId: existing.project_id,
      title: nextTitle,
      position: nextPosition,
      isArchived: nextIsArchived,
      wipLimit: nextWipLimit,
      createdAt: String(existing.created_at),
    };

    await logActivity(existing.project_id, auth.user.id, 'column.updated', {
      columnTitle: nextTitle,
    });
    emitProjectEvent(existing.project_id, 'column:updated', column);

    return NextResponse.json({ column }, { status: 200 });
  } catch {
    return NextResponse.json({ error: 'Không thể cập nhật cột.' }, { status: 400 });
  }
}

export async function DELETE(
  req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  const auth = await requireUser(req);
  if (auth.error) return auth.error;

  const { id } = await context.params;
  const existingRes = await query<{ id: string; project_id: string; title: string }>(
    'SELECT id, project_id, title FROM public.kanban_columns WHERE id = $1',
    [id]
  );
  const existing = existingRes.rows[0];
  if (!existing) {
    return NextResponse.json({ error: 'Không tìm thấy cột.' }, { status: 404 });
  }

  const leaderCheck = await requireProjectLeader(existing.project_id, auth.user.id);
  if (leaderCheck.error) return leaderCheck.error;

  const now = new Date().toISOString();
  await query('DELETE FROM public.kanban_columns WHERE id = $1', [id]);
  await query('UPDATE public.projects SET updated_at = $1 WHERE id = $2', [
    now,
    existing.project_id,
  ]);

  await logActivity(existing.project_id, auth.user.id, 'column.deleted', {
    columnTitle: existing.title,
  });
  emitProjectEvent(existing.project_id, 'column:deleted', {
    id,
    projectId: existing.project_id,
  });

  return NextResponse.json({ ok: true }, { status: 200 });
}
