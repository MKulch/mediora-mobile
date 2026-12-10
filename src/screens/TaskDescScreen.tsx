// MM-9g (Л6): правка опису завдання — редактор DescEditor (DOM-компонент, Tiptap 3.28.0 як у вебі) і панель EditorToolbar.
// Контракт — Медіора docs/mobile/MOBILE.md §5.13.20 (профіль опису), §5.13.10 (збереження), §5.14.4 (зовнішній).
// Відкриття: картка (useTaskCard: пам'ять карток і запит); без perms.description — «Немає права на цю зміну.».
// Невідомі вузли — попередження і прибирання перед правкою (stripUnknown). Версія — card.descriptionRev у мить відкриття.
// «Зберегти» — лише коли документ змінено (sameDoc з початковим після нормалізації редактором); PATCH з description_doc і
// description_rev через edit (без автоповтору, Р85; ⛔ автозбереження). 409 description_conflict — вибір людини.
import { Stack, router, useNavigation } from 'expo-router';
import { useCallback, useEffect, useRef, useState } from 'react';
import { ActivityIndicator, Alert, Pressable, StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { ApiError } from '../api/http';
import DescEditor, { type EditorCmd, type EditorState, type MentionUser } from '../richEditor/DescEditor';
import {
  DESC_MAX_BYTES, DESC_TOO_LARGE, conflictText, descError, docBytes, docFromText, saveBody, sameDoc, stripUnknown, unknownIn,
} from '../richEditor/docCore';
import { getCard, type TaskCard } from '../tasks/taskCard';
import { EDIT_FALLBACK } from '../tasks/taskEdit';
import { patchWorkItem } from '../tasks/tasksApi';
import { useTaskCard } from '../tasks/useTaskCard';
import { useTheme } from '../theme/ThemeProvider';
import { minTouch } from '../theme/tokens';
import { AppText } from '../ui/AppText';
import { Button } from '../ui/Button';
import { Screen } from '../ui/Screen';
import { useKeyboardInset } from '../ui/useKeyboardInset';
import { EditorToolbar } from './EditorToolbar';

// Подія beforeRemove стека — вузький тип (як TaskNewScreen).
type BeforeRemoveNav = {
  addListener(type: 'beforeRemove', cb: (e: { preventDefault(): void; data: { action: unknown } }) => void): () => void;
  dispatch(action: unknown): void;
};

type Opened = { doc: unknown; rev: number | null; epoch: number };

// Документ для редактора: документ картки, інакше — абзаци з тексту; невідомі вузли — прибрано (людина погодилась).
function docOf(card: TaskCard): unknown {
  const raw = card.doc ?? docFromText(card.description);
  return unknownIn(raw).length > 0 ? stripUnknown(raw) : raw;
}

const goBack = () => { if (router.canGoBack()) router.back(); else router.replace('/tasks'); };

export function TaskDescScreen({ id }: { id: string | null }) {
  if (!id) {
    return (
      <Screen insets="bottom" centered>
        <AppText variant="subtitle" style={styles.textCenter}>Завдання недоступне.</AppText>
      </Screen>
    );
  }
  return <DescView id={id} />;
}

function DescView({ id }: { id: string }) {
  const theme = useTheme();
  const c = theme.colors;
  const insets = useSafeAreaInsets();
  const kb = useKeyboardInset();
  const navigation = useNavigation() as unknown as BeforeRemoveNav;
  const t = useTaskCard(id);
  const card = t.card && !t.card.partial ? t.card : null;

  const [opened, setOpened] = useState<Opened | null>(null);
  const asked = useRef(false);
  const base = useRef<unknown>(null);
  const cur = useRef<unknown>(null);
  const [dirty, setDirty] = useState(false);
  const dirtyRef = useRef(false);
  dirtyRef.current = dirty;
  const [saving, setSaving] = useState(false);
  const done = useRef(false);
  const [fail, setFail] = useState<string | null>(null);
  const [cmd, setCmd] = useState<EditorCmd>(null);
  const [edState, setEdState] = useState<EditorState | null>(null);

  const open = useCallback((cd: TaskCard, epoch: number) => {
    base.current = null;
    cur.current = null;
    setDirty(false);
    setOpened({ doc: docOf(cd), rev: cd.descriptionRev, epoch });
  }, []);

  // Перше відкриття — раз, коли прийшла повна картка з правом; невідомі вузли — спершу питання.
  useEffect(() => {
    if (!card || asked.current || !card.perms.description) return;
    asked.current = true;
    const raw = card.doc ?? null;
    if (raw !== null && unknownIn(raw).length > 0) {
      Alert.alert('У описі є елементи, яких застосунок не знає', 'Під час правки їх буде прибрано.', [
        { text: 'Скасувати', style: 'cancel', onPress: () => { done.current = true; goBack(); } },
        { text: 'Правити', onPress: () => open(card, 1) },
      ], { cancelable: false });
      return;
    }
    open(card, 1);
  }, [card, open]);

  // Вихід з введеним — питання; після збереження — без питання.
  useEffect(() => navigation.addListener('beforeRemove', (e) => {
    if (done.current || !dirtyRef.current) return;
    e.preventDefault();
    Alert.alert('Відкинути зміни в описі?', 'Введене не збережеться.', [
      { text: 'Лишитись', style: 'cancel' },
      { text: 'Відкинути', style: 'destructive', onPress: () => navigation.dispatch(e.data.action) },
    ]);
  }), [navigation]);

  // Перша подія редактора — початковий документ після нормалізації (дефолти атрибутів, id блоків): з ним і порівнюємо.
  const onChange = useCallback(async (d: unknown) => {
    if (base.current === null) base.current = d;
    cur.current = d;
    setDirty(!sameDoc(d, base.current));
  }, []);
  const onState = useCallback(async (s: EditorState) => { setEdState(s); }, []);
  const onReady = useCallback(async () => {}, []);
  const onMention = useCallback(async (_q: string): Promise<MentionUser[]> => [], []);
  const onCmd = useCallback((type: string, arg?: unknown) => setCmd((p) => ({ n: (p?.n ?? 0) + 1, type, arg })), []);

  const reread = async (): Promise<TaskCard | null> => {
    await t.reload();
    const fresh = getCard(id);
    return fresh && !fresh.partial ? fresh : null;
  };

  // PATCH опису: лише description_doc + description_rev (текст description — ⛔). Помилку беремо з виклику (тіло 409 — у ApiError.body).
  const submit = async (doc: unknown, rev: number) => {
    setFail(null);
    setSaving(true);
    let err: unknown = null;
    const r = await t.edit(async (tk) => {
      try {
        return await patchWorkItem(tk, id, saveBody(doc, rev));
      } catch (e) {
        err = e;
        throw e;
      }
    });
    setSaving(false);
    if (r === null) { done.current = true; goBack(); return; }
    if (r === '') return;
    const code = err instanceof ApiError ? err.code : null;
    const st = err instanceof ApiError ? err.status : null;
    const body = err instanceof ApiError ? err.body : null;
    if (code === 'description_conflict' && st === 409) { conflict(body, doc); return; }
    setFail(err ? descError(code, st, body) : typeof r === 'string' ? r : EDIT_FALLBACK);
  };

  const conflict = (body: unknown, doc: unknown) => {
    Alert.alert(conflictText(body, new Date()), undefined, [
      { text: 'Показати нову версію', onPress: () => {
        void reread().then((fresh) => {
          if (!fresh) { setFail(EDIT_FALLBACK); return; }
          open(fresh, (opened?.epoch ?? 1) + 1);
        });
      } },
      { text: 'Зберегти мою', onPress: () => {
        void reread().then((fresh) => {
          if (!fresh || fresh.descriptionRev === null) { setFail(EDIT_FALLBACK); return; }
          setOpened((o) => (o ? { ...o, rev: fresh.descriptionRev } : o));
          void submit(doc, fresh.descriptionRev);
        });
      } },
      { text: 'Скасувати', style: 'cancel' },
    ]);
  };

  const save = () => {
    if (!opened || !dirty || saving) return;
    const doc = cur.current;
    if (docBytes(doc) > DESC_MAX_BYTES) { setFail(DESC_TOO_LARGE); return; }
    if (opened.rev === null) { setFail(EDIT_FALLBACK); return; }
    void submit(doc, opened.rev);
  };

  const canSave = !!opened && dirty && !saving;
  const header = (
    <Stack.Screen options={{
      headerLeft: () => (
        <Pressable accessibilityRole="button" onPress={goBack} hitSlop={theme.space.xs}
          style={({ pressed }) => [styles.headerBtn, pressed ? styles.pressed : null]}>
          <AppText variant="label" color="accentText">Скасувати</AppText>
        </Pressable>
      ),
      headerRight: () => (
        <Pressable accessibilityRole="button" accessibilityLabel="Зберегти" accessibilityState={{ disabled: !canSave, busy: saving }}
          disabled={!canSave} onPress={save} hitSlop={theme.space.xs}
          style={({ pressed }) => [styles.headerBtn, !canSave ? styles.off : null, pressed ? styles.pressed : null]}>
          {saving ? <ActivityIndicator color={c.accent} /> : <AppText variant="label" color="accentText">Зберегти</AppText>}
        </Pressable>
      ),
    }} />
  );

  if (t.notFound) {
    return (
      <Screen insets="bottom" centered>
        {header}
        <AppText variant="subtitle" style={styles.textCenter}>Завдання не знайдено або тобі його не видно.</AppText>
      </Screen>
    );
  }
  if (card && !card.perms.description) {
    return (
      <Screen insets="bottom" centered>
        {header}
        <View style={{ gap: theme.space.md, alignItems: 'stretch' }}>
          <AppText variant="subtitle" style={styles.textCenter}>Немає права на цю зміну.</AppText>
          <Button label="Назад" variant="secondary" onPress={goBack} />
        </View>
      </Screen>
    );
  }
  if (!opened) {
    return (
      <Screen insets="bottom" centered>
        {header}
        {t.error ? (
          <View style={{ gap: theme.space.md, alignItems: 'stretch' }}>
            <AppText variant="subtitle" style={styles.textCenter}>Не вдалося завантажити завдання.</AppText>
            <Button label="Спробувати ще" onPress={() => void t.refresh()} busy={t.loading} />
          </View>
        ) : <ActivityIndicator color={c.accent} />}
      </Screen>
    );
  }

  return (
    <View style={[styles.fill, { backgroundColor: c.bg, paddingBottom: kb > 0 ? kb : insets.bottom }]}>
      {header}
      <View style={styles.fill}>
        <DescEditor key={opened.epoch} dom={{ style: { flex: 1 }, scrollEnabled: true }}
          doc={opened.doc} placeholder="Опис завдання…" images={{}} mentions={false} cmd={cmd}
          palette={{
            text: c.text, muted: c.textMuted, bg: c.bg, accent: c.accentText, border: c.border, surface: c.bubbleOther,
            fontSize: theme.type.body.fontSize, lineHeight: theme.type.body.lineHeight,
          }}
          onChange={onChange} onState={onState} onMention={onMention} onReady={onReady} />
      </View>
      {fail ? (
        <AppText color="danger" accessibilityLiveRegion="polite" style={{ paddingHorizontal: theme.space.lg, paddingVertical: theme.space.xs }}>
          {fail}
        </AppText>
      ) : null}
      <EditorToolbar state={edState} mentions={false} onCmd={onCmd} />
    </View>
  );
}

const styles = StyleSheet.create({
  fill: { flex: 1 },
  textCenter: { textAlign: 'center' },
  headerBtn: { minWidth: minTouch, minHeight: minTouch, alignItems: 'center', justifyContent: 'center' },
  off: { opacity: 0.5 },
  pressed: { opacity: 0.6 },
});
