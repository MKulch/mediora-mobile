// MM-7h5 (Л7): чисте ядро «Медіа · Файли · Посилання» розмови — розбір GET /conversations/:id/shared (§5.11.1),
// посилання з тексту, групи за місяцями, злиття сторінок, підпис файлу. Без react-native / expo: tests/shared.test.ts.
import { timeLabel } from './messengerCore.ts';
import { isPlayableVideo, safeHref, splitLinks } from './richText.ts';
import { fileSize, type Attachment } from './threadCore.ts';

export type SharedKind = 'media' | 'files' | 'links';
type Author = { id: number | null; name: string | null };
export type SharedFile = {
  id: number; original_filename: string | null; mime_type: string | null; byte_size: number | null;
  message_id: number; created_at: string; author: Author;
};
export type SharedLink = { id: number; body: string; created_at: string; author: Author };
export type SharedPage = { items: SharedFile[] | SharedLink[]; nextBefore: number | null; hasMore: boolean };

type Obj = Record<string, unknown>;
const isObj = (v: unknown): v is Obj => typeof v === 'object' && v !== null && !Array.isArray(v);
const int = (v: unknown): number | null => (typeof v === 'number' && Number.isSafeInteger(v) && v > 0 ? v : null);
const str = (v: unknown): string | null => (typeof v === 'string' && v !== '' ? v : null);
const author = (v: unknown): Author => (isObj(v) ? { id: int(v.id), name: str(v.name) } : { id: null, name: null });

export function parseShared(kind: SharedKind, data: unknown): SharedPage | null {
  if (!isObj(data) || !Array.isArray(data.items)) return null;
  const nextBefore = int(data.next_before);
  const hasMore = data.has_more === true;
  if (kind === 'links') {
    const items: SharedLink[] = [];
    for (const r of data.items) {
      if (!isObj(r) || int(r.id) === null || typeof r.created_at !== 'string' || typeof r.body !== 'string') continue;
      items.push({ id: r.id as number, body: r.body, created_at: r.created_at, author: author(r.author) });
    }
    return { items, nextBefore, hasMore };
  }
  const items: SharedFile[] = [];
  for (const r of data.items) {
    if (!isObj(r) || int(r.id) === null || int(r.message_id) === null || typeof r.created_at !== 'string') continue;
    items.push({
      id: r.id as number, original_filename: str(r.original_filename), mime_type: str(r.mime_type),
      byte_size: typeof r.byte_size === 'number' && r.byte_size >= 0 ? r.byte_size : null,
      message_id: r.message_id as number, created_at: r.created_at, author: author(r.author),
    });
  }
  return { items, nextBefore, hasMore };
}

// Кожне посилання з тексту — окремим рядком; небезпечну адресу (не http/https) — пропустити.
export function linkRows(items: readonly SharedLink[]): { key: string; href: string; text: string; msg: SharedLink }[] {
  const out: { key: string; href: string; text: string; msg: SharedLink }[] = [];
  for (const msg of items) {
    // MM-7h7 (Л2): запасний рубіж — елемент іншої вкладки (без рядкового body) пропускаємо, не падаємо.
    if (typeof (msg as { body?: unknown }).body !== 'string') continue;
    let n = 0;
    for (const p of splitLinks(msg.body)) {
      if (p.type !== 'link') continue;
      const href = safeHref(p.href);
      if (href === null) continue;
      out.push({ key: `${msg.id}:${n++}`, href, text: p.value, msg });
    }
  }
  return out;
}

const MONTHS = ['Січень', 'Лютий', 'Березень', 'Квітень', 'Травень', 'Червень', 'Липень', 'Серпень', 'Вересень', 'Жовтень', 'Листопад', 'Грудень'];

// Місцевий час телефона.
export function monthLabel(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return 'Без дати';
  return `${MONTHS[d.getMonth()]} ${d.getFullYear()}`;
}

export function groupByMonth<T extends { created_at: string }>(items: readonly T[]): { key: string; label: string; items: T[] }[] {
  const out: { key: string; label: string; items: T[] }[] = [];
  for (const it of items) {
    const label = monthLabel(it.created_at);
    const last = out[out.length - 1];
    if (last && last.label === label) last.items.push(it);
    else out.push({ key: `${label}:${out.length}`, label, items: [it] });
  }
  return out;
}

export function mergeShared<T extends { id: number }>(a: readonly T[], b: readonly T[]): T[] {
  const seen = new Set(a.map((x) => x.id));
  const out = a.slice();
  for (const x of b) {
    if (seen.has(x.id)) continue;
    seen.add(x.id);
    out.push(x);
  }
  return out;
}

export function toAttachment(f: SharedFile): Attachment {
  return { id: f.id, mime_type: f.mime_type, original_filename: f.original_filename, byte_size: f.byte_size };
}

// MM-7h6 (Л2): відео в «Медіа» — як сервер (МП-8b): головний тип mime до «;», без пробілів і регістру, починається з video/.
export function isVideoItem(f: { mime_type: string | null }): boolean {
  return (f.mime_type ?? '').split(';')[0].trim().toLowerCase().startsWith('video/');
}

// У переглядач — картинки й відео, яке телефон програє (порядок вхідний); at: id елемента → індекс у viewer.
// Непрогравне відео (webm, 3gpp…) — поза viewer і at: його відкриває системний застосунок.
export function mediaPlan(items: readonly SharedFile[]): { viewer: Attachment[]; at: Map<number, number> } {
  const viewer: Attachment[] = [];
  const at = new Map<number, number>();
  for (const f of items) {
    const a = toAttachment(f);
    if (isVideoItem(f) && !isPlayableVideo(a)) continue;
    at.set(f.id, viewer.length);
    viewer.push(a);
  }
  return { viewer, at };
}

export function fileMeta(f: SharedFile, now: Date): string {
  return [fileSize(f.byte_size), f.author.name ?? '', timeLabel(f.created_at, now)].filter((x) => x !== '').join(' · ');
}
