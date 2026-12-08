// MM-5d (Л5): ініціали для аватара — перші літери двох перших слів; порожньо → «?».
export function initials(name: string): string {
  const words = name.trim().split(/\s+/).filter(Boolean);
  if (words.length === 0) return '?';
  return words.slice(0, 2).map((w) => Array.from(w)[0]).join('').toLocaleUpperCase('uk');
}
