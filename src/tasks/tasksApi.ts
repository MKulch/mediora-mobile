// MM-9a (Л2): маршрути вкладки «Мої завдання» — лише §5.13.1, §5.13.2, §5.13.4 (Медіора docs/mobile/MOBILE.md).
// MM-9b (Л2): картка (§5.13.3) і файли завдання (§5.13.5). Усі відкриті й зовнішньому (§5.14.3 / §5.14.4);
// правка, ролі, чек-листи, завантаження файлів, історія, TimeWork і обговорення — ⛔ (MM-9c…9f).
// MM-9e: + чек-листи, файли завдання, історія; ⛔ і далі — TimeWork, галузевий шар, ?inline=1 і ready_ids завантаження.
// MM-9f: + створення завдання (з ключем наміру) і передзаповнення; ⛔ картинки опису при створенні (чернетки) і TimeWork.
import { request, requestForm, type FormPart } from '../api/http';
import type { Picked } from '../messenger/sendCore';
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

// MM-9f (Л5): створення завдання (§5.13.9) — тіло з createBody + client_key (§5.13.19): повтор тим самим ключем — та сама
// відповідь (те саме id), без дубля. Відповідь — не картка (свому — поля + roles; зовнішньому — вітрина); картку читає екран.
export function createWorkItem(token: string, body: Record<string, unknown>, key: string): Promise<unknown> {
  return request(`${BASE}/work-items`, { method: 'POST', token, body: { ...body, client_key: key } });
}

// MM-9f (Л5, коміт Б): передзаповнення форми з повідомлення (§5.13.9) — значення для форми, не перевірені; право — як при
// створенні. Зовнішньому — лише type=conversation (екран work_item йому не відкриває).
export type PrefillType = 'conversation' | 'work_item';

export function getPrefill(token: string, type: PrefillType, id: string, anchor: string): Promise<unknown> {
  const q = `type=${type}&id=${encodeURIComponent(id)}&anchor=${encodeURIComponent(anchor)}`;
  return request(`${BASE}/work-item-subjects/prefill?${q}`, { token });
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

// MM-9e (Л6, коміт А): чек-листи (§5.13.12). Відповідь усіх шести — { checklists } (повний поточний стан).
// Створення — з client_key (§5.13.19): повтор тим самим ключем — без дубля. Пункт — PATCH /checklist/:itemId (однина, без listId).
export function addChecklist(token: string, id: string, title: string | null, key: string): Promise<unknown> {
  const body: { title?: string; client_key: string } = { client_key: key };
  if (title !== null && title !== '') body.title = title;
  return request(`${BASE}/work-items/${encodeURIComponent(id)}/checklists`, { method: 'POST', token, body });
}

export function renameChecklist(token: string, id: string, listId: string, title: string): Promise<unknown> {
  return request(`${BASE}/work-items/${encodeURIComponent(id)}/checklists/${encodeURIComponent(listId)}`, { method: 'PATCH', token, body: { title } });
}

export function deleteChecklist(token: string, id: string, listId: string): Promise<unknown> {
  return request(`${BASE}/work-items/${encodeURIComponent(id)}/checklists/${encodeURIComponent(listId)}`, { method: 'DELETE', token });
}

export function addChecklistItem(token: string, id: string, listId: string, title: string, key: string): Promise<unknown> {
  return request(`${BASE}/work-items/${encodeURIComponent(id)}/checklists/${encodeURIComponent(listId)}/items`, { method: 'POST', token, body: { title, client_key: key } });
}

// Тіло — рівно з полями, що міняються (відмітка зовнішнього з can_tick — рівно { is_done }).
export function patchChecklistItem(token: string, id: string, itemId: string,
  body: { title?: string; is_done?: boolean; sort_order?: number }): Promise<unknown> {
  return request(`${BASE}/work-items/${encodeURIComponent(id)}/checklist/${encodeURIComponent(itemId)}`, { method: 'PATCH', token, body });
}

export function deleteChecklistItem(token: string, id: string, itemId: string): Promise<unknown> {
  return request(`${BASE}/work-items/${encodeURIComponent(id)}/checklist/${encodeURIComponent(itemId)}`, { method: 'DELETE', token });
}

// MM-9e (Л6, коміт Б): файли завдання (§5.13.14) — лише співробітнику (зовнішньому закрито, §5.14.3). Відповідь — { attachments }.
// Завантаження — multipart через requestForm: поле client_key (одна пачка одного вибору — один ключ) і files (≤ 10).
export function uploadTaskFiles(token: string, id: string, files: readonly Picked[], key: string, onProgress?: (p: number) => void): Promise<unknown> {
  const parts: FormPart[] = [{ name: 'client_key', value: key }];
  for (const f of files) parts.push({ name: 'files', file: { uri: f.uri, name: f.name, mime: f.mime } });
  return requestForm(`${BASE}/work-items/${encodeURIComponent(id)}/attachments`, parts, { token, onProgress });
}

// MM-9g (Л8, коміт Б): картинка опису (§5.13.14, §5.13.20) — POST …/attachments?inline=1, РІВНО один файл files і client_key
// (ключ — окрема ціль inline:<taskId>, з ключем звичайного завантаження не змішується, Р86). Відповідь — { attachment }.
// Зовнішньому — за perms.description (право правки картки); відмову покаже сервер.
export function uploadInlineImage(token: string, id: string, file: Picked, key: string, onProgress?: (p: number) => void): Promise<unknown> {
  const parts: FormPart[] = [{ name: 'client_key', value: key }, { name: 'files', file: { uri: file.uri, name: file.name, mime: file.mime } }];
  return requestForm(`${BASE}/work-items/${encodeURIComponent(id)}/attachments?inline=1`, parts, { token, onProgress });
}

export function renameTaskFile(token: string, id: string, attId: string, name: string): Promise<unknown> {
  return request(`${BASE}/work-items/${encodeURIComponent(id)}/attachments/${encodeURIComponent(attId)}`, { method: 'PATCH', token, body: { name } });
}

export function deleteTaskFile(token: string, id: string, attId: string): Promise<unknown> {
  return request(`${BASE}/work-items/${encodeURIComponent(id)}/attachments/${encodeURIComponent(attId)}`, { method: 'DELETE', token });
}

// Історія (§5.13.17) — лише співробітнику; найновіші першими; { items, limit, offset, has_more }.
export function getTaskHistory(token: string, id: string, limit: number, offset: number): Promise<unknown> {
  return request(`${BASE}/work-items/${encodeURIComponent(id)}/history?limit=${limit}&offset=${offset}`, { token });
}
