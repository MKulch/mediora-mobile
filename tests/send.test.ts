// MM-7c Т1 (Л8): чисте ядро надсилання. Запуск: node --experimental-strip-types tests/send.test.ts
import {
  QUICK_DIRECT, QUICK_GROUP, failReason, outgoingLabel, quickReplies, retryWait, uuidV4, type Outgoing,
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
const O = (p: Partial<Outgoing> = {}): Outgoing => ({ key: 'k', body: 'Беру', status: 'sending', reason: null, lastAttemptAt: 0, ...p });
check('outgoingLabel: sending', outgoingLabel(O()) === 'Ти: Беру. Надсилається…');
check('outgoingLabel: failed без причини', outgoingLabel(O({ status: 'failed' })) === 'Ти: Беру. Не надіслано');
check('outgoingLabel: failed з причиною', outgoingLabel(O({ status: 'failed', reason: "Немає зв'язку." })) === "Ти: Беру. Не надіслано. Немає зв'язку.");
check('outgoingLabel: sending ігнорує reason', outgoingLabel(O({ reason: 'x' })) === 'Ти: Беру. Надсилається…');

console.log(`${pass} PASS / ${fail} FAIL`);
if (fail) (globalThis as unknown as { process: { exitCode: number } }).process.exitCode = 1;
