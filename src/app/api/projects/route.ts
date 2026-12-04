import crypto from 'node:crypto';
import { NextRequest, NextResponse } from 'next/server';
import { withTransaction } from '@/lib/db';
import { requireUser } from '@/lib/auth';
import { listProjectsForUser } from '@/lib/queries';
import { logActivity } from '@/lib/activity';
import type { Column, ProjectSummary } from '@/lib/types';

export const dynamic = 'force-dynamic';

const DEFAULT_COLUMNS = ['Cần làm', 'Đang làm', 'Chờ duyệt', 'Hoàn thành'];

export async function GET(req: NextRequest) {
  const auth = await requireUser(req);
  if (auth.error) return auth.error;

  const projects = await listProjectsForUser(auth.user.id);
  return NextResponse.json({ projects }, { status: 200 });
}

export async function POST(req: NextRequest) {
  const auth = await requireUser(req);
  if (auth.error) return auth.error;

  try {
    const body = (await req.json()) as {
      name?: string;
      description?: string;
      cover?: string | null;
    };

    const name = body.name?.trim() ?? '';
    const description = body.description?.trim() ?? '';
    const cover = body.cover ?? '/covers/blueprint-grid.svg';

    if (!name) {
      return NextResponse.json(
        { error: 'Tên dự án không được để trống.' },
        { status: 400 }
      );
    }

    const projectId = crypto.randomUUID();
    const now = new Date().toISOString();
    const columns: Column[] = [];

    await withTransaction(async (client) => {
      await client.query(
        `INSERT INTO public.projects (id, name, description, cover, owner_id, created_at, updated_at)
         VALUES ($1, $2, $3, $4, $5, $6, $7)`,
        [projectId, name, description, cover, auth.user.id, now, now]
      );

      await client.query(
        `INSERT INTO public.project_members (project_id, user_id, role, joined_at)
         VALUES ($1, $2, 'leader', $3)`,
        [projectId, auth.user.id, now]
      );

      for (let idx = 0; idx < DEFAULT_COLUMNS.length; idx++) {
        const title = DEFAULT_COLUMNS[idx];
        const colId = crypto.randomUUID();
        const position = (idx + 1) * 1000;
        await client.query(
          `INSERT INTO public.kanban_columns (id, project_id, title, position, created_at)
           VALUES ($1, $2, $3, $4, $5)`,
          [colId, projectId, title, position, now]
        );
        columns.push({
          id: colId,
          projectId,
          title,
          position,
          isArchived: false,
          wipLimit: null,
          createdAt: now,
        });
      }
    });

    await logActivity(projectId, auth.user.id, 'project.created', {
      projectName: name,
    });

    const project: ProjectSummary = {
      id: projectId,
      name,
      description,
      cover,
      ownerId: auth.user.id,
      createdAt: now,
      updatedAt: now,
      role: 'leader',
      memberCount: 1,
      taskCount: 0,
      doneCount: 0,
    };

    return NextResponse.json({ project, columns }, { status: 201 });
  } catch {
    return NextResponse.json(
      { error: 'Không thể tạo dự án mới.' },
      { status: 400 }
    );
  }
}
