// MM-7f2 (Л4): файл із розмови — завантажити в кеш застосунку й відкрити системне «Поділитись».
// Кеш — лише `Paths.cache/mediora-files`, підтека на кожне завантаження; старше доби прибирається перед кожним
// завантаженням, при виході — уся тека (правило 400). Заголовки — лише з `src` (useMedioraImage: токен лише Медіорі).
import { Directory, File, Paths } from 'expo-file-system';
import * as Sharing from 'expo-sharing';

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

export async function shareAttachment(src: { uri: string; headers?: Record<string, string> }, f: Attachment): Promise<'ok' | 'failed'> {
  try {
    const root = filesRoot();
    pruneStale(root);
    const dir = new Directory(root, cacheDirName(f.id, Date.now()));
    dir.create({ intermediates: true });
    const file = new File(dir, safeFileName(f.original_filename, f.id));
    const got = await File.downloadFileAsync(src.uri, file, { headers: src.headers, idempotent: true });
    if (!(await Sharing.isAvailableAsync())) return 'failed';
    await Sharing.shareAsync(got.uri, { mimeType: shareMime(f.mime_type), dialogTitle: f.original_filename || 'Файл без назви' });
    return 'ok';
  } catch {
    return 'failed';
  }
}
