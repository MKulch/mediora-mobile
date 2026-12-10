// MM-9a (Л5): вкладка «Мої завдання» (артборд 1 ескізу): пошук, «Вигляд і фільтри», вкладки за ролями (як веб),
// групи за терміном, свайп вправо — головна дія статусу (лише де людина має право, canSwipe). Тап по рядку — картка з MM-9b;
// свайп вліво («Термін» / «Ще») — з MM-9d. Рядки — memo без контексту; натискання й скрол — gesture-handler (як Р74).
import Ionicons from '@expo/vector-icons/Ionicons';
import { useFocusEffect } from 'expo-router';
import { memo, useCallback, useEffect, useMemo, useRef, useState, type ComponentProps } from 'react';
import { ActivityIndicator, SectionList, StyleSheet, TextInput, View, type ScrollViewProps } from 'react-native';
import { FlatList, Pressable, RefreshControl, ScrollView } from 'react-native-gesture-handler';
import ReanimatedSwipeable, { SwipeDirection, type SwipeableMethods } from 'react-native-gesture-handler/ReanimatedSwipeable';

import { useMedioraImage } from '../media/useMedioraImage';
import { badgeText } from '../messenger/messengerCore';
import { useTasks } from '../tasks/TasksProvider';
import {
  ACTION_LABELS, SCOPE_LABELS, SORT_LABELS, STATUS_LABELS, canSwipe, clampQ, dueWords, emptyText, groupRows, groupsOn, primaryAction,
  type DueGroup, type Filters, type Scope, type TaskRow, type TasksView,
} from '../tasks/tasksCore';
import { useTheme } from '../theme/ThemeProvider';
import { minTouch } from '../theme/tokens';
import { AppText } from '../ui/AppText';
import { Avatar } from '../ui/Avatar';
import { Button } from '../ui/Button';
import { Screen } from '../ui/Screen';
import { TabHeader } from './TabHeader';
import { TaskFilters } from './TaskFilters';

type IconName = ComponentProps<typeof Ionicons>['name'];
type OnStatus = (row: TaskRow) => void;

const AVATAR = 32;
const MINUTE_MS = 60000;
const SEARCH_PAUSE = 400;

// Скрол SectionList — ScrollView gesture-handler: натискання скасовується, щойно почалась прокрутка.
const renderScroll = (p: ScrollViewProps) => <ScrollView {...p} />;

export function TasksScreen() {
  const theme = useTheme();
  const c = theme.colors;
  const t = useTasks();
  const { view, items, error, loading, loadingMore, unread, scopes, filtersOn, query, external, meId, setFocused } = t;
  const latest = useRef(t);
  latest.current = t;
  const onStatus = useCallback<OnStatus>((row) => latest.current.changeStatus(row), []);
  const [now, setNow] = useState(() => new Date());
  const [text, setText] = useState(query);
  const [sheet, setSheet] = useState(false);
  const [collapsed, setCollapsed] = useState<ReadonlySet<DueGroup>>(new Set());

  useFocusEffect(useCallback(() => {
    setFocused(true);
    setNow(new Date());
    const h = setInterval(() => setNow(new Date()), MINUTE_MS);
    return () => {
      clearInterval(h);
      setFocused(false);
    };
  }, [setFocused]));

  // Пошук — за 400 мс після останньої літери; запит — clampQ.
  useEffect(() => {
    const h = setTimeout(() => latest.current.setQuery(clampQ(text)), SEARCH_PAUSE);
    return () => clearTimeout(h);
  }, [text]);
  // Вихід скидає пошук у провайдері — і поле.
  useEffect(() => {
    if (query === '') setText((cur) => (clampQ(cur) === '' ? cur : ''));
  }, [query]);

  const grouped = groupsOn(view.status, view.sort, view.groups);
  const sections = useMemo(
    () => (grouped && items ? groupRows(items, now, view.sort === 'due_desc') : []),
    [grouped, items, now, view.sort],
  );
  const shown = useMemo(
    () => sections.map((s) => ({ ...s, count: s.data.length, data: collapsed.has(s.key) ? [] : s.data })),
    [sections, collapsed],
  );
  const toggle = useCallback((g: DueGroup) => {
    setCollapsed((cur) => {
      const next = new Set(cur);
      if (next.has(g)) next.delete(g);
      else next.add(g);
      return next;
    });
  }, []);

  const renderRow = useCallback(({ item }: { item: TaskRow }) => (
    <TaskRowView row={item} now={now} scope={view.scope} swipe={canSwipe(item, view.scope, meId, external)} onStatus={onStatus} />
  ), [now, view.scope, meId, external, onStatus]);

  const refreshControl = (
    <RefreshControl
      refreshing={loading}
      onRefresh={() => void latest.current.refresh()}
      colors={[c.accent]}
      tintColor={c.accent}
      progressBackgroundColor={c.surface}
    />
  );
  const footer = loadingMore ? (
    <View style={[styles.center, { paddingVertical: theme.space.md }]}>
      <ActivityIndicator color={c.accent} />
    </View>
  ) : null;
  const empty = <Empty text={emptyText(view.scope, query !== '' || filtersOn > 0)} />;

  let body;
  if (items === null && !error) {
    body = (
      <View style={styles.center}>
        <ActivityIndicator size="large" color={c.accent} accessibilityLabel="Завантаження…" />
      </View>
    );
  } else if (items === null) {
    body = (
      <View style={[styles.center, { gap: theme.space.md }]}>
        <AppText variant="body" style={styles.textCenter}>Не вдалося завантажити завдання.</AppText>
        <Button label="Спробувати ще" onPress={() => void latest.current.refresh()} />
      </View>
    );
  } else if (grouped) {
    body = (
      <SectionList
        sections={shown}
        keyExtractor={(item) => item.id}
        renderScrollComponent={renderScroll}
        stickySectionHeadersEnabled={false}
        renderSectionHeader={({ section }) => (
          <GroupHeader group={section.key} title={section.title} count={section.count} open={!collapsed.has(section.key)} onToggle={toggle} />
        )}
        renderItem={renderRow}
        ItemSeparatorComponent={Sep}
        ListEmptyComponent={empty}
        ListFooterComponent={footer ?? undefined}
        onEndReached={() => latest.current.loadMore()}
        onEndReachedThreshold={0.5}
        contentContainerStyle={{ paddingBottom: theme.space.lg }}
        refreshControl={refreshControl}
      />
    );
  } else {
    body = (
      <FlatList<TaskRow>
        data={items}
        keyExtractor={(item) => item.id}
        renderItem={renderRow}
        ItemSeparatorComponent={Sep}
        ListEmptyComponent={empty}
        ListFooterComponent={footer ?? undefined}
        onEndReached={() => latest.current.loadMore()}
        onEndReachedThreshold={0.5}
        contentContainerStyle={{ paddingBottom: theme.space.lg }}
        refreshControl={refreshControl}
      />
    );
  }

  const sortWord = SORT_LABELS[view.sort].charAt(0).toLowerCase() + SORT_LABELS[view.sort].slice(1);
  const viewLine = `${STATUS_LABELS[view.status]} · ${sortWord}${filtersOn > 0 ? ` · фільтри: ${filtersOn}` : ''}`;

  return (
    <Screen insets="top">
      <TabHeader title="Мої завдання">
        <View style={[styles.row, { gap: theme.space.xs }]}>
          <View style={[styles.row, styles.fill, styles.field, {
            backgroundColor: c.surface, borderColor: c.fieldBorder, borderRadius: theme.radius.lg, paddingStart: theme.space.md,
          }]}>
            <TextInput
              value={text}
              onChangeText={setText}
              autoCorrect={false}
              returnKeyType="search"
              placeholder="Пошук у завданнях"
              placeholderTextColor={c.textMuted}
              accessibilityLabel="Пошук у завданнях"
              style={[styles.fill, styles.input, { color: c.text, fontSize: theme.type.body.fontSize },
                theme.fontsLoaded ? { fontFamily: theme.type.body.fontFamily } : null]}
            />
            {text !== '' ? (
              <Pressable
                accessibilityRole="button"
                accessibilityLabel="Очистити пошук"
                onPress={() => { setText(''); latest.current.setQuery(''); }}
                style={({ pressed }) => [styles.iconBtn, pressed ? styles.pressed : null]}
              >
                <Ionicons name="close-circle" size={20} color={c.textMuted} />
              </Pressable>
            ) : null}
          </View>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="Вигляд і фільтри"
            onPress={() => setSheet(true)}
            style={({ pressed }) => [styles.iconBtn, pressed ? styles.pressed : null]}
          >
            <Ionicons name="options-outline" size={24} color={c.accentText} />
            {filtersOn > 0 ? <View style={[styles.mark, { backgroundColor: c.badge }]} /> : null}
          </Pressable>
        </View>
      </TabHeader>
      <ScrollView horizontal showsHorizontalScrollIndicator={false} style={styles.grow0}
        contentContainerStyle={{ gap: theme.space.xs, paddingBottom: theme.space.xs }}>
        <View accessibilityRole="tablist" style={[styles.row, { gap: theme.space.xs }]}>
          {scopes.map((s) => (
            <ScopeChip key={s} scope={s} on={s === view.scope} count={unread?.tabs[s] ?? 0} onPick={t.setScope} />
          ))}
        </View>
      </ScrollView>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={viewLine}
        accessibilityHint="Вигляд і фільтри"
        onPress={() => setSheet(true)}
        style={({ pressed }) => [styles.touch, pressed ? styles.pressed : null]}
      >
        <AppText variant="caption" color="textMuted" numberOfLines={1}>{viewLine}</AppText>
      </Pressable>
      <View style={styles.fill}>{body}</View>
      {t.actionMsg ? (
        <AppText
          variant="caption"
          color={t.actionMsg.error ? 'danger' : 'text'}
          accessibilityLiveRegion="polite"
          numberOfLines={2}
          style={{ paddingVertical: theme.space.sm }}
        >
          {t.actionMsg.text}
        </AppText>
      ) : null}
      {sheet ? (
        <TaskFilters
          external={external}
          view={view}
          filters={t.filters}
          clients={t.clients}
          tags={t.tags}
          onApply={(v: TasksView, f: Filters) => { setSheet(false); t.applyView(v, f); }}
          onClose={() => setSheet(false)}
        />
      ) : null}
    </Screen>
  );
}

const ScopeChip = memo(function ScopeChip({ scope, on, count, onPick }: {
  scope: Scope; on: boolean; count: number; onPick(scope: Scope): void;
}) {
  const theme = useTheme();
  const c = theme.colors;
  const label = SCOPE_LABELS[scope];
  const n = badgeText(count);
  return (
    <Pressable
      accessibilityRole="tab"
      accessibilityState={{ selected: on }}
      accessibilityLabel={n ? `${label}, ${n}` : label}
      onPress={() => onPick(scope)}
      style={({ pressed }) => [styles.chip, styles.row, {
        gap: theme.space.xs, paddingHorizontal: theme.space.md, borderRadius: theme.radius.md,
        backgroundColor: on ? c.accent : c.bubbleOther,
      }, pressed ? styles.pressed : null]}
    >
      <AppText variant="label" color={on ? 'onAccent' : 'text'} numberOfLines={1}>{label}</AppText>
      {n ? (
        <View style={[styles.badge, { backgroundColor: on ? c.onBadge : c.badge }]}>
          <AppText variant="caption" color={on ? 'badge' : 'onBadge'}>{n}</AppText>
        </View>
      ) : null}
    </Pressable>
  );
});

const GroupHeader = memo(function GroupHeader({ group, title, count, open, onToggle }: {
  group: DueGroup; title: string; count: number; open: boolean; onToggle(g: DueGroup): void;
}) {
  const theme = useTheme();
  const color = group === 'overdue' ? 'danger' : 'textMuted';
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityState={{ expanded: open }}
      accessibilityLabel={`${title}, ${count}`}
      onPress={() => onToggle(group)}
      style={({ pressed }) => [styles.row, styles.touch, { gap: theme.space.xs, paddingTop: theme.space.sm }, pressed ? styles.pressed : null]}
    >
      <Ionicons name={open ? 'chevron-down' : 'chevron-forward'} size={16} color={group === 'overdue' ? theme.colors.danger : theme.colors.textMuted} />
      <AppText variant="caption" color={color} accessibilityRole="header">{`${title} · ${count}`}</AppText>
    </Pressable>
  );
});

const STATUS_ICONS: Record<string, { name: IconName; color: 'textMuted' | 'warning' | 'accentText' | 'success' }> = {
  new: { name: 'ellipse-outline', color: 'textMuted' },
  in_progress: { name: 'contrast', color: 'warning' },
  in_acceptance: { name: 'radio-button-on', color: 'accentText' },
  done: { name: 'checkmark-circle', color: 'success' },
  deferred: { name: 'pause-circle-outline', color: 'textMuted' },
};

const TaskRowView = memo(function TaskRowView({ row, now, scope, swipe, onStatus }: {
  row: TaskRow; now: Date; scope: Scope; swipe: boolean; onStatus: OnStatus;
}) {
  const theme = useTheme();
  const c = theme.colors;
  const ref = useRef<SwipeableMethods>(null);
  const action = swipe ? primaryAction(row.status) : null;
  const icon = STATUS_ICONS[row.status] ?? STATUS_ICONS.new;
  const statusTitle = row.status_title ?? '';
  const due = dueWords(row.due_at, row.is_open, now);
  const place = row.client_name ?? row.space_name;
  const subs = row.has_visible_children && row.subtasks_total !== null && row.subtasks_done !== null
    ? `${row.subtasks_done}/${row.subtasks_total}` : null;
  const checklist = row.checklist_total !== null && row.checklist_total > 0 ? `${row.checklist_done ?? 0}/${row.checklist_total}` : null;
  const dueText = due ? due.text : !row.is_open ? statusTitle : '';
  const strong = row.has_signal || row.has_unread_notif;
  const who = scope === 'doing' ? row.author : row.assignee ?? row.author;
  const src = useMedioraImage(who?.avatar_url ?? null);
  const talk = row.unread_count !== null && row.unread_count > 0 ? row.unread_count : 0;
  const label = [statusTitle, row.title, place ?? '', dueText, who?.name ?? ''].filter(Boolean).join('. ');
  const onSwipe = (d: SwipeDirection) => {
    ref.current?.close();
    if (d === SwipeDirection.RIGHT && action) onStatus(row);
  };
  const tone = action === 'complete' || action === 'accept' ? c.success : c.accent;
  return (
    <ReanimatedSwipeable
      ref={ref}
      enabled={action !== null}
      overshootLeft={false}
      overshootRight={false}
      renderLeftActions={action ? () => <SwipeAction text={ACTION_LABELS[action]} color={tone} /> : undefined}
      onSwipeableOpen={onSwipe}
    >
      <View
        accessible
        accessibilityLabel={label}
        accessibilityActions={action ? [{ name: 'status', label: ACTION_LABELS[action] }] : undefined}
        onAccessibilityAction={(e) => { if (e.nativeEvent.actionName === 'status') onStatus(row); }}
        style={[styles.row, styles.touch, { gap: theme.space.md, paddingVertical: theme.space.sm, backgroundColor: c.bg }]}
      >
        <Ionicons name={icon.name} size={22} color={c[icon.color]} accessibilityLabel={statusTitle} />
        <View style={[styles.fill, { gap: 2 }]}>
          <AppText variant={strong ? 'bodyStrong' : 'body'} numberOfLines={2}>{row.title}</AppText>
          <View style={[styles.row, styles.wrap, { gap: theme.space.sm }]}>
            {row.is_important ? <Ionicons name="flame" size={14} color={c.warning} /> : null}
            {place ? <AppText variant="caption" color="textMuted" numberOfLines={1} style={styles.shrink}>{place}</AppText> : null}
            {subs ? (
              <View style={[styles.row, { gap: 2 }]}>
                <Ionicons name="git-branch-outline" size={14} color={c.textMuted} />
                <AppText variant="caption" color="textMuted">{subs}</AppText>
              </View>
            ) : null}
            {checklist ? (
              <View style={[styles.row, { gap: 2 }]}>
                <Ionicons name="checkbox-outline" size={14} color={c.textMuted} />
                <AppText variant="caption" color="textMuted">{checklist}</AppText>
              </View>
            ) : null}
            {dueText ? (
              <AppText variant="caption" color={due?.tone === 'overdue' ? 'danger' : due?.tone === 'today' ? 'warning' : 'textMuted'} numberOfLines={1}>
                {dueText}
              </AppText>
            ) : null}
          </View>
        </View>
        <View style={[styles.side, { gap: 2 }]}>
          {who ? (
            <Avatar name={who.name} pictureUrl={src?.uri ?? null} headers={src?.headers} colorKey={Number(who.id)} size={AVATAR} />
          ) : null}
          {talk > 0 ? (
            <View style={[styles.row, { gap: 2 }]}>
              <Ionicons name="chatbubble-outline" size={14} color={row.muted ? c.textMuted : c.accentText} />
              <AppText variant="caption" color={row.muted ? 'textMuted' : 'accentText'}>{String(talk)}</AppText>
            </View>
          ) : null}
        </View>
      </View>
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

// Роздільник — сталий компонент.
const Sep = memo(function Sep() {
  const theme = useTheme();
  return <View style={[styles.sep, { backgroundColor: theme.colors.border }]} />;
});

function Empty({ text }: { text: string }) {
  const theme = useTheme();
  return (
    <View style={[styles.empty, { gap: theme.space.sm, paddingVertical: theme.space.xl }]}>
      <View accessible={false} importantForAccessibility="no-hide-descendants">
        <Ionicons name="checkbox" size={48} color={theme.colors.accent} />
      </View>
      <AppText variant="subtitle" style={styles.textCenter}>{text}</AppText>
    </View>
  );
}

const styles = StyleSheet.create({
  fill: { flex: 1 },
  grow0: { flexGrow: 0 },
  row: { flexDirection: 'row', alignItems: 'center' },
  wrap: { flexWrap: 'wrap' },
  shrink: { flexShrink: 1 },
  center: { flex: 1, alignItems: 'center', justifyContent: 'center' },
  textCenter: { textAlign: 'center' },
  empty: { alignItems: 'center', justifyContent: 'center' },
  touch: { minHeight: minTouch, justifyContent: 'center' },
  field: { minHeight: minTouch, borderWidth: StyleSheet.hairlineWidth },
  input: { minHeight: minTouch, paddingVertical: 0 },
  iconBtn: { minWidth: minTouch, minHeight: minTouch, alignItems: 'center', justifyContent: 'center' },
  mark: { position: 'absolute', top: 10, right: 10, width: 8, height: 8, borderRadius: 4 },
  chip: { minHeight: minTouch, minWidth: minTouch, justifyContent: 'center' },
  badge: { minWidth: 20, height: 20, borderRadius: 10, paddingHorizontal: 5, alignItems: 'center', justifyContent: 'center' },
  side: { alignItems: 'center', minWidth: AVATAR },
  sep: { height: StyleSheet.hairlineWidth },
  swipe: { justifyContent: 'center', minWidth: 96, alignItems: 'center' },
  pressed: { opacity: 0.6 },
});
