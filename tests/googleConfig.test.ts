// MM-4 Т1 (Л2): клієнти Google і плагін app.json. Запуск: node --experimental-strip-types tests/googleConfig.test.ts
import { GOOGLE_CONFIG, GOOGLE_IOS_CLIENT_ID, GOOGLE_WEB_CLIENT_ID } from '../src/auth/googleConfig.ts';

let pass = 0;
let fail = 0;
function check(name: string, ok: boolean): void {
  if (ok) pass++;
  else { fail++; console.log('FAIL: ' + name); }
}

const ID = /^902456577640-[a-z0-9]+\.apps\.googleusercontent\.com$/;
check('вебклієнт — вигляд ідентифікатора', ID.test(GOOGLE_WEB_CLIENT_ID));
check('iOS-клієнт — вигляд ідентифікатора', ID.test(GOOGLE_IOS_CLIENT_ID));
check('вебклієнт ≠ iOS-клієнт', (GOOGLE_WEB_CLIENT_ID as string) !== GOOGLE_IOS_CLIENT_ID);
check('configure: лише webClientId і iosClientId', JSON.stringify(Object.keys(GOOGLE_CONFIG).sort()) === '["iosClientId","webClientId"]');
check('configure: webClientId = вебклієнт', GOOGLE_CONFIG.webClientId === GOOGLE_WEB_CLIENT_ID && GOOGLE_CONFIG.iosClientId === GOOGLE_IOS_CLIENT_ID);

// Без @types/node у проєкті: fs — через process.getBuiltinModule (Node ≥ 22.3).
type Fs = { readFileSync(p: URL, enc: 'utf8'): string };
const fs = (globalThis as unknown as { process: { getBuiltinModule(n: string): Fs } }).process.getBuiltinModule('node:fs');
const app = JSON.parse(fs.readFileSync(new URL('../app.json', import.meta.url), 'utf8'));
const plugins: unknown[] = app.expo.plugins;
const LIB = '@react-native-google-signin/google-signin';
const entries = plugins.filter((p) => p === LIB || (Array.isArray(p) && p[0] === LIB));
check('app.json: рівно один запис бібліотеки', entries.length === 1);
check('app.json: expo-secure-store лишився', plugins.includes('expo-secure-store'));
const opts = Array.isArray(entries[0]) ? (entries[0][1] as { iosUrlScheme?: string }) : undefined;
const expected = 'com.googleusercontent.apps.' + GOOGLE_IOS_CLIENT_ID.replace(/\.apps\.googleusercontent\.com$/, '');
check('app.json: iosUrlScheme з iOS-клієнта', opts?.iosUrlScheme === expected);

console.log(`${pass} PASS / ${fail} FAIL`);
if (fail) process.exitCode = 1;
