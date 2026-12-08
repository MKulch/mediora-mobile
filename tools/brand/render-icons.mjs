// MM-5a: усі PNG бренду — з векторних джерел assets/brand/*.svg (Р28). Запуск: npm run brand:icons.
// Детерміновано: той самий SVG дає ті самі байти; перевірки прозорості — тут же, збій = код 1.
import { readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { Resvg } from '@resvg/resvg-js';

const root = join(dirname(fileURLToPath(import.meta.url)), '..', '..');
const inner = (file) => readFileSync(join(root, 'assets/brand', file), 'utf8')
  .replace(/^[\s\S]*?<svg[^>]*>/, '').replace(/<\/svg>\s*$/, '');
const MARK = inner('mark.svg');
// fill="#fff" живе на корені mark-mono.svg — переносимо його на групу.
const MONO = `<g fill="#fff">${inner('mark-mono.svg')}</g>`;
// Знак Google для кнопки входу (правила бренду Google: кольоровий «G» без змін).
const GOOGLE_G = '<path fill="#EA4335" d="M24 9.5c3.54 0 6.71 1.22 9.21 3.6l6.85-6.85C35.9 2.38 30.47 0 24 0 14.62 0 6.51 5.38 2.56 13.22l7.98 6.19C12.43 13.72 17.74 9.5 24 9.5z"/>'
  + '<path fill="#4285F4" d="M46.98 24.55c0-1.57-.15-3.09-.38-4.55H24v9.02h12.94c-.58 2.96-2.26 5.48-4.78 7.18l7.73 6c4.51-4.18 7.09-10.36 7.09-17.65z"/>'
  + '<path fill="#FBBC05" d="M10.53 28.59c-.48-1.45-.76-2.99-.76-4.59s.27-3.14.76-4.59l-7.98-6.19C.92 16.46 0 20.12 0 24c0 3.88.92 7.54 2.56 10.78l7.97-6.19z"/>'
  + '<path fill="#34A853" d="M24 48c6.48 0 11.93-2.13 15.89-5.81l-7.73-6c-2.15 1.45-4.92 2.3-8.16 2.3-6.26 0-11.57-4.22-13.47-9.91l-7.98 6.19C6.51 42.62 14.62 48 24 48z"/>';

// Плитка Б «Нічна плитка»: радіальне світло зверху (#26357a) у нічний синій (#0b1022).
const tile = (w) => `<defs><radialGradient id="tileLight" gradientUnits="userSpaceOnUse" cx="${w / 2}" cy="${w * 0.3}" r="${(w * 0.861).toFixed(2)}">`
  + '<stop offset="0" stop-color="#26357a"/><stop offset=".72" stop-color="#0b1022"/><stop offset="1" stop-color="#0b1022"/></radialGradient></defs>'
  + `<rect width="${w}" height="${w}" fill="url(#tileLight)"/>`;
// Знак (viewBox 100) по центру, шириною frac від полотна.
const place = (body, w, frac) => {
  const s = (w * frac) / 100;
  const o = (w - 100 * s) / 2;
  return `<g transform="translate(${o.toFixed(3)} ${o.toFixed(3)}) scale(${s.toFixed(5)})">${body}</g>`;
};
const svg = (w, body, view = w) => `<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${w}" viewBox="0 0 ${view} ${view}">${body}</svg>`;

// alpha: 'opaque' — жодного прозорого пікселя; 'corners' — кути прозорі (знак на прозорому тлі);
// 'white' — у знаку є білі пікселі (одноколірні варіанти не мають вийти чорними).
const JOBS = [
  ['assets/icon.png', 1024, () => svg(1024, tile(1024) + place(MARK, 1024, 0.62)), 'opaque'],
  ['assets/ios-icon-dark.png', 1024, () => svg(1024, place(MARK, 1024, 0.62)), 'corners'],
  // prebuild Expo кладе tinted на білий фон — тому чорне тло тут (Apple: відтінки сірого на чорному).
  ['assets/ios-icon-tinted.png', 1024, () => svg(1024, '<rect width="1024" height="1024" fill="#000"/>' + place(MONO, 1024, 0.62)), 'opaque', 'white'],
  ['assets/android-icon-foreground.png', 1024, () => svg(1024, place(MARK, 1024, 0.42)), 'corners'],
  ['assets/android-icon-background.png', 1024, () => svg(1024, tile(1024)), 'opaque'],
  ['assets/android-icon-monochrome.png', 1024, () => svg(1024, place(MONO, 1024, 0.42)), 'corners', 'white'],
  ['assets/splash-icon.png', 1024, () => svg(1024, place(MARK, 1024, 0.62)), 'corners'],
  ['assets/notification-icon.png', 96, () => svg(96, place(MONO, 96, 0.88)), 'corners', 'white'],
  ['assets/favicon.png', 48, () => svg(48, tile(48) + place(MARK, 48, 0.62)), 'opaque'],
  ...[1, 2, 3].map((k) => [`assets/brand/logo-tile${k === 1 ? '' : `@${k}x`}.png`, 64 * k,
    () => svg(64 * k, `<clipPath id="r"><rect width="64" height="64" rx="14.32"/></clipPath><g clip-path="url(#r)">${tile(64)}${place(MARK, 64, 0.62)}</g>`, 64), 'corners']),
  ...[1, 2, 3].map((k) => [`assets/brand/google-g${k === 1 ? '' : `@${k}x`}.png`, 20 * k,
    () => svg(20 * k, GOOGLE_G, 48), 'corners']),
];

let failed = 0;
for (const [out, w, make, alpha, tone] of JOBS) {
  const img = new Resvg(make(), { fitTo: { mode: 'width', value: w }, font: { loadSystemFonts: false } }).render();
  const px = img.pixels;
  let transparent = 0;
  let white = 0;
  for (let i = 3; i < px.length; i += 4) {
    if (px[i] < 255) transparent++;
    if (px[i] > 0 && px[i - 3] > 200 && px[i - 2] > 200 && px[i - 1] > 200) white++;
  }
  const corner = [0, w - 1, (w - 1) * w, w * w - 1].map((p) => px[p * 4 + 3]);
  const ok = img.width === w && img.height === w
    && (alpha === 'opaque' ? transparent === 0 : corner.every((a) => a === 0))
    && (tone !== 'white' || white > 0);
  if (!ok) failed++;
  writeFileSync(join(root, out), img.asPng());
  console.log(`${ok ? 'PASS' : 'FAIL'} ${out} ${img.width}x${img.height} ${alpha} transparent=${transparent} corners=${corner.join(',')} white=${white}`);
}
console.log(failed ? `${failed} FAIL` : `${JOBS.length} PASS / 0 FAIL`);
process.exit(failed ? 1 : 0);
