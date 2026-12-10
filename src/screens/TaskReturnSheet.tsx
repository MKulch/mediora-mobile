// MM-9b (Л8): аркуш «Повернути в роботу» — коментар обов'язковий (§5.13.4: in_acceptance → in_progress).
// «Повернути» неактивна, поки поле порожнє після обрізки; відмова — текст під полем, аркуш лишається відкритим.
import { useState } from 'react';
import { Modal, Pressable, StyleSheet, TextInput, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { useTheme } from '../theme/ThemeProvider';
import { AppText } from '../ui/AppText';
import { Button } from '../ui/Button';
import { useKeyboardInset } from '../ui/useKeyboardInset';

const MAX_COMMENT = 2000;

export function TaskReturnSheet({ busy, onSubmit, onClose }: {
  busy: boolean;
  onSubmit(comment: string): Promise<string | null>;
  onClose(): void;
}) {
  const theme = useTheme();
  const c = theme.colors;
  const insets = useSafeAreaInsets();
  const kb = useKeyboardInset();
  const [text, setText] = useState('');
  const [fail, setFail] = useState<string | null>(null);
  const comment = text.trim();

  const send = () => {
    if (comment === '' || busy) return;
    setFail(null);
    void onSubmit(comment).then((err) => {
      if (err) setFail(err);
      else onClose();
    });
  };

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
          <AppText variant="subtitle" accessibilityRole="header">Повернути в роботу</AppText>
          <TextInput
            value={text}
            onChangeText={setText}
            autoFocus
            multiline
            maxLength={MAX_COMMENT}
            placeholder="Що треба доробити?"
            placeholderTextColor={c.textMuted}
            accessibilityLabel="Що треба доробити?"
            textAlignVertical="top"
            style={[styles.input, {
              backgroundColor: c.bg, borderColor: c.fieldBorder, borderRadius: theme.radius.md,
              paddingHorizontal: theme.space.md, paddingVertical: theme.space.sm, color: c.text,
              fontSize: theme.type.body.fontSize,
            }, theme.fontsLoaded ? { fontFamily: theme.type.body.fontFamily } : null]}
          />
          {fail ? <AppText variant="caption" color="danger" accessibilityLiveRegion="polite">{fail}</AppText> : null}
          <Button label="Повернути" onPress={send} disabled={comment === ''} busy={busy} />
          <Button label="Скасувати" variant="secondary" onPress={onClose} />
        </View>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  fill: { flex: 1, justifyContent: 'flex-end' },
  input: { minHeight: 96, maxHeight: 200, borderWidth: 1 },
});
