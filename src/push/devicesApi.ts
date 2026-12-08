// MM-6 (Л4): реєстрація пристрою (§5.9) — інші поля сервер бере зі входу.
import { request } from '../api/http';

export async function registerDevice(token: string, pushToken: string): Promise<void> {
  await request('/api/mediora/app/devices', { method: 'POST', token, body: { push_token: pushToken } });
}
