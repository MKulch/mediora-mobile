// MM-9d (Л6): «Теги» картки з правкою (лише співробітнику, perms.tags): чипи з «×» (DELETE …/tags/<тег>),
// «+ Тег» → поле з підказками (getTags від 1 знака через 300 мс; відповідь для старого запиту — геть),
// Enter чи тап підказки — POST …/tags. Запити правки — через edit картки (без автоповтору, після — перечитування).
import { useEffect, useRef, useState, type ComponentRef } from 'react';
import { Pressable, StyleSheet, TextInput, View } from 'react-native';

import { useSession } from '../auth/SessionProvider';
import { parseTagHints } from '../tasks/taskEdit';
import { addTag, getTags, removeTag } from '../tasks/tasksApi';
import type { EditResult } from '../tasks/useTaskCard';
import { useTheme } from '../theme/ThemeProvider';
import { minTouch } from '../theme/tokens';
import { AppText } from '../ui/AppText';
import { useRevealOnFocus } from '../ui/KeyboardScroll';

const PAUSE = 300;
const MAX_TAG = 50;

// MM-9f (Л6): local — режим без завдання (форма нового завдання): підказки getTags — як були; додавання й прибирання —
// лише в стані форми (local.onChange), запитів POST / DELETE немає (теги шле створення — після нього, по одному).
export function TagsField({ taskId, tags, busy, edit, local }: {
  taskId?: string;
  tags: string[];
  busy: boolean;
  edit?(fn: (token: string) => Promise<unknown>): Promise<EditResult>;
  local?: { onChange(tags: string[]): void };
}) {
  const theme = useTheme();
  const c = theme.colors;
  const { session } = useSession();
  const [adding, setAdding] = useState(false);
  const [text, setText] = useState('');
  const [hints, setHints] = useState<string[]>([]);
  const [fail, setFail] = useState<string | null>(null);
  const seq = useRef(0);
  // MM-9h (Л9): поле + підказки під ним — у видиме після фокусу (і коли підказки прийшли — KeyboardScroll, вміст виріс).
  const block = useRef<ComponentRef<typeof View>>(null);
  const reveal = useRevealOnFocus(block);
  const tagsRef = useRef(tags);
  tagsRef.current = tags;

  useEffect(() => {
    const my = ++seq.current;
    const q = text.trim();
    if (!adding || q.length < 1) {
      setHints([]);
      return undefined;
    }
    const h = setTimeout(() => {
      session.authed((t) => getTags(t, q)).then((raw) => {
        if (my === seq.current) setHints(parseTagHints(raw, tagsRef.current).slice(0, 8));
      }, () => { if (my === seq.current) setHints([]); });
    }, PAUSE);
    return () => clearTimeout(h);
  }, [text, adding, session]);

  const done = (r: EditResult, after?: () => void) => {
    if (r === null) { setFail(null); after?.(); }
    else if (typeof r === 'string' && r !== '') setFail(r);
  };
  const add = (raw: string) => {
    const tag = raw.trim();
    if (tag === '' || busy) return;
    if (local) {
      if (!tags.includes(tag)) local.onChange([...tags, tag]);
      done(null, () => { setText(''); setAdding(false); });
      return;
    }
    if (!edit || !taskId) return;
    void edit((t) => addTag(t, taskId, tag)).then((r) => done(r, () => { setText(''); setAdding(false); }));
  };
  const remove = (tag: string) => {
    if (busy) return;
    if (local) {
      local.onChange(tags.filter((x) => x !== tag));
      return;
    }
    if (!edit || !taskId) return;
    void edit((t) => removeTag(t, taskId, tag)).then((r) => done(r));
  };

  return (
    <View style={{ gap: theme.space.xs, alignItems: 'flex-end' }}>
      <View style={[styles.row, styles.wrap, styles.end, { gap: theme.space.xs }]}>
        {tags.map((tag) => (
          <View key={tag} style={[styles.row, styles.tag, { backgroundColor: c.bubbleOther, borderRadius: theme.radius.sm, paddingStart: theme.space.sm }]}>
            <AppText variant="caption">{tag}</AppText>
            <Pressable accessibilityRole="button" accessibilityLabel={`Прибрати тег ${tag}`} disabled={busy} onPress={() => remove(tag)}
              hitSlop={theme.space.xs} style={({ pressed }) => [styles.x, pressed ? styles.pressed : null]}>
              <AppText variant="caption" color="textMuted">×</AppText>
            </Pressable>
          </View>
        ))}
        {!adding ? (
          <Pressable accessibilityRole="button" onPress={() => setAdding(true)} style={({ pressed }) => [styles.touch, pressed ? styles.pressed : null]}>
            <AppText variant="label" color="accentText">+ Тег</AppText>
          </Pressable>
        ) : null}
      </View>
      {adding ? (
        <View ref={block} style={[styles.full, { gap: theme.space.xs }]}>
          <TextInput
            value={text}
            onChangeText={setText}
            onFocus={reveal}
            autoFocus
            autoCorrect={false}
            maxLength={MAX_TAG}
            returnKeyType="done"
            onSubmitEditing={() => add(text)}
            onBlur={() => { if (text.trim() === '') setAdding(false); }}
            accessibilityLabel="+ Тег"
            style={[styles.input, {
              backgroundColor: c.surface, borderColor: c.fieldBorder, borderRadius: theme.radius.md,
              paddingHorizontal: theme.space.md, color: c.text, fontSize: theme.type.body.fontSize,
            }, theme.fontsLoaded ? { fontFamily: theme.type.body.fontFamily } : null]}
          />
          {hints.map((h) => (
            <Pressable key={h} accessibilityRole="button" disabled={busy} onPress={() => add(h)}
              style={({ pressed }) => [styles.touch, pressed ? styles.pressed : null]}>
              <AppText color="accentText">{h}</AppText>
            </Pressable>
          ))}
        </View>
      ) : null}
      {fail ? <AppText variant="caption" color="danger" accessibilityLiveRegion="polite">{fail}</AppText> : null}
    </View>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'center' },
  wrap: { flexWrap: 'wrap' },
  end: { justifyContent: 'flex-end' },
  full: { alignSelf: 'stretch' },
  tag: { minHeight: 28 },
  x: { minWidth: 28, minHeight: 28, alignItems: 'center', justifyContent: 'center' },
  touch: { minHeight: minTouch, justifyContent: 'center' },
  input: { minHeight: minTouch, borderWidth: 1 },
  pressed: { opacity: 0.6 },
});
