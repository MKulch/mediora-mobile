// MM-9d (Л6): вибір простору завдання (лише співробітнику, perms.space): GET /spaces (архівні — геть), пошук за назвою
// на телефоні, «Без простору» → null. 409 space_move_confirm → питаємо людину; лише після «Перенести» — той самий PATCH
// з confirm_space_move (§5.13.10). Помилка — текст, вікно лишається відкритим.
import { useEffect, useMemo, useState } from 'react';
import { ActivityIndicator, Alert, FlatList, Modal, Pressable, StyleSheet, TextInput, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { ApiError } from '../api/http';
import { useSession } from '../auth/SessionProvider';
import { editError, filterByName, parseSpaces, type SpaceChoice } from '../tasks/taskEdit';
import { getSpaces } from '../tasks/tasksApi';
import type { EditResult } from '../tasks/useTaskCard';
import { useTheme } from '../theme/ThemeProvider';
import { minTouch } from '../theme/tokens';
import { AppText } from '../ui/AppText';
import { useKeyboardInset } from '../ui/useKeyboardInset';

type SpaceBody = { space_id: string | null; confirm_space_move?: string };

// MM-9f (Л6): форма нового завдання — другий аргумент onSave — вибраний рядок (null — «Без простору»);
// required — без «Без простору» (зовнішньому простір обов'язковий). На картці — як було.
export function SpaceSheet({ current, busy, onSave, onClose, required = false }: {
  current: string | null;
  busy: boolean;
  onSave(body: SpaceBody, chosen?: SpaceChoice | null): Promise<EditResult>;
  onClose(): void;
  required?: boolean;
}) {
  const theme = useTheme();
  const c = theme.colors;
  const insets = useSafeAreaInsets();
  // MM-9h (Л11): поле пошуку зверху — кінець списку над клавіатурою (низ контейнера = клавіатура), список ховає її при прокрутці.
  const kb = useKeyboardInset();
  const { session } = useSession();
  const [q, setQ] = useState('');
  const [all, setAll] = useState<SpaceChoice[] | null>(null);
  const [loadFail, setLoadFail] = useState<string | null>(null);
  const [fail, setFail] = useState<string | null>(null);

  useEffect(() => {
    let live = true;
    session.authed((t) => getSpaces(t)).then((raw) => { if (live) setAll(parseSpaces(raw)); }, (e: unknown) => {
      if (live) setLoadFail(editError(e instanceof ApiError ? e.code : null, e instanceof ApiError ? e.status : null));
    });
    return () => { live = false; };
  }, [session]);
  const rows = useMemo(() => (all ? filterByName(all, q) : []), [all, q]);

  const send = (body: SpaceBody) => {
    const chosen = body.space_id === null ? null : all?.find((x) => x.id === body.space_id) ?? null;
    void onSave(body, chosen).then((r) => {
      if (r === null) onClose();
      else if (typeof r === 'string') { if (r !== '') setFail(r); }
      else if (!body.confirm_space_move) {
        const fp = r.moveFingerprint;
        Alert.alert('Перенести завдання?', 'Після переносу частина людей може втратити доступ до завдання.', [
          { text: 'Скасувати', style: 'cancel' },
          { text: 'Перенести', onPress: () => send({ space_id: body.space_id, confirm_space_move: fp }) },
        ]);
      }
    });
  };
  const save = (id: string | null) => {
    if (busy) return;
    setFail(null);
    send({ space_id: id });
  };

  let list;
  if (loadFail) list = <AppText color="danger" accessibilityLiveRegion="polite">{loadFail}</AppText>;
  else if (!all) list = <ActivityIndicator color={c.accent} accessibilityLabel="Завантаження…" />;
  else {
    list = (
      <FlatList
        data={rows}
        keyExtractor={(r) => r.id}
        keyboardShouldPersistTaps="handled"
        keyboardDismissMode="on-drag"
        renderItem={({ item }) => (
          <Pressable accessibilityRole="button" accessibilityState={{ selected: item.id === current, disabled: busy }} disabled={busy}
            onPress={() => save(item.id)}
            style={({ pressed }) => [styles.touch, pressed ? styles.pressed : null]}>
            <AppText color={item.id === current ? 'accentText' : 'text'} numberOfLines={2}>{item.name}</AppText>
          </Pressable>
        )}
      />
    );
  }

  return (
    <Modal visible animationType="slide" onRequestClose={onClose}>
      <View style={[styles.fill, {
        backgroundColor: c.bg, paddingTop: insets.top + theme.space.sm, paddingBottom: kb > 0 ? kb : insets.bottom + theme.space.md,
        paddingHorizontal: theme.space.md, gap: theme.space.md,
      }]}>
        <View style={[styles.row, { gap: theme.space.sm }]}>
          <AppText variant="subtitle" accessibilityRole="header" numberOfLines={1} style={styles.fill}>Простір</AppText>
          <Pressable accessibilityRole="button" onPress={onClose} style={({ pressed }) => [styles.touch, pressed ? styles.pressed : null]}>
            <AppText variant="label" color="accentText">Скасувати</AppText>
          </Pressable>
        </View>
        <TextInput
          value={q}
          onChangeText={setQ}
          autoCorrect={false}
          placeholder="Пошук простору"
          placeholderTextColor={c.textMuted}
          accessibilityLabel="Пошук простору"
          style={[styles.input, {
            backgroundColor: c.surface, borderColor: c.fieldBorder, borderRadius: theme.radius.lg,
            paddingHorizontal: theme.space.md, color: c.text, fontSize: theme.type.body.fontSize,
          }, theme.fontsLoaded ? { fontFamily: theme.type.body.fontFamily } : null]}
        />
        {current && !required ? (
          <Pressable accessibilityRole="button" disabled={busy} onPress={() => save(null)}
            style={({ pressed }) => [styles.touch, pressed ? styles.pressed : null]}>
            <AppText color="danger">Без простору</AppText>
          </Pressable>
        ) : null}
        <View style={styles.fill}>{list}</View>
        {busy ? <ActivityIndicator color={c.accent} /> : null}
        {fail ? <AppText variant="caption" color="danger" accessibilityLiveRegion="polite">{fail}</AppText> : null}
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  fill: { flex: 1 },
  row: { flexDirection: 'row', alignItems: 'center' },
  touch: { minHeight: minTouch, justifyContent: 'center' },
  input: { minHeight: minTouch, borderWidth: StyleSheet.hairlineWidth },
  pressed: { opacity: 0.6 },
});
