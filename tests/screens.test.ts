// MM-5b Т1 (Л1, Л3–Л9): тексти й заборони екранів — читає вихідні файли як текст.
// Запуск: node --experimental-strip-types tests/screens.test.ts
let pass = 0;
let fail = 0;
function check(name: string, ok: boolean): void {
  if (ok) pass++;
  else { fail++; console.log('FAIL: ' + name); }
}

// Без @types/node у проєкті: fs — через process.getBuiltinModule (Node ≥ 22.3).
type Fs = { readFileSync(p: URL, enc: 'utf8'): string; readdirSync(p: URL): string[] };
const fs = (globalThis as unknown as { process: { getBuiltinModule(n: string): Fs } }).process.getBuiltinModule('node:fs');
const read = (p: string) => fs.readFileSync(new URL('../' + p, import.meta.url), 'utf8');

const SCREENS = fs.readdirSync(new URL('../src/screens/', import.meta.url)).filter((f) => f.endsWith('.tsx'));
check('екранів — усі три на місці', ['HomeScreen.tsx', 'LoginScreen.tsx', 'UpdateScreen.tsx'].every((f) => SCREENS.includes(f)));
const src: Record<string, string> = {};
for (const f of SCREENS) src[f] = read('src/screens/' + f);
const app = read('App.tsx');

// (а) назва
check('App.tsx: без «Mediora Mobile»', !app.includes('Mediora Mobile'));
// (б) заборони стилів
const BANNED: [string, RegExp][] = [
  ['«Mediora Mobile»', /Mediora Mobile/],
  ['шістнадцятковий колір', /#[0-9a-fA-F]{3}(?:[0-9a-fA-F]{3})?\b/],
  ["'white'", /'white'/],
  ["'black'", /'black'/],
  ['rgb(', /rgba?\(/],
  ['allowFontScaling={false}', /allowFontScaling=\{false\}/],
  ['maxFontSizeMultiplier', /maxFontSizeMultiplier/],
  ['fontWeight', /fontWeight/],
  ['expo-constants', /expo-constants/],
];
for (const f of SCREENS) for (const [name, re] of BANNED) check(`${f}: без ${name}`, !re.test(src[f]));

function has(f: string, list: string[]) {
  for (const s of list) check(`${f}: містить ${s}`, src[f].includes(s));
}

// (в) вхід
const login = 'LoginScreen.tsx';
has(login, [
  '>Mediora<', 'Робочий акаунт Медіори', '>або<', '`Версія ${version}`',
  'Увійти через Google', 'Входимо…', 'Сесію завершено. Увійди знову.', 'Вхід паролем (розробка)',
  '"Пошта"', '"Пароль"', "'Увійти'",
  'accessibilityLiveRegion="polite"', 'announceForAccessibility', 'BackHandler', 'sub.remove()',
  'returnKeyType="next"', 'returnKeyType="go"', 'autoComplete="current-password"', 'autoComplete="email"',
  'secureTextEntry', 'variant="google"', 'accessibilityRole="header"', 'accessible={false}', 'logo-tile.png',
  'maxWidth: 400', 'loginErrorText(',
]);
check(`${login}: «Увійди своїм акаунтом» прибрано`, !src[login].includes('Увійди своїм акаунтом'));
const inputs = (src[login].match(/<TextInput\s/g) ?? []).length;
const labels = (src[login].match(/accessibilityLabel=/g) ?? []).length;
check(`${login}: кожне поле з accessibilityLabel (${inputs}/${labels})`, inputs >= 2 && inputs === labels);
// (г) «Онови застосунок» і головний
const update = 'UpdateScreen.tsx';
has(update, [
  'Онови застосунок</', "'Онови застосунок, щоб продовжити.'", '`Твоя версія — ${currentVersion}, потрібна — ${minVersion} або новіша.`',
  'Встанови нову версію Mediora і відкрий застосунок знову.', 'label="Спробувати ще"', 'variant="secondary" label="Вийти"',
  'accessibilityRole="header"', 'accessible={false}', 'logo-tile.png', 'maxWidth: 400', '<Screen scroll centered>',
]);
const home = 'HomeScreen.tsx';
has(home, [
  'variant="subtitle" accessibilityRole="header"', '{user.email}', 'variant="secondary" label="Вийти"', '__DEV__ && devLine',
  'accessible={false}', 'logo-tile.png', 'maxWidth: 400', '<Screen scroll centered>',
]);
check('App.tsx: версія передається у LoginScreen', /<LoginScreen[\s\S]*?version=\{Constants\.expoConfig\?\.version/.test(app));

console.log(`${pass} PASS / ${fail} FAIL`);
if (fail) (globalThis as unknown as { process: { exitCode: number } }).process.exitCode = 1;
