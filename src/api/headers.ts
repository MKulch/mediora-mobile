// MM-2 (Л4): заголовки запиту до Медіори — чиста функція без react-native / expo.
// Bearer — лише з токеном; Origin і Cookie — ніколи (контракт §5.1: 403 bad_origin,
// 400 mixed_auth). Тест — tests/headers.test.ts.

export type HeaderInput = {
  appVersion: string;
  platform: string;
  token?: string;
  json?: boolean;
};

export function buildHeaders(input: HeaderInput): Record<string, string> {
  const headers: Record<string, string> = {
    Accept: 'application/json',
    'X-App-Version': input.appVersion,
    'X-App-Platform': input.platform,
  };
  if (input.token) headers.Authorization = `Bearer ${input.token}`;
  if (input.json) headers['Content-Type'] = 'application/json';
  return headers;
}

// Retry-After у секундах (§5.1, 429). Дату HTTP не підтримуємо — сервер шле секунди.
export function parseRetryAfter(value: string | null | undefined): number | undefined {
  if (!value) return undefined;
  const n = Number(value.trim());
  return Number.isFinite(n) && n >= 0 ? n : undefined;
}
