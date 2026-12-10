// MM-7a (Л7): вкладка «Чати» — список розмов з Медіори, фільтри, смуга «Чекають на тебе», «потягни, щоб оновити».
// MM-7b (Л7ґ): рядок і картка смуги відкривають розмову `/chat/<id>`.
import Ionicons from '@expo/vector-icons/Ionicons';
import { router } from 'expo-router';
import { useEffect, useMemo, useRef, useState } from 'react';
import { ActivityIndicator, FlatList, Pressable, RefreshControl, ScrollView, StyleSheet, View } from 'react-native';

import {
  badgeText, filterConversations, lastTime, previewText, rowLabel, timeLabel, waitingList,
  type ChatFilter, type Conversation, type WaitingTag,
} from '../messenger/messengerCore';
import { ApiError } from '../api/http';
import { isExternal } from '../auth/session';
import { useSession } from '../auth/SessionProvider';
import { useMedioraImage } from '../media/useMedioraImage';
import { convError, parseOpened, type ConvAction, type FoundUser } from '../messenger/conversationCore';
import { openDirect, setMuted, setPinned } from '../messenger/messengerApi';
import { useMessenger } from '../messenger/MessengerProvider';
import { prefetchThread } from '../messenger/useThread';
import { useTheme } from '../theme/ThemeProvider';
import { minTouch, type ColorName } from '../theme/tokens';
import { AppText } from '../ui/AppText';
import { Avatar } from '../ui/Avatar';
import { Button } from '../ui/Button';
import { Screen } from '../ui/Screen';
import { ChatActions } from './ChatActions';
import { NewGroupSheet } from './NewGroupSheet';
import { PeoplePicker } from './PeoplePicker';
import { TabHeader } from './TabHeader';

const FAB = 56;
const NO_ONE: ReadonlySet<number> = new Set();

const FILTERS: { value: ChatFilter; label: string }[] = [
  { value: 'all', label: 'Усі' },
  { value: 'unread', label: 'Непрочитані' },
  { value: 'groups', label: 'Групи' },
];
const TAGS: Record<WaitingTag, { label: string; bg: ColorName; fg: ColorName }> = {
  mention: { label: '@ тебе', bg: 'accent', fg: 'onAccent' },
  question: { label: 'питання', bg: 'bubbleOther', fg: 'accentText' },
  direct: { label: 'особисто', bg: 'bubbleOther', fg: 'text' },
};
// MM-7d (Л9): «@ тебе» — зі згадок, що прийшли потоком, поки застосунок відкритий.

export function ChatsScreen() {
  const theme = useTheme();
  const { session, state: auth } = useSession();
  // MM-7h4 (Л14): зовнішньому пошук повідомлень і група закриті (§5.14.3) — без лупи й «Нова група».
  const external = auth.kind === 'signedIn' && isExternal(auth.user);
  const c = theme.colors;
  const { conversations, loading, error, refresh, reloadQuiet, showWaiting, mentioned } = useMessenger();
  const [filter, setFilter] = useState<ChatFilter>('all');
  const list = useMemo(() => filterConversations(conversations ?? [], filter), [conversations, filter]);
  const waiting = useMemo(() => waitingList(conversations ?? [], mentioned), [conversations, mentioned]);
  const now = new Date();
  // MM-7h2 (Л6): один аркуш дій на екран; повторний тап, поки запит у польоті, — ігнорується; помилка — 4 с.
  const [sheet, setSheet] = useState<Conversation | null>(null);
  const [fail, setFail] = useState<string | null>(null);
  const busy = useRef(false);
  useEffect(() => {
    if (fail === null) return undefined;
    const h = setTimeout(() => setFail(null), 4000);
    return () => clearTimeout(h);
  }, [fail]);
  const onAction = (chat: Conversation, a: ConvAction) => {
    setSheet(null);
    if (a === 'info') {
      router.push('/chat-info/' + chat.id);
      return;
    }
    if (busy.current) return;
    busy.current = true;
    const call = a === 'pin' || a === 'unpin'
      ? (t: string) => setPinned(t, chat.id, a === 'pin')
      : (t: string) => setMuted(t, chat.id, a === 'mute');
    session.authed(call).then(() => reloadQuiet(), (e: unknown) => {
      setFail(convError('settings', e instanceof ApiError ? e.code : 'unknown', e instanceof ApiError && e.message !== e.code ? e.message : null));
    }).finally(() => { busy.current = false; });
  };

  // MM-7h3 (Л2): «Нова розмова» — пошук людини (одним тапом — особиста) або «Нова група» → вибір → назва.
  const [picker, setPicker] = useState<'direct' | 'group' | null>(null);
  const [groupPeople, setGroupPeople] = useState<FoundUser[] | null>(null);
  // Заголовок нової розмови — зі списку, тож спершу перечитати його, тоді відкрити.
  const openConversation = async (id: number) => {
    await reloadQuiet();
    setPicker(null);
    setGroupPeople(null);
    router.push('/chat/' + id);
  };
  const openPerson = (ids: number[]): Promise<string | null> => session.authed((t) => openDirect(t, ids[0])).then(
    async (raw) => {
      const nid = parseOpened(raw);
      if (nid === null) return convError('open', 'unknown', null);
      await openConversation(nid);
      return null;
    },
    (e: unknown) => convError('open', e instanceof ApiError ? e.code : 'unknown', e instanceof ApiError && e.message !== e.code ? e.message : null),
  );
  const pickGroup = (_ids: number[], people: FoundUser[]): Promise<string | null> => {
    setGroupPeople(people);
    return Promise.resolve(null);
  };

  let body;
  if (conversations === null && !error) {
    body = (
      <View style={styles.center}>
        <ActivityIndicator size="large" color={c.accent} accessibilityLabel="Завантаження…" />
      </View>
    );
  } else if (conversations === null) {
    body = (
      <View style={[styles.center, { gap: theme.space.md }]}>
        <AppText variant="body" style={styles.textCenter}>
          {error === 'network' ? "Немає зв'язку з Медіорою." : 'Не вдалося завантажити чати.'}
        </AppText>
        <Button label="Спробувати ще" onPress={() => void refresh()} />
      </View>
    );
  } else {
    const header = (
      <View style={{ gap: theme.space.md, paddingBottom: theme.space.sm }}>
        {fail ? (
          <AppText variant="caption" color="danger" accessibilityLiveRegion="polite">{fail}</AppText>
        ) : null}
        {error ? (
          <AppText variant="caption" color="textMuted" accessibilityLiveRegion="polite">
            {error === 'network'
              ? "Немає зв'язку. Показуємо те, що вже завантажено."
              : 'Не вдалося оновити. Показуємо те, що вже завантажено.'}
          </AppText>
        ) : null}
        {showWaiting && filter === 'all' && waiting.length > 0 ? (
          <View style={{ gap: theme.space.sm }}>
            <AppText variant="caption" color="textMuted" accessibilityRole="header">Чекають на тебе</AppText>
            <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: theme.space.sm }}>
              {waiting.map(({ conversation: w, tag }) => {
                const t = TAGS[tag];
                return (
                  <Pressable
                    key={w.id}
                    accessibilityRole="button"
                    accessibilityLabel={`${t.label}: ${w.title}. ${previewText(w)}`}
                    onPressIn={() => prefetchThread(session, w.id)}
                    onPress={() => router.push('/chat/' + w.id)}
                    style={({ pressed }) => [styles.card, pressed ? styles.pressed : null, { backgroundColor: c.surface, borderColor: c.border, borderRadius: theme.radius.md, padding: theme.space.md, gap: theme.space.xs }]}
                  >
                    <View style={[styles.row, { gap: theme.space.sm }]}>
                      <ChatAvatar chat={w} size={28} />
                      <View style={[styles.pill, { backgroundColor: c[t.bg], paddingHorizontal: theme.space.sm }]}>
                        <AppText variant="caption" color={t.fg}>{t.label}</AppText>
                      </View>
                    </View>
                    <AppText variant="label" numberOfLines={1}>{w.title}</AppText>
                    <AppText variant="body" color="textMuted" numberOfLines={2}>{previewText(w)}</AppText>
                  </Pressable>
                );
              })}
            </ScrollView>
          </View>
        ) : null}
      </View>
    );
    body = (
      <FlatList
        data={list}
        keyExtractor={(item) => String(item.id)}
        ListHeaderComponent={header}
        renderItem={({ item }) => <ChatRow c={item} now={now} onActions={setSheet} />}
        ItemSeparatorComponent={() => <View style={[styles.sep, { backgroundColor: c.border, marginLeft: 48 + theme.space.md }]} />}
        ListEmptyComponent={<Empty filter={filter} />}
        contentContainerStyle={{ paddingBottom: FAB + theme.space.md * 2 }}
        refreshControl={
          <RefreshControl
            refreshing={loading}
            onRefresh={() => void refresh()}
            colors={[c.accent]}
            tintColor={c.accent}
            progressBackgroundColor={c.surface}
          />
        }
      />
    );
  }

  return (
    <Screen insets="top">
      <TabHeader title="Чати">
        <View style={[styles.row, { gap: theme.space.sm }]}>
        <View accessibilityRole="radiogroup" accessibilityLabel="Фільтр чатів" style={[styles.wrap, styles.fill, { gap: theme.space.sm }]}>
          {FILTERS.map((f) => {
            const checked = f.value === filter;
            return (
              <Pressable
                key={f.value}
                accessibilityRole="radio"
                accessibilityState={{ checked }}
                onPress={() => setFilter(f.value)}
                hitSlop={theme.space.xs}
                style={[styles.chip, {
                  borderRadius: theme.radius.lg, paddingHorizontal: theme.space.md,
                  backgroundColor: checked ? c.accent : c.surface, borderColor: checked ? c.accent : c.border,
                }]}
              >
                <AppText variant="label" color={checked ? 'onAccent' : 'text'}>{f.label}</AppText>
              </Pressable>
            );
          })}
        </View>
        {/* MM-7h9 (Л5): пошук повідомлень — і зовнішньому (§5.14.7). */}
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="Пошук повідомлень"
          onPress={() => router.push('/search')}
          hitSlop={theme.space.xs}
          style={({ pressed }) => [styles.icon, pressed ? styles.pressed : null]}
        >
          <Ionicons name="search" size={22} color={c.accentText} />
        </Pressable>
        </View>
      </TabHeader>
      <View style={styles.fill}>
        {body}
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="Нова розмова"
          onPress={() => setPicker('direct')}
          style={({ pressed }) => [styles.fab, {
            backgroundColor: c.accent, right: theme.space.md, bottom: theme.space.md,
          }, pressed ? styles.pressed : null]}
        >
          <Ionicons name="create-outline" size={24} color={c.onAccent} />
        </Pressable>
      </View>
      {sheet !== null ? (
        <ChatActions chat={sheet} onAction={(a) => onAction(sheet, a)} onClose={() => setSheet(null)} />
      ) : null}
      {/* Один екземпляр на обидва кроки: «Нова група» не закриває й не відкриває вікно вдруге (введене лишається). */}
      {picker !== null ? (
        <PeoplePicker
          single={picker === 'direct'}
          title={picker === 'direct' ? 'Нова розмова' : 'Нова група'}
          exclude={NO_ONE}
          confirmLabel={(n) => (n > 0 ? 'Далі (' + n + ')' : 'Далі')}
          onConfirm={picker === 'direct' ? openPerson : pickGroup}
          onClose={() => setPicker(null)}
          lead={!external && picker === 'direct' ? (
            <Pressable accessibilityRole="button" accessibilityLabel="Нова група" onPress={() => setPicker('group')}
              style={({ pressed }) => [styles.row, styles.touch, { gap: theme.space.md }, pressed ? styles.pressed : null]}>
              <Ionicons name="people-outline" size={24} color={c.accentText} />
              <AppText variant="body" color="accentText" style={styles.fill}>Нова група</AppText>
            </Pressable>
          ) : undefined}
        />
      ) : null}
      {groupPeople !== null && picker === null ? (
        <NewGroupSheet people={groupPeople} onCreated={openConversation} onClose={() => setGroupPeople(null)} />
      ) : null}
    </Screen>
  );
}

function ChatRow({ c: chat, now, onActions }: { c: Conversation; now: Date; onActions(chat: Conversation): void }) {
  const theme = useTheme();
  const { session } = useSession();
  const c = theme.colors;
  const unread = chat.unread_count > 0;
  const badge = badgeText(chat.unread_count);
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={rowLabel(chat, now)}
      accessibilityActions={[{ name: 'actions', label: 'Дії з розмовою' }]}
      onAccessibilityAction={(e) => { if (e.nativeEvent.actionName === 'actions') onActions(chat); }}
      onPressIn={() => prefetchThread(session, chat.id)}
      onPress={() => router.push('/chat/' + chat.id)}
      onLongPress={() => onActions(chat)}
      delayLongPress={350}
      style={({ pressed }) => [styles.row, pressed ? styles.pressed : null, { gap: theme.space.md, paddingVertical: theme.space.sm }]}
    >
      <ChatAvatar chat={chat} size={48} />
      <View style={[styles.fill, { gap: theme.space.xs }]}>
        <View style={[styles.row, { gap: theme.space.xs }]}>
          <AppText variant={unread ? 'bodyStrong' : 'body'} numberOfLines={1} style={styles.shrink}>{chat.title}</AppText>
          {chat.pinned ? <Ionicons name="pin" size={14} color={c.textMuted} accessible={false} /> : null}
          {chat.muted ? <Ionicons name="notifications-off-outline" size={16} color={c.textMuted} accessible={false} /> : null}
          <View style={styles.fill} />
          <AppText variant="caption" color={unread && !chat.muted ? 'accentText' : 'textMuted'}>{timeLabel(lastTime(chat), now)}</AppText>
        </View>
        <View style={[styles.row, { gap: theme.space.sm }]}>
          <AppText variant="body" color="textMuted" numberOfLines={1} style={styles.fill}>{previewText(chat)}</AppText>
          {badge ? (
            <View style={[styles.pill, styles.count, { backgroundColor: chat.muted ? c.bubbleOther : c.accent, paddingHorizontal: theme.space.xs }]}>
              <AppText variant="caption" color={chat.muted ? 'text' : 'onAccent'}>{badge}</AppText>
            </View>
          ) : null}
        </View>
      </View>
    </Pressable>
  );
}

// MM-7c (Л3, Л4): фото з Медіори (з Bearer) чи Google; без фото — колір за id розмови, як у вебі.
function ChatAvatar({ chat, size }: { chat: Conversation; size: number }) {
  const src = useMedioraImage(chat.avatar_url);
  return <Avatar name={chat.title} pictureUrl={src?.uri ?? null} headers={src?.headers} colorKey={chat.id} size={size} />;
}

function Empty({ filter }: { filter: ChatFilter }) {
  const theme = useTheme();
  return (
    <View style={[styles.empty, { gap: theme.space.sm, paddingVertical: theme.space.xl }]}>
      <View accessible={false} importantForAccessibility="no-hide-descendants">
        <Ionicons name="chatbubbles" size={48} color={theme.colors.accent} />
      </View>
      {filter === 'all' ? (
        <>
          <AppText variant="subtitle" style={styles.textCenter}>Розмов ще немає</AppText>
          <AppText variant="body" color="textMuted" style={styles.textCenter}>Тут будуть твої особисті чати й групи з Медіори.</AppText>
        </>
      ) : (
        <AppText variant="subtitle" style={styles.textCenter}>{filter === 'unread' ? 'Усе прочитано' : 'Груп поки немає'}</AppText>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  fill: { flex: 1 },
  shrink: { flexShrink: 1 },
  row: { flexDirection: 'row', alignItems: 'center' },
  wrap: { flexDirection: 'row', flexWrap: 'wrap' },
  center: { flex: 1, alignItems: 'center', justifyContent: 'center' },
  textCenter: { textAlign: 'center' },
  chip: { minHeight: 40, justifyContent: 'center', borderWidth: StyleSheet.hairlineWidth },
  card: { width: 240, borderWidth: StyleSheet.hairlineWidth },
  pill: { borderRadius: 999, alignItems: 'center', justifyContent: 'center' },
  count: { minWidth: 22, minHeight: 22 },
  sep: { height: StyleSheet.hairlineWidth },
  empty: { alignItems: 'center', justifyContent: 'center' },
  touch: { minHeight: minTouch },
  icon: { minWidth: minTouch, minHeight: minTouch, alignItems: 'center', justifyContent: 'center' },
  fab: { position: 'absolute', width: FAB, height: FAB, borderRadius: FAB / 2, alignItems: 'center', justifyContent: 'center' },
  pressed: { opacity: 0.6 },
});
