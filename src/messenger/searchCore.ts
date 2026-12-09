// MM-7h3 (Л5): чисте ядро пошуку повідомлень (GET /messages/search, §5.11) — розбір відповіді, тіло для показу,
// уривок навколо збігу, назва розмови, злиття сторінок. Чистий модуль без залежностей застосунку: tests/search.test.ts.
import { parseForwarded, splitCode } from './richText.ts';

export const MIN_QUERY = 3;

export type Found = {
  id: number;
  conversation_id: number;
  conversation_title: string | null;
  author: { user_id: number | null; name: string | null; avatar_url: string | null };
  body: string;
  created_at: string;
};

const isObj = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v);
const int = (v: unknown): number | null => (typeof v === 'number' && Number.isSafeInteger(v) ? v : null);
const str = (v: unknown): string | null => (typeof v === 'string' && v !== '' ? v : null);

// Кривий корінь → null; рядок без числових id / conversation_id чи без рядкових body / created_at — пропустити.
export function parseResults(data: unknown): { results: Found[]; nextBefore: number | null; hasMore: boolean } | null {
  if (!isObj(data) || !Array.isArray(data.results)) return null;
  const results: Found[] = [];
  for (const r of data.results) {
    if (!isObj(r)) continue;
    const id = int(r.id);
    const cid = int(r.conversation_id);
    if (id === null || cid === null || typeof r.body !== 'string' || typeof r.created_at !== 'string') continue;
    const a = isObj(r.author) ? r.author : {};
    results.push({
      id,
      conversation_id: cid,
      conversation_title: str(r.conversation_title),
      author: { user_id: int(a.user_id), name: str(a.name), avatar_url: str(a.avatar_url) },
      body: r.body,
      created_at: r.created_at,
    });
  }
  const nb = int(data.next_before);
  return { results, nextBefore: nb !== null && nb > 0 ? nb : null, hasMore: data.has_more === true };
}

// Тіло для показу: без заголовка пересланого, код без лапок, згадки «@…» (імен пошук не віддає), пробіли згорнуто.
export function searchText(body: string): string {
  const fwd = parseForwarded(body);
  const text = fwd ? fwd.rest : body;
  const joined = splitCode(text).map((p) => (p.type === 'block' ? ' ' + p.value + ' ' : p.value)).join('');
  return joined.replace(/@\[id:\d+\]/g, '@…').replace(/\s+/g, ' ').trim();
}

// Перше входження q без регістру; вікно до max знаків навколо, «…» на обрізаних краях.
export function snippet(text: string, q: string, max = 120): { before: string; match: string; after: string } {
  const needle = q.trim().toLocaleLowerCase('uk');
  const idx = needle === '' ? -1 : text.toLocaleLowerCase('uk').indexOf(needle);
  if (idx < 0) return { before: text.length > max ? text.slice(0, max) + '…' : text, match: '', after: '' };
  const len = needle.length;
  const room = Math.max(0, max - len);
  let start = Math.max(0, idx - Math.floor(room / 2));
  const end = Math.min(text.length, start + Math.max(max, len));
  start = Math.max(0, Math.min(start, end - Math.max(max, len)));
  return {
    before: (start > 0 ? '…' : '') + text.slice(start, idx),
    match: text.slice(idx, idx + len),
    after: text.slice(idx + len, end) + (end < text.length ? '…' : ''),
  };
}

export function resultTitle(f: Found, list: readonly { id: number; title: string }[]): string {
  if (f.conversation_title) return f.conversation_title;
  const c = list.find((x) => x.id === f.conversation_id);
  return c && c.title ? c.title : 'Особиста розмова';
}

// Без повторів за id, новіші першими (id росте з часом).
export function mergeResults(a: readonly Found[], b: readonly Found[]): Found[] {
  const seen = new Map<number, Found>();
  for (const f of [...a, ...b]) if (!seen.has(f.id)) seen.set(f.id, f);
  return [...seen.values()].sort((x, y) => y.id - x.id);
}
