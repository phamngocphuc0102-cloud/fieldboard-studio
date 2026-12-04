import { NextRequest } from 'next/server';
import { requireProjectMember, requireUser } from '@/lib/auth';
import { subscribeProjectEvents } from '@/lib/realtime';

export const dynamic = 'force-dynamic';
export const runtime = 'nodejs';

export async function GET(
  req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  const auth = await requireUser(req);
  if (auth.error) return auth.error;

  const { id: projectId } = await context.params;
  const memberCheck = await requireProjectMember(projectId, auth.user.id);
  if (memberCheck.error) return memberCheck.error;

  const encoder = new TextEncoder();
  let cleanup: (() => void) | null = null;

  const stream = new ReadableStream<Uint8Array>({
    start(controller) {
      let closed = false;

      const safeEnqueue = (chunk: string) => {
        if (closed) return;
        try {
          controller.enqueue(encoder.encode(chunk));
        } catch {
          doCleanup();
        }
      };

      const unsubscribe = subscribeProjectEvents(projectId, (event) => {
        safeEnqueue(`data: ${JSON.stringify(event)}\n\n`);
      });

      const pingInterval = setInterval(() => {
        safeEnqueue(`: ping ${Date.now()}\n\n`);
      }, 20000);

      const doCleanup = () => {
        if (closed) return;
        closed = true;
        clearInterval(pingInterval);
        unsubscribe();
        req.signal.removeEventListener('abort', doCleanup);
        try {
          controller.close();
        } catch {
          // already closed
        }
      };

      cleanup = doCleanup;
      req.signal.addEventListener('abort', doCleanup);

      safeEnqueue(
        `data: ${JSON.stringify({
          type: 'connected',
          projectId,
          payload: { userId: auth.user.id },
          timestamp: new Date().toISOString(),
        })}\n\n`
      );
    },
    cancel() {
      cleanup?.();
    },
  });

  return new Response(stream, {
    status: 200,
    headers: {
      'Content-Type': 'text/event-stream; charset=utf-8',
      'Cache-Control': 'no-cache, no-transform',
      Connection: 'keep-alive',
      'X-Accel-Buffering': 'no',
    },
  });
}
