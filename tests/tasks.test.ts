// MM-9a Т1 (Л3, Л10): чисте ядро вкладки «Мої завдання». Запуск: node --experimental-strip-types tests/tasks.test.ts
import {
  ACTION_LABELS, EMPTY_TEXTS, GROUP_TITLES, NO_FILTERS, SCOPE_LABELS, SORT_LABELS, STATUS_LABELS, STATUS_TITLES,
  applyStatus, canSwipe, clampQ, defaultScope, dueGroup, dueWords, emptyText, filterCount, groupRows, groupsOn, keepRow, listQueryString,
  TASKS_LIVE_TYPES, mergeClients, mergeTags, normalizeScope, parseList, parseUnread, parseView, primaryAction, queryFor, scopesFor, statusError, statusIcon,
  type ListQuery, type TaskRow,
} from '../src/tasks/tasksCore.ts';

let pass = 0;
let fail = 0;
function check(name: string, ok: boolean): void {
  if (ok) pass++;
  else { fail++; console.log('FAIL: ' + name); }
}
const eq = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b);

// Час — локальний (як на телефоні): середа 10.12.2026, 12:00.
const NOW = new Date(2026, 11, 10, 12, 0);
const at = (y: number, mo: number, d: number, h = 12, mi = 0) => new Date(y, mo, d, h, mi).toISOString();

function mk(p: Partial<TaskRow>): TaskRow {
  return {
    id: '1', status: 'new', status_title: 'Нове', is_open: true, space_id: null, space_name: null, client_id: null, client_name: null,
    title: 'Завдання', due_at: null, is_important: false, has_visible_children: false, subtasks_total: null, subtasks_done: null,
    checklist_total: null, checklist_done: null, unread_count: null, muted: false, has_unread_notif: false, has_signal: false,
    assignee: null, author: null, tags: [], ...p,
  };
}

// parseList
{
  const p = parseList({
    items: [
      { id: 7, title: 'Звіт', status: 'in_progress', status_title: 'В роботі', is_open: true, assignee: { id: 3, name: 'Оля', avatar_url: null },
        author: { id: '4', name: 'Ігор' }, tags: ['a', 5, ''], subtasks_total: 'x', subtasks_done: 2, unread_count: 3, has_signal: true },
      { id: '8' },
      { title: 'без id' },
      null,
      'сміття',
      { id: '7', title: 'дубль' },
    ],
    has_more: true,
    can_manage: true,
  });
  check('parseList: рядки без id чи title — геть, дублі — геть', p.items.length === 1);
  const r = p.items[0];
  check('parseList: id число → рядок', r.id === '7' && r.assignee?.id === '3' && r.author?.id === '4');
  check('parseList: нечислові лічильники → null', r.subtasks_total === null && r.subtasks_done === 2 && r.unread_count === 3);
  check('parseList: теги — лише непорожні рядки', eq(r.tags, ['a']));
  check('parseList: has_more і can_manage', p.hasMore === true && p.canManage === true);
  check('parseList: сміття безпечно', eq(parseList(null), { items: [], hasMore: false, canManage: null }) && parseList({ items: 'x' }).items.length === 0);
  // Вітрина зовнішнього (§5.14.4): без kind, tags, subtasks_*, has_signal, has_unread_notif, can_manage.
  const ext = parseList({ items: [{ id: '9', title: 'Вітрина', status: 'done', assignee: { id: '1', name: 'А', avatar_url: null, is_external: true } }], has_more: false });
  const e = ext.items[0];
  check('parseList: вітрина зовнішнього без падінь', ext.items.length === 1 && eq(e.tags, []) && e.subtasks_total === null
    && e.has_signal === false && e.has_unread_notif === false && ext.canManage === null);
  check('parseList: is_open без поля — за статусом', e.is_open === false && parseList({ items: [{ id: 1, title: 't', status: 'deferred' }] }).items[0].is_open === true);
}

// parseUnread
{
  const u = parseUnread({ count: 4, tabs: { doing: 2, mine: 4, space: 1, bogus: 3, all: 'x' }, fresh: 1 });
  check('parseUnread: count і відомі вкладки', u.count === 4 && eq(u.tabs, { doing: 2, mine: 4 }));
  check('parseUnread: сміття → 0', eq(parseUnread('x'), { count: 0, tabs: {} }));
}

// scopesFor / normalizeScope / defaultScope
{
  check('scopesFor: співробітник без can_manage', eq(scopesFor(false, null, null), ['doing', 'mine', 'assigned', 'accepting', 'helping', 'watching', 'all']));
  check('scopesFor: співробітник з can_manage', eq(scopesFor(false, true, null), ['doing', 'mine', 'assigned', 'accepting', 'helping', 'watching', 'managing', 'all']));
  check('scopesFor: can_manage false — без «Керую»', !scopesFor(false, false, null).includes('managing'));
  check('scopesFor: зовнішній до відповіді — п\'ять', eq(scopesFor(true, null, null), ['mine', 'assigned', 'accepting', 'watching', 'all']));
  const ext = scopesFor(true, true, { doing: 1, helping: 2, managing: 3, mine: 0, accepting: 1, all: 4 });
  check('scopesFor: зовнішній — лише ключі tabs, без doing / helping / managing', eq(ext, ['mine', 'accepting', 'all']));
  check('defaultScope', defaultScope(false) === 'doing' && defaultScope(true) === 'mine');
  check('normalizeScope: збережене з переліку', normalizeScope('watching', scopesFor(false, null, null)) === 'watching');
  check('normalizeScope: «Керую» без can_manage → «Роблю»', normalizeScope('managing', scopesFor(false, null, null)) === 'doing');
  check('normalizeScope: зовнішній, «Роблю» → «Мої»', normalizeScope('doing', scopesFor(true, null, null)) === 'mine');
  check('normalizeScope: сміття', normalizeScope(5, scopesFor(false, null, null)) === 'doing');
  check('parseView: биті дані — типові', eq(parseView('{oops', scopesFor(false, null, null)), { scope: 'doing', status: 'open', sort: 'due', groups: 'due' }));
  check('parseView: збережене', eq(parseView(JSON.stringify({ scope: 'all', status: 'done', sort: 'activity', groups: 'none' }), scopesFor(false, null, null)),
    { scope: 'all', status: 'done', sort: 'activity', groups: 'none' }));
  check('parseView: чужа вкладка зовнішньому — типова', parseView(JSON.stringify({ scope: 'helping' }), scopesFor(true, null, null)).scope === 'mine');
}

// listQueryString / queryFor / filterCount
{
  const base: ListQuery = { scope: 'doing', status: 'open', sort: 'due', q: '', clientId: null, tag: null, assigneeId: null, signal: false, limit: 50, offset: 0 };
  check('listQueryString: порожні не шлються', listQueryString(base) === 'scope=doing&status=open&sort=due&limit=50&offset=0');
  const s = listQueryString({ ...base, q: 'а&б #1 ж', tag: 'x/y', clientId: '5', assigneeId: '9', signal: true });
  check('listQueryString: q закодовано (&, #, кирилиця)', s.includes('q=' + encodeURIComponent('а&б #1 ж')) && !s.includes('а&б') && !s.includes('#'));
  check('listQueryString: фільтри', s.includes('client_id=5') && s.includes('tag=x%2Fy') && s.includes('assignee_id=9') && s.includes('signal=1'));
  const f = { client: { id: '5', name: 'Клієнт' }, tag: 't', assignee: { id: '9', name: 'Оля' }, signal: true };
  const v = { scope: 'mine' as const, status: 'open' as const, sort: 'due' as const, groups: 'due' as const };
  const staff = listQueryString(queryFor(v, f, 'звіт', false, 50, 0));
  const ext = listQueryString(queryFor(v, f, 'звіт', true, 50, 0));
  check('queryFor: співробітник — усі фільтри', staff.includes('tag=t') && staff.includes('assignee_id=9') && staff.includes('signal=1') && staff.includes('client_id=5'));
  check('queryFor: зовнішньому — без tag / assignee_id / signal', !ext.includes('tag=') && !ext.includes('assignee_id=') && !ext.includes('signal=')
    && ext.includes('client_id=5'));
  check('filterCount', filterCount(f, false) === 4 && filterCount(f, true) === 1 && filterCount(NO_FILTERS, false) === 0);
}

// clampQ
{
  check('clampQ: 13 слів → 12', clampQ(' a1 a2 a3 a4 a5 a6 a7 a8 a9 a10 a11 a12 a13 ') === 'a1 a2 a3 a4 a5 a6 a7 a8 a9 a10 a11 a12');
  check('clampQ: 1 літера → порожньо', clampQ(' я ') === '' && clampQ('') === '');
  check('clampQ: обрізка і пробіли', clampQ('  звіт   за  місяць ') === 'звіт за місяць');
}

// dueWords
{
  check('dueWords: без терміну', dueWords(null, true, NOW) === null && dueWords('x', true, NOW) === null);
  check('dueWords: 3 год тому', eq(dueWords(at(2026, 11, 10, 9), true, NOW), { text: 'прострочено 3 год', tone: 'overdue' }));
  check('dueWords: 20 хв тому — мінімум 1 год', dueWords(at(2026, 11, 10, 11, 40), true, NOW)?.text === 'прострочено 1 год');
  check('dueWords: 2 дн тому', dueWords(at(2026, 11, 8, 10), true, NOW)?.text === 'прострочено 2 дн');
  check('dueWords: 2 тиж тому', dueWords(at(2026, 10, 25, 12), true, NOW)?.text === 'прострочено 2 тиж');
  check('dueWords: 2 міс тому', dueWords(at(2026, 9, 1, 12), true, NOW)?.text === 'прострочено 2 міс');
  check('dueWords: сьогодні 16:00', eq(dueWords(at(2026, 11, 10, 16), true, NOW), { text: 'сьогодні 16:00', tone: 'today' }));
  check('dueWords: сьогодні 23:59 — без години', eq(dueWords(at(2026, 11, 10, 23, 59), true, NOW), { text: 'сьогодні', tone: 'today' }));
  check('dueWords: завтра 09:30', eq(dueWords(at(2026, 11, 11, 9, 30), true, NOW), { text: 'завтра 09:30', tone: 'plain' }));
  check('dueWords: завтра 00:00 — без години', dueWords(at(2026, 11, 11, 0, 0), true, NOW)?.text === 'завтра');
  check('dueWords: цей рік', dueWords(at(2026, 11, 24, 23, 59), true, NOW)?.text === '24 груд.');
  check('dueWords: інший рік', dueWords(at(2027, 0, 12, 23, 59), true, NOW)?.text === '12.01.2027');
  const closed = dueWords(at(2026, 11, 8, 10), false, NOW);
  check('dueWords: закрите в минулому — не «прострочено»', closed !== null && closed.tone !== 'overdue' && !closed.text.startsWith('прострочено') && closed.text === '8 груд. 10:00');
}

// dueGroup
{
  const g = (iso: string | null, open = true) => dueGroup({ due_at: iso, is_open: open }, NOW);
  check('dueGroup: учора 23:59 → overdue', g(at(2026, 11, 9, 23, 59)) === 'overdue');
  check('dueGroup: сьогодні 23:59 о 12:00 → today', g(at(2026, 11, 10, 23, 59)) === 'today');
  check('dueGroup: сьогодні 00:00 («без години») о 12:00 → today', g(at(2026, 11, 10, 0, 0)) === 'today');
  check('dueGroup: сьогодні 09:00 о 12:00 → overdue', g(at(2026, 11, 10, 9)) === 'overdue');
  check('dueGroup: сьогодні 16:00 → today', g(at(2026, 11, 10, 16)) === 'today');
  check('dueGroup: завтра → tomorrow', g(at(2026, 11, 11, 23, 59)) === 'tomorrow');
  check('dueGroup: неділя цього тижня → week', g(at(2026, 11, 13, 23, 59)) === 'week');
  check('dueGroup: понеділок наступного → later', g(at(2026, 11, 14, 23, 59)) === 'later');
  check('dueGroup: без терміну → none', g(null) === 'none');
  check('dueGroup: закрите з минулим — none', g(at(2026, 11, 1), false) === 'none');
  const sun = new Date(2026, 11, 13, 12);
  check('dueGroup: у неділю понеділок — later', dueGroup({ due_at: at(2026, 11, 15, 23, 59), is_open: true }, sun) === 'later');
}

// groupRows / groupsOn
{
  const rows = [
    mk({ id: 'a', due_at: null }),
    mk({ id: 'b', due_at: at(2026, 11, 20, 23, 59) }),
    mk({ id: 'c', due_at: at(2026, 11, 1) }),
    mk({ id: 'd', due_at: at(2026, 11, 10, 18) }),
    mk({ id: 'e', due_at: at(2026, 11, 2) }),
  ];
  const s = groupRows(rows, NOW, false);
  check('groupRows: порядок секцій, порожні пропущено', eq(s.map((x) => x.key), ['overdue', 'today', 'later', 'none']));
  check('groupRows: рядки — як від сервера', eq(s[0].data.map((r) => r.id), ['c', 'e']));
  check('groupRows: назви', s[0].title === 'Прострочені' && s[3].title === 'Без терміну');
  check('groupRows: due_desc — зворотно, «Без терміну» останнє', eq(groupRows(rows, NOW, true).map((x) => x.key), ['later', 'today', 'overdue', 'none']));
  check('groupsOn: за терміном і відкриті', groupsOn('open', 'due', 'due') && groupsOn('in_progress', 'due_desc', 'due'));
  check('groupsOn: ні — інший порядок, «Без груп», завершені, усі', !groupsOn('open', 'created', 'due') && !groupsOn('open', 'due', 'none')
    && !groupsOn('done', 'due', 'due') && !groupsOn('all', 'due', 'due'));
}

// primaryAction / canSwipe
{
  check('primaryAction: мапа вебу', primaryAction('new') === 'start' && primaryAction('in_progress') === 'complete' && primaryAction('deferred') === 'resume'
    && primaryAction('in_acceptance') === 'accept' && primaryAction('done') === 'reopen' && primaryAction('x') === null);
  check('ACTION_LABELS', eq(Object.values(ACTION_LABELS), ['Почати', 'Завершити', 'Продовжити', 'Прийняти', 'Відновити']));
  const me = '10';
  const mine = mk({ status: 'in_progress', assignee: { id: me, name: 'Я', avatar_url: null }, author: { id: '2', name: 'Б', avatar_url: null } });
  const watched = mk({ status: 'in_progress', assignee: { id: '3', name: 'В', avatar_url: null }, author: { id: '2', name: 'Б', avatar_url: null } });
  check('canSwipe: відповідальний', canSwipe(mine, 'doing', me, false));
  check('canSwipe: спостерігач — ні', !canSwipe(watched, 'watching', me, false) && !canSwipe(watched, 'all', me, false));
  const acc = mk({ status: 'in_acceptance', assignee: { id: '3', name: 'В', avatar_url: null } });
  check('canSwipe: приймаючий у «Приймаю» — так', canSwipe(acc, 'accepting', me, false));
  check('canSwipe: «Прийняти» поза «Приймаю» — ні', !canSwipe(acc, 'mine', me, false));
  const doneMine = mk({ status: 'done', is_open: false, assignee: { id: me, name: 'Я', avatar_url: null }, author: { id: '2', name: 'Б', avatar_url: null } });
  const doneAuthor = mk({ status: 'done', is_open: false, assignee: { id: '3', name: 'В', avatar_url: null }, author: { id: me, name: 'Я', avatar_url: null } });
  check('canSwipe: «Відновити» відповідальному — ні', !canSwipe(doneMine, 'doing', me, false));
  check('canSwipe: «Відновити» постановнику — так', canSwipe(doneAuthor, 'assigned', me, false));
  check('canSwipe: зовнішній — лише «Прийняти» у «Приймаю»', canSwipe(acc, 'accepting', me, true) && !canSwipe(mine, 'mine', me, true) && !canSwipe(doneAuthor, 'assigned', me, true));
  check('canSwipe: без мене чи невідомий статус — ні', !canSwipe(mine, 'doing', null, false) && !canSwipe(mk({ status: 'x', assignee: mine.assignee }), 'doing', me, false));
}

// statusError / applyStatus / keepRow
{
  check('statusError: 403', statusError('forbidden', 403) === 'Тобі не можна змінити статус цього завдання.');
  check('statusError: 409', statusError('bad_transition', 409) === 'Завдання вже змінили — список оновлено.'
    && statusError('concurrent_update', 409) === 'Завдання вже змінили — список оновлено.');
  check('statusError: мережа', statusError('network', 0) === "Немає зв'язку із сервером. Перевір інтернет і спробуй ще раз." && statusError(null, null).startsWith('Немає зв'));
  check('statusError: інше', statusError('x', 500) === 'Не вдалося змінити статус. Спробуй ще раз трохи згодом.');
  const r = mk({ status: 'in_progress', status_title: 'В роботі' });
  const a = applyStatus(r, { status: 'done', is_open: false, roles: {}, available_actions: [] });
  check('applyStatus: статус, запасна назва, is_open', a.status === 'done' && a.status_title === 'Завершено' && a.is_open === false && a.id === r.id);
  check('applyStatus: назва з відповіді', applyStatus(r, { status: 'in_acceptance', status_title: 'На прийнятті (тест)', is_open: true }).status_title === 'На прийнятті (тест)');
  check('applyStatus: сміття — без змін', eq(applyStatus(r, null), r));
  check('keepRow', keepRow(a, 'all') && !keepRow(a, 'open') && keepRow(a, 'done') && !keepRow(a, 'in_progress') && keepRow(r, 'open') && keepRow(r, 'in_progress'));
}

// тексти
{
  check('SCOPE_LABELS', eq(SCOPE_LABELS, { doing: 'Роблю', mine: 'Мої', assigned: 'Доручив', accepting: 'Приймаю', helping: 'Допомагаю',
    watching: 'Спостерігаю', managing: 'Керую', all: 'Усі' }));
  check('STATUS_LABELS', eq(Object.values(STATUS_LABELS), ['Відкриті', 'Нове', 'В роботі', 'На прийнятті', 'Відкладено', 'Завершено', 'Усі']));
  check('STATUS_TITLES', STATUS_TITLES.deferred === 'Відкладено' && STATUS_TITLES.in_acceptance === 'На прийнятті');
  check('SORT_LABELS', eq(Object.values(SORT_LABELS), ['За терміном', 'Термін — з кінця', 'Нові', 'Активність']));
  check('GROUP_TITLES', eq(Object.values(GROUP_TITLES), ['Прострочені', 'Сьогодні', 'Завтра', 'Цей тиждень', 'Пізніше', 'Без терміну']));
  check('EMPTY_TEXTS', EMPTY_TEXTS.doing === 'Немає завдань, де ти відповідальний.' && EMPTY_TEXTS.watching === 'Ти не стежиш за жодним завданням.'
    && EMPTY_TEXTS.managing === 'У твоєму відділі немає відкритих завдань.' && Object.keys(EMPTY_TEXTS).length === 8);
  check('emptyText: з пошуком чи фільтром', emptyText('doing', true) === 'Нічого не знайдено. Зміни пошук чи фільтри.' && emptyText('all', false) === 'Немає доступних тобі завдань.');
}

// mergeClients / mergeTags
{
  const rows = [mk({ id: '1', client_id: '2', client_name: 'Яблуко', tags: ['б'] }), mk({ id: '2', client_id: '1', client_name: 'Альфа', tags: ['а', 'б'] }),
    mk({ id: '3', client_id: '2', client_name: 'Яблуко' })];
  check('mergeClients: унікальні, за абеткою', eq(mergeClients([], rows), [{ id: '1', name: 'Альфа' }, { id: '2', name: 'Яблуко' }]));
  check('mergeTags: унікальні, за абеткою', eq(mergeTags(['в'], rows), ['а', 'б', 'в']));
}

// MM-9b (Л7): значок статусу — спільний для рядка й картки.
check('statusIcon: пʼять статусів', statusIcon('new').name === 'ellipse-outline' && statusIcon('in_progress').name === 'contrast'
  && statusIcon('in_acceptance').name === 'radio-button-on' && statusIcon('done').name === 'checkmark-circle' && statusIcon('deferred').name === 'pause-circle-outline');
check('statusIcon: кольори', statusIcon('done').color === 'success' && statusIcon('in_progress').color === 'warning' && statusIcon('in_acceptance').color === 'accentText');
check('statusIcon: невідомий → як new', statusIcon('weird').name === 'ellipse-outline' && statusIcon('weird').color === 'textMuted');

// MM-9c (Л4): події, що оновлюють список, — з work_item_message (бульбашка обговорення наживо).
for (const t of ['notification', 'attention_changed', 'work_item_read', 'resync', 'work_item_message']) {
  check('TASKS_LIVE_TYPES: ' + t, TASKS_LIVE_TYPES.has(t));
}
check('TASKS_LIVE_TYPES: message (чат) — ні', !TASKS_LIVE_TYPES.has('message'));

console.log(`${pass} PASS / ${fail} FAIL`);
if (fail) (globalThis as unknown as { process: { exitCode: number } }).process.exitCode = 1;
