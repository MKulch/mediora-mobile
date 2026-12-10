// MM-9f Т1 (Л2, Л14): чисте ядро створення завдання. Запуск: node --experimental-strip-types tests/taskCreate.test.ts
import {
  NO_LINK, TAGS_PARTIAL, canCreate, createBody, createError, createTarget, ctxFromParams, emptyForm, formSig, fromPrefill,
  putCardNote, putDraft, takeCardNote, takeDraft, type NewTaskCtx, type NewTaskForm,
} from '../src/tasks/taskCreate.ts';
import { EDIT_FALLBACK, editError } from '../src/tasks/taskEdit.ts';

let pass = 0;
let fail = 0;
function check(name: string, ok: boolean): void {
  if (ok) pass++;
  else { fail++; console.log('FAIL: ' + name); }
}
const eq = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b);
const keys = (o: Record<string, unknown>) => Object.keys(o).sort().join(',');

const ME = { id: '7', name: 'Я', avatar_url: null };
const ANNA = { id: '12', name: 'Анна', avatar_url: null };
const BOHDAN = { id: '13', name: 'Богдан', avatar_url: null };
const TAB: NewTaskCtx = { kind: 'tab' };

// emptyForm
const e0 = emptyForm(ME, false);
check('emptyForm: свому — я відповідальний', e0.assignee?.id === '7' && e0.title === '' && e0.doc === null && e0.tags.length === 0);
check('emptyForm: зовнішньому — відповідального немає', emptyForm(ME, true).assignee === null);

// createBody — свій
const full: NewTaskForm = {
  ...e0, title: '  Звіт за грудень  ', description: '  текст  ', dueAt: '2026-12-12T18:00:00+02:00', acceptor: ANNA,
  collaborators: [ANNA, BOHDAN], watchers: [BOHDAN], space: { id: '5', name: 'Бух', acceptanceMode: 'optional', chooseAssignee: false },
  client: { id: '77', name: 'ТОВ А' }, plannedMinutes: 90, important: true, needsAcceptance: false, tags: ['звіт'],
};
const b1 = createBody(full, TAB, false);
check('createBody свій: усі заповнені ключі', keys(b1) === 'acceptor_id,assignee_id,client_id,collaborator_ids,description,due_at,is_important,planned_minutes,space_id,title,watcher_ids');
check('createBody свій: id рядками', b1.assignee_id === '7' && b1.acceptor_id === '12' && b1.space_id === '5' && b1.client_id === '77'
  && eq(b1.collaborator_ids, ['12', '13']) && eq(b1.watcher_ids, ['13']));
check('createBody свій: назва й опис — trim', b1.title === 'Звіт за грудень' && b1.description === 'текст');
check('createBody: теги й client_key — не в тілі', !('tags' in b1) && !('client_key' in b1));
const b0 = createBody({ ...e0, title: 'Х' }, TAB, false);
check('createBody: порожні не шлються', keys(b0) === 'assignee_id,title');
const doc = { type: 'doc', content: [{ type: 'paragraph', content: [{ type: 'text', text: 'з чату' }] }] };
const bd = createBody({ ...e0, title: 'Х', description: 'текст', doc }, TAB, false);
check('createBody: є документ — лише description_doc', 'description_doc' in bd && !('description' in bd) && bd.description_doc === doc);
const bt = createBody({ ...e0, title: 'Х', description: 'текст' }, TAB, false);
check('createBody: без документа — лише description', 'description' in bt && !('description_doc' in bt));
check('createBody: description і description_doc — ніколи разом (обидва варіанти)', !('description' in bd && 'description_doc' in bd) && !('description' in bt && 'description_doc' in bt));
const ba = createBody({ ...e0, title: 'Х', space: { id: '5', name: 'Б', acceptanceMode: 'always', chooseAssignee: false } }, TAB, false);
check('createBody: простір always → needs_acceptance: true', ba.needs_acceptance === true);
check('createBody: needsAcceptance → true; інакше ключа немає', createBody({ ...e0, title: 'Х', needsAcceptance: true }, TAB, false).needs_acceptance === true
  && !('needs_acceptance' in b0));
const bn = createBody({ ...e0, title: 'Х', clientNone: true }, TAB, false);
check('createBody: clientNone → client_id: null', 'client_id' in bn && bn.client_id === null);
check('createBody: є клієнт — clientNone не діє', createBody({ ...e0, title: 'Х', clientNone: true, client: { id: '3', name: 'К' } }, TAB, false).client_id === '3');
const bs = createBody({ ...e0, title: 'Х' }, { kind: 'sub', parentId: '40', parentTitle: 'Батько' }, false);
check('createBody: sub без простору → parent_id без space_id', bs.parent_id === '40' && !('space_id' in bs));
check('createBody: sub з простором → і parent_id, і space_id', createBody({ ...full }, { kind: 'sub', parentId: '40', parentTitle: null }, false).space_id === '5');
const bc = createBody({ ...e0, title: 'Х' }, { kind: 'conversation', id: '3', anchor: '900' }, false);
check('createBody: conversation → from', eq(bc.from, { type: 'conversation', id: '3', anchor: '900' }) && !('parent_id' in bc));
const bw = createBody({ ...e0, title: 'Х' }, { kind: 'work_item', id: '41', anchor: '901' }, false);
check('createBody: work_item → from, без parent_id', eq(bw.from, { type: 'work_item', id: '41', anchor: '901' }) && !('parent_id' in bw));
check('createBody: is_important лише true', !('is_important' in b0));

// createBody — зовнішній
const ext: NewTaskForm = { ...full, assignee: ANNA, space: { id: '9', name: 'Клієнт А', acceptanceMode: null, chooseAssignee: false }, clientNone: true };
const be = createBody(ext, { kind: 'sub', parentId: '40', parentTitle: null }, true);
check('createBody зовнішній: лише свої поля', keys(be) === 'description,due_at,space_id,title,watcher_ids');
for (const k of ['client_id', 'planned_minutes', 'is_important', 'acceptor_id', 'collaborator_ids', 'tags', 'parent_id', 'assignee_id']) {
  check(`createBody зовнішній: без ${k}`, !(k in be));
}
const beA = createBody({ ...ext, space: { ...ext.space!, chooseAssignee: true } }, TAB, true);
check('createBody зовнішній: assignee_id лише з chooseAssignee', beA.assignee_id === '12');
const beW = createBody(ext, { kind: 'work_item', id: '41', anchor: '901' }, true);
check('createBody зовнішній: from work_item — не шлеться', !('from' in beW));
const beC = createBody(ext, { kind: 'conversation', id: '3', anchor: '900' }, true);
check('createBody зовнішній: from conversation — так', eq(beC.from, { type: 'conversation', id: '3', anchor: '900' }));
check('createBody зовнішній: always → needs_acceptance', createBody({ ...ext, space: { ...ext.space!, acceptanceMode: 'always' } }, TAB, true).needs_acceptance === true);

// canCreate
check('canCreate: порожня назва (пробіли) — ні', !canCreate({ ...e0, title: '   ' }, false));
check('canCreate: свому без відповідального — ні', !canCreate({ ...e0, title: 'Х', assignee: null }, false));
check('canCreate: свому з назвою й відповідальним — так', canCreate({ ...e0, title: 'Х' }, false));
check('canCreate: зовнішньому без простору — ні', !canCreate({ ...emptyForm(null, true), title: 'Х' }, true));
check('canCreate: зовнішньому з простором — так (відповідальний не обов\'язковий)',
  canCreate({ ...emptyForm(null, true), title: 'Х', space: { id: '9', name: 'К', acceptanceMode: null, chooseAssignee: false } }, true));

// formSig
check('formSig: порядок ключів не впливає', formSig({ a: 1, b: { y: 2, x: [1, { q: 1, p: 2 }] } }) === formSig({ b: { x: [1, { p: 2, q: 1 }], y: 2 }, a: 1 }));
check('formSig: інше значення — інший рядок', formSig({ title: 'А' }) !== formSig({ title: 'Б' }));
check('formSig: null vs відсутній — різні', formSig({ client_id: null }) !== formSig({}));
check('formSig: тіло createBody — стабільне', formSig(createBody(full, TAB, false)) === formSig(createBody({ ...full }, TAB, false)));

// createTarget
check('createTarget: tab', createTarget(TAB) === 'new:tab');
check('createTarget: sub', createTarget({ kind: 'sub', parentId: '40', parentTitle: 'х' }) === 'new:sub:40');
check('createTarget: conversation', createTarget({ kind: 'conversation', id: '3', anchor: '900' }) === 'new:conversation:3:900');
check('createTarget: work_item', createTarget({ kind: 'work_item', id: '41', anchor: '901' }) === 'new:work_item:41:901');

// ctxFromParams
check('ctxFromParams: нічого → tab', eq(ctxFromParams({}), { kind: 'tab' }));
check('ctxFromParams: parent', eq(ctxFromParams({ parent: '40', parentTitle: 'Батько' }), { kind: 'sub', parentId: '40', parentTitle: 'Батько' }));
check('ctxFromParams: parent без назви → null-назва', eq(ctxFromParams({ parent: '40' }), { kind: 'sub', parentId: '40', parentTitle: null }));
check('ctxFromParams: кривий parent → null', ctxFromParams({ parent: '4x' }) === null && ctxFromParams({ parent: '0' }) === null);
check('ctxFromParams: from conversation', eq(ctxFromParams({ from: 'conversation', id: '3', anchor: '900' }), { kind: 'conversation', id: '3', anchor: '900' }));
check('ctxFromParams: from work_item', eq(ctxFromParams({ from: 'work_item', id: '41', anchor: '901' }), { kind: 'work_item', id: '41', anchor: '901' }));
check('ctxFromParams: невідоме from → null', ctxFromParams({ from: 'mail', id: '3', anchor: '9' }) === null);
check('ctxFromParams: без якоря чи кривий id → null', ctxFromParams({ from: 'conversation', id: '3' }) === null
  && ctxFromParams({ from: 'conversation', id: '-3', anchor: '9' }) === null);

// fromPrefill
const pre = {
  title: 'Купити папір', description_doc: doc, client_id: 77, due_at: '2026-12-15T23:59:00+02:00', assignee_id: '12', acceptor_id: 13,
  collaborator_ids: ['12', 14], watcher_ids: ['13'], needs_acceptance: true, kind: 'task', status: 'new', space_id: '5', parent_id: '40',
  labels: { client_name: 'ТОВ А', people: { 12: 'Анна', 13: 'Богдан' } },
};
const f1 = fromPrefill(pre, e0, false);
check('fromPrefill: назва, документ, термін, прийняття', f1.title === 'Купити папір' && f1.doc === doc && f1.dueAt === '2026-12-15T23:59:00+02:00' && f1.needsAcceptance);
check('fromPrefill: невідомі ключі — геть (простір, батько)', f1.space === null && !('kind' in f1) && !('status' in f1) && !('parent_id' in f1));
check('fromPrefill: клієнт з labels.client_name', eq(f1.client, { id: '77', name: 'ТОВ А' }));
check('fromPrefill: люди з labels.people; без підпису — «—»', f1.assignee?.name === 'Анна' && f1.acceptor?.name === 'Богдан'
  && eq(f1.collaborators.map((p) => p.name), ['Анна', '—']) && f1.collaborators[1]?.id === '14' && f1.watchers[0]?.id === '13');
const f2 = fromPrefill(pre, emptyForm(null, true), true);
check('fromPrefill зовнішній: без клієнта й людей', f2.client === null && f2.assignee === null && f2.acceptor === null
  && f2.collaborators.length === 0 && f2.watchers.length === 0);
check('fromPrefill зовнішній: назва й документ — так', f2.title === 'Купити папір' && f2.doc === doc);
check('fromPrefill: без assignee_id — лишається «я»', fromPrefill({ title: 'Х' }, e0, false).assignee?.id === '7');
check('fromPrefill: не об\'єкт — base як є', fromPrefill(null, e0, false) === e0);

// createError (Л13)
const T13: [string, string][] = [
  ['assignee_required', 'Вибери відповідального.'], ['bad_assignee', 'Цю людину не можна призначити.'],
  ['assignee_not_found', 'Цю людину не можна призначити.'], ['bad_space_id', 'Вибери простір.'], ['space_not_found', 'Простір не знайдено.'],
  ['subject_not_found', 'Повідомлення не знайдено або тобі його не видно.'], ['bad_anchor', 'Повідомлення не знайдено або тобі його не видно.'],
  ['subject_forbidden', 'З цієї розмови не можна створити завдання.'], ['bad_parent', 'Не вдалося створити підзавдання.'],
  ['bad_description', EDIT_FALLBACK], ['rich_text_unavailable', EDIT_FALLBACK], ['bad_is_important', EDIT_FALLBACK],
  ['bad_external_fields', EDIT_FALLBACK], ['bad_client_key', EDIT_FALLBACK], ['client_key_conflict', EDIT_FALLBACK],
];
for (const [code, text] of T13) check(`createError ${code}`, createError(code, code === 'subject_forbidden' ? 403 : 400, null) === text);
check('createError: EDIT_FALLBACK — дослівно', EDIT_FALLBACK === 'Не вдалося зберегти. Спробуй ще раз.');
check('createError: NO_LINK — дослівно', NO_LINK === "Немає зв'язку з Медіорою.");
for (const code of ['bad_title', 'bad_due_at', 'bad_planned_minutes', 'assignee_inactive', 'external_not_member', 'client_not_allowed',
  'space_archived', 'parent_not_found', 'bad_parent_id', 'bad_mention', 'forbidden']) {
  check(`createError ${code} — текст editError`, createError(code, 400, null) === editError(code, 400, null));
}
check('createError: client_service_stopped — message сервера', createError('client_service_stopped', 422, { message: 'Обслуговування зупинено з 01.12' })
  === 'Обслуговування зупинено з 01.12');
check('createError: мережа — NO_LINK', createError('network', 0, null) === NO_LINK);
check('TAGS_PARTIAL дослівно', TAGS_PARTIAL === 'Завдання створено, але не всі теги додано.');

// putDraft / takeDraft
check('takeDraft: порожньо — null', takeDraft() === null);
putDraft({ ...e0, title: 'Чернетка' });
check('takeDraft: перше — форма', takeDraft()?.title === 'Чернетка');
check('takeDraft: друге — null', takeDraft() === null);

// putCardNote / takeCardNote
putCardNote('55', TAGS_PARTIAL);
check('takeCardNote: інший id — null', takeCardNote('56') === null);
check('takeCardNote: свій id — текст, раз', takeCardNote('55') === TAGS_PARTIAL && takeCardNote('55') === null);

console.log(`${pass} PASS / ${fail} FAIL`);
if (fail) (globalThis as unknown as { process: { exitCode: number } }).process.exitCode = 1;
