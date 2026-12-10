// MM-8a (Л7): вкладка «Сповіщення». Співробітник — «Для мене» секціями (як у вебі); зовнішній і запасний режим
// сервера — стрічка сповіщень. Побачене — лише видиме (≥ 50 % щонайменше 250 мс, як у розмові), на передньому плані
// і коли вкладка у фокусі (гард — у NotificationsProvider). Браузер — MM-8d.
// MM-8b (Л5): лише в режимі attention — перемикач «Актуальне · Розібране · Активність», «Позначити все прочитаним»,
// дії рядка довгим натисканням (аркуш AttentionActions) і свайпами.
// MM-8c (Л4, Л5, Л7): рядки — memo без контексту (пропси сталі, час — раз на хвилину); натискання — Pressable
// gesture-handler, скрол — його ScrollView / FlatList / RefreshControl (прокрутка, що почалась на рядку, не відкриває
// рядок); стрічка (feed) — «Важливі · Активність» і «Усе · Завдання», як дзвіночок вебу.
import Ionicons from '@expo/vector-icons/Ionicons';
import { router, useFocusEffect } from 'expo-router';
import { memo, useCallback, useEffect, useMemo, useRef, useState, type ComponentProps } from 'react';
import { ActivityIndicator, SectionList, StyleSheet, View, type ListViewToken, type ScrollViewProps } from 'react-native';
import { FlatList, Pressable, RefreshControl, ScrollView } from 'react-native-gesture-handler';
import ReanimatedSwipeable, { SwipeDirection, type SwipeableMethods } from 'react-native-gesture-handler/ReanimatedSwipeable';

import { useMedioraImage } from '../media/useMedioraImage';
import { timeLabel } from '../messenger/messengerCore';
import { useNotifications } from '../notifications/NotificationsProvider';
import {
  SECTIONS, SECTION_TITLES, feedAuthor, inTab, reasonText, rowActions, rowHead, rowLine, rowTarget, snoozeText, topReason, typeName,
  type ActionKey, type ActivityItem, type AttnRow, type DoneRow, type FeedItem, type FeedSource, type FeedTab, type View as AttnView,
} from '../notifications/notifyCore';
import { useTheme } from '../theme/ThemeProvider';
import { minTouch } from '../theme/tokens';
import { AppText } from '../ui/AppText';
import { Avatar } from '../ui/Avatar';
import { Button } from '../ui/Button';
import { Screen } from '../ui/Screen';
import { AttentionActions, type SheetStep } from './AttentionActions';
import { TabHeader } from './TabHeader';

const VIEWS: { key: AttnView; label: string }[] = [
  { key: 'active', label: 'Актуальне' },
  { key: 'done', label: 'Розібране' },
  { key: 'activity', label: 'Активність' },
];
// MM-8c (Л7, Л8): стрічка — вкладки й чипи дзвіночка вебу.
const FEED_TABS: { key: FeedTab; label: string }[] = [
  { key: 'important', label: 'Важливі' },
  { key: 'activity', label: 'Активність' },
];
const FEED_SOURCES: { key: FeedSource; label: string }[] = [
  { key: 'all', label: 'Усе' },
  { key: 'work_items', label: 'Завдання' },
];
type OnSheet = (row: AttnRow, start: SheetStep) => void;
type OnAct = (row: AttnRow, key: ActionKey, until?: string) => void;
type OnRow = (row: AttnRow) => void;

type IconName = ComponentProps<typeof Ionicons>['name'];
const TYPE_ICONS: Record<string, IconName> = {
  work_item: 'checkbox-outline',
  conversation: 'chatbubbles-outline',
  space: 'albums-outline',
  lead: 'person-add-outline',
  event: 'calendar-outline',
  reminder: 'alarm-outline',
  approval_request: 'checkmark-done-outline',
};
const AVATAR = 40;
const MINUTE_MS = 60000;

// Скрол SectionList — ScrollView gesture-handler: натискання рядка скасовується, щойно почалась прокрутка.
const renderScroll = (p: ScrollViewProps) => <ScrollView {...p} />;

export function NotificationsScreen() {
  const theme = useTheme();
  const c = theme.colors;
  const n = useNotifications();
  const { mode, attention, feed, loading, error, refresh, setFocused, view, done, activity, feedTab, feedSource, feedCounts } = n;
  const [sheet, setSheet] = useState<{ row: AttnRow; start: SheetStep } | null>(null);
  const onSheet = useCallback<OnSheet>((row, start) => setSheet({ row, start }), []);
  const pageScrolled = useRef(false);
  // Свіжі значення контексту для сталих колбеків (рядки й видимість не перемальовуються від зміни контексту).
  const latest = useRef(n);
  latest.current = n;
  const onOpen = useCallback<OnRow>((row) => openRow(row, latest.current.opened), []);
  const onAct = useCallback<OnAct>((row, key, until) => latest.current.act(row, key, until), []);
  const onRead = useCallback((id: string) => latest.current.readOne(id), []);
  // MM-8c (Л4): «зараз» — один на екран, раз на хвилину і лише у фокусі.
  const [now, setNow] = useState(() => new Date());
  // MM-8c (Л2): замір «відкриття → на екрані» — раз на фокус.
  const shownAt = useRef<{ t: number; cached: boolean } | null>(null);
  const [focusTick, setFocusTick] = useState(0);

  useFocusEffect(useCallback(() => {
    const l = latest.current;
    const cached = l.mode === 'attention'
      ? (l.view === 'active' ? l.attention : l.view === 'done' ? l.done : l.activity) !== null
      : l.feed !== null && l.feedTab === 'important' && l.feedSource === 'all';
    shownAt.current = { t: Date.now(), cached };
    setFocusTick((x) => x + 1);
    setFocused(true);
    setNow(new Date());
    const h = setInterval(() => setNow(new Date()), MINUTE_MS);
    return () => {
      clearInterval(h);
      shownAt.current = null;
      setFocused(false);
    };
  }, [setFocused]));

  // Обидва пропси видимості сталі (FlatList / SectionList не дозволяють їх міняти) — свіжі колбеки через ref.
  const viewabilityConfig = useRef({ itemVisiblePercentThreshold: 50, minimumViewTime: 250 }).current;
  const onViewableItemsChanged = useRef(({ viewableItems }: { viewableItems: ListViewToken[] }) => {
    const items = viewableItems.filter((v) => v.isViewable && v.item).map((v) => v.item as AttnRow | FeedItem);
    if (latest.current.mode === 'attention') latest.current.noteVisible(items as AttnRow[]);
    else latest.current.noteFeedVisible(items as FeedItem[]);
  }).current;
  const scrolled = useRef(false);

  const attnMode = mode === 'attention';
  const feedMode = mode === 'feed';
  const pageView = attnMode && view !== 'active' ? view : null;
  const data = pageView === 'done' ? done : pageView === 'activity' ? activity : attnMode ? attention : feed;

  useEffect(() => {
    const s = shownAt.current;
    if (!s || data === null) return;
    shownAt.current = null;
    if (__DEV__) {
      requestAnimationFrame(() => {
        if (__DEV__) console.log(`[notify] відкриття → на екрані ${Date.now() - s.t} мс (${s.cached ? "з пам'яті" : 'з мережі'})`);
      });
    }
  }, [data, focusTick]);

  const refreshControl = (
    <RefreshControl
      refreshing={loading}
      onRefresh={() => void refresh()}
      colors={[c.accent]}
      tintColor={c.accent}
      progressBackgroundColor={c.surface}
    />
  );
  const failLine = error ? (
    <AppText variant="caption" color="textMuted" accessibilityLiveRegion="polite" style={{ paddingBottom: theme.space.sm }}>
      {error === 'network'
        ? "Немає зв'язку. Показуємо те, що вже завантажено."
        : 'Не вдалося оновити. Показуємо те, що вже завантажено.'}
    </AppText>
  ) : null;

  const sections = useMemo(
    () => (attention ? SECTIONS.filter((s) => attention[s].length > 0).map((s) => ({ key: s, title: SECTION_TITLES[s], data: attention[s] })) : []),
    [attention],
  );
  const hasUnread = (feed ?? []).some((it) => it.read_at === null && inTab(it, feedTab));
  const hasUnseen = attnMode && view === 'active' && !!attention && [...attention.waiting, ...attention.fresh].some((r) => !r.seen);

  const renderAttn = useCallback(({ item }: { item: AttnRow }) => (
    <AttnRowView row={item} now={now} onSheet={onSheet} onOpen={onOpen} onAct={onAct} />
  ), [now, onSheet, onOpen, onAct]);
  const renderPage = useCallback(({ item }: { item: DoneRow | ActivityItem }) => (
    'key' in item ? <ActivityRowView item={item} now={now} /> : <DoneRowView row={item} now={now} onOpen={onOpen} />
  ), [now, onOpen]);
  const renderFeed = useCallback(({ item }: { item: FeedItem }) => <FeedRowView item={item} now={now} onRead={onRead} />, [now, onRead]);

  let body;
  if (data === null && !error) {
    body = (
      <View style={styles.center}>
        <ActivityIndicator size="large" color={c.accent} accessibilityLabel="Завантаження…" />
      </View>
    );
  } else if (data === null) {
    body = (
      <View style={[styles.center, { gap: theme.space.md }]}>
        <AppText variant="body" style={styles.textCenter}>Не вдалося завантажити сповіщення.</AppText>
        <Button label="Спробувати ще" onPress={() => void refresh()} />
      </View>
    );
  } else if (pageView) {
    body = (
      <FlatList<DoneRow | ActivityItem>
        data={(pageView === 'done' ? done : activity) ?? []}
        keyExtractor={(item) => ('key' in item ? item.key : item.id)}
        ListHeaderComponent={failLine ?? undefined}
        renderItem={renderPage}
        ItemSeparatorComponent={Sep}
        ListEmptyComponent={<Empty text={pageView === 'done' ? 'Розібраного за 90 днів немає' : 'Активності за 90 днів немає'} />}
        onScrollBeginDrag={() => { pageScrolled.current = true; }}
        onEndReached={() => { if (pageScrolled.current) n.loadMorePage(); }}
        onEndReachedThreshold={0.5}
        contentContainerStyle={{ paddingBottom: theme.space.lg }}
        refreshControl={refreshControl}
      />
    );
  } else if (mode === 'attention') {
    body = (
      <SectionList
        sections={sections}
        keyExtractor={(item) => item.id}
        renderScrollComponent={renderScroll}
        ListHeaderComponent={failLine ?? undefined}
        stickySectionHeadersEnabled={false}
        renderSectionHeader={({ section }) => (
          <AppText variant="caption" color="textMuted" accessibilityRole="header" style={{ paddingTop: theme.space.md, paddingBottom: theme.space.xs }}>
            {section.title}
          </AppText>
        )}
        renderItem={renderAttn}
        ListEmptyComponent={<Empty text="Усе розібрано. Ніщо на тебе не чекає" />}
        viewabilityConfig={viewabilityConfig}
        onViewableItemsChanged={onViewableItemsChanged}
        contentContainerStyle={{ paddingBottom: theme.space.lg }}
        refreshControl={refreshControl}
      />
    );
  } else {
    body = (
      <FlatList<FeedItem>
        data={feed ?? []}
        keyExtractor={(item) => item.id}
        ListHeaderComponent={
          <View>
            {failLine}
            {hasUnread ? (
              <View style={styles.right}>
                <Pressable
                  accessibilityRole="button"
                  onPress={() => n.readAll()}
                  hitSlop={theme.space.xs}
                  style={({ pressed }) => [styles.touch, pressed ? styles.pressed : null]}
                >
                  <AppText variant="label" color="accentText">Прочитати все</AppText>
                </Pressable>
              </View>
            ) : null}
          </View>
        }
        renderItem={renderFeed}
        ItemSeparatorComponent={Sep}
        ListEmptyComponent={<Empty text="Поки що немає сповіщень." />}
        viewabilityConfig={viewabilityConfig}
        onViewableItemsChanged={onViewableItemsChanged}
        onScrollBeginDrag={() => { scrolled.current = true; }}
        onEndReached={() => { if (scrolled.current) n.loadMore(); }}
        onEndReachedThreshold={0.5}
        contentContainerStyle={{ paddingBottom: theme.space.lg }}
        refreshControl={refreshControl}
      />
    );
  }

  const pickView = (v: AttnView) => {
    pageScrolled.current = false;
    n.setView(v);
  };
  const pickFeed = (tab: FeedTab, source: FeedSource) => {
    scrolled.current = false;
    n.setFeedView(tab, source);
  };
  const tasksCount = feedCounts.byTasks ? feedCounts.byTasks[feedTab] : 0;

  return (
    <Screen insets="top">
      <TabHeader title="Сповіщення">
        {hasUnseen ? (
          <View style={styles.right}>
            <Pressable
              accessibilityRole="button"
              onPress={() => n.markAllSeen()}
              hitSlop={theme.space.xs}
              style={({ pressed }) => [styles.touch, pressed ? styles.pressed : null]}
            >
              <AppText variant="label" color="accentText" numberOfLines={1}>Позначити все прочитаним</AppText>
            </Pressable>
          </View>
        ) : null}
      </TabHeader>
      {attnMode ? (
        <View accessibilityRole="tablist" style={[styles.row, { gap: theme.space.xs, paddingBottom: theme.space.sm }]}>
          {VIEWS.map((v) => {
            const on = v.key === view;
            return (
              <Pressable
                key={v.key}
                accessibilityRole="tab"
                accessibilityState={{ selected: on }}
                onPress={() => pickView(v.key)}
                style={({ pressed }) => [styles.fill, styles.touch, styles.segment, {
                  borderRadius: theme.radius.md, backgroundColor: on ? c.accent : c.bubbleOther,
                }, pressed ? styles.pressed : null]}
              >
                <AppText variant="label" color={on ? 'onAccent' : 'text'} numberOfLines={1}>{v.label}</AppText>
              </Pressable>
            );
          })}
        </View>
      ) : null}
      {feedMode ? (
        <View style={{ gap: theme.space.xs, paddingBottom: theme.space.sm }}>
          <View accessibilityRole="tablist" style={[styles.row, { gap: theme.space.xs }]}>
            {FEED_TABS.map((t) => {
              const on = t.key === feedTab;
              const dot = t.key === 'activity' && feedCounts.hasTier2;
              return (
                <Pressable
                  key={t.key}
                  accessibilityRole="tab"
                  accessibilityState={{ selected: on }}
                  accessibilityLabel={t.label}
                  onPress={() => pickFeed(t.key, 'all')}
                  style={({ pressed }) => [styles.fill, styles.touch, styles.segment, styles.row, {
                    justifyContent: 'center', gap: theme.space.xs, borderRadius: theme.radius.md, backgroundColor: on ? c.accent : c.bubbleOther,
                  }, pressed ? styles.pressed : null]}
                >
                  <AppText variant="label" color={on ? 'onAccent' : 'text'} numberOfLines={1}>{t.label}</AppText>
                  {dot ? <View style={[styles.dot, { backgroundColor: on ? c.onAccent : c.danger }]} /> : null}
                </Pressable>
              );
            })}
          </View>
          <View style={[styles.row, { gap: theme.space.xs }]}>
            {FEED_SOURCES.map((s) => {
              const on = s.key === feedSource;
              const count = s.key === 'work_items' && tasksCount > 0 ? tasksCount : 0;
              return (
                <Pressable
                  key={s.key}
                  accessibilityRole="button"
                  accessibilityState={{ selected: on }}
                  accessibilityLabel={count > 0 ? `${s.label}, ${count}` : s.label}
                  onPress={() => pickFeed(feedTab, s.key)}
                  style={({ pressed }) => [styles.touch, styles.chip, styles.row, {
                    gap: theme.space.xs, paddingHorizontal: theme.space.md, borderRadius: theme.radius.md,
                    backgroundColor: on ? c.accent : c.bubbleOther,
                  }, pressed ? styles.pressed : null]}
                >
                  <AppText variant="label" color={on ? 'onAccent' : 'text'} numberOfLines={1}>{s.label}</AppText>
                  {count > 0 ? <AppText variant="caption" color={on ? 'onAccent' : 'textMuted'}>{String(count)}</AppText> : null}
                </Pressable>
              );
            })}
          </View>
        </View>
      ) : null}
      {attnMode && n.actionMsg ? (
        <AppText variant="caption" color="danger" accessibilityLiveRegion="polite" style={{ paddingBottom: theme.space.sm }}>
          {n.actionMsg}
        </AppText>
      ) : null}
      <View style={styles.fill}>{body}</View>
      {attnMode && sheet ? (
        <AttentionActions
          row={sheet.row}
          start={sheet.start}
          onOpen={onOpen}
          onAct={n.act}
          onClose={() => setSheet(null)}
        />
      ) : null}
    </Screen>
  );
}

// Тап по рядку «Для мене» чи «Розібране» (і «Відкрити» з аркуша): opened (§5.12.4) і перехід, якщо є куди.
function openRow(row: AttnRow, opened: (row: AttnRow) => void): void {
  const target = row.access ? rowTarget(row.subject_type, row.subject_id) : null;
  if (!target) return;
  opened(row);
  router.push(target as never);
}

const AttnRowView = memo(function AttnRowView({ row, now, onSheet, onOpen, onAct }: {
  row: AttnRow; now: Date; onSheet: OnSheet; onOpen: OnRow; onAct: OnAct;
}) {
  const theme = useTheme();
  const c = theme.colors;
  const target = row.access ? rowTarget(row.subject_type, row.subject_id) : null;
  const head = rowHead(row);
  const line = rowLine(row);
  const reason = reasonText(topReason(row.reasons), row.subject_type);
  const loud = row.section === 'waiting' && row.loudness === 'loud';
  const strong = row.section === 'fresh' && !row.seen;
  const snoozed = row.section === 'snoozed' ? snoozeText(row.snoozed_until, now) : '';
  const time = timeLabel(row.last_event_at, now);
  const label = [loud ? 'потрібна дія' : '', head, line, reason, snoozed, time].filter(Boolean).join('. ');
  const actions = rowActions(row, row.section);
  const canDone = actions.includes('done');
  const canSnooze = actions.includes('snooze') || actions.includes('resnooze');
  const swipe = useRef<SwipeableMethods>(null);
  const onPress = () => onOpen(row);
  // Свайп — лише доведений до кінця (onSwipeableOpen); вправо — «Готово», вліво — вибір часу «Відкласти».
  const onSwipe = (d: SwipeDirection) => {
    swipe.current?.close();
    if (d === SwipeDirection.RIGHT && canDone) onAct(row, 'done');
    else if (d === SwipeDirection.LEFT && canSnooze) onSheet(row, 'snooze');
  };
  return (
    <ReanimatedSwipeable
      ref={swipe}
      enabled={canDone || canSnooze}
      overshootLeft={false}
      overshootRight={false}
      renderLeftActions={canDone ? () => <SwipeAction text="Готово" color={c.success} /> : undefined}
      renderRightActions={canSnooze ? () => <SwipeAction text="Відкласти" color={c.accent} /> : undefined}
      onSwipeableOpen={onSwipe}
    >
    <Pressable
      accessibilityRole={target || actions.length > 0 ? 'button' : undefined}
      accessibilityLabel={label}
      accessibilityActions={actions.length > 0 ? [{ name: 'activate' }, { name: 'actions', label: 'Дії' }] : undefined}
      onAccessibilityAction={(e) => {
        if (e.nativeEvent.actionName === 'actions') onSheet(row, 'menu');
        else if (e.nativeEvent.actionName === 'activate') onPress();
      }}
      disabled={!target && actions.length === 0}
      onPress={onPress}
      onLongPress={actions.length > 0 ? () => onSheet(row, 'menu') : undefined}
      style={({ pressed }) => [styles.row, styles.touch, pressed ? styles.pressed : null, row.access ? null : styles.dim,
        { gap: theme.space.md, paddingVertical: theme.space.sm, backgroundColor: c.bg }]}
    >
      {loud ? <View style={[styles.loud, { backgroundColor: c.danger }]} /> : null}
      <RowAvatar row={row} />
      <View style={[styles.fill, { gap: 2 }]}>
        <View style={[styles.row, { gap: theme.space.xs }]}>
          <AppText variant={strong ? 'bodyStrong' : 'body'} numberOfLines={1} style={styles.fill}>{head}</AppText>
          <AppText variant="caption" color="textMuted">{time}</AppText>
        </View>
        {line ? <AppText variant="body" color="textMuted" numberOfLines={2}>{line}</AppText> : null}
        {reason || snoozed ? (
          <AppText variant="caption" color="textMuted" numberOfLines={1}>{[reason, snoozed].filter(Boolean).join(' · ')}</AppText>
        ) : null}
      </View>
    </Pressable>
    </ReanimatedSwipeable>
  );
});

function SwipeAction({ text, color }: { text: string; color: string }) {
  const theme = useTheme();
  return (
    <View style={[styles.swipe, { backgroundColor: color, paddingHorizontal: theme.space.md }]}>
      <AppText variant="label" color="onAccent">{text}</AppText>
    </View>
  );
}

// Роздільник — сталий компонент (інлайн-функція щоразу перемонтовувала б усі роздільники).
const Sep = memo(function Sep() {
  const theme = useTheme();
  return <View style={[styles.sep, { backgroundColor: theme.colors.border }]} />;
});

// «Розібране»: тап — як в «Актуальному» (opened + перехід); без дій.
const DoneRowView = memo(function DoneRowView({ row, now, onOpen }: { row: DoneRow; now: Date; onOpen: OnRow }) {
  const theme = useTheme();
  const target = row.access ? rowTarget(row.subject_type, row.subject_id) : null;
  const head = rowHead(row);
  const line = rowLine(row);
  const doneAt = timeLabel(row.done_at, now);
  return (
    <Pressable
      accessibilityRole={target ? 'button' : undefined}
      accessibilityLabel={[head, line, doneAt ? `Розібрано: ${doneAt}` : ''].filter(Boolean).join('. ')}
      disabled={!target}
      onPress={() => onOpen(row)}
      style={({ pressed }) => [styles.row, styles.touch, pressed ? styles.pressed : null, row.access ? null : styles.dim, { gap: theme.space.md, paddingVertical: theme.space.sm }]}
    >
      <RowAvatar row={row} />
      <View style={[styles.fill, { gap: 2 }]}>
        <AppText variant="body" numberOfLines={1}>{head}</AppText>
        {line ? <AppText variant="body" color="textMuted" numberOfLines={2}>{line}</AppText> : null}
        {doneAt ? <AppText variant="caption" color="textMuted" numberOfLines={1}>{`Розібрано: ${doneAt}`}</AppText> : null}
      </View>
    </Pressable>
  );
});

// «Активність»: автор, текст, час; тап — перехід (без opened).
const ActivityRowView = memo(function ActivityRowView({ item, now }: { item: ActivityItem; now: Date }) {
  const theme = useTheme();
  const target = rowTarget(item.subject_type, item.subject_id);
  const time = timeLabel(item.created_at, now);
  const text = item.text || item.title;
  return (
    <Pressable
      accessibilityRole={target ? 'button' : undefined}
      accessibilityLabel={[item.actor_name, item.title, item.text, time].filter(Boolean).join('. ')}
      disabled={!target}
      onPress={() => { if (target) router.push(target as never); }}
      style={({ pressed }) => [styles.row, styles.touch, pressed ? styles.pressed : null, { gap: theme.space.md, paddingVertical: theme.space.sm }]}
    >
      <Avatar name={item.actor_name || typeName(item.subject_type)} pictureUrl={null} colorKey={item.actor_user_id ?? 0} size={AVATAR} />
      <View style={[styles.fill, { gap: 2 }]}>
        <View style={[styles.row, { gap: theme.space.xs }]}>
          <AppText variant="body" numberOfLines={1} style={styles.fill}>{item.actor_name || typeName(item.subject_type)}</AppText>
          <AppText variant="caption" color="textMuted">{time}</AppText>
        </View>
        {text ? <AppText variant="body" color="textMuted" numberOfLines={2}>{text}</AppText> : null}
      </View>
    </Pressable>
  );
});

// Розмова — її фото (з Bearer через useMedioraImage); інакше ініціали автора; без автора — значок типу.
function RowAvatar({ row }: { row: AttnRow }) {
  const theme = useTheme();
  const last = row.last;
  const src = useMedioraImage(row.subject_type === 'conversation' ? last?.chat_avatar_url ?? null : null);
  if (src) {
    return <Avatar name={last?.chat_header || row.title || typeName(row.subject_type)} pictureUrl={src.uri} headers={src.headers} colorKey={Number(row.subject_id) || 0} size={AVATAR} />;
  }
  if (last && last.actor_name) {
    return <Avatar name={last.actor_name} pictureUrl={null} colorKey={last.actor_user_id ?? 0} size={AVATAR} />;
  }
  return (
    <View accessible={false} importantForAccessibility="no-hide-descendants" style={[styles.icon, { backgroundColor: theme.colors.bubbleOther }]}>
      <Ionicons name={TYPE_ICONS[row.subject_type] ?? 'notifications-outline'} size={22} color={theme.colors.accentText} />
    </View>
  );
}

const FeedRowView = memo(function FeedRowView({ item, now, onRead }: { item: FeedItem; now: Date; onRead: (id: string) => void }) {
  const theme = useTheme();
  const c = theme.colors;
  const unread = item.read_at === null;
  const author = feedAuthor(item);
  const time = timeLabel(item.created_at, now);
  const target = rowTarget(item.subject_type, item.subject_id);
  const onPress = () => {
    if (unread) onRead(item.id);
    if (target) router.push(target as never);
  };
  return (
    <View style={[styles.row, { gap: theme.space.sm }]}>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={[author, item.title, item.text, time].filter(Boolean).join('. ')}
        onPress={onPress}
        style={({ pressed }) => [styles.row, styles.fill, styles.touch, pressed ? styles.pressed : null, { gap: theme.space.sm, paddingVertical: theme.space.sm }]}
      >
        <View style={[styles.dot, { backgroundColor: unread ? c.accent : 'transparent' }]} />
        <View style={[styles.fill, { gap: 2 }]}>
          {author ? <AppText variant="caption" color="textMuted" numberOfLines={1}>{author}</AppText> : null}
          <View style={[styles.row, { gap: theme.space.xs }]}>
            <AppText variant={unread ? 'bodyStrong' : 'body'} numberOfLines={2} style={styles.fill}>{item.title}</AppText>
            <AppText variant="caption" color="textMuted">{time}</AppText>
          </View>
          {item.text ? <AppText variant="body" color="textMuted" numberOfLines={2}>{item.text}</AppText> : null}
        </View>
      </Pressable>
      {unread && item.tier === 0 ? (
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="Позначити переглянутим"
          onPress={() => onRead(item.id)}
          style={({ pressed }) => [styles.iconBtn, pressed ? styles.pressed : null]}
        >
          <Ionicons name="checkmark" size={22} color={c.accentText} />
        </Pressable>
      ) : null}
    </View>
  );
});

function Empty({ text }: { text: string }) {
  const theme = useTheme();
  return (
    <View style={[styles.empty, { gap: theme.space.sm, paddingVertical: theme.space.xl }]}>
      <View accessible={false} importantForAccessibility="no-hide-descendants">
        <Ionicons name="notifications" size={48} color={theme.colors.accent} />
      </View>
      <AppText variant="subtitle" style={styles.textCenter}>{text}</AppText>
    </View>
  );
}

const styles = StyleSheet.create({
  fill: { flex: 1 },
  row: { flexDirection: 'row', alignItems: 'center' },
  right: { flexDirection: 'row', justifyContent: 'flex-end' },
  center: { flex: 1, alignItems: 'center', justifyContent: 'center' },
  textCenter: { textAlign: 'center' },
  empty: { alignItems: 'center', justifyContent: 'center' },
  touch: { minHeight: minTouch, justifyContent: 'center' },
  iconBtn: { minWidth: minTouch, minHeight: minTouch, alignItems: 'center', justifyContent: 'center' },
  icon: { width: AVATAR, height: AVATAR, borderRadius: AVATAR / 2, alignItems: 'center', justifyContent: 'center' },
  loud: { position: 'absolute', left: -8, top: 8, bottom: 8, width: 3, borderRadius: 2 },
  dot: { width: 8, height: 8, borderRadius: 4 },
  sep: { height: StyleSheet.hairlineWidth },
  dim: { opacity: 0.5 },
  segment: { alignItems: 'center' },
  chip: { minWidth: minTouch, alignItems: 'center' },
  swipe: { justifyContent: 'center', minWidth: 96, alignItems: 'center' },
  pressed: { opacity: 0.6 },
});
