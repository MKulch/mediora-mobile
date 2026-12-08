// MM-5a Т1-А: значки, заставка й app.json бренду. Запуск: node --experimental-strip-types tests/brandAssets.test.ts
let pass = 0;
let fail = 0;
function check(name: string, ok: boolean): void {
  if (ok) pass++;
  else { fail++; console.log('FAIL: ' + name); }
}

// Без @types/node у проєкті: fs — через process.getBuiltinModule (Node ≥ 22.3).
type Bytes = { length: number; readUInt32BE(o: number): number };
type Fs = { readFileSync(p: URL, enc?: 'utf8'): string & Bytes; existsSync(p: URL): boolean };
const fs = (globalThis as unknown as { process: { getBuiltinModule(n: string): Fs } }).process.getBuiltinModule('node:fs');
const at = (p: string) => new URL('../' + p.replace(/^\.\//, ''), import.meta.url);
const app = JSON.parse(fs.readFileSync(at('app.json'), 'utf8')).expo;
const same = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b);

// (а) app.json
check('name = Mediora', app.name === 'Mediora');
check('userInterfaceStyle = automatic', app.userInterfaceStyle === 'automatic');
check('ios.icon — рівно light, dark, tinted', same(app.ios.icon, {
  light: './assets/icon.png', dark: './assets/ios-icon-dark.png', tinted: './assets/ios-icon-tinted.png',
}));
check('android.adaptiveIcon — рівно чотири ключі', same(app.android.adaptiveIcon, {
  backgroundColor: '#0f1530',
  foregroundImage: './assets/android-icon-foreground.png',
  backgroundImage: './assets/android-icon-background.png',
  monochromeImage: './assets/android-icon-monochrome.png',
}));
const plugins: unknown[] = app.plugins;
const pluginName = (p: unknown) => (Array.isArray(p) ? p[0] : p);
// MM-5c (Л2): четвертим — expo-router (рядком, без опцій); схема адрес — mediora.
// MM-6 (Л2): п'ятим — expo-notifications з опціями; android.googleServicesFile.
// MM-7g (Л12): шостим — expo-image-picker з опціями Л9.
check('plugins — рівно шість: порядок MM-5c Л2 + expo-notifications + expo-image-picker', same(plugins,
  [plugins[0], plugins[1], plugins[2], 'expo-router', plugins[4], plugins[5]]) && same(plugins.map(pluginName),
  ['expo-secure-store', '@react-native-google-signin/google-signin', 'expo-splash-screen', 'expo-router', 'expo-notifications',
    'expo-image-picker']));
check('expo-image-picker — рівно опції MM-7g Л9', same((plugins[5] as unknown[])?.[1], {
  photosPermission: 'Mediora відкриває фото й відео, щоб надіслати їх у розмову.',
  cameraPermission: 'Mediora використовує камеру, щоб зняти фото для розмови.',
  microphonePermission: false,
}));
// MM-7f2 (Л9): + enableBackgroundRemoteNotifications (iOS remote-notification для фонового «прочитано»).
check('expo-notifications — рівно опції MM-6 Л2 + MM-7f2 Л9', same((plugins[4] as unknown[])?.[1], {
  icon: './assets/notification-icon.png', color: '#5e6ad2', defaultChannel: 'default', enableBackgroundRemoteNotifications: true,
}));
check('android.googleServicesFile = ./google-services.json', app.android.googleServicesFile === './google-services.json');
check('scheme = mediora', app.scheme === 'mediora');
check('expo-splash-screen — рівно опції Л4', same((plugins[2] as unknown[])[1], {
  image: './assets/splash-icon.png', imageWidth: 200, backgroundColor: '#0b1022',
  dark: { image: './assets/splash-icon.png', backgroundColor: '#0b1022' },
}));

// (б) кожен шлях до PNG з app.json і кожен вихід скрипта існує; (в) розмір з IHDR
const fromApp: string[] = [];
JSON.stringify(app, (_k, v) => { if (typeof v === 'string' && v.endsWith('.png')) fromApp.push(v); return v; });
check('app.json: шляхи до PNG знайдено', fromApp.length >= 8);
for (const p of fromApp) check('існує ' + p, fs.existsSync(at(p)));

const OUT: [string, number][] = [
  ['assets/icon.png', 1024], ['assets/ios-icon-dark.png', 1024], ['assets/ios-icon-tinted.png', 1024],
  ['assets/android-icon-foreground.png', 1024], ['assets/android-icon-background.png', 1024],
  ['assets/android-icon-monochrome.png', 1024], ['assets/splash-icon.png', 1024],
  ['assets/notification-icon.png', 96], ['assets/favicon.png', 48],
  ['assets/brand/logo-tile.png', 64], ['assets/brand/logo-tile@2x.png', 128], ['assets/brand/logo-tile@3x.png', 192],
  ['assets/brand/google-g.png', 20], ['assets/brand/google-g@2x.png', 40], ['assets/brand/google-g@3x.png', 60],
];
for (const [p, w] of OUT) {
  if (!fs.existsSync(at(p))) { check('існує ' + p, false); continue; }
  const b = fs.readFileSync(at(p));
  check(`${p}: ${w}×${w}`, b.length > 24 && b.readUInt32BE(16) === w && b.readUInt32BE(20) === w);
}

// (г) вектор
const mark = fs.readFileSync(at('assets/brand/mark.svg'), 'utf8');
const mono = fs.readFileSync(at('assets/brand/mark-mono.svg'), 'utf8');
check('mark.svg: viewBox 0 0 100 100', mark.includes('viewBox="0 0 100 100"'));
check('mark-mono.svg: viewBox 0 0 100 100', mono.includes('viewBox="0 0 100 100"'));
check('mark-mono.svg: fill="#fff"', mono.includes('fill="#fff"'));

console.log(`${pass} PASS / ${fail} FAIL`);
if (fail) process.exitCode = 1;
