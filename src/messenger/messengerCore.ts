// MM-7a (Л3): чисте ядро списку чатів — розбір відповіді GET /conversations (§5.11.2), фільтри, тексти рядка.
// Без react-native / expo: тестується node --experimental-strip-types. Порядок і лічильники — як віддав сервер (правило 403).

export type LastMessage = {
  body: string | null;
  deleted: boolean;
  attachment_count: number;
  attachment_name: string | null;
  author_name: string | null;
  created_at: string;
  system_event?: string;
};

export type Conversation = {
  id: number;
  type: string;
  title: string;
  avatar_url: string | null;
  unread_count: number;
  muted: boolean;
  pinned: boolean;
  last_read_message_id: number | null;
  updated_at: string | null;
  last_message: LastMessage | null;
  // MM-7h5 (Л2): співрозмовник особистої розмови — щоб відсіяти чат із Софі серед цілей «Переслати».
  peer_user_id: number | null;
};

export type ChatFilter = 'all' | 'unread' | 'groups';
export type WaitingTag = 'mention' | 'question' | 'direct';

type Obj = Record<string, unknown>;
const isObj = (v: unknown): v is Obj => typeof v === 'object' && v !== null && !Array.isArray(v);
const str = (v: unknown): string | null => (typeof v === 'string' ? v : null);
const num = (v: unknown): number | null => (typeof v === 'number' && Number.isFinite(v) ? v : null);

function parseLastMessage(v: unknown): LastMessage | null {
  if (!isObj(v) || typeof v.created_at !== 'string') return null;
  const m: LastMessage = {
    body: str(v.body),
    deleted: v.deleted === true,
    attachment_count: num(v.attachment_count) ?? 0,
    attachment_name: str(v.attachment_name),
    author_name: str(v.author_name),
    created_at: v.created_at,
  };
  if (typeof v.system_event === 'string') m.system_event = v.system_event;
  return m;
}

export function parseConversations(data: unknown): Conversation[] {
  if (!isObj(data) || !Array.isArray(data.conversations)) return [];
  const out: Conversation[] = [];
  for (const r of data.conversations) {
    if (!isObj(r)) continue;
    const id = num(r.id);
    if (id === null) continue;
    const unread = num(r.unread_count);
    out.push({
      id,
      type: str(r.type) ?? 'direct',
      title: str(r.title) ?? '',
      avatar_url: str(r.avatar_url),
      unread_count: unread !== null && unread > 0 ? unread : 0,
      muted: r.muted === true,
      pinned: r.pinned === true,
      last_read_message_id: num(r.last_read_message_id),
      updated_at: str(r.updated_at),
      last_message: parseLastMessage(r.last_message),
      peer_user_id: typeof r.peer_user_id === 'number' && Number.isSafeInteger(r.peer_user_id) && r.peer_user_id > 0 ? r.peer_user_id : null,
    });
  }
  return out;
}

// MM-7h5 (Л2): цілі «Переслати» — лише особисті й групи, без поточної і без чату з Софі; фільтр за назвою; порядок сервера.
export function forwardTargets(list: readonly Conversation[], fromId: number, sofiId: number | null, q: string): Conversation[] {
  const needle = q.trim().toLocaleLowerCase('uk');
  return list.filter((c) => (c.type === 'direct' || c.type === 'group')
    && c.id !== fromId
    && !(sofiId !== null && c.type === 'direct' && c.peer_user_id === sofiId)
    && (needle === '' || c.title.toLocaleLowerCase('uk').includes(needle)));
}

export function filterConversations(list: readonly Conversation[], f: ChatFilter): Conversation[] {
  if (f === 'unread') return list.filter((c) => c.unread_count > 0);
  if (f === 'groups') return list.filter((c) => c.type !== 'direct');
  return list.slice();
}

// MM-7h4 (Л7): прочитано локально — курсор лише вперед; лічильник гасне лише коли прочитано все.
export function readLocal(c: Conversation, upTo: number, all: boolean): Conversation {
  return { ...c, last_read_message_id: Math.max(c.last_read_message_id ?? upTo, upTo), unread_count: all ? 0 : c.unread_count };
}

export function unreadChats(list: readonly Conversation[]): number {
  return list.filter((c) => c.unread_count > 0 && !c.muted).length;
}

export function badgeText(n: number): string | undefined {
  if (!(n > 0)) return undefined;
  return n > 99 ? '99+' : String(n);
}

export function previewText(c: Conversation): string {
  const m = c.last_message;
  if (!m) return 'Повідомлень ще немає';
  if (m.deleted) return 'Повідомлення видалено';
  const body = (m.body ?? '').replace(/\s+/g, ' ').trim();
  if (m.system_event !== undefined) return body;
  let text = body;
  if (!text && m.attachment_count === 1) {
    const name = (m.attachment_name ?? '').trim();
    text = name ? `Файл: ${name}` : 'Файл без назви';
  } else if (!text && m.attachment_count > 1) {
    text = `Файлів: ${m.attachment_count}`;
  }
  const first = c.type !== 'direct' ? (m.author_name ?? '').trim().split(/\s+/)[0] : '';
  return first ? `${first}: ${text}` : text;
}

const WEEKDAYS = ['Нд', 'Пн', 'Вт', 'Ср', 'Чт', 'Пт', 'Сб'];
const two = (n: number) => String(n).padStart(2, '0');

// Місцевий час телефона; дні — за календарними датами (опівночі), не за 24 год.
export function timeLabel(iso: string | null, now: Date): string {
  if (!iso) return '';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '';
  const day = new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime();
  const today = new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime();
  const days = Math.round((today - day) / 86400000);
  if (days <= 0) return `${two(d.getHours())}:${two(d.getMinutes())}`;
  if (days === 1) return 'Учора';
  if (days <= 6) return WEEKDAYS[d.getDay()];
  const dm = `${two(d.getDate())}.${two(d.getMonth() + 1)}`;
  return d.getFullYear() === now.getFullYear() ? dm : `${dm}.${two(d.getFullYear() % 100)}`;
}

function endsWithQuestion(c: Conversation): boolean {
  const m = c.last_message;
  if (!m || m.deleted || m.system_event !== undefined) return false;
  return (m.body ?? '').trim().endsWith('?');
}

export function waitingList(
  list: readonly Conversation[],
  mentioned: ReadonlySet<number>,
): { conversation: Conversation; tag: WaitingTag }[] {
  const out: { conversation: Conversation; tag: WaitingTag }[] = [];
  for (const c of list) {
    if (out.length >= 10) break;
    if (c.unread_count <= 0) continue;
    const mention = mentioned.has(c.id);
    if (c.muted && !mention) continue;
    let tag: WaitingTag;
    if (mention) tag = 'mention';
    else if (endsWithQuestion(c)) tag = 'question';
    else if (c.type === 'direct') tag = 'direct';
    else continue;
    out.push({ conversation: c, tag });
  }
  return out;
}

// Фото Медіори (відносні адреси з Bearer) — з MM-7d; до того ініціали.
export function avatarUri(url: string | null): string | null {
  return typeof url === 'string' && url.startsWith('https://') ? url : null;
}

export function rowLabel(c: Conversation, now: Date): string {
  let s = c.title;
  if (c.pinned) s += ', закріплено';
  if (c.muted) s += ', звук вимкнено';
  if (c.unread_count > 0) s += `, непрочитаних: ${c.unread_count}`;
  s += `. ${previewText(c)}`;
  const t = timeLabel(lastTime(c), now);
  if (t) s += `. ${t}`;
  return s;
}

// Час рядка — останнього повідомлення, без нього — оновлення розмови.
export function lastTime(c: Conversation): string | null {
  return c.last_message?.created_at ?? c.updated_at;
}

// MM-7c (Л6): збережений вибір «Чекають на тебе» — вимкнено лише явне 'off', решта → увімкнено.
export function parseShowWaiting(raw: unknown): boolean {
  return raw !== 'off';
}
