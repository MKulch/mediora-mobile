// MM-7f (Л5): аркуш «Прочитали» — хто в групі дочитав до повідомлення (аватар, ім'я; часу сервер не віддає).
import { useMemo } from 'react';
import { FlatList, Modal, Pressable, StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { useMedioraImage } from '../media/useMedioraImage';
import { readersOf, type Reader } from '../messenger/liveCore';
import { useTheme } from '../theme/ThemeProvider';
import { minTouch } from '../theme/tokens';
import { AppText } from '../ui/AppText';
import { Avatar } from '../ui/Avatar';
import { Button } from '../ui/Button';

export function ReadersSheet({ messageId, reads, readers, onClose }: {
  messageId: number; reads: ReadonlyMap<number, number>; readers: ReadonlyMap<number, Reader>; onClose(): void;
}) {
  const theme = useTheme();
  const c = theme.colors;
  const insets = useSafeAreaInsets();
  const list = useMemo(
    () => readersOf(messageId, reads)
      .map((uid) => readers.get(uid) ?? { user_id: uid, name: 'Невідомий', avatar_url: null })
      .sort((a, b) => a.name.localeCompare(b.name, 'uk')),
    [messageId, reads, readers],
  );
  return (
    <Modal visible transparent animationType="slide" onRequestClose={onClose}>
      <View style={styles.fill}>
        <Pressable style={[StyleSheet.absoluteFill, { backgroundColor: c.scrim }]} onPress={onClose}
          accessible={false} importantForAccessibility="no" />
        <View style={[styles.sheet, {
          backgroundColor: c.surface, borderTopLeftRadius: theme.radius.lg, borderTopRightRadius: theme.radius.lg,
          paddingTop: theme.space.lg, paddingHorizontal: theme.space.lg,
          paddingBottom: insets.bottom + theme.space.lg, gap: theme.space.md,
        }]}>
          <AppText variant="subtitle" accessibilityRole="header">Прочитали</AppText>
          <FlatList
            data={list}
            keyExtractor={(r) => String(r.user_id)}
            renderItem={({ item }) => <ReaderRow r={item} />}
          />
          <Button label="Закрити" variant="secondary" onPress={onClose} />
        </View>
      </View>
    </Modal>
  );
}

function ReaderRow({ r }: { r: Reader }) {
  const theme = useTheme();
  const src = useMedioraImage(r.avatar_url);
  return (
    <View accessible accessibilityLabel={r.name} style={[styles.row, { gap: theme.space.md }]}>
      <Avatar size={32} name={r.name} pictureUrl={src?.uri ?? null} headers={src?.headers} colorKey={r.user_id} />
      <AppText variant="body" numberOfLines={1} style={styles.shrink}>{r.name}</AppText>
    </View>
  );
}

const styles = StyleSheet.create({
  fill: { flex: 1, justifyContent: 'flex-end' },
  sheet: { maxHeight: '70%' },
  row: { flexDirection: 'row', alignItems: 'center', minHeight: minTouch },
  shrink: { flexShrink: 1 },
});
