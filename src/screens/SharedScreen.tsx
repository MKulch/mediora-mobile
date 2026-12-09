// MM-7h5 (Л8): «Медіа · Файли · Посилання» розмови (з «Про розмову») — як панель «Файли» у вебі.
// Сегменти вгорі, пошук (через 300 мс, лише остання відповідь — покоління), сторінки по 50 з before=next_before
// (не дві одночасно), групи за місяцями, перехід до повідомлення. Дані — лише в пам'яті екрана (правило 400).
import Ionicons from '@expo/vector-icons/Ionicons';
import { Image } from 'expo-image';
import { router } from 'expo-router';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { ActivityIndicator, Alert, FlatList, Linking, Pressable, StyleSheet, TextInput, useWindowDimensions, View } from 'react-native';

import { ApiError } from '../api/http';
import { useSession } from '../auth/SessionProvider';
import { openAttachment, shareAttachment } from '../media/fileShare';
import { useMedioraImage } from '../media/useMedioraImage';
import { useVideoPoster } from '../media/videoPoster';
import { timeLabel } from '../messenger/messengerCore';
import { getShared } from '../messenger/messengerApi';
import { attachmentPath, fileKind } from '../messenger/richText';
import {
  fileMeta, groupByMonth, isVideoItem, linkRows, mediaPlan, mergeShared, parseShared, toAttachment, type SharedFile, type SharedKind, type SharedLink,
} from '../messenger/sharedCore';
import { useTheme } from '../theme/ThemeProvider';
import { minTouch } from '../theme/tokens';
import { AppText } from '../ui/AppText';
import { Button } from '../ui/Button';
import { Screen } from '../ui/Screen';
import { FileBadge } from './FileBadge';
import { PhotoViewer } from './PhotoViewer';

const PAUSE = 300;
const LIMIT = 50;
const TABS: { key: SharedKind; label: string }[] = [
  { key: 'media', label: 'Медіа' }, { key: 'files', label: 'Файли' }, { key: 'links', label: 'Посилання' },
];
const EMPTY: Record<SharedKind, string> = {
  media: 'Фото й відео тут ще немає.', files: 'Файлів тут ще немає.', links: 'Посилань тут ще немає.',
};

type Data = { status: 'loading' } | { status: 'error'; text: string }
  | { status: 'ready'; kind: SharedKind; items: (SharedFile | SharedLink)[]; nextBefore: number | null; hasMore: boolean };

// Клітинка сітки: заголовок місяця (на всю ширину, дві порожні поруч), картинка чи відео або порожнє доповнення рядка.
// MM-7h6: індекс у переглядачі — з mediaPlan за id (непрогравне відео в переглядач не йде і індексів не зсуває).
type Cell = { key: string; kind: 'head'; label: string } | { key: string; kind: 'pad' } | { key: string; kind: 'img'; f: SharedFile };

const failText = (e: unknown): string => {
  if (e instanceof ApiError && e.message !== e.code) return e.message;
  if (e instanceof ApiError && e.code === 'network') return "Немає зв'язку.";
  return 'Не вдалося завантажити.';
};

const goMessage = (cid: number, messageId: number) => router.push('/chat/' + cid + '?m=' + messageId);

export function SharedScreen({ conversationId, initial }: { conversationId: number | null; initial: SharedKind }) {
  const theme = useTheme();
  const c = theme.colors;
  const { session } = useSession();
  const { width } = useWindowDimensions();
  const [kind, setKind] = useState<SharedKind>(initial);
  const [q, setQ] = useState('');
  const [query, setQuery] = useState('');
  const [data, setData] = useState<Data>({ status: 'loading' });
  const [more, setMore] = useState(false);
  const [viewer, setViewer] = useState<number | null>(null);
  const [note, setNote] = useState<string | null>(null);
  const gen = useRef(0);
  const loadingMore = useRef(false);

  useEffect(() => {
    const h = setTimeout(() => setQuery(q.trim()), PAUSE);
    return () => clearTimeout(h);
  }, [q]);

  useEffect(() => {
    if (note === null) return undefined;
    const h = setTimeout(() => setNote(null), 3000);
    return () => clearTimeout(h);
  }, [note]);

  // Зміна вкладки чи запиту — з нуля; нове покоління відкидає всі старі відповіді (і догрузку).
  const loadFirst = useCallback(() => {
    if (conversationId === null) return;
    const my = ++gen.current;
    loadingMore.current = false;
    setMore(false);
    setData({ status: 'loading' });
    session.authed((t) => getShared(t, conversationId, kind, { q: query, limit: LIMIT })).then((raw) => {
      if (my !== gen.current) return;
      const page = parseShared(kind, raw);
      setData(page ? { status: 'ready', kind, items: page.items, nextBefore: page.nextBefore, hasMore: page.hasMore }
        : { status: 'error', text: 'Не вдалося завантажити.' });
    }, (e: unknown) => { if (my === gen.current) setData({ status: 'error', text: failText(e) }); });
  }, [session, conversationId, kind, query]);

  useEffect(() => { loadFirst(); }, [loadFirst]);

  const loadMore = () => {
    if (conversationId === null || data.status !== 'ready' || data.kind !== kind || !data.hasMore || data.nextBefore === null
      || loadingMore.current) return;
    const my = gen.current;
    const own = data.kind;
    loadingMore.current = true;
    setMore(true);
    const before = data.nextBefore;
    session.authed((t) => getShared(t, conversationId, own, { q: query, before, limit: LIMIT })).then((raw) => {
      if (my !== gen.current) return;
      const page = parseShared(own, raw);
      // MM-7h7 (Л2): догрузка дописує лише до сторінки свого kind.
      setData((d) => (d.status === 'ready' && d.kind === own && page
        ? { status: 'ready', kind: own, items: mergeShared(d.items, page.items), nextBefore: page.nextBefore, hasMore: page.hasMore }
        : d));
    }, () => {}).finally(() => {
      if (my !== gen.current) return;
      loadingMore.current = false;
      setMore(false);
    });
  };

  const side = theme.space.md;
  const gap = theme.space.xs;
  const tile = Math.floor((width - side * 2 - gap * 2) / 3);
  // MM-7h7 (Л2): після перемикання вкладки перший рендер ще має сторінку старого kind — її не малюємо (Render Error
  // на «Посиланнях»), поки ефект не поставив loading; показуємо завантаження.
  const stale = data.status === 'ready' && data.kind !== kind;
  const items = data.status === 'ready' && !stale ? data.items : [];
  const plan = useMemo(() => mediaPlan(kind === 'media' ? (items as SharedFile[]) : []), [kind, items]);
  const cells = useMemo(() => {
    if (kind !== 'media') return [];
    const out: Cell[] = [];
    for (const g of groupByMonth(items as SharedFile[])) {
      out.push({ key: 'h' + g.key, kind: 'head', label: g.label }, { key: 'h1' + g.key, kind: 'pad' }, { key: 'h2' + g.key, kind: 'pad' });
      for (const f of g.items) out.push({ key: 'f' + f.id, kind: 'img', f });
      for (let i = g.items.length % 3; i > 0 && i < 3; i++) out.push({ key: 'p' + i + g.key, kind: 'pad' });
    }
    return out;
  }, [kind, items]);
  const links = useMemo(() => (kind === 'links' ? linkRows(items as SharedLink[]) : []), [kind, items]);

  if (conversationId === null) {
    return (
      <Screen insets="bottom">
        <View style={styles.center}><AppText variant="body">Розмова недоступна.</AppText></View>
      </Screen>
    );
  }
  const cid = conversationId;
  const now = new Date();
  const footer = more ? <ActivityIndicator color={c.accent} accessibilityLabel="Завантаження…" /> : undefined;

  let body;
  if (data.status === 'loading' || stale) {
    body = <ActivityIndicator size="large" color={c.accent} accessibilityLabel="Завантаження…" />;
  } else if (data.status === 'error') {
    body = (
      <View style={{ gap: theme.space.md }}>
        <AppText variant="body" color="danger" accessibilityLiveRegion="polite">{data.text}</AppText>
        <Button label="Спробувати ще" variant="secondary" onPress={loadFirst} />
      </View>
    );
  } else if (items.length === 0 || (kind === 'links' && links.length === 0 && !data.hasMore)) {
    body = <AppText variant="body" color="textMuted">{query ? 'Нічого не знайдено.' : EMPTY[kind]}</AppText>;
  } else if (kind === 'media') {
    body = (
      <FlatList
        key="media"
        data={cells}
        numColumns={3}
        keyExtractor={(x) => x.key}
        columnWrapperStyle={{ gap }}
        contentContainerStyle={{ gap }}
        renderItem={({ item }) => {
          if (item.kind === 'head') {
            return <AppText variant="label" color="textMuted" accessibilityRole="header" style={{ width: width - side * 2 - gap * 2, paddingTop: theme.space.sm }}>{item.label}</AppText>;
          }
          if (item.kind === 'pad') return <View style={{ width: 0 }} />;
          const at = plan.at.get(item.f.id);
          return <MediaTile f={item.f} size={tile} onView={at === undefined ? undefined : () => setViewer(at)}
            onMessage={() => goMessage(cid, item.f.message_id)} onFail={() => setNote('Не вдалося відкрити файл.')} />;
        }}
        onEndReached={loadMore}
        onEndReachedThreshold={0.5}
        ListFooterComponent={footer}
      />
    );
  } else if (kind === 'files') {
    body = (
      <FlatList
        key="files"
        data={items as SharedFile[]}
        keyExtractor={(x) => String(x.id)}
        renderItem={({ item }) => <SharedFileRow f={item} meta={fileMeta(item, now)} onMessage={() => goMessage(cid, item.message_id)}
          onFail={() => setNote('Не вдалося відкрити файл.')} />}
        onEndReached={loadMore}
        onEndReachedThreshold={0.5}
        ListFooterComponent={footer}
      />
    );
  } else {
    body = (
      <FlatList
        key="links"
        data={links}
        keyExtractor={(x) => x.key}
        renderItem={({ item }) => (
          <View style={[styles.row, { gap: theme.space.sm }]}>
            <Pressable accessibilityRole="link" accessibilityLabel={item.text} onPress={() => { Linking.openURL(item.href).catch(() => {}); }}
              style={({ pressed }) => [styles.row, styles.fill, styles.touch, { gap: theme.space.md, paddingVertical: theme.space.xs },
                pressed ? styles.pressed : null]}>
              <Ionicons name="link-outline" size={24} color={c.textMuted} />
              <View style={styles.fill}>
                <AppText variant="body" color="accentText" numberOfLines={2}>{item.text}</AppText>
                <AppText variant="caption" color="textMuted" numberOfLines={1}>
                  {[item.msg.author.name ?? '', timeLabel(item.msg.created_at, now)].filter((x) => x !== '').join(' · ')}
                </AppText>
              </View>
            </Pressable>
            <ToMessage onPress={() => goMessage(cid, item.msg.id)} />
          </View>
        )}
        onEndReached={loadMore}
        onEndReachedThreshold={0.5}
        ListFooterComponent={footer}
      />
    );
  }

  return (
    <Screen insets="bottom">
      <View style={[styles.fill, { paddingHorizontal: side, paddingTop: theme.space.md, gap: theme.space.md }]}>
        <View style={[styles.row, { gap: theme.space.xs }]} accessibilityRole="tablist">
          {TABS.map((x) => {
            const on = x.key === kind;
            return (
              <Pressable key={x.key} accessibilityRole="tab" accessibilityState={{ selected: on }} accessibilityLabel={x.label}
                onPress={() => { if (!on) { setViewer(null); setKind(x.key); } }}
                style={({ pressed }) => [styles.fill, styles.touch, styles.seg, {
                  borderRadius: theme.radius.lg, backgroundColor: on ? c.accent : c.surface, borderColor: on ? c.accent : c.border,
                }, pressed ? styles.pressed : null]}>
                <AppText variant="label" color={on ? 'onAccent' : 'text'} numberOfLines={1}>{x.label}</AppText>
              </Pressable>
            );
          })}
        </View>
        <TextInput
          value={q}
          onChangeText={setQ}
          maxLength={100}
          autoCorrect={false}
          placeholder={kind === 'links' ? 'Пошук у посиланнях' : 'Пошук за назвою файлу'}
          placeholderTextColor={c.textMuted}
          accessibilityLabel={kind === 'links' ? 'Пошук у посиланнях' : 'Пошук за назвою файлу'}
          style={[styles.input, {
            backgroundColor: c.surface, borderColor: c.fieldBorder, borderRadius: theme.radius.lg,
            paddingHorizontal: theme.space.md, paddingVertical: theme.space.sm, color: c.text,
            fontSize: theme.type.body.fontSize,
          }, theme.fontsLoaded ? { fontFamily: theme.type.body.fontFamily } : null]}
        />
        {note ? <AppText variant="caption" color="danger" accessibilityLiveRegion="polite">{note}</AppText> : null}
        <View style={styles.fill}>{body}</View>
      </View>
      {viewer !== null && plan.viewer.length > 0 ? (
        <PhotoViewer photos={plan.viewer} index={Math.min(Math.max(viewer, 0), plan.viewer.length - 1)} onClose={() => setViewer(null)} />
      ) : null}
    </Screen>
  );
}

function ToMessage({ onPress }: { onPress(): void }) {
  const theme = useTheme();
  return (
    <Pressable accessibilityRole="button" accessibilityLabel="До повідомлення" onPress={onPress} hitSlop={theme.space.xs}
      style={({ pressed }) => [styles.touch, styles.square, pressed ? styles.pressed : null]}>
      <Ionicons name="chatbubble-outline" size={22} color={theme.colors.accentText} />
    </Pressable>
  );
}

// Мініатюра — оригінал через useMedioraImage (Bearer лише Медіорі; зменшених копій сервер ще не має).
// MM-7h6 (Л3): відео — кадр-заставка (useVideoPoster, лише posterEligible) з «play», як VideoTile у розмові; inline=1 — лише картинкам.
// onView немає (відео, яке телефон не програє) — тап відкриває файл системним застосунком, як рядок у «Файлах».
function MediaTile({ f, size, onView, onMessage, onFail }: { f: SharedFile; size: number; onView?: () => void; onMessage(): void; onFail(): void }) {
  const theme = useTheme();
  const c = theme.colors;
  const video = isVideoItem(f);
  const src = useMedioraImage(video ? null : attachmentPath(f.id, true));
  const file = useMedioraImage(attachmentPath(f.id, false));
  const poster = useVideoPoster(toAttachment(f), video ? file : null);
  const going = useRef(false);
  const name = f.original_filename || 'Файл без назви';
  const onPress = onView ?? (() => {
    if (going.current || !file) return;
    going.current = true;
    void openAttachment(file, toAttachment(f)).then((r) => { going.current = false; if (r === 'failed') onFail(); });
  });
  const menu = () => Alert.alert(name, undefined, [
    { text: 'До повідомлення', onPress: onMessage },
    { text: 'Поділитись', onPress: () => { if (file) void shareAttachment(file, toAttachment(f)).then((r) => { if (r === 'failed') onFail(); }); } },
    { text: 'Скасувати', style: 'cancel' },
  ]);
  return (
    <Pressable accessibilityRole={video ? 'button' : 'imagebutton'} accessibilityLabel={video ? `Відео: ${name}` : name} onPress={onPress}
      onLongPress={menu} delayLongPress={350}
      style={({ pressed }) => [{ width: size, height: size, backgroundColor: c.surface, borderRadius: theme.radius.sm }, styles.clip,
        pressed ? styles.pressed : null]}>
      {!video && src ? (
        <Image source={{ uri: src.uri, headers: src.headers }} cachePolicy="disk" recyclingKey={String(f.id)} contentFit="cover"
          style={{ width: size, height: size }} />
      ) : null}
      {video && poster ? <Image source={poster} contentFit="cover" style={StyleSheet.absoluteFill} /> : null}
      {video ? (
        <View style={styles.play}>
          {poster ? (
            <View style={[styles.disc, { backgroundColor: c.scrim }]}>
              <Ionicons name="play-circle" size={48} color={c.onAccent} />
            </View>
          ) : <Ionicons name="play-circle" size={48} color={c.accentText} />}
        </View>
      ) : null}
    </Pressable>
  );
}

function SharedFileRow({ f, meta, onMessage, onFail }: { f: SharedFile; meta: string; onMessage(): void; onFail(): void }) {
  const theme = useTheme();
  const c = theme.colors;
  const src = useMedioraImage(attachmentPath(f.id, false));
  const going = useRef(false);
  const [busy, setBusy] = useState(false);
  const k = fileKind(f);
  const name = f.original_filename || 'Файл без назви';
  const open = () => {
    if (going.current || !src) return;
    going.current = true;
    setBusy(true);
    void openAttachment(src, toAttachment(f)).then((r) => {
      going.current = false;
      setBusy(false);
      if (r === 'failed') onFail();
    });
  };
  return (
    <View style={[styles.row, { gap: theme.space.sm }]}>
      <Pressable accessibilityRole="button" accessibilityLabel={`Файл${k.name ? ` ${k.name}` : ''}: ${name}, ${meta}`} accessibilityHint="Відкрити"
        accessibilityState={{ busy }} onPress={open}
        style={({ pressed }) => [styles.row, styles.fill, styles.touch, { gap: theme.space.md, paddingVertical: theme.space.xs },
          pressed ? styles.pressed : null]}>
        {busy ? <View style={styles.badge}><ActivityIndicator color={c.accent} /></View> : <FileBadge kind={k.kind} label={k.label} />}
        <View style={styles.fill}>
          <AppText variant="body" numberOfLines={1} ellipsizeMode="middle">{name}</AppText>
          <AppText variant="caption" color="textMuted" numberOfLines={1}>{meta}</AppText>
        </View>
      </Pressable>
      <ToMessage onPress={onMessage} />
    </View>
  );
}

const styles = StyleSheet.create({
  fill: { flex: 1 },
  center: { flex: 1, alignItems: 'center', justifyContent: 'center' },
  row: { flexDirection: 'row', alignItems: 'center' },
  touch: { minHeight: minTouch, justifyContent: 'center' },
  square: { minWidth: minTouch, alignItems: 'center' },
  seg: { alignItems: 'center', borderWidth: StyleSheet.hairlineWidth },
  input: { minHeight: minTouch, borderWidth: StyleSheet.hairlineWidth },
  badge: { width: 36, height: 36, alignItems: 'center', justifyContent: 'center' },
  clip: { overflow: 'hidden' },
  play: { position: 'absolute', top: 0, right: 0, bottom: 0, left: 0, alignItems: 'center', justifyContent: 'center' },
  disc: { borderRadius: 999 },
  pressed: { opacity: 0.6 },
});
