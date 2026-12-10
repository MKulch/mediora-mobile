// MM-7f (Л1): бульбашка повідомлення винесена з ChatScreen.tsx без зміни поведінки (екран розрісся понад ~520 рядків).
// MM-7b (Л7): бульбашки, дні, «Нові повідомлення», цитати, реакції, файли (показ), згадки іменами.
// MM-7f (Л9): відео — плитка в бульбашці, тап — перегляд (сторінки — фото й відео в їх порядку).
// MM-7f (Л5): у групі під повідомленням — мініаватари тих, хто дочитав до нього; тап — список «Прочитали».
import Ionicons from '@expo/vector-icons/Ionicons';
import { useMemo, useRef, useState } from 'react';
import { Image } from 'expo-image';
import { ActivityIndicator, Linking, Platform, Pressable, ScrollView, StyleSheet, Text, useWindowDimensions, View, type ViewStyle } from 'react-native';

import { useAttachmentPath } from '../media/attachmentPathContext';
import { openAttachment, shareAttachment } from '../media/fileShare';
import { useMedioraImage } from '../media/useMedioraImage';
import { useVideoPoster } from '../media/videoPoster';
import { headsLabel, viewedLabel, type Reader } from '../messenger/liveCore';
import { fileKind, isInlineImage, isPlayableVideo, richBody, safeHref, type RichBlock } from '../messenger/richText';
import {
  clockLabel, fileSize, messageLabel, renderBody, type Attachment, type Message, type ThreadItem,
} from '../messenger/threadCore';
import { useTheme } from '../theme/ThemeProvider';
import { codeFont, minTouch } from '../theme/tokens';
import { AppText } from '../ui/AppText';
import { Avatar } from '../ui/Avatar';
import { FileBadge } from './FileBadge';
import { PhotoViewer } from './PhotoViewer';

export const HIDDEN = { accessible: false, accessibilityElementsHidden: true, importantForAccessibility: 'no-hide-descendants' } as const;
// MM-7c2 (Л6): колонка аватара автора в нитці.
const AVATAR = 28;
// MM-7f (Л5): мініаватари читачів.
const HEAD = 16;
// MM-7h (Л12): пігулка реакції — зона натискання ≥ 48 за висотою (рядок caption 18 + відступи).
const PILL_SLOP = Math.ceil((minTouch - 18) / 2);
// MM-7e (Л3, Л4): посилання відкриваються лише http(s); код — системним моноширинним.
const CODE_FONT = codeFont(Platform.OS);
const openLink = (href: string) => {
  const url = safeHref(href);
  if (url) Linking.openURL(url).catch(() => {});
};

// MM-7h9 (Л4): viewed — режим count у групі: скільки анонімних читачів дочитали сюди (viewedLabel, без імен і тапу).
export function Item({ item, directKey, receipt, heads, viewed, onHeads, onLongPress, onReact, onReactors, highlight, onQuote }: {
  item: ThreadItem; directKey: number | null; receipt: string | null; heads?: Reader[]; viewed?: number; onHeads?(messageId: number): void;
  onLongPress?(m: Message): void; onReact?(m: Message, glyph: string): void; highlight?: boolean; onQuote?(id: number): void;
  onReactors?(m: Message, glyph: string): void;
}) {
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
      colorKey={directKey ?? m.author.user_id} receipt={receipt} heads={heads} viewed={viewed} onHeads={onHeads}
      onLongPress={onLongPress} onReact={onReact} onReactors={onReactors} highlight={highlight} onQuote={onQuote} />
  );
}

// MM-7c2 (Л6): серія — щільно; час — в останньої (змінене — завжди); аватар — біля останньої вхідної.
// MM-7d (Л12): моє останнє в особистій — ✓ «Надіслано» / ✓✓ «Прочитано» в мітці часу.
// MM-7h (Л12): довге натискання (бульбашка, фото, відео, файл, посилання) — аркуш дій; тап по пігулці — своя реакція.
// MM-7h3 (Л8): highlight — тло рядка accentPressed з прозорістю (перехід до повідомлення); тап по цитаті — onQuote(id).
// MM-7h5 (Л5): довге натискання на пігулку реакції — onReactors (хто поставив); без нього — як було.
function Bubble({ m, showAuthor, first, last, colorKey, receipt, heads, viewed, onHeads, onLongPress, onReact, onReactors, highlight, onQuote }: {
  m: Message; showAuthor: boolean; first: boolean; last: boolean; colorKey: number | null; receipt?: string | null;
  heads?: Reader[]; viewed?: number; onHeads?(messageId: number): void; onLongPress?(m: Message): void; onReact?(m: Message, glyph: string): void;
  highlight?: boolean; onQuote?(id: number): void; onReactors?(m: Message, glyph: string): void;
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
  const videos = m.attachments.filter((f) => isPlayableVideo(f));
  const files = m.attachments.filter((f) => !photos.includes(f) && !videos.includes(f));
  const media = m.attachments.filter((f) => photos.includes(f) || videos.includes(f));
  const open = (f: Attachment) => setViewer(media.indexOf(f));
  const photoW = Math.min(240, Math.round(win.width * 0.8) - (mine ? 0 : AVATAR + theme.space.sm) - 2 * theme.space.md);
  const hold = onLongPress && !m.deleted ? () => onLongPress(m) : undefined;
  const quote = m.reply && onQuote ? m.reply : null;
  const actions = [
    ...(hold ? [{ name: 'actions', label: 'Дії з повідомленням' }] : []),
    ...(quote ? [{ name: 'quote', label: 'Перейти до повідомлення' }] : []),
    ...links.map((l, i) => ({ name: `link${i}`, label: `Відкрити посилання ${l.value}` })),
    ...photos.map((f, i) => ({ name: `photo${i}`, label: `Фото: ${f.original_filename || 'Файл без назви'}` })),
    ...videos.map((f, i) => ({ name: `video${i}`, label: `Відео: ${f.original_filename || 'Файл без назви'}` })),
  ];
  const edited = m.edited && !m.deleted;
  const stamp = `${edited ? 'змінено · ' : ''}${clockLabel(m.created_at)}`;
  const src = useMedioraImage(mine ? null : m.author.avatar_url);
  const side = mine ? 'Right' : 'Left';
  // Відступ під бульбашкою з боку автора — для імені, читачів і реакцій вхідних (колонка аватара + проміжок).
  const indent = mine ? null : { marginLeft: AVATAR + theme.space.sm };
  const tick = receipt === 'Прочитано' ? 'checkmark-done' : receipt === 'Надіслано' ? 'checkmark' : null;
  return (
    <View style={{ alignItems: mine ? 'flex-end' : 'flex-start', marginTop: first ? theme.space.sm : 2, gap: theme.space.xs }}>
      {highlight ? (
        <View pointerEvents="none" style={[StyleSheet.absoluteFill, styles.glow, { backgroundColor: c.accentPressed, borderRadius: theme.radius.sm }]} {...HIDDEN} />
      ) : null}
      {showAuthor ? <AppText variant="caption" color="accentText" style={indent} {...HIDDEN}>{m.author.name ?? 'Невідомий'}</AppText> : null}
      <View style={[styles.row, styles.bubbleRow, { alignItems: 'flex-end', gap: theme.space.sm }]}>
      {mine ? null : last ? (
        <View {...HIDDEN}>
          <Avatar size={AVATAR} name={m.author.name ?? '?'} pictureUrl={src?.uri ?? null} headers={src?.headers} colorKey={colorKey} />
        </View>
      ) : <View style={{ width: AVATAR }} {...HIDDEN} />}
      <Pressable
        accessible
        onLongPress={hold}
        delayLongPress={350}
        accessibilityLabel={tick ? `${messageLabel(m)}. ${receipt}` : messageLabel(m)}
        accessibilityActions={actions.length ? actions : undefined}
        onAccessibilityAction={actions.length ? (e) => {
          const name = e.nativeEvent.actionName;
          if (name === 'actions') { hold?.(); return; }
          if (name === 'quote') { if (quote) onQuote?.(quote.id); return; }
          if (name.startsWith('link')) { const l = links[Number(name.slice(4))]; if (l) openLink(l.href); }
          if (name.startsWith('photo') && photos[Number(name.slice(5))]) open(photos[Number(name.slice(5))]);
          if (name.startsWith('video') && videos[Number(name.slice(5))]) open(videos[Number(name.slice(5))]);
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
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={`Відповідь на ${m.reply.author ?? 'Невідомий'}${m.reply.text ? `: ${m.reply.text}` : ''}`}
            accessibilityHint="Перейти до повідомлення"
            onPress={quote ? () => onQuote?.(quote.id) : undefined}
            onLongPress={hold}
            delayLongPress={350}
            style={({ pressed }) => [{ backgroundColor: mine ? c.accentPressed : c.surface, borderRadius: theme.radius.sm, padding: theme.space.sm },
              pressed && quote ? styles.dim : null]}
          >
            <AppText variant="caption" color={mine ? 'onAccent' : 'accentText'}>{m.reply.author ?? 'Невідомий'}</AppText>
            {m.reply.text ? <AppText variant="caption" color={fg} numberOfLines={2}>{m.reply.text}</AppText> : null}
          </Pressable>
        ) : null}
        {m.deleted ? (
          <AppText variant="body" color={muted} {...HIDDEN}>Повідомлення видалено</AppText>
        ) : null}
        {photos.map((f) => (
          <Photo key={f.id} f={f} mine={mine} width={photoW} onPress={() => open(f)} onLongPress={hold}
            onFail={() => setFailed((x) => (x.includes(f.id) ? x : [...x, f.id]))} />
        ))}
        {videos.map((f) => <VideoTile key={f.id} f={f} mine={mine} width={photoW} onPress={() => open(f)} onLongPress={hold} />)}
        {m.deleted ? null : blocks.map((b, i) => <RichView key={i} b={b} mine={mine} onLongPress={hold} />)}
        {files.map((f) => <FileRow key={f.id} f={f} mine={mine} onLongPress={hold} />)}
        {(last || edited) && tick ? (
          <View style={[styles.row, styles.stamp, { gap: theme.space.xs }]} {...HIDDEN}>
            <AppText variant="caption" color={muted}>{stamp}</AppText>
            <Ionicons name={tick} size={theme.type.caption.fontSize} color={c.onAccent} />
          </View>
        ) : last || edited ? <AppText variant="caption" color={muted} style={styles.stamp} {...HIDDEN}>{stamp}</AppText> : null}
      </Pressable>
      </View>
      {/* MM-7h8 (Л4): один рядок під бульбашкою — реакції біля неї, «прочитали» справа (як «переглянуто» в Messenger). */}
      {m.reactions.length > 0 || (heads && heads.length > 0) || (viewed ?? 0) > 0 ? (
        <View style={[styles.under, indent, { gap: theme.space.sm }, mine ? styles.underMine : styles.stretch]}>
      {m.reactions.length > 0 ? (
        <View style={[styles.wrap, styles.shrink, { gap: theme.space.xs, justifyContent: mine ? 'flex-end' : 'flex-start' }]}>
          {m.reactions.map((r) => (
            <Pressable
              key={r.glyph}
              accessibilityRole="button"
              accessibilityLabel={`${r.glyph} ${r.count}`}
              accessibilityHint={(r.mine ? 'Прибрати реакцію' : 'Поставити реакцію') + (onReactors ? '. Довге натискання — хто поставив' : '')}
              disabled={!onReact || m.deleted}
              hitSlop={{ top: PILL_SLOP, bottom: PILL_SLOP }}
              onPress={() => onReact?.(m, r.glyph)}
              onLongPress={onReactors ? () => onReactors(m, r.glyph) : undefined}
              style={({ pressed }) => [styles.pill, styles.reaction, {
                backgroundColor: c.surface, borderColor: r.mine ? c.accent : c.border, paddingHorizontal: theme.space.sm,
              }, pressed ? styles.pressed : null]}
            >
              <AppText variant="caption" {...HIDDEN}>{`${r.glyph} ${r.count}`}</AppText>
            </Pressable>
          ))}
        </View>
      ) : null}
          {heads && heads.length > 0 && onHeads ? <Heads heads={heads} style={styles.push} onPress={() => onHeads(m.id)} /> : null}
          {viewed !== undefined && viewed > 0 ? <Viewed n={viewed} style={styles.push} /> : null}
        </View>
      ) : null}
      {viewer !== null && media.length > 0 ? (
        <PhotoViewer photos={media} index={Math.min(Math.max(viewer, 0), media.length - 1)} onClose={() => setViewer(null)} />
      ) : null}
    </View>
  );
}

// MM-7f (Л5): до 3 мініаватарів (накладаються) і «+N»; зона натискання ≥ 48 — hitSlop.
function Heads({ heads, style, onPress }: { heads: Reader[]; style: ViewStyle | null; onPress(): void }) {
  const theme = useTheme();
  const shown = heads.slice(0, 3);
  const more = heads.length - shown.length;
  const slop = (minTouch - HEAD) / 2;
  return (
    <Pressable
      accessible
      accessibilityRole="button"
      accessibilityLabel={headsLabel(heads.map((h) => h.name), heads.length)}
      hitSlop={{ top: slop, bottom: slop, left: theme.space.sm, right: theme.space.sm }}
      onPress={onPress}
      style={({ pressed }) => [styles.row, style, { gap: theme.space.xs }, pressed ? styles.pressed : null]}
    >
      <View style={styles.row} {...HIDDEN}>
        {shown.map((h, i) => <HeadAvatar key={h.user_id} r={h} first={i === 0} />)}
      </View>
      {more > 0 ? <AppText variant="caption" color="textMuted" {...HIDDEN}>{`+${more}`}</AppText> : null}
    </Pressable>
  );
}

// MM-7h9 (Л4): режим count — ✓✓ і viewedLabel(n); без аватарів, тапу й аркуша.
function Viewed({ n, style }: { n: number; style: ViewStyle | null }) {
  const theme = useTheme();
  const label = viewedLabel(n);
  return (
    <View accessible accessibilityLabel={label} style={[styles.row, style, { gap: theme.space.xs }]}>
      <Ionicons name="checkmark-done" size={theme.type.caption.fontSize} color={theme.colors.textMuted} {...HIDDEN} />
      <AppText variant="caption" color="textMuted" {...HIDDEN}>{label}</AppText>
    </View>
  );
}

function HeadAvatar({ r, first }: { r: Reader; first: boolean }) {
  const src = useMedioraImage(r.avatar_url);
  return (
    <View style={first ? null : styles.overlap}>
      <Avatar size={HEAD} name={r.name} pictureUrl={src?.uri ?? null} headers={src?.headers} colorKey={r.user_id} />
    </View>
  );
}

// MM-7e (Л8): фото в бульбашці — 4 : 3 до завантаження, далі за пропорцією; висота ≤ 320.
// MM-7g2 (Л9): expo-image з дисковим кешем (повторний вхід — без нового завантаження).
function Photo({ f, mine, width, onPress, onLongPress, onFail }: {
  f: Attachment; mine: boolean; width: number; onPress(): void; onLongPress?(): void; onFail(): void;
}) {
  const theme = useTheme();
  const c = theme.colors;
  const src = useMedioraImage(useAttachmentPath()(f.id, true));
  const [ratio, setRatio] = useState(4 / 3);
  const size = { width, height: Math.min(320, Math.round(width / ratio)) };
  return (
    <Pressable onPress={onPress} onLongPress={onLongPress} delayLongPress={350} {...HIDDEN}
      style={({ pressed }) => [size, styles.clip, { backgroundColor: mine ? c.accentPressed : c.surface, borderRadius: theme.radius.sm },
        pressed ? styles.pressed : null]}>
      {src ? (
        <Image source={{ uri: src.uri, headers: src.headers }} cachePolicy="disk" recyclingKey={String(f.id)} contentFit="cover"
          transition={150} style={size} onError={onFail}
          onLoad={(e) => { const s = e.source; if (s && s.width > 0 && s.height > 0) setRatio(s.width / s.height); }} />
      ) : null}
    </Pressable>
  );
}

// MM-7f2 (Л5): рядок файлу — завантаження без inline, Bearer лише Медіорі; під час завантаження — індикатор,
// повторний тап ігнорується; помилка — підпис під рядком до наступного тапу.
// MM-7g2 (Л7): тап по рядку — відкрити файл; праворуч — окрема кнопка «Поділитись»; поки одна дія йде, друга не запускається.
function FileRow({ f, mine, onLongPress }: { f: Attachment; mine: boolean; onLongPress?(): void }) {
  const theme = useTheme();
  const c = theme.colors;
  const fg = mine ? 'onAccent' : 'text';
  const src = useMedioraImage(useAttachmentPath()(f.id, false));
  const going = useRef(false);
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState(false);
  const name = f.original_filename || 'Файл без назви';
  const size = fileSize(f.byte_size);
  // MM-7h (Л2): тип файлу — плиткою і в мітці для читача екрана.
  const k = fileKind(f);
  const run =(act: (from: NonNullable<typeof src>) => Promise<'ok' | 'failed'>) => {
    if (going.current || !src) return;
    going.current = true;
    setBusy(true);
    setFailed(false);
    act(src).then((r) => {
      going.current = false;
      setBusy(false);
      setFailed(r === 'failed');
    });
  };
  return (
    <View>
      <View style={[styles.row, { gap: theme.space.xs }]}>
        <Pressable
          accessible
          accessibilityRole="button"
          accessibilityLabel={`Файл${k.name ? ` ${k.name}` : ''}: ${name}${size ? `, ${size}` : ''}`}
          accessibilityHint="Відкрити"
          accessibilityState={{ busy }}
          onPress={() => run((from) => openAttachment(from, f))}
          onLongPress={onLongPress}
          delayLongPress={350}
          style={({ pressed }) => [styles.row, styles.shrink, { gap: theme.space.xs, minHeight: minTouch }, pressed ? styles.pressed : null]}
        >
          {busy ? (
            <View style={styles.badgeSlot}><ActivityIndicator size="small" color={c[fg]} /></View>
          ) : <FileBadge kind={k.kind} label={k.label} />}
          <AppText variant="caption" color={fg} numberOfLines={1} style={styles.shrink}>
            {`${name}${size ? ` · ${size}` : ''}`}
          </AppText>
        </Pressable>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={`Поділитись ${name}`}
          accessibilityState={{ busy }}
          onPress={() => run((from) => shareAttachment(from, f))}
          onLongPress={onLongPress}
          delayLongPress={350}
          style={({ pressed }) => [styles.share, pressed ? styles.pressed : null]}
        >
          <Ionicons name="share-outline" size={18} color={c[fg]} />
        </Pressable>
      </View>
      {failed ? (
        <AppText variant="caption" color={mine ? 'onAccent' : 'danger'}>Не вдалося завантажити файл. Спробуй ще раз.</AppText>
      ) : null}
    </View>
  );
}

// MM-7f (Л9): відео в бульбашці — плитка 240 × 135 (16 : 9), «play» посередині, назва · розмір знизу.
// MM-7g2 (Л8): є кадр-заставка — на всю плитку, «play» на напівпрозорому колі, назва · розмір на підкладці scrim.
function VideoTile({ f, mine, width, onPress, onLongPress }: { f: Attachment; mine: boolean; width: number; onPress(): void; onLongPress?(): void }) {
  const theme = useTheme();
  const c = theme.colors;
  const src = useMedioraImage(useAttachmentPath()(f.id, false));
  const poster = useVideoPoster(f, src);
  const name = f.original_filename || 'Файл без назви';
  const size = fileSize(f.byte_size);
  return (
    <Pressable
      accessible
      accessibilityRole="button"
      accessibilityLabel={`Відео: ${name}`}
      onPress={onPress}
      onLongPress={onLongPress}
      delayLongPress={350}
      style={({ pressed }) => [styles.video, {
        width, height: Math.round((width * 135) / 240), backgroundColor: mine ? c.accentPressed : c.surface,
        borderRadius: theme.radius.sm, padding: theme.space.sm,
      }, pressed ? styles.pressed : null]}
    >
      {poster ? <Image source={poster} contentFit="cover" style={[StyleSheet.absoluteFill, { borderRadius: theme.radius.sm }]} {...HIDDEN} /> : null}
      <View style={styles.videoPlay} {...HIDDEN}>
        {poster ? (
          <View style={[styles.playDisc, { backgroundColor: c.scrim }]}>
            <Ionicons name="play-circle" size={48} color={c.onAccent} />
          </View>
        ) : <Ionicons name="play-circle" size={48} color={mine ? c.onAccent : c.accentText} />}
      </View>
      {poster ? (
        <View style={[styles.videoCaption, { backgroundColor: c.scrim, borderRadius: theme.radius.sm, paddingHorizontal: theme.space.xs }]} {...HIDDEN}>
          <AppText variant="caption" color="onAccent" numberOfLines={1}>
            {`${name}${size ? ` · ${size}` : ''}`}
          </AppText>
        </View>
      ) : (
        <AppText variant="caption" color={mine ? 'onAccent' : 'text'} numberOfLines={1} {...HIDDEN}>
          {`${name}${size ? ` · ${size}` : ''}`}
        </AppText>
      )}
    </Pressable>
  );
}

// MM-7e (Л3): блок тексту — абзац (посилання, код у рядку), код блоком (прокрутка вбік), плашка «Переслано».
function RichView({ b, mine, onLongPress }: { b: RichBlock; mine: boolean; onLongPress?(): void }) {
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
        <Text key={i} onPress={() => openLink(p.href)} onLongPress={onLongPress}
          style={{ color: c[mine ? 'onAccent' : 'accentText'], textDecorationLine: 'underline' }}>{p.value}</Text>
      ) : p.type === 'inline' ? (
        <Text key={i} style={{ fontFamily: CODE_FONT, backgroundColor: codeBg }}>{p.value}</Text>
      ) : p.value))}
    </AppText>
  );
}

const styles = StyleSheet.create({
  centerRow: { alignItems: 'center' },
  textCenter: { textAlign: 'center' },
  row: { flexDirection: 'row', alignItems: 'center' },
  wrap: { flexDirection: 'row', flexWrap: 'wrap', maxWidth: '80%' },
  // MM-7h8 (Л4): рядок під бульбашкою; чуже — на всю ширину, «прочитали» притиснуто вправо по верху; моє — праворуч.
  under: { flexDirection: 'row', alignItems: 'flex-start' },
  stretch: { alignSelf: 'stretch' },
  underMine: { justifyContent: 'flex-end', maxWidth: '80%' },
  push: { marginLeft: 'auto' },
  shrink: { flexShrink: 1 },
  clip: { overflow: 'hidden' },
  line: { flex: 1, height: StyleSheet.hairlineWidth },
  pill: { borderRadius: 999, alignItems: 'center', justifyContent: 'center' },
  reaction: { borderWidth: StyleSheet.hairlineWidth },
  bubbleRow: { maxWidth: '80%' },
  stamp: { alignSelf: 'flex-end' },
  overlap: { marginLeft: -4 },
  video: { justifyContent: 'flex-end' },
  videoPlay: { position: 'absolute', top: 0, right: 0, bottom: 0, left: 0, alignItems: 'center', justifyContent: 'center' },
  playDisc: { borderRadius: 999 },
  videoCaption: { alignSelf: 'flex-start', maxWidth: '100%' },
  badgeSlot: { width: 36, height: 36, alignItems: 'center', justifyContent: 'center' },
  share: { minWidth: minTouch, minHeight: minTouch, alignItems: 'center', justifyContent: 'center' },
  pressed: { opacity: 0.6 },
  dim: { opacity: 0.7 },
  glow: { opacity: 0.25 },
});
