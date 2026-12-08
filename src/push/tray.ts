// MM-7d (Л10): шторка — прибрати сповіщення прочитаної розмови (тихий «прочитано» §5.11.7 і повернення
// на передній план). Без PUSH_AVAILABLE — нічого; будь-яка помилка — тихо; повтор безпечний.
import Constants, { ExecutionEnvironment } from 'expo-constants';
import * as Notifications from 'expo-notifications';
import { Platform } from 'react-native';

import { staleIds, toDismiss, type Presented } from './pushCore';

// Expo Go і web — пуші недоступні: жодних викликів дозволу, каналу, токена, шторки.
export const PUSH_AVAILABLE = Platform.OS !== 'web' && Constants.executionEnvironment !== ExecutionEnvironment.StoreClient;

async function dismissWith(pick: (presented: Presented[]) => string[]): Promise<void> {
  if (!PUSH_AVAILABLE) return;
  try {
    const shown = await Notifications.getPresentedNotificationsAsync();
    const ids = pick(shown.map((n) => ({ id: n.request.identifier, data: n.request.content.data })));
    await Promise.all(ids.map((id) => Notifications.dismissNotificationAsync(id).catch(() => {})));
  } catch {
    // тихо
  }
}

export function dismissChat(conversationId: number, upTo: number): Promise<void> {
  return dismissWith((p) => toDismiss(p, conversationId, upTo));
}

export function clearStale(lastRead: ReadonlyMap<number, number>): Promise<void> {
  if (lastRead.size === 0) return Promise.resolve();
  return dismissWith((p) => staleIds(p, lastRead));
}
