// MM-7g2 Т1 (Л4, Л5): кеш ниток у пам'яті. Запуск: node --experimental-strip-types tests/threadCache.test.ts
import { clearThreads, getThread, MAX_MESSAGES, MAX_THREADS, putThread, threadEpoch } from '../src/messenger/threadCache.ts';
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

console.log(`${pass} PASS / ${fail} FAIL`);
if (fail) (globalThis as unknown as { process: { exitCode: number } }).process.exitCode = 1;
