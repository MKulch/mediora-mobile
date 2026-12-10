// MM-9d (Л6): аркуш «План» — години й хвилини (цифрова клавіатура) → planned_minutes; «Прибрати» → null.
// Зразок — TaskReturnSheet (Modal + scrim, useKeyboardInset). Помилка — текст, аркуш лишається відкритим.
import { useState } from 'react';
import { Modal, Pressable, StyleSheet, TextInput, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { planFrom } from '../tasks/taskEdit';
import type { EditResult } from '../tasks/useTaskCard';
import { useTheme } from '../theme/ThemeProvider';
import { minTouch } from '../theme/tokens';
import { AppText } from '../ui/AppText';
import { Button } from '../ui/Button';
import { useKeyboardInset } from '../ui/useKeyboardInset';

export function PlanSheet({ minutes, busy, onSave, onClose }: {
  minutes: number | null;
  busy: boolean;
  onSave(body: { planned_minutes: number | null }): Promise<EditResult>;
  onClose(): void;
}) {
  const theme = useTheme();
  const c = theme.colors;
  const insets = useSafeAreaInsets();
  const kb = useKeyboardInset();
  const [h, setH] = useState(minutes ? String(Math.floor(minutes / 60)) : '');
  const [m, setM] = useState(minutes ? String(minutes % 60) : '');
  const [fail, setFail] = useState<string | null>(null);
  const value = planFrom(h, m);

  const save = (body: { planned_minutes: number | null }) => {
    if (busy) return;
    setFail(null);
    void onSave(body).then((r) => {
      if (r === null) onClose();
      else if (typeof r === 'string' && r !== '') setFail(r);
    });
  };
  const input = [styles.input, {
    backgroundColor: c.bg, borderColor: c.fieldBorder, borderRadius: theme.radius.md,
    paddingHorizontal: theme.space.md, color: c.text, fontSize: theme.type.body.fontSize,
  }, theme.fontsLoaded ? { fontFamily: theme.type.body.fontFamily } : null];

  return (
    <Modal visible transparent animationType="slide" onRequestClose={onClose}>
      <View style={styles.fill}>
        <Pressable style={[StyleSheet.absoluteFill, { backgroundColor: c.scrim }]} onPress={onClose}
          accessible={false} importantForAccessibility="no" />
        <View style={{
          backgroundColor: c.surface, borderTopLeftRadius: theme.radius.lg, borderTopRightRadius: theme.radius.lg,
          paddingTop: theme.space.lg, paddingHorizontal: theme.space.lg,
          paddingBottom: (kb > 0 ? kb : insets.bottom) + theme.space.lg, gap: theme.space.md,
        }}>
          <View style={[styles.row, { gap: theme.space.sm }]}>
            <AppText variant="subtitle" accessibilityRole="header" style={styles.grow}>План</AppText>
            {minutes ? (
              <Pressable accessibilityRole="button" disabled={busy} onPress={() => save({ planned_minutes: null })}
                style={({ pressed }) => [styles.touch, pressed ? styles.pressed : null]}>
                <AppText variant="label" color="danger">Прибрати</AppText>
              </Pressable>
            ) : null}
          </View>
          <View style={[styles.row, { gap: theme.space.md }]}>
            <View style={[styles.grow, { gap: theme.space.xs }]}>
              <AppText variant="caption" color="textMuted">Години</AppText>
              <TextInput value={h} onChangeText={setH} keyboardType="number-pad" maxLength={4} autoFocus
                accessibilityLabel="Години" style={input} />
            </View>
            <View style={[styles.grow, { gap: theme.space.xs }]}>
              <AppText variant="caption" color="textMuted">Хвилини</AppText>
              <TextInput value={m} onChangeText={setM} keyboardType="number-pad" maxLength={4}
                accessibilityLabel="Хвилини" style={input} />
            </View>
          </View>
          {fail ? <AppText variant="caption" color="danger" accessibilityLiveRegion="polite">{fail}</AppText> : null}
          <Button label="Зберегти" onPress={() => { if (value !== null) save({ planned_minutes: value }); }} disabled={value === null} busy={busy} />
          <Button label="Скасувати" variant="secondary" onPress={onClose} />
        </View>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  fill: { flex: 1, justifyContent: 'flex-end' },
  grow: { flex: 1 },
  row: { flexDirection: 'row', alignItems: 'center' },
  touch: { minHeight: minTouch, justifyContent: 'center' },
  input: { minHeight: minTouch, borderWidth: 1 },
  pressed: { opacity: 0.6 },
});
