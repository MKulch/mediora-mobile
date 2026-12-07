// MM-4 (Л4): розбір відповіді й помилки @react-native-google-signin/google-signin у розмічений результат.
// Чистий модуль: бібліотеку й react-native не імпортує, statusCodes — параметром. Тест — tests/session.test.ts.
// ⛔ message бібліотеки в текст і лог; idToken ⛔ у лог (правило 401).

export type GoogleAttempt = { kind: 'token'; idToken: string } | { kind: 'cancelled' } | { kind: 'error'; code: string };

export type GoogleStatusCodes = {
  SIGN_IN_CANCELLED: string | number;
  IN_PROGRESS: string | number;
  PLAY_SERVICES_NOT_AVAILABLE: string | number;
};

// Відповідь signIn(): { type: 'success', data: { idToken } } | { type: 'cancelled', data: null }.
export function fromSignInResponse(r: unknown): GoogleAttempt {
  const o = (r && typeof r === 'object' ? r : {}) as { type?: unknown; data?: { idToken?: unknown } | null };
  if (o.type === 'cancelled') return { kind: 'cancelled' };
  if (o.type === 'success') {
    const idToken = o.data?.idToken;
    if (typeof idToken === 'string' && idToken) return { kind: 'token', idToken };
    return { kind: 'error', code: 'google_no_token' };
  }
  return { kind: 'error', code: 'google_sdk' };
}

// Помилка signIn() / hasPlayServices(): за e.code.
export function fromSignInError(e: unknown, codes: GoogleStatusCodes): GoogleAttempt {
  const raw = e && typeof e === 'object' ? (e as { code?: unknown }).code : undefined;
  if (typeof raw !== 'string' && typeof raw !== 'number') return { kind: 'error', code: 'google_sdk' };
  const code = String(raw);
  // Повторне натискання під час спроби (IN_PROGRESS) — як скасування, без тексту.
  if (code === String(codes.SIGN_IN_CANCELLED) || code === String(codes.IN_PROGRESS)) return { kind: 'cancelled' };
  if (code === String(codes.PLAY_SERVICES_NOT_AVAILABLE)) return { kind: 'error', code: 'google_play_services' };
  const safe = code.replace(/[^A-Za-z0-9_]/g, '');
  return { kind: 'error', code: safe ? `google_sdk_${safe}` : 'google_sdk' };
}
