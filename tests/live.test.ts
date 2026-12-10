// MM-7d Т1 (Л7): ядро потоку подій і «живого» месенджера. Запуск: node --experimental-strip-types tests/live.test.ts
import { backoffMs, chunk, parseConn, parseEnvelope, sseParser, utf8Decoder } from '../src/messenger/sseCore.ts';
import type { SseFrame } from '../src/messenger/sseCore.ts';
import {
  applyLive, applySince, FAB_OFFSET, headsLabel, liftToSeriesEnd, initialSince, liveMessage, newCount, parseSincePage, readBump, readerInfo, readersOf,
  readBumpAnon, readMap, receipt, receiptsMode, seenHeads, viewedLabel, showJump, typingAdd, typingDrop, typingLabel, typingNames, typingThrottle, TYPING_TTL_MS,
} from '../src/messenger/liveCore.ts';
import type { Typing } from '../src/messenger/liveCore.ts';
import type { Message } from '../src/messenger/threadCore.ts';
import { onRoomsChange, resetRoomsForTest, roomKey, roomsDiff, roomsSkipped, roomsSnapshot, watchRoom } from '../src/messenger/liveRooms.ts';

let pass = 0;
let fail = 0;
function check(name: string, ok: boolean): void {
  if (ok) pass++;
  else { fail++; console.log('FAIL: ' + name); }
}

// utf8Decoder: розріз на кожній межі байтів = TextDecoder цілком
const text = 'Привіт, світ! Ґанок і їжак 👋🏽 — ✓✓ «так»';
const bytes = new TextEncoder().encode(text);
const whole = new TextDecoder().decode(bytes);
let allCuts = true;
for (let i = 0; i <= bytes.length; i++) {
  for (let j = i; j <= bytes.length; j++) {
    const d = utf8Decoder();
    const s = d.decode(bytes.subarray(0, i)) + d.decode(bytes.subarray(i, j)) + d.decode(bytes.subarray(j));
    if (s !== whole) { allCuts = false; break; }
  }
  if (!allCuts) break;
}
check('utf8: кожна межа (два розрізи) = TextDecoder', allCuts);
let byByte = '';
const d1 = utf8Decoder();
for (const b of bytes) byByte += d1.decode(Uint8Array.of(b));
check('utf8: по одному байту', byByte === whole);
check('utf8: невалідний 0xFF → U+FFFD', utf8Decoder().decode(Uint8Array.of(0x61, 0xff, 0x62)) === 'a�b');
check('utf8: обірвана послідовність → U+FFFD', utf8Decoder().decode(Uint8Array.of(0xd0, 0x41)) === '�A');
check('utf8: зайвий продовжувальний байт → U+FFFD', utf8Decoder().decode(Uint8Array.of(0x80)) === '�');

// sseParser
function frames(chunks: string[]): SseFrame[] {
  const out: SseFrame[] = [];
  const p = sseParser((f) => out.push(f));
  for (const c of chunks) p.push(c);
  return out;
}
const env = '{"id":7,"kind":"room","type":"message","ts":"2026-12-08T10:00:00Z","data":{"conversation_id":1}}';
const start = 'retry: 5000\n: connected\n\nevent: conn\ndata: {"conn_id":"abc"}\n\n';
let f = frames([start + `id: 7\nevent: message\ndata: ${env}\n\n: hb\n\n`]);
check('sse: conn + message = 2 кадри', f.length === 2);
check('sse: conn без id', f[0]?.event === 'conn' && f[0]?.id === null && f[0]?.data === '{"conn_id":"abc"}');
check('sse: кадр Медіори', f[1]?.event === 'message' && f[1]?.id === '7' && f[1]?.data === env);
check('sse: retry і коментарі — без кадру', frames(['retry: 5000\n\n: hb\n\n: connected\n\n']).length === 0);
f = frames([`id: 7\r\nevent: message\r\ndata: ${env}\r\n\r\n`]);
check('sse: \\r\\n', f.length === 1 && f[0].data === env && f[0].event === 'message' && f[0].id === '7');
f = frames(['event: x\r\ndata: 1\r\n\r\n']);
check('sse: \\r\\n — event не губиться', f.length === 1 && f[0].event === 'x');
f = frames(['event: x\r', '\ndata: 1\r', '\n\r', '\n']);
check('sse: \\r + \\n на межі шматків — один розрив', f.length === 1 && f[0].event === 'x' && f[0].data === '1');
f = frames(['data: a\r\rdata: b\r\r']);
check('sse: голий \\r', f.length === 2 && f[0].data === 'a' && f[1].data === 'b');
f = frames(['event: message\ndata: {"id":7,"ki', 'nd":"room"}', '\n', '\n']);
check('sse: розріз посеред JSON', f.length === 1 && f[0].data === '{"id":7,"kind":"room"}');
f = frames(['data: a\ndata: b\n\n']);
check('sse: два data → \\n, event типово message', f.length === 1 && f[0].data === 'a\nb' && f[0].event === 'message');
check('sse: без порожнього рядка — ще не кадр', frames(['event: x\ndata: 1\n']).length === 0);
f = frames(['data:1\n\n']);
check('sse: без пробілу після :', f.length === 1 && f[0].data === '1');

// parseEnvelope / parseConn
const e = parseEnvelope(env);
check('envelope валідний', e !== null && e.type === 'message' && e.data.conversation_id === 1);
for (const bad of ['', 'x', 'null', '[]', '{"type":1,"data":{}}', '{"type":"m","data":[]}', '{"type":"m"}']) check(`envelope сміття ${bad}`, parseEnvelope(bad) === null);
check('conn валідний', parseConn('{"conn_id":"abc"}') === 'abc');
for (const bad of ['', '{}', '{"conn_id":1}', '{"conn_id":""}', 'x']) check(`conn сміття ${bad}`, parseConn(bad) === null);

// backoffMs, chunk
const exp = [1000, 2000, 5000, 10000, 30000, 30000, 30000];
for (let i = 0; i <= 6; i++) check(`backoff ${i}`, backoffMs(i) === exp[i]);
const ids = (n: number) => Array.from({ length: n }, (_, i) => i + 1);
check('chunk 0', chunk([], 300).length === 0);
check('chunk 300', chunk(ids(300), 300).length === 1);
check('chunk 301', chunk(ids(301), 300).map((c) => c.length).join() === '300,1');
check('chunk 650', chunk(ids(650), 300).map((c) => c.length).join() === '300,300,50');

// liveMessage
const raw = (id: number, uid: number, isMe: boolean, extra: Record<string, unknown> = {}) => ({
  id, conversation_id: 1, created_at: `2026-12-08T10:00:${String(id % 60).padStart(2, '0')}Z`,
  author: { user_id: uid, name: 'U' + uid, is_me: isMe, avatar_url: null }, body: 'b' + id, ...extra,
});
check('liveMessage: чуже з is_me true → false', liveMessage(raw(1, 5, true), '9')?.author.is_me === false);
check('liveMessage: моє з is_me false → true', liveMessage(raw(1, 9, false), '9')?.author.is_me === true);
check('liveMessage: meId null → false', liveMessage(raw(1, 9, true), null)?.author.is_me === false);
check('liveMessage: сміття → null', liveMessage({ x: 1 }, '9') === null);

// applyLive
const msg = (id: number, uid = 5, extra: Record<string, unknown> = {}) => liveMessage(raw(id, uid, false, extra), '9') as Message;
const base = [msg(1), msg(2, 5, { reactionCounts: { '👍': 2 }, myReactions: ['👍'] })];
let a = applyLive(base, msg(3), 'message');
check('applyLive: нове', a.length === 3 && a[2].id === 3);
a = applyLive(a, msg(3), 'message');
check('applyLive: повтор — одна копія', a.length === 3);
const ed = applyLive(base, msg(2, 5, { body: 'нове', edited: true, reactionCounts: { '❤': 1 }, myReactions: ['❤'] }), 'message_edited');
check('applyLive: правка — текст', ed[1].body === 'нове' && ed[1].edited === true);
check('applyLive: правка зберігає реакції', ed[1].reactions.length === 1 && ed[1].reactions[0].glyph === '👍' && ed[1].reactions[0].mine === true);
check('applyLive: правка невідомого — той самий масив', applyLive(base, msg(77), 'message_edited') === base);
const del = applyLive(base, liveMessage({ id: 1, conversation_id: 1, created_at: '2026-12-08T10:00:01Z', deleted_at: '2026-12-08T11:00:00Z' }, '9') as Message, 'message_deleted');
check('applyLive: видалення', del[0].deleted === true && del[0].body === null && del[0].author.user_id === 5);
check('applyLive: видалення невідомого — той самий масив', applyLive(base, msg(78), 'message_deleted') === base);

// parseSincePage / applySince
const page = parseSincePage({
  messages: [raw(4, 5, true), { id: 1, conversation_id: 1, created_at: '2026-12-08T10:00:01Z', deleted_at: '2026-12-08T11:00:00Z' },
    { id: 99, conversation_id: 1, created_at: '2026-12-08T10:00:01Z', deleted_at: '2026-12-08T11:00:00Z' }],
  has_more: false, server_time: '2026-12-08T11:00:00.123Z',
});
check('since: 3 зміни', page.changes.length === 3 && 'tombstone' in page.changes[1]);
check('since: server_time валідний', page.serverTime === '2026-12-08T11:00:00.123Z');
check('since: server_time сміття → null', parseSincePage({ messages: [], server_time: '08.12.2026' }).serverTime === null);
check('since: has_more', parseSincePage({ messages: [], has_more: true }).hasMore === true);
const sa = applySince(base, page.changes);
check('applySince: нове додано', sa.length === 3 && sa[2].id === 4);
check('applySince: надгробок наявного', sa[0].deleted === true && sa[0].body === null && sa[0].attachments.length === 0);
check('applySince: надгробок невідомого — пропуск', !sa.some((m) => m.id === 99));

// initialSince
check('initialSince: мінус 120 с', initialSince([msg(1), msg(5)]) === '2026-12-08T09:58:05.000Z');
check('initialSince: порожньо → null', initialSince([]) === null);

// друкує
let t: Typing = new Map();
t = typingAdd(t, { user_id: 9, name: 'Я' }, '9', 0);
check('typing: свій — без змін', t.size === 0);
check('typing: невалідне — без змін', typingAdd(t, { user_id: '5', name: 'X' }, '9', 0) === t);
t = typingAdd(t, { user_id: 5, name: 'Оля' }, '9', 1000);
check('typing: 1', typingLabel(typingNames(t, 1000)) === 'Оля друкує…');
check('typing: TTL 4 с', typingNames(t, 1000 + TYPING_TTL_MS - 1).length === 1 && typingNames(t, 1000 + TYPING_TTL_MS).length === 0);
t = typingAdd(t, { user_id: 6, name: 'Петро' }, '9', 1000);
check('typing: 2', typingLabel(typingNames(t, 1000)) === 'Оля і Петро друкують…');
t = typingAdd(t, { user_id: 7, name: 'Іра' }, '9', 1000);
check('typing: 3', typingLabel(typingNames(t, 1000)) === 'Кілька людей друкують…');
check('typing: drop', typingNames(typingDrop(t, 5), 1000).join() === 'Петро,Іра');
check('typing: 0 → null', typingLabel([]) === null);

// прочитано
const rm = readMap({ participants: [{ user_id: 9, last_read_message_id: 10 }, { user_id: 5, last_read_message_id: 2 }, { user_id: '6', last_read_message_id: 2 }, { user_id: 7, last_read_message_id: null }] }, '9', 'names');
check('readMap: без мене, лише числові', rm.size === 1 && rm.get(5) === 2);
const mine = [msg(1), msg(2, 9), msg(3, 9, { system_event: 'renamed' })];
check('receipt: особиста ✓', receipt(mine, new Map([[5, 1]]), false)?.label === 'Надіслано');
check('receipt: службове моє пропускається', receipt(mine, new Map([[5, 1]]), false)?.messageId === 2);
const rb = readBump(new Map([[5, 1]]), { user_id: 5, up_to_message_id: 2 }, '9');
check('receipt: особиста ✓✓', receipt(mine, rb, false)?.label === 'Прочитано');
check('readBump: назад не йде', readBump(rb, { user_id: 5, up_to_message_id: 1 }, '9').get(5) === 2);
check('readBump: свій — без змін', readBump(rb, { user_id: 9, up_to_message_id: 50 }, '9') === rb);
check('receipt: мого немає → null', receipt([msg(1)], rb, false) === null);
const grp = new Map([[5, 3], [6, 3], [7, 2]]);
// MM-7f (Л4): у групі позначки більше немає — мініаватари читачів (seenHeads).
check('receipt: група → null', receipt(mine, grp, true) === null);
check('receipt: група 0 → null', receipt(mine, new Map([[5, 1]]), true) === null);

// MM-7f (Л2): кнопка «вниз»
check('showJump: межа', FAB_OFFSET === 400 && showJump(400) === false && showJump(401) === true && showJump(0) === false);
const nc = [msg(10), msg(11, 9), msg(12, 5, { system_event: 'renamed' }), msg(13), msg(14, 6)];
check('newCount: null → 0', newCount(nc, null) === 0);
check('newCount: без моїх і службових', newCount(nc, 10) === 2);
check('newCount: межа >', newCount(nc, 13) === 1 && newCount(nc, 14) === 0);

// MM-7f (Л4): читачі в групі
const ri = readerInfo({ participants: [
  { user_id: 9, name: 'Я', avatar_url: 'a' }, { user_id: 5, name: ' Петро ', avatar_url: '/api/mediora/avatar/5' },
  { user_id: 6, name: 42, avatar_url: 7 }, { user_id: 'x', name: 'Ні' },
] }, '9');
check('readerInfo: без мене і без нечислових', ri.size === 2 && !ri.has(9));
check("readerInfo: ім'я й аватар", ri.get(5)?.name === 'Петро' && ri.get(5)?.avatar_url === '/api/mediora/avatar/5');
check("readerInfo: ім'я не рядок → «Невідомий», аватар → null", ri.get(6)?.name === 'Невідомий' && ri.get(6)?.avatar_url === null);
const sh = [msg(20), msg(21, 9), msg(22, 5, { system_event: 'renamed' }), msg(25), msg(26, 6)];
const shReads = new Map([[5, 22], [6, 24], [7, 26], [8, 19], [3, 26]]);
const heads = seenHeads(sh, shReads);
check('seenHeads: на службовому → попереднє не службове', heads.get(21)?.includes(5) === true && !heads.has(22));
check('seenHeads: last_read між id → на меншому', heads.get(21)?.includes(6) === true);
check('seenHeads: нижче завантажених — пропущено', ![...heads.values()].some((l) => l.includes(8)));
check('seenHeads: порядок — last_read спадає, далі user_id', heads.get(21)?.join() === '6,5' && heads.get(26)?.join() === '3,7');
check('seenHeads: кожен читач один раз', [...heads.values()].flat().length === 4);
check('seenHeads: порожньо', seenHeads([], shReads).size === 0);
check('readersOf: межа ≥', readersOf(26, shReads).sort().join() === '3,7' && readersOf(24, shReads).sort().join() === '3,6,7');
check('headsLabel: 1', headsLabel(['Іра'], 1) === 'Прочитали: Іра');
check('headsLabel: 2', headsLabel(['Іра', 'Петро'], 2) === 'Прочитали: Іра, Петро');
check('headsLabel: 3', headsLabel(['Іра', 'Петро', 'Оля'], 3) === 'Прочитали: Іра, Петро, Оля');
check('headsLabel: 5 → «і ще 2»', headsLabel(['Іра', 'Петро', 'Оля', 'Ян', 'Ліза'], 5) === 'Прочитали: Іра, Петро, Оля і ще 2');

// typingThrottle
check('throttle: порожня чернетка', typingThrottle(null, 0, '   ') === false);
check('throttle: перший', typingThrottle(null, 0, 'а') === true);
check('throttle: 2999', typingThrottle(1000, 3999, 'а') === false);
check('throttle: 3000', typingThrottle(1000, 4000, 'а') === true);

// MM-7g2 (Л2) / MM-7h10 (Л3): liftToSeriesEnd — під кінцем серії лише хто дочитав до кінця (reads[uid] ≥ end).
const ends4 = new Map([[1, 4], [2, 4], [3, 4], [4, 4]]);
const show = (m: Map<number, number[]>) => JSON.stringify([...m.entries()].sort((a, b) => a[0] - b[0]));
const lift = (h: Map<number, number[]>, e: Map<number, number>, r: [number, number][]) => show(liftToSeriesEnd(h, e, new Map(r)));
check('lift: (а) читач на 2, last_read 2 → лишається під 2 (інцидент 10.12)', lift(new Map([[2, [7]]]), ends4, [[7, 2]]) === '[[2,[7]]]');
check('lift: (б) читач на 4, last_read 4 → під 4', lift(new Map([[4, [7]]]), ends4, [[7, 4]]) === '[[4,[7]]]');
check('lift: (в) ключ 2 < end, last_read 4 (3–4 службові) → під 4', lift(new Map([[2, [7]]]), ends4, [[7, 4]]) === '[[4,[7]]]');
check('lift: (г) двоє на 2: last 2 → під 2, last 4 → під 4', lift(new Map([[2, [7, 8]]]), ends4, [[7, 2], [8, 4]]) === '[[2,[7]],[4,[8]]]');
check('lift: (ґ) count, синтетичний -1, last 2 → під 2', lift(new Map([[2, [-1]]]), ends4, [[-1, 2]]) === '[[2,[-1]]]');
check('lift: (ґ) count, синтетичний -1, last 4 → під 4', lift(new Map([[2, [-1]]]), ends4, [[-1, 4]]) === '[[4,[-1]]]');
check('lift: (д) reads без ключа читача → без переносу', lift(new Map([[2, [7]]]), ends4, []) === '[[2,[7]]]');
// seenHeads: 9 (last 3) і 8 (last 3) — під 3, 7 (last 2) — під 2; ніхто не дочитав до 4 → на місцях.
const twoReads = new Map([[7, 2], [9, 3], [8, 3]]);
const twoMsgs = [1, 2, 3, 4].map((id) => ({ id } as Message));
const twoHeads = seenHeads(twoMsgs, twoReads);
check('lift: два читачі на 2 і 3, не дочитали → на місцях', show(liftToSeriesEnd(twoHeads, ends4, twoReads)) === '[[2,[7]],[3,[8,9]]]');
// 9 і 8 (last 4, але під 3 — 4 службове в ends) → під 4 у порядку seenHeads, далі 7 (last 4) з ключа 2.
check('lift: дочитали — під 4 у порядку seenHeads', show(liftToSeriesEnd(new Map([[3, [8, 9]], [2, [7]]]), ends4, new Map([[7, 4], [8, 4], [9, 4]]))) === '[[4,[8,9,7]]]');
check('lift: без повторів', lift(new Map([[2, [7, 5]], [3, [7]]]), ends4, [[7, 4], [5, 4]]) === '[[4,[7,5]]]');
check('lift: ends без ключа — на місці', lift(new Map([[9, [7]], [2, [5]]]), ends4, [[7, 9], [5, 4]]) === '[[4,[5]],[9,[7]]]');
const hIn = new Map([[2, [7]], [3, [8]], [4, [9]]]);
const eIn = new Map(ends4);
const rIn = new Map([[7, 4], [8, 3], [9, 4]]);
const hSnap = show(hIn);
const eSnap = JSON.stringify([...eIn]);
const rSnap = JSON.stringify([...rIn]);
liftToSeriesEnd(hIn, eIn, rIn);
check('lift: вхідні мапи не змінені', show(hIn) === hSnap && JSON.stringify([...eIn]) === eSnap && JSON.stringify([...rIn]) === rSnap);
check('lift: дві серії — кожна під своїм кінцем', lift(new Map([[1, [5]], [3, [6]]]), new Map([[1, 2], [2, 2], [3, 4], [4, 4]]), [[5, 2], [6, 4]]) === '[[2,[5]],[4,[6]]]');

// MM-7h9 (Л8): режим «Хто прочитав повідомлення» (§5.14.7).
check('receiptsMode: свій → names попри none', receiptsMode({ read_receipts: 'none' }, false) === 'names');
check('receiptsMode: свій без поля → names', receiptsMode({ participants: [] }, false) === 'names');
check('receiptsMode: зовнішній names', receiptsMode({ read_receipts: 'names' }, true) === 'names');
check('receiptsMode: зовнішній count', receiptsMode({ read_receipts: 'count' }, true) === 'count');
check('receiptsMode: зовнішній none', receiptsMode({ read_receipts: 'none' }, true) === 'none');
check('receiptsMode: зовнішній без поля → none', receiptsMode({ participants: [] }, true) === 'none');
check('receiptsMode: зовнішній сміття → none', receiptsMode({ read_receipts: 'NAMES' }, true) === 'none'
  && receiptsMode({ read_receipts: 1 }, true) === 'none' && receiptsMode(null, true) === 'none');
const rsCount = { read_receipts: 'count', participants: [
  { user_id: null, name: null, avatar_url: null, last_read_message_id: 7 },
  { user_id: 9, name: 'Я', avatar_url: null, last_read_message_id: 50 },
  { user_id: null, name: null, avatar_url: null, last_read_message_id: null },
  { user_id: null, name: null, avatar_url: null, last_read_message_id: 4 },
] };
const rc = readMap(rsCount, '9', 'count');
check('readMap count: свій пропущено, анонімні → -1, -2', rc.size === 2 && rc.get(-1) === 7 && rc.get(-2) === 4 && !rc.has(9));
check('readMap names: анонімні не потрапляють', readMap(rsCount, '9', 'names').size === 0);
check('readMap none: порожньо попри рядки', readMap({ participants: [{ user_id: 5, last_read_message_id: 3 }, { user_id: null, last_read_message_id: 3 }] }, '9', 'none').size === 0);
check('readerInfo: без синтетичних', readerInfo(rsCount, '9').size === 0);
const ra = readBumpAnon(new Map(), 5);
check('readBumpAnon: немає ключа → -1', ra.size === 1 && ra.get(-1) === 5);
check('readBumpAnon: не знижує', readBumpAnon(ra, 3) === ra && ra.get(-1) === 5);
check('readBumpAnon: піднімає', readBumpAnon(ra, 8).get(-1) === 8);
check('readBumpAnon: сміття — без змін', readBumpAnon(ra, null) === ra);
check('viewedLabel(3)', viewedLabel(3) === 'Переглянули: 3');
check('receipt: синтетичний ключ → «Прочитано» в особистій', receipt(mine, new Map([[-1, 2]]), false)?.label === 'Прочитано');

// MM-9b (Л10): реєстр кімнат предметів з лічильником посилань.
{
  resetRoomsForTest();
  let calls = 0;
  const off = onRoomsChange(() => { calls++; });
  const a1 = watchRoom('work_item', '5');
  check('rooms: перша підписка — кімната є, сповіщення', roomsSnapshot().length === 1 && calls === 1
    && JSON.stringify(roomsSnapshot()[0]) === '{"subject_type":"work_item","subject_id":5}');
  const a2 = watchRoom('work_item', '5');
  check('rooms: друга підписка тієї самої — без дублів і без сповіщення', roomsSnapshot().length === 1 && calls === 1);
  a1();
  check('rooms: одне зняття з двох — кімната лишається', roomsSnapshot().length === 1 && calls === 1);
  a1();
  check('rooms: повторне зняття тим самим — без ефекту', roomsSnapshot().length === 1);
  a2();
  check('rooms: останнє зняття — кімнати немає, сповіщення', roomsSnapshot().length === 0 && calls === 2);
  const b = watchRoom('work_item', '6');
  const c = watchRoom('work_item', '7');
  check('rooms: дві різні — дві кімнати', roomsSnapshot().length === 2 && calls === 4);
  off();
  b(); c();
  check('rooms: відписаний слухач не кличеться', calls === 4 && roomsSnapshot().length === 0);
  check('roomKey', roomKey('work_item', 5) === 'work_item:5' && roomKey('work_item', '5') === 'work_item:5');
  const want = [{ subject_type: 'work_item', subject_id: 5 }, { subject_type: 'work_item', subject_id: 6 }, { subject_type: 'work_item', subject_id: 8 }];
  const d = roomsDiff(want, new Set(['work_item:5', 'work_item:9']), new Set(['work_item:8']));
  check('roomsDiff: add — нові без заблокованих', JSON.stringify(d.add) === '[{"subject_type":"work_item","subject_id":6}]');
  check('roomsDiff: remove — зняті', JSON.stringify(d.remove) === '[{"subject_type":"work_item","subject_id":9}]' && JSON.stringify(d.removeKeys) === '["work_item:9"]');
  const sk = roomsSkipped({ ok: true, skipped: [{ subject_type: 'work_item', subject_id: 6, reason: 'forbidden' },
    { subject_type: 'work_item', subject_id: '7', reason: 'subject_not_found' }, { subject_type: 'work_item', subject_id: 8, reason: 'other' }] });
  check('roomsSkipped: forbidden / subject_not_found', JSON.stringify(sk.refused) === '["work_item:6","work_item:7"]' && !sk.connGone);
  check('roomsSkipped: conn_gone', roomsSkipped({ skipped: [{ reason: 'conn_gone' }] }).connGone && !roomsSkipped(null).connGone && roomsSkipped('x').refused.length === 0);
  resetRoomsForTest();
}

console.log(`${pass} PASS / ${fail} FAIL`);
if (fail) (globalThis as unknown as { process: { exitCode: number } }).process.exitCode = 1;
