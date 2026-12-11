// MM-7h3 (Л6): пошук повідомлень — по всіх розмовах (`/search`) чи в одній (`/search?c=<id>`).
// Запит — через 400 мс після введення, від 3 знаків; показується відповідь лише на останній запит (покоління);
// догрузка `before` — по одній сторінці. Результати — лише в пам'яті екрана (правило 400).
import { router, Stack } from 'expo-router';
import { useCallback, useEffect, useRef, useState } from 'react';
import { ActivityIndicator, FlatList, Pressable, StyleSheet, TextInput, View } from 'react-native';

import { ApiError } from '../api/http';
import { useSession } from '../auth/SessionProvider';
import { useMedioraImage } from '../media/useMedioraImage';
import { timeLabel } from '../messenger/messengerCore';
import { searchMessages } from '../messenger/messengerApi';
import { useMessenger } from '../messenger/MessengerProvider';
import {
  MIN_QUERY, mergeResults, parseResults, resultTitle, searchText, snippet, type Found,
} from '../messenger/searchCore';
import { useTheme } from '../theme/ThemeProvider';
import { minTouch } from '../theme/tokens';
import { AppText } from '../ui/AppText';
import { Avatar } from '../ui/Avatar';
import { Button } from '../ui/Button';
import { Screen } from '../ui/Screen';
import { useKeyboardInset } from '../ui/useKeyboardInset';

const PAUSE = 400;
const LIMIT = 30;

type State =
  | { status: 'short' }
  | { status: 'loading' }
  | { status: 'ready'; results: Found[]; nextBefore: number | null; hasMore: boolean }
  | { status: 'error'; text: string };

const failText = (e: unknown) => {
  if (e instanceof ApiError && e.message !== e.code) return e.message;
  if (e instanceof ApiError && e.code === 'network') return "Немає зв'язку.";
  return 'Не вдалося знайти повідомлення.';
};

export function SearchScreen({ conversationId }: { conversationId: number | null }) {
  const theme = useTheme();
  // MM-9h (Л11): поле пошуку зверху — кінець списку над клавіатурою (низ контейнера = клавіатура), список ховає її при прокрутці.
  const kb = useKeyboardInset();
  const c = theme.colors;
  const { session } = useSession();
  const { conversations } = useMessenger();
  const list = conversations ?? [];
  const chatTitle = conversationId === null ? null : list.find((x) => x.id === conversationId)?.title ?? null;
  const title = conversationId === null ? 'Пошук' : 'Пошук: ' + (chatTitle ?? 'Розмова');
  const [q, setQ] = useState('');
  const [state, setState] = useState<State>({ status: 'short' });
  const [more, setMore] = useState(false);
  const [retry, setRetry] = useState(0);
  const seq = useRef(0);
  const paging = useRef(false);
  const text = q.trim();

  useEffect(() => {
    const my = ++seq.current;
    paging.current = false;
    setMore(false);
    if (text.length < MIN_QUERY) {
      setState({ status: 'short' });
      return undefined;
    }
    setState({ status: 'loading' });
    const h = setTimeout(() => {
      session.authed((t) => searchMessages(t, text, { conversationId, limit: LIMIT })).then((raw) => {
        if (my !== seq.current) return;
        const p = parseResults(raw);
        setState(p ? { status: 'ready', ...p } : { status: 'error', text: 'Не вдалося знайти повідомлення.' });
      }, (e: unknown) => {
        if (my === seq.current) setState({ status: 'error', text: failText(e) });
      });
    }, PAUSE);
    return () => clearTimeout(h);
  }, [text, conversationId, session, retry]);

  // Наступна сторінка — не дві одночасно; відповідь на старий запит відкидається.
  const loadMore = useCallback(() => {
    if (state.status !== 'ready' || !state.hasMore || state.nextBefore === null || paging.current) return;
    const my = seq.current;
    const before = state.nextBefore;
    paging.current = true;
    setMore(true);
    session.authed((t) => searchMessages(t, text, { conversationId, before, limit: LIMIT })).then((raw) => {
      if (my !== seq.current) return;
      const p = parseResults(raw);
      setState((s) => (s.status === 'ready' && p
        ? { status: 'ready', results: mergeResults(s.results, p.results), nextBefore: p.nextBefore, hasMore: p.hasMore }
        : s));
    }, () => undefined).finally(() => {
      if (my !== seq.current) return;
      paging.current = false;
      setMore(false);
    });
  }, [state, session, text, conversationId]);

  let body;
  if (state.status === 'short') {
    body = <AppText variant="body" color="textMuted">Введи щонайменше 3 знаки.</AppText>;
  } else if (state.status === 'loading') {
    body = <ActivityIndicator color={c.accent} accessibilityLabel="Завантаження…" />;
  } else if (state.status === 'error') {
    body = (
      <View style={{ gap: theme.space.md }}>
        <AppText variant="body" accessibilityLiveRegion="polite">{state.text}</AppText>
        <Button label="Спробувати ще" onPress={() => setRetry((n) => n + 1)} />
      </View>
    );
  } else if (state.results.length === 0) {
    body = <AppText variant="body" color="textMuted">Нічого не знайдено.</AppText>;
  } else {
    const now = new Date();
    body = (
      <FlatList
        data={state.results}
        keyExtractor={(f) => String(f.id)}
        keyboardShouldPersistTaps="handled"
        keyboardDismissMode="on-drag"
        contentContainerStyle={kb > 0 ? { paddingBottom: kb } : undefined}
        onEndReached={loadMore}
        onEndReachedThreshold={0.5}
        ListFooterComponent={more ? <ActivityIndicator color={c.accent} accessibilityLabel="Завантаження…" /> : undefined}
        renderItem={({ item }) => (
          <ResultRow f={item} q={text} now={now} title={conversationId === null ? resultTitle(item, list) : null} />
        )}
      />
    );
  }

  return (
    <Screen insets="bottom">
      <Stack.Screen options={{ title }} />
      <View style={[styles.fill, { padding: theme.space.md, gap: theme.space.md }]}>
        <TextInput
          value={q}
          onChangeText={setQ}
          autoFocus
          autoCorrect={false}
          returnKeyType="search"
          placeholder="Пошук повідомлень"
          placeholderTextColor={c.textMuted}
          accessibilityLabel="Пошук повідомлень"
          style={[styles.input, {
            backgroundColor: c.surface, borderColor: c.fieldBorder, borderRadius: theme.radius.lg,
            paddingHorizontal: theme.space.md, paddingVertical: theme.space.sm, color: c.text,
            fontSize: theme.type.body.fontSize,
          }, theme.fontsLoaded ? { fontFamily: theme.type.body.fontFamily } : null]}
        />
        <View style={styles.fill}>{body}</View>
      </View>
    </Screen>
  );
}

// title — назва розмови (загальний пошук) чи null (пошук в одній розмові — замість назви ім'я автора).
function ResultRow({ f, q, now, title }: { f: Found; q: string; now: Date; title: string | null }) {
  const theme = useTheme();
  const src = useMedioraImage(f.author.avatar_url);
  const author = f.author.name ?? 'Невідомий';
  const plain = searchText(f.body);
  const s = snippet(plain, q);
  const time = timeLabel(f.created_at, now);
  const label = [title, author, plain, time].filter(Boolean).join('. ');
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      onPress={() => router.push('/chat/' + f.conversation_id + '?m=' + f.id)}
      style={({ pressed }) => [styles.row, styles.touch, { gap: theme.space.md, paddingVertical: theme.space.sm },
        pressed ? styles.pressed : null]}
    >
      <Avatar size={40} name={author} pictureUrl={src?.uri ?? null} headers={src?.headers} colorKey={f.author.user_id ?? undefined} />
      <View style={[styles.fill, { gap: theme.space.xs }]}>
        <View style={[styles.row, { gap: theme.space.sm }]}>
          <AppText variant="label" numberOfLines={1} style={styles.fill}>{title ?? author}</AppText>
          <AppText variant="caption" color="textMuted">{time}</AppText>
        </View>
        <AppText variant="body" color="textMuted" numberOfLines={2}>
          {title !== null ? author + ': ' : ''}
          {s.before}
          {s.match ? <AppText variant="body" color="accentText">{s.match}</AppText> : null}
          {s.after}
        </AppText>
      </View>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  fill: { flex: 1 },
  row: { flexDirection: 'row', alignItems: 'center' },
  touch: { minHeight: minTouch },
  input: { minHeight: minTouch, borderWidth: StyleSheet.hairlineWidth },
  pressed: { opacity: 0.6 },
});
