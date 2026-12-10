// MM-7b Т1 (Л3, Л10): чисте ядро нитки розмови. Запуск: node --experimental-strip-types tests/thread.test.ts
import {
  clockLabel, dayLabel, fileSize, firstUnreadId, isNewFor, LAND_HOLD_FIXES, LAND_HOLD_MS, landHold, type LandHold, maxId, needsOlder, readTop, seenMax, mergeMessages, messageLabel, parseMessage, parsePage, renderBody, threadItems,
  type Message,
} from '../src/messenger/threadCore.ts';

let pass = 0;
let fail = 0;
function check(name: string, ok: boolean): void {
  if (ok) pass++;
  else { fail++; console.log('FAIL: ' + name); }
}
const eq = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b);
// Місцевий час: дати будуються з компонентів, щоб тести не залежали від поясу машини.
const at = (y: number, mo: number, d: number, h = 10, mi = 0) => new Date(y, mo - 1, d, h, mi).toISOString();
const NOW = new Date(2026, 11, 8, 15, 0);

const M = (p: Partial<Message> = {}): Message => ({
  id: 1, conversation_id: 7, author: { user_id: 2, name: 'Олена', is_me: false, avatar_url: null }, body: 'Привіт', deleted: false,
  edited: false, created_at: at(2026, 12, 8), reactions: [], mentions: {}, attachments: [], ...p,
});
const ME = { user_id: 1, name: 'Я', is_me: true, avatar_url: null };

// parseMessage
const full = parseMessage({
  id: 10, conversation_id: 7, author: { user_id: 2, name: 'Олена', avatar_url: null, is_me: false, is_external: false },
  body: 'Привіт, @[id:5]', deleted: false, edited: true, created_at: '2026-12-08T09:30:00Z', edited_at: null, deleted_at: null,
  reactionCounts: { '👍': 2, '❤': 1 }, myReactions: ['❤'], mentions: { 5: 'Іван', 6: 7 },
  attachments: [{ id: 3, mime_type: 'application/pdf', original_filename: 'Звіт.pdf', byte_size: 2048 }, { mime_type: 'x' }],
  reply_to_message_id: 9, reply_to_preview: 'Що там?', reply_to_author_name: 'Іван', system_event: 'joined',
});
check('parseMessage: повне — поля', full !== null && full.id === 10 && full.conversation_id === 7 && full.body === 'Привіт, @[id:5]'
  && full.edited === true && full.deleted === false && full.created_at === '2026-12-08T09:30:00Z' && full.system_event === 'joined');
check('parseMessage: повне — автор', eq(full?.author, { user_id: 2, name: 'Олена', is_me: false, avatar_url: null }));
check('parseMessage: повне — реакції з mine', eq(full?.reactions, [{ glyph: '👍', count: 2, mine: false }, { glyph: '❤', count: 1, mine: true }]));
check('parseMessage: згадки — лише рядкові', eq(full?.mentions, { 5: 'Іван' }));
check('parseMessage: файли — лише з числовим id', eq(full?.attachments, [{ id: 3, mime_type: 'application/pdf', original_filename: 'Звіт.pdf', byte_size: 2048 }]));
check('parseMessage: reply', eq(full?.reply, { id: 9, author: 'Іван', text: 'Що там?' }));
// MM-7h3 (Л9): id цитати — для переходу до оригіналу.
check('parseMessage: reply.id = reply_to_message_id', full?.reply?.id === 9);
check('parseMessage: reply.id без автора й уривка', parseMessage({ id: 2, created_at: 'x', reply_to_message_id: 77 })?.reply?.id === 77);
const del = parseMessage({ id: 11, created_at: '2026-12-08T09:30:00Z', deleted: true, body: 'старе', attachments: [{ id: 1 }] });
check('parseMessage: видалене — body null, attachments []', del !== null && del.body === null && del.deleted && eq(del.attachments, []));
check('parseMessage: без id → null', parseMessage({ created_at: '2026-12-08T09:30:00Z' }) === null);
check("parseMessage: id '1' → null", parseMessage({ id: '1', created_at: '2026-12-08T09:30:00Z' }) === null);
check('parseMessage: без created_at → null', parseMessage({ id: 1 }) === null);
check('parseMessage: не об’єкт → null', parseMessage('x') === null && parseMessage(null) === null);
const noAuthor = parseMessage({ id: 12, created_at: '2026-12-08T09:30:00Z', author: 'x', edited: 'true' });
check('parseMessage: author не об’єкт → порожній', eq(noAuthor?.author, { user_id: null, name: null, is_me: false, avatar_url: null }));
check("parseMessage: edited 'true' → false", noAuthor?.edited === false);
check('parseMessage: is_me лише true', parseMessage({ id: 1, created_at: 'x', author: { is_me: 1 } })?.author.is_me === false);
check('parseMessage: reply без числового id → немає',
  parseMessage({ id: 1, created_at: 'x', reply_to_message_id: '9', reply_to_preview: 'a' })?.reply === undefined);
check('parseMessage: reply без id взагалі → немає', parseMessage({ id: 1, created_at: 'x', reply_to_preview: 'a' })?.reply === undefined);
check('parseMessage: нульова й рядкова реакція відкинуті',
  eq(parseMessage({ id: 1, created_at: 'x', reactionCounts: { '👍': 0, '😀': '2', '🔥': 3 } })?.reactions, [{ glyph: '🔥', count: 3, mine: false }]));
check('parseMessage: без system_event — поля немає', parseMessage({ id: 1, created_at: 'x' })?.system_event === undefined);

// parsePage
const page = parsePage({
  messages: [{ id: 5, created_at: 'x' }, { id: 3, created_at: 'x' }, { bad: 1 }, { id: 4, created_at: 'x' }],
  has_more: true, next_before: 3, last_read_message_id: 4,
});
check('parsePage: порядок за id, биті відкинуто', eq(page.messages.map((m) => m.id), [3, 4, 5]));
check('parsePage: has_more, next_before, last_read', page.hasMore === true && page.nextBefore === 3 && page.lastReadId === 4);
check("parsePage: has_more 'true' → false", parsePage({ messages: [], has_more: 'true' }).hasMore === false);
check('parsePage: без last_read → null', parsePage({ messages: [] }).lastReadId === null);
check('parsePage: не об’єкт → порожня', eq(parsePage(null), { messages: [], hasMore: false, nextBefore: null, lastReadId: null }));

// mergeMessages
const a = [M({ id: 3, body: 'старе' }), M({ id: 5 })];
const b = [M({ id: 1 }), M({ id: 3, body: 'нове' })];
const aCopy = JSON.stringify(a), bCopy = JSON.stringify(b);
const merged = mergeMessages(a, b);
check('mergeMessages: сортування й без дублів', eq(merged.map((m) => m.id), [1, 3, 5]));
check('mergeMessages: з b замінює з a', merged[1].body === 'нове');
check('mergeMessages: входи не змінено', JSON.stringify(a) === aCopy && JSON.stringify(b) === bCopy);

// renderBody
check('renderBody: два маркери', renderBody(M({ body: '@[id:5] і @[id:6], глянь', mentions: { 5: 'Іван', 6: 'Олена' } })) === '@Іван і @Олена, глянь');
check('renderBody: невідоме ім’я → @…', renderBody(M({ body: 'до @[id:9]', mentions: {} })) === 'до @…');
check("renderBody: null → ''", renderBody(M({ body: null })) === '');

// dayLabel
check('dayLabel: сьогодні', dayLabel(at(2026, 12, 8, 0, 5), NOW) === 'Сьогодні');
check('dayLabel: учора', dayLabel(at(2026, 12, 7, 23, 59), NOW) === 'Учора');
check('dayLabel: учора через межу місяця', dayLabel(at(2026, 11, 30), new Date(2026, 11, 1, 9)) === 'Учора');
check('dayLabel: учора через межу року', dayLabel(at(2025, 12, 31), new Date(2026, 0, 1, 9)) === 'Учора');
check('dayLabel: цей рік', dayLabel(at(2026, 12, 1), NOW) === '1 грудня');
check('dayLabel: минулий рік', dayLabel(at(2025, 12, 8), NOW) === '8 грудня 2025');
const MONTHS = ['січня', 'лютого', 'березня', 'квітня', 'травня', 'червня', 'липня', 'серпня', 'вересня', 'жовтня', 'листопада', 'грудня'];
for (let i = 0; i < 12; i++) check(`dayLabel: місяць ${i + 1}`, dayLabel(at(2025, i + 1, 8), NOW) === `8 ${MONTHS[i]} 2025`);
check("dayLabel: некоректна дата → ''", dayLabel('x', NOW) === '');

// clockLabel
check('clockLabel: 09:05', clockLabel(at(2026, 12, 8, 9, 5)) === '09:05');
check("clockLabel: некоректна → ''", clockLabel('x') === '');

// fileSize
check("fileSize: null → ''", fileSize(null) === '');
check("fileSize: -1 → ''", fileSize(-1) === '');
check('fileSize: 0 → 0 Б', fileSize(0) === '0 Б');
check('fileSize: 1023 → 1023 Б', fileSize(1023) === '1023 Б');
check('fileSize: 1024 → 1 КБ', fileSize(1024) === '1 КБ');
check('fileSize: 254000 → 249 КБ', fileSize(254000) === '249 КБ');
check('fileSize: 1 300 000 → 1,2 МБ', fileSize(1300000) === '1,2 МБ');

// threadItems
const kinds = (items: ReturnType<typeof threadItems>) => items.map((i) => (i.kind === 'msg' ? 'm' + i.m.id + (i.showAuthor ? 'A' : '') : i.kind)).join(' ');
const OL = { user_id: 2, name: 'Олена', is_me: false, avatar_url: null };
const IV = { user_id: 3, name: 'Іван', is_me: false, avatar_url: null };
const two = [M({ id: 1, created_at: at(2026, 12, 7) }), M({ id: 2, created_at: at(2026, 12, 8) })];
check('threadItems: роздільники днів', kinds(threadItems(two, 2, false, NOW)) === 'day m1 day m2');
check('threadItems: мітки днів', eq(threadItems(two, 2, false, NOW).filter((i) => i.kind === 'day').map((i) => (i as { label: string }).label), ['Учора', 'Сьогодні']));
const unread = [
  M({ id: 1 }), M({ id: 2, author: ME }), M({ id: 3, system_event: 'joined', body: 'Іван приєднався' }), M({ id: 4 }), M({ id: 5 }),
];
check('threadItems: new перед першим чужим непрочитаним (моє й службове пропущено)', kinds(threadItems(unread, 1, false, NOW)) === 'day m1 m2 m3 new m4 m5');
check('threadItems: new рівно один', threadItems(unread, 1, false, NOW).filter((i) => i.kind === 'new').length === 1);
check('threadItems: lastReadAtOpen null — new перед першим чужим', kinds(threadItems(unread, null, false, NOW)) === 'day new m1 m2 m3 m4 m5');
check('threadItems: усе прочитано — без new', kinds(threadItems(unread, 5, false, NOW)) === 'day m1 m2 m3 m4 m5');
check('threadItems: непрочитане лише моє — без new', kinds(threadItems([M({ id: 1 }), M({ id: 2, author: ME })], 1, false, NOW)) === 'day m1 m2');
check('threadItems: особиста — автор ніколи', !threadItems([M({ id: 1, author: OL }), M({ id: 2, author: IV })], 9, false, NOW).some((i) => i.kind === 'msg' && i.showAuthor));
const group = [
  M({ id: 1, author: OL }), M({ id: 2, author: OL }), M({ id: 3, author: IV }), M({ id: 4, author: ME }), M({ id: 5, author: IV }),
  M({ id: 6, author: IV, system_event: 'x' }), M({ id: 7, author: IV }), M({ id: 8, author: IV }), M({ id: 9, author: IV, created_at: at(2026, 12, 9) }),
];
check('threadItems: група — новий автор так, той самий підряд ні, після мого/службового/дня так',
  kinds(threadItems(group, 9, true, NOW)) === 'day m1A m2 m3A m4 m5A m6 m7A m8 day m9A');
check('threadItems: група — після new автор знову', kinds(threadItems([M({ id: 1, author: OL }), M({ id: 2, author: OL })], 1, true, NOW)) === 'day m1A new m2A');
check('threadItems: вхід не мутовано (порядок)', (() => { const x = [M({ id: 2 }), M({ id: 1 })]; threadItems(x, 0, false, NOW); return x[0].id === 2; })());

// maxId
check('maxId', maxId([M({ id: 3 }), M({ id: 9 }), M({ id: 4 })]) === 9);
check('maxId: порожньо → null', maxId([]) === null);

// messageLabel
const t = clockLabel(at(2026, 12, 8));
check('messageLabel: моє з реакціями й файлом', messageLabel(M({
  author: ME, body: 'Ось', reactions: [{ glyph: '👍', count: 2, mine: true }],
  attachments: [{ id: 1, mime_type: null, original_filename: 'a.pdf', byte_size: 2048 }, { id: 2, mime_type: null, original_filename: null, byte_size: null }],
})) === `Ти: Ось. Файл: a.pdf, 2 КБ. Файл: Файл без назви. Реакції: 👍 2. ${t}`);
// MM-7f (Л12): відео — «Відео: <назва>», без розміру; webm — файлом.
check('messageLabel: відео', messageLabel(M({ attachments: [
  { id: 4, mime_type: 'video/mp4', original_filename: 'clip.mp4', byte_size: 5 * 1048576 },
  { id: 5, mime_type: 'video/webm', original_filename: 'w.webm', byte_size: 2048 },
] })) === `Олена: Привіт. Відео: clip.mp4. Файл: w.webm, 2 КБ. ${t}`);
check('messageLabel: чуже з відповіддю і змінено', messageLabel(M({ edited: true, reply: { id: 9, author: 'Іван', text: 'Що там?' } }))
  === `Олена: Привіт. Відповідь на Іван: Що там?. ${t}, змінено`);
check('messageLabel: видалене (без «змінено»)', messageLabel(M({ deleted: true, body: null, edited: true })) === `Олена: Повідомлення видалено. ${t}`);
check('messageLabel: службове — тіло і час', messageLabel(M({ system_event: 'joined', body: 'Іван приєднався' })) === `Іван приєднався. ${t}`);
check('messageLabel: автор невідомий', messageLabel(M({ author: { user_id: null, name: null, is_me: false, avatar_url: null } })).startsWith('Невідомий: '));

// MM-7c2 (Л8): аватар автора і серії.
const av = (v: unknown) => parseMessage({ id: 1, created_at: 'x', author: { user_id: 2, avatar_url: v } })?.author.avatar_url;
check('parseMessage: avatar_url рядок', av('/api/files/5') === '/api/files/5');
check('parseMessage: avatar_url null', av(null) === null);
check('parseMessage: avatar_url не рядок → null', av(5) === null && av({}) === null && av(undefined) === null);
const fl = (items: ReturnType<typeof threadItems>) => items.map((i) => (i.kind === 'msg'
  ? 'm' + i.m.id + (i.first ? 'T' : 'F') + (i.last ? 'T' : 'F') + (i.showAuthor ? 'A' : '') : i.kind)).join(' ');
const tm = (mi: number, s = 0) => new Date(2026, 11, 8, 10, mi, s).toISOString();
const three = [M({ id: 1, author: OL, created_at: tm(0) }), M({ id: 2, author: OL, created_at: tm(1) }), M({ id: 3, author: OL, created_at: tm(2) })];
check('серія з трьох — TF / FF / FT', fl(threadItems(three, 9, false, NOW)) === 'day m1TF m2FF m3FT');
check('серія: одиночне — first і last', fl(threadItems([M({ id: 1, created_at: tm(0) })], 9, false, NOW)) === 'day m1TT');
check('серія: розрив автором', fl(threadItems([M({ id: 1, author: OL }), M({ id: 2, author: IV })], 9, true, NOW)) === 'day m1TTA m2TTA');
check('серія: розрив моїм', fl(threadItems([M({ id: 1, author: OL }), M({ id: 2, author: ME }), M({ id: 3, author: ME })], 9, false, NOW)) === 'day m1TT m2TF m3FT');
check('серія: розрив днем', fl(threadItems([M({ id: 1, created_at: at(2026, 12, 7, 23, 58) }), M({ id: 2, created_at: at(2026, 12, 8, 0, 1) })], 9, false, NOW)) === 'day m1TT day m2TT');
check('серія: розрив new', fl(threadItems([M({ id: 1 }), M({ id: 2 })], 1, false, NOW)) === 'day m1TT new m2TT');
check('серія: розрив службовим', fl(threadItems([M({ id: 1 }), M({ id: 2, system_event: 'x' }), M({ id: 3 })], 9, false, NOW)) === 'day m1TT m2TT m3TT');
check('серія: 5 хв 1 с — розрив, автор у групі знову',
  fl(threadItems([M({ id: 1, author: OL, created_at: tm(0) }), M({ id: 2, author: OL, created_at: tm(5, 1) })], 9, true, NOW)) === 'day m1TTA m2TTA');
check('серія: рівно 5 хв — не розрив',
  fl(threadItems([M({ id: 1, author: OL, created_at: tm(0) }), M({ id: 2, author: OL, created_at: tm(5) })], 9, true, NOW)) === 'day m1TFA m2FT');
check('серія: невалідна дата — розрив', threadItems([M({ id: 1 }), M({ id: 2, created_at: 'x' })], 9, false, NOW)
  .filter((i) => i.kind === 'msg').every((i) => i.kind === 'msg' && i.first && i.last));

// MM-7h4 Б (Л2): межа, перше непрочитане, догрузка до межі.
check('isNewFor: чуже нове → true', isNewFor(M({ id: 6 }), 5));
check('isNewFor: моє → false', !isNewFor(M({ id: 6, author: ME }), 5));
check('isNewFor: службове → false', !isNewFor(M({ id: 6, system_event: 'joined' }), 5));
check('isNewFor: id = межі → false', !isNewFor(M({ id: 5 }), 5));
check('firstUnreadId: межа посередині — перше чуже після неї (моє перед ним — ні)',
  firstUnreadId([M({ id: 4 }), M({ id: 5 }), M({ id: 6, author: ME }), M({ id: 7 }), M({ id: 8 })], 5) === 7);
check('firstUnreadId: null межі — найстаріше чуже', firstUnreadId([M({ id: 3, author: ME }), M({ id: 4 }), M({ id: 9 })], null) === 4);
check('firstUnreadId: нових немає → null', firstUnreadId([M({ id: 4 }), M({ id: 5, author: ME })], 4) === null);
check('firstUnreadId: невпорядкований вхід — найменший id', firstUnreadId([M({ id: 9 }), M({ id: 7 }), M({ id: 8 })], 2) === 7);
check('needsOlder: min id > межі і hasMore → true', needsOlder([M({ id: 50 }), M({ id: 60 })], 10, true));
check('needsOlder: hasMore false → false', !needsOlder([M({ id: 50 }), M({ id: 60 })], 10, false));
check('needsOlder: межа серед завантаженого → false', !needsOlder([M({ id: 50 }), M({ id: 60 })], 55, true));
check('needsOlder: межа = найменшому → false', !needsOlder([M({ id: 50 }), M({ id: 60 })], 50, true));
check('needsOlder: null межі → false', !needsOlder([M({ id: 50 })], null, true));
check('needsOlder: порожньо → false', !needsOlder([], 10, true));
check('needsOlder: невпорядкований вхід — за найменшим', !needsOlder([M({ id: 60 }), M({ id: 5 })], 10, true));

// MM-7h4 В (Л7): прочитано — не далі побаченого.
check('readTop: побачене менше за найбільше → побачене', readTop([M({ id: 3 }), M({ id: 9 })], 5) === 5);
check('readTop: побачене більше за найбільше → найбільше', readTop([M({ id: 3 }), M({ id: 9 })], 12) === 9);
check('readTop: 0 → null', readTop([M({ id: 3 })], 0) === null);
check('readTop: порожньо → null', readTop([], 5) === null);
check('seenMax: [3, 9, 5] → 9', seenMax([3, 9, 5]) === 9);
check('seenMax: [] → 0', seenMax([]) === 0);

// MM-7h7 (Л5): утримання межі «Нові повідомлення».
{
  let h: LandHold = { active: false, fixes: 0, lastAt: 0 };
  const step = (ev: Parameters<typeof landHold>[1]) => { const r = landHold(h, ev); h = r.next; return r.scroll; };
  check('landHold: до start — не крутить', step({ type: 'fix', now: 10 }) === false);
  check('landHold: start — без прокрутки', step({ type: 'start', now: 1000 }) === false && h.active);
  check('landHold: fix у межах — крутить', step({ type: 'fix', now: 1100 }) === true && h.fixes === 1);
  check('landHold: дотик зупиняє', step({ type: 'drag' }) === false && !h.active);
  check('landHold: після дотику — не крутить', step({ type: 'fix', now: 1200 }) === false);
  step({ type: 'start', now: 0 });
  let n = 0;
  for (let i = 1; i <= 10; i++) if (step({ type: 'fix', now: i * 100 })) n++;
  check(`landHold: 6 виправлень — межа (${n})`, n === LAND_HOLD_FIXES && n === 6 && !h.active);
  step({ type: 'start', now: 0 });
  check('landHold: 1500 мс без виправлень — ще можна', step({ type: 'fix', now: 1500 }) === true);
  check('landHold: > 1500 мс без виправлень — межа', step({ type: 'fix', now: 3001 }) === false && !h.active);
  check('landHold: LAND_HOLD_MS = 1500', LAND_HOLD_MS === 1500);
  step({ type: 'start', now: 0 });
  check('landHold: stop (перехід ?m= / цитата) зупиняє', step({ type: 'stop' }) === false && step({ type: 'fix', now: 10 }) === false);
}

// MM-9c (Л6): службовий рядок змін завдання — фразою; сирий JSON ніде.
{
  const raw = JSON.stringify({ actor_name: 'Олена', rows: [{ field: 'status', old_value: 'new', new_value: 'in_progress', old_label: null, new_label: null }] });
  const m = parseMessage({ id: 40, conversation_id: 3, created_at: '2026-12-10T09:00:00Z', body: raw, system_event: 'work_item_change', author: null });
  check('9c: work_item_change → фраза в тілі', m?.body === 'Олена: Статус: Нове → В роботі');
  check('9c: work_item_change — без { і rows', !!m && !(m.body ?? '').includes('{') && !(m.body ?? '').includes('rows'));
  check('9c: work_item_change — renderBody і messageLabel без JSON', !!m && !renderBody(m).includes('{') && !messageLabel(m).includes('rows'));
  const bad = parseMessage({ id: 41, created_at: 'x', body: '{oops', system_event: 'work_item_change' });
  check('9c: пошкоджене тіло → «Зміна в завданні»', bad?.body === 'Зміна в завданні');
  const other = parseMessage({ id: 42, created_at: 'x', body: '{"a":1}', system_event: 'joined' });
  check('9c: інший system_event — тіло як було', other?.body === '{"a":1}');
  const del = parseMessage({ id: 43, created_at: 'x', body: raw, system_event: 'work_item_change', deleted: true });
  check('9c: видалений — тіла немає', del?.body === null);
}

console.log(`${pass} PASS / ${fail} FAIL`);
if (fail) (globalThis as unknown as { process: { exitCode: number } }).process.exitCode = 1;
