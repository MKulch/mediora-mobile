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

export type Outgoing = {
  key: string;
  body: string;
  status: 'sending' | 'failed';
  reason: string | null;
  lastAttemptAt: number;
};

export function failReason(code: string, serverMessage: string | null): string | null {
  if (serverMessage) return serverMessage;
  if (code === 'network') return "Немає зв'язку.";
  return null;
}

export function outgoingLabel(o: Outgoing): string {
  if (o.status === 'sending') return `Ти: ${o.body}. Надсилається…`;
  return `Ти: ${o.body}. Не надіслано${o.reason ? `. ${o.reason}` : ''}`;
}
