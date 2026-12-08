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
export function sendMessage(token: string, id: number, body: string, clientKey: string): Promise<unknown> {
  return request('/api/mediora/conversations/' + id + '/messages', { method: 'POST', token, body: { body, client_key: clientKey } });
}

// MM-7g (Л4): повідомлення з файлами — один запит multipart з тим самим client_key (повтор без дубля, §5.11.3).
export function sendMessageFiles(
  token: string, id: number, body: string, clientKey: string, files: readonly Picked[], onProgress?: (p: number) => void,
): Promise<unknown> {
  return requestForm('/api/mediora/conversations/' + id + '/messages', [
    { name: 'body', value: body },
    { name: 'client_key', value: clientKey },
    ...files.map((f) => ({ name: 'files', file: f })),
  ], { token, onProgress });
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

export function getSince(token: string, id: number, since: string): Promise<unknown> {
  return request('/api/mediora/conversations/' + id + '/messages?since=' + encodeURIComponent(since), { token });
}

export function getReadState(token: string, id: number): Promise<unknown> {
  return request('/api/mediora/conversations/' + id + '/read-state', { token });
}

export function sendTyping(token: string, id: number): Promise<unknown> {
  return request('/api/mediora/conversations/' + id + '/typing', { method: 'POST', token });
}
