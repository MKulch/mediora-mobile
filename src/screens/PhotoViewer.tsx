// MM-7e (Л9): перегляд фото повідомлення на весь екран — гортання вбік. Bearer — лише на Медіору (useMedioraImage).
// MM-7f (Л9): збільшення жестами — ZoomableImage (iOS і Android); сторінки — фото й відео повідомлення в їх порядку,
// відео — VideoPage; жести в Modal на Android — власний GestureHandlerRootView.
// MM-7f2 (Л5): ліворуч від «Закрити» — «Поділитись» поточної сторінки (fileShare).
import Ionicons from '@expo/vector-icons/Ionicons';
import { useRef, useState } from 'react';
import { ActivityIndicator, FlatList, Modal, Pressable, StyleSheet, useWindowDimensions, View } from 'react-native';
import { GestureHandlerRootView } from 'react-native-gesture-handler';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { useAttachmentPath } from '../media/attachmentPathContext';
import { shareAttachment } from '../media/fileShare';
import { useMedioraImage } from '../media/useMedioraImage';
import { isPlayableVideo } from '../messenger/richText';
import type { Attachment } from '../messenger/threadCore';
import { useTheme } from '../theme/ThemeProvider';
import { minTouch } from '../theme/tokens';
import { AppText } from '../ui/AppText';
import { VideoPage } from './VideoPage';
import { ZoomableImage } from './ZoomableImage';

const photoName = (f: Attachment) => f.original_filename || 'Файл без назви';

export function PhotoViewer({ photos, index, onClose }: { photos: Attachment[]; index: number; onClose(): void }) {
  const theme = useTheme();
  const c = theme.colors;
  const { width, height } = useWindowDimensions();
  const insets = useSafeAreaInsets();
  const [page, setPage] = useState(index);
  // Збільшене фото — гортання сторінок вимкнене, щоб перетягування не перехоплювало сторінку.
  const [zoomed, setZoomed] = useState(false);
  const cur = photos[page] ?? photos[0];
  // MM-7f2 (Л5): «Поділитись» поточної сторінки — файл без inline (фото чи відео), Bearer лише Медіорі.
  const path = useAttachmentPath();
  const src = useMedioraImage(cur ? path(cur.id, false) : null);
  const going = useRef(false);
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState(false);
  const share = () => {
    if (going.current || !src || !cur) return;
    going.current = true;
    setBusy(true);
    setFailed(false);
    shareAttachment(src, cur).then((r) => {
      going.current = false;
      setBusy(false);
      setFailed(r === 'failed');
    });
  };
  return (
    <Modal visible animationType="fade" statusBarTranslucent onRequestClose={onClose}>
      <GestureHandlerRootView style={[styles.fill, { backgroundColor: c.viewerBg }]}>
        <FlatList
          scrollEnabled={!zoomed}
          horizontal
          pagingEnabled
          data={photos}
          keyExtractor={(f) => String(f.id)}
          initialScrollIndex={index}
          getItemLayout={(_, i) => ({ length: width, offset: width * i, index: i })}
          showsHorizontalScrollIndicator={false}
          onMomentumScrollEnd={(e) => setPage(Math.round(e.nativeEvent.contentOffset.x / width))}
          extraData={page}
          renderItem={({ item, index: i }) => (isPlayableVideo(item)
            ? <VideoPage f={item} width={width} height={height} active={i === page} label={`Відео: ${photoName(item)}`} />
            : <ZoomableImage f={item} width={width} height={height} label={`Фото: ${photoName(item)}`} onZoom={setZoomed} />)}
        />
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="Закрити"
          onPress={onClose}
          style={({ pressed }) => [styles.close, { top: insets.top + theme.space.sm, right: insets.right + theme.space.sm }, pressed ? styles.pressed : null]}
        >
          <Ionicons name="close" size={24} color={c.onViewer} />
        </Pressable>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="Поділитись"
          accessibilityState={{ busy }}
          onPress={share}
          style={({ pressed }) => [styles.close, { top: insets.top + theme.space.sm, right: insets.right + theme.space.sm + minTouch }, pressed ? styles.pressed : null]}
        >
          {busy ? <ActivityIndicator size="small" color={c.onViewer} /> : <Ionicons name="share-outline" size={24} color={c.onViewer} />}
        </Pressable>
        {failed ? (
          <View style={[styles.error, { top: insets.top + theme.space.sm + minTouch, right: insets.right + theme.space.sm, left: insets.left + theme.space.lg }]}>
            <AppText variant="caption" color="onViewer" style={styles.textEnd}>Не вдалося завантажити файл. Спробуй ще раз.</AppText>
          </View>
        ) : null}
        {/* Відео — підпис не накриває кнопки програвача. */}
        {cur && !isPlayableVideo(cur) ? (
          <View style={[styles.footer, { bottom: insets.bottom + theme.space.md, paddingHorizontal: theme.space.lg }]}>
            <AppText variant="caption" color="onViewer" numberOfLines={1}>{photoName(cur)}</AppText>
            {photos.length > 1 ? <AppText variant="caption" color="onViewer">{`${page + 1} / ${photos.length}`}</AppText> : null}
          </View>
        ) : null}
      </GestureHandlerRootView>
    </Modal>
  );
}

const styles = StyleSheet.create({
  fill: { flex: 1 },
  close: { position: 'absolute', width: minTouch, height: minTouch, alignItems: 'center', justifyContent: 'center' },
  footer: { position: 'absolute', left: 0, right: 0, alignItems: 'center' },
  error: { position: 'absolute' },
  textEnd: { textAlign: 'right' },
  pressed: { opacity: 0.6 },
});
