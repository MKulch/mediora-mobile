// MM-7h5 (Л8): «Медіа · Файли · Посилання» розмови (з «Про розмову») — як панель «Файли» у вебі.
// Сегменти вгорі, пошук (через 400 мс з MM-7h8, лише остання відповідь — покоління), сторінки по 50 з before=next_before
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
import { getShared as cachedShared, putShared, threadEpoch } from '../messenger/threadCache';
import {
  fileMeta, groupByMonth, isVideoItem, linkRows, mediaPlan, mergeShared, parseShared, toAttachment, type SharedFile, type SharedKind, type SharedLink,
} from '../messenger/sharedCore';
import { useTheme } from '../theme/ThemeProvider';
import { minTouch } from '../theme/tokens';
import { AppText } from '../ui/AppText';
import { Button } from '../ui/Button';
import { Screen } from '../ui/Screen';
import { useKeyboardInset } from '../ui/useKeyboardInset';
import { FileBadge } from './FileBadge';
import { PhotoViewer } from './PhotoViewer';

// MM-7h8 (Л3): пам'ять пар «вкладка + запит» (лише поки екран відкрито), тихе оновлення, пошук від 2 знаків,
// «Посилання» по 30, догрузка лише після прокрутки людиною, час відповіді — у консоль Metro (лише __DEV__).
// MM-8c (Л6): пари живуть між відкриттями — у пам'яті threadCache (до 20, чиститься на виході), ключ з розмовою.
const PAUSE = 400;
const LIMIT = 50;
const LINKS_LIMIT = 30;
const MIN_QUERY = 2;
const limitFor = (k: SharedKind) => (k === 'links' ? LINKS_LIMIT : LIMIT);
const pairKey = (cid: number | null, k: SharedKind, query: string) => `${cid ?? 0}\n${k}\n${query}`;
const TABS: { key: SharedKind; label: string }[] = [
  { key: 'media', label: 'Медіа' }, { key: 'files', label: 'Файли' }, { key: 'links', label: 'Посилання' },
];
const EMPTY: Record<SharedKind, string> = {
  media: 'Фото й відео тут ще немає.', files: 'Файлів тут ще немає.', links: 'Посилань тут ще немає.',
};

type Ready = { status: 'ready'; kind: SharedKind; key: string; items: (SharedFile | SharedLink)[]; nextBefore: number | null; hasMore: boolean };
type Data = { status: 'loading' } | { status: 'error'; text: string } | Ready;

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
  // MM-9h (Л11): поле пошуку зверху — кінець списку над клавіатурою (низ контейнера = клавіатура), список ховає її при прокрутці.
  const kb = useKeyboardInset();
  const kbPad = kb > 0 ? { paddingBottom: kb } : null;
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
  const [busy, setBusy] = useState(false);
  const gen = useRef(0);
  const loadingMore = useRef(false);
  const firstPending = useRef(false);
  const scrolled = useRef(false);
  const missed = useRef(false);
  // MM-8c (Л2): замір «від loadFirst до першого кадру зі сторінкою».
  const shown = useRef<{ t: number; cached: boolean; key: string } | null>(null);
  // Запит з 1 знака не шлеться — показується повний список вкладки.
  const eff = query.length >= MIN_QUERY ? query : '';
  const curKey = pairKey(conversationId, kind, eff);

  useEffect(() => {
    const h = setTimeout(() => setQuery(q.trim()), PAUSE);
    return () => clearTimeout(h);
  }, [q]);

  useEffect(() => {
    if (note === null) return undefined;
    const h = setTimeout(() => setNote(null), 3000);
    return () => clearTimeout(h);
  }, [note]);

  // Один запит /shared; у режимі розробки — рядок у консоль Metro: довжина запиту, без тексту й даних (правило 400).
  const fetchPage = useCallback((cid: number, k: SharedKind, qq: string, before: number | null) => {
    const t0 = Date.now();
    return session.authed((t) => getShared(t, cid, k, { q: qq, before, limit: limitFor(k) })).then((raw) => {
      const page = parseShared(k, raw);
      if (__DEV__) console.log(`[shared] ${k} q=${qq.length} before=${before === null ? 'ні' : 'так'} ${page ? page.items.length : 0} елементів ${Date.now() - t0} мс`);
      return page;
    }, (e: unknown) => {
      if (__DEV__) console.log(`[shared] ${k} q=${qq.length} before=${before === null ? 'ні' : 'так'} помилка ${Date.now() - t0} мс`);
      throw e;
    });
  }, [session]);

  // Відповідь, що прийшла після виходу (clearThreads), у пам'ять не йде.
  const remember = (r: Ready, ep: number) => { if (ep === threadEpoch()) putShared(r.key, r); };

  // Зміна вкладки чи запиту: є в пам'яті — показ одразу й тихе оновлення; немає — лишається список тієї самої вкладки
  // з тонким індикатором, повноекранне колесо — лише коли показати нічого. Нове покоління відкидає старі відповіді.
  const loadFirst = useCallback(() => {
    if (conversationId === null) return;
    const my = ++gen.current;
    const k = kind;
    const key = pairKey(conversationId, k, eff);
    const hit = cachedShared<Ready>(key);
    const ep = threadEpoch();
    shown.current = { t: Date.now(), cached: !!hit, key };
    loadingMore.current = false;
    firstPending.current = true;
    scrolled.current = false;
    missed.current = false;
    setMore(false);
    setData((d) => hit ?? (d.status === 'ready' && d.kind === k ? d : { status: 'loading' }));
    setBusy(!hit);
    fetchPage(conversationId, k, eff, null).then((page) => {
      if (my !== gen.current) return;
      if (!page) {
        if (!hit) setData({ status: 'error', text: 'Не вдалося завантажити.' });
        return;
      }
      const next: Ready = { status: 'ready', kind: k, key, items: page.items, nextBefore: page.nextBefore, hasMore: page.hasMore };
      remember(next, ep);
      setData(next);
    }, (e: unknown) => {
      if (my === gen.current && !hit) setData({ status: 'error', text: failText(e) });
    }).finally(() => {
      if (my !== gen.current) return;
      firstPending.current = false;
      setBusy(false);
    });
  }, [fetchPage, conversationId, kind, eff]);

  useEffect(() => { loadFirst(); }, [loadFirst]);

  const loadMore = () => {
    if (conversationId === null || data.status !== 'ready' || data.kind !== kind || data.key !== curKey || !data.hasMore
      || data.nextBefore === null || loadingMore.current || firstPending.current) return;
    // Як у вебі: наступна сторінка — лише після прокрутки людиною.
    if (!scrolled.current) { missed.current = true; return; }
    const my = gen.current;
    const own = data.kind;
    const ownKey = data.key;
    const ep = threadEpoch();
    loadingMore.current = true;
    setMore(true);
    fetchPage(conversationId, own, eff, data.nextBefore).then((page) => {
      if (my !== gen.current || !page) return;
      const cur = cachedShared<Ready>(ownKey);
      if (cur) remember({ ...cur, items: mergeShared(cur.items, page.items), nextBefore: page.nextBefore, hasMore: page.hasMore }, ep);
      // MM-7h7 (Л2): догрузка дописує лише до сторінки свого kind; MM-7h8 — і своєї пари «вкладка + запит».
      setData((d) => (d.status === 'ready' && d.kind === own && d.key === ownKey
        ? { ...d, items: mergeShared(d.items, page.items), nextBefore: page.nextBefore, hasMore: page.hasMore }
        : d));
    }, () => {}).finally(() => {
      if (my !== gen.current) return;
      loadingMore.current = false;
      setMore(false);
    });
  };

  // Перша прокрутка людиною; кінець списку, досягнутий без прокрутки, догружається з нею.
  const onDrag = () => {
    if (scrolled.current) return;
    scrolled.current = true;
    if (missed.current) { missed.current = false; loadMore(); }
  };

  const side = theme.space.md;
  const gap = theme.space.xs;
  const tile = Math.floor((width - side * 2 - gap * 2) / 3);
  // MM-7h7 (Л2): після перемикання вкладки перший рендер ще має сторінку старого kind — її не малюємо (Render Error
  // на «Посиланнях»), поки ефект не поставив loading; показуємо завантаження.
  // MM-7h8: пара в пам'яті показується з першого ж рендеру після перемикання (без колеса).
  const view: Data = (data.status === 'ready' && data.key === curKey ? null : cachedShared<Ready>(curKey)) ?? data;
  const stale = view.status === 'ready' && view.kind !== kind;
  const items = view.status === 'ready' && !stale ? view.items : [];
  const shownKey = view.status === 'ready' && !stale ? view.key : null;
  useEffect(() => {
    const s = shown.current;
    if (!s || shownKey !== s.key) return;
    shown.current = null;
    if (__DEV__) {
      const k = kind;
      requestAnimationFrame(() => {
        if (__DEV__) console.log(`[shared] ${k} на екрані ${Date.now() - s.t} мс (${s.cached ? "з пам'яті" : 'з мережі'})`);
      });
    }
  }, [shownKey, kind]);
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
  const links = useMemo(() => {
    if (kind !== 'links') return [];
    const t0 = Date.now();
    const out = linkRows(items as SharedLink[]);
    if (__DEV__) console.log(`[shared] links розбір ${out.length} ${Date.now() - t0} мс`);
    return out;
  }, [kind, items]);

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
  if (view.status === 'loading' || stale) {
    body = <ActivityIndicator size="large" color={c.accent} accessibilityLabel="Завантаження…" />;
  } else if (view.status === 'error') {
    body = (
      <View style={{ gap: theme.space.md }}>
        <AppText variant="body" color="danger" accessibilityLiveRegion="polite">{view.text}</AppText>
        <Button label="Спробувати ще" variant="secondary" onPress={loadFirst} />
      </View>
    );
  } else if (items.length === 0 || (kind === 'links' && links.length === 0 && !view.hasMore)) {
    body = <AppText variant="body" color="textMuted">{eff ? 'Нічого не знайдено.' : EMPTY[kind]}</AppText>;
  } else if (kind === 'media') {
    body = (
      <FlatList
        key="media"
        data={cells}
        numColumns={3}
        keyExtractor={(x) => x.key}
        columnWrapperStyle={{ gap }}
        contentContainerStyle={[{ gap }, kbPad]}
        keyboardDismissMode="on-drag"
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
        onScrollBeginDrag={onDrag}
        onEndReachedThreshold={0.5}
        ListFooterComponent={footer}
      />
    );
  } else if (kind === 'files') {
    body = (
      <FlatList
        key="files"
        data={items as SharedFile[]}
        contentContainerStyle={kbPad}
        keyboardDismissMode="on-drag"
        keyExtractor={(x) => String(x.id)}
        renderItem={({ item }) => <SharedFileRow f={item} meta={fileMeta(item, now)} onMessage={() => goMessage(cid, item.message_id)}
          onFail={() => setNote('Не вдалося відкрити файл.')} />}
        onEndReached={loadMore}
        onScrollBeginDrag={onDrag}
        onEndReachedThreshold={0.5}
        ListFooterComponent={footer}
      />
    );
  } else {
    body = (
      <FlatList
        key="links"
        data={links}
        contentContainerStyle={kbPad}
        keyboardDismissMode="on-drag"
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
        onScrollBeginDrag={onDrag}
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
        {busy && view.status === 'ready' && !stale ? <ActivityIndicator size="small" color={c.accent} accessibilityLabel="Завантаження…" /> : null}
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
