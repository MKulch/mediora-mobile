// MM-7h5 (Л5): хто поставив реакцію — аркуш з вкладками «Усі» і за кожною реакцією повідомлення; люди з аватарами
// в порядку сервера. Дані — GET …/:glyph/users за кожним гліфом паралельно, раз на відкриття, лише в пам'яті аркуша.
// Зовнішньому маршрут закритий (§5.14.3) — аркуш відкривається лише під !external (ChatScreen). Зразок — ReadersSheet.
import { useCallback, useEffect, useMemo, useState } from 'react';
import { ActivityIndicator, FlatList, Modal, Pressable, StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { useSession } from '../auth/SessionProvider';
import { useMedioraImage } from '../media/useMedioraImage';
import { allReactors, parseReactionUsers, type ReactionUser } from '../messenger/actionsCore';
import { reactionUsers } from '../messenger/messengerApi';
import type { Message } from '../messenger/threadCore';
import { useTheme } from '../theme/ThemeProvider';
import { minTouch } from '../theme/tokens';
import { AppText } from '../ui/AppText';
import { Avatar } from '../ui/Avatar';
import { Button } from '../ui/Button';

const ALL = '';

type Load = { status: 'loading' } | { status: 'error' } | { status: 'ready'; byGlyph: Map<string, ReactionUser[]> };

export function ReactionsSheet({ message, initial, onClose }: { message: Message; initial: string; onClose(): void }) {
  const theme = useTheme();
  const c = theme.colors;
  const insets = useSafeAreaInsets();
  const { session } = useSession();
  const glyphs = useMemo(() => message.reactions.map((r) => r.glyph), [message]);
  const total = message.reactions.reduce((n, r) => n + r.count, 0);
  const [tab, setTab] = useState(glyphs.includes(initial) ? initial : ALL);
  const [load, setLoad] = useState<Load>({ status: 'loading' });
  const [attempt, setAttempt] = useState(0);

  // Раз на відкриття (і на «Спробувати ще»); перемикання вкладок нового запиту не робить.
  useEffect(() => {
    let alive = true;
    setLoad({ status: 'loading' });
    Promise.all(glyphs.map((g) => session.authed((t) => reactionUsers(t, message.id, g)).then((raw) => {
      const users = parseReactionUsers(raw);
      if (users === null) throw new Error('bad');
      return [g, users] as const;
    }))).then((pairs) => {
      if (alive) setLoad({ status: 'ready', byGlyph: new Map(pairs) });
    }, () => { if (alive) setLoad({ status: 'error' }); });
    return () => { alive = false; };
  }, [session, message.id, glyphs, attempt]);

  const retry = useCallback(() => setAttempt((n) => n + 1), []);

  const rows = useMemo(() => {
    if (load.status !== 'ready') return [];
    if (tab === ALL) return allReactors(load.byGlyph, glyphs);
    return (load.byGlyph.get(tab) ?? []).map((user) => ({ user, glyph: tab }));
  }, [load, tab, glyphs]);

  let body;
  if (load.status === 'loading') {
    body = <ActivityIndicator color={c.accent} accessibilityLabel="Завантаження…" />;
  } else if (load.status === 'error') {
    body = (
      <View style={{ gap: theme.space.md }}>
        <AppText variant="body" color="danger" accessibilityLiveRegion="polite">Не вдалося завантажити.</AppText>
        <Button label="Спробувати ще" variant="secondary" onPress={retry} />
      </View>
    );
  } else if (rows.length === 0) {
    body = <AppText variant="body" color="textMuted">Нікого немає.</AppText>;
  } else {
    body = (
      <FlatList
        data={rows}
        keyExtractor={(x, i) => x.glyph + ':' + i}
        renderItem={({ item }) => <ReactorRow u={item.user} glyph={tab === ALL ? item.glyph : null} />}
      />
    );
  }

  const tabs = [{ key: ALL, label: `Усі ${total}` }, ...message.reactions.map((r) => ({ key: r.glyph, label: `${r.glyph} ${r.count}` }))];

  return (
    <Modal visible transparent animationType="slide" onRequestClose={onClose}>
      <View style={styles.fill}>
        <Pressable style={[StyleSheet.absoluteFill, { backgroundColor: c.scrim }]} onPress={onClose}
          accessible={false} importantForAccessibility="no" />
        <View style={[styles.sheet, {
          backgroundColor: c.surface, borderTopLeftRadius: theme.radius.lg, borderTopRightRadius: theme.radius.lg,
          paddingTop: theme.space.lg, paddingHorizontal: theme.space.lg,
          paddingBottom: insets.bottom + theme.space.lg, gap: theme.space.md,
        }]}>
          <View style={[styles.tabs, { gap: theme.space.xs }]} accessibilityRole="tablist">
            {tabs.map((x) => {
              const on = x.key === tab;
              return (
                <Pressable key={x.key || 'all'} accessibilityRole="tab" accessibilityState={{ selected: on }} accessibilityLabel={x.label}
                  onPress={() => setTab(x.key)}
                  style={({ pressed }) => [styles.tab, {
                    borderRadius: theme.radius.lg, paddingHorizontal: theme.space.md,
                    backgroundColor: on ? c.accent : c.bg, borderColor: on ? c.accent : c.border,
                  }, pressed ? styles.pressed : null]}>
                  <AppText variant="label" color={on ? 'onAccent' : 'text'}>{x.label}</AppText>
                </Pressable>
              );
            })}
          </View>
          <View style={styles.shrink}>{body}</View>
          <Button label="Закрити" variant="secondary" onPress={onClose} />
        </View>
      </View>
    </Modal>
  );
}

function ReactorRow({ u, glyph }: { u: ReactionUser; glyph: string | null }) {
  const theme = useTheme();
  const src = useMedioraImage(u.avatar_url);
  return (
    <View accessible accessibilityLabel={glyph ? u.name + ', ' + glyph : u.name} style={[styles.row, { gap: theme.space.md }]}>
      <Avatar size={40} name={u.name} pictureUrl={src?.uri ?? null} headers={src?.headers} colorKey={u.userId} />
      <AppText variant="body" numberOfLines={1} style={styles.fill}>{u.name}</AppText>
      {glyph ? <AppText variant="body">{glyph}</AppText> : null}
    </View>
  );
}

const styles = StyleSheet.create({
  fill: { flex: 1, justifyContent: 'flex-end' },
  sheet: { maxHeight: '70%' },
  shrink: { flexShrink: 1 },
  tabs: { flexDirection: 'row', flexWrap: 'wrap' },
  tab: { minHeight: minTouch, minWidth: minTouch, justifyContent: 'center', alignItems: 'center', borderWidth: StyleSheet.hairlineWidth },
  row: { flexDirection: 'row', alignItems: 'center', minHeight: minTouch },
  pressed: { opacity: 0.6 },
});
