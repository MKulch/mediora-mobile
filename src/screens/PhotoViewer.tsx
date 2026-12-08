// MM-7e (Л9): перегляд фото повідомлення на весь екран — гортання вбік. Bearer — лише на Медіору (useMedioraImage).
// MM-7f (Л9): збільшення жестами — ZoomableImage (iOS і Android); сторінки — фото й відео повідомлення в їх порядку,
// відео — VideoPage; жести в Modal на Android — власний GestureHandlerRootView.
import Ionicons from '@expo/vector-icons/Ionicons';
import { useState } from 'react';
import { FlatList, Modal, Pressable, StyleSheet, useWindowDimensions, View } from 'react-native';
import { GestureHandlerRootView } from 'react-native-gesture-handler';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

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
  pressed: { opacity: 0.6 },
});
