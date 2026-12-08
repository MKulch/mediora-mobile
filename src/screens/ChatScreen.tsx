// MM-7b (Л7): розмова — бульбашки, дні, «Нові повідомлення», цитати, реакції, файли (показ), згадки іменами.
// Новіше внизу (FlatList inverted), старіші догружаються прокруткою вгору. Натискань у MM-7b немає; надсилання — MM-7c.
import Ionicons from '@expo/vector-icons/Ionicons';
import { Stack } from 'expo-router';
import { useMemo } from 'react';
import { ActivityIndicator, FlatList, StyleSheet, View } from 'react-native';

import { useMessenger } from '../messenger/MessengerProvider';
import { clockLabel, fileSize, messageLabel, renderBody, threadItems, type Message, type ThreadItem } from '../messenger/threadCore';
import { useThread } from '../messenger/useThread';
import { useTheme } from '../theme/ThemeProvider';
import { AppText } from '../ui/AppText';
import { Button } from '../ui/Button';
import { Screen } from '../ui/Screen';

const HIDDEN = { accessible: false, accessibilityElementsHidden: true, importantForAccessibility: 'no-hide-descendants' } as const;

export function ChatScreen({ id }: { id: number | null }) {
  const theme = useTheme();
  const c = theme.colors;
  const { conversations } = useMessenger();
  const chat = id === null ? undefined : conversations?.find((x) => x.id === id);
  const title = chat?.title || 'Розмова';
  const isGroup = chat ? chat.type !== 'direct' : false;
  const t = useThread(id);
  const items = useMemo(
    () => threadItems(t.messages, t.lastReadAtOpen, isGroup, new Date()).reverse(),
    [t.messages, t.lastReadAtOpen, isGroup],
  );

  let body;
  if (t.status === 'loading') {
    body = (
      <View style={styles.center}>
        <ActivityIndicator size="large" color={c.accent} accessibilityLabel="Завантаження…" />
      </View>
    );
  } else if (t.status === 'error') {
    const closed = t.error === 'forbidden' || t.error === 'invalid_id';
    body = (
      <View style={[styles.center, { gap: theme.space.md }]}>
        <AppText variant="body" style={styles.textCenter}>
          {t.error === 'network' ? "Немає зв'язку з Медіорою." : closed ? 'Розмова недоступна.' : 'Не вдалося завантажити розмову.'}
        </AppText>
        {closed ? null : <Button label="Спробувати ще" onPress={t.reload} />}
      </View>
    );
  } else if (t.messages.length === 0) {
    body = (
      <View style={styles.center}>
        <AppText variant="body" color="textMuted" style={styles.textCenter}>Повідомлень ще немає.</AppText>
      </View>
    );
  } else {
    body = (
      <FlatList
        inverted
        data={items}
        keyExtractor={(item) => item.key}
        renderItem={({ item }) => <Item item={item} />}
        onEndReached={t.loadOlder}
        onEndReachedThreshold={0.3}
        ListFooterComponent={t.loadingOlder ? <ActivityIndicator color={c.accent} accessibilityLabel="Завантаження…" /> : undefined}
      />
    );
  }

  return (
    <Screen insets="bottom">
      <Stack.Screen options={{ title }} />
      {body}
    </Screen>
  );
}

function Item({ item }: { item: ThreadItem }) {
  const theme = useTheme();
  const c = theme.colors;
  if (item.kind === 'day') {
    return (
      <View style={[styles.centerRow, { paddingVertical: theme.space.sm }]}>
        <View style={[styles.pill, { backgroundColor: c.bubbleOther, paddingHorizontal: theme.space.md, paddingVertical: theme.space.xs }]}>
          <AppText variant="caption" color="textMuted" accessibilityRole="header">{item.label}</AppText>
        </View>
      </View>
    );
  }
  if (item.kind === 'new') {
    return (
      <View style={[styles.row, { gap: theme.space.sm, paddingVertical: theme.space.sm }]}>
        <View style={[styles.line, { backgroundColor: c.accent }]} />
        <AppText variant="caption" color="accentText">Нові повідомлення</AppText>
        <View style={[styles.line, { backgroundColor: c.accent }]} />
      </View>
    );
  }
  const m = item.m;
  if (m.system_event !== undefined) {
    return (
      <View accessible accessibilityLabel={messageLabel(m)} style={[styles.centerRow, { paddingVertical: theme.space.xs }]}>
        <AppText variant="caption" color="textMuted" style={styles.textCenter} {...HIDDEN}>
          {`${renderBody(m)} · ${clockLabel(m.created_at)}`}
        </AppText>
      </View>
    );
  }
  return <Bubble m={m} showAuthor={item.showAuthor} />;
}

function Bubble({ m, showAuthor }: { m: Message; showAuthor: boolean }) {
  const theme = useTheme();
  const c = theme.colors;
  const mine = m.author.is_me;
  const fg = mine ? 'onAccent' : 'text';
  const muted = mine ? 'onAccent' : 'textMuted';
  const text = renderBody(m);
  const stamp = `${m.edited && !m.deleted ? 'змінено · ' : ''}${clockLabel(m.created_at)}`;
  return (
    <View style={{ alignItems: mine ? 'flex-end' : 'flex-start', paddingVertical: theme.space.xs, gap: theme.space.xs }}>
      {showAuthor ? <AppText variant="caption" color="accentText" {...HIDDEN}>{m.author.name ?? 'Невідомий'}</AppText> : null}
      <View
        accessible
        accessibilityLabel={messageLabel(m)}
        style={[styles.bubble, {
          backgroundColor: mine ? c.accent : c.bubbleOther,
          borderRadius: theme.radius.lg,
          [mine ? 'borderBottomRightRadius' : 'borderBottomLeftRadius']: theme.radius.sm,
          paddingHorizontal: theme.space.md, paddingVertical: theme.space.sm, gap: theme.space.xs,
        }]}
      >
        {m.reply ? (
          <View style={{ backgroundColor: mine ? c.accentPressed : c.surface, borderRadius: theme.radius.sm, padding: theme.space.sm }} {...HIDDEN}>
            <AppText variant="caption" color={mine ? 'onAccent' : 'accentText'}>{m.reply.author ?? 'Невідомий'}</AppText>
            {m.reply.text ? <AppText variant="caption" color={fg} numberOfLines={2}>{m.reply.text}</AppText> : null}
          </View>
        ) : null}
        {m.deleted ? (
          <AppText variant="body" color={muted} {...HIDDEN}>Повідомлення видалено</AppText>
        ) : text ? (
          <AppText variant="body" color={fg} {...HIDDEN}>{text}</AppText>
        ) : null}
        {m.attachments.map((f) => {
          const size = fileSize(f.byte_size);
          return (
            <View key={f.id} style={[styles.row, { gap: theme.space.xs }]} {...HIDDEN}>
              <Ionicons name="document-outline" size={16} color={c[fg]} />
              <AppText variant="caption" color={fg} numberOfLines={1} style={styles.shrink}>
                {`${f.original_filename || 'Файл без назви'}${size ? ` · ${size}` : ''}`}
              </AppText>
            </View>
          );
        })}
        <AppText variant="caption" color={muted} style={styles.stamp} {...HIDDEN}>{stamp}</AppText>
      </View>
      {m.reactions.length > 0 ? (
        <View style={[styles.wrap, { gap: theme.space.xs, justifyContent: mine ? 'flex-end' : 'flex-start' }]} {...HIDDEN}>
          {m.reactions.map((r) => (
            <View
              key={r.glyph}
              style={[styles.pill, styles.reaction, {
                backgroundColor: c.surface, borderColor: r.mine ? c.accent : c.border, paddingHorizontal: theme.space.sm,
              }]}
            >
              <AppText variant="caption">{`${r.glyph} ${r.count}`}</AppText>
            </View>
          ))}
        </View>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  center: { flex: 1, alignItems: 'center', justifyContent: 'center' },
  centerRow: { alignItems: 'center' },
  textCenter: { textAlign: 'center' },
  row: { flexDirection: 'row', alignItems: 'center' },
  wrap: { flexDirection: 'row', flexWrap: 'wrap', maxWidth: '80%' },
  shrink: { flexShrink: 1 },
  line: { flex: 1, height: StyleSheet.hairlineWidth },
  pill: { borderRadius: 999, alignItems: 'center', justifyContent: 'center' },
  reaction: { borderWidth: StyleSheet.hairlineWidth },
  bubble: { maxWidth: '80%' },
  stamp: { alignSelf: 'flex-end' },
});
