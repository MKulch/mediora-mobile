// MM-7f (Л9): відео повідомлення на весь екран — expo-video потоком з Медіори (Range, §5.11.6; без inline).
// Bearer — лише на Медіору (useMedioraImage). Автостарту немає; неактивна сторінка чи закритий перегляд — пауза.
import { useVideoPlayer, VideoView } from 'expo-video';
import { useEffect } from 'react';
import { View } from 'react-native';

import { useAttachmentPath } from '../media/attachmentPathContext';
import { useMedioraImage } from '../media/useMedioraImage';
import type { Attachment } from '../messenger/threadCore';

export function VideoPage({ f, width, height, active, label }: {
  f: Attachment; width: number; height: number; active: boolean; label: string;
}) {
  const src = useMedioraImage(useAttachmentPath()(f.id, false));
  const player = useVideoPlayer(src ? { uri: src.uri, headers: src.headers } : null);
  useEffect(() => {
    if (!active) player.pause();
  }, [active, player]);
  // Перегляд закрито (сторінка розмонтовується) — пауза; плеєр може бути вже звільнений.
  useEffect(() => () => {
    try { player.pause(); } catch { /* звільнено */ }
  }, [player]);
  return (
    <View accessibilityLabel={label} style={{ width, height }}>
      <VideoView player={player} nativeControls contentFit="contain" style={{ width, height }} />
    </View>
  );
}
