// MM-9e (Л10): «Змінити батьківське» (§5.13.10, PATCH parent_id) — лише співробітнику під perms.parent (зовнішньому закрито).
// Кандидати — наявний список завдань (§5.13.1: scope=all, status=open, q від 2 знаків, limit=20) через
// getWorkItems + parseList; пошук через 300 мс, відповідь для старого запиту — геть. Без кандидатів — саме завдання,
// поточний батько й діти картки. «Без батьківського» (лише коли батько є) → null. Збереження — onSave (t.edit, без
// автоповтору, картку перечитує); помилка — текст, вікно лишається; успіх — закривається. Вікно — як ClientSheet.
import { useEffect, useRef, useState } from 'react';
import { ActivityIndicator, FlatList, Modal, Pressable, StyleSheet, TextInput, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { ApiError } from '../api/http';
import { useSession } from '../auth/SessionProvider';
import type { TaskCard } from '../tasks/taskCard';
import { editError } from '../tasks/taskEdit';
import { getWorkItems } from '../tasks/tasksApi';
import { STATUS_TITLES, parseList, type ListQuery, type TaskRow } from '../tasks/tasksCore';
import type { EditResult } from '../tasks/useTaskCard';
import { useTheme } from '../theme/ThemeProvider';
import { minTouch } from '../theme/tokens';
import { AppText } from '../ui/AppText';
import { useKeyboardInset } from '../ui/useKeyboardInset';

const PAUSE = 300;

type Found = { status: 'short' } | { status: 'loading' } | { status: 'ready'; rows: TaskRow[] } | { status: 'error'; text: string };

const query = (q: string): ListQuery => ({
  scope: 'all', status: 'open', sort: 'activity', q, clientId: null, tag: null, assigneeId: null, signal: false, limit: 20, offset: 0,
});

export function ParentSheet({ card, busy, onSave, onClose }: {
  card: TaskCard;
  busy: boolean;
  onSave(parentId: string | null): Promise<EditResult>;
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
  const skip = new Set<string>([card.id, ...(card.parent ? [card.parent.id] : []), ...card.children.map((x) => x.id)]);

  useEffect(() => {
    const my = ++seq.current;
    const text = q.trim();
    if (text.length < 2) {
      setFound({ status: 'short' });
      return undefined;
    }
    setFound({ status: 'loading' });
    const h = setTimeout(() => {
      session.authed((t) => getWorkItems(t, query(text))).then((raw) => {
        if (my === seq.current) setFound({ status: 'ready', rows: parseList(raw).items });
      }, (e: unknown) => {
        if (my !== seq.current) return;
        setFound({ status: 'error', text: editError(e instanceof ApiError ? e.code : null, e instanceof ApiError ? e.status : null) });
      });
    }, PAUSE);
    return () => clearTimeout(h);
  }, [q, session]);

  const save = (parentId: string | null) => {
    if (busy) return;
    setFail(null);
    void onSave(parentId).then((r) => {
      if (r === null) onClose();
      else if (typeof r === 'string' && r !== '') setFail(r);
    });
  };

  let list;
  if (found.status === 'short') list = <AppText color="textMuted">Введи щонайменше 2 літери.</AppText>;
  else if (found.status === 'loading') list = <ActivityIndicator color={c.accent} accessibilityLabel="Завантаження…" />;
  else if (found.status === 'error') list = <AppText color="danger" accessibilityLiveRegion="polite">{found.text}</AppText>;
  else {
    const rows = found.rows.filter((r) => !skip.has(r.id));
    list = rows.length === 0 ? <AppText color="textMuted">Нікого не знайдено.</AppText> : (
      <FlatList
        data={rows}
        keyExtractor={(r) => r.id}
        keyboardShouldPersistTaps="handled"
        keyboardDismissMode="on-drag"
        renderItem={({ item }) => {
          const status = item.status_title ?? STATUS_TITLES[item.status] ?? item.status;
          return (
            <Pressable accessibilityRole="button" accessibilityState={{ disabled: busy }} disabled={busy}
              accessibilityLabel={[item.title, item.space_name ?? '', status].filter(Boolean).join(', ')}
              onPress={() => save(item.id)}
              style={({ pressed }) => [styles.touch, { paddingVertical: theme.space.xs }, pressed ? styles.pressed : null]}>
              <AppText numberOfLines={2}>{item.title}</AppText>
              <AppText variant="caption" color="textMuted" numberOfLines={1}>{[item.space_name ?? '', status].filter(Boolean).join(' · ')}</AppText>
            </Pressable>
          );
        }}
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
          <AppText variant="subtitle" accessibilityRole="header" numberOfLines={1} style={styles.fill}>Батьківське завдання</AppText>
          <Pressable accessibilityRole="button" onPress={onClose} style={({ pressed }) => [styles.touch, pressed ? styles.pressed : null]}>
            <AppText variant="label" color="accentText">Скасувати</AppText>
          </Pressable>
        </View>
        <TextInput
          value={q}
          onChangeText={setQ}
          autoFocus
          autoCorrect={false}
          placeholder="Пошук завдання"
          placeholderTextColor={c.textMuted}
          accessibilityLabel="Пошук завдання"
          style={[styles.input, {
            backgroundColor: c.surface, borderColor: c.fieldBorder, borderRadius: theme.radius.lg,
            paddingHorizontal: theme.space.md, color: c.text, fontSize: theme.type.body.fontSize,
          }, theme.fontsLoaded ? { fontFamily: theme.type.body.fontFamily } : null]}
        />
        {card.parent ? (
          <Pressable accessibilityRole="button" disabled={busy} onPress={() => save(null)}
            style={({ pressed }) => [styles.touch, pressed ? styles.pressed : null]}>
            <AppText color="danger">Без батьківського</AppText>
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
