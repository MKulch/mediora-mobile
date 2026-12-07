// MM-4 (Л2): клієнти Google Медіори (Р26) — ідентифікатори клієнтів OAuth, не секрет. Чистий модуль без RN.
// webClientId = вебклієнт Медіори (aud токена, GOOGLE_CLIENT_ID сервера); iosClientId — для iOS.
// Android-клієнт у коді не потрібен: Google знаходить його за package і SHA-1 підпису.
export const GOOGLE_WEB_CLIENT_ID = '902456577640-vdodrjjarat88g6e40nsb79ibch3g4gk.apps.googleusercontent.com';
export const GOOGLE_IOS_CLIENT_ID = '902456577640-oqtdn8ppah0kq0k7pjhphk7jrheurgls.apps.googleusercontent.com';

// Для GoogleSignin.configure: scopes не задаємо (за замовчуванням email і profile), offlineAccess не вмикаємо.
export const GOOGLE_CONFIG = { webClientId: GOOGLE_WEB_CLIENT_ID, iosClientId: GOOGLE_IOS_CLIENT_ID } as const;
