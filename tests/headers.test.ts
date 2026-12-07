// MM-2 Т1: заголовки (Л4). Запуск: node --experimental-strip-types tests/headers.test.ts
import appJson from '../app.json' with { type: 'json' };

import { appPlatform, buildHeaders, parseErrorBody, parseRetryAfter } from '../src/api/headers.ts';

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

// MM-3 Т1: платформа (Л1), версія з app.json, тіло помилки (Л2)
check('appPlatform ios', appPlatform('ios') === 'ios');
check('appPlatform android', appPlatform('android') === 'android');
check('appPlatform web → null', appPlatform('web') === null);
check('appPlatform порожньо → null', appPlatform('') === null);

const appExpo = (appJson as { expo?: { version?: unknown } }).expo;
const ver = appExpo?.version;
check('app.json expo.version — x.y.z (0–9999)', typeof ver === 'string' && /^\d{1,4}\.\d{1,4}\.\d{1,4}$/.test(ver));

const b426 = parseErrorBody(426, { error: 'app_update_required', message: 'Онови застосунок, щоб продовжити.', min_version: '1.2.0' });
check('426: code', b426.code === 'app_update_required');
check('426: message', b426.message === 'Онови застосунок, щоб продовжити.');
check('426: minVersion', b426.minVersion === '1.2.0');
check('без min_version — minVersion немає', parseErrorBody(426, { error: 'app_update_required' }).minVersion === undefined);
check('min_version нерядок — minVersion немає', parseErrorBody(426, { error: 'app_update_required', min_version: 120 }).minVersion === undefined);
check('min_version null — minVersion немає', parseErrorBody(426, { error: 'x', min_version: null }).minVersion === undefined);
check('тіло не JSON — http_<status>', parseErrorBody(502, null).code === 'http_502');
check('400 bad_app_version', parseErrorBody(400, { error: 'bad_app_version' }).code === 'bad_app_version');

console.log(`${pass} PASS / ${fail} FAIL`);
if (fail) process.exitCode = 1;
