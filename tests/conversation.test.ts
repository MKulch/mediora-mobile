// MM-7h2 Т1 (Л7): ядро керування розмовою. Запуск: node --experimental-strip-types tests/conversation.test.ts
import {
  chatActions, convError, forwardError, membersLabel, parseForwardResult, parseOpened, parseParticipants, parseUsers, peopleCount,
} from '../src/messenger/conversationCore.ts';

let pass = 0;
let fail = 0;
function check(name: string, ok: boolean): void {
  if (ok) pass++;
  else { fail++; console.log('FAIL: ' + name); }
}
const eq = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b);

// parseParticipants
const group = {
  participants: [
    { user_id: 5, name: 'Олена', position: 'Бухгалтер', avatar_url: '/a/5.jpg', is_external: false },
    { user_id: 7, name: 'Я', position: null, avatar_url: null, is_external: false },
    { user_id: 99, name: 'Софі', position: null, avatar_url: null, is_external: false, is_sofi: true },
    { name: 'Без id', position: null },
    { user_id: '8', name: 'Рядок id' },
    { user_id: 12, name: 42, position: '', avatar_url: '', is_external: true },
  ],
  created_by: 5, can_manage_members: true, can_manage_avatar: true, membership_locked: false, is_extranet: false,
};
const p = parseParticipants(group, '7');
check('parseParticipants: не null', p !== null);
if (p) {
  check('parseParticipants: рядки без числового user_id пропущено (4)', p.people.length === 4);
  check('parseParticipants: порядок сервера', eq(p.people.map((x) => x.user_id), [5, 7, 99, 12]));
  check('parseParticipants: is_me лише в 7', eq(p.people.map((x) => x.is_me), [false, true, false, false]));
  check('parseParticipants: is_sofi лише в 99', eq(p.people.map((x) => x.is_sofi), [false, false, true, false]));
  check('parseParticipants: посада', p.people[0].position === 'Бухгалтер');
  check('parseParticipants: position null', p.people[1].position === null);
  check('parseParticipants: порожня посада → null', p.people[3].position === null);
  check('parseParticipants: name не рядок → «Невідомий»', p.people[3].name === 'Невідомий');
  check('parseParticipants: is_external', p.people[3].is_external === true && p.people[0].is_external === false);
  check('parseParticipants: canManage', p.canManage === true);
  check('parseParticipants: locked', p.locked === false);
}
const locked = parseParticipants({ participants: [], can_manage_members: false, membership_locked: true }, null);
check('parseParticipants: can_manage_members false → canManage false', locked?.canManage === false);
check('parseParticipants: membership_locked → locked', locked?.locked === true);
check('parseParticipants: без прапорців → false', eq(parseParticipants({ participants: [] }, '1'), { people: [], canManage: false, locked: false }));
check('parseParticipants: meId null → is_me false', parseParticipants(group, null)?.people.every((x) => !x.is_me) === true);
for (const bad of [null, undefined, 'x', 42, [], {}, { participants: 'x' }, { participants: {} }]) {
  check(`parseParticipants: кривий корінь ${JSON.stringify(bad)} → null`, parseParticipants(bad, '1') === null);
}

// peopleCount
check('peopleCount: без Софі (3)', p !== null && peopleCount(p.people) === 3);
check('peopleCount: порожньо → 0', peopleCount([]) === 0);

// membersLabel
const LABELS: [number, string][] = [
  [1, '1 учасник'], [2, '2 учасники'], [4, '4 учасники'], [5, '5 учасників'], [11, '11 учасників'], [12, '12 учасників'],
  [14, '14 учасників'], [21, '21 учасник'], [22, '22 учасники'], [25, '25 учасників'], [111, '111 учасників'], [112, '112 учасників'],
];
for (const [n, s] of LABELS) check(`membersLabel(${n}) → «${s}»`, membersLabel(n) === s);

// parseUsers
const users = parseUsers({
  users: [
    { id: '42', name: 'Іван', avatar_url: '/a/42.jpg', is_external: false },
    { id: 'x', name: 'Кривий' },
    { id: '7', name: 'Я' },
    { id: '42', name: 'Іван ще раз' },
    { id: 43, name: 'Число' },
    { id: '44', name: null, is_external: true },
  ],
}, '7');
check('parseUsers: «42» → 42', users[0]?.user_id === 42 && users[0].name === 'Іван' && users[0].avatar_url === '/a/42.jpg');
check('parseUsers: «x» пропущено', users.every((u) => u.name !== 'Кривий'));
check('parseUsers: себе пропущено', users.every((u) => u.user_id !== 7));
check('parseUsers: повтор — раз', users.filter((u) => u.user_id === 42).length === 1);
check('parseUsers: id не рядок — пропущено', users.every((u) => u.user_id !== 43));
check('parseUsers: склад [42, 44]', eq(users.map((u) => u.user_id), [42, 44]));
check('parseUsers: name не рядок → «Невідомий», is_external', users[1]?.name === 'Невідомий' && users[1].is_external === true);
check('parseUsers: meId null — себе не відсіює', parseUsers({ users: [{ id: '7', name: 'Я' }] }, null).length === 1);
for (const bad of [null, {}, { users: 'x' }, []]) check(`parseUsers: кривий ${JSON.stringify(bad)} → []`, eq(parseUsers(bad, '1'), []));

// chatActions
check('chatActions: звичайний', eq(chatActions({ pinned: false, muted: false }), ['pin', 'mute', 'info']));
check('chatActions: закріплений', eq(chatActions({ pinned: true, muted: false }), ['unpin', 'mute', 'info']));
check('chatActions: без звуку', eq(chatActions({ pinned: false, muted: true }), ['pin', 'unmute', 'info']));
check('chatActions: обидва', eq(chatActions({ pinned: true, muted: true }), ['unpin', 'unmute', 'info']));

// convError
check('convError: текст сервера', convError('add', 'forbidden', 'Немає права') === 'Немає права');
check('convError: текст сервера важливіший за space_group', convError('leave', 'space_group', 'Інше') === 'Інше');
check("convError: network → «Немає зв'язку.»", convError('settings', 'network', null) === "Немає зв'язку.");
check('convError: space_group', convError('remove', 'space_group', null) === 'Склад групи простору змінюється в просторі.');
const FALL: [Parameters<typeof convError>[0], string][] = [
  ['settings', 'Не вдалося змінити налаштування розмови.'],
  ['load', 'Не вдалося завантажити учасників.'],
  ['add', 'Не вдалося додати учасників.'],
  ['remove', 'Не вдалося прибрати учасника.'],
  ['leave', 'Не вдалося вийти з групи.'],
  ['open', 'Не вдалося відкрити розмову.'],
  ['search', 'Не вдалося знайти людей.'],
];
for (const [k, s] of FALL) check(`convError: ${k} → «${s}»`, convError(k, 'server_error', null) === s);

// MM-7h3 (Л4): нова розмова й група.
check("convError: create → «Не вдалося створити групу.»", convError('create', 'x', null) === 'Не вдалося створити групу.');
check('parseOpened: { id: 5 } → 5', parseOpened({ id: 5, existed: false }) === 5);
check("parseOpened: { id: '5' } → null", parseOpened({ id: '5' }) === null);
check('parseOpened: { id: 0 } → null', parseOpened({ id: 0 }) === null);
check('parseOpened: { id: 1.5 } → null', parseOpened({ id: 1.5 }) === null);
check('parseOpened: { id: -3 } → null', parseOpened({ id: -3 }) === null);
check('parseOpened: null → null', parseOpened(null) === null);
check('parseOpened: [] → null', parseOpened([5]) === null);

// MM-7h5 (Л4): відмови й відповідь «Переслати»
const fe = (code: string, extra: { name?: string; limit?: number; limit_mb?: number } | null = null) => forwardError(code, extra, null);
check('forwardError: not_forwardable', fe('not_forwardable') === 'Це повідомлення не можна переслати.');
check('forwardError: bad_target', fe('bad_target') === 'Сюди переслати не можна.');
check('forwardError: same_conversation', fe('same_conversation') === 'Це та сама розмова.');
check('forwardError: too_many з limit', fe('too_many', { limit: 10 }) === 'Забагато файлів (понад 10).');
check('forwardError: file_too_large', fe('file_too_large', { name: 'звіт.pdf', limit_mb: 50 }) === 'Файл «звіт.pdf» завеликий (понад 50 МБ).');
check('forwardError: file_unavailable', fe('file_unavailable') === 'Файл уже недоступний.');
check('forwardError: space_archived', fe('space_archived') === 'Розмову заархівовано.');
check('forwardError: network', fe('network') === "Немає зв'язку.");
check('forwardError: текст сервера має перевагу', forwardError('bad_target', null, 'Від сервера') === 'Від сервера');
check('forwardError: невідомий', fe('client_key_conflict') === 'Не вдалося переслати.');
check('forwardError: too_many без limit → загальний', fe('too_many') === 'Не вдалося переслати.');
check('parseForwardResult: рядки', eq(parseForwardResult({ ok: true, target: { type: 'chat', id: '12' }, message_id: '345' }), { messageId: '345', targetId: '12' }));
check('parseForwardResult: числа → рядки', eq(parseForwardResult({ ok: true, target: { type: 'chat', id: 12 }, message_id: 345 }), { messageId: '345', targetId: '12' }));
check('parseForwardResult: без target → null', parseForwardResult({ ok: true, message_id: '1' }) === null);
check('parseForwardResult: без message_id → null', parseForwardResult({ target: { id: '1' } }) === null);
check('parseForwardResult: масив → null', parseForwardResult([]) === null);

console.log(`${pass} PASS / ${fail} FAIL`);
if (fail) (globalThis as unknown as { process: { exitCode: number } }).process.exitCode = 1;
