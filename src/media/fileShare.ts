// MM-7f2 (Л4): файл із розмови — завантажити в кеш застосунку й відкрити системне «Поділитись».
// MM-7g2 (Л7): тап — відкрити (openAttachment), «Поділитись» — окремою кнопкою.
// Кеш — лише `Paths.cache/mediora-files`, підтека на кожне завантаження; старше доби прибирається перед кожним
// завантаженням, при виході — уся тека (правило 400). Заголовки — лише з `src` (useMedioraImage: токен лише Медіорі).
import { Directory, File, Paths } from 'expo-file-system';
import { startActivityAsync } from 'expo-intent-launcher';
import * as Sharing from 'expo-sharing';
import { Platform } from 'react-native';

import type { Attachment } from '../messenger/threadCore';
import { cacheDirName, FILE_CACHE_MAX_AGE, safeFileName, shareMime, staleDirs } from './fileCore';

const filesRoot = () => new Directory(Paths.cache, 'mediora-files');

function pruneStale(root: Directory): void {
  try {
    if (!root.exists) return;
    const items = root.list();
    const stale = new Set(staleDirs(items.map((i) => i.name), Date.now(), FILE_CACHE_MAX_AGE));
    for (const it of items) {
      if (!stale.has(it.name)) continue;
      try { it.delete(); } catch { /* тихо */ }
    }
  } catch { /* тихо */ }
}

export async function purgeFileCache(): Promise<void> {
  try {
    const root = filesRoot();
    if (root.exists) root.delete();
  } catch { /* тихо */ }
}

type Src = { uri: string; headers?: Record<string, string> };

// MM-7g2 (Л7): одне завантаження в кеш для обох дій — поведінка кешу й прибирання як у MM-7f2.
async function download(src: Src, f: Attachment): Promise<File> {
  const root = filesRoot();
  pruneStale(root);
  const dir = new Directory(root, cacheDirName(f.id, Date.now()));
  dir.create({ intermediates: true });
  const file = new File(dir, safeFileName(f.original_filename, f.id));
  return File.downloadFileAsync(src.uri, file, { headers: src.headers, idempotent: true });
}

// MM-9g (Л8): картинка опису для редактора — завантажити в кеш застосунку (та сама тека й прибирання), прочитати base64 і
// одразу прибрати підтеку (правило 400). Тип — за сигнатурою байтів (лише png / jpeg / gif / webp); інше чи збій — null.
// Заголовки — лише з src (useMedioraImage); у DOM-редактор іде лише готовий рядок картинки.
export async function imageDataUrl(src: Src, attId: string): Promise<string | null> {
  let dir: Directory | null = null;
  try {
    const n = Number(attId);
    const id = Number.isSafeInteger(n) && n > 0 ? n : 0;
    // Той самий шлях завантаження, що файли розмови (download): лише поля id та original_filename.
    const file = await download(src, { id, original_filename: `image-${id}` } as Attachment);
    dir = file.parentDirectory;
    const b64 = await file.base64();
    const mime = b64.startsWith('/9j/') ? 'image/jpeg' : b64.startsWith('iVBOR') ? 'image/png' : b64.startsWith('R0lG') ? 'image/gif'
      : b64.startsWith('UklGR') ? 'image/webp' : null;
    return mime ? `data:${mime};base64,${b64}` : null;
  } catch {
    return null;
  } finally {
    try { if (dir?.exists) dir.delete(); } catch { /* тихо */ }
  }
}

async function shareFile(file: File, f: Attachment): Promise<'ok' | 'failed'> {
  if (!(await Sharing.isAvailableAsync())) return 'failed';
  await Sharing.shareAsync(file.uri, { mimeType: shareMime(f.mime_type), dialogTitle: f.original_filename || 'Файл без назви' });
  return 'ok';
}

export async function shareAttachment(src: Src, f: Attachment): Promise<'ok' | 'failed'> {
  try {
    return await shareFile(await download(src, f), f);
  } catch {
    return 'failed';
  }
}

// MM-7g2 (Л7): відкрити файл. Android — ACTION_VIEW застосунком для типу (content:// з кешу застосунку,
// 1 = FLAG_GRANT_READ_URI_PERMISSION); застосунку для типу немає — «Поділитись» тим самим файлом.
// iOS — системне «Поділитись» (там є перегляд і «Відкрити в…»).
export async function openAttachment(src: Src, f: Attachment): Promise<'ok' | 'failed'> {
  try {
    const file = await download(src, f);
    if (Platform.OS !== 'android') return await shareFile(file, f);
    try {
      await startActivityAsync('android.intent.action.VIEW', { data: file.contentUri, type: shareMime(f.mime_type) ?? '*/*', flags: 1 });
      return 'ok';
    } catch {
      return await shareFile(file, f);
    }
  } catch {
    return 'failed';
  }
}
