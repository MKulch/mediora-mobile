// MM-6 (Л3): чисте ядро пушів — без react-native і expo, щоб тести ганяли його в Node.

export type PushPermission = { status: 'granted' | 'denied' | 'undetermined'; canAskAgain: boolean };
export type PushBannerKind = 'none' | 'ask' | 'settings';

function pushType(data: unknown): string | null {
  if (data === null || typeof data !== 'object') return null;
  const t = (data as { type?: unknown }).type;
  return typeof t === 'string' ? t : null;
}

// Вкладка за data.type (§5.10): розмова й завдання за url — з їхніми екранами (поки немає).
export function pushRoute(data: unknown): string | null {
  const t = pushType(data);
  if (t === null) return null;
  switch (t) {
    case 'message':
    case 'message_mention':
      return '/';
    case 'task':
      return '/tasks';
    case 'read':
      return null;
    default:
      return '/notifications';
  }
}

// Тихий пуш «прочитано» (§5.11.7) — не показується.
export function isSilentPush(data: unknown): boolean {
  return pushType(data) === 'read';
}

// Вигляд, який приймає сервер (§5.9, 400 bad_push_token): до 256 знаків, непорожні дужки.
export function isExpoPushToken(s: unknown): boolean {
  return typeof s === 'string' && s.length <= 256 && /^(?:ExponentPushToken|ExpoPushToken)\[[^\]]+\]$/.test(s);
}

// Картка дозволу: null — пуші недоступні (Expo Go, web).
export function bannerFor(perm: PushPermission | null, dismissed: boolean): PushBannerKind {
  if (perm === null || perm.status === 'granted' || dismissed) return 'none';
  if (perm.status === 'undetermined') return 'ask';
  return perm.canAskAgain ? 'ask' : 'settings';
}
