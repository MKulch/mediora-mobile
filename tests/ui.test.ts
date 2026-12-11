// MM-5d Т1 (Л3, Л5): ініціали аватара і розбір збереженої теми. Запуск: node --experimental-strip-types tests/ui.test.ts
import { parsePreference } from '../src/theme/tokens.ts';
import { initials } from '../src/ui/initials.ts';
import { keyboardPad, revealTarget } from '../src/ui/keyboardCore.ts';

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

// MM-9h (Л6): прокрутка до блоку — нижче видимого, вище видимого, уже видно, вищий за видиме, криві числа.
const R = (top: number, height: number, scrollY: number, viewH: number, margin = 16) => revealTarget({ top, height, scrollY, viewH, margin });
check('revealTarget: нижче видимого → низ блоку + margin − viewH', R(900, 100, 0, 600) === 900 + 100 + 16 - 600);
check('revealTarget: низ трохи нижче (з урахуванням margin)', R(500, 100, 0, 600) === 16);
check('revealTarget: вище видимого → top − margin', R(200, 50, 500, 600) === 184);
check('revealTarget: вище видимого біля нуля → 0', R(5, 50, 300, 600) === 0);
check('revealTarget: уже видно → null', R(100, 50, 0, 600) === null);
check('revealTarget: видно з margin рівно → null', R(16, 568, 0, 600) === null);
check('revealTarget: вищий за видиме → верх блоку', R(1000, 900, 0, 600) === 984);
check('revealTarget: вищий за видиме і вже з верху → null', R(1000, 900, 984, 600) === null);
check('revealTarget: NaN / Infinity → null', R(NaN, 10, 0, 600) === null && R(10, Infinity, 0, 600) === null && R(10, 10, 0, NaN) === null);
check('revealTarget: viewH ≤ 0 → null', R(900, 10, 0, 0) === null && R(900, 10, 0, -5) === null);
check('revealTarget: кривий margin → null', revealTarget({ top: 900, height: 10, scrollY: 0, viewH: 600, margin: NaN }) === null);

console.log(`${pass} PASS / ${fail} FAIL`);
if (fail) (globalThis as unknown as { process: { exitCode: number } }).process.exitCode = 1;
