// MM-7c (Л4): джерело картинки — чистий модуль без RN / expo (тест: tests/media.test.ts).
// Токен — лише на адреси Медіори (`/api/mediora/…` через base); зовнішні https (Google) — без заголовків;
// усе інше — не показуємо.

export type ImageSource = { uri: string; headers?: Record<string, string> };

export function imageSource(
  url: string | null | undefined,
  base: string | null,
  auth: Record<string, string> | null,
): ImageSource | null {
  if (!url) return null;
  if (url.startsWith('https://')) return { uri: url };
  if (url.startsWith('/api/mediora/') && base && auth) return { uri: base + url, headers: auth };
  return null;
}

export function authHeaders(token: string, appVersion: string, platform: string): Record<string, string> {
  return {
    Authorization: 'Bearer ' + token,
    'X-App-Version': appVersion,
    'X-App-Platform': platform,
  };
}
