// MM-5a (Л5): токени теми — чистий модуль без RN / expo (тест: tests/theme.test.ts).
// Палітра — токени вебу Медіори з поправками на контраст WCAG AA (Р31).
import type { FileKind } from '../messenger/richText.ts';

export type Scheme = 'light' | 'dark';
export type SchemePreference = 'system' | Scheme;

const light = {
  bg: '#f3f4f7',
  surface: '#ffffff',
  elevated: '#ffffff',
  border: '#e3e5ea',
  fieldBorder: '#80858e',
  text: '#0c0d0e',
  textMuted: '#6b7078',
  accent: '#5e6ad2',
  accentPressed: '#4d59c4',
  accentText: '#4d59c4',
  onAccent: '#ffffff',
  bubbleOther: '#eef0f5',
  // MM-7c2 (Л3): нитка розмови — тло й вхідні бульбашки з виразним контрастом.
  chatBg: '#ffffff',
  bubbleIn: '#e6e9ef',
  bubbleInMuted: '#5a5f67',
  badge: '#d93535',
  onBadge: '#ffffff',
  success: '#24774f',
  warning: '#8a6508',
  danger: '#c62f2f',
  googleBg: '#ffffff',
  googleBorder: '#747775',
  googleText: '#1f1f1f',
  // MM-7e (Л9): перегляд фото на весь екран — в обох темах темний.
  viewerBg: '#000000',
  onViewer: '#ffffff',
  // MM-7f (Л6): затемнення під аркушем знизу (з альфою).
  scrim: '#0c0d0e99',
};

export type ColorName = keyof typeof light;
export type Palette = Record<ColorName, string>;

const dark: Palette = {
  bg: '#08090a',
  surface: '#0f1011',
  elevated: '#16181a',
  border: '#1f2123',
  fieldBorder: '#686d75',
  text: '#f7f8f8',
  textMuted: '#8a8f98',
  accent: '#5e6ad2',
  accentPressed: '#4d59c4',
  accentText: '#9aa3f5',
  onAccent: '#ffffff',
  bubbleOther: '#1d2022',
  chatBg: '#0f1011',
  bubbleIn: '#2a2e34',
  bubbleInMuted: '#a3a8b0',
  badge: '#d93535',
  onBadge: '#ffffff',
  success: '#4cb782',
  warning: '#f2c94c',
  danger: '#eb5757',
  googleBg: '#131314',
  googleBorder: '#8e918f',
  googleText: '#e3e3e3',
  viewerBg: '#000000',
  onViewer: '#ffffff',
  scrim: '#00000099',
};

export const colors: Record<Scheme, Palette> = { light, dark };

export const fontFamily = {
  regular: 'Inter_400Regular',
  medium: 'Inter_500Medium',
  semiBold: 'Inter_600SemiBold',
  bold: 'Inter_700Bold',
} as const;

export type FontWeight = '400' | '500' | '600' | '700';
export type TypeStyle = { fontSize: number; lineHeight: number; fontWeight: FontWeight; fontFamily: string };

// fontWeight — лише для системного шрифту, коли Inter не завантажився (AppText не ставить обидва).
export const type = {
  title: { fontSize: 28, lineHeight: 34, fontWeight: '700', fontFamily: fontFamily.bold },
  subtitle: { fontSize: 20, lineHeight: 26, fontWeight: '600', fontFamily: fontFamily.semiBold },
  body: { fontSize: 16, lineHeight: 22, fontWeight: '400', fontFamily: fontFamily.regular },
  bodyStrong: { fontSize: 16, lineHeight: 22, fontWeight: '600', fontFamily: fontFamily.semiBold },
  label: { fontSize: 15, lineHeight: 20, fontWeight: '600', fontFamily: fontFamily.semiBold },
  caption: { fontSize: 13, lineHeight: 18, fontWeight: '500', fontFamily: fontFamily.medium },
} satisfies Record<string, TypeStyle>;

export type TypeVariant = keyof typeof type;

export const space = { xs: 4, sm: 8, md: 12, lg: 16, xl: 24, xxl: 32 } as const;
export const radius = { sm: 8, md: 12, lg: 20 } as const;
export const minTouch = 48;

// MM-7e (Л4): моноширинний шрифт коду — системний.
export function codeFont(os: string): string {
  return os === 'ios' ? 'Menlo' : 'monospace';
}

// MM-7c (Л3): аватари без фото — тони вебу Медіори (той самий індекс), темніші для білих ініціалів ≥ 4,5 : 1;
// однакові у світлій і темній темі.
export const avatarColors = ['#4f46e5', '#0369a1', '#047857', '#b45309', '#dc2626', '#be185d', '#7c3aed', '#0f766e'] as const;

export function avatarColor(key: number | null | undefined): string {
  if (typeof key !== 'number' || !Number.isFinite(key)) return avatarColors[0];
  return avatarColors[Math.abs(Math.trunc(key)) % avatarColors.length];
}

// MM-7h (Л2): плитка типу файлу — сталі кольори поза палітрою (як avatarColors), однакові в обох темах; білий ≥ 4,5 : 1.
export const fileColors: Record<FileKind, string> = {
  pdf: '#c62f2f', word: '#2b579a', excel: '#1d6f42', slides: '#c43e1c', archive: '#8a6508',
  audio: '#7c3aed', video: '#0369a1', image: '#047857', text: '#5f6672', other: '#5f6672',
};

// MM-5d (Л3): збережений вибір теми — лише відомі значення, решта (зіпсоване, старе) → 'system'.
export function parsePreference(raw: unknown): SchemePreference {
  return raw === 'system' || raw === 'light' || raw === 'dark' ? raw : 'system';
}

export function resolveScheme(preference: SchemePreference, system: Scheme | null | undefined): Scheme {
  if (preference !== 'system') return preference;
  return system === 'dark' ? 'dark' : 'light';
}
