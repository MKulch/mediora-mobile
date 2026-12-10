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
// MM-8c (Л7): hasTier2 — крапка «Активності», byTasks — by_source.work_items (чип «Завдання»), як дзвіночок вебу.
export type Unread = { tier0: number; tier1: number; hasTier2: boolean; byTasks: { important: number; activity: number } | null };
export type FeedTab = 'important' | 'activity';
export type FeedSource = 'all' | 'work_items';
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
  const bySource = obj(d.by_source);
  const wi = bySource ? obj(bySource.work_items) : null;
  return {
    tier0: num(d.tier0), tier1: num(d.tier1), hasTier2: d.hasTier2 === true,
    byTasks: wi ? { important: num(wi.important), activity: num(wi.activity) } : null,
  };
}

// Вкладка стрічки (§5.14.2): «Активність» — лише Tier 2, «Важливі» — усе інше.
export function inTab(item: { tier: number }, tab: FeedTab): boolean {
  return tab === 'activity' ? item.tier === 2 : item.tier !== 2;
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

export function badgeOf(m: Mode, v: Counts | Pick<Unread, 'tier0' | 'tier1'> | null): { count: number; dot: boolean } {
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

// Куди веде рядок: розмова — чат, завдання — картка (MM-9b; кривий id — «Мої завдання»); решта — поки нікуди.
export function rowTarget(subjectType: string, subjectId: string | null): string | null {
  const ok = subjectId !== null && /^[1-9][0-9]{0,15}$/.test(subjectId);
  if (subjectType === 'conversation') return ok ? '/chat/' + subjectId : null;
  if (subjectType === 'work_item') return ok ? '/task/' + subjectId : '/tasks';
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

// MM-8b (Л2): дії рядка «Для мене» (§5.12.4) — лише за дією людини; тексти — як у вебі (meta.ts).
export type ActionKey = 'open' | 'done' | 'ack' | 'snooze' | 'unsnooze' | 'resnooze' | 'mute' | 'unmute';
export const ACTION_LABELS: Record<ActionKey, string> = {
  open: 'Відкрити',
  done: 'Готово',
  ack: 'Зрозуміло',
  snooze: 'Відкласти',
  unsnooze: 'Повернути зараз',
  resnooze: 'Змінити час',
  mute: 'Не стежити',
  unmute: 'Стежити знову',
};

export function rowActions(row: AttnRow, section: Section): ActionKey[] {
  const snoozed = section === 'snoozed';
  // Без доступу до предмета — лише прибрати рядок.
  if (!row.access) return snoozed ? [] : ['done'];
  const out: ActionKey[] = [];
  if (rowTarget(row.subject_type, row.subject_id)) out.push('open');
  if (!snoozed) out.push('done');
  if (row.subject_type === 'notification' && !snoozed) out.push('ack');
  if (snoozed) out.push('unsnooze', 'resnooze');
  else out.push('snooze');
  const subject = row.subject_type !== 'notification' && row.subject_id !== null;
  if (row.can_mute && !row.muted && subject) out.push('mute');
  if (row.muted) out.push('unmute');
  return out;
}

// «Відкласти»: межа — зараз + 30 днів (§5.12.4; сервер ще обрізає до терміну зобов'язання).
const DAY_MS = 86400000;
export const SNOOZE_MAX_MS = 30 * DAY_MS;
export type SnoozeOption = { label: string; until: string | null; hint: string };

export function whenHint(d: Date): string {
  return `${WEEKDAYS[d.getDay()]}, ${d.getHours()}:${two(d.getMinutes())}`;
}

const at9 = (now: Date, addDays: number) => new Date(now.getFullYear(), now.getMonth(), now.getDate() + addDays, 9, 0, 0, 0);

export function snoozeOptions(now: Date): SnoozeOption[] {
  const out: SnoozeOption[] = [];
  const in3 = new Date(now.getTime() + 3 * 3600000);
  out.push({ label: 'Через 3 години', until: in3.toISOString(), hint: whenHint(in3) });
  // Найближчий наступний понеділок; у неділю «Завтра» збігається з ним — лишається понеділок.
  const toMonday = ((1 - now.getDay() + 7) % 7) || 7;
  if (toMonday !== 1) {
    const tomorrow = at9(now, 1);
    out.push({ label: 'Завтра о 9:00', until: tomorrow.toISOString(), hint: whenHint(tomorrow) });
  }
  const monday = at9(now, toMonday);
  out.push({ label: 'У понеділок о 9:00', until: monday.toISOString(), hint: whenHint(monday) });
  out.push({ label: 'Обрати дату й час…', until: null, hint: '' });
  return out;
}

// Своя дата й час: пізніше за зараз і не далі +30 днів, інакше null (кнопка неактивна).
export function customUntil(day: Date, hour: number, now: Date): string | null {
  const d = new Date(day.getFullYear(), day.getMonth(), day.getDate(), hour, 0, 0, 0);
  const diff = d.getTime() - now.getTime();
  if (!(diff > 0) || diff > SNOOZE_MAX_MS) return null;
  return d.toISOString();
}

export function customDays(now: Date): Date[] {
  const out: Date[] = [];
  for (let i = 0; i <= 30; i++) out.push(new Date(now.getFullYear(), now.getMonth(), now.getDate() + i));
  return out;
}

export const customHours: readonly number[] = [8, 9, 10, 11, 12, 13, 14, 15, 16, 17, 18, 19, 20];

const MONTHS = ['січ.', 'лют.', 'бер.', 'квіт.', 'трав.', 'черв.', 'лип.', 'серп.', 'вер.', 'жовт.', 'лист.', 'груд.'];

// «Сьогодні», «Завтра», далі «пн, 15 груд.».
export function dayLabel(day: Date, now: Date): string {
  const d0 = new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime();
  const d1 = new Date(day.getFullYear(), day.getMonth(), day.getDate()).getTime();
  const n = Math.round((d1 - d0) / DAY_MS);
  if (n === 0) return 'Сьогодні';
  if (n === 1) return 'Завтра';
  return `${WEEKDAYS[day.getDay()]}, ${day.getDate()} ${MONTHS[day.getMonth()]}`;
}

// Відмова сервера на дію — зрозумілим текстом (правило 403; тексти вебу).
const ACTION_ERRORS: Record<string, string> = {
  has_obligations: 'Тут ще є справа для тебе. Відкрий і заверши її — тоді рядок закриється.',
  cannot_mute: 'Від цього не відписатися: воно стосується тебе напряму.',
  not_objectless: 'Ця дія лише для сповіщень без предмета. Відкрий предмет і розберися там.',
  bad_until: 'Цей час не підходить. Обери момент у майбутньому, не далі ніж за 30 днів.',
};

export function actionError(code: string | null, status: number | null): string {
  if (code && ACTION_ERRORS[code]) return ACTION_ERRORS[code];
  if (status === 404) return 'Цього рядка вже немає. Онови список.';
  if (status === null || status === 0) return "Немає зв'язку із сервером. Перевір інтернет і спробуй ще раз.";
  return 'Не вдалося виконати дію. Спробуй ще раз трохи згодом.';
}

// «Розібране» й «Активність» — сторінки за next (§5.12.2), лише в пам'яті.
export type View = 'active' | 'done' | 'activity';
export type DoneRow = AttnRow & { done_at: string | null };
export type ActivityItem = {
  key: string;
  item_id: string;
  subject_type: string;
  subject_id: string | null;
  actor_user_id: number | null;
  actor_name: string;
  title: string;
  text: string;
  created_at: string | null;
  reason: string | null;
  event: string;
};
export type Page<T> = { items: T[]; next: string | null };

export function parsePage(data: unknown, view: 'done'): Page<DoneRow>;
export function parsePage(data: unknown, view: 'activity'): Page<ActivityItem>;
export function parsePage(data: unknown, view: 'done' | 'activity'): Page<DoneRow> | Page<ActivityItem> {
  const d = obj(data) ?? {};
  const list = Array.isArray(d.items) ? d.items : [];
  const next = strOrNull(d.next);
  if (view === 'done') {
    const items: DoneRow[] = [];
    for (const v of list) {
      // Секція розібраного рядка ні на що не впливає (побачене — лише «Чекають» і «Нове»).
      const row = parseRow(v, 'seen_today');
      if (row) items.push({ ...row, done_at: strOrNull((v as Record<string, unknown>).done_at) });
    }
    return { items, next };
  }
  const items: ActivityItem[] = [];
  for (const v of list) {
    const r = obj(v);
    const itemId = r ? idStr(r.item_id) : null;
    if (!r || itemId === null) continue;
    // Поля події — у last або на самому елементі.
    const l = obj(r.last) ?? r;
    const created = strOrNull(l.created_at);
    items.push({
      key: idStr(l.notification_id) ?? `${itemId}|${created ?? ''}`,
      item_id: itemId,
      subject_type: str(r.subject_type),
      subject_id: idStr(r.subject_id),
      actor_user_id: intOrNull(l.actor_user_id),
      actor_name: str(l.actor_name),
      title: str(l.title),
      text: str(l.text),
      created_at: created,
      reason: strOrNull(l.reason),
      event: str(l.event),
    });
  }
  return { items, next };
}

export function removeRow(a: Attention, id: string): Attention {
  let out: Attention | null = null;
  for (const s of SECTIONS) {
    if (a[s].some((r) => r.id === id)) {
      out = out ?? { ...a };
      out[s] = a[s].filter((r) => r.id !== id);
    }
  }
  return out ?? a;
}

// Подія потоку (§5.12.9): notification — лічильник (і секції, якщо вкладка відкрита); attention_changed — секції.
export function liveKind(ev: { type: string }): 'counts' | 'sections' | null {
  if (ev.type === 'notification') return 'counts';
  if (ev.type === 'attention_changed') return 'sections';
  return null;
}
