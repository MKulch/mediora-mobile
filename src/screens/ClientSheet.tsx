// MM-9d (Л6): вибір клієнта завдання (лише співробітнику, perms.client) — пошук від 2 знаків через 300 мс
// (GET /clients/search, §5.13.16; 3+ цифри — за телефоном), відповідь для старого запиту — геть. «Без клієнта» → null.
// Вікно — як PeoplePicker (Modal на весь екран). Помилка збереження — текст, вікно лишається відкритим.
import { useEffect, useRef, useState } from 'react';
import { ActivityIndicator, FlatList, Modal, Pressable, StyleSheet, TextInput, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { ApiError } from '../api/http';
import { useSession } from '../auth/SessionProvider';
import { editError, parseClients, type ClientChoice } from '../tasks/taskEdit';
import { searchClients } from '../tasks/tasksApi';
import type { EditResult } from '../tasks/useTaskCard';
import { useTheme } from '../theme/ThemeProvider';
import { minTouch } from '../theme/tokens';
import { AppText } from '../ui/AppText';
import { useKeyboardInset } from '../ui/useKeyboardInset';

const PAUSE = 300;

type Found = { status: 'short' } | { status: 'loading' } | { status: 'ready'; rows: ClientChoice[] } | { status: 'error'; text: string };

// MM-9f (Л6): другий аргумент onSave — вибраний рядок (null — «Без клієнта»): форма нового завдання бере з нього назву.
export function ClientSheet({ current, busy, onSave, onClose }: {
  current: string | null;
  busy: boolean;
  onSave(body: { client_id: string | null }, chosen?: ClientChoice | null): Promise<EditResult>;
  onClose(): void;
}) {
  const theme = useTheme();
  const c = theme.colors;
  const insets = useSafeAreaInsets();
  // MM-9h (Л11): поле пошуку зверху — кінець списку над клавіатурою (низ контейнера = клавіатура), список ховає її при прокрутці.
  const kb = useKeyboardInset();
  const { session } = useSession();
  const [q, setQ] = useState('');
  const [found, setFound] = useState<Found>({ status: 'short' });
  const [fail, setFail] = useState<string | null>(null);
  const seq = useRef(0);

  useEffect(() => {
    const my = ++seq.current;
    const text = q.trim();
    if (text.length < 2) {
      setFound({ status: 'short' });
      return undefined;
    }
    setFound({ status: 'loading' });
    const h = setTimeout(() => {
      session.authed((t) => searchClients(t, text)).then((raw) => {
        if (my === seq.current) setFound({ status: 'ready', rows: parseClients(raw) });
      }, (e: unknown) => {
        if (my !== seq.current) return;
        setFound({ status: 'error', text: editError(e instanceof ApiError ? e.code : null, e instanceof ApiError ? e.status : null) });
      });
    }, PAUSE);
    return () => clearTimeout(h);
  }, [q, session]);

  const save = (id: string | null) => {
    if (busy) return;
    setFail(null);
    const chosen = id === null || found.status !== 'ready' ? null : found.rows.find((r) => r.id === id) ?? null;
    void onSave({ client_id: id }, chosen).then((r) => {
      if (r === null) onClose();
      else if (typeof r === 'string' && r !== '') setFail(r);
    });
  };

  let list;
  if (found.status === 'short') list = <AppText color="textMuted">Введи щонайменше 2 літери.</AppText>;
  else if (found.status === 'loading') list = <ActivityIndicator color={c.accent} accessibilityLabel="Завантаження…" />;
  else if (found.status === 'error') list = <AppText color="danger" accessibilityLiveRegion="polite">{found.text}</AppText>;
  else if (found.rows.length === 0) list = <AppText color="textMuted">Нікого не знайдено.</AppText>;
  else {
    list = (
      <FlatList
        data={found.rows}
        keyExtractor={(r) => r.id}
        keyboardShouldPersistTaps="handled"
        keyboardDismissMode="on-drag"
        renderItem={({ item }) => (
          <Pressable accessibilityRole="button" accessibilityState={{ selected: item.id === current, disabled: busy }} disabled={busy}
            accessibilityLabel={[item.name, item.phone ?? '', item.manager ?? ''].filter(Boolean).join(', ')}
            onPress={() => save(item.id)}
            style={({ pressed }) => [styles.touch, { paddingVertical: theme.space.xs }, pressed ? styles.pressed : null]}>
            <AppText color={item.id === current ? 'accentText' : 'text'} numberOfLines={2}>{item.name}</AppText>
            {item.phone || item.manager ? (
              <AppText variant="caption" color="textMuted" numberOfLines={1}>{[item.phone ?? '', item.manager ?? ''].filter(Boolean).join(' · ')}</AppText>
            ) : null}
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
          <AppText variant="subtitle" accessibilityRole="header" numberOfLines={1} style={styles.fill}>Клієнт</AppText>
          <Pressable accessibilityRole="button" onPress={onClose} style={({ pressed }) => [styles.touch, pressed ? styles.pressed : null]}>
            <AppText variant="label" color="accentText">Скасувати</AppText>
          </Pressable>
        </View>
        <TextInput
          value={q}
          onChangeText={setQ}
          autoFocus
          autoCorrect={false}
          placeholder="Пошук клієнта"
          placeholderTextColor={c.textMuted}
          accessibilityLabel="Пошук клієнта"
          style={[styles.input, {
            backgroundColor: c.surface, borderColor: c.fieldBorder, borderRadius: theme.radius.lg,
            paddingHorizontal: theme.space.md, color: c.text, fontSize: theme.type.body.fontSize,
          }, theme.fontsLoaded ? { fontFamily: theme.type.body.fontFamily } : null]}
        />
        {current ? (
          <Pressable accessibilityRole="button" disabled={busy} onPress={() => save(null)}
            style={({ pressed }) => [styles.touch, pressed ? styles.pressed : null]}>
            <AppText color="danger">Без клієнта</AppText>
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
