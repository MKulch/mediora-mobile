// MM-9g (Л4): чисте ядро документа опису — без Tiptap, RN і DOM (тест tests/richEditor.test.ts).
// Контракт — Медіора docs/mobile/MOBILE.md §5.13.20 (профіль опису, МП-Х7) і §5.13.10 (збереження з description_rev).
// Невідомі вузли й позначки (не з профілю) редактор не відкриває: unknownIn — попередження, stripUnknown — прибирання.
import { EDIT_FALLBACK, NO_LINK, editError } from '../tasks/taskEdit.ts';

export type DocNode = { type?: unknown; attrs?: Record<string, unknown>; content?: unknown[]; marks?: unknown[]; text?: unknown; [k: string]: unknown };

export const KNOWN_NODES: readonly string[] = [
  'doc', 'paragraph', 'text', 'hardBreak', 'heading', 'blockquote', 'bulletList', 'orderedList', 'listItem', 'codeBlock',
  'horizontalRule', 'table', 'tableRow', 'tableCell', 'tableHeader', 'image', 'mention',
];
export const KNOWN_MARKS: readonly string[] = ['bold', 'italic', 'underline', 'strike', 'code', 'link', 'textStyle'];

// Вузли, вміст яких — рядок (текст, згадки, переноси); решта — блоки.
const INLINE_PARENTS = new Set(['paragraph', 'heading', 'codeBlock']);
// Контейнер, якому потрібен хоч один блок: порожній — порожній абзац.
const NEED_BLOCK = new Set(['doc', 'blockquote', 'listItem', 'tableCell', 'tableHeader']);
// Контейнер лише з певних дітей: порожній — геть.
const DROP_EMPTY = new Set(['bulletList', 'orderedList', 'table', 'tableRow']);

export const DESC_MAX_BYTES = 200000;

// Дозволені адреси посилань профілю (той самий вираз, що isAllowedHref вебу; схема реекспортує звідси).
export function isAllowedHref(url: unknown): boolean {
  return typeof url === 'string' && /^(https?:\/\/|mailto:|tel:)/i.test(url);
}

function isObj(v: unknown): v is DocNode {
  return typeof v === 'object' && v !== null && !Array.isArray(v);
}
const typeOf = (n: DocNode): string => (typeof n.type === 'string' ? n.type : '');
const kidsOf = (n: DocNode): unknown[] => (Array.isArray(n.content) ? n.content : []);

export function unknownIn(doc: unknown): string[] {
  const out = new Set<string>();
  const walk = (v: unknown, depth: number) => {
    if (!isObj(v) || depth > 64) return;
    const t = typeOf(v);
    if (!KNOWN_NODES.includes(t)) out.add(t || '?');
    if (Array.isArray(v.marks)) {
      for (const m of v.marks) {
        const mt = isObj(m) ? typeOf(m) : '';
        if (!KNOWN_MARKS.includes(mt)) out.add(mt || '?');
      }
    }
    for (const k of kidsOf(v)) walk(k, depth + 1);
  };
  walk(doc, 0);
  return [...out];
}

// Увесь текст усередині вузла (вузли й рядки — як є, без розмітки).
function textIn(v: unknown, depth = 0): string {
  if (!isObj(v) || depth > 64) return '';
  if (typeOf(v) === 'text') return typeof v.text === 'string' ? v.text : '';
  if (typeOf(v) === 'mention') {
    const l = v.attrs?.label;
    return typeof l === 'string' && l !== '' ? '@' + l : '';
  }
  return kidsOf(v).map((k) => textIn(k, depth + 1)).join(isBlockish(v) ? '\n' : '');
}
function isBlockish(v: DocNode): boolean {
  return !INLINE_PARENTS.has(typeOf(v)) && typeOf(v) !== 'text';
}

const para = (text: string): DocNode => (text !== '' ? { type: 'paragraph', content: [{ type: 'text', text }] } : { type: 'paragraph' });

function cleanMarks(marks: unknown): unknown[] | undefined {
  if (!Array.isArray(marks)) return undefined;
  const kept = marks.filter((m) => isObj(m) && KNOWN_MARKS.includes(typeOf(m)));
  return kept.length > 0 ? kept : undefined;
}

// Атрибута src у профілі немає (картинка — лише attachmentId); геть будь-де.
function cleanAttrs(attrs: unknown): Record<string, unknown> | undefined {
  if (!isObj(attrs)) return undefined;
  const { src: _src, ...rest } = attrs as Record<string, unknown>;
  return rest;
}

function stripInline(list: unknown[], depth: number): DocNode[] {
  const out: DocNode[] = [];
  for (const k of list) {
    if (!isObj(k)) continue;
    const t = typeOf(k);
    if (KNOWN_NODES.includes(t) && (t === 'text' || t === 'hardBreak' || t === 'mention')) {
      if (t === 'text' && (typeof k.text !== 'string' || k.text === '')) continue;
      const n: DocNode = { ...k };
      const marks = cleanMarks(k.marks);
      if (marks) n.marks = marks; else delete n.marks;
      if (k.attrs !== undefined) n.attrs = cleanAttrs(k.attrs);
      out.push(n);
      continue;
    }
    // Невідомий (чи блок не на своєму місці) inline — його текст.
    const text = textIn(k, depth + 1);
    if (text !== '') out.push({ type: 'text', text });
  }
  return out;
}

function stripBlocks(list: unknown[], parent: string, depth: number): DocNode[] {
  const out: DocNode[] = [];
  for (const k of list) {
    if (!isObj(k)) continue;
    const t = typeOf(k);
    if (KNOWN_NODES.includes(t) && t !== 'text' && t !== 'hardBreak' && t !== 'mention' && t !== 'doc') {
      const n = stripNode(k, depth + 1);
      if (n) out.push(n);
      continue;
    }
    // Невідомий блок — абзац з його текстом (порожній — геть); у списку / таблиці — у відповідній обгортці.
    const text = textIn(k, depth + 1).replace(/^\n+|\n+$/g, '');
    if (text.trim() === '') continue;
    const p = para(text);
    if (parent === 'bulletList' || parent === 'orderedList') out.push({ type: 'listItem', content: [p] });
    else if (parent === 'tableRow') out.push({ type: 'tableCell', content: [p] });
    else if (parent === 'table') out.push({ type: 'tableRow', content: [{ type: 'tableCell', content: [p] }] });
    else out.push(p);
  }
  return out;
}

function stripNode(n: DocNode, depth: number): DocNode | null {
  const t = typeOf(n);
  const out: DocNode = { ...n };
  if (n.attrs !== undefined) out.attrs = cleanAttrs(n.attrs);
  const marks = cleanMarks(n.marks);
  if (marks) out.marks = marks; else delete out.marks;
  if (!Array.isArray(n.content)) {
    if (DROP_EMPTY.has(t)) return null;
    if (NEED_BLOCK.has(t)) out.content = [para('')];
    return out;
  }
  const kids = INLINE_PARENTS.has(t) ? stripInline(n.content, depth) : stripBlocks(n.content, t, depth);
  if (kids.length === 0) {
    if (DROP_EMPTY.has(t)) return null;
    if (NEED_BLOCK.has(t)) out.content = [para('')];
    else delete out.content;
    return out;
  }
  out.content = kids;
  return out;
}

export function stripUnknown(doc: unknown): DocNode {
  if (!isObj(doc) || typeOf(doc) !== 'doc') return { type: 'doc', content: [para('')] };
  return stripNode(doc, 0) ?? { type: 'doc', content: [para('')] };
}

export function isEmptyDoc(doc: unknown): boolean {
  let empty = true;
  const walk = (v: unknown, depth: number) => {
    if (!empty || !isObj(v) || depth > 64) return;
    const t = typeOf(v);
    if (t === 'image' || t === 'mention') { empty = false; return; }
    if (t === 'text' && typeof v.text === 'string' && v.text.trim() !== '') { empty = false; return; }
    for (const k of kidsOf(v)) walk(k, depth + 1);
  };
  walk(doc, 0);
  return empty;
}

// Глибоке порівняння JSON (порядок ключів не важить; undefined = відсутній ключ).
export function sameDoc(a: unknown, b: unknown): boolean {
  if (a === b) return true;
  if (Array.isArray(a) || Array.isArray(b)) {
    if (!Array.isArray(a) || !Array.isArray(b) || a.length !== b.length) return false;
    return a.every((x, i) => sameDoc(x, b[i]));
  }
  if (isObj(a) && isObj(b)) {
    const ka = Object.keys(a).filter((k) => a[k] !== undefined);
    const kb = Object.keys(b).filter((k) => b[k] !== undefined);
    if (ka.length !== kb.length) return false;
    return ka.every((k) => Object.prototype.hasOwnProperty.call(b, k) && sameDoc(a[k], b[k]));
  }
  return false;
}

export function imageIds(doc: unknown): string[] {
  const out: string[] = [];
  const walk = (v: unknown, depth: number) => {
    if (!isObj(v) || depth > 64) return;
    if (typeOf(v) === 'image') {
      const raw = v.attrs?.attachmentId;
      const id = typeof raw === 'number' && Number.isInteger(raw) ? String(raw) : typeof raw === 'string' ? raw : null;
      if (id && /^[0-9]+$/.test(id) && !out.includes(id)) out.push(id);
    }
    for (const k of kidsOf(v)) walk(k, depth + 1);
  };
  walk(doc, 0);
  return out;
}

export function docBytes(doc: unknown): number {
  const s = JSON.stringify(doc) ?? '';
  let n = 0;
  for (let i = 0; i < s.length; i++) {
    const c = s.charCodeAt(i);
    if (c < 0x80) n += 1;
    else if (c < 0x800) n += 2;
    else if (c >= 0xd800 && c <= 0xdbff && i + 1 < s.length) { n += 4; i++; }
    else n += 3;
  }
  return n;
}

// Тіло PATCH опису (§5.13.10): документ (порожній → null — зняти опис) і версія, з якою відкрили правку.
export function saveBody(doc: unknown, rev: number): { description_doc: unknown; description_rev: number } {
  return { description_doc: isEmptyDoc(doc) ? null : doc, description_rev: rev };
}

// Документ із простого тексту (опис без документа): порожній рядок — межа абзацу; переноси всередині — hardBreak.
export function docFromText(text: string | null): DocNode {
  const paras = (text ?? '').replace(/\r\n?/g, '\n').split(/\n[ \t]*\n/).map((p) => p.replace(/^\n+|\n+$/g, ''))
    .filter((p) => p.trim() !== '');
  if (paras.length === 0) return { type: 'doc', content: [para('')] };
  return {
    type: 'doc',
    content: paras.map((p) => {
      const lines = p.split('\n');
      const content: DocNode[] = [];
      lines.forEach((l, i) => {
        if (i > 0) content.push({ type: 'hardBreak' });
        if (l !== '') content.push({ type: 'text', text: l });
      });
      return { type: 'paragraph', content };
    }),
  };
}

const pad = (n: number) => String(n).padStart(2, '0');

// 409 description_conflict (§5.13.10): { description_rev, changed_by, changed_by_name, changed_at }; changed_by: null — Софі.
export function conflictText(body: unknown, now: Date): string {
  const o = isObj(body) ? body : {};
  const name = typeof o.changed_by_name === 'string' && o.changed_by_name.trim() !== '' ? o.changed_by_name.trim()
    : o.changed_by === null ? 'Софі' : null;
  const at = typeof o.changed_at === 'string' ? new Date(o.changed_at) : null;
  const d = at && !Number.isNaN(at.getTime()) ? at : now;
  const when = `${pad(d.getDate())}.${pad(d.getMonth() + 1)} ${pad(d.getHours())}:${pad(d.getMinutes())}`;
  return `Опис змінено: ${name ? name + ', ' : ''}${when}. Твої зміни ще не збережено.`;
}

export const DESC_TOO_LARGE = 'Опис завеликий.';
export const ONLY_IMAGES = 'Можна вставити лише зображення.';
const REJECTED = 'Медіора не прийняла опис. Спробуй прибрати незвичне форматування.';

// Тексти відмов опису й картинки опису (Л13) — поверх editError.
export function descError(code: string | null, status: number | null, body?: unknown): string {
  if (code === 'bad_description') {
    const reason = isObj(body) ? body.reason : null;
    if (reason === 'too_large') return DESC_TOO_LARGE;
    if (reason === 'foreign_attachment') return 'Картинка не з цього завдання — прибери її і збережи ще раз.';
    return REJECTED;
  }
  if (code === 'rich_text_unavailable') return 'Медіора зараз не може зберегти опис. Спробуй пізніше.';
  if (code === 'description_rev_required' || code === 'bad_description_rev') return EDIT_FALLBACK;
  if (code === 'inline_one_file' || code === 'bad_inline_type') return ONLY_IMAGES;
  if (code === 'client_key_conflict' || code === 'bad_client_key') return EDIT_FALLBACK;
  if (code === 'retries_exhausted') return NO_LINK;
  return editError(code, status);
}
