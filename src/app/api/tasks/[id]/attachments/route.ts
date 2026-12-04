import crypto from 'node:crypto';
import { NextRequest, NextResponse } from 'next/server';
import { query } from '@/lib/db';
import { requireProjectMember, requireUser } from '@/lib/auth';
import { getTaskById } from '@/lib/queries';
import { logActivity } from '@/lib/activity';
import { emitProjectEvent } from '@/lib/realtime';
import type { TaskAttachment } from '@/lib/types';

export const dynamic = 'force-dynamic';

const MAX_FILE_BYTES = 3 * 1024 * 1024; // 3MB

function computeDataUrlByteSize(dataUrl: string): number | null {
  if (!dataUrl.startsWith('data:')) return null;
  const commaIdx = dataUrl.indexOf(',');
  if (commaIdx === -1) return null;
  const meta = dataUrl.slice(5, commaIdx);
  const payload = dataUrl.slice(commaIdx + 1);
  if (meta.endsWith(';base64')) {
    return Buffer.from(payload, 'base64').byteLength;
  }
  try {
    return Buffer.byteLength(decodeURIComponent(payload), 'utf8');
  } catch {
    return Buffer.byteLength(payload, 'utf8');
  }
}

export async function POST(
  req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  const auth = await requireUser(req);
  if (auth.error) return auth.error;

  const { id: taskId } = await context.params;
  const existing = await getTaskById(taskId);
  if (!existing) {
    return NextResponse.json({ error: 'Không tìm thấy công việc.' }, { status: 404 });
  }

  const memberCheck = await requireProjectMember(existing.projectId, auth.user.id);
  if (memberCheck.error) return memberCheck.error;

  try {
    let fileName = '';
    let mimeType = 'application/octet-stream';
    let fileSize = 0;
    let dataUrl = '';

    const contentType = req.headers.get('content-type') ?? '';
    if (contentType.includes('multipart/form-data')) {
      const formData = await req.formData();
      const file = formData.get('file');
      if (!(file instanceof File)) {
        return NextResponse.json(
          { error: 'Vui lòng chọn tệp đính kèm hợp lệ.' },
          { status: 400 }
        );
      }

      const explicitName = formData.get('fileName');
      fileName =
        typeof explicitName === 'string' && explicitName.trim()
          ? explicitName.trim().slice(0, 200)
          : file.name.trim().slice(0, 200) || 'tep-dinh-kem';
      mimeType = file.type || 'application/octet-stream';

      const buffer = Buffer.from(await file.arrayBuffer());
      fileSize = buffer.byteLength;
      if (fileSize <= 0) {
        return NextResponse.json(
          { error: 'Tệp đính kèm rỗng.' },
          { status: 400 }
        );
      }
      if (fileSize > MAX_FILE_BYTES) {
        return NextResponse.json(
          { error: 'Tệp đính kèm vượt quá giới hạn tối đa 3MB.' },
          { status: 413 }
        );
      }

      dataUrl = `data:${mimeType};base64,${buffer.toString('base64')}`;
    } else {
      const body = (await req.json()) as {
        fileName?: string;
        mimeType?: string;
        dataUrl?: string;
      };

      fileName = body.fileName?.trim().slice(0, 200) ?? '';
      mimeType = body.mimeType?.trim() || 'application/octet-stream';
      dataUrl = body.dataUrl ?? '';

      if (!fileName || !dataUrl) {
        return NextResponse.json(
          { error: 'Thiếu tên tệp hoặc dữ liệu tệp đính kèm.' },
          { status: 400 }
        );
      }

      const decodedSize = computeDataUrlByteSize(dataUrl);
      if (decodedSize === null || decodedSize <= 0) {
        return NextResponse.json(
          { error: 'Định dạng Data URL của tệp không hợp lệ.' },
          { status: 400 }
        );
      }
      if (decodedSize > MAX_FILE_BYTES) {
        return NextResponse.json(
          { error: 'Tệp đính kèm vượt quá giới hạn tối đa 3MB.' },
          { status: 413 }
        );
      }
      fileSize = decodedSize;
    }

    const attachmentId = crypto.randomUUID();
    const now = new Date().toISOString();

    await query(
      `INSERT INTO public.task_attachments
         (id, task_id, uploaded_by, file_name, mime_type, file_size, data_url, created_at)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8)`,
      [attachmentId, taskId, auth.user.id, fileName, mimeType, fileSize, dataUrl, now]
    );

    await query('UPDATE public.tasks SET updated_at = $1 WHERE id = $2', [now, taskId]);
    await query('UPDATE public.projects SET updated_at = $1 WHERE id = $2', [
      now,
      existing.projectId,
    ]);

    const attachment: TaskAttachment = {
      id: attachmentId,
      taskId,
      uploadedBy: auth.user.id,
      uploadedByName: auth.user.fullName,
      fileName,
      mimeType,
      fileSize,
      dataUrl,
      createdAt: now,
    };

    const task = (await getTaskById(taskId))!;
    await logActivity(existing.projectId, auth.user.id, 'attachment.added', {
      taskId,
      taskTitle: existing.title,
      fileName,
    });
    emitProjectEvent(existing.projectId, 'task:updated', task);

    return NextResponse.json({ attachment, task }, { status: 201 });
  } catch {
    return NextResponse.json(
      { error: 'Không thể tải tệp đính kèm lên.' },
      { status: 400 }
    );
  }
}
