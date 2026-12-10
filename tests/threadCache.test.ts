// MM-7g2 Т1 (Л4, Л5): кеш ниток у пам'яті. Запуск: node --experimental-strip-types tests/threadCache.test.ts
import {
  clearThreads, getShared, getThread, MAX_MESSAGES, MAX_SHARED, MAX_THREADS, putShared, putThread, threadEpoch,
} from '../src/messenger/threadCache.ts';
import type { Message } from '../src/messenger/threadCore.ts';

let pass = 0;
let fail = 0;
function check(name: string, ok: boolean): void {
  if (ok) pass++;
  else { fail++; console.log('FAIL: ' + name); }
}
const msgs = (from: number, to: number) => {
  const out: Message[] = [];
  for (let i = from; i <= to; i++) out.push({ id: i } as Message);
  return out;
};

check('межі: 10 розмов, 50 повідомлень', MAX_THREADS === 10 && MAX_MESSAGES === 50);
check('порожньо → null', getThread(1) === null);
putThread(1, { messages: msgs(1, 3), lastReadId: 2, hasMore: false });
const t1 = getThread(1);
check('get після put', t1 !== null && t1.messages.map((m) => m.id).join() === '1,2,3' && t1.lastReadId === 2 && t1.hasMore === false);
// 11-та розмова витісняє найдавніше використану; get оновлює давність.
clearThreads();
for (let i = 1; i <= 10; i++) putThread(i, { messages: msgs(i, i), lastReadId: null, hasMore: false });
getThread(1);
putThread(11, { messages: msgs(11, 11), lastReadId: null, hasMore: false });
check('11-та: витіснено найдавніше використану (2)', getThread(2) === null);
check('11-та: 1 лишилась (get оновив давність)', getThread(1) !== null);
check('11-та: 11 і 3–10 на місці', [3, 4, 5, 6, 7, 8, 9, 10, 11].every((i) => getThread(i) !== null));
// Понад 50 — лишаються 50 найновіших, hasMore = true.
putThread(20, { messages: msgs(1, 70).reverse(), lastReadId: 70, hasMore: false });
const t20 = getThread(20);
check('понад 50: 50 найновіших', t20 !== null && t20.messages.length === 50 && t20.messages[0].id === 21 && t20.messages[49].id === 70);
check('понад 50: hasMore = true', t20?.hasMore === true);
putThread(21, { messages: msgs(1, 50), lastReadId: null, hasMore: true });
check('рівно 50: усі, hasMore як був', getThread(21)?.messages.length === 50 && getThread(21)?.hasMore === true);
const input = msgs(1, 60);
putThread(22, { messages: input, lastReadId: null, hasMore: false });
check('вхідний масив не змінено', input.length === 60 && input[0].id === 1);
// clearThreads → порожньо, epoch росте.
const ep = threadEpoch();
clearThreads();
check('clearThreads → порожньо', [1, 3, 11, 20, 21, 22].every((i) => getThread(i) === null));
check('clearThreads → epoch + 1', threadEpoch() === ep + 1);

// MM-8c (Л6): пари «Медіа · Файли · Посилання» — до 20, найдавніше використана — геть; get оновлює давність; вихід чистить.
const sk = (i: number) => `7\nlinks\nq${i}`;
check('межа пар: 20', MAX_SHARED === 20);
check('пари: порожньо → null', getShared(sk(1)) === null);
for (let i = 1; i <= 20; i++) putShared(sk(i), { n: i });
check('пари: 20 — усі на місці', [1, 10, 20].every((i) => getShared<{ n: number }>(sk(i))?.n === i));
// Після get: 1, 10, 20 — найсвіжіші; найдавніша — 2.
putShared(sk(21), { n: 21 });
check('пари: 21-ша витісняє найдавніше використану (2)', getShared(sk(2)) === null);
check('пари: get оновив давність (1 лишилась)', getShared<{ n: number }>(sk(1))?.n === 1);
check('пари: 21-ша на місці', getShared<{ n: number }>(sk(21))?.n === 21);
putShared(sk(22), { n: 22 });
check('пари: наступна витісняє 3', getShared(sk(3)) === null && getShared<{ n: number }>(sk(4))?.n === 4);
putShared(sk(5), { n: 55 });
check('пари: put того самого ключа — заміна', getShared<{ n: number }>(sk(5))?.n === 55);
putThread(30, { messages: msgs(1, 2), lastReadId: null, hasMore: false });
clearThreads();
check('clearThreads → пари теж порожні', [1, 4, 5, 21, 22].every((i) => getShared(sk(i)) === null) && getThread(30) === null);

console.log(`${pass} PASS / ${fail} FAIL`);
if (fail) (globalThis as unknown as { process: { exitCode: number } }).process.exitCode = 1;
