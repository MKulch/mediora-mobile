// MM-9c Т1 (Л5): чисте ядро обговорення завдання. Запуск: node --experimental-strip-types tests/discussion.test.ts
import { MENTION_LIST_MAX, mentionCandidates, type MentionCandidate } from '../src/messenger/actionsCore.ts';
import { CHANGE_FALLBACK, changeText, chatMode, discussionRoute, mergeMentions, parseDiscussion } from '../src/tasks/discussion.ts';
import { historyActor, historyPhrase, parseHistoryPage } from '../src/tasks/discussion.ts';

let pass = 0;
let fail = 0;
function check(name: string, ok: boolean): void {
  if (ok) pass++;
  else { fail++; console.log('FAIL: ' + name); }
}
const eq = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b);

// parseDiscussion
check('parseDiscussion: рядок «123» → 123', parseDiscussion({ conversation_id: '123', is_participant: true, unread_count: 3, muted: false })?.conversationId === 123);
check('parseDiscussion: число → як є', parseDiscussion({ conversation_id: 7, is_participant: true })?.conversationId === 7);
check('parseDiscussion: учасник, unread, muted', eq(parseDiscussion({ conversation_id: '5', is_participant: true, unread_count: 4, muted: true, pinned_message: null }),
  { conversationId: 5, isParticipant: true, unread: 4, muted: true }));
check('parseDiscussion: is_participant без conversation_id → false', parseDiscussion({ conversation_id: null, is_participant: true })?.isParticipant === false);
check('parseDiscussion: is_participant "true" (рядок) → false', parseDiscussion({ conversation_id: '5', is_participant: 'true' })?.isParticipant === false);
check('parseDiscussion: сміттєвий conversation_id → null', parseDiscussion({ conversation_id: 'abc' })?.conversationId === null
  && parseDiscussion({ conversation_id: '0' })?.conversationId === null && parseDiscussion({ conversation_id: -3 })?.conversationId === null);
check('parseDiscussion: unread не ціле → 0', parseDiscussion({ unread_count: -1 })?.unread === 0 && parseDiscussion({ unread_count: 1.5 })?.unread === 0
  && parseDiscussion({ unread_count: '3' })?.unread === 0);
for (const junk of [null, undefined, 'x', 5, [], true] as unknown[]) {
  check(`parseDiscussion(${JSON.stringify(junk) ?? 'undefined'}) → null`, parseDiscussion(junk) === null);
}

// chatMode
check('chatMode: учасник з розмовою → chat', chatMode({ conversationId: 5, isParticipant: true, unread: 0, muted: false }) === 'chat');
check('chatMode: не учасник → read', chatMode({ conversationId: 5, isParticipant: false, unread: 0, muted: false }) === 'read');
check('chatMode: без розмови → read', chatMode({ conversationId: null, isParticipant: true, unread: 0, muted: false }) === 'read');
check('chatMode: null → read', chatMode(null) === 'read');

// changeText
const row = (field: string, p: Record<string, unknown> = {}) => ({ field, old_value: null, new_value: null, old_label: null, new_label: null, ...p });
const ct = (rows: unknown[], actor: Record<string, unknown> = { actor_name: 'Олена' }) => changeText(JSON.stringify({ ...actor, rows }));
const one = (r: unknown) => ct([r]);
const local = (y: number, mo: number, d: number, h = 0, mi = 0) => new Date(y, mo, d, h, mi).toISOString();

check('changeText: created', one(row('created')) === 'Олена: Створено завдання');
check('changeText: title', one(row('title', { old_value: 'Стара', new_value: 'Нова' })) === 'Олена: Назва: Стара → Нова');
check('changeText: title порожня → —', one(row('title', { old_value: '', new_value: 'Нова' })) === 'Олена: Назва: — → Нова');
check('changeText: title довга — обрізано', one(row('title', { old_value: 'а'.repeat(200), new_value: 'Б' })).includes('…'));
check('changeText: description', one(row('description')) === 'Олена: Опис змінено');
check('changeText: description_sofi', one(row('description_sofi')) === 'Олена: Опис доповнено із Софі');
check('changeText: due_at 00:00 → без часу', one(row('due_at', { old_value: null, new_value: local(2026, 11, 12) })) === 'Олена: Термін: без терміну → 12.12.2026');
check('changeText: due_at 23:59 → без часу', one(row('due_at', { old_value: local(2026, 11, 12, 23, 59), new_value: '' })) === 'Олена: Термін: 12.12.2026 → без терміну');
check('changeText: due_at з часом', one(row('due_at', { old_value: local(2026, 0, 5, 9, 30), new_value: local(2026, 0, 6, 14, 5) }))
  === 'Олена: Термін: 05.01.2026 09:30 → 06.01.2026 14:05');
check('changeText: due_at неможлива дата — як є', one(row('due_at', { old_value: 'вчора', new_value: null })) === 'Олена: Термін: вчора → без терміну');
check('changeText: planned_minutes', one(row('planned_minutes', { old_value: null, new_value: 90 })) === 'Олена: Оцінка: — → 1 год 30 хв');
check('changeText: planned_minutes год / хв', one(row('planned_minutes', { old_value: '120', new_value: '45' })) === 'Олена: Оцінка: 2 год → 45 хв');
check('changeText: planned_minutes не число — як є', one(row('planned_minutes', { old_value: 'x', new_value: 60 })) === 'Олена: Оцінка: x → 1 год');
check('changeText: is_important true', one(row('is_important', { new_value: 'true' })) === 'Олена: Позначено важливим'
  && one(row('is_important', { new_value: 't' })) === 'Олена: Позначено важливим' && one(row('is_important', { new_value: true })) === 'Олена: Позначено важливим');
check('changeText: is_important false', one(row('is_important', { new_value: 'false' })) === 'Олена: Знято позначку важливого');
check('changeText: needs_acceptance', one(row('needs_acceptance', { new_value: '1' })) === 'Олена: З прийняттям: так'
  && one(row('needs_acceptance', { new_value: '0' })) === 'Олена: З прийняттям: ні');
check('changeText: status', one(row('status', { old_value: 'new', new_value: 'in_progress' })) === 'Олена: Статус: Нове → В роботі');
check('changeText: status невідомий — код', one(row('status', { old_value: 'x1', new_value: 'done' })) === 'Олена: Статус: x1 → Завершено');
check('changeText: return_comment', one(row('return_comment', { new_value: 'Доробити звіт' })) === 'Олена: Повернуто на доопрацювання: Доробити звіт');
check('changeText: deleted_at', one(row('deleted_at', { new_value: '2026-12-10T10:00:00Z' })) === 'Олена: Видалено завдання'
  && one(row('deleted_at', { old_value: '2026-12-10T10:00:00Z', new_value: null })) === 'Олена: Відновлено завдання');
check('changeText: assignee', one(row('assignee', { old_value: 1, new_value: 2, old_label: 'Іван', new_label: 'Петро' })) === 'Олена: Відповідальний: Іван → Петро');
check('changeText: acceptor без старого', one(row('acceptor', { new_value: 2, new_label: 'Петро' })) === 'Олена: Приймаючий: — → Петро');
check('changeText: author', one(row('author', { old_label: 'А', new_label: 'Б' })) === 'Олена: Постановник: А → Б');
check('changeText: collaborator додано', one(row('collaborator', { new_value: 3, new_label: 'Марія' })) === 'Олена: Додано співвиконавця: Марія');
check('changeText: collaborator прибрано', one(row('collaborator', { old_value: 3, old_label: 'Марія' })) === 'Олена: Прибрано співвиконавця: Марія');
check('changeText: watcher обидва', one(row('watcher', { old_value: 3, new_value: 4, old_label: 'М', new_label: 'Н' })) === 'Олена: Спостерігач: М → Н');
check('changeText: watcher додано', one(row('watcher', { new_value: 4, new_label: 'Н' })) === 'Олена: Додано спостерігача: Н');
check('changeText: space_id', one(row('space_id', { old_label: 'Відділ', new_label: 'Продажі' })) === 'Олена: Простір: Відділ → Продажі');
check('changeText: client_id', one(row('client_id', { old_label: null, new_label: 'ТОВ Ромашка' })) === 'Олена: Клієнт: — → ТОВ Ромашка');
check('changeText: parent_id masked', one(row('parent_id', { masked: true, new_label: 'Таємне' })) === 'Олена: Батьківське змінено (немає доступу)');
check('changeText: parent_id', one(row('parent_id', { old_label: 'А', new_label: 'Б' })) === 'Олена: Батьківське: А → Б');
check('changeText: attachment перейменовано', one(row('attachment', { old_value: 'a.pdf', new_value: 'b.pdf' })) === 'Олена: Перейменовано файл a.pdf → b.pdf');
check('changeText: attachment додано', one(row('attachment', { new_label: 'c.pdf' })) === 'Олена: Додано файл c.pdf');
check('changeText: attachment видалено', one(row('attachment', { old_label: 'd.pdf' })) === 'Олена: Видалено файл d.pdf');
check('changeText: timework #12 Назва', one(row('timework', { new_label: '#12 Назва' })) === 'Олена: Додано задачу TimeWork «Назва» (#12)');
check('changeText: timework прибрано, value', one(row('timework', { old_value: 'Без номера' })) === 'Олена: Прибрано задачу TimeWork Без номера');
check('changeText: timework прибрано, порожньо', one(row('timework', {})) === 'Олена: Прибрано задачу TimeWork —');
check('changeText: subject masked', one(row('subject', { masked: true })) === 'Олена: Звʼязок із предметом змінено (немає доступу)');
check('changeText: subject привʼязано', one(row('subject', { new_value: 'deal:5', new_label: 'Угода 5' })) === 'Олена: Привʼязано до Угода 5');
check('changeText: subject відвʼязано', one(row('subject', { old_value: 'deal:5', old_label: 'Угода 5' })) === 'Олена: Відвʼязано від Угода 5');
check('changeText: module_note', one(row('module_note', { new_value: 'Нотатка модуля' })) === 'Олена: Нотатка модуля');
check('changeText: невідоме поле', one(row('weird_field')) === 'Олена: weird_field: змінено');
check('changeText: кілька фраз — через «; »', ct([row('created'), row('description')]) === 'Олена: Створено завдання; Опис змінено');
check('changeText: auto_accept', ct([row('status', { old_value: 'in_acceptance', new_value: 'done' })], { actor_kind: 'auto_accept', actor_name: 'Х' })
  === 'Автоприйняття: Статус: На прийнятті → Завершено');
check('changeText: import', ct([row('created')], { actor_kind: 'import' }) === 'Перенесено з Bitrix: Створено завдання');
check('changeText: без імені → Система', ct([row('created')], { actor_name: '' }) === 'Система: Створено завдання');
check('changeText: пошкоджений JSON', changeText('{"rows": [') === CHANGE_FALLBACK && CHANGE_FALLBACK === 'Зміна в завданні');
check('changeText: порожні rows', changeText('{"rows": []}') === 'Зміна в завданні');
check('changeText: null / порожнє', changeText(null) === 'Зміна в завданні' && changeText('') === 'Зміна в завданні');
check('changeText: rows не масив', changeText('{"rows": 5}') === 'Зміна в завданні');
check('changeText: без сирого JSON', !ct([row('title', { old_value: 'a', new_value: 'b' })]).includes('{') && !ct([row('created')]).includes('rows'));

// mergeMentions
const people = [
  { user_id: 1, name: 'Я', avatar_url: null, is_me: true, is_sofi: false },
  { user_id: 2, name: 'Олена Коваль', avatar_url: null, is_me: false, is_sofi: false },
  { user_id: 3, name: 'Олег Петренко', avatar_url: null, is_me: false, is_sofi: false },
  { user_id: 9, name: 'Софі', avatar_url: null, is_me: false, is_sofi: true },
];
const fromPeople = (q: string) => mentionCandidates(people, q, false);
const server = { users: [
  { id: '3', name: 'Олег Петренко', avatar_url: null, is_external: false },
  { id: 4, name: 'Ольга Шевчук', avatar_url: 'https://x/a.png', is_external: true },
  { id: 'bad', name: 'Хтось' },
] };
const ids = (l: MentionCandidate[]) => l.map((m) => m.id);
check('mergeMentions: люди першими, без дублів за id', eq(ids(mergeMentions(fromPeople('ол'), server, 'ол', MENTION_LIST_MAX)), [2, 3, 4]));
check('mergeMentions: q 1 знак → без серверних', eq(ids(mergeMentions(fromPeople('о'), server, 'о', MENTION_LIST_MAX)), [2, 3]));
check('mergeMentions: серверний — вставка @імʼя', mergeMentions([], server, 'ол')[1]?.insert === '@Ольга Шевчук ');
check('mergeMentions: без Софі і без себе', !ids(mergeMentions(fromPeople(''), null, '')).includes(9) && !ids(mergeMentions(fromPeople(''), null, '')).includes(1));
const many = { users: Array.from({ length: 30 }, (_, i) => ({ id: 100 + i, name: 'Ол ' + i })) };
check('mergeMentions: ліміт MENTION_LIST_MAX', mergeMentions(fromPeople('ол'), many, 'ол', MENTION_LIST_MAX).length === MENTION_LIST_MAX);
check('mergeMentions: типовий ліміт = MENTION_LIST_MAX', mergeMentions([], many, 'ол').length === MENTION_LIST_MAX);
check('mergeMentions: сміття від сервера → лише люди', eq(ids(mergeMentions(fromPeople('ол'), 'x', 'ол')), [2, 3]));

// discussionRoute
check("discussionRoute('5', '9') → /task-chat/5?m=9", discussionRoute('5', '9') === '/task-chat/5?m=9');
check('discussionRoute(5, 9) числа → /task-chat/5?m=9', discussionRoute(5, 9) === '/task-chat/5?m=9');
check("discussionRoute('5') → /task-chat/5", discussionRoute('5') === '/task-chat/5');
check("discussionRoute('5', 'x') → без ?m", discussionRoute('5', 'x') === '/task-chat/5');
check("discussionRoute('x') → /tasks", discussionRoute('x') === '/tasks' && discussionRoute('') === '/tasks' && discussionRoute('0') === '/tasks');

// MM-9e (Л9, Л14): «Історія» — фраза й актор з того самого джерела, що службовий рядок обговорення.
{
  const row = (field: string, o: Record<string, unknown> = {}) => ({ field, old_value: null, new_value: null, old_label: null, new_label: null, masked: false, ...o });
  check('9e: historyPhrase експортовано — назва', historyPhrase(row('title', { old_value: 'А', new_value: 'Б' })) === 'Назва: А → Б');
  check('9e: historyPhrase — файл', historyPhrase(row('attachment', { new_label: 'акт.pdf' })) === 'Додано файл акт.pdf');
  check('9e: historyPhrase — батьківське', historyPhrase(row('parent_id', { old_label: '—', new_label: 'Річний' })) === 'Батьківське: — → Річний');
  check('9e: historyPhrase — TimeWork як є', historyPhrase(row('timework', { new_label: '#12 Звіт' })) === 'Додано задачу TimeWork «Звіт» (#12)');
  check('9e: historyActor', historyActor('auto_accept', 'x') === 'Автоприйняття' && historyActor('import', null) === 'Перенесено з Bitrix'
    && historyActor('user', ' Олена ') === 'Олена' && historyActor('user', '') === 'Система' && historyActor(null, undefined) === 'Система');
  // changeText — той самий результат через ті самі функції.
  const body = JSON.stringify({ actor_kind: 'user', actor_name: 'Олена', rows: [row('title', { old_value: 'А', new_value: 'Б' }), row('is_important', { new_value: 'true' })] });
  check('9e: changeText = historyActor + historyPhrase', changeText(body) === `${historyActor('user', 'Олена')}: ${historyPhrase(row('title', { old_value: 'А', new_value: 'Б' }))}; ${historyPhrase(row('is_important', { new_value: 'true' }))}`);
  // parseHistoryPage.
  const P = parseHistoryPage({ items: [
    { id: 5, field: 'status', old_value: 'new', new_value: 'in_progress', old_label: null, new_label: null, actor_kind: 'user', actor_user_id: 1, actor_name: 'Іван', changed_at: '2026-12-10T10:00:00Z' },
    { id: 4, field: '', actor_name: 'x' }, null, { field: 'title' },
    { id: '3', field: 'created', actor_kind: 'import', changed_at: '2026-12-09T10:00:00Z' },
  ], limit: 50, offset: 0, has_more: true }, 0);
  check('9e: parseHistoryPage — валідні записи', P.items.map((x) => x.id).join() === '5,3' && P.items[0].actor === 'Іван' && P.items[1].actor === 'Перенесено з Bitrix');
  check('9e: parseHistoryPage — фраза запису', historyPhrase(P.items[0].row) === 'Статус: Нове → В роботі' && P.items[0].changedAt === '2026-12-10T10:00:00Z');
  check('9e: parseHistoryPage — наступний offset за сирою довжиною', P.nextOffset === 5 && P.hasMore === true);
  check('9e: parseHistoryPage — offset зі сторінки', parseHistoryPage({ items: [{ id: 1, field: 'created' }], offset: 50, has_more: false }, 0).nextOffset === 51);
  const E = parseHistoryPage({ items: [], has_more: true }, 100);
  check('9e: parseHistoryPage — порожня сторінка: has_more не вірити', E.items.length === 0 && E.hasMore === false && E.nextOffset === 100);
  check('9e: parseHistoryPage — сміття', parseHistoryPage(null, 0).items.length === 0 && parseHistoryPage('x', 0).hasMore === false);
}

console.log(`${pass} PASS / ${fail} FAIL`);
if (fail) (globalThis as unknown as { process: { exitCode: number } }).process.exitCode = 1;
