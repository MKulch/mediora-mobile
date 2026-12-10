// MM-6 (Л3): чисте ядро пушів — без react-native і expo, щоб тести ганяли його в Node.
import { discussionRoute } from '../tasks/discussion.ts';

export type PushPermission = { status: 'granted' | 'denied' | 'undetermined'; canAskAgain: boolean };
export type PushBannerKind = 'none' | 'ask' | 'settings';

function pushType(data: unknown): string | null {
  if (data === null || typeof data !== 'object') return null;
  const t = (data as { type?: unknown }).type;
  return typeof t === 'string' ? t : null;
}

// MM-8a (Л2): згадка в чаті з адреси сповіщення (`…?e=message_mention&sid=12…`) — id розмови, інакше null.
function mentionChat(url: unknown): number | null {
  if (typeof url !== 'string') return null;
  const q = url.indexOf('?');
  if (q < 0) return null;
  const params = new Map<string, string>();
  for (const part of url.slice(q + 1).split('#')[0].split('&')) {
    const eq = part.indexOf('=');
    if (eq > 0) params.set(part.slice(0, eq), part.slice(eq + 1));
  }
  if (params.get('e') !== 'message_mention') return null;
  const sid = params.get('sid') ?? '';
  return /^[1-9][0-9]{0,15}$/.test(sid) ? Number(sid) : null;
}

// MM-8a (Л2): тап по пушу (§5.10, §5.12.6): `notification_id` — спершу прочитати; далі маршрут за data.type —
// повідомлення — у розмову за conversation_id (MM-7b), завдання — картка work_item_id (MM-9b), сповіщення — згадка
// в чаті з адреси або «Сповіщення»; тихі (`read`, `attention_read`) — нічого.
export function pushTap(data: unknown): { readId: string | null; route: string | null } {
  const t = pushType(data);
  if (t === null || t === 'read' || t === 'attention_read') return { readId: null, route: null };
  const d = data as { notification_id?: unknown; conversation_id?: unknown; url?: unknown };
  const n = posInt(d.notification_id);
  const readId = n === null ? null : String(n);
  switch (t) {
    case 'message':
    case 'message_mention': {
      const id = posInt(d.conversation_id);
      return { readId, route: id !== null ? '/chat/' + id : '/' };
    }
    case 'task': {
      // MM-9b (Л9): картка work_item_id (§5.13.7); без цілого id — вкладка «Мої завдання».
      // MM-9c (Л12): пуш про повідомлення обговорення (є ціле message_id) — на це повідомлення в обговоренні.
      const td = data as { work_item_id?: unknown; message_id?: unknown };
      const id = posInt(td.work_item_id);
      const mid = posInt(td.message_id);
      if (id !== null && mid !== null) return { readId, route: discussionRoute(id, mid) };
      return { readId, route: id !== null ? '/task/' + id : '/tasks' };
    }
    case 'notification': {
      const chat = mentionChat(d.url);
      return { readId, route: chat !== null ? '/chat/' + chat : '/notifications' };
    }
    default:
      return { readId, route: '/notifications' };
  }
}

export function pushRoute(data: unknown): string | null {
  return pushTap(data).route;
}

// Тихі пуші «прочитано» (§5.11.7) і «розібрано» (§5.12.9, MM-8a) — не показуються.
export function isSilentPush(data: unknown): boolean {
  const t = pushType(data);
  return t === 'read' || t === 'attention_read';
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
function fromTask<T>(payload: unknown, parse: (data: unknown) => T | null): T | null {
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
      const r = parse(c);
      if (r) return r;
    }
    return null;
  } catch {
    return null;
  }
}

export function taskReadPush(payload: unknown): { conversationId: number; upTo: number } | null {
  return fromTask(payload, readPush);
}

// MM-8a (Л2): тихий «розібрано» (§5.12.9) — id рядків «Для мене» рядками; лише цілі > 0, решту пропустити.
export function attentionReadPush(data: unknown): string[] | null {
  if (pushType(data) !== 'attention_read') return null;
  const raw = (data as { attention_item_ids?: unknown }).attention_item_ids;
  if (!Array.isArray(raw)) return null;
  const ids: string[] = [];
  for (const v of raw) {
    const n = posInt(v);
    if (n !== null) ids.push(String(n));
  }
  return ids.length > 0 ? ids : null;
}

export function taskAttentionRead(payload: unknown): string[] | null {
  return fromTask(payload, attentionReadPush);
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

// MM-9c (Л12): пуш про повідомлення в обговоренні завдання, відкритому на екрані, не показується.
export function hideForOpenTask(data: unknown, openTaskId: string | null): boolean {
  if (openTaskId === null || pushType(data) !== 'task') return false;
  const d = data as { work_item_id?: unknown; message_id?: unknown };
  const id = posInt(d.work_item_id);
  return id !== null && posInt(d.message_id) !== null && String(id) === openTaskId;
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

// MM-8a (Л2): сповіщення, у data яких attention_item_id (число чи рядок) — серед розібраних (порівняння рядками).
export function attentionDismiss(presented: readonly Presented[], ids: readonly string[]): string[] {
  if (ids.length === 0) return [];
  const set = new Set(ids);
  const out: string[] = [];
  for (const p of presented) {
    const d = obj(p.data);
    const v = d ? d.attention_item_id : undefined;
    const key = typeof v === 'number' && Number.isInteger(v) && v > 0 ? String(v) : typeof v === 'string' && v !== '' ? v : null;
    if (key !== null && set.has(key)) out.push(p.id);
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
