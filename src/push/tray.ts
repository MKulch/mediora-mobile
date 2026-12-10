// MM-7d (Л10): шторка — прибрати сповіщення прочитаної розмови (тихий «прочитано» §5.11.7 і повернення
// на передній план). Без PUSH_AVAILABLE — нічого; будь-яка помилка — тихо; повтор безпечний.
import Constants, { ExecutionEnvironment } from 'expo-constants';
import * as Notifications from 'expo-notifications';
import { AppState, Platform } from 'react-native';

import { attentionDismiss, staleIds, toDismiss, type Presented } from './pushCore';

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

// MM-7g2 (Л3): розмова, відкрита на екрані (фокус ChatScreen); застосунок не на передньому плані — жодної.
let openChat: number | null = null;

// onlyIf — скинути, лише якщо там досі ця розмова (фокус уже могла взяти інша).
export function setOpenChat(id: number | null, onlyIf?: number): void {
  if (onlyIf !== undefined && openChat !== onlyIf) return;
  openChat = id;
}

export function getOpenChat(): number | null {
  return AppState.currentState === 'active' ? openChat : null;
}

// MM-9c (Л12): обговорення завдання, відкрите на екрані (id завдання рядком); як openChat.
let openTask: string | null = null;

export function setOpenTask(id: string | null, onlyIf?: string): void {
  if (onlyIf !== undefined && openTask !== onlyIf) return;
  openTask = id;
}

export function getOpenTask(): string | null {
  return AppState.currentState === 'active' ? openTask : null;
}

export function dismissChat(conversationId: number, upTo: number): Promise<void> {
  return dismissWith((p) => toDismiss(p, conversationId, upTo));
}

// MM-8a (Л3): тихий «розібрано» (§5.12.9) — прибрати сповіщення цих рядків «Для мене».
export function dismissAttention(ids: readonly string[]): Promise<void> {
  if (ids.length === 0) return Promise.resolve();
  return dismissWith((p) => attentionDismiss(p, ids));
}

export function clearStale(lastRead: ReadonlyMap<number, number>): Promise<void> {
  if (lastRead.size === 0) return Promise.resolve();
  return dismissWith((p) => staleIds(p, lastRead));
}
