// MM-1 (Л4): транспорт API Медіори. Адреса — лише в режимі розробки: Metro,
// з якого завантажено бандл, + /__mediora (проксі на дев Медіори, metro.config.js).
// Поза режимом розробки адреса не задана — помилка no_server.
// ⛔ Origin і cookie: credentials 'omit', заголовки — лише з buildHeaders (MM-2, headers.ts).
import Constants from 'expo-constants';
import { Platform } from 'react-native';

import { buildHeaders, parseRetryAfter } from './headers';

export class ApiError extends Error {
  readonly code: string;
  readonly status: number;
  readonly retryAfter?: number;

  constructor(code: string, status: number, message?: string, retryAfter?: number) {
    super(message ?? code);
    this.name = 'ApiError';
    this.code = code;
    this.status = status;
    this.retryAfter = retryAfter;
  }
}

export type RequestOptions = {
  method?: string;
  body?: unknown;
  token?: string;
};

// MM-2: адреса Metro — лише з hostUri (без deep import внутрішнього модуля RN).
function devOrigin(): string | null {
  const host = Constants.expoConfig?.hostUri?.split('/')[0];
  if (!host) return null;
  return (/:\d+$/.test(host) ? 'http://' : 'https://') + host;
}

export function apiBaseUrl(): string | null {
  if (!__DEV__) return null;
  const origin = devOrigin();
  return origin ? origin.replace(/\/+$/, '') + '/__mediora' : null;
}

function appVersion(): string {
  return Constants.expoConfig?.version ?? '0.0.0';
}

export async function request<T = unknown>(path: string, opts: RequestOptions = {}): Promise<T> {
  const base = apiBaseUrl();
  if (!base) throw new ApiError('no_server', 0);

  const body = opts.body !== undefined ? JSON.stringify(opts.body) : undefined;
  const headers = buildHeaders({
    appVersion: appVersion(),
    platform: Platform.OS,
    token: opts.token,
    json: body !== undefined,
  });

  let res: Response;
  try {
    res = await fetch(base + path, {
      method: opts.method ?? (body !== undefined ? 'POST' : 'GET'),
      headers,
      body,
      credentials: 'omit',
    });
  } catch {
    throw new ApiError('network', 0);
  }

  const text = await res.text().catch(() => '');
  let data: unknown = null;
  if (text) {
    try { data = JSON.parse(text); } catch { data = null; }
  }
  if (!res.ok) {
    const obj = (data && typeof data === 'object' ? data : {}) as { error?: unknown; message?: unknown };
    const code = typeof obj.error === 'string' ? obj.error : `http_${res.status}`;
    throw new ApiError(
      code,
      res.status,
      typeof obj.message === 'string' ? obj.message : undefined,
      parseRetryAfter(res.headers.get('Retry-After')),
    );
  }
  return data as T;
}
