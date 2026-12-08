// MM-7f2 (Л3): чисті функції файлів із розмови — безпечне ім'я, підтеки кешу, прибирання за добу, тип для «Поділитись».
// Без імпортів RN / Expo — тестується node --experimental-strip-types (tests/files.test.ts).

// Заборонені в імені файлу символи й керівні; разом із `/` і `\` ім'я не виходить за межі своєї підтеки.
const BAD = /[/\\:*?"<>|\u0000-\u001f\u007f]/g;
const EDGES = /^[\s.]+|[\s.]+$/g;
export const MAX_FILE_NAME = 100;
// Розширення (з крапкою) — до 10 знаків після останньої крапки.
const MAX_EXT = 11;

export function safeFileName(name: string | null, id: number): string {
  const clean = (name ?? '').replace(BAD, '').replace(EDGES, '');
  if (!clean) return `file-${id}`;
  if (Array.from(clean).length <= MAX_FILE_NAME) return clean;
  const dot = clean.lastIndexOf('.');
  const ext = dot > 0 && clean.length - dot >= 2 && clean.length - dot <= MAX_EXT ? clean.slice(dot) : '';
  const stem = ext ? clean.slice(0, dot) : clean;
  const base = Array.from(stem).slice(0, MAX_FILE_NAME - ext.length).join('').replace(EDGES, '');
  return (base || `file-${id}`) + ext;
}

// Підтека на кожне завантаження: `<час>_<id вкладення>`.
export function cacheDirName(id: number, now: number): string {
  return `${now}_${id}`;
}

export const FILE_CACHE_MAX_AGE = 24 * 60 * 60 * 1000;

// Застарілі (старші за maxAgeMs) і чужі імена — тека наша, стороннім там не місце.
export function staleDirs(names: readonly string[], now: number, maxAgeMs: number): string[] {
  return names.filter((n) => {
    const m = /^(\d+)_\d+$/.exec(n);
    return !m || now - Number(m[1]) > maxAgeMs;
  });
}

export function shareMime(mime: string | null): string | undefined {
  const t = (mime ?? '').trim();
  return t ? t.toLowerCase() : undefined;
}
