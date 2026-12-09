// MM-7h3 (Л2): аркуш «Нова група» — назва й «Створити». client_key — один на відкриття аркуша: повторне «Створити»
// після збою шле той самий ключ (сервер віддає ту саму групу, §5.11.3; правило 402); новий — лише при новому відкритті.
import { useRef, useState } from 'react';
import { Modal, Pressable, StyleSheet, TextInput, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { ApiError } from '../api/http';
import { useSession } from '../auth/SessionProvider';
import { convError, parseOpened, type FoundUser } from '../messenger/conversationCore';
import { createGroup } from '../messenger/messengerApi';
import { uuidV4 } from '../messenger/sendCore';
import { useTheme } from '../theme/ThemeProvider';
import { minTouch } from '../theme/tokens';
import { AppText } from '../ui/AppText';
import { Button } from '../ui/Button';
import { useKeyboardInset } from '../ui/useKeyboardInset';

export function NewGroupSheet({ people, onCreated, onClose }: {
  people: readonly FoundUser[];
  onCreated(id: number): Promise<void>;
  onClose(): void;
}) {
  const theme = useTheme();
  const c = theme.colors;
  const insets = useSafeAreaInsets();
  const kb = useKeyboardInset();
  const { session } = useSession();
  const key = useRef<string>(uuidV4());
  const [title, setTitle] = useState('');
  const [busy, setBusy] = useState(false);
  const [fail, setFail] = useState<string | null>(null);
  const name = title.trim();

  const create = () => {
    if (busy || name === '') return;
    setBusy(true);
    setFail(null);
    session.authed((t) => createGroup(t, name, people.map((p) => p.user_id), key.current)).then(async (raw) => {
      const id = parseOpened(raw);
      if (id === null) {
        setBusy(false);
        setFail(convError('create', 'unknown', null));
        return;
      }
      await onCreated(id);
    }, (e: unknown) => {
      setBusy(false);
      setFail(convError('create', e instanceof ApiError ? e.code : 'unknown', e instanceof ApiError && e.message !== e.code ? e.message : null));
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
          <AppText variant="subtitle" accessibilityRole="header">Нова група</AppText>
          <TextInput
            value={title}
            onChangeText={setTitle}
            autoFocus
            maxLength={100}
            placeholder="Назва групи"
            placeholderTextColor={c.textMuted}
            accessibilityLabel="Назва групи"
            returnKeyType="done"
            onSubmitEditing={create}
            style={[styles.input, {
              backgroundColor: c.bg, borderColor: c.fieldBorder, borderRadius: theme.radius.lg,
              paddingHorizontal: theme.space.md, paddingVertical: theme.space.sm, color: c.text,
              fontSize: theme.type.body.fontSize,
            }, theme.fontsLoaded ? { fontFamily: theme.type.body.fontFamily } : null]}
          />
          <AppText variant="caption" color="textMuted" numberOfLines={3}>
            {'Учасники: ' + people.map((p) => p.name).join(', ')}
          </AppText>
          {fail ? <AppText variant="caption" color="danger" accessibilityLiveRegion="polite">{fail}</AppText> : null}
          <Button label="Створити" onPress={create} disabled={name === ''} busy={busy} />
          <Button label="Скасувати" variant="secondary" onPress={onClose} />
        </View>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  fill: { flex: 1, justifyContent: 'flex-end' },
  input: { minHeight: minTouch, borderWidth: StyleSheet.hairlineWidth },
});
