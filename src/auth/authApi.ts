// MM-2 (Л1): маршрути входу Медіори — §5.2–5.4 («діє з МП-1a2»), версія — §5.7 (МП-1b, MM-3).
// device_name не шлемо (сервер покаже «Застосунок · Android / iPhone»).
// MM-3 (Л1): platform тіла входу — з request (appPlatform), та сама, що в X-App-Platform.
// ⛔ Google, пристрої — до «діє з» у MOBILE.md §5.
import { request } from '../api/http';
import type { AuthApi, LoginResponse, User } from './session';

export const authApi: AuthApi = {
  login(email, password) {
    return request<LoginResponse>('/api/mediora/auth/app/login', {
      method: 'POST',
      bodyFor: (platform) => ({ email, password, platform }),
    });
  },
  me(token) {
    return request<{ user: User }>('/api/mediora/auth/me', { token });
  },
  async logout(token) {
    await request('/api/mediora/auth/app/logout', { method: 'POST', token });
  },
};
