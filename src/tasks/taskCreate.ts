// MM-9f (Л2): чисте ядро створення завдання — без RN і expo (тест tests/taskCreate.test.ts).
// Контракт — Медіора docs/mobile/MOBILE.md §5.13.9 (створення, from, prefill), §5.13.19 (ключ наміру — додає хук),
// §5.14.4 (зовнішній — лише свої поля, from лише conversation). Права й правила — лише сервер (правило 403): тут — форма тіла.
import { idStr, obj, str } from './tasksCore.ts';
import { EDIT_FALLBACK, NO_LINK, editError } from './taskEdit.ts';

export type Pick = { id: string; name: string; avatar_url: string | null };

export type NewTaskSpace = { id: string; name: string; acceptanceMode: string | null; chooseAssignee: boolean };

export type NewTaskForm = {
  title: string;
  description: string;
  doc: unknown | null;
  dueAt: string | null;
  assignee: Pick | null;
  acceptor: Pick | null;
  collaborators: Pick[];
  watchers: Pick[];
  space: NewTaskSpace | null;
  client: { id: string; name: string } | null;
  clientNone: boolean;
  plannedMinutes: number | null;
  important: boolean;
  needsAcceptance: boolean;
  tags: string[];
};

export type NewTaskCtx =
  | { kind: 'tab' }
  | { kind: 'sub'; parentId: string; parentTitle: string | null }
  | { kind: 'conversation'; id: string; anchor: string }
  | { kind: 'work_item'; id: string; anchor: string };

// Свому відповідальний типово — «я» (як веб); зовнішньому — нікого (ставить правило простору чи вибір, §5.14.4).
export function emptyForm(me: Pick | null, external: boolean): NewTaskForm {
  return {
    title: '', description: '', doc: null, dueAt: null, assignee: external ? null : me, acceptor: null, collaborators: [], watchers: [],
    space: null, client: null, clientNone: false, plannedMinutes: null, important: false, needsAcceptance: false, tags: [],
  };
}

const ids = (list: readonly Pick[]): string[] => list.map((p) => String(p.id));

// Тіло створення: лише ключі зі значенням (порожні не шлемо; свідомо «Без клієнта» — client_id: null).
// description і description_doc — ніколи разом: є документ — лише він. client_key — не тут (хук).
export function createBody(form: NewTaskForm, ctx: NewTaskCtx, external: boolean): Record<string, unknown> {
  const b: Record<string, unknown> = {};
  const title = form.title.trim();
  if (title !== '') b.title = title;
  if (form.doc !== null && form.doc !== undefined) b.description_doc = form.doc;
  else if (form.description.trim() !== '') b.description = form.description.trim();
  if (form.dueAt) b.due_at = form.dueAt;
  if (form.space) b.space_id = String(form.space.id);
  if (form.space?.acceptanceMode === 'always' || form.needsAcceptance) b.needs_acceptance = true;
  if (form.watchers.length > 0) b.watcher_ids = ids(form.watchers);
  if (external) {
    // §5.14.4: лише title, space_id, description / description_doc, due_at, needs_acceptance, watcher_ids,
    // assignee_id (коли простір дозволяє вибір), from (лише conversation). Решта — 400 bad_external_fields.
    if (form.assignee && form.space?.chooseAssignee) b.assignee_id = String(form.assignee.id);
    if (ctx.kind === 'conversation') b.from = { type: 'conversation', id: String(ctx.id), anchor: String(ctx.anchor) };
    return b;
  }
  if (form.assignee) b.assignee_id = String(form.assignee.id);
  if (form.acceptor) b.acceptor_id = String(form.acceptor.id);
  if (form.collaborators.length > 0) b.collaborator_ids = ids(form.collaborators);
  if (form.client) b.client_id = String(form.client.id);
  else if (form.clientNone) b.client_id = null;
  if (form.plannedMinutes !== null && form.plannedMinutes > 0) b.planned_minutes = form.plannedMinutes;
  if (form.important) b.is_important = true;
  // Підзавдання: простір не вибрано — не шлемо (сервер бере простір батька).
  if (ctx.kind === 'sub') b.parent_id = String(ctx.parentId);
  // Обговорення: у 9f — окреме завдання (parent_id не шлемо).
  if (ctx.kind === 'conversation' || ctx.kind === 'work_item') b.from = { type: ctx.kind, id: String(ctx.id), anchor: String(ctx.anchor) };
  return b;
}

// Обов'язкове з контракту: назва; свому — відповідальний; зовнішньому — простір.
export function canCreate(form: NewTaskForm, external: boolean): boolean {
  if (form.title.trim() === '') return false;
  return external ? form.space !== null : form.assignee !== null;
}

// Стабільний рядок тіла для intentFor: ключі за абеткою, рекурсивно (порядок ключів на ключ не впливає).
export function formSig(body: unknown): string {
  const norm = (v: unknown): unknown => {
    if (Array.isArray(v)) return v.map(norm);
    if (v !== null && typeof v === 'object') {
      const o = v as Record<string, unknown>;
      const out: Record<string, unknown> = {};
      for (const k of Object.keys(o).sort()) out[k] = norm(o[k]);
      return out;
    }
    return v;
  };
  return JSON.stringify(norm(body)) ?? '';
}

export function createTarget(ctx: NewTaskCtx): string {
  if (ctx.kind === 'tab') return 'new:tab';
  if (ctx.kind === 'sub') return `new:sub:${ctx.parentId}`;
  return `new:${ctx.kind}:${ctx.id}:${ctx.anchor}`;
}

const ID_RE = /^[1-9][0-9]{0,15}$/;
const one = (v: unknown): string | null => (typeof v === 'string' ? v : Array.isArray(v) && typeof v[0] === 'string' ? v[0] : null);

// Параметри маршруту /task-new: parent, parentTitle, from, id, anchor. Кривий id чи невідоме from — null («Завдання недоступне.»).
export function ctxFromParams(p: Record<string, unknown>): NewTaskCtx | null {
  const parent = one(p.parent);
  const from = one(p.from);
  if (parent !== null) {
    if (!ID_RE.test(parent) || from !== null) return null;
    const t = one(p.parentTitle);
    return { kind: 'sub', parentId: parent, parentTitle: t && t.trim() !== '' ? t : null };
  }
  if (from === null) return { kind: 'tab' };
  const id = one(p.id) ?? '';
  const anchor = one(p.anchor) ?? '';
  if ((from !== 'conversation' && from !== 'work_item') || !ID_RE.test(id) || !ID_RE.test(anchor)) return null;
  return { kind: from, id, anchor };
}

const PREFILL_KEYS = new Set(['title', 'description', 'description_doc', 'client_id', 'due_at', 'assignee_id', 'acceptor_id',
  'collaborator_ids', 'watcher_ids', 'needs_acceptance']);

// Відповідь GET /work-item-subjects/prefill поверх base: лише ключі переліку; люди — з labels.people (без підпису — «—»);
// клієнт — з labels.client_name; зовнішньому — без клієнта й людей, хоч би що прийшло; description_doc — у doc як є.
export function fromPrefill(data: unknown, base: NewTaskForm, external: boolean): NewTaskForm {
  const o = obj(data);
  if (!o) return base;
  const f: NewTaskForm = { ...base };
  const labels = obj(o.labels);
  const names = obj(labels?.people);
  const person = (v: unknown): Pick | null => {
    const id = idStr(v);
    return id ? { id, name: (names ? str(names[id]) : null) ?? '—', avatar_url: null } : null;
  };
  const people = (v: unknown): Pick[] => {
    const out: Pick[] = [];
    for (const x of Array.isArray(v) ? v : []) {
      const p = person(x);
      if (p && !out.some((y) => y.id === p.id)) out.push(p);
    }
    return out;
  };
  for (const k of Object.keys(o)) {
    if (!PREFILL_KEYS.has(k)) continue;
    const v = o[k];
    if (k === 'title' && typeof v === 'string') f.title = v;
    else if (k === 'description' && typeof v === 'string') f.description = v;
    else if (k === 'description_doc' && v !== null && typeof v === 'object') f.doc = v;
    else if (k === 'due_at') f.dueAt = str(v);
    else if (k === 'needs_acceptance' && typeof v === 'boolean') f.needsAcceptance = v;
    else if (external) continue;
    else if (k === 'client_id') {
      const id = idStr(v);
      if (id) f.client = { id, name: str(labels?.client_name) ?? '—' };
    } else if (k === 'assignee_id') {
      const p = person(v);
      if (p) f.assignee = p;
    } else if (k === 'acceptor_id') f.acceptor = person(v);
    else if (k === 'collaborator_ids') f.collaborators = people(v);
    else if (k === 'watcher_ids') f.watchers = people(v);
  }
  return f;
}

const CREATE_TEXTS: Record<string, string> = {
  assignee_required: 'Вибери відповідального.',
  bad_assignee: 'Цю людину не можна призначити.',
  assignee_not_found: 'Цю людину не можна призначити.',
  bad_space_id: 'Вибери простір.',
  space_not_found: 'Простір не знайдено.',
  subject_not_found: 'Повідомлення не знайдено або тобі його не видно.',
  bad_anchor: 'Повідомлення не знайдено або тобі його не видно.',
  subject_forbidden: 'З цієї розмови не можна створити завдання.',
  bad_parent: 'Не вдалося створити підзавдання.',
  bad_description: EDIT_FALLBACK,
  rich_text_unavailable: EDIT_FALLBACK,
  bad_is_important: EDIT_FALLBACK,
  bad_external_fields: EDIT_FALLBACK,
  bad_client_key: EDIT_FALLBACK,
  client_key_conflict: EDIT_FALLBACK,
};

// Тексти відмов створення (Л13) — поверх editError (решта кодів — її тексти; client_service_stopped — message сервера).
export function createError(code: string | null, status: number | null, body?: { message?: string | null } | null): string {
  if (code && CREATE_TEXTS[code]) return CREATE_TEXTS[code];
  return editError(code, status, body);
}

export { NO_LINK };

export const TAGS_PARTIAL = 'Завдання створено, але не всі теги додано.';

// Передача введеного зі швидкого створення в повну форму — лише пам'ять модуля (⛔ AsyncStorage); друге takeDraft — null.
let draft: NewTaskForm | null = null;
export function putDraft(form: NewTaskForm): void {
  draft = form;
}
export function takeDraft(): NewTaskForm | null {
  const d = draft;
  draft = null;
  return d;
}

// Текст для смужки картки після створення (теги додано не всі) — пам'ять модуля, забирає картка цього id один раз.
let note: { id: string; text: string } | null = null;
export function putCardNote(id: string, text: string): void {
  note = { id, text };
}
export function takeCardNote(id: string): string | null {
  if (!note || note.id !== id) return null;
  const t = note.text;
  note = null;
  return t;
}
