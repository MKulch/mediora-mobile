// MM-5d Т1 (Л3, Л5): ініціали аватара і розбір збереженої теми. Запуск: node --experimental-strip-types tests/ui.test.ts
import { parsePreference } from '../src/theme/tokens.ts';
import { initials } from '../src/ui/initials.ts';
import { keyboardPad } from '../src/ui/keyboardCore.ts';

let pass = 0;
let fail = 0;
function check(name: string, ok: boolean): void {
  if (ok) pass++;
  else { fail++; console.log('FAIL: ' + name); }
}

const INITIALS: [string, string][] = [
  ['Михайло Кульчицький', 'МК'],
  [' олена  коваль ', 'ОК'],
  ['Sofi', 'S'],
  ['Анна Марія Петренко', 'АМ'],
  ['', '?'],
  ['   ', '?'],
  // MM-7c (Л5): слова без літер і цифр не рахуються; знак слова — перша літера чи цифра.
  ['HR - Дирекція', 'HД'],
  ['(Тест) Клієнт', 'ТК'],
  ['- -', '?'],
];
for (const [name, want] of INITIALS) {
  const got = initials(name);
  check(`initials(${JSON.stringify(name)}) = ${want} (є ${got})`, got === want);
}

for (const p of ['system', 'light', 'dark'] as const) check(`parsePreference('${p}') як є`, parsePreference(p) === p);
for (const raw of ['Dark', null, undefined, 1, {}] as unknown[]) {
  check(`parsePreference(${JSON.stringify(raw) ?? 'undefined'}) → 'system'`, parsePreference(raw) === 'system');
}

// MM-9c (Л2): відступ під клавіатуру — Android додає нижню системну смугу, iOS — як є.
check('keyboardPad android 300 + 24 → 324', keyboardPad('android', 300, 24) === 324);
check('keyboardPad ios 300 + 34 → 300', keyboardPad('ios', 300, 34) === 300);
check('keyboardPad android 0 → 0', keyboardPad('android', 0, 24) === 0);
check('keyboardPad NaN → 0', keyboardPad('android', NaN, 24) === 0 && keyboardPad('ios', NaN, 0) === 0);
check('keyboardPad: відʼємна нижня зона → без неї', keyboardPad('android', 300, -10) === 300);
check('keyboardPad: відʼємна висота → 0', keyboardPad('android', -5, 24) === 0);

console.log(`${pass} PASS / ${fail} FAIL`);
if (fail) (globalThis as unknown as { process: { exitCode: number } }).process.exitCode = 1;
