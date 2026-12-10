// MM-9g (Л7): панель форматування опису — над клавіатурою (відступ ставить екран: useKeyboardInset) чи над нижнім краєм.
// Горизонтальний ScrollView кнопок ≥ minTouch; стан кнопок (accessibilityState.selected) — з onState редактора.
// «Заголовок» і «Посилання» — власні невеликі аркуші (Alert.prompt на Android немає). «Згадка» — лише коли mentions,
// «Картинка» — лише коли onImage.
import Ionicons from '@expo/vector-icons/Ionicons';
import { useState, type ComponentProps } from 'react';
import { Modal, Pressable, ScrollView, StyleSheet, TextInput, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import type { EditorState } from '../richEditor/DescEditor';
import { isAllowedHref } from '../richEditor/docCore';
import { useTheme } from '../theme/ThemeProvider';
import { minTouch } from '../theme/tokens';
import { AppText } from '../ui/AppText';
import { Button } from '../ui/Button';
import { useKeyboardInset } from '../ui/useKeyboardInset';
import { Item, Sheet } from './TaskMoreSheet';

type IconName = ComponentProps<typeof Ionicons>['name'];
type Glyph = { icon: IconName } | { text: string; style?: 'strong' | 'italic' | 'underline' | 'strike' };

const LINK_BAD = 'Адреса має починатися з http://, https://, mailto: чи tel:';

// Адреса без схеми — https:// (як у вебі); інакше — як є (перевірка — isAllowedHref).
export function linkHref(raw: string): string {
  const t = raw.trim();
  if (t === '') return '';
  return /^[a-z][a-z0-9+.-]*:/i.test(t) ? t : 'https://' + t;
}

export function EditorToolbar({ state, mentions, onCmd, onImage }: {
  state: EditorState | null;
  mentions: boolean;
  onCmd(type: string, arg?: unknown): void;
  onImage?: () => void;
}) {
  const theme = useTheme();
  const c = theme.colors;
  const [sheet, setSheet] = useState<'heading' | 'link' | null>(null);
  const s = state;

  const btn = (label: string, g: Glyph, on: () => void, selected = false, disabled = false) => (
    <Pressable key={label} accessibilityRole="button" accessibilityLabel={label} accessibilityState={{ selected, disabled }}
      disabled={disabled} onPress={on}
      style={({ pressed }) => [styles.btn, { borderRadius: theme.radius.sm }, selected ? { backgroundColor: c.bubbleOther } : null,
        disabled ? styles.off : null, pressed ? styles.pressed : null]}>
      {'icon' in g ? <Ionicons name={g.icon} size={22} color={selected ? c.accentText : c.text} /> : (
        <AppText variant={g.style === 'strong' ? 'bodyStrong' : 'body'} color={selected ? 'accentText' : 'text'}
          style={g.style === 'italic' ? styles.italic : g.style === 'underline' ? styles.underline : g.style === 'strike' ? styles.strike : null}>
          {g.text}
        </AppText>
      )}
    </Pressable>
  );

  return (
    <View style={{ backgroundColor: c.surface, borderTopColor: c.border, borderTopWidth: StyleSheet.hairlineWidth }}>
      <ScrollView horizontal keyboardShouldPersistTaps="always" showsHorizontalScrollIndicator={false}
        contentContainerStyle={{ paddingHorizontal: theme.space.sm, gap: theme.space.xs, alignItems: 'center' }}>
        {btn('Жирний', { text: 'B', style: 'strong' }, () => onCmd('bold'), s?.bold)}
        {btn('Курсив', { text: 'I', style: 'italic' }, () => onCmd('italic'), s?.italic)}
        {btn('Підкреслений', { text: 'U', style: 'underline' }, () => onCmd('underline'), s?.underline)}
        {btn('Закреслений', { text: 'S', style: 'strike' }, () => onCmd('strike'), s?.strike)}
        {btn('Заголовок', { icon: 'text-outline' }, () => setSheet('heading'), (s?.heading ?? 0) > 0)}
        {btn('Маркований список', { icon: 'list-outline' }, () => onCmd('bulletList'), s?.bulletList)}
        {btn('Нумерований список', { text: '1.' }, () => onCmd('orderedList'), s?.orderedList)}
        {btn('Цитата', { icon: 'chatbox-outline' }, () => onCmd('blockquote'), s?.blockquote)}
        {btn('Код', { icon: 'code-slash-outline' }, () => onCmd('code'), s?.code)}
        {btn('Блок коду', { icon: 'terminal-outline' }, () => onCmd('codeBlock'), s?.codeBlock)}
        {btn('Посилання', { icon: 'link-outline' }, () => setSheet('link'), s?.link)}
        {mentions ? btn('Згадка', { icon: 'at-outline' }, () => onCmd('mention')) : null}
        {onImage ? btn('Картинка', { icon: 'image-outline' }, onImage) : null}
        {btn('Скасувати дію', { icon: 'arrow-undo-outline' }, () => onCmd('undo'), false, !s?.canUndo)}
        {btn('Повторити дію', { icon: 'arrow-redo-outline' }, () => onCmd('redo'), false, !s?.canRedo)}
      </ScrollView>
      {sheet === 'heading' ? (
        <Sheet onClose={() => setSheet(null)}>
          {(['Звичайний текст', 'Заголовок 1', 'Заголовок 2', 'Заголовок 3'] as const).map((label, lv) => (
            <Item key={label} label={label} onPress={() => { setSheet(null); onCmd('heading', lv); }} />
          ))}
        </Sheet>
      ) : null}
      {sheet === 'link' ? (
        <LinkSheet hasLink={!!s?.link} onClose={() => setSheet(null)}
          onDone={(href) => { setSheet(null); onCmd('link', href); }} />
      ) : null}
    </View>
  );
}

function LinkSheet({ hasLink, onClose, onDone }: { hasLink: boolean; onClose(): void; onDone(href: string | null): void }) {
  const theme = useTheme();
  const c = theme.colors;
  const insets = useSafeAreaInsets();
  const kb = useKeyboardInset();
  const [text, setText] = useState('');
  const [bad, setBad] = useState(false);
  const done = () => {
    const href = linkHref(text);
    if (href === '') return;
    if (!isAllowedHref(href)) { setBad(true); return; }
    onDone(href);
  };
  return (
    <Modal visible transparent animationType="slide" onRequestClose={onClose}>
      <View style={styles.fill}>
        <Pressable style={[StyleSheet.absoluteFill, { backgroundColor: c.scrim }]} onPress={onClose}
          accessible={false} importantForAccessibility="no" />
        <View style={{
          backgroundColor: c.surface, borderTopLeftRadius: theme.radius.lg, borderTopRightRadius: theme.radius.lg,
          padding: theme.space.lg, paddingBottom: (kb > 0 ? kb : insets.bottom) + theme.space.md, gap: theme.space.md,
        }}>
          <AppText variant="label" accessibilityRole="header">Посилання</AppText>
          <TextInput value={text} onChangeText={(v) => { setText(v); setBad(false); }} autoFocus autoCapitalize="none" autoCorrect={false}
            keyboardType="url" returnKeyType="done" onSubmitEditing={done} accessibilityLabel="Адреса посилання"
            placeholder="Адреса посилання" placeholderTextColor={c.textMuted}
            style={[theme.type.body, styles.input, { color: c.text, borderColor: c.fieldBorder, borderRadius: theme.radius.sm, paddingHorizontal: theme.space.md }]} />
          {bad ? <AppText color="danger" accessibilityLiveRegion="polite">{LINK_BAD}</AppText> : null}
          <Button label="Готово" onPress={done} />
          {hasLink ? <Item label="Прибрати посилання" danger onPress={() => onDone(null)} /> : null}
          <Item label="Скасувати" muted onPress={onClose} />
        </View>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  btn: { minWidth: minTouch, minHeight: minTouch, alignItems: 'center', justifyContent: 'center' },
  italic: { fontStyle: 'italic' },
  underline: { textDecorationLine: 'underline' },
  strike: { textDecorationLine: 'line-through' },
  off: { opacity: 0.4 },
  pressed: { opacity: 0.6 },
  fill: { flex: 1, justifyContent: 'flex-end' },
  input: { minHeight: minTouch, borderWidth: 1 },
});
