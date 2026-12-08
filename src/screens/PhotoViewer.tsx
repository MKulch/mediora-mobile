// MM-7e (Л9): перегляд фото повідомлення на весь екран — гортання вбік; збільшення щипком — ScrollView
// (працює на iOS; Android — MM-7f з новими пакетами). Bearer — лише на Медіору (useMedioraImage).
import Ionicons from '@expo/vector-icons/Ionicons';
import { useState } from 'react';
import { FlatList, Image, Modal, Pressable, ScrollView, StyleSheet, useWindowDimensions, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { useMedioraImage } from '../media/useMedioraImage';
import { attachmentPath } from '../messenger/richText';
import type { Attachment } from '../messenger/threadCore';
import { useTheme } from '../theme/ThemeProvider';
import { minTouch } from '../theme/tokens';
import { AppText } from '../ui/AppText';

const photoName = (f: Attachment) => f.original_filename || 'Файл без назви';

export function PhotoViewer({ photos, index, onClose }: { photos: Attachment[]; index: number; onClose(): void }) {
  const theme = useTheme();
  const c = theme.colors;
  const { width, height } = useWindowDimensions();
  const insets = useSafeAreaInsets();
  const [page, setPage] = useState(index);
  const cur = photos[page] ?? photos[0];
  return (
    <Modal visible animationType="fade" statusBarTranslucent onRequestClose={onClose}>
      <View style={[styles.fill, { backgroundColor: c.viewerBg }]}>
        <FlatList
          horizontal
          pagingEnabled
          data={photos}
          keyExtractor={(f) => String(f.id)}
          initialScrollIndex={index}
          getItemLayout={(_, i) => ({ length: width, offset: width * i, index: i })}
          showsHorizontalScrollIndicator={false}
          onMomentumScrollEnd={(e) => setPage(Math.round(e.nativeEvent.contentOffset.x / width))}
          renderItem={({ item }) => <Page f={item} width={width} height={height} />}
        />
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="Закрити"
          onPress={onClose}
          style={({ pressed }) => [styles.close, { top: insets.top + theme.space.sm, right: insets.right + theme.space.sm }, pressed ? styles.pressed : null]}
        >
          <Ionicons name="close" size={24} color={c.onViewer} />
        </Pressable>
        {cur ? (
          <View style={[styles.footer, { bottom: insets.bottom + theme.space.md, paddingHorizontal: theme.space.lg }]}>
            <AppText variant="caption" color="onViewer" numberOfLines={1}>{photoName(cur)}</AppText>
            {photos.length > 1 ? <AppText variant="caption" color="onViewer">{`${page + 1} / ${photos.length}`}</AppText> : null}
          </View>
        ) : null}
      </View>
    </Modal>
  );
}

function Page({ f, width, height }: { f: Attachment; width: number; height: number }) {
  const src = useMedioraImage(attachmentPath(f.id, true));
  return (
    <ScrollView
      style={{ width, height }}
      contentContainerStyle={{ width, height }}
      maximumZoomScale={4}
      minimumZoomScale={1}
      centerContent
      showsHorizontalScrollIndicator={false}
      showsVerticalScrollIndicator={false}
      accessible
      accessibilityLabel={`Фото: ${photoName(f)}`}
    >
      {src ? <Image source={src} resizeMode="contain" style={{ width, height }} /> : null}
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  fill: { flex: 1 },
  close: { position: 'absolute', width: minTouch, height: minTouch, alignItems: 'center', justifyContent: 'center' },
  footer: { position: 'absolute', left: 0, right: 0, alignItems: 'center' },
  pressed: { opacity: 0.6 },
});
