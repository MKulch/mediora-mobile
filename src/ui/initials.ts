// MM-5d (Л5): ініціали для аватара — перші знаки двох перших слів; порожньо → «?».
// MM-7c (Л5): слово — лише те, де є літера чи цифра; знак слова — перша літера чи цифра в ньому
// («HR - Дирекція» → «HД», «(Тест) Клієнт» → «ТК»).
const WORDY = /[\p{L}\p{N}]/u;

export function initials(name: string): string {
  const words = name.trim().split(/\s+/).filter((w) => WORDY.test(w));
  if (words.length === 0) return '?';
  return words
    .slice(0, 2)
    .map((w) => Array.from(w).find((ch) => WORDY.test(ch)) ?? '')
    .join('')
    .toLocaleUpperCase('uk');
}
