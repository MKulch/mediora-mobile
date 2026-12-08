// MM-5d (Л3): вибір теми на телефоні — лише він (токен — у захищеному сховищі, правило 401).
import AsyncStorage from '@react-native-async-storage/async-storage';

import { parsePreference, type SchemePreference } from './tokens';

export const PREFERENCE_KEY = 'mediora.themePreference';

export async function loadPreference(): Promise<SchemePreference> {
  try {
    return parsePreference(await AsyncStorage.getItem(PREFERENCE_KEY));
  } catch {
    return 'system';
  }
}

export async function savePreference(p: SchemePreference): Promise<void> {
  try {
    await AsyncStorage.setItem(PREFERENCE_KEY, p);
  } catch {
    // Не зберіглось — тема діє до перезапуску; людині це не заважає.
  }
}
