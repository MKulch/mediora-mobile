// MM-9d (Л9, Л11): «Ще» картки завдання і «Ще» рядка списку. Зразок — MessageActions: Modal transparent, scrim, аркуш surface.
// Пункти — лише з правом (прапорці картки, правило 403): «Стежити» (жодної ролі), «Перестати стежити» (я — спостерігач),
// «Вийти зі співвиконавців» (perms.leaveCollaborator), «Передати постановника» (perms.transferAuthor), «Видалити завдання» (perms.delete).
// MM-9e (Л9, Л10): «Історія» (perms.history) і «Змінити батьківське» (perms.parent) — лише співробітнику; Sheet / Item — експорт.
import type { ReactNode } from 'react';
import { Alert, Modal, Pressable, StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import type { Perms } from '../tasks/taskEdit';
import type { LeaveAfter } from '../tasks/tasksApi';
import type { TaskRow } from '../tasks/tasksCore';
import { useTheme } from '../theme/ThemeProvider';
import { minTouch } from '../theme/tokens';
import { AppText } from '../ui/AppText';

// Чи є в «Ще» хоч один пункт — інакше кнопки «Ще» немає.
export function hasMore(perms: Perms, myRoles: readonly string[]): boolean {
  return myRoles.length === 0 || myRoles.includes('watcher') || perms.leaveCollaborator || perms.transferAuthor || perms.delete
    || perms.history || perms.parent;
}

// Після виходу зі співвиконавців чи передачі постановника: стати спостерігачем / вийти / скасувати (null).
export function askAfter(title: string): Promise<LeaveAfter | null> {
  return new Promise((resolve) => {
    Alert.alert(title, undefined, [
      { text: 'Стати спостерігачем', onPress: () => resolve('watch') },
      { text: 'Вийти із завдання', onPress: () => resolve('leave') },
      { text: 'Скасувати', style: 'cancel', onPress: () => resolve(null) },
    ], { cancelable: true, onDismiss: () => resolve(null) });
  });
}

export function askDelete(): Promise<boolean> {
  return new Promise((resolve) => {
    Alert.alert('Видалити завдання?', 'Завдання зникне зі списків. Обговорення лишиться.', [
      { text: 'Скасувати', style: 'cancel', onPress: () => resolve(false) },
      { text: 'Видалити', style: 'destructive', onPress: () => resolve(true) },
    ], { cancelable: true, onDismiss: () => resolve(false) });
  });
}

export type MoreAction = 'watch' | 'unwatch' | 'leave' | 'transfer' | 'history' | 'parent' | 'delete';

export function TaskMoreSheet({ perms, myRoles, onPick, onClose }: {
  perms: Perms;
  myRoles: readonly string[];
  onPick(a: MoreAction): void;
  onClose(): void;
}) {
  const pick = (a: MoreAction) => { onClose(); onPick(a); };
  return (
    <Sheet onClose={onClose}>
      {myRoles.length === 0 ? <Item label="Стежити" onPress={() => pick('watch')} /> : null}
      {myRoles.includes('watcher') ? <Item label="Перестати стежити" onPress={() => pick('unwatch')} /> : null}
      {perms.leaveCollaborator ? <Item label="Вийти зі співвиконавців" onPress={() => pick('leave')} /> : null}
      {perms.transferAuthor ? <Item label="Передати постановника" onPress={() => pick('transfer')} /> : null}
      {perms.history ? <Item label="Історія" onPress={() => pick('history')} /> : null}
      {perms.parent ? <Item label="Змінити батьківське" onPress={() => pick('parent')} /> : null}
      {perms.delete ? <Item label="Видалити завдання" danger onPress={() => pick('delete')} /> : null}
    </Sheet>
  );
}

// «Ще» рядка списку (свайп вліво; лише де canSwipeDue): «Відкрити», «Позначити важливим» / «Зняти позначку важливого».
export function RowMoreSheet({ row, fail, onOpen, onImportant, onClose }: {
  row: TaskRow;
  fail: string | null;
  onOpen(): void;
  onImportant(): void;
  onClose(): void;
}) {
  const theme = useTheme();
  return (
    <Sheet onClose={onClose}>
      <AppText variant="caption" color="textMuted" numberOfLines={1} style={{ paddingBottom: theme.space.xs }}>{row.title}</AppText>
      <Item label="Відкрити" onPress={onOpen} />
      <Item label={row.is_important ? 'Зняти позначку важливого' : 'Позначити важливим'} onPress={onImportant} />
      {fail ? <AppText variant="caption" color="danger" accessibilityLiveRegion="polite">{fail}</AppText> : null}
    </Sheet>
  );
}

export function Sheet({ children, onClose }: { children: ReactNode; onClose(): void }) {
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
          paddingTop: theme.space.md, paddingHorizontal: theme.space.lg, paddingBottom: insets.bottom + theme.space.md,
        }}>
          {children}
          <Item label="Скасувати" muted onPress={onClose} />
        </View>
      </View>
    </Modal>
  );
}

export function Item({ label, onPress, danger = false, muted = false }: { label: string; onPress(): void; danger?: boolean; muted?: boolean }) {
  return (
    <Pressable accessibilityRole="button" onPress={onPress} style={({ pressed }) => [styles.item, pressed ? styles.pressed : null]}>
      <AppText variant="body" color={danger ? 'danger' : muted ? 'textMuted' : 'text'}>{label}</AppText>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  fill: { flex: 1, justifyContent: 'flex-end' },
  item: { minHeight: minTouch, justifyContent: 'center' },
  pressed: { opacity: 0.6 },
});
