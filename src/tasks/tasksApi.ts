// MM-9a (Л2): маршрути вкладки «Мої завдання» — лише §5.13.1, §5.13.2, §5.13.4 (Медіора docs/mobile/MOBILE.md).
// MM-9b (Л2): картка (§5.13.3) і файли завдання (§5.13.5). Усі відкриті й зовнішньому (§5.14.3 / §5.14.4);
// правка, ролі, чек-листи, завантаження файлів, історія, TimeWork і обговорення — ⛔ (MM-9c…9f).
import { request } from '../api/http';
import { listQueryString, type ListQuery } from './tasksCore';
import type { CardAction } from './taskCard';

const BASE = '/api/mediora';

export function getWorkItems(token: string, q: ListQuery): Promise<unknown> {
  return request(`${BASE}/work-items?${listQueryString(q)}`, { token });
}

export function getWorkItemsUnread(token: string): Promise<unknown> {
  return request(BASE + '/work-items/unread-count', { token });
}

export function getWorkItem(token: string, id: string): Promise<unknown> {
  return request(`${BASE}/work-items/${encodeURIComponent(id)}`, { token });
}

// Тіло — { action } і, лише коли задано, { comment } («Повернути в роботу» — коментар обов'язковий).
export function postWorkItemStatus(token: string, id: string, action: CardAction, comment?: string): Promise<unknown> {
  const body: { action: CardAction; comment?: string } = { action };
  if (comment !== undefined) body.comment = comment;
  return request(`${BASE}/work-items/${encodeURIComponent(id)}/status`, { method: 'POST', token, body });
}

// Адреса файлу (і картинки опису) саме цього завдання — для useMedioraImage (Bearer лише Медіорі).
export function workItemFileUrl(taskId: string, attId: string, inline: boolean): string {
  return `${BASE}/work-items/${encodeURIComponent(taskId)}/attachments/${encodeURIComponent(attId)}${inline ? '?inline=1' : ''}`;
}
