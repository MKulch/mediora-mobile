// MM-7a (Л4), MM-7b (Л4): маршрути месенджера Медіори (§5.11.2) — список розмов, нитка, «прочитано».
import { request, requestForm } from '../api/http';
import type { Picked } from './sendCore';

export function getConversations(token: string): Promise<unknown> {
  return request('/api/mediora/conversations', { token });
}

// MM-7g2 (Л5): limit — 1–100 (§5.11.2); без нього сервер віддає 50.
export function getMessages(token: string, id: number, before?: number | null, limit?: number): Promise<unknown> {
  const q = [before ? 'before=' + before : '', limit ? 'limit=' + limit : ''].filter(Boolean).join('&');
  return request('/api/mediora/conversations/' + id + '/messages' + (q ? '?' + q : ''), { token });
}

// MM-7c (Л9): надсилання з ключем ідемпотентності (§5.11.2, §5.11.3; правило 402).
// MM-7h (Л4): цитата — лише reply_to_message_id (уривок цитати сервер бере сам, поле уривка не шлемо).
export function sendMessage(token: string, id: number, body: string, clientKey: string, replyTo?: number | null): Promise<unknown> {
  return request('/api/mediora/conversations/' + id + '/messages', {
    method: 'POST', token, body: { body, client_key: clientKey, ...(typeof replyTo === 'number' ? { reply_to_message_id: replyTo } : {}) },
  });
}

// MM-7g (Л4): повідомлення з файлами — один запит multipart з тим самим client_key (повтор без дубля, §5.11.3).
export function sendMessageFiles(
  token: string, id: number, body: string, clientKey: string, files: readonly Picked[], onProgress?: (p: number) => void,
  replyTo?: number | null,
): Promise<unknown> {
  return requestForm('/api/mediora/conversations/' + id + '/messages', [
    { name: 'body', value: body },
    { name: 'client_key', value: clientKey },
    ...(typeof replyTo === 'number' ? [{ name: 'reply_to_message_id', value: String(replyTo) }] : []),
    ...files.map((f) => ({ name: 'files', file: f })),
  ], { token, onProgress });
}

// MM-7h (Л4): правка, видалення (надгробок), реакції, «позначити непрочитаним» (§5.11.2).
export function editMessage(token: string, id: number, messageId: number, body: string): Promise<unknown> {
  return request('/api/mediora/conversations/' + id + '/messages/' + messageId, { method: 'PATCH', token, body: { body } });
}

export function deleteMessage(token: string, id: number, messageId: number): Promise<unknown> {
  return request('/api/mediora/conversations/' + id + '/messages/' + messageId, { method: 'DELETE', token });
}

export function addReaction(token: string, messageId: number, glyph: string): Promise<unknown> {
  return request('/api/mediora/reactions/message/' + messageId, { method: 'POST', token, body: { reaction_type: glyph } });
}

export function removeReaction(token: string, messageId: number, glyph: string): Promise<unknown> {
  return request('/api/mediora/reactions/message/' + messageId + '/' + encodeURIComponent(glyph), { method: 'DELETE', token });
}

// MM-7h5 (Л5): хто поставив реакцію — за кожним гліфом окремо. Зовнішньому ЗАКРИТИЙ (§5.14.3) — не кликати (Р60).
export function reactionUsers(token: string, messageId: number, glyph: string): Promise<unknown> {
  return request('/api/mediora/reactions/message/' + messageId + '/' + encodeURIComponent(glyph) + '/users', { token });
}

export function markUnread(token: string, id: number, fromMessageId: number): Promise<unknown> {
  return request('/api/mediora/conversations/' + id + '/unread', { method: 'POST', token, body: { from_message_id: fromMessageId } });
}

export function markRead(token: string, id: number, upTo: number): Promise<unknown> {
  return request('/api/mediora/conversations/' + id + '/read', { method: 'POST', token, body: { up_to_message_id: upTo } });
}

// MM-7d (Л8): підписка з'єднання потоку на розмови (§5.11.4), дочитування `since` (§5.11.5), «прочитано» колег, «друкує».
export function subscribeBatch(token: string, connId: string, ids: readonly number[]): Promise<unknown> {
  return request('/api/mediora/events/subscribe-batch', {
    method: 'POST',
    token,
    body: { conn_id: connId, add: ids.map((id) => ({ subject_type: 'conversation', subject_id: id })), remove: [] },
  });
}

// MM-9b (Л10): кімнати предметів (§5.13.8) — add / remove тим самим conn_id; підписку розмов не чіпає.
export function subscribeRooms(
  token: string, connId: string,
  add: readonly { subject_type: string; subject_id: number | string }[], remove: readonly { subject_type: string; subject_id: number | string }[],
): Promise<unknown> {
  return request('/api/mediora/events/subscribe-batch', { method: 'POST', token, body: { conn_id: connId, add, remove } });
}

export function getSince(token: string, id: number, since: string): Promise<unknown> {
  return request('/api/mediora/conversations/' + id + '/messages?since=' + encodeURIComponent(since), { token });
}

export function getReadState(token: string, id: number): Promise<unknown> {
  return request('/api/mediora/conversations/' + id + '/read-state', { token });
}

// MM-7h2 (Л3): керування розмовою (§5.11, наявні маршрути); назви й картинки групи в застосунку немає (§5.11.1).
export function getParticipants(token: string, id: number): Promise<unknown> {
  return request('/api/mediora/conversations/' + id + '/participants', { token });
}

export function setMuted(token: string, id: number, muted: boolean): Promise<unknown> {
  return request('/api/mediora/conversations/' + id + '/mute', { method: 'PUT', token, body: { muted } });
}

export function setPinned(token: string, id: number, pinned: boolean): Promise<unknown> {
  return request('/api/mediora/conversations/' + id + '/pin', { method: 'PUT', token, body: { pinned } });
}

export function addParticipants(token: string, id: number, userIds: readonly number[]): Promise<unknown> {
  return request('/api/mediora/conversations/' + id + '/participants', { method: 'POST', token, body: { user_ids: [...userIds] } });
}

export function removeParticipant(token: string, id: number, userId: number): Promise<unknown> {
  return request('/api/mediora/conversations/' + id + '/participants/' + userId, { method: 'DELETE', token });
}

export function leaveConversation(token: string, id: number): Promise<unknown> {
  return request('/api/mediora/conversations/' + id + '/leave', { method: 'POST', token });
}

export function openDirect(token: string, userId: number): Promise<unknown> {
  return request('/api/mediora/conversations', { method: 'POST', token, body: { type: 'direct', user_id: userId } });
}

// MM-7h3 (Л3): нова група; той самий автор і client_key → та сама група (existed: true, §5.11.3; правило 402).
export function createGroup(token: string, title: string, userIds: readonly number[], clientKey: string): Promise<unknown> {
  return request('/api/mediora/conversations', {
    method: 'POST', token, body: { type: 'group', title, user_ids: [...userIds], client_key: clientKey },
  });
}

// MM-7h3 (Л6): пошук повідомлень (від 3 знаків; limit 1–50; новіші першими; далі — before=next_before).
export function searchMessages(
  token: string, q: string, opts: { conversationId?: number | null; before?: number | null; limit?: number },
): Promise<unknown> {
  return request('/api/mediora/messages/search?q=' + encodeURIComponent(q.trim())
    + (opts.conversationId ? '&conversation_id=' + opts.conversationId : '')
    + (opts.before ? '&before=' + opts.before : '')
    + (opts.limit ? '&limit=' + opts.limit : ''), { token });
}

export function searchUsers(token: string, q: string): Promise<unknown> {
  return request('/api/mediora/users/search?q=' + encodeURIComponent(q.trim()), { token });
}

// MM-7h5 (Л2): переслати в іншу розмову (§5.11.1); client_key — сталий на пару (повідомлення, ціль), повтор
// після 409 external_confirm_required — той самий ключ із confirm_external (§5.11.3; правило 402). Зовнішньому відкритий.
export function forwardMessage(
  token: string, convId: number, messageId: number, targetId: number, clientKey: string, confirmExternal: boolean,
): Promise<unknown> {
  return request('/api/mediora/conversations/' + convId + '/messages/' + messageId + '/forward', {
    method: 'POST', token,
    body: { target: { type: 'chat', id: targetId }, client_key: clientKey, ...(confirmExternal ? { confirm_external: true } : {}) },
  });
}

// MM-7h5 (Л2): id Софі — щоб не показувати чат з нею серед цілей. Зовнішньому /sofi/status закритий (§5.14.3) —
// йому /sofi/client-dm. Збій — null (тихо: сервер однаково відмовить bad_target).
export function getSofiUserId(token: string, external: boolean): Promise<number | null> {
  return request(external ? '/api/mediora/sofi/client-dm' : '/api/mediora/sofi/status', { token }).then((d: unknown) => {
    const id = typeof d === 'object' && d !== null ? (d as Record<string, unknown>).sofi_user_id : null;
    return typeof id === 'number' && Number.isSafeInteger(id) && id > 0 ? id : null;
  }, () => null);
}

// MM-7h5 (Л7): медіа, файли й посилання розмови — новіші першими, далі before=next_before; q — до 100 знаків.
// Зовнішньому відкритий (§5.14.3).
export function getShared(
  token: string, convId: number, kind: 'media' | 'files' | 'links', opts: { q?: string; before?: number | null; limit?: number },
): Promise<unknown> {
  const q = (opts.q ?? '').trim();
  return request('/api/mediora/conversations/' + convId + '/shared?kind=' + kind
    + (q ? '&q=' + encodeURIComponent(q) : '')
    + (opts.before ? '&before=' + opts.before : '')
    + (opts.limit ? '&limit=' + opts.limit : ''), { token });
}

export function sendTyping(token: string, id: number): Promise<unknown> {
  return request('/api/mediora/conversations/' + id + '/typing', { method: 'POST', token });
}
