// MM-9e (Л9): «Історія» завдання `/task-history/<id>` (§5.13.17) — лише співробітнику (вхід — «Ще» картки під perms.history).
// Сторінки по 50 при прокрутці до кінця (has_more), жест оновлення — з першої. Рядок — актор (жирним), фраза, час.
// Фраза й актор — єдине джерело з discussion.ts (historyPhrase / historyActor, ті самі, що службовий рядок обговорення).
// Заголовки днів і час — наявні dayLabel / clockLabel стрічки розмови (threadCore).
import { useCallback, useEffect, useRef, useState } from 'react';
import { ActivityIndicator, FlatList, RefreshControl, StyleSheet, View } from 'react-native';

import { ApiError } from '../api/http';
import { useSession } from '../auth/SessionProvider';
import { clockLabel, dayLabel } from '../messenger/threadCore';
import { historyPhrase, parseHistoryPage, type HistoryEntry } from '../tasks/discussion';
import { getTaskHistory } from '../tasks/tasksApi';
import { useTheme } from '../theme/ThemeProvider';
import { AppText } from '../ui/AppText';
import { Button } from '../ui/Button';
import { Screen } from '../ui/Screen';

const PAGE = 50;

type Row = { type: 'day'; key: string; label: string } | { type: 'entry'; key: string; e: HistoryEntry };

function rows(list: readonly HistoryEntry[], now: Date): Row[] {
  const out: Row[] = [];
  let day = '';
  for (const e of list) {
    const d = dayLabel(e.changedAt, now);
    if (d !== '' && d !== day) { day = d; out.push({ type: 'day', key: 'd' + e.id, label: d }); }
    out.push({ type: 'entry', key: e.id, e });
  }
  return out;
}

export function TaskHistoryScreen({ id }: { id: string | null }) {
  if (!id) {
    return (
      <Screen insets="bottom" centered>
        <AppText variant="subtitle" style={styles.textCenter}>Завдання недоступне.</AppText>
      </Screen>
    );
  }
  return <HistoryList id={id} />;
}

function HistoryList({ id }: { id: string }) {
  const theme = useTheme();
  const c = theme.colors;
  const { session } = useSession();
  const [items, setItems] = useState<HistoryEntry[] | null>(null);
  const [next, setNext] = useState(0);
  const [more, setMore] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<'load' | 'hidden' | null>(null);
  const run = useRef(0);
  const busy = useRef(false);

  // from = 0 — перша сторінка (і жест оновлення); інакше — наступна.
  const load = useCallback(async (from: number) => {
    if (from > 0 && busy.current) return;
    const my = ++run.current;
    busy.current = true;
    setLoading(true);
    try {
      const page = parseHistoryPage(await session.authed((t) => getTaskHistory(t, id, PAGE, from)), from);
      if (my !== run.current) return;
      setItems((cur) => (from === 0 || !cur ? page.items : [...cur, ...page.items.filter((x) => !cur.some((y) => y.id === x.id))]));
      setNext(page.nextOffset);
      setMore(page.hasMore);
      setError(null);
    } catch (e) {
      if (my !== run.current) return;
      const st = e instanceof ApiError ? e.status : null;
      setError(st === 403 || st === 404 ? 'hidden' : 'load');
    } finally {
      if (my === run.current) { busy.current = false; setLoading(false); }
    }
  }, [id, session]);

  useEffect(() => { void load(0); }, [load]);

  if (error === 'hidden') {
    return (
      <Screen insets="bottom" centered>
        <AppText variant="subtitle" style={styles.textCenter}>Завдання не знайдено або тобі його не видно.</AppText>
      </Screen>
    );
  }
  if (items === null) {
    return (
      <Screen insets="bottom" centered>
        {error ? (
          <View style={{ gap: theme.space.md, alignItems: 'stretch' }}>
            <AppText variant="subtitle" style={styles.textCenter}>Не вдалося завантажити.</AppText>
            <Button label="Спробувати ще" onPress={() => void load(0)} busy={loading} />
          </View>
        ) : <ActivityIndicator color={c.accent} />}
      </Screen>
    );
  }

  const now = new Date();
  return (
    <FlatList
      style={[styles.fill, { backgroundColor: c.bg }]}
      contentContainerStyle={{ padding: theme.space.lg, gap: theme.space.sm, paddingBottom: theme.space.xl }}
      data={rows(items, now)}
      keyExtractor={(r) => r.key}
      refreshControl={
        <RefreshControl refreshing={loading && next === 0} onRefresh={() => void load(0)} colors={[c.accent]} tintColor={c.accent}
          progressBackgroundColor={c.surface} />
      }
      onEndReached={() => { if (more && !loading) void load(next); }}
      onEndReachedThreshold={0.5}
      ListEmptyComponent={<AppText color="textMuted" style={styles.textCenter}>Змін ще не було.</AppText>}
      ListFooterComponent={
        error ? (
          <View style={{ gap: theme.space.sm, paddingTop: theme.space.md }}>
            <AppText color="danger" accessibilityLiveRegion="polite">Не вдалося завантажити.</AppText>
            <Button label="Спробувати ще" variant="secondary" onPress={() => void load(more ? next : 0)} busy={loading} />
          </View>
        ) : more ? <ActivityIndicator color={c.accent} /> : undefined
      }
      renderItem={({ item }) => (item.type === 'day' ? (
        <AppText variant="caption" color="textMuted" accessibilityRole="header" style={{ paddingTop: theme.space.sm }}>{item.label}</AppText>
      ) : (
        <View style={[styles.row, { gap: theme.space.sm }]}>
          <View style={styles.fill}>
            <AppText>
              <AppText variant="label">{item.e.actor}</AppText>
              {` ${historyPhrase(item.e.row)}`}
            </AppText>
          </View>
          <AppText variant="caption" color="textMuted">{clockLabel(item.e.changedAt)}</AppText>
        </View>
      ))}
    />
  );
}

const styles = StyleSheet.create({
  fill: { flex: 1 },
  row: { flexDirection: 'row', alignItems: 'flex-start' },
  textCenter: { textAlign: 'center' },
});
