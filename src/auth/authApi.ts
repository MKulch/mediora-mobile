// MM-2 (Л1): маршрути входу Медіори — лише §5.2–5.4 («діє з МП-1a2»).
// device_name не шлемо (сервер покаже «Застосунок · Android / iPhone»).
// ⛔ Google, 426, пристрої — до «діє з» у MOBILE.md §5.
import { Platform } from 'react-native';

import { request } from '../api/http';
import type { AuthApi, LoginResponse, User } from './session';

export const authApi: AuthApi = {
  login(email, password) {
    return request<LoginResponse>('/api/mediora/auth/app/login', {
      method: 'POST',
      body: { email, password, platform: Platform.OS as 'ios' | 'android' },
    });
  },
  me(token) {
    return request<{ user: User }>('/api/mediora/auth/me', { token });
  },
  async logout(token) {
    await request('/api/mediora/auth/app/logout', { method: 'POST', token });
  },
};
