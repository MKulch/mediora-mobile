// MM-7g2 (Л5): кеш ниток — ЛИШЕ в пам'яті, поки працює застосунок (правило 400: нічого на диск).
// До 10 розмов (найдавніше використана — геть), у кожній — не більше 50 найновіших повідомлень.
// Вихід із входу — clearThreads(); epoch відсікає відповіді, що прийшли після очищення.
import type { Message } from './threadCore';

export type CachedThread = { messages: Message[]; lastReadId: number | null; hasMore: boolean };

export const MAX_THREADS = 10;
export const MAX_MESSAGES = 50;

const cache = new Map<number, CachedThread>();
let epoch = 0;

export function putThread(id: number, t: CachedThread): void {
  const sorted = [...t.messages].sort((a, b) => a.id - b.id);
  const cut = sorted.length > MAX_MESSAGES;
  cache.delete(id);
  cache.set(id, { messages: cut ? sorted.slice(-MAX_MESSAGES) : sorted, lastReadId: t.lastReadId, hasMore: t.hasMore || cut });
  while (cache.size > MAX_THREADS) {
    const oldest = cache.keys().next().value;
    if (oldest === undefined) break;
    cache.delete(oldest);
  }
}

// get оновлює давність використання.
export function getThread(id: number): CachedThread | null {
  const t = cache.get(id);
  if (!t) return null;
  cache.delete(id);
  cache.set(id, t);
  return t;
}

export function clearThreads(): void {
  cache.clear();
  epoch += 1;
}

export function threadEpoch(): number {
  return epoch;
}
