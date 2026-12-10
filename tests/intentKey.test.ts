// MM-9e Т1 (Л2, Л14): ключ наміру й тихий повтор створень. Запуск: node --experimental-strip-types tests/intentKey.test.ts
import { AUTO_RETRIES, RETRY_PAUSE_MS, intentFor, keyOutcome, retryWait, retryable } from '../src/tasks/intentKey.ts';
import * as send from '../src/messenger/sendCore.ts';

let pass = 0;
let fail = 0;
function check(name: string, ok: boolean): void {
  if (ok) pass++;
  else { fail++; console.log('FAIL: ' + name); }
}

// intentFor — підставний генератор.
let n = 0;
const mk = () => 'k' + ++n;
const a = intentFor(null, 'items:7:3', 'Купити папір', mk);
check('intentFor: prev null → новий ключ', a.key === 'k1' && a.target === 'items:7:3' && a.sig === 'Купити папір');
const a2 = intentFor(a, 'items:7:3', 'Купити папір', mk);
check('intentFor: той самий target + sig → той самий ключ', a2 === a && a2.key === 'k1' && n === 1);
const b = intentFor(a, 'items:7:3', 'Купити фарбу', mk);
check('intentFor: інший sig → новий ключ', b.key === 'k2' && b.sig === 'Купити фарбу');
const c = intentFor(b, 'items:7:4', 'Купити фарбу', mk);
check('intentFor: інша ціль → новий ключ', c.key === 'k3' && c.target === 'items:7:4');
check('intentFor: порожня назва — теж намір (той самий)', intentFor(intentFor(null, 'checklists:7', '', mk), 'checklists:7', '', mk).key === 'k4');
const u = intentFor(null, 'files:7', 'file:///a\nfile:///b');
check('intentFor: типово — UUID v4 з sendCore', /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/.test(u.key));
check('intentFor: два нові наміри — різні ключі', intentFor(null, 'files:7', 'x').key !== intentFor(null, 'files:7', 'x').key);

// retryable
check('retryable: 0 / network → так', retryable({ code: 'network', status: 0 }));
check('retryable: null / network → так', retryable({ code: 'network', status: null }));
check('retryable: 0 / no_server → ні', !retryable({ code: 'no_server', status: 0 }));
for (const st of [500, 502, 503]) check(`retryable: ${st} → так`, retryable({ code: 'http_' + st, status: st }));
for (const st of [400, 401, 403, 404, 409, 413, 422]) check(`retryable: ${st} → ні`, !retryable({ code: 'x', status: st }));
check('retryable: 409 client_key_conflict → ні', !retryable({ code: 'client_key_conflict', status: 409 }));

// keyOutcome
check('keyOutcome: client_key_conflict → conflict', keyOutcome('client_key_conflict', 409) === 'conflict');
check('keyOutcome: обрив → retry', keyOutcome('network', 0) === 'retry');
check('keyOutcome: 503 → retry', keyOutcome('http_503', 503) === 'retry');
check('keyOutcome: 400 bad_checklist_title → fail', keyOutcome('bad_checklist_title', 400) === 'fail');
check('keyOutcome: 400 bad_client_key → fail', keyOutcome('bad_client_key', 400) === 'fail');
check('keyOutcome: 403 → fail', keyOutcome('forbidden', 403) === 'fail');
check('keyOutcome: 2xx без коду → ok', keyOutcome(null, 200) === 'ok');

// Повтори й пауза.
check('AUTO_RETRIES = 2', AUTO_RETRIES === 2);
check('пауза — retryWait і RETRY_PAUSE_MS з sendCore', retryWait === send.retryWait && RETRY_PAUSE_MS === send.RETRY_PAUSE_MS);
check('пауза ≥ 2000 мс', RETRY_PAUSE_MS >= 2000 && retryWait(1000, 1000) >= 2000);
check('пауза — лише залишок до 2 с', retryWait(1000, 2500) === 500 && retryWait(1000, 4000) === 0);

console.log(`${pass} PASS / ${fail} FAIL`);
if (fail) (globalThis as unknown as { process: { exitCode: number } }).process.exitCode = 1;
