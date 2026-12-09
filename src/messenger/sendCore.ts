// MM-7c (Л8): надсилання — чисте ядро без react-native / expo (тест: tests/send.test.ts).
// client_key — UUID v4 чистою функцією (без нового пакета); пауза між повторами ≥ 2 с (§5.11.3).
import type { Message } from './threadCore';

const HEX = '0123456789abcdef';

export function uuidV4(rand: () => number = Math.random): string {
  const nib = () => Math.floor(rand() * 16) & 15;
  let s = '';
  for (let i = 0; i < 32; i++) {
    if (i === 8 || i === 12 || i === 16 || i === 20) s += '-';
    if (i === 12) s += '4';
    else if (i === 16) s += HEX[8 + (nib() & 3)];
    else s += HEX[nib()];
  }
  return s;
}

export const RETRY_PAUSE_MS = 2000;

export function retryWait(lastAttemptAt: number, now: number): number {
  return Math.max(0, RETRY_PAUSE_MS - (now - lastAttemptAt));
}

export const QUICK_DIRECT = ['Так', 'Зараз скину', 'Передзвоню'];
export const QUICK_GROUP = ['Беру', 'Подивлюсь пізніше', 'Дякую'];

// Швидкі відповіді — лише на чуже звичайне останнє повідомлення і при порожній чернетці.
export function quickReplies(isGroup: boolean, last: Message | undefined, draft: string): string[] {
  if (draft.trim() !== '') return [];
  if (!last || last.author.is_me || last.system_event !== undefined || last.deleted) return [];
  return isGroup ? QUICK_GROUP : QUICK_DIRECT;
}

// MM-7g (Л2): вибраний файл для надсилання — локальний uri (кеш застосунку), назва, тип, розмір.
export type Picked = { uri: string; name: string; mime: string; size: number | null };

export function pickedName(name: string | null | undefined, mime: string | null | undefined, n: number): string {
  if (name && name.trim() !== '') return name;
  const m = (mime ?? '').toLowerCase();
  if (m.startsWith('image/')) return `photo-${n}.jpg`;
  if (m.startsWith('video/')) return `video-${n}.mp4`;
  return `file-${n}`;
}

export function pickedMime(mime: string | null | undefined): string {
  return mime && mime.trim() !== '' ? mime.toLowerCase() : 'application/octet-stream';
}

// Межу перевіряє сервер (правило 403); тут — лише щоб не вибрати більше, ніж він прийме в одному повідомленні.
export const MAX_PICKED = 10;

export function addPicked(list: readonly Picked[], more: readonly Picked[]): { list: Picked[]; dropped: number } {
  const out = [...list];
  let dropped = 0;
  for (const p of more) {
    if (out.some((x) => x.uri === p.uri)) continue;
    if (out.length >= MAX_PICKED) { dropped++; continue; }
    out.push(p);
  }
  return { list: out, dropped };
}

export type Outgoing = {
  key: string;
  // MM-7h7 (Л7): body — для показу (імена); wire — на сервер (маркери @[id:N] обраних згадок), і при повторі теж.
  body: string;
  wire: string;
  status: 'sending' | 'failed';
  reason: string | null;
  lastAttemptAt: number;
  // MM-7g: файли (порожній — лише текст) і прогрес відправки 0…1 (null — без файлів чи невідомо).
  files: Picked[];
  progress: number | null;
  // MM-7h (Л5): цитата (id — на сервер; автор і уривок — для показу в черзі); повтор — та сама.
  reply: { id: number; author: string; text: string } | null;
};

export function progressLabel(p: number | null): string {
  if (p === null) return 'Надсилається…';
  const pct = Math.min(100, Math.max(0, Math.round(p * 100)));
  return `Надсилається… ${pct} %`;
}

export function failReason(code: string, serverMessage: string | null): string | null {
  if (serverMessage) return serverMessage;
  if (code === 'network') return "Немає зв'язку.";
  if (code === 'payload_too_large') return 'Файли завеликі для одного повідомлення. Надішли частинами.';
  return null;
}

export function outgoingLabel(o: Outgoing): string {
  const files = o.files?.length ?? 0;
  const head = files === 0 ? `Ти: ${o.body}.` : o.body ? `Ти: ${o.body}. Файлів: ${files}.` : `Ти: файлів: ${files}.`;
  if (o.status === 'sending') return `${head} ${files === 0 ? 'Надсилається…' : progressLabel(o.progress)}`;
  return `${head} Не надіслано${o.reason ? `. ${o.reason}` : ''}`;
}
