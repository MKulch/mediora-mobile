// MM-7c Т1 (Л4): джерело картинки — токен лише на адреси Медіори. Запуск: node --experimental-strip-types tests/media.test.ts
import { authHeaders, imageSource } from '../src/media/imageSource.ts';

let pass = 0;
let fail = 0;
function check(name: string, ok: boolean): void {
  if (ok) pass++;
  else { fail++; console.log('FAIL: ' + name); }
}
const eq = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b);

const BASE = 'http://192.168.0.5:8081/__mediora';
const AUTH = authHeaders('tok', '1.2.3', 'android');

// Google — лише адреса, без заголовків навіть з auth.
const g = imageSource('https://lh3.googleusercontent.com/a/x', BASE, AUTH);
check('https://lh3… → лише uri', eq(g, { uri: 'https://lh3.googleusercontent.com/a/x' }));
check('https://lh3… → без headers', g !== null && !('headers' in g));
check('https://lh3… без base і auth → лише uri', eq(imageSource('https://lh3.x/y', null, null), { uri: 'https://lh3.x/y' }));

// Медіора — base + url і заголовки.
const rel = '/api/mediora/attachments/5/download?inline=1';
const m = imageSource(rel, BASE, AUTH);
check('Медіора: uri = base + url', m?.uri === BASE + rel);
check('Медіора: headers = auth', eq(m?.headers, AUTH));
check('Медіора без base → null', imageSource(rel, null, AUTH) === null);
check('Медіора без auth → null', imageSource(rel, BASE, null) === null);

// Решта — null.
for (const u of ['http://x', 'http://x/api/mediora/attachments/5/download', '/other/path', '', null, undefined]) {
  check(`imageSource(${JSON.stringify(u) ?? 'undefined'}) → null`, imageSource(u, BASE, AUTH) === null);
}

// Заголовки — рівно три.
check('authHeaders — рівно три ключі', eq(Object.keys(AUTH).sort(), ['Authorization', 'X-App-Platform', 'X-App-Version']));
check('authHeaders: Bearer', AUTH.Authorization === 'Bearer tok');
check('authHeaders: версія й платформа', AUTH['X-App-Version'] === '1.2.3' && AUTH['X-App-Platform'] === 'android');

console.log(`${pass} PASS / ${fail} FAIL`);
if (fail) (globalThis as unknown as { process: { exitCode: number } }).process.exitCode = 1;
