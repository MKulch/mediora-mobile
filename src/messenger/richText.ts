// MM-7e (Л2): розмітка тіла повідомлення як у вебі Медіори (не контракт API — вигляд): код блоком і в рядку,
// посилання http(s) і www., плашка «Переслано». Чистий модуль без react-native / expo: tests/rich.test.ts.
import type { Attachment, Message } from './threadCore.ts';

export type CodePart = { type: 'text' | 'inline'; value: string } | { type: 'block'; value: string };
export type LinkPart = { type: 'text'; value: string } | { type: 'link'; href: string; value: string };
export type RichPart = LinkPart | { type: 'inline'; value: string };
export type RichBlock =
  | { kind: 'para'; parts: RichPart[] }
  | { kind: 'code'; text: string }
  | { kind: 'forward'; author: string; at: string; source: string | null };

// Довідник мов вебу (з синонімами); у застосунку мову не показуємо — лише відкидаємо рядок.
const LANGS = new Set(['1c', '1с', 'bsl', 'sql', 'json', 'xml', 'html', 'javascript', 'js', 'powershell', 'ps1', 'ps', 'css']);

// Код у рядку — одиночні зворотні лапки з обох боків, без переносу й інших лапок усередині, непорожній після обрізки;
// подвійні й довші серії — не код; невдала закривна стає відкривною для наступного.
function splitInline(text: string, out: CodePart[]): void {
  const ticks: number[] = [];
  for (let i = 0; i < text.length; i++) {
    if (text[i] !== '`') continue;
    let j = i;
    while (text[j + 1] === '`') j++;
    if (j === i) ticks.push(i);
    i = j;
  }
  let pos = 0;
  for (let k = 0; k + 1 < ticks.length; k++) {
    const a = ticks[k];
    const b = ticks[k + 1];
    const inner = text.slice(a + 1, b);
    if (/[`\n]/.test(inner) || inner.trim() === '') continue;
    if (a > pos) out.push({ type: 'text', value: text.slice(pos, a) });
    out.push({ type: 'inline', value: inner });
    pos = b + 1;
    k++;
  }
  if (pos < text.length) out.push({ type: 'text', value: text.slice(pos) });
}

export function splitCode(body: string | null): CodePart[] {
  const out: CodePart[] = [];
  if (!body) return out;
  let text = '';
  let i = 0;
  for (;;) {
    const open = body.indexOf('```', i);
    if (open < 0) break;
    const rest = body.slice(open + 3);
    const close = /\r?\n```|```\s*$/.exec(rest);
    if (!close) break;
    const end = open + 3 + close.index + close[0].length;
    let inner = rest.slice(0, close.index);
    const nl = inner.indexOf('\n');
    if (nl >= 0) {
      const first = inner.slice(0, nl).trim().toLowerCase();
      if (first === '' || LANGS.has(first)) inner = inner.slice(nl + 1);
    }
    if (inner.trim() === '') {
      text += body.slice(i, end);
      i = end;
      continue;
    }
    // Один перенос до блоку й один після поглинає блок.
    text += body.slice(i, open).replace(/\r?\n$/, '');
    if (text) splitInline(text, out);
    text = '';
    out.push({ type: 'block', value: inner.replace(/\r$/, '') });
    i = end;
    const after = /^\r?\n/.exec(body.slice(i));
    if (after) i += after[0].length;
  }
  text += body.slice(i);
  if (text) splitInline(text, out);
  return out;
}

// MM-7h8 (Л2): як веб і сервер Медіори (mentions.ts / conversationShared.js) — http(s), www і голий домен із закритого
// переліку закінчень. Група 2 — голий домен цілком, група 3 — лише хост. Без прапорця u і \p{…} (Hermes).
const BARE_TLD = '(?:com\\.ua|org\\.ua|net\\.ua|in\\.ua|kiev\\.ua|kyiv\\.ua|lviv\\.ua|ua|com|net|org|info|biz|io|eu|pl|de|dev|app|me|pro|online|shop|store|tech|site|cloud)';
const LINK = new RegExp('(https?:\\/\\/[^\\s<>"\']+|www\\.[^\\s<>"\']+)|(((?:[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\\.){1,10}' + BARE_TLD
  + ')(?![a-z0-9_@-]|\\.[a-z])(?::\\d{1,5})?(?:[/?#][^\\s<>"\']*)?)', 'gi');
const TRAIL = '.,;:!?)]}>"\'';
// Символ перед голим доменом, з яким це частина слова, пошти чи шляху, а не посилання.
const GLUE = '._/\\@+%=~&*#$^|`-';
const count = (s: string, ch: string) => s.split(ch).length - 1;
// Літера чи цифра будь-якої абетки.
const wordy = (ch: string | undefined) => !!ch && (/[0-9]/.test(ch) || ch.toLowerCase() !== ch.toUpperCase());

export function splitLinks(text: string): LinkPart[] {
  const out: LinkPart[] = [];
  if (typeof text !== 'string' || !text) return out;
  let pos = 0;
  LINK.lastIndex = 0;
  for (let m = LINK.exec(text); m; m = LINK.exec(text)) {
    const at = m.index;
    if (m[2] !== undefined) {
      const prev = at > 0 ? text[at - 1] : undefined;
      if ((prev !== undefined && (wordy(prev) || GLUE.includes(prev))) || wordy(text[at + m[3].length])) {
        LINK.lastIndex = at + 1;
        continue;
      }
    }
    let url = m[0];
    while (url && TRAIL.includes(url[url.length - 1])) {
      if (url.endsWith(')') && count(url, '(') >= count(url, ')')) break;
      url = url.slice(0, -1);
    }
    if (!url) continue;
    if (at > pos) out.push({ type: 'text', value: text.slice(pos, at) });
    out.push({ type: 'link', href: /^https?:\/\//i.test(url) ? url : 'https://' + url, value: url });
    pos = at + url.length;
  }
  if (pos < text.length) out.push({ type: 'text', value: text.slice(pos) });
  return out;
}

const FORWARD = /^↪ Переслано (?:з (\S.*) )?· ((?:(?! · ).)+) · (\d{2}\.\d{2}\.\d{4} \d{2}:\d{2})$/;
const SOURCES: [RegExp, (x: string) => string][] = [
  [/^особистого чату з (.+)$/, (x) => `Особистий чат · ${x}`],
  [/^обговорення («.*»)$/, (x) => `Обговорення ${x}`],
  [/^розмови («.*»)$/, (x) => `Розмова ${x}`],
  [/^(«.*»)$/, (x) => `Група ${x}`],
];

export function parseForwarded(body: string | null): { author: string; at: string; source: string | null; rest: string } | null {
  if (!body || !body.startsWith('↪ Переслано')) return null;
  const nl = body.indexOf('\n');
  const head = (nl < 0 ? body : body.slice(0, nl)).replace(/\r$/, '');
  const m = FORWARD.exec(head);
  if (!m) return null;
  let source: string | null = null;
  if (m[1] !== undefined) {
    const hit = SOURCES.map(([re, f]) => { const s = re.exec(m[1]); return s ? f(s[1]) : null; }).find((s) => s !== null);
    if (!hit) return null;
    source = hit;
  }
  return { author: m[2], at: m[3], source, rest: nl < 0 ? '' : body.slice(nl + 1) };
}

const MENTION = /@\[id:(\d+)\]/g;
const mentions = (m: Message, s: string) => s.replace(MENTION, (_, id: string) => (m.mentions[id] ? `@${m.mentions[id]}` : '@…'));

// Посилання шукаємо лише в тексті між згадками: ім'я згадки посиланням не стає.
function textParts(m: Message, s: string, out: RichPart[]): void {
  let pos = 0;
  for (const x of s.matchAll(MENTION)) {
    const at = x.index ?? 0;
    if (at > pos) out.push(...splitLinks(s.slice(pos, at)));
    out.push({ type: 'text', value: mentions(m, x[0]) });
    pos = at + x[0].length;
  }
  if (pos < s.length) out.push(...splitLinks(s.slice(pos)));
}

export function richBody(m: Message): RichBlock[] {
  if (m.deleted || m.body === null) return [];
  const out: RichBlock[] = [];
  const fwd = parseForwarded(m.body);
  if (fwd) out.push({ kind: 'forward', author: fwd.author, at: fwd.at, source: fwd.source });
  let parts: RichPart[] = [];
  const flush = () => {
    if (parts.some((p) => p.type !== 'text' || p.value.trim() !== '')) out.push({ kind: 'para', parts });
    parts = [];
  };
  for (const p of splitCode(fwd ? fwd.rest : m.body)) {
    if (p.type === 'block') { flush(); out.push({ kind: 'code', text: mentions(m, p.value) }); }
    else if (p.type === 'inline') parts.push({ type: 'inline', value: mentions(m, p.value) });
    else textParts(m, p.value, parts);
  }
  flush();
  return out;
}

// Читачу екрана: «Переслано від …» і текст без зворотних лапок (код і посилання — як є).
export function plainText(m: Message): string {
  if (m.body === null) return '';
  const fwd = parseForwarded(m.body);
  let s = '';
  let gap = false;
  for (const p of splitCode(fwd ? fwd.rest : m.body)) {
    const v = mentions(m, p.value);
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
  if (!fwd) return s;
  const head = `Переслано від ${fwd.author}, ${fwd.at}.`;
  return s.trim() ? `${head} ${s}` : head;
}

export function safeHref(href: string): string | null {
  return /^https?:\/\//i.test(href) ? href : null;
}

// MM-7e (Л7): фото в бульбашці — лише показувані формати й до 15 МБ (зменшених картинок сервер ще не віддає).
export const INLINE_IMAGE_MAX = 15 * 1024 * 1024;
const INLINE_TYPES = new Set(['image/jpeg', 'image/png', 'image/gif', 'image/webp']);

export function isInlineImage(a: Attachment): boolean {
  return INLINE_TYPES.has((a.mime_type ?? '').toLowerCase()) && typeof a.byte_size === 'number' && a.byte_size <= INLINE_IMAGE_MAX;
}

// MM-7f (Л9): відео в розмові — mp4 і mov, розмір не обмежуємо (потік з Range, §5.11.6).
const VIDEO_TYPES = new Set(['video/mp4', 'video/quicktime']);

export function isPlayableVideo(a: Attachment): boolean {
  return VIDEO_TYPES.has((a.mime_type ?? '').toLowerCase());
}

// MM-7g2 (Л8): кадр-заставку телефон бере з самого відео — лише відтворюване і не більше 50 МБ.
export const POSTER_MAX = 50 * 1024 * 1024;

export function posterEligible(a: Attachment): boolean {
  return isPlayableVideo(a) && typeof a.byte_size === 'number' && a.byte_size <= POSTER_MAX;
}

export function attachmentPath(id: number, inline: boolean): string {
  return '/api/mediora/attachments/' + id + '/download' + (inline ? '?inline=1' : '');
}

// MM-7h (Л2): тип файлу в рядку — спершу MIME, невпізнаний (зокрема octet-stream і null) — за розширенням назви.
export type FileKind = 'pdf' | 'word' | 'excel' | 'slides' | 'archive' | 'audio' | 'video' | 'image' | 'text' | 'other';

const KIND_MIME: Record<string, FileKind> = {
  'application/pdf': 'pdf',
  'application/msword': 'word',
  'application/vnd.openxmlformats-officedocument.wordprocessingml.document': 'word',
  'application/vnd.oasis.opendocument.text': 'word',
  'application/rtf': 'word',
  'text/rtf': 'word',
  'application/vnd.ms-excel': 'excel',
  'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet': 'excel',
  'application/vnd.oasis.opendocument.spreadsheet': 'excel',
  'text/csv': 'excel',
  'application/vnd.ms-powerpoint': 'slides',
  'application/vnd.openxmlformats-officedocument.presentationml.presentation': 'slides',
  'application/vnd.oasis.opendocument.presentation': 'slides',
  'application/zip': 'archive',
  'application/x-zip-compressed': 'archive',
  'application/vnd.rar': 'archive',
  'application/x-rar-compressed': 'archive',
  'application/x-7z-compressed': 'archive',
  'application/gzip': 'archive',
  'application/x-gzip': 'archive',
  'application/x-tar': 'archive',
  'text/plain': 'text',
};
const KIND_EXT: [FileKind, string[]][] = [
  ['pdf', ['pdf']],
  ['word', ['doc', 'docx', 'odt', 'rtf']],
  ['excel', ['xls', 'xlsx', 'ods', 'csv']],
  ['slides', ['ppt', 'pptx', 'odp']],
  ['archive', ['zip', 'rar', '7z', 'gz', 'tar']],
  ['audio', ['mp3', 'm4a', 'aac', 'ogg', 'opus', 'wav', 'flac', 'amr']],
  ['video', ['mp4', 'mov', 'avi', 'mkv', 'webm', '3gp']],
  ['image', ['jpg', 'jpeg', 'png', 'gif', 'webp', 'heic', 'heif', 'bmp', 'svg']],
  ['text', ['txt', 'log', 'md']],
];
const KIND_NAME: Record<FileKind, string> = {
  pdf: 'PDF', word: 'Word', excel: 'Excel', slides: 'PowerPoint', archive: 'архів',
  audio: 'аудіо', video: 'відео', image: 'зображення', text: 'текст', other: '',
};

function kindByMime(mime: string): FileKind | null {
  if (KIND_MIME[mime]) return KIND_MIME[mime];
  const top = mime.split('/')[0];
  return top === 'audio' || top === 'video' || top === 'image' ? top : null;
}

export function fileKind(a: { mime_type: string | null; original_filename: string | null }): { kind: FileKind; label: string; name: string } {
  const mime = (a.mime_type ?? '').split(';')[0].trim().toLowerCase();
  const fname = a.original_filename ?? '';
  const dot = fname.lastIndexOf('.');
  const rawExt = dot > 0 || (dot === 0 && fname.length > 1) ? fname.slice(dot + 1) : '';
  const ext = rawExt.toLowerCase();
  const kind = kindByMime(mime) ?? KIND_EXT.find(([, xs]) => xs.includes(ext))?.[0] ?? 'other';
  let label = '';
  if (kind === 'pdf') label = 'PDF';
  else if (kind === 'word') label = 'DOC';
  else if (kind === 'excel') label = mime === 'text/csv' || ext === 'csv' ? 'CSV' : 'XLS';
  else if (kind === 'slides') label = 'PPT';
  else if (kind === 'archive') {
    label = ext === 'rar' || mime.includes('rar') ? 'RAR' : ext === '7z' || mime.includes('7z') ? '7Z' : 'ZIP';
  } else if (kind === 'text') label = 'TXT';
  else if (kind === 'other') label = /^[A-Za-z0-9]{1,4}$/.test(rawExt) ? rawExt.toUpperCase() : '';
  return { kind, label, name: KIND_NAME[kind] };
}
