// MM-7b (Л3): чисте ядро нитки розмови — розбір GET /conversations/:id/messages (§5.11.2), згадки, дні,
// «Нові повідомлення», тексти для читача екрана. Без react-native / expo: тестується node --experimental-strip-types.
import { isInlineImage, isPlayableVideo, plainText } from './richText.ts';
import { changeText } from '../tasks/discussion.ts';

export type Attachment = { id: number; mime_type: string | null; original_filename: string | null; byte_size: number | null };

export type Message = {
  id: number;
  conversation_id: number;
  author: { user_id: number | null; name: string | null; is_me: boolean; avatar_url: string | null };
  body: string | null;
  deleted: boolean;
  edited: boolean;
  created_at: string;
  system_event?: string;
  reply?: { id: number; author: string | null; text: string | null };
  reactions: { glyph: string; count: number; mine: boolean }[];
  mentions: Record<string, string>;
  attachments: Attachment[];
};

export type ThreadPage = { messages: Message[]; hasMore: boolean; nextBefore: number | null; lastReadId: number | null };

export type ThreadItem =
  | { kind: 'day'; key: string; label: string }
  | { kind: 'new'; key: 'new' }
  | { kind: 'msg'; key: string; m: Message; showAuthor: boolean; first: boolean; last: boolean };

type Obj = Record<string, unknown>;
const isObj = (v: unknown): v is Obj => typeof v === 'object' && v !== null && !Array.isArray(v);
const str = (v: unknown): string | null => (typeof v === 'string' ? v : null);
const num = (v: unknown): number | null => (typeof v === 'number' && Number.isFinite(v) ? v : null);
const byId = (a: Message, b: Message) => a.id - b.id;

export function parseMessage(v: unknown): Message | null {
  if (!isObj(v)) return null;
  const id = num(v.id);
  if (id === null || typeof v.created_at !== 'string') return null;
  const a = isObj(v.author) ? v.author : null;
  const deleted = v.deleted === true;
  const mine = new Set(Array.isArray(v.myReactions) ? v.myReactions.filter((g): g is string => typeof g === 'string') : []);
  const reactions: Message['reactions'] = [];
  if (isObj(v.reactionCounts)) {
    for (const [glyph, n] of Object.entries(v.reactionCounts)) {
      const count = num(n);
      if (count !== null && count > 0) reactions.push({ glyph, count, mine: mine.has(glyph) });
    }
  }
  const mentions: Record<string, string> = {};
  if (isObj(v.mentions)) for (const [k, name] of Object.entries(v.mentions)) if (typeof name === 'string') mentions[k] = name;
  const attachments: Attachment[] = [];
  if (!deleted && Array.isArray(v.attachments)) {
    for (const f of v.attachments) {
      if (!isObj(f) || num(f.id) === null) continue;
      attachments.push({ id: f.id as number, mime_type: str(f.mime_type), original_filename: str(f.original_filename), byte_size: num(f.byte_size) });
    }
  }
  const m: Message = {
    id,
    conversation_id: num(v.conversation_id) ?? 0,
    author: { user_id: a ? num(a.user_id) : null, name: a ? str(a.name) : null, is_me: a?.is_me === true, avatar_url: a ? str(a.avatar_url) : null },
    body: deleted ? null : str(v.body),
    deleted,
    edited: v.edited === true,
    created_at: v.created_at,
    reactions,
    mentions,
    attachments,
  };
  if (typeof v.system_event === 'string') m.system_event = v.system_event;
  // MM-9c (Л6): службовий рядок змін завдання — фразою (як «Історія» вебу); сирий JSON ніде не показується.
  if (m.system_event === 'work_item_change' && !deleted) m.body = changeText(m.body);
  const replyId = num(v.reply_to_message_id);
  if (replyId !== null) m.reply = { id: replyId, author: str(v.reply_to_author_name), text: str(v.reply_to_preview) };
  return m;
}

export function parsePage(data: unknown): ThreadPage {
  if (!isObj(data)) return { messages: [], hasMore: false, nextBefore: null, lastReadId: null };
  const messages: Message[] = [];
  if (Array.isArray(data.messages)) for (const r of data.messages) { const m = parseMessage(r); if (m) messages.push(m); }
  messages.sort(byId);
  return { messages, hasMore: data.has_more === true, nextBefore: num(data.next_before), lastReadId: num(data.last_read_message_id) };
}

export function mergeMessages(a: readonly Message[], b: readonly Message[]): Message[] {
  const map = new Map<number, Message>();
  for (const m of a) map.set(m.id, m);
  for (const m of b) map.set(m.id, m);
  return [...map.values()].sort(byId);
}

export function renderBody(m: Message): string {
  if (m.body === null) return '';
  return m.body.replace(/@\[id:(\d+)\]/g, (_, id: string) => (m.mentions[id] ? `@${m.mentions[id]}` : '@…'));
}

const MONTHS = ['січня', 'лютого', 'березня', 'квітня', 'травня', 'червня', 'липня', 'серпня', 'вересня', 'жовтня', 'листопада', 'грудня'];
const two = (n: number) => String(n).padStart(2, '0');
const parse = (iso: string): Date | null => { const d = new Date(iso); return Number.isNaN(d.getTime()) ? null : d; };
const dayStart = (d: Date) => new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime();
const dayKey = (d: Date) => `${d.getFullYear()}-${two(d.getMonth() + 1)}-${two(d.getDate())}`;

// Місцевий час телефона; дні — за календарними датами.
export function dayLabel(iso: string, now: Date): string {
  const d = parse(iso);
  if (!d) return '';
  const days = Math.round((dayStart(now) - dayStart(d)) / 86400000);
  if (days === 0) return 'Сьогодні';
  if (days === 1) return 'Учора';
  const dm = `${d.getDate()} ${MONTHS[d.getMonth()]}`;
  return d.getFullYear() === now.getFullYear() ? dm : `${dm} ${d.getFullYear()}`;
}

export function clockLabel(iso: string): string {
  const d = parse(iso);
  return d ? `${two(d.getHours())}:${two(d.getMinutes())}` : '';
}

export function fileSize(bytes: number | null): string {
  if (bytes === null || !(bytes >= 0)) return '';
  if (bytes < 1024) return `${bytes} Б`;
  if (bytes < 1024 * 1024) return `${Math.ceil(bytes / 1024)} КБ`;
  return `${(bytes / (1024 * 1024)).toFixed(1).replace('.', ',')} МБ`;
}

const sameAuthor = (a: Message, b: Message) =>
  a.author.user_id !== null || b.author.user_id !== null ? a.author.user_id === b.author.user_id : a.author.name === b.author.name;

// MM-7c2 (Л5): серія — сусідні повідомлення одного автора без дня, «Нових повідомлень» і службових між ними,
// з проміжком ≤ 5 хв (невалідна дата — розрив). first — початок серії, last — кінець.
export const SERIES_GAP_MS = 300000;

export function threadItems(messages: readonly Message[], lastReadAtOpen: number | null, isGroup: boolean, now: Date): ThreadItem[] {
  const out: ThreadItem[] = [];
  const border = lastReadAtOpen ?? 0;
  let newPlaced = false;
  let prev: Message | null = null;
  let prevDate: Date | null = null;
  let prevItem: Extract<ThreadItem, { kind: 'msg' }> | null = null;
  let prevDay: string | null = null;
  for (const m of [...messages].sort(byId)) {
    const d = parse(m.created_at);
    const key = d ? dayKey(d) : '';
    let breakRun = false;
    if (key !== prevDay) {
      out.push({ kind: 'day', key: 'day-' + key, label: dayLabel(m.created_at, now) });
      prevDay = key;
      breakRun = true;
    }
    const system = m.system_event !== undefined;
    if (!newPlaced && isNewFor(m, border)) {
      out.push({ kind: 'new', key: 'new' });
      newPlaced = true;
      breakRun = true;
    }
    const joined = !breakRun && prev !== null && !system && prev.system_event === undefined &&
      prev.author.is_me === m.author.is_me && sameAuthor(prev, m) &&
      d !== null && prevDate !== null && Math.abs(d.getTime() - prevDate.getTime()) <= SERIES_GAP_MS;
    if (prevItem) prevItem.last = !joined;
    const first = !joined;
    const item: Extract<ThreadItem, { kind: 'msg' }> = {
      kind: 'msg', key: 'm' + m.id, m, showAuthor: isGroup && !m.author.is_me && !system && first, first, last: true,
    };
    out.push(item);
    prev = m;
    prevDate = d;
    prevItem = item;
  }
  return out;
}

// MM-7h4 (Л2): «нове» для межі — новіше за курсор, не моє і не службове (один критерій для threadItems і посадки).
export function isNewFor(m: Message, border: number): boolean {
  return m.id > border && !m.author.is_me && m.system_event === undefined;
}

// Перше непрочитане (найменший id серед нових) — куди ставити відкриття; немає — null.
export function firstUnreadId(messages: readonly Message[], lastReadAtOpen: number | null): number | null {
  const border = lastReadAtOpen ?? 0;
  let min: number | null = null;
  for (const m of messages) if (isNewFor(m, border) && (min === null || m.id < min)) min = m.id;
  return min;
}

// Непрочитані можуть бути старші за завантажене — треба догрузити до межі. null (ще не читали) — ні.
export function needsOlder(messages: readonly Message[], lastReadAtOpen: number | null, hasMore: boolean): boolean {
  if (lastReadAtOpen === null || !hasMore || messages.length === 0) return false;
  let min = messages[0].id;
  for (const m of messages) if (m.id < min) min = m.id;
  return min > lastReadAtOpen;
}

// MM-7h4 (Л7): «прочитано» — не далі побаченого на екрані; нічого не бачили — null.
export function readTop(messages: readonly Message[], seen: number): number | null {
  const top = maxId(messages);
  if (seen <= 0 || top === null) return null;
  return Math.min(top, seen);
}

export function seenMax(ids: readonly number[]): number {
  let max = 0;
  for (const id of ids) if (id > max) max = id;
  return max;
}

// MM-7h7 (Л5): утримання межі «Нові повідомлення» після першої посадки — поки дорендерюються рядки нижче межі.
// Зупиняється на першому дотику людини, після LAND_HOLD_FIXES виправлень або LAND_HOLD_MS без виправлень.
export const LAND_HOLD_FIXES = 6;
export const LAND_HOLD_MS = 1500;
export type LandHold = { active: boolean; fixes: number; lastAt: number };
export type LandEvent = { type: 'start'; now: number } | { type: 'drag' } | { type: 'stop' } | { type: 'fix'; now: number };

export function landHold(state: LandHold, ev: LandEvent): { next: LandHold; scroll: boolean } {
  if (ev.type === 'start') return { next: { active: true, fixes: 0, lastAt: ev.now }, scroll: false };
  if (ev.type === 'drag' || ev.type === 'stop') return { next: { ...state, active: false }, scroll: false };
  if (!state.active) return { next: state, scroll: false };
  if (state.fixes >= LAND_HOLD_FIXES || ev.now - state.lastAt > LAND_HOLD_MS) return { next: { ...state, active: false }, scroll: false };
  return { next: { active: true, fixes: state.fixes + 1, lastAt: ev.now }, scroll: true };
}

export function maxId(messages: readonly Message[]): number | null {
  let max: number | null = null;
  for (const m of messages) if (max === null || m.id > max) max = m.id;
  return max;
}

export function messageLabel(m: Message): string {
  const clock = clockLabel(m.created_at);
  // MM-7e (Л6): текст без розмітки — з richText (той імпортує звідси лише тип, циклу немає).
  const body = m.deleted ? 'Повідомлення видалено' : plainText(m);
  if (m.system_event !== undefined) return clock ? `${body}. ${clock}` : body;
  let s = `${m.author.is_me ? 'Ти' : m.author.name ?? 'Невідомий'}: ${body}`;
  if (m.reply) s += `. Відповідь на ${m.reply.author ?? 'Невідомий'}${m.reply.text ? `: ${m.reply.text}` : ''}`;
  for (const f of m.attachments) {
    const size = fileSize(f.byte_size);
    // MM-7e (Л7): фото — «Фото: <назва>», без розміру.
    if (isInlineImage(f)) s += `. Фото: ${f.original_filename || 'Файл без назви'}`;
    // MM-7f (Л9): відео — «Відео: <назва>».
    else if (isPlayableVideo(f)) s += `. Відео: ${f.original_filename || 'Файл без назви'}`;
    else s += `. Файл: ${f.original_filename || 'Файл без назви'}${size ? `, ${size}` : ''}`;
  }
  if (m.reactions.length) s += `. Реакції: ${m.reactions.map((r) => `${r.glyph} ${r.count}`).join(', ')}`;
  if (clock) s += `. ${clock}`;
  if (m.edited && !m.deleted) s += ', змінено';
  return s;
}
