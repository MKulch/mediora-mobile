// MM-7h (Л3): чисте ядро дій з повідомленням — що можна (реакції, відповісти, копіювати, редагувати, видалити,
// позначити непрочитаним), тексти для буфера й поля, цитата, оптимістична реакція, тексти помилок.
// Чистий модуль без залежностей застосунку: tests/actions.test.ts.
import { isInlineImage, isPlayableVideo, parseForwarded, splitCode } from './richText.ts';
import { renderBody, type Message } from './threadCore.ts';

// Набір сервера (lib/reactionTypes.js): 👍 ❤️ 😂 🎉 😮 😢 — escape-послідовностями, щоб FE0F у ❤️ не загубився.
export const REACTIONS = ['\u{1F44D}', '\u2764\uFE0F', '\u{1F602}', '\u{1F389}', '\u{1F62E}', '\u{1F622}'] as const;

export type MessageAction = 'reply' | 'copy' | 'copyCode' | 'forward' | 'edit' | 'delete' | 'unread';

const MENTION = /@\[id:(\d+)\]/g;
const named = (m: Message, s: string) => s.replace(MENTION, (_, id: string) => (m.mentions[id] ? `@${m.mentions[id]}` : '@…'));
const parts = (m: Message) => splitCode(parseForwarded(m.body)?.rest ?? m.body);

const live = (m: Message) => m.system_event === undefined && !m.deleted;

export function canReact(m: Message): boolean {
  return live(m);
}

// Текст як у бульбашці: згадки іменами, код без зворотних лапок, у пересланого — лише тіло.
export function copyText(m: Message): string {
  if (m.body === null) return '';
  let s = '';
  let gap = false;
  for (const p of parts(m)) {
    const v = named(m, p.value);
    if (p.type === 'block') {
      if (s && !s.endsWith('\n')) s += '\n';
      s += v;
      gap = true;
    } else {
      if (gap && v && !v.startsWith('\n')) s += '\n';
      s += v;
      gap = false;
    }
  }
  return s.trim();
}

export function codeText(m: Message): string {
  return parts(m).flatMap((p) => (p.type === 'block' ? [named(m, p.value)] : [])).join('\n\n');
}

export function messageActions(m: Message): MessageAction[] {
  if (!live(m)) return [];
  const out: MessageAction[] = ['reply'];
  const mine = m.author.is_me;
  if (copyText(m) !== '') out.push('copy');
  if (parts(m).some((p) => p.type === 'block')) out.push('copyCode');
  // MM-7h5 (Л2): переслати — живе не системне з текстом чи файлами, своє й чуже (§5.11.1).
  if ((m.body ?? '').trim() !== '' || m.attachments.length > 0) out.push('forward');
  if (mine && (m.body ?? '').trim() !== '' && parseForwarded(m.body) === null) out.push('edit');
  if (mine) out.push('delete');
  if (!mine) out.push('unread');
  return out;
}

export function editText(m: Message): string {
  return renderBody(m);
}

// @<ім'я> → @[id:N]; довші імена першими («Іван Петренко» раніше за «Іван»); без RegExp з імені.
export function restoreMentions(text: string, mentions: Record<string, string>): string {
  const list = Object.entries(mentions).filter(([, name]) => name !== '').sort((a, b) => b[1].length - a[1].length);
  let s = text;
  for (const [id, name] of list) s = s.split('@' + name).join(`@[id:${id}]`);
  return s;
}

// MM-7h7 (Л6): згадки в полі вводу — як `composerMentions` у вебі.
// «@» на початку тексту чи після пробілу / переносу; від нього до каретки — без пробілу й переносу, ≤ 40 знаків.
export const MENTION_QUERY_MAX = 40;
export const MENTION_LIST_MAX = 20;

export function mentionQuery(text: string, caret: number): { start: number; q: string } | null {
  const end = Math.min(Math.max(caret, 0), text.length);
  const head = text.slice(0, end);
  const start = head.lastIndexOf('@');
  if (start < 0) return null;
  const before = start === 0 ? '' : head[start - 1];
  if (start > 0 && before !== ' ' && before !== '\n' && before !== '\t') return null;
  const q = head.slice(start + 1);
  if (q.length > MENTION_QUERY_MAX || /[\s]/.test(q)) return null;
  return { start, q };
}

export type MentionCandidate = { id: number | null; name: string; avatar_url: string | null; insert: string };

// Учасники без себе й без Софі-учасника; фільтр — входження q в ім'я без регістру; порядок сервера; до 20.
// sofi — першим пункт «Софі» (текст без маркера), якщо q порожній або «софі» / «sofi» починається з q.
export function mentionCandidates(
  people: readonly { user_id: number; name: string; avatar_url: string | null; is_me: boolean; is_sofi: boolean }[],
  q: string, sofi: boolean,
): MentionCandidate[] {
  const needle = q.toLocaleLowerCase();
  const out: MentionCandidate[] = [];
  if (sofi && ('софі'.startsWith(needle) || 'sofi'.startsWith(needle))) {
    out.push({ id: null, name: 'Софі', avatar_url: null, insert: '@Софі ' });
  }
  for (const p of people) {
    if (out.length >= MENTION_LIST_MAX) break;
    if (p.is_me || p.is_sofi || p.name === '') continue;
    if (needle !== '' && !p.name.toLocaleLowerCase().includes(needle)) continue;
    out.push({ id: p.user_id, name: p.name, avatar_url: p.avatar_url, insert: '@' + p.name + ' ' });
  }
  return out;
}

// Заміняє «@q» на insert; каретка — одразу після вставки. Текст після каретки лишається.
export function applyMention(text: string, at: { start: number; q: string }, caret: number, insert: string): { text: string; caret: number } {
  const end = Math.max(at.start + 1 + at.q.length, Math.min(caret, text.length));
  const next = text.slice(0, at.start) + insert + text.slice(end);
  return { text: next, caret: at.start + insert.length };
}

// Тіло на сервер: маркери @[id:N] лише для обраних цього разу (id → ім'я); ручне «@Ім'я» без вибору — текст.
export function wireBody(text: string, picked: Record<string, string>): string {
  return restoreMentions(text, picked);
}

export function replyPreview(m: Message): { author: string; text: string } {
  const author = m.author.is_me ? 'Ти' : m.author.name ?? 'Невідомий';
  const line = copyText(m).split('\n').map((x) => x.trim()).find((x) => x !== '');
  if (line) return { author, text: line.length > 100 ? line.slice(0, 100) + '…' : line };
  if (m.attachments.some(isInlineImage)) return { author, text: 'Фото' };
  if (m.attachments.some(isPlayableVideo)) return { author, text: 'Відео' };
  const f = m.attachments[0];
  if (f) return { author, text: f.original_filename || 'Повідомлення' };
  return { author, text: 'Повідомлення' };
}

export function toggleReaction(m: Message, glyph: string): Message {
  const i = m.reactions.findIndex((r) => r.glyph === glyph);
  const r = i >= 0 ? m.reactions[i] : null;
  let reactions: Message['reactions'];
  if (r && r.mine) {
    reactions = r.count - 1 <= 0
      ? m.reactions.filter((_, j) => j !== i)
      : m.reactions.map((x, j) => (j === i ? { ...x, count: x.count - 1, mine: false } : x));
  } else if (r) {
    reactions = m.reactions.map((x, j) => (j === i ? { ...x, count: x.count + 1, mine: true } : x));
  } else {
    reactions = [...m.reactions, { glyph, count: 1, mine: true }];
  }
  return { ...m, reactions };
}

// MM-7h5 (Л5): хто поставив реакцію — GET /reactions/message/:id/:glyph/users (найраніші першими).
export type ReactionUser = { userId: number | null; name: string; avatar_url: string | null };

export function parseReactionUsers(data: unknown): ReactionUser[] | null {
  if (typeof data !== 'object' || data === null || Array.isArray(data)) return null;
  const users = (data as Record<string, unknown>).users;
  if (!Array.isArray(users)) return null;
  const out: ReactionUser[] = [];
  for (const u of users) {
    if (typeof u !== 'object' || u === null) continue;
    const r = u as Record<string, unknown>;
    if (typeof r.name !== 'string') continue;
    const id = r.userId;
    out.push({
      userId: typeof id === 'number' && Number.isSafeInteger(id) && id > 0 ? id : null,
      name: r.name,
      avatar_url: typeof r.avatar_url === 'string' && r.avatar_url !== '' ? r.avatar_url : null,
    });
  }
  return out;
}

// Вкладка «Усі»: у порядку реакцій повідомлення, у реакції — порядок сервера; людина з двома реакціями — двома рядками.
export function allReactors(byGlyph: ReadonlyMap<string, ReactionUser[]>, order: readonly string[]): { user: ReactionUser; glyph: string }[] {
  return order.flatMap((glyph) => (byGlyph.get(glyph) ?? []).map((user) => ({ user, glyph })));
}

const FALLBACK = {
  edit: 'Не вдалося змінити повідомлення.',
  delete: 'Не вдалося видалити повідомлення.',
  react: 'Не вдалося поставити реакцію.',
  unread: 'Не вдалося позначити непрочитаним.',
} as const;

export function actionError(kind: 'edit' | 'delete' | 'react' | 'unread', code: string, serverMessage: string | null): string {
  if (serverMessage) return serverMessage;
  if (code === 'network') return "Немає зв'язку.";
  return FALLBACK[kind];
}
