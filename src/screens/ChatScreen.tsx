// MM-7b (Л7): розмова — бульбашки, дні, «Нові повідомлення», цитати, реакції, файли (показ), згадки іменами.
// Новіше внизу (FlatList inverted), старіші догружаються прокруткою вгору.
// MM-7c (Л9): поле вводу, надсилання, черга неотриманих («Надсилається…», «Не надіслано»), швидкі відповіді.
import Ionicons from '@expo/vector-icons/Ionicons';
import { Stack } from 'expo-router';
import { useMemo, useState } from 'react';
import {
  ActivityIndicator, FlatList, Image, Linking, Platform, Pressable, ScrollView, StyleSheet, Text, TextInput, useWindowDimensions, View,
} from 'react-native';

import { useMedioraImage } from '../media/useMedioraImage';
import { useMessenger } from '../messenger/MessengerProvider';
import { attachmentPath, isInlineImage, richBody, safeHref, type RichBlock } from '../messenger/richText';
import { outgoingLabel, quickReplies, type Outgoing } from '../messenger/sendCore';
import {
  clockLabel, fileSize, messageLabel, renderBody, threadItems, type Attachment, type Message, type ThreadItem,
} from '../messenger/threadCore';
import { useThread } from '../messenger/useThread';
import { useTheme } from '../theme/ThemeProvider';
import { codeFont, minTouch } from '../theme/tokens';
import { AppText } from '../ui/AppText';
import { Avatar } from '../ui/Avatar';
import { Button } from '../ui/Button';
import { Screen } from '../ui/Screen';
import { PhotoViewer } from './PhotoViewer';

const HIDDEN = { accessible: false, accessibilityElementsHidden: true, importantForAccessibility: 'no-hide-descendants' } as const;
// MM-7c2 (Л6): колонка аватара автора в нитці.
const AVATAR = 28;
// MM-7e (Л3, Л4): посилання відкриваються лише http(s); код — системним моноширинним.
const CODE_FONT = codeFont(Platform.OS);
const openLink = (href: string) => {
  const url = safeHref(href);
  if (url) Linking.openURL(url).catch(() => {});
};

type Row = ThreadItem | { kind: 'out'; key: string; o: Outgoing };

export function ChatScreen({ id }: { id: number | null }) {
  const theme = useTheme();
  const c = theme.colors;
  const { conversations } = useMessenger();
  const chat = id === null ? undefined : conversations?.find((x) => x.id === id);
  const title = chat?.title || 'Розмова';
  const isGroup = chat ? chat.type !== 'direct' : false;
  const t = useThread(id, isGroup);
  const items = useMemo<Row[]>(
    () => [
      // Черга — після повідомлень (новіше внизу); список перевернутий, тож вона — на початку даних.
      ...t.outgoing.map((o) => ({ kind: 'out' as const, key: 'out:' + o.key, o })).reverse(),
      ...threadItems(t.messages, t.lastReadAtOpen, isGroup, new Date()).reverse(),
    ],
    [t.messages, t.lastReadAtOpen, isGroup, t.outgoing],
  );
  const [draft, setDraft] = useState('');
  // Поки щось у черзі — швидких відповідей немає (щоб не надіслати дві поспіль).
  const last = t.outgoing.length === 0 ? t.messages[t.messages.length - 1] : undefined;
  const quick = quickReplies(isGroup, last, draft);
  const submit = () => {
    t.send(draft);
    setDraft('');
  };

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
  } else if (t.messages.length === 0 && t.outgoing.length === 0) {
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
        renderItem={({ item }) => (item.kind === 'out'
          ? <OutBubble o={item.o} onRetry={t.retry} onDiscard={t.discard} />
          : <Item item={item} directKey={isGroup ? null : chat?.id ?? null}
            receipt={item.kind === 'msg' && t.receipt && item.m.id === t.receipt.messageId ? t.receipt.label : null} />)}
        extraData={t.receipt}
        onEndReached={t.loadOlder}
        onEndReachedThreshold={0.3}
        ListFooterComponent={t.loadingOlder ? <ActivityIndicator color={c.accent} accessibilityLabel="Завантаження…" /> : undefined}
      />
    );
  }

  return (
    <Screen insets="bottom" keyboard background="chatBg">
      <Stack.Screen options={{ title, headerTitle: () => <ChatTitle title={title} avatarUrl={chat?.avatar_url ?? null} colorKey={chat?.id} /> }} />
      {body}
      {t.status === 'ready' ? (
        <View style={{ gap: theme.space.sm, paddingTop: theme.space.sm }}>
          {t.typingText ? (
            <AppText variant="caption" color="textMuted" accessibilityLiveRegion="polite" style={{ paddingHorizontal: theme.space.md }}>
              {t.typingText}
            </AppText>
          ) : null}
          {quick.length > 0 ? (
            <View accessibilityLabel="Швидкі відповіді">
              <ScrollView horizontal showsHorizontalScrollIndicator={false} keyboardShouldPersistTaps="handled" contentContainerStyle={{ gap: theme.space.sm }}>
                {quick.map((q) => (
                  <Pressable
                    key={q}
                    accessibilityRole="button"
                    onPress={() => t.send(q)}
                    hitSlop={theme.space.xs}
                    style={({ pressed }) => [styles.chip, pressed ? styles.pressed : null, {
                      backgroundColor: c.surface, borderColor: c.border, borderRadius: theme.radius.lg, paddingHorizontal: theme.space.md,
                    }]}
                  >
                    <AppText variant="label">{q}</AppText>
                  </Pressable>
                ))}
              </ScrollView>
            </View>
          ) : null}
          <View style={[styles.composer, { gap: theme.space.sm }]}>
            <TextInput
              multiline
              value={draft}
              onChangeText={(text) => { setDraft(text); t.notifyTyping(text); }}
              placeholder="Повідомлення"
              placeholderTextColor={c.textMuted}
              accessibilityLabel="Повідомлення"
              style={[styles.input, {
                backgroundColor: c.surface, borderColor: c.fieldBorder, borderRadius: theme.radius.lg,
                paddingHorizontal: theme.space.md, paddingVertical: theme.space.sm, color: c.text,
                fontSize: theme.type.body.fontSize,
              }, theme.fontsLoaded ? { fontFamily: theme.type.body.fontFamily } : null]}
            />
            <Pressable
              accessibilityRole="button"
              accessibilityLabel="Надіслати"
              accessibilityState={{ disabled: draft.trim() === '' }}
              disabled={draft.trim() === ''}
              onPress={submit}
              style={({ pressed }) => [styles.send, { backgroundColor: c.accent }, draft.trim() === '' ? styles.disabled : null, pressed ? styles.pressed : null]}
            >
              <Ionicons name="send" size={20} color={c.onAccent} />
            </Pressable>
          </View>
        </View>
      ) : null}
    </Screen>
  );
}

// MM-7c (Л9): моя неотримана бульбашка — «Надсилається…» чи «Не надіслано» з «Повторити» / «Видалити».
function OutBubble({ o, onRetry, onDiscard }: { o: Outgoing; onRetry(key: string): void; onDiscard(key: string): void }) {
  const theme = useTheme();
  const c = theme.colors;
  const failed = o.status === 'failed';
  return (
    <View style={{ alignItems: 'flex-end', paddingVertical: theme.space.xs, gap: theme.space.xs }}>
      <View
        accessible
        accessibilityLabel={outgoingLabel(o)}
        style={[styles.bubble, {
          backgroundColor: c.accent, borderRadius: theme.radius.lg, borderBottomRightRadius: theme.radius.sm,
          paddingHorizontal: theme.space.md, paddingVertical: theme.space.sm, gap: theme.space.xs,
        }, failed ? styles.faded : null]}
      >
        <AppText variant="body" color="onAccent" {...HIDDEN}>{o.body}</AppText>
        {failed ? null : <AppText variant="caption" color="onAccent" style={styles.stamp} {...HIDDEN}>Надсилається…</AppText>}
      </View>
      {failed ? (
        <View style={[styles.failed, { gap: theme.space.xs }]}>
          <AppText variant="caption" color="danger" style={styles.textEnd}>
            {o.reason ? `Не надіслано\n${o.reason}` : 'Не надіслано'}
          </AppText>
          <View style={[styles.row, { gap: theme.space.md }]}>
            <Pressable accessibilityRole="button" onPress={() => onRetry(o.key)} style={({ pressed }) => [styles.textButton, pressed ? styles.pressed : null]}>
              <AppText variant="label" color="accentText">Повторити</AppText>
            </Pressable>
            <Pressable accessibilityRole="button" onPress={() => onDiscard(o.key)} style={({ pressed }) => [styles.textButton, pressed ? styles.pressed : null]}>
              <AppText variant="label" color="accentText">Видалити</AppText>
            </Pressable>
          </View>
        </View>
      ) : null}
    </View>
  );
}

// MM-7c2 (Л7): заголовок розмови — аватар і назва; для читача екрана — лише назва як заголовок.
function ChatTitle({ title, avatarUrl, colorKey }: { title: string; avatarUrl: string | null; colorKey: number | undefined }) {
  const theme = useTheme();
  const src = useMedioraImage(avatarUrl);
  return (
    <View accessible accessibilityRole="header" accessibilityLabel={title} style={[styles.row, styles.shrink, { gap: theme.space.sm }]}>
      <View {...HIDDEN}>
        <Avatar size={32} name={title} pictureUrl={src?.uri ?? null} headers={src?.headers} colorKey={colorKey} />
      </View>
      <AppText variant="subtitle" numberOfLines={1} style={styles.shrink} {...HIDDEN}>{title}</AppText>
    </View>
  );
}

function Item({ item, directKey, receipt }: { item: ThreadItem; directKey: number | null; receipt: string | null }) {
  const theme = useTheme();
  const c = theme.colors;
  if (item.kind === 'day') {
    return (
      <View style={[styles.centerRow, { paddingVertical: theme.space.sm }]}>
        <View style={[styles.pill, { backgroundColor: c.bubbleIn, paddingHorizontal: theme.space.md, paddingVertical: theme.space.xs }]}>
          <AppText variant="caption" color="bubbleInMuted" accessibilityRole="header">{item.label}</AppText>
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
  return (
    <Bubble m={m} showAuthor={item.showAuthor} first={item.first} last={item.last}
      colorKey={directKey ?? m.author.user_id} receipt={receipt} />
  );
}

// MM-7c2 (Л6): серія — щільно; час — в останньої (змінене — завжди); аватар — біля останньої вхідної.
// MM-7d (Л12): моє останнє в особистій — ✓ «Надіслано» / ✓✓ «Прочитано» в мітці часу; група — «Переглянули: N».
function Bubble({ m, showAuthor, first, last, colorKey, receipt }: {
  m: Message; showAuthor: boolean; first: boolean; last: boolean; colorKey: number | null; receipt?: string | null;
}) {
  const theme = useTheme();
  const c = theme.colors;
  const mine = m.author.is_me;
  const fg = mine ? 'onAccent' : 'text';
  const muted = mine ? 'onAccent' : 'bubbleInMuted';
  const blocks = useMemo(() => richBody(m), [m]);
  // Посилання — діями бульбашки для читача екрана (до 5).
  const links = blocks.flatMap((b) => (b.kind === 'para' ? b.parts : []))
    .flatMap((p) => (p.type === 'link' ? [p] : [])).slice(0, 5);
  // MM-7e (Л8): фото — над текстом; не завантажилось — рядком файлу. Тап — перегляд на весь екран.
  const win = useWindowDimensions();
  const [failed, setFailed] = useState<number[]>([]);
  const [viewer, setViewer] = useState<number | null>(null);
  const photos = m.attachments.filter((f) => isInlineImage(f) && !failed.includes(f.id));
  const files = m.attachments.filter((f) => !photos.includes(f));
  const photoW = Math.min(240, Math.round(win.width * 0.8) - (mine ? 0 : AVATAR + theme.space.sm) - 2 * theme.space.md);
  const actions = [
    ...links.map((l, i) => ({ name: `link${i}`, label: `Відкрити посилання ${l.value}` })),
    ...photos.map((f, i) => ({ name: `photo${i}`, label: `Фото: ${f.original_filename || 'Файл без назви'}` })),
  ];
  const edited = m.edited && !m.deleted;
  const stamp = `${edited ? 'змінено · ' : ''}${clockLabel(m.created_at)}`;
  const src = useMedioraImage(mine ? null : m.author.avatar_url);
  const side = mine ? 'Right' : 'Left';
  // Відступ під бульбашкою з боку автора — для імені й реакцій вхідних (колонка аватара + проміжок).
  const indent = mine ? null : { marginLeft: AVATAR + theme.space.sm };
  const tick = receipt === 'Прочитано' ? 'checkmark-done' : receipt === 'Надіслано' ? 'checkmark' : null;
  const seen = receipt && !tick ? receipt : null;
  return (
    <View style={{ alignItems: mine ? 'flex-end' : 'flex-start', marginTop: first ? theme.space.sm : 2, gap: theme.space.xs }}>
      {showAuthor ? <AppText variant="caption" color="accentText" style={indent} {...HIDDEN}>{m.author.name ?? 'Невідомий'}</AppText> : null}
      <View style={[styles.row, styles.bubbleRow, { alignItems: 'flex-end', gap: theme.space.sm }]}>
      {mine ? null : last ? (
        <View {...HIDDEN}>
          <Avatar size={AVATAR} name={m.author.name ?? '?'} pictureUrl={src?.uri ?? null} headers={src?.headers} colorKey={colorKey} />
        </View>
      ) : <View style={{ width: AVATAR }} {...HIDDEN} />}
      <View
        accessible
        accessibilityLabel={tick ? `${messageLabel(m)}. ${receipt}` : messageLabel(m)}
        accessibilityActions={actions.length ? actions : undefined}
        onAccessibilityAction={actions.length ? (e) => {
          const name = e.nativeEvent.actionName;
          if (name.startsWith('link')) { const l = links[Number(name.slice(4))]; if (l) openLink(l.href); }
          if (name.startsWith('photo') && photos[Number(name.slice(5))]) setViewer(Number(name.slice(5)));
        } : undefined}
        style={[styles.shrink, {
          backgroundColor: mine ? c.accent : c.bubbleIn,
          borderRadius: theme.radius.lg,
          // «Хвостик» в останньої; між бульбашками серії кути з боку автора теж малі.
          [`borderTop${side}Radius`]: first ? theme.radius.lg : theme.radius.sm,
          [`borderBottom${side}Radius`]: theme.radius.sm,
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
        ) : null}
        {photos.map((f, i) => (
          <Photo key={f.id} f={f} mine={mine} width={photoW} onPress={() => setViewer(i)}
            onFail={() => setFailed((x) => (x.includes(f.id) ? x : [...x, f.id]))} />
        ))}
        {m.deleted ? null : blocks.map((b, i) => <RichView key={i} b={b} mine={mine} />)}
        {files.map((f) => {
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
        {(last || edited) && tick ? (
          <View style={[styles.row, styles.stamp, { gap: theme.space.xs }]} {...HIDDEN}>
            <AppText variant="caption" color={muted}>{stamp}</AppText>
            <Ionicons name={tick} size={theme.type.caption.fontSize} color={c.onAccent} />
          </View>
        ) : last || edited ? <AppText variant="caption" color={muted} style={styles.stamp} {...HIDDEN}>{stamp}</AppText> : null}
      </View>
      </View>
      {seen ? <AppText variant="caption" color="textMuted" style={indent}>{seen}</AppText> : null}
      {m.reactions.length > 0 ? (
        <View style={[styles.wrap, indent, { gap: theme.space.xs, justifyContent: mine ? 'flex-end' : 'flex-start' }]} {...HIDDEN}>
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
      {viewer !== null && photos.length > 0 ? (
        <PhotoViewer photos={photos} index={Math.min(viewer, photos.length - 1)} onClose={() => setViewer(null)} />
      ) : null}
    </View>
  );
}

// MM-7e (Л8): фото в бульбашці — 4 : 3 до завантаження, далі за пропорцією; висота ≤ 320.
function Photo({ f, mine, width, onPress, onFail }: { f: Attachment; mine: boolean; width: number; onPress(): void; onFail(): void }) {
  const theme = useTheme();
  const c = theme.colors;
  const src = useMedioraImage(attachmentPath(f.id, true));
  const [ratio, setRatio] = useState(4 / 3);
  const size = { width, height: Math.min(320, Math.round(width / ratio)) };
  return (
    <Pressable onPress={onPress} {...HIDDEN}
      style={({ pressed }) => [size, styles.clip, { backgroundColor: mine ? c.accentPressed : c.surface, borderRadius: theme.radius.sm },
        pressed ? styles.pressed : null]}>
      {src ? (
        <Image source={src} resizeMethod="resize" resizeMode="cover" style={size} onError={onFail}
          onLoad={(e) => { const s = e.nativeEvent.source; if (s && s.width > 0 && s.height > 0) setRatio(s.width / s.height); }} />
      ) : null}
    </Pressable>
  );
}

// MM-7e (Л3): блок тексту — абзац (посилання, код у рядку), код блоком (прокрутка вбік), плашка «Переслано».
function RichView({ b, mine }: { b: RichBlock; mine: boolean }) {
  const theme = useTheme();
  const c = theme.colors;
  const fg = mine ? 'onAccent' : 'text';
  const muted = mine ? 'onAccent' : 'bubbleInMuted';
  const codeBg = mine ? c.accentPressed : c.surface;
  if (b.kind === 'forward') {
    return (
      <View style={{ borderLeftWidth: 2, borderLeftColor: c[fg], paddingLeft: theme.space.sm }} {...HIDDEN}>
        <AppText variant="caption" color={muted}>{`Переслано · ${b.author} · ${b.at}`}</AppText>
        {b.source ? <AppText variant="caption" color={muted} numberOfLines={1}>{b.source}</AppText> : null}
      </View>
    );
  }
  if (b.kind === 'code') {
    return (
      <View style={{ backgroundColor: codeBg, borderRadius: theme.radius.sm, padding: theme.space.sm }} {...HIDDEN}>
        <ScrollView horizontal nestedScrollEnabled showsHorizontalScrollIndicator={false}>
          <AppText variant="caption" color={fg} style={{ fontFamily: CODE_FONT }}>{b.text}</AppText>
        </ScrollView>
      </View>
    );
  }
  return (
    <AppText variant="body" color={fg} {...HIDDEN}>
      {b.parts.map((p, i) => (p.type === 'link' ? (
        <Text key={i} onPress={() => openLink(p.href)}
          style={{ color: c[mine ? 'onAccent' : 'accentText'], textDecorationLine: 'underline' }}>{p.value}</Text>
      ) : p.type === 'inline' ? (
        <Text key={i} style={{ fontFamily: CODE_FONT, backgroundColor: codeBg }}>{p.value}</Text>
      ) : p.value))}
    </AppText>
  );
}

const styles = StyleSheet.create({
  center: { flex: 1, alignItems: 'center', justifyContent: 'center' },
  centerRow: { alignItems: 'center' },
  textCenter: { textAlign: 'center' },
  row: { flexDirection: 'row', alignItems: 'center' },
  wrap: { flexDirection: 'row', flexWrap: 'wrap', maxWidth: '80%' },
  shrink: { flexShrink: 1 },
  clip: { overflow: 'hidden' },
  line: { flex: 1, height: StyleSheet.hairlineWidth },
  pill: { borderRadius: 999, alignItems: 'center', justifyContent: 'center' },
  reaction: { borderWidth: StyleSheet.hairlineWidth },
  bubble: { maxWidth: '80%' },
  bubbleRow: { maxWidth: '80%' },
  stamp: { alignSelf: 'flex-end' },
  textEnd: { textAlign: 'right' },
  failed: { alignItems: 'flex-end', maxWidth: '80%' },
  faded: { opacity: 0.7 },
  textButton: { minHeight: minTouch, justifyContent: 'center' },
  chip: { minHeight: 40, justifyContent: 'center', borderWidth: StyleSheet.hairlineWidth },
  composer: { flexDirection: 'row', alignItems: 'flex-end' },
  input: { flex: 1, minHeight: minTouch, maxHeight: 120, borderWidth: StyleSheet.hairlineWidth },
  send: { width: minTouch, height: minTouch, borderRadius: minTouch / 2, alignItems: 'center', justifyContent: 'center' },
  disabled: { opacity: 0.4 },
  pressed: { opacity: 0.6 },
});
