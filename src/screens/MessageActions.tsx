// MM-7h (Л11): аркуш дій з повідомленням — ряд реакцій набору сервера і дії за правилом «що можна» (actionsCore).
// Зразок — AttachSheet: Modal transparent, тло scrim, аркуш surface, «Скасувати» внизу.
import Ionicons from '@expo/vector-icons/Ionicons';
import { Modal, Pressable, StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { canReact, messageActions, REACTIONS, type MessageAction } from '../messenger/actionsCore';
import type { Message } from '../messenger/threadCore';
import { useTheme } from '../theme/ThemeProvider';
import { minTouch } from '../theme/tokens';
import { AppText } from '../ui/AppText';
import { Button } from '../ui/Button';

type Icon = 'arrow-undo-outline' | 'copy-outline' | 'code-slash-outline' | 'arrow-redo-outline' | 'create-outline' | 'trash-outline' | 'mail-unread-outline';

const ROWS: Record<MessageAction, { icon: Icon; label: string }> = {
  reply: { icon: 'arrow-undo-outline', label: 'Відповісти' },
  copy: { icon: 'copy-outline', label: 'Копіювати' },
  copyCode: { icon: 'code-slash-outline', label: 'Копіювати код' },
  forward: { icon: 'arrow-redo-outline', label: 'Переслати' },
  edit: { icon: 'create-outline', label: 'Редагувати' },
  delete: { icon: 'trash-outline', label: 'Видалити' },
  unread: { icon: 'mail-unread-outline', label: 'Позначити непрочитаним' },
};

// MM-9f (Л10): onCreateTask — є: рядок «Створити завдання» після «Переслати» (немає «Переслати» — у кінці); немає — як було.
type Row = MessageAction | 'createTask';
const CREATE_TASK = { icon: 'checkbox-outline', label: 'Створити завдання' } as const;

export function MessageActions({ m, onAction, onReact, onClose, onCreateTask }: {
  m: Message; onAction(action: MessageAction, m: Message): void; onReact(m: Message, glyph: string): void; onClose(): void;
  onCreateTask?: () => void;
}) {
  const theme = useTheme();
  const c = theme.colors;
  const insets = useSafeAreaInsets();
  const base = messageActions(m);
  let actions: Row[] = base;
  if (onCreateTask) {
    const at = base.indexOf('forward');
    actions = at >= 0 ? [...base.slice(0, at + 1), 'createTask', ...base.slice(at + 1)] : [...base, 'createTask'];
  }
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
          {canReact(m) ? (
            <View style={[styles.reactions, { gap: theme.space.xs }]}>
              {REACTIONS.map((g) => {
                const mine = m.reactions.some((r) => r.glyph === g && r.mine);
                return (
                  <Pressable
                    key={g}
                    accessibilityRole="button"
                    accessibilityLabel={`Реакція ${g}`}
                    accessibilityState={{ selected: mine }}
                    onPress={() => { onReact(m, g); onClose(); }}
                    style={({ pressed }) => [styles.reaction, {
                      borderRadius: theme.radius.md, borderColor: mine ? c.accent : 'transparent',
                    }, pressed ? styles.pressed : null]}
                  >
                    <AppText variant="title">{g}</AppText>
                  </Pressable>
                );
              })}
            </View>
          ) : null}
          {actions.map((a) => {
            const danger = a === 'delete';
            const row = a === 'createTask' ? CREATE_TASK : ROWS[a];
            return (
              <Pressable
                key={a}
                accessibilityRole="button"
                accessibilityLabel={row.label}
                onPress={() => (a === 'createTask' ? onCreateTask?.() : onAction(a, m))}
                style={({ pressed }) => [styles.row, { gap: theme.space.md }, pressed ? styles.pressed : null]}
              >
                <Ionicons name={row.icon} size={24} color={danger ? c.danger : c.accentText} />
                <AppText variant="body" color={danger ? 'danger' : 'text'} style={styles.shrink}>{row.label}</AppText>
              </Pressable>
            );
          })}
          <Button label="Скасувати" variant="secondary" onPress={onClose} />
        </View>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  fill: { flex: 1, justifyContent: 'flex-end' },
  reactions: { flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'space-between' },
  reaction: { minWidth: minTouch, minHeight: minTouch, alignItems: 'center', justifyContent: 'center', borderWidth: 2 },
  row: { flexDirection: 'row', alignItems: 'center', minHeight: minTouch },
  shrink: { flexShrink: 1 },
  pressed: { opacity: 0.6 },
});
