// MM-9a (Л2): маршрути вкладки «Мої завдання» — лише §5.13.1, §5.13.2, §5.13.4 (Медіора docs/mobile/MOBILE.md).
// Усі три відкриті й зовнішньому (§5.14.3 / §5.14.4); картка, правка, обговорення й решта маршрутів завдань — MM-9b…9f.
import { request } from '../api/http';
import { listQueryString, type ListQuery, type StatusAction } from './tasksCore';

const BASE = '/api/mediora';

export function getWorkItems(token: string, q: ListQuery): Promise<unknown> {
  return request(`${BASE}/work-items?${listQueryString(q)}`, { token });
}

export function getWorkItemsUnread(token: string): Promise<unknown> {
  return request(BASE + '/work-items/unread-count', { token });
}

// Тіло — лише { action }: «Повернути» (з обов'язковим коментарем) свайпом не буває.
export function postWorkItemStatus(token: string, id: string, action: StatusAction): Promise<unknown> {
  return request(`${BASE}/work-items/${encodeURIComponent(id)}/status`, { method: 'POST', token, body: { action } });
}
