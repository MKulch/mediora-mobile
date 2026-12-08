// MM-7a (Л4), MM-7b (Л4): маршрути месенджера Медіори (§5.11.2) — список розмов, нитка, «прочитано».
import { request } from '../api/http';

export function getConversations(token: string): Promise<unknown> {
  return request('/api/mediora/conversations', { token });
}

export function getMessages(token: string, id: number, before?: number | null): Promise<unknown> {
  return request('/api/mediora/conversations/' + id + '/messages' + (before ? '?before=' + before : ''), { token });
}

// MM-7c (Л9): надсилання з ключем ідемпотентності (§5.11.2, §5.11.3; правило 402).
export function sendMessage(token: string, id: number, body: string, clientKey: string): Promise<unknown> {
  return request('/api/mediora/conversations/' + id + '/messages', { method: 'POST', token, body: { body, client_key: clientKey } });
}

export function markRead(token: string, id: number, upTo: number): Promise<unknown> {
  return request('/api/mediora/conversations/' + id + '/read', { method: 'POST', token, body: { up_to_message_id: upTo } });
}
