// MM-9b (Л5): показ документа опису завдання (RBlock з richDoc.ts) — власними Text / View, без WebView і HTML
// (артборд 3, блок «Опис»). Посилання — лише href спану (richDoc пропускає http(s) / mailto / tel) і посилання
// простого тексту (splitLinks); колір палітри — токени теми; код — моноширинний, без підсвічування.
// Картинка опису — маршрут файлів завдання через useMedioraImage (токен — лише Медіорі).
import { Fragment, useState } from 'react';
import { Image, Linking, Platform, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';

import { openAttachment } from '../media/fileShare';
import { useMedioraImage } from '../media/useMedioraImage';
import { splitLinks } from '../messenger/richText';
import { docSize, type RBlock, type RSpan } from '../tasks/richDoc';
import { workItemFileUrl } from '../tasks/tasksApi';
import { useTheme } from '../theme/ThemeProvider';
import { codeFont, minTouch, type ColorName, type TypeVariant } from '../theme/tokens';
import { AppText } from '../ui/AppText';

const COLLAPSED = 8;
const CODE_FONT = codeFont(Platform.OS);
const CELL_MIN = 96;
const CELL_W = 140;

const PALETTE_TOKENS: Record<string, ColorName> = {
  red: 'danger', pink: 'danger', orange: 'warning', yellow: 'warning', brown: 'warning', green: 'success',
  blue: 'accentText', purple: 'accentText', gray: 'textMuted',
};

function openLink(href: string): void {
  Linking.openURL(href).catch(() => {});
}

export function RichDocView({ blocks, taskId, onFail }: { blocks: RBlock[]; taskId: string; onFail(text: string): void }) {
  const theme = useTheme();
  const [all, setAll] = useState(false);
  const long = docSize(blocks) > COLLAPSED;
  const shown = long && !all ? blocks.slice(0, COLLAPSED) : blocks;
  return (
    <View style={{ gap: theme.space.sm }}>
      {shown.map((b, i) => <Block key={i} b={b} taskId={taskId} onFail={onFail} />)}
      {long ? (
        <Pressable accessibilityRole="button" onPress={() => setAll((v) => !v)} style={styles.more}>
          <AppText variant="label" color="accentText">{all ? 'Згорнути' : 'Показати повністю'}</AppText>
        </Pressable>
      ) : null}
    </View>
  );
}

function Block({ b, taskId, onFail }: { b: RBlock; taskId: string; onFail(text: string): void }) {
  const theme = useTheme();
  const c = theme.colors;
  switch (b.type) {
    case 'p':
      return <AppText selectable>{spans(b.spans, 'body')}</AppText>;
    case 'h': {
      const v: TypeVariant = b.level === 1 ? 'title' : 'subtitle';
      return <AppText variant={v} accessibilityRole="header" selectable>{spans(b.spans, v)}</AppText>;
    }
    case 'ul':
    case 'ol':
      return (
        <View style={{ gap: theme.space.xs }}>
          {b.items.map((item, i) => (
            <View key={i} style={[styles.row, { gap: theme.space.sm }]}>
              <AppText style={styles.marker}>{b.type === 'ol' ? `${b.start + i}.` : '•'}</AppText>
              <View style={[styles.fill, { gap: theme.space.xs }]}>
                {item.map((x, j) => <Block key={j} b={x} taskId={taskId} onFail={onFail} />)}
              </View>
            </View>
          ))}
        </View>
      );
    case 'quote':
      return (
        <View style={{ borderLeftWidth: 3, borderLeftColor: c.border, paddingLeft: theme.space.md, gap: theme.space.sm }}>
          {b.children.map((x, j) => <Block key={j} b={x} taskId={taskId} onFail={onFail} />)}
        </View>
      );
    case 'code':
      return (
        <ScrollView horizontal style={{ backgroundColor: c.bubbleOther, borderRadius: theme.radius.sm }}
          contentContainerStyle={{ padding: theme.space.md }}>
          <Text selectable style={{ fontFamily: CODE_FONT, fontSize: theme.type.caption.fontSize, lineHeight: theme.type.caption.lineHeight, color: c.text }}>
            {b.text}
          </Text>
        </ScrollView>
      );
    case 'hr':
      return <View style={[styles.hr, { backgroundColor: c.border }]} />;
    case 'img':
      return <DocImage id={b.attachmentId} alt={b.alt} width={b.width} taskId={taskId} onFail={onFail} />;
    case 'table':
      return (
        <ScrollView horizontal>
          <View style={{ borderTopWidth: StyleSheet.hairlineWidth, borderLeftWidth: StyleSheet.hairlineWidth, borderColor: c.border }}>
            {b.rows.map((r, i) => (
              <View key={i} style={styles.rowTop}>
                {r.cells.map((cell, j) => (
                  <View key={j} style={[styles.cell, {
                    borderColor: c.border, padding: theme.space.sm, backgroundColor: r.header ? c.bubbleOther : 'transparent',
                  }]}>
                    <AppText variant={r.header ? 'bodyStrong' : 'body'} selectable>{spans(cell, r.header ? 'bodyStrong' : 'body')}</AppText>
                  </View>
                ))}
              </View>
            ))}
          </View>
        </ScrollView>
      );
    default:
      return null;
  }
}

// Вбудовані: жирне — накреслення змінної шкали (AppText), решта — вкладені Text.
function spans(list: RSpan[], base: TypeVariant) {
  return list.map((s, i) => <Span key={i} s={s} base={base} />);
}

function Span({ s, base }: { s: RSpan; base: TypeVariant }) {
  const theme = useTheme();
  const c = theme.colors;
  const color: ColorName = s.href || s.mention ? 'accentText' : s.color ? PALETTE_TOKENS[s.color] ?? 'text' : 'text';
  const deco = [s.underline || s.href ? 'underline' : '', s.strike ? 'line-through' : ''].filter(Boolean).join(' ');
  const style = [
    s.italic ? styles.italic : null,
    deco ? { textDecorationLine: deco as 'underline' | 'line-through' | 'underline line-through' } : null,
    s.code ? { fontFamily: CODE_FONT, backgroundColor: c.bubbleOther } : null,
  ];
  const strong = s.bold || s.mention;
  const variant: TypeVariant = strong && base === 'body' ? 'bodyStrong' : base;
  const href = s.href;
  if (href) {
    return <AppText variant={variant} color={color} style={style} accessibilityRole="link" onPress={() => openLink(href)}>{s.text}</AppText>;
  }
  // Посилання в простому тексті — splitLinks (як у повідомленнях).
  const parts = s.code || s.mention ? [{ type: 'text' as const, value: s.text }] : splitLinks(s.text);
  return (
    <AppText variant={variant} color={color} style={style}>
      {parts.map((p, i) => (p.type === 'link'
        ? <Text key={i} style={[styles.link, { color: c.accentText }]} accessibilityRole="link" onPress={() => openLink(p.href)}>{p.value}</Text>
        : <Fragment key={i}>{p.value}</Fragment>))}
    </AppText>
  );
}

function DocImage({ id, alt, width, taskId, onFail }: { id: string; alt: string | null; width: number | null; taskId: string; onFail(text: string): void }) {
  const theme = useTheme();
  const src = useMedioraImage(workItemFileUrl(taskId, id, true));
  const file = useMedioraImage(workItemFileUrl(taskId, id, false));
  const [ratio, setRatio] = useState<number | null>(null);
  const [busy, setBusy] = useState(false);
  const name = alt ?? 'Зображення';
  const open = () => {
    if (!file || busy) return;
    setBusy(true);
    void openAttachment(file, { id: Number(id), original_filename: name, mime_type: 'image/*', byte_size: 0 }).then((r) => {
      setBusy(false);
      if (r === 'failed') onFail('Не вдалося відкрити файл.');
    });
  };
  return (
    <Pressable accessibilityRole="imagebutton" accessibilityLabel={name} onPress={open}
      style={{ width: `${width ?? 100}%`, minHeight: minTouch }}>
      <View style={{ aspectRatio: ratio ?? 4 / 3, borderRadius: theme.radius.sm, overflow: 'hidden', backgroundColor: theme.colors.bubbleOther }}>
        {src ? (
          <Image source={src} style={StyleSheet.absoluteFill} resizeMode="contain" accessibilityIgnoresInvertColors
            onLoad={(e) => {
              const w = e.nativeEvent?.source?.width;
              const h = e.nativeEvent?.source?.height;
              if (typeof w === 'number' && typeof h === 'number' && w > 0 && h > 0) setRatio(w / h);
            }} />
        ) : null}
      </View>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  fill: { flex: 1 },
  row: { flexDirection: 'row', alignItems: 'flex-start' },
  rowTop: { flexDirection: 'row', alignItems: 'stretch' },
  marker: { minWidth: 20 },
  hr: { height: StyleSheet.hairlineWidth },
  italic: { fontStyle: 'italic' },
  link: { textDecorationLine: 'underline' },
  more: { minHeight: minTouch, justifyContent: 'center' },
  cell: { minWidth: CELL_MIN, width: CELL_W, borderRightWidth: StyleSheet.hairlineWidth, borderBottomWidth: StyleSheet.hairlineWidth },
});
