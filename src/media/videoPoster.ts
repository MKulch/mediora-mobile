// MM-7g2 (Л8): кадр-заставка відео в розмові — бере телефон із самого відео (expo-video), сервер заставок не віддає.
// Кеш — у пам'яті за id вкладення (до 50, найстаріший геть); черга — одночасно не більше ОДНОГО плеєра,
// плеєр звільняється завжди (finally). Помилка чи не posterEligible — null (плитка без кадру).
// Заголовки — лише з `src` (useMedioraImage: токен лише на адреси Медіори).
import { createVideoPlayer, type VideoThumbnail } from 'expo-video';
import { useEffect, useState } from 'react';

import { posterEligible } from '../messenger/richText';
import type { Attachment } from '../messenger/threadCore';

type Src = { uri: string; headers?: Record<string, string> };

const POSTERS_MAX = 50;
const posters = new Map<number, VideoThumbnail>();
const failed = new Set<number>();
const pending = new Map<number, Promise<VideoThumbnail | null>>();
let tail: Promise<unknown> = Promise.resolve();

function remember(id: number, t: VideoThumbnail): void {
  posters.set(id, t);
  while (posters.size > POSTERS_MAX) {
    const oldest = posters.keys().next().value;
    if (oldest === undefined) break;
    posters.delete(oldest);
  }
}

async function generate(src: Src): Promise<VideoThumbnail | null> {
  const player = createVideoPlayer({ uri: src.uri, headers: src.headers });
  try {
    const [t] = await player.generateThumbnailsAsync(1, { maxWidth: 480 });
    return t ?? null;
  } finally {
    player.release();
  }
}

function posterFor(id: number, src: Src): Promise<VideoThumbnail | null> {
  const going = pending.get(id);
  if (going) return going;
  const run = tail.then(() => generate(src)).then(
    (t) => { if (t) remember(id, t); else failed.add(id); return t; },
    () => { failed.add(id); return null; },
  );
  tail = run;
  pending.set(id, run);
  void run.finally(() => { pending.delete(id); });
  return run;
}

export function useVideoPoster(f: Attachment, src: Src | null): VideoThumbnail | null {
  const [poster, setPoster] = useState<VideoThumbnail | null>(() => posters.get(f.id) ?? null);
  const uri = src?.uri ?? null;
  useEffect(() => {
    const have = posters.get(f.id);
    if (have) { setPoster(have); return; }
    if (!src || failed.has(f.id) || !posterEligible(f)) return;
    let alive = true;
    void posterFor(f.id, src).then((t) => { if (alive && t) setPoster(t); });
    return () => { alive = false; };
    // src змінюється разом з uri (і токеном) — перезапуск лише за id чи адресою.
  }, [f.id, uri]); // eslint-disable-line react-hooks/exhaustive-deps
  return poster;
}
