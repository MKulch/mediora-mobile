// MM-9d (Л2): чисте ядро правки завдання — без RN і expo (тест tests/taskEdit.test.ts).
// Контракт — Медіора docs/mobile/MOBILE.md §5.13.10 (PATCH), §5.13.11 (ролі), §5.14.4 (вітрина зовнішнього).
// Права — ЛИШЕ прапорці картки (правило 403): відсутній прапорець — false; зовнішньому закрите — false завжди.
import { idStr, obj, str, type TaskRow } from './tasksCore.ts';

export type Perms = {
  title: boolean; due: boolean; plan: boolean; important: boolean; acceptance: boolean; client: boolean; space: boolean; tags: boolean;
  assignee: boolean; acceptor: boolean; addCollaborator: boolean; addWatcher: boolean; removeOther: boolean;
  transferAuthor: boolean; leaveCollaborator: boolean; delete: boolean;
  // MM-9e (Л5): чек-листи (усе), відмітка пункту, додати файл, батьківське, «Історія».
  checklist: boolean; tick: boolean; attach: boolean; parent: boolean; history: boolean;
  // MM-9g (Л11): опис (§5.13.10, §5.13.20): свій — can_edit; зовнішній — can_edit (постановник свого «Нового», §5.14.4).
  description: boolean;
};

export const NO_PERMS: Perms = {
  title: false, due: false, plan: false, important: false, acceptance: false, client: false, space: false, tags: false,
  assignee: false, acceptor: false, addCollaborator: false, addWatcher: false, removeOther: false,
  transferAuthor: false, leaveCollaborator: false, delete: false,
  checklist: false, tick: false, attach: false, parent: false, history: false,
  description: false,
};

export function parsePerms(data: unknown, external: boolean): Perms {
  const o = obj(data) ?? {};
  const on = (k: string): boolean => o[k] === true;
  if (external) {
    // MM-9e (Л5, Л11): зовнішньому — лише чек-листи (постановник can_checklist, постановник чи відповідальний can_edit_checklist;
    // can_tick — лише відмітка). Файли, батьківське, історія — закрито (§5.14.3), хоч би що прийшло в даних.
    const checklist = on('can_checklist') || on('can_edit_checklist');
    return {
      ...NO_PERMS,
      title: on('can_edit'),
      due: on('can_edit_due'),
      important: on('can_edit_important'),
      assignee: on('can_change_assignee'),
      addWatcher: on('can_add_watcher'),
      delete: on('can_delete'),
      checklist,
      tick: checklist || on('can_tick'),
      description: on('can_edit'),
    };
  }
  const edit = on('can_edit');
  const checklist = on('can_checklist');
  return {
    title: edit, due: edit, plan: edit, important: edit, acceptance: edit, client: edit, space: edit, tags: edit,
    assignee: edit, acceptor: on('can_set_acceptor'), addCollaborator: edit, addWatcher: edit, removeOther: edit,
    transferAuthor: on('can_transfer_author'), leaveCollaborator: on('can_leave_collaborator'), delete: on('can_delete'),
    checklist, tick: checklist, attach: on('can_attach'), parent: edit, history: true, description: edit,
  };
}

export type Clock = { h: number; m: number };
const pad = (n: number): string => (n < 10 ? '0' : '') + n;
export const clockText = (t: Clock): string => `${pad(t.h)}:${pad(t.m)}`;

// Термін: ISO 8601 з поясом пристрою; без часу — 23:59 («лише дата», §5.13.10). tz — для тесту (за замовчуванням — пояс пристрою).
export function dueIso(date: Date, time: Clock | null, tz: (d: Date) => number = (d) => d.getTimezoneOffset()): string {
  const t = time ?? { h: 23, m: 59 };
  const at = new Date(date.getFullYear(), date.getMonth(), date.getDate(), t.h, t.m);
  const off = -tz(at);
  const sign = off >= 0 ? '+' : '-';
  const abs = Math.abs(off);
  return `${at.getFullYear()}-${pad(at.getMonth() + 1)}-${pad(at.getDate())}T${pad(at.getHours())}:${pad(at.getMinutes())}:00`
    + `${sign}${pad(Math.floor(abs / 60))}:${pad(abs % 60)}`;
}

// Термін, що вже є, — день і час для аркуша; 23:59 (і 00:00, як isDayOnly 9a) — «Без часу».
export function dueParts(dueAt: string | null): { date: Date; time: Clock | null } | null {
  if (!dueAt) return null;
  const d = new Date(dueAt);
  if (Number.isNaN(d.getTime())) return null;
  const h = d.getHours();
  const m = d.getMinutes();
  const dayOnly = (h === 23 && m === 59) || (h === 0 && m === 0);
  return { date: new Date(d.getFullYear(), d.getMonth(), d.getDate()), time: dayOnly ? null : { h, m } };
}

export type QuickKey = 'today' | 'tomorrow' | 'monday' | 'week';
export const QUICK_LABELS: Record<QuickKey, string> = {
  today: 'Сьогодні',
  tomorrow: 'Завтра',
  monday: 'Наступного понеділка',
  week: 'Через тиждень',
};

const addDays = (d: Date, n: number): Date => new Date(d.getFullYear(), d.getMonth(), d.getDate() + n);

export function quickDates(now: Date): { key: QuickKey; date: Date }[] {
  const toMonday = ((8 - now.getDay()) % 7) || 7;
  return [
    { key: 'today', date: addDays(now, 0) },
    { key: 'tomorrow', date: addDays(now, 1) },
    { key: 'monday', date: addDays(now, toMonday) },
    { key: 'week', date: addDays(now, 7) },
  ];
}

export const WEEKDAYS = ['Пн', 'Вт', 'Ср', 'Чт', 'Пт', 'Сб', 'Нд'];
export const MONTH_NAMES = ['Січень', 'Лютий', 'Березень', 'Квітень', 'Травень', 'Червень', 'Липень', 'Серпень', 'Вересень', 'Жовтень', 'Листопад', 'Грудень'];
const DAYS_SHORT = ['нд', 'пн', 'вт', 'ср', 'чт', 'пт', 'сб'];
const MONTHS_SHORT = ['січ', 'лют', 'бер', 'квіт', 'трав', 'черв', 'лип', 'серп', 'вер', 'жовт', 'лист', 'груд'];

// Тижні з понеділка; дні поза місяцем — null.
export function monthGrid(year: number, month: number): (number | null)[][] {
  const lead = (new Date(year, month, 1).getDay() + 6) % 7;
  const days = new Date(year, month + 1, 0).getDate();
  const cells: (number | null)[] = [];
  for (let i = 0; i < lead; i++) cells.push(null);
  for (let d = 1; d <= days; d++) cells.push(d);
  while (cells.length % 7 !== 0) cells.push(null);
  const weeks: (number | null)[][] = [];
  for (let i = 0; i < cells.length; i += 7) weeks.push(cells.slice(i, i + 7));
  return weeks;
}

// «ср, 10 груд» — як ескіз 4.
export function dayLabel(date: Date): string {
  return `${DAYS_SHORT[date.getDay()]}, ${date.getDate()} ${MONTHS_SHORT[date.getMonth()]}`;
}

export function saveLabel(date: Date, time: Clock | null): string {
  return time ? `${dayLabel(date)}, ${clockText(time)}` : dayLabel(date);
}

export const sameDate = (a: Date, b: Date): boolean =>
  a.getFullYear() === b.getFullYear() && a.getMonth() === b.getMonth() && a.getDate() === b.getDate();

export const TIME_SLOTS: readonly Clock[] = Array.from({ length: 48 }, (_, i) => ({ h: Math.floor(i / 2), m: (i % 2) * 30 }));

// «План»: години й хвилини з полів (цифри) → хвилини > 0; порожнє обидва, нуль чи сміття — null.
export function planFrom(h: string | number, m: string | number): number | null {
  const num = (v: string | number): number | null => {
    if (typeof v === 'number') return Number.isSafeInteger(v) && v >= 0 ? v : null;
    const s = v.trim();
    if (s === '') return 0;
    return /^\d{1,6}$/.test(s) ? Number(s) : null;
  };
  const hh = num(h);
  const mm = num(m);
  if (hh === null || mm === null) return null;
  const total = hh * 60 + mm;
  return total > 0 && Number.isSafeInteger(total) ? total : null;
}

export type EditField = 'title' | 'due_at' | 'planned_minutes' | 'is_important' | 'needs_acceptance' | 'client_id' | 'space_id';

// Тіло PATCH — рівно один ключ (§5.13.10: відсутній ключ — не чіпати; null — зняти).
export function patchBody(field: EditField, value: string | number | boolean | null): Record<string, string | number | boolean | null> {
  return { [field]: value };
}

const EDIT_TEXTS: Record<string, string> = {
  forbidden: 'Немає права на цю зміну.',
  bad_title: 'Назва — від 1 до 500 знаків.',
  bad_mention: 'У назві можна згадувати лише людей, з якими ти працюєш.',
  bad_due_at: 'Не вдалося розібрати термін.',
  bad_planned_minutes: 'План — ціле число хвилин, більше нуля.',
  bad_tag: 'Тег — від 1 до 50 знаків.',
  client_not_allowed: 'Цей клієнт не підходить для простору завдання.',
  space_archived: 'Простір в архіві.',
  acceptance_locked: 'Завдання на прийнятті — прийняття зараз не змінити.',
  assignee_inactive: 'Ця людина неактивна.',
  acceptor_inactive: 'Ця людина неактивна.',
  external_not_member: 'Людина не учасник простору завдання.',
  role_not_removable: 'Цю роль так не прибрати.',
  author_not_staff: 'Постановником може бути лише співробітник.',
  has_children: 'Спершу видали чи перенеси підзавдання.',
  work_item_not_new: 'Це можна лише в новому завданні.',
  others_wrote: 'В обговоренні вже писали — видалити не можна.',
  concurrent_update: 'Завдання щойно змінили — картку оновлено.',
  not_found: 'Завдання не знайдено або тобі його не видно.',
  // MM-9e (Л13): чек-листи (§5.13.12). client_key_conflict, bad_client_key, bad_sort_order, bad_needs_acceptance — загальний текст.
  bad_checklist_title: 'Назва — від 1 до 500 знаків.',
  checklist_not_found: 'Цей чек-лист уже видалено.',
  checklist_item_not_found: 'Цей пункт уже видалено.',
  // MM-9e (Л13): файли (§5.13.14) і батьківське (§5.13.10). inline_attachment і 409 галузевого шару — загальний текст.
  too_large: 'Файл завеликий — до 25 МБ.',
  too_many: 'За раз — до 10 файлів.',
  upload_error: 'Не вдалося завантажити файл.',
  bad_attachment_name: 'Назва файлу — до 255 знаків, без / і \\.',
  ext_blocked: 'Такий тип файлу не можна додати.',
  attachment_not_found: 'Цей файл уже видалено.',
  parent_cycle: 'Не можна: це завдання — серед підзавдань вибраного.',
  parent_not_found: 'Завдання не знайдено або тобі його не видно.',
  bad_parent_id: 'Не вдалося змінити батьківське завдання.',
};
export const EDIT_FALLBACK = 'Не вдалося зберегти. Спробуй ще раз.';
export const NO_LINK = "Немає зв'язку з Медіорою.";

export function editError(code: string | null, status: number | null, body?: { message?: string | null } | null): string {
  if (code === 'client_service_stopped') {
    const m = body?.message;
    return typeof m === 'string' && m.trim() !== '' ? m : 'Обслуговування клієнта зупинено.';
  }
  if (code && EDIT_TEXTS[code]) return EDIT_TEXTS[code];
  if (status === 403) return EDIT_TEXTS.forbidden;
  if (status === null || status === 0) return NO_LINK;
  return EDIT_FALLBACK;
}

// Довідники (§5.13.16). Простори: архівні — геть.
// MM-9f (Л6): + chooseAssignee (extranet_choose_assignee — зовнішній вибирає відповідального), режим і клієнт простору.
export type SpaceChoice = {
  id: string; name: string; acceptanceMode: string | null;
  chooseAssignee: boolean; clientMode: string | null; clientId: string | null; clientName: string | null;
};
export function parseSpaces(data: unknown): SpaceChoice[] {
  const rows = obj(data)?.spaces;
  const out: SpaceChoice[] = [];
  for (const r of Array.isArray(rows) ? rows : []) {
    const o = obj(r);
    const id = o ? idStr(o.id) : null;
    const name = o ? str(o.name) : null;
    if (!o || !id || !name || o.is_archived === true || out.some((x) => x.id === id)) continue;
    out.push({
      id, name, acceptanceMode: str(o.acceptance_mode),
      chooseAssignee: o.extranet_choose_assignee === true, clientMode: str(o.client_mode), clientId: idStr(o.client_id), clientName: str(o.client_name),
    });
  }
  return out;
}

// Пошук простору — на телефоні, без урахування регістру.
export function filterByName<T extends { name: string }>(rows: readonly T[], q: string): T[] {
  const s = q.trim().toLocaleLowerCase('uk');
  return s === '' ? [...rows] : rows.filter((r) => r.name.toLocaleLowerCase('uk').includes(s));
}

// Клієнти: id — число (у тілі PATCH шлемо рядком); ref_1c / code_1c — ⛔ (§5.13.18), не беремо.
export type ClientChoice = { id: string; name: string; phone: string | null; manager: string | null };
export function parseClients(data: unknown): ClientChoice[] {
  const o = obj(data);
  const rows = Array.isArray(data) ? data : Array.isArray(o?.clients) ? o?.clients : Array.isArray(o?.items) ? o?.items : [];
  const out: ClientChoice[] = [];
  for (const r of rows as unknown[]) {
    const c = obj(r);
    const id = c ? idStr(c.id) : null;
    const name = c ? str(c.name) : null;
    if (!c || !id || !name || out.some((x) => x.id === id)) continue;
    out.push({ id, name, phone: str(c.matched_phone), manager: str(c.manager_name) });
  }
  return out;
}

export function parseTagHints(data: unknown, have: readonly string[]): string[] {
  const rows = obj(data)?.tags;
  const out: string[] = [];
  for (const r of Array.isArray(rows) ? rows : []) {
    const t = typeof r === 'string' ? r : str(obj(r)?.tag);
    if (t && !have.includes(t) && !out.includes(t)) out.push(t);
  }
  return out;
}

// Учасники простору — кандидати зовнішнього; форма — як FoundUser пікера людей; себе — геть.
export type Member = { user_id: number; name: string; avatar_url: string | null; is_external: boolean };
export function parseMembers(data: unknown, meId: string | null): Member[] {
  const rows = obj(data)?.members;
  const out: Member[] = [];
  for (const r of Array.isArray(rows) ? rows : []) {
    const o = obj(r);
    const id = o ? idStr(o.user_id) : null;
    if (!o || !id || id === meId) continue;
    const n = Number(id);
    if (!Number.isSafeInteger(n) || n <= 0 || out.some((x) => x.user_id === n)) continue;
    out.push({ user_id: n, name: str(o.name) ?? '', avatar_url: str(o.avatar_url), is_external: o.is_external === true });
  }
  return out;
}

// 409 space_move_confirm: { move: { …, fingerprint } } — відбиток для повтору з confirm_space_move після згоди людини.
export function moveFingerprint(body: unknown): string | null {
  const f = obj(obj(body)?.move)?.fingerprint;
  return typeof f === 'string' && f !== '' ? f : typeof f === 'number' ? String(f) : null;
}

// MM-9h2: перейменування файла — як веб (Attachments.svelte). Розширення — з останньої крапки; крапка на початку розширенням
// не є (семантика path.extname). Сервер Медіори доклеює розширення з нинішньої назви сам — на сервер іде ім'я без розширення.
export function splitExt(fn: string): { base: string; ext: string } {
  const i = fn.lastIndexOf('.');
  if (i <= 0) return { base: fn, ext: '' };
  return { base: fn.slice(0, i), ext: fn.slice(i) };
}

// Набране розширення (без урахування регістру) відкидається.
export function renameStem(raw: string, ext: string): string {
  const s = raw.trim();
  if (!ext) return s;
  return s.toLowerCase().endsWith(ext.toLowerCase()) ? s.slice(0, -ext.length).trim() : s;
}

// Свайп «Термін» / «Ще» в списку: співробітник — відповідальний чи постановник; зовнішній — відповідальний. Решта — через картку.
export function canSwipeDue(row: Pick<TaskRow, 'assignee' | 'author'>, meId: string | null, external: boolean): boolean {
  if (!meId) return false;
  if (external) return row.assignee?.id === meId;
  return row.assignee?.id === meId || row.author?.id === meId;
}
