// MM-1 (Л4): транспорт API Медіори. Адреса — лише в режимі розробки: Metro,
// з якого завантажено бандл, + /__mediora (проксі на дев Медіори, metro.config.js).
// Поза режимом розробки адреса не задана — помилка no_server.
// ⛔ Origin і cookie: credentials 'omit', заголовки — лише перелічені нижче.
import Constants from 'expo-constants';
import { Platform } from 'react-native';
// @ts-expect-error — внутрішній модуль React Native без типів (Flow).
import getDevServer from 'react-native/Libraries/Core/Devtools/getDevServer';

export class ApiError extends Error {
  readonly code: string;
  readonly status: number;

  constructor(code: string, status: number, message?: string) {
    super(message ?? code);
    this.name = 'ApiError';
    this.code = code;
    this.status = status;
  }
}

export type RequestOptions = {
  method?: string;
  body?: unknown;
  token?: string;
};

type DevServerInfo = { url: string; bundleLoadedFromServer: boolean };

function devOrigin(): string | null {
  const dev = (getDevServer as () => DevServerInfo)();
  if (dev.bundleLoadedFromServer) return dev.url;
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

  const headers: Record<string, string> = {
    Accept: 'application/json',
    'X-App-Version': appVersion(),
    'X-App-Platform': Platform.OS,
  };
  if (opts.token) headers.Authorization = `Bearer ${opts.token}`;
  let body: string | undefined;
  if (opts.body !== undefined) {
    headers['Content-Type'] = 'application/json';
    body = JSON.stringify(opts.body);
  }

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
    throw new ApiError(code, res.status, typeof obj.message === 'string' ? obj.message : undefined);
  }
  return data as T;
}
