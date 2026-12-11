// MM-9a (Л5): вкладка «Мої завдання» (артборд 1 ескізу): пошук, «Вигляд і фільтри», вкладки за ролями (як веб),
// групи за терміном, свайп вправо — головна дія статусу (лише де людина має право, canSwipe). Тап по рядку — картка (MM-9b:
// Pressable gesture-handler усередині ReanimatedSwipeable — прокрутка картку не відкриває);
// MM-9d (Л11): свайп вліво — «Термін» (DueSheet) і «Ще» (RowMoreSheet), лише де canSwipeDue; запити — через провайдер (editRow).
// Рядки — memo без контексту; натискання й скрол — gesture-handler (як Р74).
// MM-9f (Л7): кругла кнопка «Нове завдання» (зразок — ChatsScreen styles.fab); нижній відступ списку — під кнопку.
import Ionicons from '@expo/vector-icons/Ionicons';
import { router, useFocusEffect } from 'expo-router';
import { memo, useCallback, useEffect, useMemo, useRef, useState, type ComponentProps } from 'react';
import { ActivityIndicator, SectionList, StyleSheet, TextInput, View, type ScrollViewProps } from 'react-native';
import { FlatList, Pressable, RefreshControl, ScrollView } from 'react-native-gesture-handler';
import ReanimatedSwipeable, { SwipeDirection, type SwipeableMethods } from 'react-native-gesture-handler/ReanimatedSwipeable';

import { useMedioraImage } from '../media/useMedioraImage';
import { badgeText } from '../messenger/messengerCore';
import { canSwipeDue, patchBody } from '../tasks/taskEdit';
import { useTasks } from '../tasks/TasksProvider';
import {
  ACTION_LABELS, SCOPE_LABELS, SORT_LABELS, STATUS_LABELS, canSwipe, clampQ, dueWords, emptyText, groupRows, groupsOn, primaryAction, statusIcon,
  type DueGroup, type Filters, type Scope, type TaskRow, type TasksView,
} from '../tasks/tasksCore';
import { useTheme } from '../theme/ThemeProvider';
import { minTouch } from '../theme/tokens';
import { AppText } from '../ui/AppText';
import { Avatar } from '../ui/Avatar';
import { Button } from '../ui/Button';
import { Screen } from '../ui/Screen';
import { useKeyboardInset } from '../ui/useKeyboardInset';
import { DueSheet } from './DueSheet';
import { QuickTaskSheet } from './QuickTaskSheet';
import { TabHeader } from './TabHeader';
import { TaskFilters } from './TaskFilters';
import { RowMoreSheet } from './TaskMoreSheet';

type IconName = ComponentProps<typeof Ionicons>['name'];
type OnStatus = (row: TaskRow) => void;
type OnOpen = (id: string) => void;
type OnRow = (row: TaskRow) => void;

const AVATAR = 32;
const FAB = 56;
const MINUTE_MS = 60000;
const SEARCH_PAUSE = 400;

// Скрол SectionList — ScrollView gesture-handler: натискання скасовується, щойно почалась прокрутка.
const renderScroll = (p: ScrollViewProps) => <ScrollView {...p} />;

export function TasksScreen() {
  const theme = useTheme();
  // MM-9h (Л11): поле пошуку зверху — кінець списку над клавіатурою (низ контейнера = клавіатура), список ховає її при прокрутці. Панель вкладок ховається з клавіатурою (tabBarHideOnKeyboard).
  const kb = useKeyboardInset();
  const c = theme.colors;
  const t = useTasks();
  const { view, items, error, loading, loadingMore, unread, scopes, filtersOn, query, external, meId, setFocused } = t;
  const latest = useRef(t);
  latest.current = t;
  const onStatus = useCallback<OnStatus>((row) => latest.current.changeStatus(row), []);
  const onOpen = useCallback<OnOpen>((id) => router.push(`/task/${id}`), []);
  const [now, setNow] = useState(() => new Date());
  const [text, setText] = useState(query);
  const [sheet, setSheet] = useState(false);
  const [collapsed, setCollapsed] = useState<ReadonlySet<DueGroup>>(new Set());
  const [dueRow, setDueRow] = useState<TaskRow | null>(null);
  const [moreRow, setMoreRow] = useState<TaskRow | null>(null);
  const [moreFail, setMoreFail] = useState<string | null>(null);
  const [rowBusy, setRowBusy] = useState(false);
  const [quick, setQuick] = useState(false);
  const onDue =useCallback<OnRow>((row) => setDueRow(row), []);
  const onMore = useCallback<OnRow>((row) => { setMoreFail(null); setMoreRow(row); }, []);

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
    <TaskRowView row={item} now={now} scope={view.scope} swipe={canSwipe(item, view.scope, meId, external)} onStatus={onStatus} onOpen={onOpen}
      canDue={canSwipeDue(item, meId, external)} onDue={onDue} onMore={onMore} />
  ), [now, view.scope, meId, external, onStatus, onOpen, onDue, onMore]);

  // Правка зі свайпу — провайдер (editRow): без повтору; 403 — «Немає права на цю зміну.».
  const editRow = (id: string, body: Record<string, unknown>) => {
    setRowBusy(true);
    return latest.current.editRow(id, body).finally(() => setRowBusy(false));
  };
  const flipImportant = (row: TaskRow) => {
    if (rowBusy) return;
    setMoreFail(null);
    void editRow(row.id, patchBody('is_important', !row.is_important)).then((r) => {
      if (r === null) setMoreRow(null);
      else if (r !== '') setMoreFail(r);
    });
  };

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
        contentContainerStyle={{ paddingBottom: (kb > 0 ? kb : 0) + FAB + theme.space.md * 2 }}
        keyboardDismissMode="on-drag"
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
        contentContainerStyle={{ paddingBottom: (kb > 0 ? kb : 0) + FAB + theme.space.md * 2 }}
        keyboardDismissMode="on-drag"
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
      <ScrollView horizontal showsHorizontalScrollIndicator={false} style={[styles.grow0, { marginTop: theme.space.sm }]}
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
      <View style={styles.fill}>
        {body}
        {/* MM-9f (Л7): «Нове завдання» — співробітнику швидке створення (аркуш), зовнішньому — одразу повна форма. */}
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="Нове завдання"
          onPress={() => (external ? router.push('/task-new') : setQuick(true))}
          style={({ pressed }) => [styles.fab, {
            backgroundColor: c.accent, right: theme.space.md, bottom: theme.space.md,
          }, pressed ? styles.pressed : null]}
        >
          <Ionicons name="add" size={28} color={c.onAccent} />
        </Pressable>
      </View>
      {quick ? <QuickTaskSheet onClose={() => setQuick(false)} /> : null}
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
      {dueRow ? (
        <DueSheet title={dueRow.title} dueAt={dueRow.due_at} busy={rowBusy} onSave={(b) => editRow(dueRow.id, b)} onClose={() => setDueRow(null)} />
      ) : null}
      {moreRow ? (
        <RowMoreSheet row={moreRow} fail={moreFail} onOpen={() => { const id = moreRow.id; setMoreRow(null); onOpen(id); }}
          onImportant={() => flipImportant(moreRow)} onClose={() => setMoreRow(null)} />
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

const TaskRowView = memo(function TaskRowView({ row, now, scope, swipe, onStatus, onOpen, canDue, onDue, onMore }: {
  row: TaskRow; now: Date; scope: Scope; swipe: boolean; onStatus: OnStatus; onOpen: OnOpen; canDue: boolean; onDue: OnRow; onMore: OnRow;
}) {
  const theme = useTheme();
  const c = theme.colors;
  const ref = useRef<SwipeableMethods>(null);
  const action = swipe ? primaryAction(row.status) : null;
  const icon = statusIcon(row.status);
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
  // Вправо (статус) — одразу дія й закрити; вліво — лишаємо відкритим: дві кнопки «Термін» і «Ще».
  const onSwipe = (d: SwipeDirection) => {
    if (d !== SwipeDirection.RIGHT) return;
    ref.current?.close();
    if (action) onStatus(row);
  };
  const side = (fn: OnRow) => { ref.current?.close(); fn(row); };
  const a11y = [...(action ? [{ name: 'status', label: ACTION_LABELS[action] }] : []), ...(canDue ? [{ name: 'due', label: 'Термін' }, { name: 'more', label: 'Ще' }] : [])];
  const tone = action === 'complete' || action === 'accept' ? c.success : c.accent;
  return (
    <ReanimatedSwipeable
      ref={ref}
      enabled={action !== null || canDue}
      overshootLeft={false}
      overshootRight={false}
      renderLeftActions={action ? () => <SwipeAction text={ACTION_LABELS[action]} color={tone} /> : undefined}
      renderRightActions={canDue ? () => (
        <View style={styles.row}>
          <SwipeButton text="Термін" color={c.accent} onPress={() => side(onDue)} />
          <SwipeButton text="Ще" color={c.textMuted} onPress={() => side(onMore)} />
        </View>
      ) : undefined}
      onSwipeableOpen={onSwipe}
    >
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={label}
        accessibilityActions={a11y.length > 0 ? a11y : undefined}
        onAccessibilityAction={(e) => {
          const n = e.nativeEvent.actionName;
          if (n === 'status' && action) onStatus(row);
          else if (n === 'due' && canDue) onDue(row);
          else if (n === 'more' && canDue) onMore(row);
        }}
        onPress={() => onOpen(row.id)}
        style={({ pressed }) => [styles.row, styles.touch, { gap: theme.space.md, paddingVertical: theme.space.sm, backgroundColor: c.bg }, pressed ? styles.pressed : null]}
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

function SwipeButton({ text, color, onPress }: { text: string; color: string; onPress(): void }) {
  const theme = useTheme();
  return (
    <Pressable accessibilityRole="button" onPress={onPress}
      style={({ pressed }) => [styles.swipeBtn, { backgroundColor: color, paddingHorizontal: theme.space.md }, pressed ? styles.pressed : null]}>
      <AppText variant="label" color="onAccent">{text}</AppText>
    </Pressable>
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
  swipeBtn: { justifyContent: 'center', alignItems: 'center', minWidth: 80, alignSelf: 'stretch' },
  fab: { position: 'absolute', width: FAB, height: FAB, borderRadius: FAB / 2, alignItems: 'center', justifyContent: 'center' },
  pressed: { opacity: 0.6 },
});
