// MM-2 (Л2): токен — лише в Keychain / Keystore (правило 401), лише цей пристрій;
// один ключ на { token, expires_at }. ⛔ AsyncStorage, файли, логи, console.
import * as SecureStore from 'expo-secure-store';

import type { StoredToken, TokenStore } from './session';

const KEY = 'mediora.session';
const OPTIONS: SecureStore.SecureStoreOptions = {
  keychainAccessible: SecureStore.WHEN_UNLOCKED_THIS_DEVICE_ONLY,
};

export const secureTokenStore: TokenStore = {
  async load() {
    const raw = await SecureStore.getItemAsync(KEY, OPTIONS);
    if (!raw) return null;
    try {
      const v = JSON.parse(raw) as Partial<StoredToken>;
      if (typeof v.token === 'string' && v.token) {
        return { token: v.token, expires_at: typeof v.expires_at === 'string' ? v.expires_at : '' };
      }
    } catch {
      // пошкоджений запис — як відсутній
    }
    await SecureStore.deleteItemAsync(KEY, OPTIONS);
    return null;
  },
  async save(value) {
    await SecureStore.setItemAsync(
      KEY,
      JSON.stringify({ token: value.token, expires_at: value.expires_at }),
      OPTIONS,
    );
  },
  async clear() {
    await SecureStore.deleteItemAsync(KEY, OPTIONS);
  },
};
