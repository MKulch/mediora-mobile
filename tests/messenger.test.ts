// MM-7a Т1 (Л3, Л10): чисте ядро списку чатів. Запуск: node --experimental-strip-types tests/messenger.test.ts
import {
  avatarUri, badgeText, filterConversations, forwardTargets, parseConversations, parseShowWaiting, previewText, readLocal, rowLabel, timeLabel, unreadChats, waitingList,
  type Conversation, type LastMessage,
} from '../src/messenger/messengerCore.ts';

let pass = 0;
let fail = 0;
function check(name: string, ok: boolean): void {
  if (ok) pass++;
  else { fail++; console.log('FAIL: ' + name); }
}
const eq = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b);

const LM = (p: Partial<LastMessage> = {}): LastMessage => ({
  body: 'Привіт', deleted: false, attachment_count: 0, attachment_name: null, author_name: null,
  created_at: '2026-12-08T09:00:00Z', ...p,
});
const C = (p: Partial<Conversation> = {}): Conversation => ({
  id: 1, type: 'direct', title: 'Олена', avatar_url: null, unread_count: 0, muted: false, pinned: false,
  last_read_message_id: null, updated_at: null, last_message: LM(), peer_user_id: null, ...p,
});

// parseConversations
const full = parseConversations({ conversations: [{
  id: 7, type: 'group', title: 'Відділ', avatar_url: 'https://x/a.png', unread_count: 3, muted: true, pinned: true,
  last_read_message_id: 41, updated_at: '2026-12-08T10:00:00Z', space_id: 's1',
  last_message: { body: 'Ок', deleted: false, attachment_count: 2, attachment_name: 'a.pdf', author_name: 'Іван', created_at: '2026-12-08T10:00:00Z', system_event: 'joined' },
}] });
check('parse: нормальний рядок — усі поля', eq(full, [{
  id: 7, type: 'group', title: 'Відділ', avatar_url: 'https://x/a.png', unread_count: 3, muted: true, pinned: true,
  last_read_message_id: 41, updated_at: '2026-12-08T10:00:00Z',
  last_message: { body: 'Ок', deleted: false, attachment_count: 2, attachment_name: 'a.pdf', author_name: 'Іван', created_at: '2026-12-08T10:00:00Z', system_event: 'joined' },
  peer_user_id: null,
}]));
const odd = parseConversations({ conversations: [
  { title: 'без id' }, { id: '5', title: 'рядковий id' }, { id: Infinity }, null,
  { id: 2, type: 3, title: 4, unread_count: -1, muted: 'true', pinned: 1, avatar_url: 5, updated_at: 6, last_read_message_id: '9',
    last_message: { body: 'x' } },
  { id: 3, unread_count: '5', last_message: { body: null, created_at: 't', attachment_count: 'x', system_event: 1 } },
] });
check('parse: без id, рядковий id, Infinity, null — пропущено', odd.length === 2 && odd[0].id === 2 && odd[1].id === 3);
check('parse: type не рядок → direct, title не рядок → ""', odd[0].type === 'direct' && odd[0].title === '');
check('parse: unread_count -1 → 0, рядок → 0', odd[0].unread_count === 0 && odd[1].unread_count === 0);
check("parse: muted 'true' → false, pinned 1 → false", odd[0].muted === false && odd[0].pinned === false);
check('parse: avatar_url / updated_at / last_read_message_id чужого типу → null',
  odd[0].avatar_url === null && odd[0].updated_at === null && odd[0].last_read_message_id === null);
check('parse: last_message без created_at → null', odd[0].last_message === null);
check('parse: attachment_count не число → 0', odd[1].last_message?.attachment_count === 0);
check('parse: system_event не рядок — ключа немає', odd[1].last_message !== null && !('system_event' in odd[1].last_message));
for (const [n, v] of [['{}', {}], ['null', null], ['{conversations: 1}', { conversations: 1 }], ['[]', []], ["'x'", 'x']] as [string, unknown][]) {
  check(`parse(${n}) → []`, eq(parseConversations(v), []));
}
check('parse: порядок збережено', eq(parseConversations({ conversations: [{ id: 3 }, { id: 1 }, { id: 2 }] }).map((c) => c.id), [3, 1, 2]));

// filterConversations, unreadChats
const list = [C({ id: 1, unread_count: 2 }), C({ id: 2, type: 'group' }), C({ id: 3, type: 'group', unread_count: 1, muted: true })];
const snapshot = JSON.stringify(list);
check('filter all — усі', eq(filterConversations(list, 'all').map((c) => c.id), [1, 2, 3]));
check('filter all — новий масив', filterConversations(list, 'all') !== list);
check('filter unread', eq(filterConversations(list, 'unread').map((c) => c.id), [1, 3]));
check('filter groups', eq(filterConversations(list, 'groups').map((c) => c.id), [2, 3]));
check('filter: вхід не змінено', JSON.stringify(list) === snapshot);
check('unreadChats: muted не рахується', unreadChats(list) === 1);

// badgeText
check('badge 0', badgeText(0) === undefined);
check('badge -1', badgeText(-1) === undefined);
check('badge 1', badgeText(1) === '1');
check('badge 99', badgeText(99) === '99');
check('badge 100', badgeText(100) === '99+');

// previewText
check('preview null', previewText(C({ last_message: null })) === 'Повідомлень ще немає');
check('preview видалене', previewText(C({ last_message: LM({ deleted: true, body: null }) })) === 'Повідомлення видалено');
check('preview службове — без автора', previewText(C({ type: 'group', last_message: LM({ body: 'Іван додав Олену', author_name: 'Іван Петренко', system_event: 'member_added' }) })) === 'Іван додав Олену');
check('preview переноси згорнуто', previewText(C({ last_message: LM({ body: '  Рядок 1\n\n  рядок\t2  ' }) })) === 'Рядок 1 рядок 2');
check('preview файл з назвою', previewText(C({ last_message: LM({ body: null, attachment_count: 1, attachment_name: 'звіт.pdf' }) })) === 'Файл: звіт.pdf');
check('preview файл без назви', previewText(C({ last_message: LM({ body: '', attachment_count: 1 }) })) === 'Файл без назви');
check('preview файлів 3', previewText(C({ last_message: LM({ body: null, attachment_count: 3 }) })) === 'Файлів: 3');
check('preview група з автором', previewText(C({ type: 'group', last_message: LM({ body: 'Добре', author_name: 'Олена Коваль' }) })) === 'Олена: Добре');
check('preview особиста без автора', previewText(C({ last_message: LM({ body: 'Добре', author_name: 'Олена Коваль' }) })) === 'Добре');

// timeLabel — місцевим конструктором
const now = new Date(2026, 11, 8, 14, 30);
const at = (y: number, m: number, d: number, h = 12, mi = 0) => new Date(y, m, d, h, mi).toISOString();
check('time сьогодні 09:05', timeLabel(at(2026, 11, 8, 9, 5), now) === '09:05');
check('time майбутнє — час', timeLabel(at(2026, 11, 8, 23, 59), now) === '23:59');
check('time учора', timeLabel(at(2026, 11, 7, 23, 50), now) === 'Учора');
check('time учора 23:59 при now 00:05 — «Учора», не час (календар)', timeLabel(at(2026, 11, 7, 23, 59), new Date(2026, 11, 8, 0, 5)) === 'Учора');
check('time 23 год тому, але вчора за календарем → Учора', timeLabel(at(2026, 11, 7, 15, 0), new Date(2026, 11, 8, 14, 0)) === 'Учора');
check('time через межу місяця', timeLabel(at(2026, 10, 30, 8), new Date(2026, 11, 1, 10)) === 'Учора');
check('time через межу року', timeLabel(at(2025, 11, 31, 22), new Date(2026, 0, 1, 1)) === 'Учора');
check('time 3 дні тому — день тижня', timeLabel(at(2026, 11, 5), now) === ['Нд', 'Пн', 'Вт', 'Ср', 'Чт', 'Пт', 'Сб'][new Date(2026, 11, 5).getDay()]);
check('time 2 дні тому 23:59 — день тижня (не «Учора»)', timeLabel(at(2026, 11, 6, 23, 59), new Date(2026, 11, 8, 0, 1)) === ['Нд', 'Пн', 'Вт', 'Ср', 'Чт', 'Пт', 'Сб'][new Date(2026, 11, 6).getDay()]);
check('time 10 днів тому — ДД.ММ', timeLabel(at(2026, 10, 28), now) === '28.11');
check('time минулий рік — ДД.ММ.РР', timeLabel(at(2025, 2, 4), now) === '04.03.25');
check('time null', timeLabel(null, now) === '');
check("time 'abc'", timeLabel('abc', now) === '');

// waitingList
const none = new Set<number>();
check('wait: прочитана не входить', waitingList([C({ unread_count: 0 })], none).length === 0);
check('wait: особиста → direct', eq(waitingList([C({ unread_count: 1 })], none).map((w) => w.tag), ['direct']));
check('wait: група з «?» → question', eq(waitingList([C({ type: 'group', unread_count: 1, last_message: LM({ body: 'Коли? ' }) })], none).map((w) => w.tag), ['question']));
check('wait: група без «?» — ні', waitingList([C({ type: 'group', unread_count: 1 })], none).length === 0);
check('wait: muted без згадки — ні', waitingList([C({ id: 5, unread_count: 1, muted: true, last_message: LM({ body: 'Так?' }) })], none).length === 0);
check('wait: muted зі згадкою → mention', eq(waitingList([C({ id: 5, unread_count: 1, muted: true })], new Set([5])).map((w) => w.tag), ['mention']));
check('wait: згадка має перевагу над «?»', eq(waitingList([C({ id: 6, type: 'group', unread_count: 1, last_message: LM({ body: 'Що?' }) })], new Set([6])).map((w) => w.tag), ['mention']));
check('wait: видалене з «?» — не question', waitingList([C({ type: 'group', unread_count: 1, last_message: LM({ body: 'Що?', deleted: true }) })], none).length === 0);
check('wait: службове з «?» — не question', waitingList([C({ type: 'group', unread_count: 1, last_message: LM({ body: 'Що?', system_event: 'x' }) })], none).length === 0);
const many = Array.from({ length: 15 }, (_, i) => C({ id: i + 1, unread_count: 1 }));
const w10 = waitingList(many, none);
check('wait: ліміт 10, порядок списку', w10.length === 10 && eq(w10.map((w) => w.conversation.id), [1, 2, 3, 4, 5, 6, 7, 8, 9, 10]));

// avatarUri
check('avatar https — як є', avatarUri('https://lh3.googleusercontent.com/a') === 'https://lh3.googleusercontent.com/a');
check('avatar http → null', avatarUri('http://x/a.png') === null);
check('avatar відносна → null', avatarUri('/api/mediora/attachments/5/download?inline=1') === null);
check('avatar null → null', avatarUri(null) === null);

// rowLabel
check('rowLabel повний', rowLabel(C({ title: 'Відділ', type: 'group', pinned: true, muted: true, unread_count: 2,
  last_message: LM({ body: 'Добре', author_name: 'Олена Коваль', created_at: at(2026, 11, 8, 9, 5) }) }), now)
  === 'Відділ, закріплено, звук вимкнено, непрочитаних: 2. Олена: Добре. 09:05');
check('rowLabel мінімальний', rowLabel(C({ title: 'Олена', last_message: null }), now) === 'Олена. Повідомлень ще немає');

// MM-7c (Л6): вибір «Чекають на тебе» — вимкнено лише 'off'.
check("parseShowWaiting('off') → false", parseShowWaiting('off') === false);
for (const raw of ['on', null, 'x', undefined] as unknown[]) {
  check(`parseShowWaiting(${JSON.stringify(raw) ?? 'undefined'}) → true`, parseShowWaiting(raw) === true);
}

// MM-7h4 В (Л7): прочитано локально.
{
  const a = readLocal(C({ unread_count: 4, last_read_message_id: 10 }), 20, true);
  check('readLocal: all → 0, курсор піднято', a.unread_count === 0 && a.last_read_message_id === 20);
  const b = readLocal(C({ unread_count: 4, last_read_message_id: 10 }), 15, false);
  check('readLocal: не all → лічильник як був, курсор піднято', b.unread_count === 4 && b.last_read_message_id === 15);
  const d = readLocal(C({ unread_count: 4, last_read_message_id: 30 }), 15, false);
  check('readLocal: курсор лише вперед', d.last_read_message_id === 30);
  const e = readLocal(C({ unread_count: 2, last_read_message_id: null }), 7, false);
  check('readLocal: null курсор → upTo', e.last_read_message_id === 7 && e.unread_count === 2);
}

// MM-7h5 (Л4): peer_user_id і цілі «Переслати»
const peer = (v: unknown) => parseConversations({ conversations: [{ id: 1, peer_user_id: v }] })[0].peer_user_id;
check('peer_user_id: число → число', peer(5) === 5);
check("peer_user_id: '5' → null", peer('5') === null);
check('peer_user_id: 0 → null', peer(0) === null);
check('peer_user_id: немає → null', parseConversations({ conversations: [{ id: 1 }] })[0].peer_user_id === null);
const TL = [
  C({ id: 1, type: 'direct', title: 'Олена', peer_user_id: 10 }),
  C({ id: 2, type: 'group', title: 'Відділ продажу' }),
  C({ id: 3, type: 'direct', title: 'Софі', peer_user_id: 99 }),
  C({ id: 4, type: 'subject', title: 'Угода 15' }),
  C({ id: 5, type: 'group', title: 'ОЛЕНИНА група' }),
];
const ids = (l: Conversation[]) => l.map((x) => x.id);
check('forwardTargets: без поточної', !ids(forwardTargets(TL, 2, 99, '')).includes(2));
check('forwardTargets: без Софі', !ids(forwardTargets(TL, 2, 99, '')).includes(3));
check('forwardTargets: лише direct / group, порядок сервера', eq(ids(forwardTargets(TL, 0, 99, '')), [1, 2, 5]));
check('forwardTargets: фільтр без регістру кирилицею', eq(ids(forwardTargets(TL, 0, 99, '  олен ')), [1, 5]));
check('forwardTargets: sofiId null — Софі лишається', ids(forwardTargets(TL, 0, null, '')).includes(3));
check('forwardTargets: група з peer_user_id Софі не відсіюється', ids(forwardTargets([C({ id: 6, type: 'group', peer_user_id: 99 })], 0, 99, '')).includes(6));

console.log(`${pass} PASS / ${fail} FAIL`);
if (fail) (globalThis as unknown as { process: { exitCode: number } }).process.exitCode = 1;
