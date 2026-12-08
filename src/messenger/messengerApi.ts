// MM-7a (Л4): маршрути месенджера Медіори (§5.11.2). У MM-7a — лише список розмов.
import { request } from '../api/http';

export function getConversations(token: string): Promise<unknown> {
  return request('/api/mediora/conversations', { token });
}
