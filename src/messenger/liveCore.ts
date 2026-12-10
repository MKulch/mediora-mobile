// MM-7d (Л5): чисте ядро «живого» месенджера — події потоку в нитці, дочитування через since (§5.11.5),
// «друкує…», «прочитано». Без react-native / expo: тестується node --experimental-strip-types.
import { mergeMessages, parseMessage } from './threadCore.ts';
import type { Message } from './threadCore.ts';

type Obj = Record<string, unknown>;
const isObj = (v: unknown): v is Obj => typeof v === 'object' && v !== null && !Array.isArray(v);
const intPos = (v: unknown): number | null => (typeof v === 'number' && Number.isInteger(v) && v > 0 ? v : null);

// Повідомлення з потоку сформоване з погляду автора (server.js shapeMessengerMessage) — «моє» перерахувати.
export function liveMessage(raw: unknown, meId: string | null): Message | null {
  const m = parseMessage(raw);
  if (!m) return null;
  const mine = meId !== null && m.author.user_id !== null && String(m.author.user_id) === meId;
  return { ...m, author: { ...m.author, is_me: mine } };
}

export type LiveKind = 'message' | 'message_edited' | 'message_deleted';

export function applyLive(messages: readonly Message[], m: Message, kind: LiveKind): Message[] {
  if (kind === 'message') return mergeMessages(messages, [m]);
  const i = messages.findIndex((x) => x.id === m.id);
  if (i < 0) return messages as Message[];
  const old = messages[i];
  // Реакції в події — автора; беремо зі своєї копії.
  const next: Message = kind === 'message_edited'
    ? { ...m, reactions: old.reactions }
    : { ...old, deleted: true, body: null, attachments: [], reply: undefined, reactions: old.reactions };
  const out = messages.slice();
  out[i] = next;
  return out;
}

export type SinceChange = Message | { tombstone: number };

const SINCE_RE = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}(:\d{2}(\.\d{1,6})?)?(Z|[+-]\d{2}:?\d{2})$/;

export function parseSincePage(data: unknown): { changes: SinceChange[]; hasMore: boolean; serverTime: string | null } {
  if (!isObj(data)) return { changes: [], hasMore: false, serverTime: null };
  const changes: SinceChange[] = [];
  if (Array.isArray(data.messages)) {
    for (const r of data.messages) {
      if (isObj(r) && r.deleted_at != null && r.author === undefined) {
        const id = intPos(r.id);
        if (id !== null) changes.push({ tombstone: id });
        continue;
      }
      const m = parseMessage(r);
      if (m) changes.push(m);
    }
  }
  const st = typeof data.server_time === 'string' && SINCE_RE.test(data.server_time) ? data.server_time : null;
  return { changes, hasMore: data.has_more === true, serverTime: st };
}

export function applySince(messages: readonly Message[], changes: readonly SinceChange[]): Message[] {
  let out = messages.slice();
  const fresh: Message[] = [];
  for (const c of changes) {
    if ('tombstone' in c) {
      const i = out.findIndex((x) => x.id === c.tombstone);
      if (i >= 0) out[i] = { ...out[i], deleted: true, body: null, attachments: [], reactions: [], mentions: {}, reply: undefined };
    } else fresh.push(c);
  }
  if (fresh.length) out = mergeMessages(out, fresh);
  return out;
}

export function initialSince(messages: readonly Message[]): string | null {
  let max: number | null = null;
  for (const m of messages) {
    const t = Date.parse(m.created_at);
    if (Number.isFinite(t) && (max === null || t > max)) max = t;
  }
  return max === null ? null : new Date(max - 120000).toISOString();
}

// «друкує…»
export const TYPING_TTL_MS = 4000;
export type Typing = ReadonlyMap<number, { name: string; until: number }>;

export function typingAdd(t: Typing, ev: { user_id: unknown; name: unknown }, meId: string | null, now: number): Typing {
  const uid = intPos(ev.user_id);
  if (uid === null || typeof ev.name !== 'string' || ev.name.trim() === '') return t;
  if (meId !== null && String(uid) === meId) return t;
  const next = new Map(t);
  next.set(uid, { name: ev.name.trim(), until: now + TYPING_TTL_MS });
  return next;
}

export function typingDrop(t: Typing, userId: number): Typing {
  if (!t.has(userId)) return t;
  const next = new Map(t);
  next.delete(userId);
  return next;
}

export function typingNames(t: Typing, now: number): string[] {
  const out: string[] = [];
  for (const v of t.values()) if (v.until > now) out.push(v.name);
  return out;
}

export function typingLabel(names: readonly string[]): string | null {
  if (names.length === 0) return null;
  if (names.length === 1) return `${names[0]} друкує…`;
  if (names.length === 2) return `${names[0]} і ${names[1]} друкують…`;
  return 'Кілька людей друкують…';
}

export function typingThrottle(lastSentAt: number | null, now: number, draft: string): boolean {
  if (draft.trim() === '') return false;
  return lastSentAt === null || now - lastSentAt >= 3000;
}

// MM-7h9 (Л2): режим «Хто прочитав повідомлення» (MOBILE.md §5.14.7). Свій — завжди names;
// зовнішній — read_receipts відповіді, без поля чи зі сміттям — none (безпечний дефолт, правило 111).
export type Receipts = 'names' | 'count' | 'none';

export function receiptsMode(data: unknown, external: boolean): Receipts {
  if (!external) return 'names';
  const v = isObj(data) ? data.read_receipts : undefined;
  return v === 'names' || v === 'count' || v === 'none' ? v : 'none';
}

// «прочитано»: user_id → last_read_message_id (без мене).
// count: чужі рядки без user_id — під синтетичними ключами -1, -2, … у порядку відповіді; none — порожньо.
export function readMap(data: unknown, meId: string | null, mode: Receipts): Map<number, number> {
  const map = new Map<number, number>();
  if (mode === 'none' || !isObj(data) || !Array.isArray(data.participants)) return map;
  let anon = 0;
  for (const p of data.participants) {
    if (!isObj(p)) continue;
    const last = intPos(p.last_read_message_id);
    if (mode === 'count' && p.user_id === null) {
      if (last !== null) map.set(-(++anon), last);
      continue;
    }
    const uid = intPos(p.user_id);
    if (uid === null || last === null || (meId !== null && String(uid) === meId)) continue;
    map.set(uid, last);
  }
  return map;
}

// MM-7h9 (Л2): особиста в режимі count — подія read без user_id піднімає єдиного анонімного читача.
export function readBumpAnon(map: ReadonlyMap<number, number>, upTo: unknown): Map<number, number> {
  const to = intPos(upTo);
  if (to === null) return map as Map<number, number>;
  let key = -1;
  for (const k of map.keys()) if (k < 0) { key = k; break; }
  if ((map.get(key) ?? 0) >= to) return map as Map<number, number>;
  const next = new Map(map);
  next.set(key, to);
  return next;
}

export function viewedLabel(n: number): string {
  return `Переглянули: ${n}`;
}

export function readBump(map: ReadonlyMap<number, number>, ev: { user_id: unknown; up_to_message_id: unknown }, meId: string | null): Map<number, number> {
  const uid = intPos(ev.user_id);
  const upTo = intPos(ev.up_to_message_id);
  if (uid === null || upTo === null || (meId !== null && String(uid) === meId)) return map as Map<number, number>;
  if ((map.get(uid) ?? 0) >= upTo) return map as Map<number, number>;
  const next = new Map(map);
  next.set(uid, upTo);
  return next;
}

// MM-7f (Л4): у групі — мініаватари читачів (seenHeads), тож позначка лише в особистій.
export function receipt(messages: readonly Message[], map: ReadonlyMap<number, number>, isGroup: boolean): { messageId: number; label: string } | null {
  if (isGroup) return null;
  for (let i = messages.length - 1; i >= 0; i--) {
    const m = messages[i];
    if (!m.author.is_me || m.system_event !== undefined) continue;
    let read = false;
    for (const v of map.values()) if (v >= m.id) { read = true; break; }
    return { messageId: m.id, label: read ? 'Прочитано' : 'Надіслано' };
  }
  return null;
}

// MM-7f (Л2): кнопка «вниз» — список перевернутий, offsetY = відстань від низу.
export const FAB_OFFSET = 400;

export function showJump(offsetY: number): boolean {
  return offsetY > FAB_OFFSET;
}

// Нові вхідні з id > sinceId — без моїх і службових.
export function newCount(messages: readonly Message[], sinceId: number | null): number {
  if (sinceId === null) return 0;
  let n = 0;
  for (const m of messages) if (m.id > sinceId && !m.author.is_me && m.system_event === undefined) n++;
  return n;
}

// MM-7f (Л4): читачі в групі — імена й аватари з read-state (§5.11.2; часу прочитання сервер не віддає).
export type Reader = { user_id: number; name: string; avatar_url: string | null };

export function readerInfo(data: unknown, meId: string | null): Map<number, Reader> {
  const map = new Map<number, Reader>();
  if (!isObj(data) || !Array.isArray(data.participants)) return map;
  for (const p of data.participants) {
    if (!isObj(p)) continue;
    const uid = intPos(p.user_id);
    if (uid === null || (meId !== null && String(uid) === meId)) continue;
    const name = typeof p.name === 'string' && p.name.trim() !== '' ? p.name.trim() : 'Невідомий';
    map.set(uid, { user_id: uid, name, avatar_url: typeof p.avatar_url === 'string' ? p.avatar_url : null });
  }
  return map;
}

// Кожен читач — під останнім НЕ службовим повідомленням з id ≤ last_read; нижче завантажених — пропуск.
export function seenHeads(messages: readonly Message[], reads: ReadonlyMap<number, number>): Map<number, number[]> {
  const out = new Map<number, number[]>();
  if (messages.length === 0) return out;
  const sorted = messages.slice().sort((a, b) => a.id - b.id);
  const minId = sorted[0].id;
  const real = sorted.filter((m) => m.system_event === undefined);
  const placed: { uid: number; last: number; at: number }[] = [];
  for (const [uid, last] of reads) {
    if (last < minId) continue;
    let at: number | null = null;
    for (let i = real.length - 1; i >= 0; i--) if (real[i].id <= last) { at = real[i].id; break; }
    if (at !== null) placed.push({ uid, last, at });
  }
  placed.sort((a, b) => b.last - a.last || a.uid - b.uid);
  for (const p of placed) {
    const list = out.get(p.at);
    if (list) list.push(p.uid);
    else out.set(p.at, [p.uid]);
  }
  return out;
}

// MM-7g2 (Л2): мініаватари — під серією. ends: messageId → id останнього повідомлення його серії.
// Джерела обходяться від більшого id до меншого: читачі пізнішого повідомлення мають більший last_read,
// тож порядок seenHeads зберігається; повтори відкидаються; вхідні мапи не змінюються.
// MM-7h10 (Л2): під кінець серії — лише хто дочитав до кінця (reads[uid] ≥ end); інакше — під своїм k.
export function liftToSeriesEnd(
  heads: ReadonlyMap<number, number[]>,
  ends: ReadonlyMap<number, number>,
  reads: ReadonlyMap<number, number>,
): Map<number, number[]> {
  const out = new Map<number, number[]>();
  const keys = [...heads.keys()].sort((a, b) => b - a);
  for (const k of keys) {
    const end = ends.get(k);
    for (const uid of heads.get(k) ?? []) {
      const last = reads.get(uid);
      const to = end !== undefined && last !== undefined && last >= end ? end : k;
      const list = out.get(to) ?? [];
      if (!list.includes(uid)) list.push(uid);
      out.set(to, list);
    }
  }
  return out;
}

// Для списку «Прочитали»: усі, хто дочитав до messageId включно.
export function readersOf(messageId: number, reads: ReadonlyMap<number, number>): number[] {
  const out: number[] = [];
  for (const [uid, last] of reads) if (last >= messageId) out.push(uid);
  return out;
}

export function headsLabel(names: readonly string[], total: number): string {
  if (total > 3) return `Прочитали: ${names.slice(0, 3).join(', ')} і ще ${total - 3}`;
  return `Прочитали: ${names.slice(0, total).join(', ')}`;
}
