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

// MM-9c (Л7): обговорення завдання (§5.13.6). Створити / приєднати розмову (повтор безпечний) — блок discussion.
export function openDiscussion(token: string, id: string): Promise<unknown> {
  return request(`${BASE}/work-items/${encodeURIComponent(id)}/discussion`, { method: 'POST', token });
}

// Не учаснику — читання: ті самі before / limit і та сама форма сторінки, що GET /conversations/:id/messages.
export function getTaskMessages(token: string, id: string, before?: number | null, limit?: number): Promise<unknown> {
  const q = [before ? 'before=' + before : '', limit ? 'limit=' + limit : ''].filter(Boolean).join('&');
  return request(`${BASE}/work-items/${encodeURIComponent(id)}/messages${q ? '?' + q : ''}`, { token });
}

// «Приєднатися» — стати спостерігачем (сервер сам додає в розмову); відповідь { roles } застосунку не потрібна.
export function watchTask(token: string, id: string): Promise<unknown> {
  return request(`${BASE}/work-items/${encodeURIComponent(id)}/watch`, { method: 'POST', token });
}

// Згадки — лише співробітнику (зовнішньому закрито, §5.14.3); q < 2 знаків — сервер дає { users: [] }.
export function getMentionCandidates(token: string, id: string, q: string): Promise<unknown> {
  return request(`${BASE}/work-items/${encodeURIComponent(id)}/mention-candidates?q=${encodeURIComponent(q)}`, { token });
}

// Файл повідомлення обговорення для не учасника (загальний /attachments/:id/download пускає лише учасника розмови).
export function taskMessageFilePath(taskId: string, attId: string | number, inline: boolean): string {
  return `${BASE}/work-items/${encodeURIComponent(taskId)}/messages/attachments/${encodeURIComponent(String(attId))}${inline ? '?inline=1' : ''}`;
}

// MM-9d (Л3): правка полів (§5.13.10) — тіло рівно з полями, що міняються; відповідь — не картка (картку перечитує хук).
export function patchWorkItem(token: string, id: string, body: Record<string, unknown>): Promise<unknown> {
  return request(`${BASE}/work-items/${encodeURIComponent(id)}`, { method: 'PATCH', token, body });
}

// Теги (§5.13.13) — лише співробітнику; повтор POST — без дубля.
export function getTags(token: string, q: string): Promise<unknown> {
  return request(`${BASE}/work-items/tags?q=${encodeURIComponent(q)}&limit=20`, { token });
}

export function addTag(token: string, id: string, tag: string): Promise<unknown> {
  return request(`${BASE}/work-items/${encodeURIComponent(id)}/tags`, { method: 'POST', token, body: { tag } });
}

export function removeTag(token: string, id: string, tag: string): Promise<unknown> {
  return request(`${BASE}/work-items/${encodeURIComponent(id)}/tags/${encodeURIComponent(tag)}`, { method: 'DELETE', token });
}

// Довідники (§5.13.16): простори (архівні відкидає застосунок), учасники простору (люди зовнішнього), клієнти — лише співробітнику.
export function getSpaces(token: string): Promise<unknown> {
  return request(`${BASE}/spaces`, { token });
}

export function getSpaceMembers(token: string, spaceId: string): Promise<unknown> {
  return request(`${BASE}/spaces/${encodeURIComponent(spaceId)}/members`, { token });
}

export function searchClients(token: string, q: string): Promise<unknown> {
  return request(`${BASE}/clients/search?q=${encodeURIComponent(q)}&excludeArchived=1`, { token });
}

// MM-9d (Л3, коміт Б): ролі (§5.13.11) — відповідь { roles } без імен (імена — з перечитаної картки).
// Зовнішньому (Р60) — лише assignee, roles з watcher, DELETE roles/watcher, watch і видалення; решту екран ховає.
export function setAssignee(token: string, id: string, userId: string): Promise<unknown> {
  return request(`${BASE}/work-items/${encodeURIComponent(id)}/assignee`, { method: 'PUT', token, body: { user_id: userId } });
}

export function setAcceptor(token: string, id: string, userId: string): Promise<unknown> {
  return request(`${BASE}/work-items/${encodeURIComponent(id)}/acceptor`, { method: 'PUT', token, body: { user_id: userId } });
}

export type ExtraRole = 'collaborator' | 'watcher';

export function addRole(token: string, id: string, role: ExtraRole, userId: string): Promise<unknown> {
  return request(`${BASE}/work-items/${encodeURIComponent(id)}/roles`, { method: 'POST', token, body: { role, user_id: userId } });
}

export function removeRole(token: string, id: string, role: ExtraRole, userId: string): Promise<unknown> {
  return request(`${BASE}/work-items/${encodeURIComponent(id)}/roles/${role}/${encodeURIComponent(userId)}`, { method: 'DELETE', token });
}

export type LeaveAfter = 'watch' | 'leave';

export function transferAuthor(token: string, id: string, userId: string, after: LeaveAfter): Promise<unknown> {
  return request(`${BASE}/work-items/${encodeURIComponent(id)}/author`, { method: 'PUT', token, body: { user_id: userId, after } });
}

export function leaveCollaborator(token: string, id: string, after: LeaveAfter): Promise<unknown> {
  return request(`${BASE}/work-items/${encodeURIComponent(id)}/leave-collaborator`, { method: 'POST', token, body: { after } });
}

// Видалення (§5.13.15) — м'яке; відповідь { id, deleted_at }; завдання зникає зі списків.
export function deleteWorkItem(token: string, id: string): Promise<unknown> {
  return request(`${BASE}/work-items/${encodeURIComponent(id)}`, { method: 'DELETE', token });
}
