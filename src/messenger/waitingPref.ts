// MM-7c (Л6): вибір «Показувати «Чекають на тебе»» — налаштування телефона, як тема (зразок — theme/preference.ts).
import AsyncStorage from '@react-native-async-storage/async-storage';

import { parseShowWaiting } from './messengerCore';

export const SHOW_WAITING_KEY = 'mediora.showWaiting';

export async function loadShowWaiting(): Promise<boolean> {
  try {
    return parseShowWaiting(await AsyncStorage.getItem(SHOW_WAITING_KEY));
  } catch {
    return true;
  }
}

export async function saveShowWaiting(v: boolean): Promise<void> {
  try {
    await AsyncStorage.setItem(SHOW_WAITING_KEY, v ? 'on' : 'off');
  } catch {
    // Не зберіглось — вибір діє до перезапуску.
  }
}
