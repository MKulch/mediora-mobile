// MM-8a (Л7): вкладка «Сповіщення». Співробітник — «Для мене» секціями (як у вебі); зовнішній і запасний режим
// сервера — стрічка сповіщень. Побачене — лише видиме (≥ 50 % щонайменше 250 мс, як у розмові), на передньому плані
// і коли вкладка у фокусі (гард — у NotificationsProvider). Дії рядка — MM-8b, браузер — MM-8c.
import Ionicons from '@expo/vector-icons/Ionicons';
import { router, useFocusEffect } from 'expo-router';
import { useCallback, useMemo, useRef, type ComponentProps } from 'react';
import { ActivityIndicator, FlatList, Pressable, RefreshControl, SectionList, StyleSheet, View, type ListViewToken } from 'react-native';

import { useMedioraImage } from '../media/useMedioraImage';
import { timeLabel } from '../messenger/messengerCore';
import { useNotifications } from '../notifications/NotificationsProvider';
import {
  SECTIONS, SECTION_TITLES, feedAuthor, reasonText, rowHead, rowLine, rowTarget, snoozeText, topReason, typeName,
  type AttnRow, type FeedItem,
} from '../notifications/notifyCore';
import { useTheme } from '../theme/ThemeProvider';
import { minTouch } from '../theme/tokens';
import { AppText } from '../ui/AppText';
import { Avatar } from '../ui/Avatar';
import { Button } from '../ui/Button';
import { Screen } from '../ui/Screen';
import { TabHeader } from './TabHeader';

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

export function NotificationsScreen() {
  const theme = useTheme();
  const c = theme.colors;
  const n = useNotifications();
  const { mode, attention, feed, loading, error, refresh, setFocused } = n;

  useFocusEffect(useCallback(() => {
    setFocused(true);
    return () => setFocused(false);
  }, [setFocused]));

  // Обидва пропси видимості сталі (FlatList / SectionList не дозволяють їх міняти) — свіжі колбеки через ref.
  const latest = useRef(n);
  latest.current = n;
  const viewabilityConfig = useRef({ itemVisiblePercentThreshold: 50, minimumViewTime: 250 }).current;
  const onViewableItemsChanged = useRef(({ viewableItems }: { viewableItems: ListViewToken[] }) => {
    const items = viewableItems.filter((v) => v.isViewable && v.item).map((v) => v.item as AttnRow | FeedItem);
    if (latest.current.mode === 'attention') latest.current.noteVisible(items as AttnRow[]);
    else latest.current.noteFeedVisible(items as FeedItem[]);
  }).current;
  const scrolled = useRef(false);

  const data = mode === 'attention' ? attention : feed;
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
  const hasUnread = (feed ?? []).some((it) => it.read_at === null);
  const now = new Date();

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
  } else if (mode === 'attention') {
    body = (
      <SectionList
        sections={sections}
        keyExtractor={(item) => item.id}
        ListHeaderComponent={failLine ?? undefined}
        stickySectionHeadersEnabled={false}
        renderSectionHeader={({ section }) => (
          <AppText variant="caption" color="textMuted" accessibilityRole="header" style={{ paddingTop: theme.space.md, paddingBottom: theme.space.xs }}>
            {section.title}
          </AppText>
        )}
        renderItem={({ item }) => <AttnRowView row={item} now={now} />}
        ListEmptyComponent={<Empty text="Усе розібрано. Ніщо на тебе не чекає" />}
        viewabilityConfig={viewabilityConfig}
        onViewableItemsChanged={onViewableItemsChanged}
        contentContainerStyle={{ paddingBottom: theme.space.lg }}
        refreshControl={refreshControl}
      />
    );
  } else {
    body = (
      <FlatList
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
        renderItem={({ item }) => <FeedRowView item={item} now={now} />}
        ItemSeparatorComponent={() => <View style={[styles.sep, { backgroundColor: c.border }]} />}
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

  return (
    <Screen insets="top">
      <TabHeader title="Сповіщення" />
      <View style={styles.fill}>{body}</View>
    </Screen>
  );
}

function AttnRowView({ row, now }: { row: AttnRow; now: Date }) {
  const theme = useTheme();
  const c = theme.colors;
  const { opened } = useNotifications();
  const target = row.access ? rowTarget(row.subject_type, row.subject_id) : null;
  const head = rowHead(row);
  const line = rowLine(row);
  const reason = reasonText(topReason(row.reasons), row.subject_type);
  const loud = row.section === 'waiting' && row.loudness === 'loud';
  const strong = row.section === 'fresh' && !row.seen;
  const snoozed = row.section === 'snoozed' ? snoozeText(row.snoozed_until, now) : '';
  const time = timeLabel(row.last_event_at, now);
  const label = [loud ? 'потрібна дія' : '', head, line, reason, snoozed, time].filter(Boolean).join('. ');
  const onPress = () => {
    if (!target) return;
    opened(row);
    router.push(target as never);
  };
  return (
    <Pressable
      accessibilityRole={target ? 'button' : undefined}
      accessibilityLabel={label}
      disabled={!target}
      onPress={onPress}
      style={({ pressed }) => [styles.row, styles.touch, pressed ? styles.pressed : null, row.access ? null : styles.dim, { gap: theme.space.md, paddingVertical: theme.space.sm }]}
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
  );
}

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


function FeedRowView({ item, now }: { item: FeedItem; now: Date }) {
  const theme = useTheme();
  const c = theme.colors;
  const { readOne } = useNotifications();
  const unread = item.read_at === null;
  const author = feedAuthor(item);
  const time = timeLabel(item.created_at, now);
  const target = rowTarget(item.subject_type, item.subject_id);
  const onPress = () => {
    if (unread) readOne(item.id);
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
          onPress={() => readOne(item.id)}
          style={({ pressed }) => [styles.iconBtn, pressed ? styles.pressed : null]}
        >
          <Ionicons name="checkmark" size={22} color={c.accentText} />
        </Pressable>
      ) : null}
    </View>
  );
}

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
  pressed: { opacity: 0.6 },
});

