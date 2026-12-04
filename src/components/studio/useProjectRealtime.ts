'use client';

import { useEffect, useRef, useState } from 'react';
import type {
  ActivityLog,
  Column,
  Member,
  Project,
  ProjectDetailData,
  Task,
} from '@/lib/types';

export type RealtimeStatus = 'connecting' | 'connected' | 'reconnecting';

export interface ProjectRealtimeHandlers {
  initialUpdatedAt?: string;
  onFullSync?: (data: ProjectDetailData) => void;
  onTaskCreated?: (task: Task) => void;
  onTaskUpdated?: (task: Task) => void;
  onTaskMoved?: (task: Task) => void;
  onTaskDeleted?: (payload: { id: string; projectId: string; columnId: string }) => void;
  onColumnCreated?: (column: Column) => void;
  onColumnUpdated?: (column: Column) => void;
  onColumnDeleted?: (payload: { id: string; projectId: string }) => void;
  onMembersUpdated?: (payload: { members: Member[] }) => void;
  onProjectUpdated?: (project: Project) => void;
  onProjectDeleted?: () => void;
  onActivity?: (activity: ActivityLog) => void;
  onNotification?: () => void;
}

export function broadcastProjectSync(projectId: string): void {
  if (typeof window === 'undefined' || typeof BroadcastChannel === 'undefined') return;
  try {
    const channel = new BroadcastChannel(`fieldboard:project:${projectId}`);
    channel.postMessage({ type: 'sync', at: Date.now() });
    channel.close();
  } catch {
    // Ignore BroadcastChannel errors in restricted contexts
  }
}

export function useProjectRealtime(
  projectId: string,
  handlers: ProjectRealtimeHandlers
): RealtimeStatus {
  const [status, setStatus] = useState<RealtimeStatus>('connecting');
  const handlersRef = useRef(handlers);
  handlersRef.current = handlers;

  const lastUpdatedAtRef = useRef<string>(handlers.initialUpdatedAt ?? '');

  useEffect(() => {
    if (handlers.initialUpdatedAt) {
      lastUpdatedAtRef.current = handlers.initialUpdatedAt;
    }
  }, [handlers.initialUpdatedAt]);

  useEffect(() => {
    if (!projectId) return;

    let es: EventSource | null = null;
    let bc: BroadcastChannel | null = null;
    let closed = false;
    let reconnectTimer: ReturnType<typeof setTimeout> | null = null;
    let syncTimer: ReturnType<typeof setInterval> | null = null;
    let syncInFlight = false;

    const runSync = async (force = false) => {
      if (closed || syncInFlight) return;
      if (!force && typeof document !== 'undefined' && document.visibilityState !== 'visible') {
        return;
      }
      syncInFlight = true;
      try {
        const sinceQuery =
          !force && lastUpdatedAtRef.current
            ? `?since=${encodeURIComponent(lastUpdatedAtRef.current)}`
            : '';
        const res = await fetch(
          `/api/projects/${encodeURIComponent(projectId)}/sync${sinceQuery}`,
          { cache: 'no-store' }
        );
        if (!res.ok) return;
        const body = (await res.json()) as {
          changed?: boolean;
          updatedAt?: string | null;
          projectData?: ProjectDetailData | null;
        };
        if (closed) return;
        if (body.updatedAt) {
          lastUpdatedAtRef.current = body.updatedAt;
        }
        if (body.changed && body.projectData) {
          lastUpdatedAtRef.current = body.projectData.project.updatedAt;
          handlersRef.current.onFullSync?.(body.projectData);
          handlersRef.current.onNotification?.();
        }
      } catch {
        // Ignore transient sync error; next tick will retry
      } finally {
        syncInFlight = false;
      }
    };

    const connectSse = () => {
      if (closed) return;
      setStatus('connecting');
      es = new EventSource(`/api/projects/${encodeURIComponent(projectId)}/events`);

      es.onopen = () => {
        if (!closed) setStatus('connected');
      };

      es.onmessage = (event) => {
        if (closed) return;
        try {
          const parsed = JSON.parse(event.data) as {
            type: string;
            payload: unknown;
            timestamp?: string;
          };
          const h = handlersRef.current;
          if (parsed.timestamp) {
            lastUpdatedAtRef.current = parsed.timestamp;
          }

          switch (parsed.type) {
            case 'connected':
              setStatus('connected');
              break;
            case 'task:created':
              h.onTaskCreated?.(parsed.payload as Task);
              break;
            case 'task:updated':
              h.onTaskUpdated?.(parsed.payload as Task);
              break;
            case 'task:moved':
              h.onTaskMoved?.(parsed.payload as Task);
              break;
            case 'task:deleted':
              h.onTaskDeleted?.(
                parsed.payload as { id: string; projectId: string; columnId: string }
              );
              break;
            case 'column:created':
              h.onColumnCreated?.(parsed.payload as Column);
              break;
            case 'column:updated':
              h.onColumnUpdated?.(parsed.payload as Column);
              break;
            case 'column:deleted':
              h.onColumnDeleted?.(parsed.payload as { id: string; projectId: string });
              break;
            case 'member:updated':
              h.onMembersUpdated?.(parsed.payload as { members: Member[] });
              break;
            case 'project:updated':
              h.onProjectUpdated?.(parsed.payload as Project);
              break;
            case 'project:deleted':
              h.onProjectDeleted?.();
              break;
            case 'activity':
              h.onActivity?.(parsed.payload as ActivityLog);
              break;
            case 'notification:created':
              h.onNotification?.();
              if (typeof window !== 'undefined') {
                window.dispatchEvent(new Event('fieldboard:notifications-refresh'));
              }
              break;
            default:
              break;
          }
        } catch {
          // Ignore malformed keepalive or parse error
        }
      };

      es.onerror = () => {
        if (closed) return;
        setStatus('reconnecting');
        es?.close();
        es = null;
        if (reconnectTimer) clearTimeout(reconnectTimer);
        reconnectTimer = setTimeout(() => {
          connectSse();
        }, 4000);
      };
    };

    connectSse();

    // Same-browser instant sync via BroadcastChannel
    if (typeof BroadcastChannel !== 'undefined') {
      try {
        bc = new BroadcastChannel(`fieldboard:project:${projectId}`);
        bc.onmessage = () => {
          void runSync(true);
        };
      } catch {
        bc = null;
      }
    }

    // 5-second visibility-aware sync polling for cross-instance Vercel Serverless updates
    syncTimer = setInterval(() => {
      if (typeof document !== 'undefined' && document.visibilityState === 'visible') {
        void runSync(false);
      }
    }, 5000);

    const handleVisibility = () => {
      if (document.visibilityState === 'visible') {
        void runSync(false);
      }
    };
    const handleFocus = () => {
      void runSync(false);
    };

    if (typeof document !== 'undefined') {
      document.addEventListener('visibilitychange', handleVisibility);
    }
    if (typeof window !== 'undefined') {
      window.addEventListener('focus', handleFocus);
    }

    return () => {
      closed = true;
      if (reconnectTimer) clearTimeout(reconnectTimer);
      if (syncTimer) clearInterval(syncTimer);
      if (typeof document !== 'undefined') {
        document.removeEventListener('visibilitychange', handleVisibility);
      }
      if (typeof window !== 'undefined') {
        window.removeEventListener('focus', handleFocus);
      }
      bc?.close();
      es?.close();
    };
  }, [projectId]);

  return status;
}
