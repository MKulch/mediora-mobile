// MM-8a (Л4): чисте ядро вкладки «Сповіщення» — без react-native і expo, щоб тести ганяли його в Node.
// Контракт — Медіора docs/mobile/MOBILE.md §5.12 («Для мене»), §5.12.7 (стрічка), §5.14 (зовнішній).
// Усі id — рядками (§5.12.1), крім last.actor_user_id (число).

export type Section = 'waiting' | 'fresh' | 'seen_today' | 'snoozed';
export const SECTIONS: readonly Section[] = ['waiting', 'fresh', 'seen_today', 'snoozed'];
export const SECTION_TITLES: Record<Section, string> = {
  waiting: 'Чекають на тебе',
  fresh: 'Нове',
  seen_today: 'Побачене сьогодні',
  snoozed: 'Відкладене',
};

export type AttnLast = {
  notification_id: string | null;
  event: string;
  actor_user_id: number | null;
  actor_name: string;
  title: string;
  text: string;
  created_at: string | null;
  reason: string | null;
  message_id: string | null;
  chat_header: string | null;
  is_group: boolean;
  chat_avatar_url: string | null;
};

export type AttnRow = {
  id: string;
  section: Section;
  subject_type: string;
  subject_id: string | null;
  title: string;
  missing: boolean;
  access: boolean;
  reasons: string[];
  last_event_at: string | null;
  loudness: 'loud' | 'quiet' | 'silent';
  seen: boolean;
  changes: number;
  snoozed_until: string | null;
  muted: boolean;
  can_mute: boolean;
  last: AttnLast | null;
};

export type Attention = Record<Section, AttnRow[]>;
export type Counts = { loud: number; dot: boolean; write: boolean };
export type Unread = { tier0: number; tier1: number };
export type FeedItem = {
  id: string;
  event: string;
  subject_type: string;
  subject_id: string | null;
  title: string;
  text: string;
  actor_name: string;
  actor_user_id: number | null;
  chat_header: string | null;
  read_at: string | null;
  created_at: string | null;
  tier: number;
};
export type Feed = { items: FeedItem[]; count: number };
export type Mode = 'attention' | 'feed';

const obj = (v: unknown): Record<string, unknown> | null => (v !== null && typeof v === 'object' && !Array.isArray(v) ? v as Record<string, unknown> : null);
const str = (v: unknown): string => (typeof v === 'string' ? v : '');
const strOrNull = (v: unknown): string | null => (typeof v === 'string' && v !== '' ? v : null);
// id рядком: рядок чи ціле число; інше — null.
export function idStr(v: unknown): string | null {
  if (typeof v === 'string') return v !== '' ? v : null;
  if (typeof v === 'number' && Number.isInteger(v)) return String(v);
  return null;
}
const num = (v: unknown): number => (typeof v === 'number' && Number.isFinite(v) ? v : 0);
const intOrNull = (v: unknown): number | null => (typeof v === 'number' && Number.isInteger(v) ? v : null);

function parseLast(v: unknown): AttnLast | null {
  const l = obj(v);
  if (!l) return null;
  return {
    notification_id: idStr(l.notification_id),
    event: str(l.event),
    actor_user_id: intOrNull(l.actor_user_id),
    actor_name: str(l.actor_name),
    title: str(l.title),
    text: str(l.text),
    created_at: strOrNull(l.created_at),
    reason: strOrNull(l.reason),
    message_id: idStr(l.message_id),
    chat_header: strOrNull(l.chat_header),
    is_group: l.is_group === true,
    chat_avatar_url: strOrNull(l.chat_avatar_url),
  };
}

function parseRow(v: unknown, section: Section): AttnRow | null {
  const r = obj(v);
  if (!r) return null;
  const id = idStr(r.id);
  if (id === null) return null;
  const loud = r.loudness;
  return {
    id,
    section,
    subject_type: str(r.subject_type),
    subject_id: idStr(r.subject_id),
    title: str(r.title),
    missing: r.missing === true,
    access: r.access !== false,
    reasons: Array.isArray(r.reasons) ? r.reasons.filter((x): x is string => typeof x === 'string') : [],
    last_event_at: strOrNull(r.last_event_at),
    loudness: loud === 'loud' || loud === 'silent' ? loud : 'quiet',
    seen: r.seen === true,
    changes: num(r.changes),
    snoozed_until: strOrNull(r.snoozed_until),
    muted: r.muted === true,
    can_mute: r.can_mute === true,
    last: parseLast(r.last),
  };
}

export function parseAttention(data: unknown): Attention {
  const d = obj(data);
  const out: Attention = { waiting: [], fresh: [], seen_today: [], snoozed: [] };
  if (!d) return out;
  for (const s of SECTIONS) {
    const list = d[s];
    if (!Array.isArray(list)) continue;
    for (const v of list) {
      const row = parseRow(v, s);
      if (row) out[s].push(row);
    }
  }
  return out;
}

export function parseCounts(data: unknown): Counts {
  const d = obj(data) ?? {};
  return { loud: num(d.loud), dot: d.dot === true || num(d.dot) > 0, write: d.write !== false };
}

export function parseUnread(data: unknown): Unread {
  const d = obj(data) ?? {};
  return { tier0: num(d.tier0), tier1: num(d.tier1) };
}

export function parseFeed(data: unknown): Feed {
  const d = obj(data) ?? {};
  const items: FeedItem[] = [];
  if (Array.isArray(d.items)) {
    for (const v of d.items) {
      const r = obj(v);
      const id = r ? idStr(r.id) : null;
      if (!r || id === null) continue;
      const p = obj(r.payload) ?? {};
      items.push({
        id,
        event: str(r.event),
        subject_type: str(r.subject_type),
        subject_id: idStr(r.subject_id),
        title: str(p.title) || 'Сповіщення',
        text: str(p.text),
        actor_name: str(p.actor_name),
        actor_user_id: intOrNull(r.actor_user_id),
        chat_header: strOrNull(p.chat_header),
        read_at: strOrNull(r.read_at),
        created_at: strOrNull(r.created_at),
        // Без tier — як гучне (0): прочитується лише дією людини, не переглядом.
        tier: typeof r.tier === 'number' ? r.tier : 0,
      });
    }
  }
  return { items, count: num(d.count) };
}

// Назви типів і причини — як у вебі (web/src/lib/attention/meta.ts).
const TYPE_NAMES: Record<string, string> = {
  work_item: 'Завдання',
  conversation: 'Розмова',
  space: 'Простір',
  lead: 'Лід',
  event: 'Подія',
  reminder: 'Нагадування',
  approval_request: 'Погодження',
  notification: 'Сповіщення',
};

export function typeName(subjectType: string): string {
  return TYPE_NAMES[subjectType] ?? 'Сповіщення';
}

// Порядок сили — найсильніша першою.
const REASONS: [string, string][] = [
  ['must_ack', 'потрібне твоє підтвердження'],
  ['mention', 'тебе згадали'],
  ['assignee', 'ти відповідальний'],
  ['acceptor', 'ти приймаєш роботу'],
  ['approver', 'ти погоджуєш'],
  ['admin', 'ти адміністратор'],
  ['author', 'ти автор'],
  ['operator', 'ти оператор звернень'],
  ['invited', 'тебе запрошено'],
  ['voter', 'ти можеш проголосувати'],
  ['collaborator', 'ти учасник'],
  ['owner', 'ти власник'],
  ['member', 'ти учасник'],
  ['participant', 'ти учасник'],
  ['watcher', 'ти спостерігач'],
  ['commented', 'ти коментував'],
  ['audience', 'допис для тебе особисто'],
  ['manual', 'ти стежиш'],
  ['system', 'службове сповіщення'],
];
const REASON_TEXT = new Map(REASONS);
const REASON_RANK = new Map(REASONS.map(([k], i) => [k, i]));

export function reasonText(reason: string | null | undefined, subjectType: string): string {
  if (!reason) return '';
  if (subjectType === 'work_item') {
    if (reason === 'author') return 'ти постановник';
    if (reason === 'collaborator') return 'ти співвиконавець';
  }
  if (subjectType === 'conversation' && (reason === 'member' || reason === 'participant')) return 'ти учасник розмови';
  return REASON_TEXT.get(reason) ?? '';
}

// Найсильніша відома причина; невідомі коди — не показувати.
export function topReason(reasons: readonly string[]): string | null {
  let best: string | null = null;
  let rank = Infinity;
  for (const r of reasons) {
    const i = REASON_RANK.get(r);
    if (i !== undefined && i < rank) {
      rank = i;
      best = r;
    }
  }
  return best;
}

// Заголовок рядка: без предмета — last.title || title; з предметом — title; розмова без назви — автор; інакше — тип.
export function rowHead(row: AttnRow): string {
  const noSubject = row.subject_id === null;
  let head = noSubject ? (row.last?.title || row.title) : row.title;
  if (!head && row.subject_type === 'conversation') head = row.last?.actor_name ?? '';
  if (!head) head = typeName(row.subject_type);
  return row.changes >= 2 ? `${head} · ${row.changes}` : head;
}

export function rowLine(row: AttnRow): string {
  return row.last ? (row.last.text || row.last.title) : '';
}

// Стрічка: автор — якщо сповіщення не має заголовка розмови (там автор уже в заголовку).
export function feedAuthor(item: FeedItem): string {
  return item.chat_header ? '' : item.actor_name;
}

export function mode(external: boolean, write: boolean): Mode {
  if (external) return 'feed';
  return write === false ? 'feed' : 'attention';
}

export function badgeOf(m: Mode, v: Counts | Unread | null): { count: number; dot: boolean } {
  if (!v) return { count: 0, dot: false };
  if (m === 'attention' && 'loud' in v) return { count: v.loud, dot: v.dot };
  if (m === 'feed' && 'tier0' in v) return { count: v.tier0, dot: v.tier1 > 0 };
  return { count: 0, dot: false };
}

export const SEEN_LIMIT = 200;

// §5.12.4: побачене — лише рядки «Чекають» і «Нове», ще не побачені й не надіслані; пакет ≤ 200.
export function seenBatch(visible: readonly { id: string; section: string; seen: boolean }[], sent: ReadonlySet<string>): string[] {
  const out: string[] = [];
  const taken = new Set<string>();
  for (const v of visible) {
    if (out.length >= SEEN_LIMIT) break;
    if (v.section !== 'waiting' && v.section !== 'fresh') continue;
    if (v.seen !== false || sent.has(v.id) || taken.has(v.id)) continue;
    taken.add(v.id);
    out.push(v.id);
  }
  return out;
}

// Стрічка: тихі (tier ≠ 0) непрочитані прочитуються, щойно побачені; ≤ 200.
export function feedSeen(visible: readonly FeedItem[], sent: ReadonlySet<string>): string[] {
  const out: string[] = [];
  for (const v of visible) {
    if (out.length >= SEEN_LIMIT) break;
    if (v.tier === 0 || v.read_at !== null || sent.has(v.id) || out.includes(v.id)) continue;
    out.push(v.id);
  }
  return out;
}

// Куди веде рядок: розмова — чат, завдання — «Мої завдання»; решта — поки нікуди (браузер — MM-8c).
export function rowTarget(subjectType: string, subjectId: string | null): string | null {
  if (subjectType === 'conversation') return subjectId !== null && /^[1-9][0-9]{0,15}$/.test(subjectId) ? '/chat/' + subjectId : null;
  if (subjectType === 'work_item') return '/tasks';
  return null;
}

const WEEKDAYS = ['нд', 'пн', 'вт', 'ср', 'чт', 'пт', 'сб'];
const two = (n: number) => (n < 10 ? '0' + n : String(n));

// «відкладено до пн, 9:00»; далі ніж за тиждень — дата.
export function snoozeText(iso: string | null, now: Date): string {
  if (!iso) return '';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '';
  const time = `${d.getHours()}:${two(d.getMinutes())}`;
  const days = (d.getTime() - now.getTime()) / 86400000;
  const when = days < 6.5 ? WEEKDAYS[d.getDay()] : `${two(d.getDate())}.${two(d.getMonth() + 1)}`;
  return `відкладено до ${when}, ${time}`;
}

// Локальна позначка побаченого після успіху seen-batch.
export function markSeen(a: Attention, ids: ReadonlySet<string>): Attention {
  if (ids.size === 0) return a;
  const out = { ...a };
  for (const s of ['waiting', 'fresh'] as const) {
    if (a[s].some((r) => ids.has(r.id) && !r.seen)) out[s] = a[s].map((r) => (ids.has(r.id) ? { ...r, seen: true } : r));
  }
  return out;
}

export function markFeedRead(items: readonly FeedItem[], ids: ReadonlySet<string> | 'all', at: string): FeedItem[] {
  return items.map((it) => (it.read_at === null && (ids === 'all' || ids.has(it.id)) ? { ...it, read_at: at } : it));
}
