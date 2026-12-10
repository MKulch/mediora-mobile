// MM-9c (Л10): обговорення завдання (§5.13.6, артборд 9) — той самий ChatScreen у рамках завдання.
// Картка — з кешу (getCard) чи getWorkItem (без «прочитано» предмета: це не показ картки). Режим: співробітник-учасник
// з картки — одразу розмова; інакше openDiscussion (повтор безпечний) → учасник — розмова, ні — читання.
// Не учасник: сторінки й файли — маршрутами завдання; «Приєднатися» = watchTask + openDiscussion.
// Наживо: кімната work_item — усім; кімната розмови — лише співробітнику-учаснику (зовнішньому ⛔, §5.11.4).
// «Для мене» — postDiscussionOpened раз на фокус, лише співробітнику (зовнішньому «Для мене» закрито).
import { router, useFocusEffect } from 'expo-router';
import { useCallback, useEffect, useRef, useState } from 'react';
import { ActivityIndicator, Pressable, StyleSheet, View } from 'react-native';

import { ApiError } from '../api/http';
import { isExternal } from '../auth/session';
import { useSession } from '../auth/SessionProvider';
import { AttachmentPathProvider } from '../media/attachmentPathContext';
import { watchRoom } from '../messenger/liveRooms';
import { postDiscussionOpened } from '../notifications/notifyApi';
import { chatMode, parseDiscussion } from '../tasks/discussion';
import { getCard, parseCard, putCard, type TaskCard } from '../tasks/taskCard';
import { getWorkItem, openDiscussion, taskMessageFilePath, watchTask } from '../tasks/tasksApi';
import { dueWords, STATUS_TITLES } from '../tasks/tasksCore';
import { useTheme } from '../theme/ThemeProvider';
import { minTouch } from '../theme/tokens';
import { AppText } from '../ui/AppText';
import { Button } from '../ui/Button';
import { Screen } from '../ui/Screen';
import { ChatScreen, useToTaskCard } from './ChatScreen';

type State =
  | { kind: 'loading' }
  | { kind: 'notFound' }
  | { kind: 'error' }
  | { kind: 'ready'; card: TaskCard; mode: 'chat' | 'read'; conversationId: number | null };

const JOIN_FAIL = 'Не вдалося приєднатися. Спробуй ще раз.';

export function TaskChatScreen({ id, focusId = null }: { id: string | null; focusId?: number | null }) {
  const theme = useTheme();
  if (!id) {
    return (
      <Screen insets="bottom" centered>
        <AppText variant="subtitle" style={[styles.textCenter, { padding: theme.space.lg }]}>Завдання недоступне.</AppText>
      </Screen>
    );
  }
  return <TaskChatView id={id} focusId={focusId} />;
}

function TaskChatView({ id, focusId }: { id: string; focusId: number | null }) {
  const theme = useTheme();
  const c = theme.colors;
  const { session, state: auth } = useSession();
  const external = auth.kind === 'signedIn' && isExternal(auth.user);
  const [state, setState] = useState<State>({ kind: 'loading' });
  const gen = useRef(0);
  const toCard = useToTaskCard(id);

  const load = useCallback(async () => {
    const g = ++gen.current;
    setState({ kind: 'loading' });
    try {
      let card = getCard(id);
      if (!card || card.partial) {
        const parsed = parseCard(await session.authed((t) => getWorkItem(t, id)), external);
        if (!parsed) throw new ApiError('bad_response', 0);
        card = parsed;
        putCard(id, card);
      }
      if (g !== gen.current) return;
      if (!external && card.discussion && chatMode(card.discussion) === 'chat') {
        setState({ kind: 'ready', card, mode: 'chat', conversationId: card.discussion.conversationId });
        return;
      }
      const d = parseDiscussion(await session.authed((t) => openDiscussion(t, id)));
      if (g !== gen.current) return;
      setState({ kind: 'ready', card, mode: chatMode(d), conversationId: d?.conversationId ?? null });
    } catch (e) {
      if (g !== gen.current) return;
      const nf = e instanceof ApiError && (e.status === 404 || e.code === 'not_found');
      setState({ kind: nf ? 'notFound' : 'error' });
    }
  }, [id, session, external]);

  useEffect(() => {
    void load();
    return () => { gen.current += 1; };
  }, [load]);

  const ready = state.kind === 'ready';
  const mode = ready ? state.mode : null;
  const cid = ready ? state.conversationId : null;

  // Кімнати — лише у фокусі; кімната розмови — лише співробітнику-учаснику.
  useFocusEffect(useCallback(() => {
    if (!ready) return undefined;
    const unwatchTask = watchRoom('work_item', id);
    let unwatchConv: (() => void) | null = null;
    if (!external && mode === 'chat' && cid !== null) unwatchConv = watchRoom('conversation', String(cid));
    return () => { unwatchTask(); if (unwatchConv) unwatchConv(); };
  }, [ready, id, external, mode, cid]));

  // Справа «коментарі» — раз на фокус (зміна режиму після «Приєднатися» нового запиту не дає); збій — тихо.
  useFocusEffect(useCallback(() => {
    if (!ready || external) return undefined;
    void session.authed((t) => postDiscussionOpened(t, 'work_item', id)).catch(() => {});
    return undefined;
  }, [ready, external, session, id]));

  const onJoin = useCallback(async (): Promise<string | null> => {
    try {
      await session.authed((t) => watchTask(t, id));
      const d = parseDiscussion(await session.authed((t) => openDiscussion(t, id)));
      if (chatMode(d) !== 'chat' || !d) return JOIN_FAIL;
      setState((s) => {
        if (s.kind !== 'ready') return s;
        const card = external ? s.card : { ...s.card, discussion: d };
        putCard(id, card);
        return { kind: 'ready', card, mode: 'chat', conversationId: d.conversationId };
      });
      return null;
    } catch {
      return JOIN_FAIL;
    }
  }, [id, session, external]);

  const path = useCallback((attId: number, inline: boolean) => taskMessageFilePath(id, attId, inline), [id]);

  if (state.kind === 'notFound') {
    return (
      <Screen insets="bottom" centered>
        <View style={{ gap: theme.space.md, alignItems: 'stretch', padding: theme.space.lg }}>
          <AppText variant="subtitle" style={styles.textCenter}>Завдання не знайдено або тобі його не видно.</AppText>
          <Button label="Назад" variant="secondary" onPress={() => { if (router.canGoBack()) router.back(); else router.replace('/tasks'); }} />
        </View>
      </Screen>
    );
  }
  if (state.kind !== 'ready') {
    return (
      <Screen insets="bottom" centered>
        {state.kind === 'error' ? (
          <View style={{ gap: theme.space.md, alignItems: 'stretch', padding: theme.space.lg }}>
            <AppText variant="subtitle" style={styles.textCenter}>Не вдалося відкрити обговорення.</AppText>
            <Button label="Спробувати ще" onPress={() => void load()} />
          </View>
        ) : <ActivityIndicator color={c.accent} accessibilityLabel="Завантаження…" />}
      </Screen>
    );
  }

  const card = state.card;
  const due = dueWords(card.dueAt, card.isOpen, new Date());
  const status = STATUS_TITLES[card.status] ?? card.statusTitle;
  const strip = (
    <View style={[styles.strip, {
      backgroundColor: c.surface, borderBottomColor: c.border, paddingHorizontal: theme.space.md, gap: theme.space.sm,
    }]}>
      <AppText variant="caption" color="textMuted" numberOfLines={1} style={styles.shrink}>
        {due ? `${status} · ${due.text}` : status}
      </AppText>
      <Pressable accessibilityRole="link" onPress={toCard} hitSlop={theme.space.xs}
        style={({ pressed }) => [styles.link, pressed ? styles.pressed : null]}>
        <AppText variant="label" color="accentText">Картка</AppText>
      </Pressable>
    </View>
  );
  const task = { id, conversationId: cid, mode: state.mode, title: card.title, onJoin, strip };
  const screen = <ChatScreen id={null} focusId={focusId} task={task} />;
  return state.mode === 'read' ? <AttachmentPathProvider path={path}>{screen}</AttachmentPathProvider> : screen;
}

const styles = StyleSheet.create({
  textCenter: { textAlign: 'center' },
  shrink: { flexShrink: 1 },
  strip: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', borderBottomWidth: StyleSheet.hairlineWidth },
  link: { minHeight: minTouch, justifyContent: 'center' },
  pressed: { opacity: 0.6 },
});
