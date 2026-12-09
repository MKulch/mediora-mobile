// MM-7c Т1 (Л8): чисте ядро надсилання. Запуск: node --experimental-strip-types tests/send.test.ts
import {
  MAX_PICKED, QUICK_DIRECT, QUICK_GROUP, addPicked, failReason, outgoingLabel, pickedMime, pickedName, progressLabel, quickReplies, retryWait, uuidV4,
  type Outgoing, type Picked,
} from '../src/messenger/sendCore.ts';
import type { Message } from '../src/messenger/threadCore.ts';

let pass = 0;
let fail = 0;
function check(name: string, ok: boolean): void {
  if (ok) pass++;
  else { fail++; console.log('FAIL: ' + name); }
}
const eq = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b);

// uuidV4 — формат, унікальність, детермінованість.
const RE = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/;
const seen = new Set<string>();
let okFormat = true;
for (let i = 0; i < 1000; i++) {
  const u = uuidV4();
  if (!RE.test(u)) okFormat = false;
  seen.add(u);
}
check('uuidV4: 1 000 у форматі v4', okFormat);
check('uuidV4: 1 000 різних', seen.size === 1000);
check('uuidV4(() => 0)', uuidV4(() => 0) === '00000000-0000-4000-8000-000000000000');
check('uuidV4(() => 0.999)', uuidV4(() => 0.999) === 'ffffffff-ffff-4fff-bfff-ffffffffffff');
let n = 0;
const seq = () => ((n++ % 16) + 0.5) / 16;
check('uuidV4(послідовність)', uuidV4(seq) === '01234567-89ab-4cde-b012-3456789abcde');

// retryWait — пауза ≥ 2 с.
check('retryWait: щойно → 2000', retryWait(10_000, 10_000) === 2000);
check('retryWait: 500 мс тому → 1500', retryWait(10_000, 10_500) === 1500);
check('retryWait: 2500 мс тому → 0', retryWait(10_000, 12_500) === 0);

// quickReplies.
const M = (p: Partial<Message> = {}): Message => ({
  id: 1, conversation_id: 7, author: { user_id: 2, name: 'Олена', is_me: false, avatar_url: null }, body: 'Привіт', deleted: false, edited: false,
  created_at: '2026-12-08T10:00:00Z', reactions: [], mentions: {}, attachments: [], ...p,
});
check('quickReplies: чернетка «а» → []', eq(quickReplies(false, M(), 'а'), []));
check('quickReplies: чернетка з пробілів → як порожня', eq(quickReplies(false, M(), '   '), QUICK_DIRECT));
check('quickReplies: моє останнє → []', eq(quickReplies(false, M({ author: { user_id: 1, name: 'Я', is_me: true, avatar_url: null } }), ''), []));
check('quickReplies: службове → []', eq(quickReplies(true, M({ system_event: 'member_added' }), ''), []));
check('quickReplies: видалене → []', eq(quickReplies(true, M({ deleted: true }), ''), []));
check('quickReplies: група → QUICK_GROUP', eq(quickReplies(true, M(), ''), ['Беру', 'Подивлюсь пізніше', 'Дякую']));
check('quickReplies: особиста → QUICK_DIRECT', eq(quickReplies(false, M(), ''), ['Так', 'Зараз скину', 'Передзвоню']));
check('quickReplies: немає останнього → []', eq(quickReplies(false, undefined, ''), []));
check('QUICK_GROUP ≠ QUICK_DIRECT', !eq(QUICK_GROUP, QUICK_DIRECT));

// failReason.
check('failReason: текст сервера', failReason('space_archived', 'Простір в архіві') === 'Простір в архіві');
check("failReason: network → «Немає зв'язку.»", failReason('network', null) === "Немає зв'язку.");
check('failReason: forbidden без тексту → null', failReason('forbidden', null) === null);

// outgoingLabel.
const O = (p: Partial<Outgoing> = {}): Outgoing => ({
  key: 'k', body: 'Беру', wire: 'Беру', status: 'sending', reason: null, lastAttemptAt: 0, files: [], progress: null, reply: null, ...p,
});
check('outgoingLabel: sending', outgoingLabel(O()) === 'Ти: Беру. Надсилається…');
// MM-7h7 (Л7): у черзі — імена (body), маркер @[id:N] (wire) людині не видно.
{
  const lab = outgoingLabel(O({ body: '@Іван привіт', wire: '@[id:5] привіт' }));
  check('outgoingLabel: імена, без маркера згадки', lab.includes('@Іван привіт') && !lab.includes('@[id:'));
}
check('outgoingLabel: failed без причини', outgoingLabel(O({ status: 'failed' })) === 'Ти: Беру. Не надіслано');
check('outgoingLabel: failed з причиною', outgoingLabel(O({ status: 'failed', reason: "Немає зв'язку." })) === "Ти: Беру. Не надіслано. Немає зв'язку.");
check('outgoingLabel: sending ігнорує reason', outgoingLabel(O({ reason: 'x' })) === 'Ти: Беру. Надсилається…');

// MM-7g (Л2, Л6): вибрані файли, прогрес, підпис з файлами, 413.
check('pickedName: є ім\'я → воно', pickedName('звіт.pdf', 'application/pdf', 1) === 'звіт.pdf');
check('pickedName: порожнє + image/heic → photo-3.jpg', pickedName('', 'image/heic', 3) === 'photo-3.jpg');
check('pickedName: null + VIDEO/QuickTime → video-2.mp4', pickedName(null, 'VIDEO/QuickTime', 2) === 'video-2.mp4');
check('pickedName: пробіли + інше → file-4', pickedName('  ', 'application/zip', 4) === 'file-4');
check('pickedName: без mime → file-1', pickedName(undefined, undefined, 1) === 'file-1');
check('pickedMime: нижній регістр', pickedMime('Image/JPEG') === 'image/jpeg');
check('pickedMime: порожній → octet-stream', pickedMime('') === 'application/octet-stream');
check('pickedMime: null → octet-stream', pickedMime(null) === 'application/octet-stream');
const P = (i: number): Picked => ({ uri: 'file:///c/' + i, name: 'f' + i, mime: 'image/jpeg', size: i });
const a1 = addPicked([P(1), P(2)], [P(2), P(3)]);
check('addPicked: дубль uri пропущено', eq(a1.list.map((p) => p.uri), ['file:///c/1', 'file:///c/2', 'file:///c/3']) && a1.dropped === 0);
const nine = Array.from({ length: 9 }, (_, i) => P(i));
const a2 = addPicked(nine, [P(100), P(101), P(102)]);
check('addPicked: межа 10, dropped = 2', a2.list.length === 10 && a2.dropped === 2 && MAX_PICKED === 10);
const a3 = addPicked(a2.list, [P(0)]);
check('addPicked: дубль при повному списку — не dropped', a3.dropped === 0 && a3.list.length === 10);
check('addPicked: вхідний список не змінено', nine.length === 9);
check('progressLabel: null', progressLabel(null) === 'Надсилається…');
check('progressLabel: 0', progressLabel(0) === 'Надсилається… 0 %');
check('progressLabel: 0,456 → 46 %', progressLabel(0.456) === 'Надсилається… 46 %');
check('progressLabel: 0,994 → 99 %', progressLabel(0.994) === 'Надсилається… 99 %');
check('progressLabel: 1', progressLabel(1) === 'Надсилається… 100 %');
check('progressLabel: понад 1 → 100 %', progressLabel(1.7) === 'Надсилається… 100 %');
const F = [P(1), P(2)];
check('outgoingLabel: з текстом і файлами, sending з %', outgoingLabel(O({ files: F, progress: 0.5 })) === 'Ти: Беру. Файлів: 2. Надсилається… 50 %');
check('outgoingLabel: без тексту, sending', outgoingLabel(O({ body: '', files: F, progress: 0 })) === 'Ти: файлів: 2. Надсилається… 0 %');
check('outgoingLabel: файли, progress null', outgoingLabel(O({ files: F })) === 'Ти: Беру. Файлів: 2. Надсилається…');
check('outgoingLabel: файли, failed з причиною', outgoingLabel(O({ body: '', files: F, status: 'failed', reason: "Немає зв'язку." })) === "Ти: файлів: 2. Не надіслано. Немає зв'язку.");
check('failReason: payload_too_large без message', failReason('payload_too_large', null) === 'Файли завеликі для одного повідомлення. Надішли частинами.');
check('failReason: payload_too_large з message → серверний', failReason('payload_too_large', 'Запит завеликий') === 'Запит завеликий');
check('failReason: too_many з message → серверний', failReason('too_many', 'Максимум 10 файлів') === 'Максимум 10 файлів');

console.log(`${pass} PASS / ${fail} FAIL`);
if (fail) (globalThis as unknown as { process: { exitCode: number } }).process.exitCode = 1;
