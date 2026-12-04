import { EventEmitter } from 'node:events';

export interface ProjectRealtimeEvent {
  type: string;
  projectId: string;
  payload: unknown;
  timestamp: string;
}

const globalForRealtime = globalThis as typeof globalThis & {
  __fieldboardRealtime?: EventEmitter;
};

function getHub(): EventEmitter {
  if (!globalForRealtime.__fieldboardRealtime) {
    const emitter = new EventEmitter();
    emitter.setMaxListeners(200);
    globalForRealtime.__fieldboardRealtime = emitter;
  }
  return globalForRealtime.__fieldboardRealtime;
}

export function emitProjectEvent(
  projectId: string,
  eventType: string,
  payload: unknown
): void {
  const hub = getHub();
  const event: ProjectRealtimeEvent = {
    type: eventType,
    projectId,
    payload,
    timestamp: new Date().toISOString(),
  };
  hub.emit(`project:${projectId}`, event);
}

export function subscribeProjectEvents(
  projectId: string,
  cb: (event: ProjectRealtimeEvent) => void
): () => void {
  const hub = getHub();
  const channel = `project:${projectId}`;
  hub.on(channel, cb);
  return () => {
    hub.off(channel, cb);
  };
}
