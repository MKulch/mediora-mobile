// MM-7d (Л8): шина подій потоку (і тихого «прочитано») для списку й відкритої нитки — лише в пам'яті.
export type LiveEvent = { type: string; data: Record<string, unknown> };

const listeners = new Set<(ev: LiveEvent) => void>();

export function onLive(fn: (ev: LiveEvent) => void): () => void {
  listeners.add(fn);
  return () => { listeners.delete(fn); };
}

export function emitLive(ev: LiveEvent): void {
  for (const fn of [...listeners]) {
    try { fn(ev); } catch { /* виняток слухача не зупиняє інших */ }
  }
}
