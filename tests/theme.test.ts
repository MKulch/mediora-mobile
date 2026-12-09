// MM-5a Т1 (Л5): токени теми й контраст WCAG AA. Запуск: node --experimental-strip-types tests/theme.test.ts
import { avatarColor, avatarColors, codeFont, fileColors, colors, resolveScheme, type, type Palette } from '../src/theme/tokens.ts';

let pass = 0;
let fail = 0;
function check(name: string, ok: boolean): void {
  if (ok) pass++;
  else { fail++; console.log('FAIL: ' + name); }
}

// WCAG 2.x: відносна яскравість sRGB, (L1 + 0,05) / (L2 + 0,05).
function luminance(hex: string): number {
  const ch = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255)
    .map((c) => (c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4));
  return 0.2126 * ch[0] + 0.7152 * ch[1] + 0.0722 * ch[2];
}
function contrast(a: string, b: string): number {
  const [l1, l2] = [luminance(a), luminance(b)].sort((x, y) => y - x);
  return (l1 + 0.05) / (l2 + 0.05);
}

const keys = (p: Palette) => JSON.stringify(Object.keys(p).sort());
check('light і dark — однаковий набір ключів', keys(colors.light) === keys(colors.dark));
check('набір ключів — 26 токенів', Object.keys(colors.light).length === 26);
// MM-7f (Л6): затемнення під аркушем — з альфою (#rrggbbaa), в обох темах.
for (const scheme of ['light', 'dark'] as const) check(`${scheme}.scrim — #rrggbbaa`, /^#[0-9a-f]{8}$/i.test(colors[scheme].scrim));

type Pair = [keyof Palette, keyof Palette, number];
const PAIRS: Pair[] = [];
for (const fg of ['text', 'textMuted', 'accentText', 'danger', 'success', 'warning'] as const) {
  for (const bg of ['bg', 'surface', 'elevated'] as const) PAIRS.push([fg, bg, 4.5]);
}
PAIRS.push(['onAccent', 'accent', 4.5], ['onAccent', 'accentPressed', 4.5], ['onBadge', 'badge', 4.5], ['googleText', 'googleBg', 4.5]);
for (const bg of ['bg', 'surface', 'elevated'] as const) PAIRS.push(['fieldBorder', bg, 3]);
PAIRS.push(['accent', 'bg', 3], ['accent', 'surface', 3], ['googleBorder', 'googleBg', 3]);
// MM-7c2 (Л4): нитка розмови — текст, час і ім'я на вхідній бульбашці; бульбашка виразна на тлі розмови.
PAIRS.push(['text', 'bubbleIn', 4.5], ['bubbleInMuted', 'bubbleIn', 4.5], ['accentText', 'bubbleIn', 4.5],
  ['bubbleIn', 'chatBg', 1.2], ['accent', 'chatBg', 3], ['textMuted', 'chatBg', 4.5], ['accentText', 'chatBg', 4.5]);
// MM-7e (Л12): перегляд фото — підпис і хрестик на тлі перегляду.
PAIRS.push(['onViewer', 'viewerBg', 4.5]);

for (const scheme of ['light', 'dark'] as const) {
  const p = colors[scheme];
  for (const [k, v] of Object.entries(p)) if (k !== 'scrim') check(`${scheme}.${k} — #rrggbb`, /^#[0-9a-f]{6}$/.test(v));
  for (const [fg, bg, min] of PAIRS) {
    const r = contrast(p[fg], p[bg]);
    check(`${scheme}: ${fg} на ${bg} = ${r.toFixed(2)} ≥ ${min}`, r >= min);
  }
}

check('resolveScheme(system, light)', resolveScheme('system', 'light') === 'light');
check('resolveScheme(system, dark)', resolveScheme('system', 'dark') === 'dark');
check('resolveScheme(system, null)', resolveScheme('system', null) === 'light');
check('resolveScheme(system, undefined)', resolveScheme('system', undefined) === 'light');
check('resolveScheme(light, dark)', resolveScheme('light', 'dark') === 'light');
check('resolveScheme(dark, light)', resolveScheme('dark', 'light') === 'dark');
check('resolveScheme(dark, null)', resolveScheme('dark', null) === 'dark');

const SCALE = {
  title: [28, 34, 'Inter_700Bold'], subtitle: [20, 26, 'Inter_600SemiBold'], body: [16, 22, 'Inter_400Regular'],
  bodyStrong: [16, 22, 'Inter_600SemiBold'], label: [15, 20, 'Inter_600SemiBold'], caption: [13, 18, 'Inter_500Medium'],
};
check('шкала — рівно шість стилів', JSON.stringify(Object.keys(type).sort()) === JSON.stringify(Object.keys(SCALE).sort()));
for (const [name, [size, line, family]] of Object.entries(SCALE)) {
  const t = (type as Record<string, { fontSize: number; lineHeight: number; fontFamily: string; fontWeight: string }>)[name];
  check(`шкала ${name}`, t?.fontSize === size && t.lineHeight === line && t.fontFamily === family
    && t.fontWeight === String(family).slice(6, 9));
}

// MM-7c (Л3): кольори аватарів — 8, білі ініціали ≥ 4,5 : 1; індекс — як у вебі.
check('avatarColors — рівно 8', avatarColors.length === 8);
for (const bg of avatarColors) {
  const r = contrast('#ffffff', bg);
  check(`білі ініціали на ${bg} ≥ 4,5 (є ${r.toFixed(2)})`, r >= 4.5);
}
const AV: [number | null | undefined, number][] = [[0, 0], [9, 1], [-3, 3], [2.7, 2], [NaN, 0], [null, 0], [undefined, 0], [Infinity, 0]];
for (const [k, i] of AV) check(`avatarColor(${k}) → [${i}]`, avatarColor(k) === avatarColors[i]);

// MM-7h (Л2): плитка типу файлу — 10 видів, білий текст ≥ 4,5 : 1 на кожному.
check('fileColors — 10 ключів', Object.keys(fileColors).length === 10);
for (const [k, bg] of Object.entries(fileColors)) {
  const r = contrast('#ffffff', bg);
  check(`fileColors.${k}: білий на ${bg} ≥ 4,5 (є ${r.toFixed(2)})`, r >= 4.5);
}

// MM-7e (Л4): шрифт коду.
check("codeFont('ios') → Menlo", codeFont('ios') === 'Menlo');
check("codeFont('android') → monospace", codeFont('android') === 'monospace');

console.log(`${pass} PASS / ${fail} FAIL`);
if (fail) process.exitCode = 1;
