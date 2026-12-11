// MM-9g (Л6): правка опису завдання — редактор DescEditor (DOM-компонент, Tiptap 3.28.0 як у вебі) і панель EditorToolbar.
// Контракт — Медіора docs/mobile/MOBILE.md §5.13.20 (профіль опису), §5.13.10 (збереження), §5.14.4 (зовнішній).
// Відкриття: картка (useTaskCard: пам'ять карток і запит); без perms.description — «Немає права на цю зміну.».
// Невідомі вузли — попередження і прибирання перед правкою (stripUnknown). Версія — card.descriptionRev у мить відкриття.
// «Зберегти» — лише коли документ змінено (sameDoc з початковим після нормалізації редактором); PATCH з description_doc і
// description_rev через edit (без автоповтору, Р85; ⛔ автозбереження). 409 description_conflict — вибір людини.
// MM-9g (Л8, Л9, Л12, коміт Б): картинки — показ (байти з Bearer лише в нативній частині → imageDataUrl → images у DOM) і вставка
// (pickMedia / takePhoto → uploadInlineImage з ключем наміру inline:<taskId>, тихі повтори — withRetries; вузол — лише з attachment.id).
// Згадки — лише співробітнику: getMentionCandidates (q ≥ 2, затримка 250 мс, відповідь для старого q — геть); зовнішньому — кнопки
// немає і маршрут не кличеться.
import { Stack, router, useNavigation } from 'expo-router';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { ActivityIndicator, Alert, Pressable, StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { ApiError } from '../api/http';
import { useSession } from '../auth/SessionProvider';
import { imageDataUrl } from '../media/fileShare';
import { pickMedia, takePhoto } from '../media/pick';
import { useMedioraImage } from '../media/useMedioraImage';
import type { Picked } from '../messenger/sendCore';
import DescEditor, { type EditorCmd, type EditorState, type MentionUser } from '../richEditor/DescEditor';
import {
  DESC_MAX_BYTES, DESC_TOO_LARGE, ONLY_IMAGES, conflictText, descError, docBytes, docFromText, imageIds, saveBody, sameDoc, stripUnknown,
  unknownIn,
} from '../richEditor/docCore';
import { mergeMentions } from '../tasks/discussion';
import { intentFor, keyOutcome, withRetries, type Intent } from '../tasks/intentKey';
import { getCard, type TaskCard } from '../tasks/taskCard';
import { EDIT_FALLBACK } from '../tasks/taskEdit';
import { getMentionCandidates, patchWorkItem, uploadInlineImage, workItemFileUrl } from '../tasks/tasksApi';
import { useTaskCard } from '../tasks/useTaskCard';
import { useTheme } from '../theme/ThemeProvider';
import { minTouch, space } from '../theme/tokens';
import { AppText } from '../ui/AppText';
import { Button } from '../ui/Button';
import { Screen } from '../ui/Screen';
import { useKeyboardInset } from '../ui/useKeyboardInset';
import { EditorToolbar } from './EditorToolbar';
import { Item, Sheet } from './TaskMoreSheet';

const INLINE_TYPES = ['image/png', 'image/jpeg', 'image/gif', 'image/webp'];
const MENTION_DELAY_MS = 250;
const MENTION_MAX = 8;
const PROGRESS_MS = 200;
const READY_MS = 10000;
const sleep = (ms: number) => new Promise<void>((r) => setTimeout(r, ms));

// Одна картинка опису для редактора: адреса й Bearer — useMedioraImage (токен лише Медіорі), байти — imageDataUrl.
// Невдача — без картинки (сірий прямокутник у редакторі), без тексту помилки.
function ImageLoader({ taskId, attId, onData }: { taskId: string; attId: string; onData(attId: string, url: string): void }) {
  const src = useMedioraImage(workItemFileUrl(taskId, attId, true));
  const started = useRef(false);
  useEffect(() => {
    if (!src?.headers || started.current) return;
    started.current = true;
    void imageDataUrl(src, attId).then((url) => { if (url) onData(attId, url); });
  }, [src, attId, onData]);
  return null;
}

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
  const { session } = useSession();
  const external = t.external;
  const externalRef = useRef(external);
  externalRef.current = external;
  const alive = useRef(true);
  useEffect(() => {
    alive.current = true;
    return () => { alive.current = false; };
  }, []);

  // Картинки: які показати (з документа при відкритті й вставлені) і готові рядки для DOM.
  const [imgIds, setImgIds] = useState<string[]>([]);
  const [images, setImages] = useState<Record<string, string>>({});
  const onImageData = useCallback((attId: string, url: string) => {
    if (alive.current) setImages((m) => (m[attId] ? m : { ...m, [attId]: url }));
  }, []);
  const [picker, setPicker] = useState(false);
  const [upload, setUpload] = useState<number | null>(null);
  const inlineIntent = useRef<Intent | null>(null);
  const tick = useRef(0);

  const open = useCallback((cd: TaskCard, epoch: number) => {
    base.current = null;
    cur.current = null;
    setDirty(false);
    const doc = docOf(cd);
    setImgIds((prev) => [...new Set([...prev, ...imageIds(doc)])]);
    setOpened({ doc, rev: cd.descriptionRev, epoch });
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
  // MM-9h (Л3): запасний шлях — onReady не прийшов за READY_MS після показу редактора → текст і «Спробувати ще».
  const readyRef = useRef(false);
  const readyTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const [stalled, setStalled] = useState(false);
  const onReady = useCallback(async () => {
    readyRef.current = true;
    if (readyTimer.current) clearTimeout(readyTimer.current);
    readyTimer.current = null;
    setStalled(false);
  }, []);
  const onCmd = useCallback((type: string, arg?: unknown) => setCmd((p) => ({ n: (p?.n ?? 0) + 1, type, arg })), []);

  // Згадки (Л9): лише співробітнику; q ≥ 2; затримка 250 мс; відповідь для старого q — геть.
  const mentionRun = useRef(0);
  const onMention = useCallback(async (q: string): Promise<MentionUser[]> => {
    if (externalRef.current || q.length < 2) return [];
    const my = ++mentionRun.current;
    await sleep(MENTION_DELAY_MS);
    if (my !== mentionRun.current || !alive.current) return [];
    try {
      const data = !externalRef.current ? await session.authed((tk) => getMentionCandidates(tk, id, q)) : null;
      if (my !== mentionRun.current) return [];
      return mergeMentions([], data, q, MENTION_MAX).map((u) => ({ id: String(u.id), name: u.name }));
    } catch {
      return [];
    }
  }, [session, id]);

  // Вставка картинки (Л8): один файл; лише чотири типи; ключ наміру inline:<taskId>; вузол — лише після attachment.id.
  const onPickImage = (kind: 'media' | 'camera') => {
    setPicker(false);
    setFail(null);
    void (kind === 'media' ? pickMedia(1) : takePhoto()).then((r) => {
      if (!r || !alive.current) return;
      if ('denied' in r) { setFail('Немає доступу до камери. Дозволь його в налаштуваннях телефона.'); return; }
      const f = r.files[0];
      if (!f) return;
      if (!INLINE_TYPES.includes(f.mime)) { setFail(ONLY_IMAGES); return; }
      void insertImage(f);
    });
  };

  const insertImage = async (f: Picked) => {
    if (upload !== null) return;
    const intent = intentFor(inlineIntent.current, `inline:${id}`, f.uri);
    inlineIntent.current = intent;
    setUpload(0);
    const onProgress = (p: number) => {
      const now = Date.now();
      if (now - tick.current < PROGRESS_MS) return;
      tick.current = now;
      if (alive.current) setUpload(p);
    };
    const res = await withRetries(() => session.authed((tk) => uploadInlineImage(tk, id, f, intent.key, onProgress)), {
      sleep, now: () => Date.now(), alive: () => alive.current,
      classify: (e) => keyOutcome(e instanceof ApiError ? e.code : 'network', e instanceof ApiError ? e.status : 0),
    });
    if (!alive.current) return;
    setUpload(null);
    if (res.ok) {
      inlineIntent.current = null;
      const att = res.data && typeof res.data === 'object' ? (res.data as { attachment?: { id?: unknown } }).attachment : null;
      const raw = att?.id;
      const attId = typeof raw === 'number' && Number.isSafeInteger(raw) ? String(raw) : typeof raw === 'string' ? raw : '';
      if (!/^[0-9]+$/.test(attId)) { setFail(EDIT_FALLBACK); return; }
      setImgIds((prev) => (prev.includes(attId) ? prev : [...prev, attId]));
      onCmd('image', { attachmentId: attId, alt: null });
      return;
    }
    if (res.outcome === 'gone') return;
    if (res.outcome === 'conflict') inlineIntent.current = null;
    const e = res.error;
    setFail(res.outcome === 'exhausted' ? descError('retries_exhausted', null)
      : descError(e instanceof ApiError ? e.code : null, e instanceof ApiError ? e.status : null, e instanceof ApiError ? e.body : null));
  };
  const loaders = useMemo(() => imgIds.filter((x) => !images[x]), [imgIds, images]);

  // Таймер onReady — на кожне нове завантаження редактора (новий epoch = новий key).
  const epoch = opened?.epoch ?? null;
  useEffect(() => {
    if (epoch === null) return;
    readyRef.current = false;
    setStalled(false);
    const tm = setTimeout(() => {
      readyTimer.current = null;
      if (readyRef.current || !alive.current) return;
      if (__DEV__) console.log('[desc]', 'onReady timeout', READY_MS, 'epoch', epoch);
      setStalled(true);
    }, READY_MS);
    readyTimer.current = tm;
    return () => { clearTimeout(tm); if (readyTimer.current === tm) readyTimer.current = null; };
  }, [epoch]);

  // «Спробувати ще»: новий key редактора, документ — введене (cur.current), інакше як було; base і dirty — без змін.
  // cmd — геть: новий екземпляр редактора інакше виконав би останню команду панелі вдруге.
  const retryEditor = () => {
    setCmd(null);
    setOpened((o) => (o ? { ...o, doc: cur.current ?? o.doc, epoch: o.epoch + 1 } : o));
  };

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
      {loaders.map((x) => <ImageLoader key={x} taskId={id} attId={x} onData={onImageData} />)}
      <View style={styles.fill}>
        {stalled ? (
          <View style={[styles.fill, styles.stalled, { gap: theme.space.md, padding: theme.space.lg }]}>
            <AppText variant="subtitle" style={styles.textCenter}>Редактор не завантажився.</AppText>
            <Button label="Спробувати ще" onPress={retryEditor} />
          </View>
        ) : (
          <DescEditor key={opened.epoch} dom={{ style: { flex: 1 }, scrollEnabled: true }}
            doc={opened.doc} placeholder="Опис завдання…" images={images} mentions={!external} cmd={cmd}
            palette={{
              text: c.text, muted: c.textMuted, bg: c.bg, accent: c.accentText, border: c.border, surface: c.bubbleOther,
              fontSize: theme.type.body.fontSize, lineHeight: theme.type.body.lineHeight,
            }}
            onChange={onChange} onState={onState} onMention={onMention} onReady={onReady} />
        )}
      </View>
      {fail ? (
        <AppText color="danger" accessibilityLiveRegion="polite" style={{ paddingHorizontal: theme.space.lg, paddingVertical: theme.space.xs }}>
          {fail}
        </AppText>
      ) : null}
      {upload !== null ? (
        <AppText variant="caption" color="textMuted" accessibilityLiveRegion="polite"
          style={{ paddingHorizontal: theme.space.lg, paddingVertical: theme.space.xs }}>
          {`Завантаження картинки… ${Math.round(upload * 100)} %`}
        </AppText>
      ) : null}
      <EditorToolbar state={edState} mentions={!external} onCmd={onCmd}
        onImage={upload === null ? () => { setFail(null); setPicker(true); } : undefined} />
      {picker ? (
        <Sheet onClose={() => setPicker(false)}>
          <Item label="Вибрати з галереї" onPress={() => onPickImage('media')} />
          <Item label="Зняти фото" onPress={() => onPickImage('camera')} />
        </Sheet>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  fill: { flex: 1 },
  textCenter: { textAlign: 'center' },
  headerBtn: { minWidth: minTouch, minHeight: minTouch, alignItems: 'center', justifyContent: 'center', paddingHorizontal: space.sm },
  stalled: { alignItems: 'stretch', justifyContent: 'center' },
  off: { opacity: 0.5 },
  pressed: { opacity: 0.6 },
});
