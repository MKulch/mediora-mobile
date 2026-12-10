// MM-9b (Л3): чисте ядро картки завдання — без RN і expo (тест tests/taskCard.test.ts).
// Контракт — Медіора docs/mobile/MOBILE.md §5.13.3 (картка), §5.13.4 (статус), вітрина зовнішнього — §5.14.4.
// Картка не віддає status_title і is_open: назва — STATUS_TITLES, відкритість — status !== 'done'.
import {
  ACTION_LABELS, STATUS_TITLES, idStr, obj, person, primaryAction, statusError, str,
  type Person, type StatusAction, type TaskRow,
} from './tasksCore.ts';
import { parseDiscussion, type Discussion } from './discussion.ts';
import { NO_PERMS, parsePerms, type Perms } from './taskEdit.ts';

export type CardAction = StatusAction | 'defer' | 'return';

// П'ять підписів — ті самі, що свайп 9a; «Відкласти» і «Повернути в роботу» — як веб actions.ts.
export const CARD_ACTION_LABELS: Record<CardAction, string> = {
  ...ACTION_LABELS,
  defer: 'Відкласти',
  return: 'Повернути в роботу',
};
const KNOWN_ACTIONS = new Set<string>(Object.keys(CARD_ACTION_LABELS));

export type CardChild = { id: string; title: string; status: string; isOpen: boolean; dueAt: string | null; assignee: Person | null };
// MM-9e (Л4): sortOrder пункту й списку — з sort_order (немає — позиція); canManage файлу — співробітнику attachments[].can_delete,
// зовнішньому — завжди false (§5.14.3: файли йому лише читати).
export type CardChecklistItem = { id: string; title: string; done: boolean; sortOrder: number };
export type CardChecklist = { id: string; title: string; sortOrder: number; items: CardChecklistItem[]; done: number; total: number };
export type CardFile = { id: string; original_filename: string | null; mime_type: string | null; byte_size: number | null; canManage: boolean };
// MM-9d (Л4): removable — зовнішньому з roles[].removable (спостерігач, якого додав він сам); співробітнику — false (право — perms.removeOther).
export type CardPerson = Person & { removable: boolean };
export type CardPeople = {
  author: CardPerson | null;
  assignee: CardPerson | null;
  acceptor: CardPerson | null;
  collaborators: CardPerson[];
  watchers: CardPerson[];
};

export type TaskCard = {
  id: string;
  title: string;
  status: string;
  statusTitle: string;
  isOpen: boolean;
  dueAt: string | null;
  isImportant: boolean;
  needsAcceptance: boolean;
  plannedMinutes: number | null;
  clientName: string | null;
  spaceName: string | null;
  parent: { id: string; title: string; status: string } | null;
  children: CardChild[];
  people: CardPeople;
  checklists: CardChecklist[];
  tags: string[];
  files: CardFile[];
  actions: CardAction[];
  doc: unknown;
  description: string | null;
  // Заготовка з рядка списку: є назва, статус і термін, решта — ще не завантажена.
  partial: boolean;
  // MM-9c (Л13): блок обговорення співробітника (§5.13.6); зовнішньому й заготовці — null.
  discussion: Discussion | null;
  // MM-9d (Л4): права правки — лише прапорці картки; id клієнта й простору — рядками; режим прийняття простору; ревізія опису (9g).
  perms: Perms;
  clientId: string | null;
  spaceId: string | null;
  spaceAcceptanceMode: string | null;
  descriptionRev: number | null;
  myRoles: string[];
};

const list = (v: unknown): unknown[] => (Array.isArray(v) ? v : []);
const titleOf = (status: string): string => STATUS_TITLES[status] ?? status;

function rolePerson(v: Record<string, unknown>, external: boolean): CardPerson | null {
  const id = idStr(v.user_id);
  if (!id) return null;
  return { id, name: str(v.name) ?? '', avatar_url: str(v.avatar_url), removable: external && v.removable === true };
}

const withFlag = (p: Person | null): CardPerson | null => (p ? { ...p, removable: false } : null);

function people(v: unknown, external: boolean): CardPeople {
  const out: CardPeople = { author: null, assignee: null, acceptor: null, collaborators: [], watchers: [] };
  for (const r of list(v)) {
    const o = obj(r);
    if (!o) continue;
    const p = rolePerson(o, external);
    if (!p) continue;
    switch (o.role) {
      case 'author': if (!out.author) out.author = p; break;
      case 'assignee': if (!out.assignee) out.assignee = p; break;
      case 'acceptor': if (!out.acceptor) out.acceptor = p; break;
      case 'collaborator': if (!out.collaborators.some((x) => x.id === p.id)) out.collaborators.push(p); break;
      case 'watcher': if (!out.watchers.some((x) => x.id === p.id)) out.watchers.push(p); break;
      default: break;
    }
  }
  return out;
}

function child(v: unknown): CardChild | null {
  const o = obj(v);
  if (!o) return null;
  const id = idStr(o.id);
  const title = str(o.title);
  if (!id || !title) return null;
  const status = str(o.status) ?? 'new';
  return {
    id, title, status,
    isOpen: typeof o.is_open === 'boolean' ? o.is_open : status !== 'done',
    dueAt: str(o.due_at),
    assignee: person(o.assignee),
  };
}

const order = (v: unknown, at: number): number => (typeof v === 'number' && Number.isFinite(v) ? v : at);

function checklist(v: unknown, at: number): CardChecklist | null {
  const o = obj(v);
  if (!o) return null;
  const id = idStr(o.id);
  if (!id) return null;
  const items: CardChecklistItem[] = [];
  for (const it of list(o.items)) {
    const i = obj(it);
    const iid = i ? idStr(i.id) : null;
    if (!i || !iid) continue;
    items.push({ id: iid, title: typeof i.title === 'string' ? i.title : '', done: i.is_done === true, sortOrder: order(i.sort_order, items.length) });
  }
  return {
    id, title: typeof o.title === 'string' ? o.title : '', sortOrder: order(o.sort_order, at), items,
    done: items.filter((i) => i.done).length, total: items.length,
  };
}

const checklists = (v: unknown): CardChecklist[] =>
  list(v).map((x, i) => checklist(x, i)).filter((c): c is CardChecklist => c !== null);

function file(v: unknown, external: boolean): CardFile | null {
  const o = obj(v);
  if (!o) return null;
  const id = idStr(o.id);
  if (!id) return null;
  const size = typeof o.byte_size === 'number' && Number.isFinite(o.byte_size) && o.byte_size >= 0 ? o.byte_size : null;
  return { id, original_filename: str(o.original_filename), mime_type: str(o.mime_type), byte_size: size, canManage: !external && o.can_delete === true };
}

const files = (v: unknown, external: boolean): CardFile[] =>
  list(v).map((x) => file(x, external)).filter((f): f is CardFile => f !== null);

// MM-9e (Л4): відповіді чек-листів (§5.13.12) і файлів (§5.13.14) — повний поточний стан своєї частини.
// Без масиву checklists / attachments — null (картку не чіпати). Зовнішньому done_by не приходить і не потрібен.
export function parseChecklistsReply(data: unknown, external: boolean): CardChecklist[] | null {
  const o = obj(data);
  if (!o || !Array.isArray(o.checklists)) return null;
  void external;
  return checklists(o.checklists);
}

export function parseFilesReply(data: unknown, external: boolean): CardFile[] | null {
  const o = obj(data);
  if (!o || !Array.isArray(o.attachments)) return null;
  return files(o.attachments, external);
}

// «Вгору» / «Вниз»: нова позиція пункту, далі порядок 0…n-1 і лише ті пункти, чий sortOrder змінюється.
// Перший «вгору», останній «вниз», невідомий пункт — [].
export function reorderPatches(
  items: readonly { id: string; sortOrder: number }[], itemId: string, dir: 'up' | 'down',
): { itemId: string; sortOrder: number }[] {
  const i = items.findIndex((x) => x.id === itemId);
  const j = dir === 'up' ? i - 1 : i + 1;
  if (i < 0 || j < 0 || j >= items.length) return [];
  const next = items.slice();
  [next[i], next[j]] = [next[j], next[i]];
  const out: { itemId: string; sortOrder: number }[] = [];
  next.forEach((x, k) => { if (x.sortOrder !== k) out.push({ itemId: x.id, sortOrder: k }); });
  return out;
}

// Код дії — рядок; на випадок об'єкта беремо поле action / code.
function actionCode(v: unknown): string | null {
  if (typeof v === 'string') return v;
  const o = obj(v);
  return o ? str(o.action) ?? str(o.code) : null;
}

// Співробітнику — available_actions, зовнішньому — actions (§5.14.4). Невідомі — геть; головна за статусом — першою.
export function cardActions(raw: unknown, status: string): CardAction[] {
  const seen: CardAction[] = [];
  for (const v of list(raw)) {
    const a = actionCode(v);
    if (a && KNOWN_ACTIONS.has(a) && !seen.includes(a as CardAction)) seen.push(a as CardAction);
  }
  const main = primaryAction(status);
  if (main && seen.includes(main)) return [main, ...seen.filter((a) => a !== main)];
  return seen;
}

function parent(v: unknown): TaskCard['parent'] {
  const o = obj(v);
  if (!o || o.visible === false) return null;
  const id = idStr(o.id);
  const title = str(o.title);
  if (!id || !title) return null;
  return { id, title, status: str(o.status) ?? 'new' };
}

function tags(v: unknown): string[] {
  const out: string[] = [];
  for (const t of list(v)) {
    const s = typeof t === 'string' ? t : str(obj(t)?.tag);
    if (s && !out.includes(s)) out.push(s);
  }
  return out;
}

export function parseCard(data: unknown, external: boolean): TaskCard | null {
  const o = obj(data);
  if (!o) return null;
  const id = idStr(o.id);
  const title = str(o.title);
  if (!id || !title) return null;
  const status = str(o.status) ?? 'new';
  const pm = o.planned_minutes;
  return {
    id,
    title,
    status,
    statusTitle: titleOf(status),
    isOpen: status !== 'done',
    dueAt: str(o.due_at),
    isImportant: o.is_important === true,
    needsAcceptance: o.needs_acceptance === true,
    plannedMinutes: !external && typeof pm === 'number' && Number.isFinite(pm) && pm >= 0 ? Math.floor(pm) : null,
    clientName: str(o.client_name),
    spaceName: str(o.space_name),
    parent: parent(o.parent),
    children: list(o.children).map(child).filter((c): c is CardChild => c !== null),
    people: people(o.roles, external),
    checklists: checklists(o.checklists),
    tags: external ? [] : tags(o.tags),
    files: files(o.attachments, external),
    actions: cardActions(external ? o.actions : o.available_actions, status),
    doc: o.description_doc ?? null,
    description: typeof o.description === 'string' ? o.description : null,
    partial: false,
    discussion: external ? null : parseDiscussion(o.discussion),
    perms: parsePerms(o, external),
    clientId: idStr(o.client_id),
    spaceId: idStr(o.space_id),
    spaceAcceptanceMode: str(o.space_acceptance_mode),
    descriptionRev: typeof o.description_rev === 'number' && Number.isSafeInteger(o.description_rev) && o.description_rev >= 0 ? o.description_rev : null,
    myRoles: list(o.my_roles).filter((r): r is string => typeof r === 'string' && r !== ''),
  };
}

// Заготовка з рядка списку — показ одразу, поки йде запит картки.
export function cardFromRow(r: TaskRow): TaskCard {
  return {
    id: r.id, title: r.title, status: r.status, statusTitle: r.status_title ?? titleOf(r.status), isOpen: r.is_open, dueAt: r.due_at,
    isImportant: r.is_important, needsAcceptance: false, plannedMinutes: null, clientName: r.client_name, spaceName: r.space_name,
    parent: null, children: [], people: { author: withFlag(r.author), assignee: withFlag(r.assignee), acceptor: null, collaborators: [], watchers: [] },
    checklists: [], tags: [], files: [], actions: [], doc: null, description: null, partial: true, discussion: null,
    perms: NO_PERMS, clientId: r.client_id, spaceId: r.space_id, spaceAcceptanceMode: null, descriptionRev: null, myRoles: [],
  };
}

// Рядок списку за свіжою карткою: статус, відкритість, назва, термін, «важливе».
export function patchRow(r: TaskRow, c: TaskCard): TaskRow {
  return { ...r, status: c.status, status_title: c.statusTitle, is_open: c.isOpen, title: c.title, due_at: c.dueAt, is_important: c.isImportant };
}

export function actionTone(action: CardAction, status: string): 'primary' | 'danger' | 'secondary' {
  if (action === primaryAction(status)) return 'primary';
  if (action === 'return') return 'danger';
  return 'secondary';
}

export function cardError(code: string | null, status: number | null): string {
  if (code === 'comment_required' || code === 'bad_comment') return 'Напиши, що треба доробити.';
  return statusError(code, status);
}

// «План»: «N год M хв» / «N год» / «M хв»; 0 і порожнє — null (поле не показуємо).
export function planText(minutes: number | null): string | null {
  if (minutes === null || minutes <= 0) return null;
  const h = Math.floor(minutes / 60);
  const m = minutes % 60;
  if (h > 0 && m > 0) return `${h} год ${m} хв`;
  if (h > 0) return `${h} год`;
  return `${m} хв`;
}

// Пам'ять карток — лише в пам'яті (правило 400), ≤ 10, найдавніше використана — геть; вихід — clearCards().
const CARDS_MAX = 10;
const cards = new Map<string, TaskCard>();

export function putCard(id: string, card: TaskCard): void {
  cards.delete(id);
  cards.set(id, card);
  while (cards.size > CARDS_MAX) {
    const oldest = cards.keys().next().value;
    if (oldest === undefined) break;
    cards.delete(oldest);
  }
}

export function getCard(id: string): TaskCard | null {
  const c = cards.get(id);
  if (!c) return null;
  cards.delete(id);
  cards.set(id, c);
  return c;
}

export function clearCards(): void {
  cards.clear();
}
