// MM-2 (Л4): заголовки запиту до Медіори — чисті функції без react-native / expo.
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

// MM-3 (Л1): платформа — одне джерело для X-App-Platform і platform тіла входу (§5.7).
export type AppPlatform = 'ios' | 'android';

export function appPlatform(os: string): AppPlatform | null {
  return os === 'ios' || os === 'android' ? os : null;
}

// MM-3 (Л2): тіло відповіді-помилки → код, message, min_version (426, §5.7).
export type ErrorBody = { code: string; message?: string; minVersion?: string };

export function parseErrorBody(status: number, data: unknown): ErrorBody {
  const obj = (data && typeof data === 'object' ? data : {}) as {
    error?: unknown; message?: unknown; min_version?: unknown;
  };
  return {
    code: typeof obj.error === 'string' ? obj.error : `http_${status}`,
    message: typeof obj.message === 'string' ? obj.message : undefined,
    minVersion: typeof obj.min_version === 'string' ? obj.min_version : undefined,
  };
}

// Retry-After у секундах (§5.1, 429). Дату HTTP не підтримуємо — сервер шле секунди.
export function parseRetryAfter(value: string | null | undefined): number | undefined {
  if (!value) return undefined;
  const n = Number(value.trim());
  return Number.isFinite(n) && n >= 0 ? n : undefined;
}
