// MM-9b (Л4): чистий розбір документа опису завдання (JSON Tiptap, схема Медіори web/src/lib/richText/schema.js)
// у дерево показу — без RN і без HTML (тест tests/richDoc.test.ts). Посилання — лише http(s) / mailto / tel;
// колір — лише з палітри; невідомий вузол — його текст абзацом; глибина > 20 — гілка обривається.

export type RSpan = {
  text: string;
  bold: boolean;
  italic: boolean;
  strike: boolean;
  underline: boolean;
  code: boolean;
  href: string | null;
  color: string | null;
  mention: boolean;
};

export type RBlock =
  | { type: 'p'; spans: RSpan[] }
  | { type: 'h'; level: 1 | 2 | 3; spans: RSpan[] }
  | { type: 'ul'; items: RBlock[][] }
  | { type: 'ol'; start: number; items: RBlock[][] }
  | { type: 'quote'; children: RBlock[] }
  | { type: 'code'; text: string; language: string | null }
  | { type: 'hr' }
  | { type: 'img'; attachmentId: string; alt: string | null; width: number | null }
  | { type: 'table'; rows: { header: boolean; cells: RSpan[][] }[] };

const MAX_DEPTH = 20;
export const PALETTE: readonly string[] = ['gray', 'brown', 'orange', 'yellow', 'green', 'blue', 'purple', 'pink', 'red'];
const LANGUAGES: readonly string[] = ['1c', 'sql', 'json', 'xml', 'html', 'javascript', 'powershell', 'css'];
const SAFE_HREF = /^(https?:\/\/|mailto:|tel:)/i;

type Node = Record<string, unknown>;
const node = (v: unknown): Node | null => (v !== null && typeof v === 'object' && !Array.isArray(v) ? (v as Node) : null);
const kids = (n: Node): unknown[] => (Array.isArray(n.content) ? n.content : []);
const attrs = (n: Node): Node => node(n.attrs) ?? {};

export function safeDocHref(v: unknown): string | null {
  if (typeof v !== 'string') return null;
  const s = v.trim();
  return SAFE_HREF.test(s) ? s : null;
}

const plain = (text: string): RSpan => ({
  text, bold: false, italic: false, strike: false, underline: false, code: false, href: null, color: null, mention: false,
});

function textSpan(n: Node): RSpan | null {
  if (typeof n.text !== 'string' || n.text === '') return null;
  const s = plain(n.text);
  for (const m of Array.isArray(n.marks) ? n.marks : []) {
    const mk = node(m);
    if (!mk) continue;
    switch (mk.type) {
      case 'bold': s.bold = true; break;
      case 'italic': s.italic = true; break;
      case 'strike': s.strike = true; break;
      case 'underline': s.underline = true; break;
      case 'code': s.code = true; break;
      case 'link': s.href = safeDocHref(attrs(mk).href); break;
      case 'textStyle': {
        const c = attrs(mk).color;
        s.color = typeof c === 'string' && PALETTE.includes(c) ? c : null;
        break;
      }
      default: break;
    }
  }
  return s;
}

// Весь текст гілки (невідомий вузол, код) — без позначок.
function textOf(v: unknown, depth: number): string {
  const n = node(v);
  if (!n || depth > MAX_DEPTH) return '';
  if (n.type === 'text') return typeof n.text === 'string' ? n.text : '';
  if (n.type === 'hardBreak') return '\n';
  if (n.type === 'mention') return mentionText(n);
  return kids(n).map((k) => textOf(k, depth + 1)).join('');
}

function mentionText(n: Node): string {
  const label = attrs(n).label;
  return '@' + (typeof label === 'string' ? label : '');
}

function inline(content: unknown[], depth: number): RSpan[] {
  const out: RSpan[] = [];
  if (depth > MAX_DEPTH) return out;
  for (const k of content) {
    const n = node(k);
    if (!n) continue;
    if (n.type === 'text') {
      const s = textSpan(n);
      if (s) out.push(s);
    } else if (n.type === 'hardBreak') {
      out.push(plain('\n'));
    } else if (n.type === 'mention') {
      out.push({ ...plain(mentionText(n)), mention: true });
    } else {
      const t = textOf(n, depth + 1);
      if (t) out.push(plain(t));
    }
  }
  return out;
}

function clampInt(v: unknown, lo: number, hi: number): number | null {
  return typeof v === 'number' && Number.isFinite(v) && v >= lo && v <= hi ? v : null;
}

function listItems(n: Node, depth: number): RBlock[][] {
  const out: RBlock[][] = [];
  for (const k of kids(n)) {
    const li = node(k);
    if (!li) continue;
    out.push(li.type === 'listItem' ? blocks(kids(li), depth + 2) : blocks([li], depth + 1));
  }
  return out;
}

// Клітинка — її абзаци, злиті через \n.
function cell(n: Node, depth: number): RSpan[] {
  const out: RSpan[] = [];
  for (const k of kids(n)) {
    const p = node(k);
    if (!p) continue;
    const spans = p.type === 'paragraph' || p.type === 'heading' ? inline(kids(p), depth + 2) : [plain(textOf(p, depth + 1))].filter((s) => s.text !== '');
    if (out.length > 0 && spans.length > 0) out.push(plain('\n'));
    out.push(...spans);
  }
  return out;
}

function table(n: Node, depth: number): RBlock {
  const rows: { header: boolean; cells: RSpan[][] }[] = [];
  for (const r of kids(n)) {
    const row = node(r);
    if (!row || depth + 1 > MAX_DEPTH) continue;
    const cells: RSpan[][] = [];
    let header = false;
    for (const c of kids(row)) {
      const cn = node(c);
      if (!cn) continue;
      if (cn.type === 'tableHeader') header = true;
      cells.push(cell(cn, depth + 2));
    }
    if (cells.length > 0) rows.push({ header, cells });
  }
  return { type: 'table', rows };
}

function block(v: unknown, depth: number): RBlock | null {
  const n = node(v);
  if (!n || depth > MAX_DEPTH) return null;
  const a = attrs(n);
  switch (n.type) {
    case 'paragraph':
      return { type: 'p', spans: inline(kids(n), depth + 1) };
    case 'heading': {
      const lv = clampInt(a.level, 1, 6) ?? 1;
      return { type: 'h', level: (lv >= 3 ? 3 : lv) as 1 | 2 | 3, spans: inline(kids(n), depth + 1) };
    }
    case 'bulletList':
      return { type: 'ul', items: listItems(n, depth + 1) };
    case 'orderedList': {
      const st = typeof a.start === 'number' && Number.isInteger(a.start) && a.start >= 0 ? a.start : 1;
      return { type: 'ol', start: st, items: listItems(n, depth + 1) };
    }
    case 'blockquote':
      return { type: 'quote', children: blocks(kids(n), depth + 1) };
    case 'codeBlock': {
      const lang = typeof a.language === 'string' && LANGUAGES.includes(a.language) ? a.language : null;
      return { type: 'code', text: textOf(n, depth), language: lang };
    }
    case 'horizontalRule':
      return { type: 'hr' };
    case 'image': {
      const raw = a.attachmentId;
      const id = typeof raw === 'number' && Number.isInteger(raw) && raw > 0 ? String(raw)
        : typeof raw === 'string' && /^[0-9]+$/.test(raw) ? raw : null;
      if (!id) return null;
      return { type: 'img', attachmentId: id, alt: typeof a.alt === 'string' && a.alt !== '' ? a.alt : null, width: clampInt(a.width, 10, 100) };
    }
    case 'table':
      return table(n, depth);
    default: {
      // Невідомий вузол (чи вбудований на місці блоку) — його текст абзацом.
      const t = textOf(n, depth);
      return t.trim() !== '' ? { type: 'p', spans: [plain(t)] } : null;
    }
  }
}

function blocks(content: unknown[], depth: number): RBlock[] {
  const out: RBlock[] = [];
  if (depth > MAX_DEPTH) return out;
  for (const k of content) {
    const b = block(k, depth);
    if (b) out.push(b);
  }
  return out;
}

export function parseDoc(doc: unknown): RBlock[] {
  const n = node(doc);
  if (!n) return [];
  return blocks(kids(n), 1);
}

export function docIsEmpty(list: readonly RBlock[]): boolean {
  return list.every((b) => (b.type === 'p' || b.type === 'h') && b.spans.every((s) => s.text.trim() === ''));
}

// Запасний показ простого тексту: порожні рядки — межа абзацу.
export function plainBlocks(text: string | null): RBlock[] {
  if (!text) return [];
  return text.replace(/\r\n?/g, '\n').split(/\n[ \t]*\n/).map((p) => p.replace(/^\n+|\n+$/g, ''))
    .filter((p) => p.trim() !== '').map((p): RBlock => ({ type: 'p', spans: [plain(p)] }));
}

export function docSize(list: readonly RBlock[]): number {
  return list.length;
}
