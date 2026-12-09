// MM-7h2 (Л6): аркуш дій з розмовою зі списку — закріпити / відкріпити, звук, «Про розмову».
// Зразок — MessageActions: Modal transparent, тло scrim, аркуш surface, «Скасувати» внизу.
// ActionSheet — спільна основа (аркуш людини на екрані «Про розмову» — той самий компонент з іншими рядками).
import Ionicons from '@expo/vector-icons/Ionicons';
import { Modal, Pressable, StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { chatActions, type ConvAction } from '../messenger/conversationCore';
import { useTheme } from '../theme/ThemeProvider';
import { minTouch } from '../theme/tokens';
import { AppText } from '../ui/AppText';
import { Button } from '../ui/Button';

export type SheetIcon =
  | 'pin-outline' | 'pin' | 'notifications-off-outline' | 'notifications-outline' | 'information-circle-outline'
  | 'chatbubble-outline' | 'person-remove-outline';

export type SheetRow<K extends string> = { key: K; icon: SheetIcon; label: string; danger?: boolean };

const ROWS: Record<ConvAction, { icon: SheetIcon; label: string }> = {
  pin: { icon: 'pin-outline', label: 'Закріпити' },
  unpin: { icon: 'pin', label: 'Відкріпити' },
  mute: { icon: 'notifications-off-outline', label: 'Вимкнути звук' },
  unmute: { icon: 'notifications-outline', label: 'Увімкнути звук' },
  info: { icon: 'information-circle-outline', label: 'Про розмову' },
};

export function ChatActions({ chat, onAction, onClose }: {
  chat: { title: string; pinned: boolean; muted: boolean }; onAction(action: ConvAction): void; onClose(): void;
}) {
  const rows = chatActions(chat).map((a) => ({ key: a, ...ROWS[a] }));
  return <ActionSheet title={chat.title} rows={rows} onAction={onAction} onClose={onClose} />;
}

export function ActionSheet<K extends string>({ title, rows, onAction, onClose }: {
  title: string; rows: SheetRow<K>[]; onAction(key: K): void; onClose(): void;
}) {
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
          <AppText variant="subtitle" accessibilityRole="header" numberOfLines={1}>{title}</AppText>
          {rows.map((r) => (
            <Pressable
              key={r.key}
              accessibilityRole="button"
              accessibilityLabel={r.label}
              onPress={() => onAction(r.key)}
              style={({ pressed }) => [styles.row, { gap: theme.space.md }, pressed ? styles.pressed : null]}
            >
              <Ionicons name={r.icon} size={24} color={r.danger ? c.danger : c.accentText} />
              <AppText variant="body" color={r.danger ? 'danger' : 'text'} style={styles.shrink}>{r.label}</AppText>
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
