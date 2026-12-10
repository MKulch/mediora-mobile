// MM-9b Т1 (Л3, Л14): чисте ядро картки завдання. Запуск: node --experimental-strip-types tests/taskCard.test.ts
import {
  CARD_ACTION_LABELS, actionTone, cardActions, cardError, cardFromRow, clearCards, getCard, parseCard, parseChecklistsReply, parseFilesReply,
  patchRow, planText, putCard, reorderPatches,
  type TaskCard,
} from '../src/tasks/taskCard.ts';
import { ACTION_LABELS, STATUS_TITLES, type TaskRow } from '../src/tasks/tasksCore.ts';

let pass = 0;
let fail = 0;
function check(name: string, ok: boolean): void {
  if (ok) pass++;
  else { fail++; console.log('FAIL: ' + name); }
}
const eq = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b);

// Співробітник (§5.13.3).
const STAFF = {
  id: 7, title: 'Звіт за листопад', status: 'in_progress', due_at: '2026-12-12T15:00:00.000Z', is_important: true, planned_minutes: 150,
  needs_acceptance: true, client_id: 3, client_name: 'ТОВ Ромашка', space_id: 2, space_name: 'Бухгалтерія', description: 'Текст',
  description_doc: { type: 'doc', content: [{ type: 'paragraph', content: [{ type: 'text', text: 'Текст' }] }] }, description_rev: 4,
  has_parent: true, parent: { exists: true, visible: true, id: 5, title: 'Річний звіт', status: 'in_progress' },
  children: [
    { id: 8, title: 'Акти', status: 'done', due_at: null, is_open: false, is_important: false, space_id: 2, space_name: 'Б', last_activity_at: null,
      assignee: { id: 11, name: 'Оля', avatar_url: null } },
    { id: 9, title: 'Рахунки', status: 'new', due_at: null, is_open: true, assignee: null },
    { id: 10 },
  ],
  roles: [
    { user_id: 1, role: 'author', name: 'Іван', avatar_url: '/api/mediora/users/1/avatar', is_external: false, active: true, position: 0 },
    { user_id: 2, role: 'assignee', name: 'Петро', avatar_url: null },
    { user_id: 3, role: 'acceptor', name: 'Марія', avatar_url: null },
    { user_id: 4, role: 'collaborator', name: 'Оля', avatar_url: null },
    { user_id: 5, role: 'collaborator', name: 'Сашко', avatar_url: null },
    { user_id: 6, role: 'watcher', name: 'Ніна', avatar_url: null },
    { user_id: 7, role: 'boss', name: 'Хтось' },
    { role: 'watcher', name: 'Без id' },
  ],
  my_roles: ['assignee'],
  checklists: [{ id: 1, title: 'Перевірка', items: [{ id: 1, title: 'Раз', is_done: true, done_by: 2, done_at: 'x' }, { id: 2, title: 'Два', is_done: false }] }],
  tags: [{ tag: 'терміново', added_by: 1, added_at: 'x' }, { tag: 'звіт' }],
  attachments: [{ id: 31, original_filename: 'акт.pdf', mime_type: 'application/pdf', byte_size: 2048, uploaded_by: 1, created_at: 'x', can_delete: true }],
  can_edit: true, can_checklist: true,
  available_actions: ['defer', 'complete', 'fly', 'return'],
  discussion: { conversation_id: 99, is_participant: true, unread_count: 2, muted: false, pinned_message: null },
};
const s = parseCard(STAFF, false) as TaskCard;
check('parseCard: співробітник — розібрано', s !== null && s.id === '7' && s.title === 'Звіт за листопад');
check('parseCard: status_title відсутній → STATUS_TITLES', s.statusTitle === STATUS_TITLES.in_progress && s.statusTitle === 'В роботі');
check('parseCard: isOpen — status !== done', s.isOpen === true && parseCard({ ...STAFF, status: 'done' }, false)?.isOpen === false);
check('parseCard: невідомий статус → код', parseCard({ ...STAFF, status: 'weird' }, false)?.statusTitle === 'weird');
check('parseCard: ролі → люди', s.people.author?.id === '1' && s.people.author?.name === 'Іван' && s.people.assignee?.id === '2'
  && s.people.acceptor?.id === '3');
check('parseCard: кілька співвиконавців', eq(s.people.collaborators.map((p) => p.id), ['4', '5']));
check('parseCard: спостерігачі (без id — геть)', eq(s.people.watchers.map((p) => p.id), ['6']));
check('parseCard: available_actions — невідомий геть, головна першою', eq(s.actions, ['complete', 'defer', 'return']));
check('parseCard: parent видимий', eq(s.parent, { id: '5', title: 'Річний звіт', status: 'in_progress' }));
check('parseCard: parent невидимий → null', parseCard({ ...STAFF, parent: { exists: true, visible: false } }, false)?.parent === null);
check('parseCard: parent null → null', parseCard({ ...STAFF, parent: null }, false)?.parent === null);
check('parseCard: підзавдання (без назви — геть)', s.children.length === 2 && s.children[0].id === '8' && s.children[0].isOpen === false
  && s.children[0].assignee?.name === 'Оля' && s.children[1].assignee === null);
check('parseCard: чек-лист done/total', s.checklists.length === 1 && s.checklists[0].done === 1 && s.checklists[0].total === 2
  && s.checklists[0].items[0].done === true && s.checklists[0].items[1].id === '2');
check('parseCard: теги', eq(s.tags, ['терміново', 'звіт']));
check('parseCard: файли', eq(s.files, [{ id: '31', original_filename: 'акт.pdf', mime_type: 'application/pdf', byte_size: 2048, canManage: true }]));
check('parseCard: план', s.plannedMinutes === 150);
check('parseCard: план — лише число ≥ 0', parseCard({ ...STAFF, planned_minutes: -5 }, false)?.plannedMinutes === null
  && parseCard({ ...STAFF, planned_minutes: '60' }, false)?.plannedMinutes === null);
check('parseCard: опис і документ', s.description === 'Текст' && typeof s.doc === 'object' && s.doc !== null);
check('parseCard: клієнт, простір, важливе, прийняття', s.clientName === 'ТОВ Ромашка' && s.spaceName === 'Бухгалтерія' && s.isImportant && s.needsAcceptance);
check('parseCard: не заготовка', s.partial === false);
check('parseCard: без id → null', parseCard({ ...STAFF, id: undefined }, false) === null);
check('parseCard: без title → null', parseCard({ ...STAFF, title: '' }, false) === null);
check('parseCard: сміття → null', parseCard(null, false) === null && parseCard('x', false) === null && parseCard([], false) === null);
const junk = parseCard({ id: '1', title: 'T', roles: 'x', children: 5, checklists: [null, { id: 1, items: 'x' }], attachments: [{}], available_actions: 'start' }, false);
check('parseCard: сміття в полях — без падіння', junk !== null && junk.children.length === 0 && junk.checklists.length === 1 && junk.checklists[0].total === 0
  && junk.files.length === 0 && junk.actions.length === 0 && junk.people.author === null && junk.doc === null);

// Зовнішній (§5.14.4): вітрина, actions замість available_actions.
const EXT = {
  id: '7', title: 'Звіт', status: 'in_acceptance', due_at: null, is_important: false, description: 'Текст', description_doc: null, description_rev: 1,
  client_id: 3, client_name: 'Ромашка', space_id: 2, space_name: 'Б', created_at: 'x', updated_at: 'x', status_changed_at: 'x', completed_at: null,
  my_roles: ['acceptor'], needs_acceptance: true,
  parent: { id: 5, title: 'Річний', status: 'new' },
  children: [{ id: 8, title: 'Акти', status: 'new', is_open: true, due_at: null, is_important: false, space_id: 2, space_name: 'Б', assignee: null }],
  roles: [{ user_id: 1, role: 'author', name: 'Іван', avatar_url: null, is_external: false, removable: false }],
  checklists: [{ id: 1, title: '', items: [{ id: 1, title: 'Раз', is_done: true }] }],
  attachments: [{ id: 31, original_filename: 'a.png', mime_type: 'image/png', byte_size: 10, created_at: 'x' }],
  actions: ['return', 'accept'],
  available_actions: ['complete'],
};
const e = parseCard(EXT, true) as TaskCard;
check('parseCard зовнішнього: розібрано без tags / planned_minutes / discussion', e !== null && e.id === '7');
check('parseCard зовнішнього: actions, не available_actions; головна першою', eq(e.actions, ['accept', 'return']));
check('parseCard зовнішнього: tags = []', eq(e.tags, []) && eq(parseCard({ ...EXT, tags: [{ tag: 'x' }] }, true)?.tags, []));
check('parseCard зовнішнього: план — null', e.plannedMinutes === null && parseCard({ ...EXT, planned_minutes: 60 }, true)?.plannedMinutes === null);
check('parseCard зовнішнього: parent видимий', eq(e.parent, { id: '5', title: 'Річний', status: 'new' }));
check('parseCard зовнішнього: без actions — дій немає', parseCard({ ...EXT, actions: undefined }, true)?.actions.length === 0);
check('parseCard зовнішнього: файли, чек-лист, підзавдання', e.files.length === 1 && e.checklists[0].total === 1 && e.children.length === 1);

// Дії.
check('CARD_ACTION_LABELS: сім підписів', Object.keys(CARD_ACTION_LABELS).length === 7 && CARD_ACTION_LABELS.defer === 'Відкласти'
  && CARD_ACTION_LABELS.return === 'Повернути в роботу');
check('CARD_ACTION_LABELS: п\'ять — з ACTION_LABELS', (['start', 'complete', 'resume', 'accept', 'reopen'] as const).every((a) => CARD_ACTION_LABELS[a] === ACTION_LABELS[a]));
check('cardActions: дублі — раз', eq(cardActions(['start', 'start', 'defer'], 'new'), ['start', 'defer']));
check('cardActions: головної немає серед дозволених — порядок як прийшов', eq(cardActions(['defer', 'return'], 'in_progress'), ['defer', 'return']));
check('cardActions: об\'єкти з action', eq(cardActions([{ action: 'accept' }, { code: 'return' }], 'in_acceptance'), ['accept', 'return']));
check('actionTone: головна — primary', actionTone('complete', 'in_progress') === 'primary' && actionTone('accept', 'in_acceptance') === 'primary');
check('actionTone: return — danger', actionTone('return', 'in_acceptance') === 'danger');
check('actionTone: решта — secondary', actionTone('defer', 'in_progress') === 'secondary' && actionTone('start', 'in_progress') === 'secondary');

// Відмови.
check('cardError: comment_required', cardError('comment_required', 400) === 'Напиши, що треба доробити.');
check('cardError: bad_comment', cardError('bad_comment', 400) === 'Напиши, що треба доробити.');
check('cardError: 403', cardError('forbidden', 403) === 'Тобі не можна змінити статус цього завдання.');
check('cardError: 409', cardError('bad_transition', 409) === 'Завдання вже змінили — список оновлено.' && cardError('concurrent_update', 409) === 'Завдання вже змінили — список оновлено.');
check('cardError: мережа', cardError('network', 0) === "Немає зв'язку із сервером. Перевір інтернет і спробуй ще раз." && cardError(null, null).startsWith('Немає'));

// План.
check('planText', planText(150) === '2 год 30 хв' && planText(120) === '2 год' && planText(45) === '45 хв' && planText(0) === null && planText(null) === null);

// Заготовка з рядка й рядок за карткою.
const ROW: TaskRow = {
  id: '7', status: 'new', status_title: 'Нове', is_open: true, space_id: null, space_name: 'Б', client_id: null, client_name: null,
  title: 'Звіт', due_at: null, is_important: false, has_visible_children: false, subtasks_total: null, subtasks_done: null,
  checklist_total: null, checklist_done: null, unread_count: null, muted: false, has_unread_notif: false, has_signal: false,
  assignee: { id: '2', name: 'Петро', avatar_url: null }, author: null, tags: [],
};
const pre = cardFromRow(ROW);
check('cardFromRow: заготовка — назва, статус, без дій', pre.partial && pre.title === 'Звіт' && pre.statusTitle === 'Нове' && pre.actions.length === 0
  && pre.people.assignee?.id === '2');
const patched = patchRow(ROW, s);
check('patchRow: статус і назва з картки', patched.status === 'in_progress' && patched.status_title === 'В роботі' && patched.title === 'Звіт за листопад'
  && patched.is_open && patched.is_important && patched.space_name === 'Б');

// Пам'ять карток: ≤ 10, найдавніше використана — геть.
clearCards();
for (let i = 1; i <= 10; i++) putCard(String(i), { ...s, id: String(i) });
check('пам\'ять: 10 карток', getCard('1') !== null && getCard('10') !== null);
// '1' щойно прочитано — давнішою стала '2'.
putCard('11', { ...s, id: '11' });
check('пам\'ять: 11-та витісняє найдавніше використану', getCard('2') === null && getCard('1') !== null && getCard('11') !== null);
putCard('12', { ...s, id: '12' });
check('пам\'ять: get оновлює давність', getCard('3') === null && getCard('1') !== null);
clearCards();
check('пам\'ять: clearCards', getCard('1') === null && getCard('11') === null);

// MM-9c (Л13): блок обговорення — лише співробітнику; заготовка з рядка — null.
{
  const d = parseCard({ ...STAFF, discussion: { conversation_id: '77', is_participant: true, unread_count: 2, muted: false, pinned_message: null } }, false);
  check('9c: discussion співробітника розібрано', JSON.stringify(d?.discussion) === JSON.stringify({ conversationId: 77, isParticipant: true, unread: 2, muted: false }));
  check('9c: без discussion → null', parseCard({ ...STAFF, discussion: undefined }, false)?.discussion === null);
  check('9c: зовнішній — discussion null', parseCard({ ...EXT, discussion: { conversation_id: '77', is_participant: true, unread_count: 2 } }, true)?.discussion === null);
}

// MM-9d (Л4, Л14): права, id клієнта й простору, мої ролі, removable зовнішнього.
{
  const st = parseCard({ ...STAFF, can_edit: true, can_set_acceptor: false, can_delete: true, space_acceptance_mode: 'always' }, false) as TaskCard;
  check('9d: perms співробітника — з прапорців', st.perms.title && st.perms.client && st.perms.tags && !st.perms.acceptor && st.perms.delete);
  // MM-9e (Л5): «Історія» співробітнику — завжди (history: true); решта без прапорців — false.
  check('9d: без прапорців — perms усі false (крім history 9e)', Object.entries((parseCard({ id: 1, title: 'T' }, false) as TaskCard).perms).every(([k, v]) => v === (k === 'history')));
  check('9d: clientId / spaceId — рядками', st.clientId === '3' && st.spaceId === '2');
  check('9d: spaceAcceptanceMode, descriptionRev', st.spaceAcceptanceMode === 'always' && st.descriptionRev === 4);
  check('9d: myRoles', eq(st.myRoles, ['assignee']));
  check('9d: співробітник — removable false (навіть якщо прийшло true)',
    parseCard({ ...STAFF, roles: [{ user_id: 6, role: 'watcher', name: 'Ніна', removable: true }] }, false)?.people.watchers[0]?.removable === false);
  const ex = parseCard({
    ...EXT, can_edit: true, can_set_acceptor: true, can_transfer_author: true, can_add_watcher: true, can_edit_due: true,
    roles: [...EXT.roles, { user_id: 9, role: 'watcher', name: 'Оля', avatar_url: null, removable: true }, { user_id: 10, role: 'watcher', name: 'Ніна', removable: false }],
  }, true) as TaskCard;
  check('9d: зовнішній — removable з roles[]', ex.people.watchers.map((p) => `${p.id}:${p.removable}`).join() === '9:true,10:false');
  check('9d: зовнішній — acceptor / transferAuthor / tags — false', !ex.perms.acceptor && !ex.perms.transferAuthor && !ex.perms.tags && !ex.perms.client);
  check('9d: зовнішній — title / due / addWatcher з вітрини', ex.perms.title && ex.perms.due && ex.perms.addWatcher);
  check('9d: зовнішній — myRoles, clientId', eq(ex.myRoles, ['acceptor']) && ex.clientId === '3' && ex.spaceId === '2');
  check('9d: заготовка — perms усі false, id з рядка', Object.values(pre.perms).every((v) => v === false) && pre.myRoles.length === 0 && pre.descriptionRev === null);
}

// MM-9e (Л4, Л14): sortOrder, canManage, відповіді чек-листів і файлів, «Вгору» / «Вниз».
{
  const cl = parseCard({ ...STAFF, checklists: [
    { id: 4, title: 'Б', sort_order: 1, items: [{ id: 1, title: 'a', is_done: false, sort_order: 3 }, { id: 2, title: 'b', is_done: true, sort_order: 7 }] },
    { id: 3, title: 'А', items: [{ id: 5, title: 'c' }] },
  ] }, false) as TaskCard;
  check('9e: sortOrder пунктів — з sort_order', cl.checklists[0].items.map((i) => i.sortOrder).join() === '3,7');
  check('9e: sortOrder списку — з sort_order; без нього — позиція', cl.checklists[0].sortOrder === 1 && cl.checklists[1].sortOrder === 1
    && cl.checklists[1].items[0].sortOrder === 0);
  const f1 = parseCard({ ...STAFF, attachments: [{ id: 1, can_delete: true }, { id: 2, can_delete: false }, { id: 3 }, { id: 4, can_delete: 'true' }] }, false) as TaskCard;
  check('9e: canManage співробітника — лише can_delete === true', f1.files.map((x) => x.canManage).join() === 'true,false,false,false');
  const f2 = parseCard({ ...EXT, attachments: [{ id: 1, can_delete: true }] }, true) as TaskCard;
  check('9e: зовнішній з can_delete: true — canManage false', f2.files.length === 1 && f2.files[0].canManage === false);
  // Відповіді.
  const R = { checklists: [{ id: 9, title: 'Чек-лист 2', sort_order: 2, items: [{ id: 11, checklist_id: 9, title: 'x', is_done: true, done_by: 1, done_at: 'y', sort_order: 0 }] }] };
  const rc = parseChecklistsReply(R, false);
  check('9e: parseChecklistsReply — повний стан', rc !== null && rc.length === 1 && rc[0].id === '9' && rc[0].done === 1 && rc[0].items[0].id === '11'
    && rc[0].sortOrder === 2);
  const rcx = parseChecklistsReply({ checklists: [{ id: 9, title: '', items: [{ id: 11, checklist_id: 9, title: 'x', is_done: false, sort_order: 0 }] }] }, true);
  check('9e: parseChecklistsReply зовнішнього — без done_by', rcx !== null && rcx[0].items[0].done === false && rcx[0].total === 1);
  check('9e: parseChecklistsReply порожній — []', eq(parseChecklistsReply({ checklists: [] }, false), []));
  for (const junk of [null, 'x', 5, {}, { checklists: 'x' }, { attachments: [] }]) {
    check(`9e: parseChecklistsReply сміття ${JSON.stringify(junk)} → null`, parseChecklistsReply(junk, false) === null);
  }
  const rf = parseFilesReply({ attachments: [{ id: 31, original_filename: 'a.pdf', mime_type: 'application/pdf', byte_size: 5, can_delete: true }, null] }, false);
  check('9e: parseFilesReply — поточний набір', eq(rf, [{ id: '31', original_filename: 'a.pdf', mime_type: 'application/pdf', byte_size: 5, canManage: true }]));
  check('9e: parseFilesReply зовнішнього — canManage false', parseFilesReply({ attachments: [{ id: 1, can_delete: true }] }, true)?.[0].canManage === false);
  for (const junk of [null, [], { attachments: 'x' }, { checklists: [] }]) {
    check(`9e: parseFilesReply сміття ${JSON.stringify(junk)} → null`, parseFilesReply(junk, false) === null);
  }
  // reorderPatches.
  const L3 = [{ id: 'a', sortOrder: 0 }, { id: 'b', sortOrder: 1 }, { id: 'c', sortOrder: 2 }];
  check('9e: вгору з середини — 2 правки', eq(reorderPatches(L3, 'b', 'up'), [{ itemId: 'b', sortOrder: 0 }, { itemId: 'a', sortOrder: 1 }]));
  check('9e: вниз з середини — 2 правки', eq(reorderPatches(L3, 'b', 'down'), [{ itemId: 'c', sortOrder: 1 }, { itemId: 'b', sortOrder: 2 }]));
  check('9e: перший вгору — []', eq(reorderPatches(L3, 'a', 'up'), []));
  check('9e: останній вниз — []', eq(reorderPatches(L3, 'c', 'down'), []));
  check('9e: невідомий пункт — []', eq(reorderPatches(L3, 'z', 'up'), []));
  check('9e: ненормалізовані 5, 5, 9 — нормалізація', eq(reorderPatches([{ id: 'a', sortOrder: 5 }, { id: 'b', sortOrder: 5 }, { id: 'c', sortOrder: 9 }], 'c', 'up'),
    [{ itemId: 'a', sortOrder: 0 }, { itemId: 'c', sortOrder: 1 }, { itemId: 'b', sortOrder: 2 }]));
  check('9e: вхідний масив не змінено', L3.map((x) => x.id).join() === 'a,b,c');
}

console.log(`${pass} PASS / ${fail} FAIL`);
if (fail) (globalThis as unknown as { process: { exitCode: number } }).process.exitCode = 1;
