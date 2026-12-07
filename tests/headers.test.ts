// MM-2 Т1: заголовки (Л4). Запуск: node --experimental-strip-types tests/headers.test.ts
import { buildHeaders, parseRetryAfter } from '../src/api/headers.ts';

let pass = 0;
let fail = 0;
function check(name: string, ok: boolean): void {
  if (ok) pass++;
  else { fail++; console.log('FAIL: ' + name); }
}
const lower = (h: Record<string, string>) => Object.keys(h).map((k) => k.toLowerCase());

const base = { appVersion: '1.0.0', platform: 'android' };
const noToken = buildHeaders(base);
check('без токена — Authorization немає', !lower(noToken).includes('authorization'));
check('без токена — Accept json', noToken.Accept === 'application/json');
check('версія і платформа', noToken['X-App-Version'] === '1.0.0' && noToken['X-App-Platform'] === 'android');
check('порожній токен — Authorization немає', !lower(buildHeaders({ ...base, token: '' })).includes('authorization'));

const withToken = buildHeaders({ ...base, token: 't123', json: true });
check('з токеном — Bearer <t>', withToken.Authorization === 'Bearer t123');
check('json — Content-Type', withToken['Content-Type'] === 'application/json');
check('без json — Content-Type немає', !lower(buildHeaders(base)).includes('content-type'));

for (const [label, h] of [['без токена', noToken], ['з токеном', withToken]] as const) {
  check(`${label} — Origin ніколи`, !lower(h).includes('origin'));
  check(`${label} — Cookie ніколи`, !lower(h).includes('cookie'));
}

check('Retry-After 120 → 120', parseRetryAfter('120') === 120);
check('Retry-After з пробілами', parseRetryAfter(' 30 ') === 30);
check('Retry-After відсутній', parseRetryAfter(null) === undefined);
check('Retry-After не число', parseRetryAfter('abc') === undefined);

console.log(`${pass} PASS / ${fail} FAIL`);
if (fail) process.exitCode = 1;
