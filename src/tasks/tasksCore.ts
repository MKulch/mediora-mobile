// MM-9a (Л3): чисте ядро вкладки «Мої завдання» — без RN і expo (тест tests/tasks.test.ts).
// Контракт — Медіора docs/mobile/MOBILE.md §5.13.1, §5.13.2, §5.13.4, зовнішній — §5.14.4. Слова й логіка — як веб «Завдань».

export type Scope = 'mine' | 'doing' | 'assigned' | 'accepting' | 'helping' | 'watching' | 'managing' | 'all';
export type StatusFilter = 'open' | 'new' | 'in_progress' | 'in_acceptance' | 'deferred' | 'done' | 'all';
export type Sort = 'due' | 'due_desc' | 'created' | 'activity';
export type Groups = 'due' | 'none';
export type Person = { id: string; name: string; avatar_url: string | null };

// Рядок списку: поля §5.13.1, що показуємо. Вітрина зовнішнього (§5.14.4) — відсутні поля стають null / [] / false.
export type TaskRow = {
  id: string;
  status: string;
  status_title: string | null;
  is_open: boolean;
  space_id: string | null;
  space_name: string | null;
  client_id: string | null;
  client_name: string | null;
  title: string;
  due_at: string | null;
  is_important: boolean;
  has_visible_children: boolean;
  subtasks_total: number | null;
  subtasks_done: number | null;
  checklist_total: number | null;
  checklist_done: number | null;
  unread_count: number | null;
  muted: boolean;
  has_unread_notif: boolean;
  has_signal: boolean;
  assignee: Person | null;
  author: Person | null;
  tags: string[];
};

export type Unread = { count: number; tabs: Partial<Record<Scope, number>> };

export type ListQuery = {
  scope: Scope;
  status: StatusFilter;
  sort: Sort;
  q: string;
  clientId: string | null;
  tag: string | null;
  assigneeId: string | null;
  signal: boolean;
  limit: number;
  offset: number;
};

// Вигляд (пам'ятається) і фільтри (лише в пам'яті).
export type TasksView = { scope: Scope; status: StatusFilter; sort: Sort; groups: Groups };
export type Filters = {
  client: { id: string; name: string } | null;
  tag: string | null;
  assignee: { id: string; name: string } | null;
  signal: boolean;
};
export const NO_FILTERS: Filters = { client: null, tag: null, assignee: null, signal: false };

// MM-9c (Л4): події потоку, що оновлюють список і лічильники; work_item_message — бульбашка обговорення в рядку наживо.
export const TASKS_LIVE_TYPES: ReadonlySet<string> = new Set(['notification', 'attention_changed', 'work_item_read', 'resync', 'work_item_message']);

const SCOPES: readonly Scope[] = ['doing', 'mine', 'assigned', 'accepting', 'helping', 'watching', 'managing', 'all'];
const EXTERNAL_SCOPES: readonly Scope[] = ['mine', 'assigned', 'accepting', 'watching', 'all'];
const STATUSES: readonly StatusFilter[] = ['open', 'new', 'in_progress', 'in_acceptance', 'deferred', 'done', 'all'];
const SORTS: readonly Sort[] = ['due', 'due_desc', 'created', 'activity'];

// MM-9b: розбірники спільні з карткою (taskCard.ts).
export const obj = (v: unknown): Record<string, unknown> | null =>
  v !== null && typeof v === 'object' && !Array.isArray(v) ? (v as Record<string, unknown>) : null;
export const str = (v: unknown): string | null => (typeof v === 'string' && v !== '' ? v : null);
export const idStr = (v: unknown): string | null => {
  if (typeof v === 'string') return v !== '' ? v : null;
  if (typeof v === 'number' && Number.isInteger(v)) return String(v);
  return null;
};
const count = (v: unknown): number | null => (typeof v === 'number' && Number.isFinite(v) && v >= 0 ? Math.floor(v) : null);

export function person(v: unknown): Person | null {
  const o = obj(v);
  if (!o) return null;
  const id = idStr(o.id);
  if (!id) return null;
  return { id, name: str(o.name) ?? '', avatar_url: str(o.avatar_url) };
}

function row(v: unknown): TaskRow | null {
  const o = obj(v);
  if (!o) return null;
  const id = idStr(o.id);
  const title = str(o.title);
  if (!id || !title) return null;
  const status = str(o.status) ?? 'new';
  return {
    id,
    status,
    status_title: str(o.status_title),
    is_open: typeof o.is_open === 'boolean' ? o.is_open : status !== 'done',
    space_id: idStr(o.space_id),
    space_name: str(o.space_name),
    client_id: idStr(o.client_id),
    client_name: str(o.client_name),
    title,
    due_at: str(o.due_at),
    is_important: o.is_important === true,
    has_visible_children: o.has_visible_children === true,
    subtasks_total: count(o.subtasks_total),
    subtasks_done: count(o.subtasks_done),
    checklist_total: count(o.checklist_total),
    checklist_done: count(o.checklist_done),
    unread_count: count(o.unread_count),
    muted: o.muted === true,
    has_unread_notif: o.has_unread_notif === true,
    has_signal: o.has_signal === true,
    assignee: person(o.assignee),
    author: person(o.author),
    tags: Array.isArray(o.tags) ? o.tags.filter((t): t is string => typeof t === 'string' && t !== '') : [],
  };
}

export function parseList(data: unknown): { items: TaskRow[]; hasMore: boolean; canManage: boolean | null } {
  const o = obj(data);
  const raw = o && Array.isArray(o.items) ? o.items : [];
  const items: TaskRow[] = [];
  const have = new Set<string>();
  for (const v of raw) {
    const r = row(v);
    if (r && !have.has(r.id)) { have.add(r.id); items.push(r); }
  }
  return { items, hasMore: o?.has_more === true, canManage: typeof o?.can_manage === 'boolean' ? o.can_manage : null };
}

export function parseUnread(data: unknown): Unread {
  const o = obj(data);
  const tabsRaw = obj(o?.tabs);
  const tabs: Partial<Record<Scope, number>> = {};
  if (tabsRaw) {
    for (const s of SCOPES) {
      const n = count(tabsRaw[s]);
      if (n !== null) tabs[s] = n;
    }
  }
  return { count: count(o?.count) ?? 0, tabs };
}

export const SCOPE_LABELS: Record<Scope, string> = {
  doing: 'Роблю',
  mine: 'Мої',
  assigned: 'Доручив',
  accepting: 'Приймаю',
  helping: 'Допомагаю',
  watching: 'Спостерігаю',
  managing: 'Керую',
  all: 'Усі',
};

// Співробітник — як веб («Керую» — лише після can_manage: true); зовнішній — лише ключі tabs з unread-count (§5.14.4),
// до першої відповіді — усі п'ять його вкладок.
export function scopesFor(external: boolean, canManage: boolean | null, tabs: Partial<Record<Scope, number>> | null): Scope[] {
  if (external) {
    if (!tabs || Object.keys(tabs).length === 0) return [...EXTERNAL_SCOPES];
    return EXTERNAL_SCOPES.filter((s) => s in tabs);
  }
  return SCOPES.filter((s) => s !== 'managing' || canManage === true);
}

export function defaultScope(external: boolean): Scope {
  return external ? 'mine' : 'doing';
}

export function normalizeScope(saved: unknown, list: readonly Scope[]): Scope {
  if (typeof saved === 'string' && (list as readonly string[]).includes(saved)) return saved as Scope;
  if (list.includes('doing')) return 'doing';
  if (list.includes('mine')) return 'mine';
  return list[0] ?? 'mine';
}

export const DEFAULT_VIEW: TasksView = { scope: 'doing', status: 'open', sort: 'due', groups: 'due' };

// Збережений вигляд (JSON з AsyncStorage): биті дані — типові; вкладку звіряє normalizeScope.
export function parseView(raw: string | null, list: readonly Scope[]): TasksView {
  let o: Record<string, unknown> | null = null;
  try {
    o = raw ? obj(JSON.parse(raw)) : null;
  } catch {
    o = null;
  }
  const status = typeof o?.status === 'string' && (STATUSES as readonly string[]).includes(o.status) ? o.status as StatusFilter : 'open';
  const sort = typeof o?.sort === 'string' && (SORTS as readonly string[]).includes(o.sort) ? o.sort as Sort : 'due';
  const groups: Groups = o?.groups === 'none' ? 'none' : 'due';
  return { scope: normalizeScope(o?.scope, list), status, sort, groups };
}

export const STATUS_LABELS: Record<StatusFilter, string> = {
  open: 'Відкриті',
  new: 'Нове',
  in_progress: 'В роботі',
  in_acceptance: 'На прийнятті',
  deferred: 'Відкладено',
  done: 'Завершено',
  all: 'Усі',
};
export const STATUS_FILTERS: readonly StatusFilter[] = STATUSES;

// Запасні назви статусу (довідник Медіори, міграція 135), коли сервер не дав status_title.
export const STATUS_TITLES: Record<string, string> = {
  new: 'Нове',
  in_progress: 'В роботі',
  in_acceptance: 'На прийнятті',
  done: 'Завершено',
  deferred: 'Відкладено',
};

// MM-9b (Л7): значок статусу — спільний для рядка списку й картки (назва Ionicons і токен кольору).
export type StatusIcon = { name: 'ellipse-outline' | 'contrast' | 'radio-button-on' | 'checkmark-circle' | 'pause-circle-outline'; color: 'textMuted' | 'warning' | 'accentText' | 'success' };
const STATUS_ICONS: Record<string, StatusIcon> = {
  new: { name: 'ellipse-outline', color: 'textMuted' },
  in_progress: { name: 'contrast', color: 'warning' },
  in_acceptance: { name: 'radio-button-on', color: 'accentText' },
  done: { name: 'checkmark-circle', color: 'success' },
  deferred: { name: 'pause-circle-outline', color: 'textMuted' },
};
export function statusIcon(status: string): StatusIcon {
  return STATUS_ICONS[status] ?? STATUS_ICONS.new;
}

export const SORT_LABELS: Record<Sort, string> = {
  due: 'За терміном',
  due_desc: 'Термін — з кінця',
  created: 'Нові',
  activity: 'Активність',
};
export const SORTS_LIST: readonly Sort[] = SORTS;

// Рядок запиту списку завдань (§5.13.1): кожне значення — encodeURIComponent; порожні не шлються.
export function listQueryString(q: ListQuery): string {
  const parts: [string, string | null][] = [
    ['scope', q.scope],
    ['status', q.status],
    ['sort', q.sort],
    ['q', q.q !== '' ? q.q : null],
    ['client_id', q.clientId],
    ['tag', q.tag],
    ['assignee_id', q.assigneeId],
    ['signal', q.signal ? '1' : null],
    ['limit', String(q.limit)],
    ['offset', String(q.offset)],
  ];
  return parts.filter(([, v]) => v !== null && v !== '').map(([k, v]) => `${k}=${encodeURIComponent(v as string)}`).join('&');
}

// Запит поточного вигляду. Зовнішньому — лише ключі його вітрини: без tag, assignee_id і signal (§5.14.4).
export function queryFor(view: TasksView, filters: Filters, q: string, external: boolean, limit: number, offset: number): ListQuery {
  return {
    scope: view.scope,
    status: view.status,
    sort: view.sort,
    q,
    clientId: filters.client ? filters.client.id : null,
    tag: external ? null : filters.tag,
    assigneeId: external ? null : filters.assignee ? filters.assignee.id : null,
    signal: external ? false : filters.signal,
    limit,
    offset,
  };
}

export function filterCount(f: Filters, external: boolean): number {
  if (external) return f.client ? 1 : 0;
  return (f.client ? 1 : 0) + (f.tag ? 1 : 0) + (f.assignee ? 1 : 0) + (f.signal ? 1 : 0);
}

// Пошук: обрізка, ≤ 12 слів (§5.13.1), коротше 2 знаків — без пошуку.
export function clampQ(q: string): string {
  const words = q.trim().split(/\s+/).filter(Boolean).slice(0, 12);
  const s = words.join(' ');
  return s.length < 2 ? '' : s;
}

// Значення фільтрів «Клієнт» і «Тег» — з рядків, що траплялись (маршрутів довідника в контракті немає).
export type Choice = { id: string; name: string };
const byName = (a: Choice, b: Choice) => a.name.localeCompare(b.name, 'uk');
export function mergeClients(prev: readonly Choice[], rows: readonly TaskRow[]): Choice[] {
  const map = new Map(prev.map((c) => [c.id, c]));
  let changed = false;
  for (const r of rows) {
    if (r.client_id && r.client_name && !map.has(r.client_id)) { map.set(r.client_id, { id: r.client_id, name: r.client_name }); changed = true; }
  }
  return changed ? [...map.values()].sort(byName) : [...prev];
}
export function mergeTags(prev: readonly string[], rows: readonly TaskRow[]): string[] {
  const set = new Set(prev);
  let changed = false;
  for (const r of rows) for (const t of r.tags) if (!set.has(t)) { set.add(t); changed = true; }
  return changed ? [...set].sort((a, b) => a.localeCompare(b, 'uk')) : [...prev];
}

// «Термін без години» — 23:59 чи 00:00 локального часу (як веб isDayOnly): годину не показуємо, мить терміну — кінець дня.
export function isDayOnly(d: Date): boolean {
  const h = d.getHours();
  const m = d.getMinutes();
  return (h === 23 && m === 59) || (h === 0 && m === 0);
}
function dueMoment(d: Date): number {
  if (!isDayOnly(d)) return d.getTime();
  return new Date(d.getFullYear(), d.getMonth(), d.getDate(), 23, 59, 59, 999).getTime();
}
const dayStart = (d: Date): number => new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime();
const addDays = (d: Date, n: number): Date => new Date(d.getFullYear(), d.getMonth(), d.getDate() + n);
const sameDay = (a: Date, b: Date): boolean => dayStart(a) === dayStart(b);
const pad = (n: number): string => (n < 10 ? '0' : '') + n;
// Як Intl uk-UA { day: 'numeric', month: 'short' } — таблицею (Hermes не скрізь має повний Intl).
const MONTHS = ['січ.', 'лют.', 'бер.', 'квіт.', 'трав.', 'черв.', 'лип.', 'серп.', 'вер.', 'жовт.', 'лист.', 'груд.'];

function parseDate(v: string | null): Date | null {
  if (!v) return null;
  const d = new Date(v);
  return Number.isNaN(d.getTime()) ? null : d;
}

export type DueTone = 'overdue' | 'today' | 'plain';

// Термін словами — як мобільний рядок вебу: відкрите й минуле — «прострочено …»; завершене ніколи не прострочене.
export function dueWords(dueAt: string | null, isOpen: boolean, now: Date): { text: string; tone: DueTone } | null {
  const d = parseDate(dueAt);
  if (!d) return null;
  const dayOnly = isDayOnly(d);
  const at = dayOnly ? '' : ` ${pad(d.getHours())}:${pad(d.getMinutes())}`;
  const late = now.getTime() - dueMoment(d);
  if (isOpen && late > 0) {
    const hours = late / 3600000;
    const days = hours / 24;
    let text: string;
    if (hours < 24) text = `прострочено ${Math.max(1, Math.floor(hours))} год`;
    else if (days < 7) text = `прострочено ${Math.floor(days)} дн`;
    else if (days < 30) text = `прострочено ${Math.floor(days / 7)} тиж`;
    else text = `прострочено ${Math.floor(days / 30)} міс`;
    return { text, tone: 'overdue' };
  }
  if (sameDay(d, now)) return { text: `сьогодні${at}`, tone: 'today' };
  if (sameDay(d, addDays(now, 1))) return { text: `завтра${at}`, tone: 'plain' };
  if (d.getFullYear() === now.getFullYear()) return { text: `${d.getDate()} ${MONTHS[d.getMonth()]}${at}`, tone: 'plain' };
  return { text: `${pad(d.getDate())}.${pad(d.getMonth() + 1)}.${d.getFullYear()}${at}`, tone: 'plain' };
}

export type DueGroup = 'overdue' | 'today' | 'tomorrow' | 'week' | 'later' | 'none';
const GROUP_ORDER: readonly DueGroup[] = ['overdue', 'today', 'tomorrow', 'week', 'later', 'none'];
export const GROUP_TITLES: Record<DueGroup, string> = {
  overdue: 'Прострочені',
  today: 'Сьогодні',
  tomorrow: 'Завтра',
  week: 'Цей тиждень',
  later: 'Пізніше',
  none: 'Без терміну',
};

export function dueGroup(r: Pick<TaskRow, 'due_at' | 'is_open'>, now: Date): DueGroup {
  const d = parseDate(r.due_at);
  if (!d || !r.is_open) return 'none';
  if (dueMoment(d) < now.getTime()) return 'overdue';
  if (sameDay(d, now)) return 'today';
  if (sameDay(d, addDays(now, 1))) return 'tomorrow';
  // Кінець неділі поточного тижня (тиждень — з понеділка).
  const toSunday = (7 - now.getDay()) % 7;
  if (dayStart(d) <= dayStart(addDays(now, toSunday))) return 'week';
  return 'later';
}

export function groupsOn(status: StatusFilter, sort: Sort, groups: Groups): boolean {
  return groups === 'due' && (sort === 'due' || sort === 'due_desc') && status !== 'done' && status !== 'all';
}

export type Section = { key: DueGroup; title: string; data: TaskRow[] };

export function groupRows(rows: readonly TaskRow[], now: Date, desc: boolean): Section[] {
  const by = new Map<DueGroup, TaskRow[]>();
  for (const r of rows) {
    const g = dueGroup(r, now);
    const list = by.get(g);
    if (list) list.push(r);
    else by.set(g, [r]);
  }
  const head: DueGroup[] = GROUP_ORDER.filter((g) => g !== 'none');
  const order: readonly DueGroup[] = desc ? [...head.reverse(), 'none'] : GROUP_ORDER;
  return order.filter((g) => by.has(g)).map((g) => ({ key: g, title: GROUP_TITLES[g], data: by.get(g) as TaskRow[] }));
}

// Головна дія за статусом — як веб actions.ts (НЕ таблиця переходів: лише що поставити першим).
export type StatusAction = 'start' | 'complete' | 'resume' | 'accept' | 'reopen';
const PRIMARY: Record<string, StatusAction> = {
  new: 'start',
  in_progress: 'complete',
  deferred: 'resume',
  in_acceptance: 'accept',
  done: 'reopen',
};
export function primaryAction(status: string): StatusAction | null {
  return PRIMARY[status] ?? null;
}
export const ACTION_LABELS: Record<StatusAction, string> = {
  start: 'Почати',
  complete: 'Завершити',
  resume: 'Продовжити',
  accept: 'Прийняти',
  reopen: 'Відновити',
};

// Свайп — лише де людина має право (§5.13.4): «Прийняти» — у «Приймаю»; зовнішньому — лише це;
// співробітнику — постановник чи відповідальний; «Відновити» — лише постановнику (відповідальному сервер відмовить).
export function canSwipe(r: Pick<TaskRow, 'status' | 'assignee' | 'author'>, scope: Scope, meId: string | null, external: boolean): boolean {
  const a = primaryAction(r.status);
  if (!a) return false;
  if (a === 'accept') return scope === 'accepting';
  if (external || !meId) return false;
  if (a === 'reopen') return r.author?.id === meId;
  return r.assignee?.id === meId || r.author?.id === meId;
}

export function statusError(code: string | null, status: number | null): string {
  if (status === 403 || code === 'forbidden') return 'Тобі не можна змінити статус цього завдання.';
  if (code === 'bad_transition' || code === 'concurrent_update') return 'Завдання вже змінили — список оновлено.';
  if (status === null || status === 0) return "Немає зв'язку із сервером. Перевір інтернет і спробуй ще раз.";
  return 'Не вдалося змінити статус. Спробуй ще раз трохи згодом.';
}

// Відповідь POST /status — поля завдання (не картка): беремо статус, назву статусу й is_open.
export function applyStatus(r: TaskRow, resp: unknown): TaskRow {
  const o = obj(resp);
  const status = str(o?.status) ?? r.status;
  return {
    ...r,
    status,
    status_title: str(o?.status_title) ?? STATUS_TITLES[status] ?? r.status_title,
    is_open: typeof o?.is_open === 'boolean' ? o.is_open : status !== 'done',
  };
}

export function keepRow(r: Pick<TaskRow, 'status' | 'is_open'>, status: StatusFilter): boolean {
  if (status === 'all') return true;
  if (status === 'open') return r.is_open;
  return r.status === status;
}

export const EMPTY_TEXTS: Record<Scope, string> = {
  doing: 'Немає завдань, де ти відповідальний.',
  mine: 'Немає завдань, де ти маєш роль.',
  assigned: 'Доручених тобою завдань немає.',
  accepting: 'Немає завдань, де ти приймаєш результат.',
  helping: 'Немає завдань, де ти співвиконавець.',
  watching: 'Ти не стежиш за жодним завданням.',
  managing: 'У твоєму відділі немає відкритих завдань.',
  all: 'Немає доступних тобі завдань.',
};
export function emptyText(scope: Scope, filtered: boolean): string {
  return filtered ? 'Нічого не знайдено. Зміни пошук чи фільтри.' : EMPTY_TEXTS[scope];
}
