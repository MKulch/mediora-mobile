// MM-8a (Л5): маршрути вкладки «Сповіщення» — лише ті, що в контракті (Медіора docs/mobile/MOBILE.md §5.12.2, §5.12.7).
// ⛔ /attention* для зовнішнього (§5.14.3) — гард у NotificationsProvider (attn).
import { request } from '../api/http';

const BASE = '/api/mediora';

export function getAttention(token: string): Promise<unknown> {
  return request(BASE + '/attention', { token });
}

export function getAttentionCounts(token: string): Promise<unknown> {
  return request(BASE + '/attention/counts', { token });
}

export function postSeenBatch(token: string, ids: readonly string[]): Promise<unknown> {
  return request(BASE + '/attention/seen-batch', { method: 'POST', token, body: { ids } });
}

export function postOpened(token: string, subjectType: string, subjectId: string): Promise<unknown> {
  return request(BASE + '/attention/opened', { method: 'POST', token, body: { subject_type: subjectType, subject_id: subjectId } });
}

// MM-9c (Л7): справа «коментарі» в «Для мене» — лише коли застосунок показує обговорення предмета (§5.12.4); лише співробітнику.
export function postDiscussionOpened(token: string, subjectType: string, subjectId: string): Promise<unknown> {
  return request(BASE + '/attention/discussion-opened', { method: 'POST', token, body: { subject_type: subjectType, subject_id: subjectId } });
}

// MM-8b (Л3): «Розібране» й «Активність» сторінками; дії рядка (§5.12.4) — лише за дією людини.
export function getAttentionPage(token: string, view: 'done' | 'activity', before?: string): Promise<unknown> {
  const q = before ? `&before=${encodeURIComponent(before)}` : '';
  return request(`${BASE}/attention?view=${view}${q}`, { token });
}

export function postDone(token: string, id: string): Promise<unknown> {
  return request(`${BASE}/attention/${encodeURIComponent(id)}/done`, { method: 'POST', token, body: {} });
}

export function postAck(token: string, id: string): Promise<unknown> {
  return request(`${BASE}/attention/${encodeURIComponent(id)}/ack`, { method: 'POST', token, body: {} });
}

export function postSnooze(token: string, id: string, until: string): Promise<unknown> {
  return request(`${BASE}/attention/${encodeURIComponent(id)}/snooze`, { method: 'POST', token, body: { until } });
}

export function postUnsnooze(token: string, id: string): Promise<unknown> {
  return request(`${BASE}/attention/${encodeURIComponent(id)}/unsnooze`, { method: 'POST', token, body: {} });
}

export function postMute(token: string, subjectType: string, subjectId: string): Promise<unknown> {
  return request(BASE + '/attention/mute', { method: 'POST', token, body: { subject_type: subjectType, subject_id: subjectId } });
}

export function postUnmute(token: string, subjectType: string, subjectId: string): Promise<unknown> {
  return request(BASE + '/attention/unmute', { method: 'POST', token, body: { subject_type: subjectType, subject_id: subjectId } });
}

export const FEED_LIMIT = 30;

// MM-8c (Л7): вкладка (tab) і чип «Завдання» (source=work_items) — як дзвіночок вебу (§5.14.2).
export type FeedQuery = { before?: string; tab?: 'important' | 'activity'; source?: 'work_items' };

export function getFeed(token: string, opts: FeedQuery = {}): Promise<unknown> {
  let q = opts.before ? `&before=${encodeURIComponent(opts.before)}` : '';
  if (opts.tab) q += `&tab=${opts.tab}`;
  if (opts.source) q += `&source=${opts.source}`;
  return request(`${BASE}/notifications?limit=${FEED_LIMIT}${q}`, { token });
}

export function getFeedUnread(token: string): Promise<unknown> {
  return request(BASE + '/notifications/unread-count', { token });
}

export function postRead(token: string, id: string): Promise<unknown> {
  return request(`${BASE}/notifications/${encodeURIComponent(id)}/read`, { method: 'POST', token });
}

export function postReadBatch(token: string, ids: readonly string[]): Promise<unknown> {
  return request(BASE + '/notifications/read-batch', { method: 'POST', token, body: { ids } });
}

// MM-9b (Л9): «прочитано» предмета при показі (§5.12.4, §5.13.3); відкрито й зовнішньому (§5.14.2).
export function postReadSubject(token: string, subjectType: string, subjectId: string): Promise<unknown> {
  return request(BASE + '/notifications/read-subject', { method: 'POST', token, body: { subject_type: subjectType, subject_id: subjectId } });
}

// Тіло — лише задані ключі: без вкладки — усе, як було.
export function postReadAll(token: string, tab?: 'important' | 'activity', source?: 'work_items'): Promise<unknown> {
  const body: { tab?: string; source?: string } = {};
  if (tab) body.tab = tab;
  if (source) body.source = source;
  return request(BASE + '/notifications/read-all', { method: 'POST', token, body });
}
