// MM-7g (Л8): аркуш «Додати» — фото чи відео з галереї, знімок камерою, файл (зразок — ReadersSheet).
import Ionicons from '@expo/vector-icons/Ionicons';
import { Modal, Pressable, StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { useTheme } from '../theme/ThemeProvider';
import { minTouch } from '../theme/tokens';
import { AppText } from '../ui/AppText';
import { Button } from '../ui/Button';

export type AttachKind = 'media' | 'camera' | 'file';

const ROWS: { kind: AttachKind; icon: 'images-outline' | 'camera-outline' | 'document-outline'; label: string }[] = [
  { kind: 'media', icon: 'images-outline', label: 'Фото чи відео' },
  { kind: 'camera', icon: 'camera-outline', label: 'Зняти фото' },
  { kind: 'file', icon: 'document-outline', label: 'Файл' },
];

export function AttachSheet({ onPick, onClose }: { onPick(kind: AttachKind): void; onClose(): void }) {
  const theme = useTheme();
  const c = theme.colors;
  const insets = useSafeAreaInsets();
  return (
    <Modal visible transparent animationType="slide" onRequestClose={onClose}>
      <View style={styles.fill}>
        <Pressable style={[StyleSheet.absoluteFill, { backgroundColor: c.scrim }]} onPress={onClose}
          accessible={false} importantForAccessibility="no" />
        <View style={{
          backgroundColor: c.surface, borderTopLeftRadius: theme.radius.lg, borderTopRightRadius: theme.radius.lg,
          paddingTop: theme.space.lg, paddingHorizontal: theme.space.lg,
          paddingBottom: insets.bottom + theme.space.lg, gap: theme.space.sm,
        }}>
          <AppText variant="subtitle" accessibilityRole="header">Додати</AppText>
          {ROWS.map((r) => (
            <Pressable
              key={r.kind}
              accessibilityRole="button"
              accessibilityLabel={r.label}
              onPress={() => onPick(r.kind)}
              style={({ pressed }) => [styles.row, { gap: theme.space.md }, pressed ? styles.pressed : null]}
            >
              <Ionicons name={r.icon} size={24} color={c.accentText} />
              <AppText variant="body" style={styles.shrink}>{r.label}</AppText>
            </Pressable>
          ))}
          <Button label="Скасувати" variant="secondary" onPress={onClose} />
        </View>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  fill: { flex: 1, justifyContent: 'flex-end' },
  row: { flexDirection: 'row', alignItems: 'center', minHeight: minTouch },
  shrink: { flexShrink: 1 },
  pressed: { opacity: 0.6 },
});
