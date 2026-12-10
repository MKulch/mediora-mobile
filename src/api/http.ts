// MM-1 (Л4): транспорт API Медіори. Адреса — лише в режимі розробки: Metro,
// з якого завантажено бандл, + /__mediora (проксі на дев Медіори, metro.config.js).
// Поза режимом розробки адреса не задана — помилка no_server.
// ⛔ Origin і cookie: credentials 'omit', заголовки — лише з buildHeaders (MM-2, headers.ts).
import Constants from 'expo-constants';
import { Platform } from 'react-native';

import { appPlatform, buildHeaders, parseErrorBody, parseRetryAfter, type AppPlatform } from './headers';

export class ApiError extends Error {
  readonly code: string;
  readonly status: number;
  readonly retryAfter?: number;
  readonly minVersion?: string;
  // MM-9d: тіло відповіді з помилкою (409 space_move_confirm несе move.fingerprint, §5.13.10).
  readonly body?: unknown;

  constructor(code: string, status: number, message?: string, retryAfter?: number, minVersion?: string, body?: unknown) {
    super(message ?? code);
    this.name = 'ApiError';
    this.code = code;
    this.status = status;
    this.retryAfter = retryAfter;
    this.minVersion = minVersion;
    this.body = body;
  }
}

export type RequestOptions = {
  method?: string;
  body?: unknown;
  // MM-3 (Л1): тіло, якому потрібна платформа (вхід), — та сама, що в X-App-Platform.
  bodyFor?: (platform: AppPlatform) => unknown;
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
  const platform = appPlatform(Platform.OS);
  if (!platform) throw new ApiError('unsupported_platform', 0);
  const base = apiBaseUrl();
  if (!base) throw new ApiError('no_server', 0);

  const payload = opts.bodyFor ? opts.bodyFor(platform) : opts.body;
  const body = payload !== undefined ? JSON.stringify(payload) : undefined;
  const headers = buildHeaders({
    appVersion: appVersion(),
    platform,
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
  return finish<T>(res.status, text, res.headers.get('Retry-After'));
}

// MM-7g (Л3): спільний розбір відповіді для request і requestForm (поведінка request — та сама).
function finish<T>(status: number, text: string, retryAfter: string | null): T {
  let data: unknown = null;
  if (text) {
    try { data = JSON.parse(text); } catch { data = null; }
  }
  if (status < 200 || status > 299) {
    const eb = parseErrorBody(status, data);
    throw new ApiError(eb.code, status, eb.message, parseRetryAfter(retryAfter), eb.minVersion, data);
  }
  return data as T;
}

// MM-7g (Л2, Л3): частини multipart — текстові поля й файли (локальний uri з кешу застосунку).
export type FormPart = { name: string; value: string } | { name: string; file: { uri: string; name: string; mime: string } };

// MM-7g (Л3): multipart через XMLHttpRequest — fetch не дає прогресу відправки. Адреса — та сама apiBaseUrl(),
// заголовки — лише buildHeaders (Content-Type з межею ставить сама платформа), без cookie (withCredentials = false).
export function requestForm<T = unknown>(
  path: string,
  parts: readonly FormPart[],
  opts: { token: string; onProgress?(p: number): void },
): Promise<T> {
  const platform = appPlatform(Platform.OS);
  if (!platform) return Promise.reject(new ApiError('unsupported_platform', 0));
  const base = apiBaseUrl();
  if (!base) return Promise.reject(new ApiError('no_server', 0));

  const form = new FormData();
  for (const p of parts) {
    if ('file' in p) {
      // React Native приймає файл як { uri, name, type }.
      form.append(p.name, { uri: p.file.uri, name: p.file.name, type: p.file.mime } as unknown as Blob);
    } else {
      form.append(p.name, p.value);
    }
  }
  const headers = buildHeaders({ appVersion: appVersion(), platform, token: opts.token, json: false });

  return new Promise<T>((resolve, reject) => {
    const xhr = new XMLHttpRequest();
    xhr.open('POST', base + path);
    xhr.withCredentials = false;
    for (const [k, v] of Object.entries(headers)) xhr.setRequestHeader(k, v);
    xhr.upload.onprogress = (e) => {
      if (e.lengthComputable && e.total > 0) opts.onProgress?.(Math.min(1, e.loaded / e.total));
    };
    xhr.onload = () => {
      if (xhr.status === 0) { reject(new ApiError('network', 0)); return; }
      try {
        resolve(finish<T>(xhr.status, typeof xhr.responseText === 'string' ? xhr.responseText : '', xhr.getResponseHeader('Retry-After')));
      } catch (e) {
        reject(e);
      }
    };
    xhr.onerror = () => reject(new ApiError('network', 0));
    xhr.ontimeout = () => reject(new ApiError('network', 0));
    xhr.onabort = () => reject(new ApiError('network', 0));
    xhr.send(form);
  });
}
