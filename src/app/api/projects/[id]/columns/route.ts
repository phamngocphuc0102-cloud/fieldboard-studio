import crypto from 'node:crypto';
import { NextRequest, NextResponse } from 'next/server';
import { query } from '@/lib/db';
import { requireProjectLeader, requireUser } from '@/lib/auth';
import { logActivity } from '@/lib/activity';
import { emitProjectEvent } from '@/lib/realtime';
import type { Column } from '@/lib/types';

export const dynamic = 'force-dynamic';

export async function POST(
  req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  const auth = await requireUser(req);
  if (auth.error) return auth.error;

  const { id: projectId } = await context.params;
  const leaderCheck = await requireProjectLeader(projectId, auth.user.id);
  if (leaderCheck.error) return leaderCheck.error;

  try {
    const body = (await req.json()) as {
      title?: string;
      position?: number;
      wipLimit?: number | null;
    };
    const title = body.title?.trim() ?? '';
    if (!title) {
      return NextResponse.json(
        { error: 'Tên cột không được để trống.' },
        { status: 400 }
      );
    }

    let position =
      typeof body.position === 'number' && Number.isFinite(body.position)
        ? body.position
        : null;
    if (position === null) {
      const maxRes = await query<{ max_pos: number }>(
        `SELECT COALESCE(MAX(position), 0)::double precision AS max_pos
         FROM public.kanban_columns WHERE project_id = $1`,
        [projectId]
      );
      position = Number(maxRes.rows[0]?.max_pos ?? 0) + 1000;
    }

    const wipLimit =
      typeof body.wipLimit === 'number' && Number.isInteger(body.wipLimit) && body.wipLimit > 0
        ? body.wipLimit
        : null;

    const colId = crypto.randomUUID();
    const createdAt = new Date().toISOString();

    await query(
      `INSERT INTO public.kanban_columns (id, project_id, title, position, is_archived, wip_limit, created_at)
       VALUES ($1, $2, $3, $4, FALSE, $5, $6)`,
      [colId, projectId, title, position, wipLimit, createdAt]
    );
    await query('UPDATE public.projects SET updated_at = $1 WHERE id = $2', [
      createdAt,
      projectId,
    ]);

    const column: Column = {
      id: colId,
      projectId,
      title,
      position,
      isArchived: false,
      wipLimit,
      createdAt,
    };

    await logActivity(projectId, auth.user.id, 'column.created', { columnTitle: title });
    emitProjectEvent(projectId, 'column:created', column);

    return NextResponse.json({ column }, { status: 201 });
  } catch {
    return NextResponse.json({ error: 'Không thể tạo cột mới.' }, { status: 400 });
  }
}
