// MM-6 (Л3): чисте ядро пушів — без react-native і expo, щоб тести ганяли його в Node.

export type PushPermission = { status: 'granted' | 'denied' | 'undetermined'; canAskAgain: boolean };
export type PushBannerKind = 'none' | 'ask' | 'settings';

function pushType(data: unknown): string | null {
  if (data === null || typeof data !== 'object') return null;
  const t = (data as { type?: unknown }).type;
  return typeof t === 'string' ? t : null;
}

// Маршрут за data.type (§5.10): повідомлення — у розмову за conversation_id (MM-7b), завдання — вкладка.
export function pushRoute(data: unknown): string | null {
  const t = pushType(data);
  if (t === null) return null;
  switch (t) {
    case 'message':
    case 'message_mention': {
      const id = (data as { conversation_id?: unknown }).conversation_id;
      return typeof id === 'number' && Number.isInteger(id) && id > 0 ? '/chat/' + id : '/';
    }
    case 'task':
      return '/tasks';
    case 'read':
      return null;
    default:
      return '/notifications';
  }
}

// Тихий пуш «прочитано» (§5.11.7) — не показується.
export function isSilentPush(data: unknown): boolean {
  return pushType(data) === 'read';
}

// Вигляд, який приймає сервер (§5.9, 400 bad_push_token): до 256 знаків, непорожні дужки.
export function isExpoPushToken(s: unknown): boolean {
  return typeof s === 'string' && s.length <= 256 && /^(?:ExponentPushToken|ExpoPushToken)\[[^\]]+\]$/.test(s);
}

// Картка дозволу: null — пуші недоступні (Expo Go, web).
export function bannerFor(perm: PushPermission | null, dismissed: boolean): PushBannerKind {
  if (perm === null || perm.status === 'granted' || dismissed) return 'none';
  if (perm.status === 'undetermined') return 'ask';
  return perm.canAskAgain ? 'ask' : 'settings';
}

// MM-7d (Л6): шторка. Тихий «прочитано» (§5.11.7) і пуш повідомлення (§5.10) — лише з цілими id > 0.
const posInt = (v: unknown): number | null => (typeof v === 'number' && Number.isInteger(v) && v > 0 ? v : null);

export function readPush(data: unknown): { conversationId: number; upTo: number } | null {
  if (pushType(data) !== 'read') return null;
  const d = data as { conversation_id?: unknown; up_to_message_id?: unknown };
  const conversationId = posInt(d.conversation_id);
  const upTo = posInt(d.up_to_message_id);
  return conversationId === null || upTo === null ? null : { conversationId, upTo };
}

// MM-7f2 (Л8): тихий «прочитано» у фоновій задачі — Android: дані в `data.dataString` (JSON-рядок), iOS: полями `data`
// або вкладено в `data.body`; відповідь на тап (`actionIdentifier`) — не наш випадок. Ніколи не кидає.
const obj = (v: unknown): Record<string, unknown> | null => (v !== null && typeof v === 'object' ? v as Record<string, unknown> : null);
export function taskReadPush(payload: unknown): { conversationId: number; upTo: number } | null {
  try {
    const p = obj(payload);
    if (!p || 'actionIdentifier' in p) return null;
    const data = obj(p.data);
    const candidates: unknown[] = [];
    if (data && typeof data.dataString === 'string') {
      try { candidates.push(JSON.parse(data.dataString)); } catch { /* кривий рядок — пропустити */ }
    }
    candidates.push(data, data ? obj(data.body) : null, p);
    for (const c of candidates) {
      const r = readPush(c);
      if (r) return r;
    }
    return null;
  } catch {
    return null;
  }
}

export function chatPush(data: unknown): { conversationId: number; messageId: number } | null {
  const t = pushType(data);
  if (t !== 'message' && t !== 'message_mention') return null;
  const d = data as { conversation_id?: unknown; message_id?: unknown };
  const conversationId = posInt(d.conversation_id);
  const messageId = posInt(d.message_id);
  return conversationId === null || messageId === null ? null : { conversationId, messageId };
}

// MM-7g2 (Л3): пуш про повідомлення в розмові, відкритій на екрані, не показується; решта — як була.
export function hideForOpenChat(data: unknown, openId: number | null): boolean {
  if (openId === null) return false;
  const c = chatPush(data);
  return c !== null && c.conversationId === openId;
}

export type Presented = { id: string; data: unknown };

// Сповіщення розмови з message_id ≤ upTo.
export function toDismiss(presented: readonly Presented[], conversationId: number, upTo: number): string[] {
  const out: string[] = [];
  for (const p of presented) {
    const c = chatPush(p.data);
    if (c && c.conversationId === conversationId && c.messageId <= upTo) out.push(p.id);
  }
  return out;
}

// Уже прочитані за списком розмов (conversation_id → last_read_message_id).
export function staleIds(presented: readonly Presented[], lastRead: ReadonlyMap<number, number>): string[] {
  const out: string[] = [];
  for (const p of presented) {
    const c = chatPush(p.data);
    if (!c) continue;
    const last = lastRead.get(c.conversationId);
    if (last !== undefined && c.messageId <= last) out.push(p.id);
  }
  return out;
}
