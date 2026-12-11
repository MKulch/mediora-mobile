// MM-9e (Л8): файли на картці завдання (§5.13.14) — замість Files / FileRow 9b («відкрити» і «Поділитись» — як були).
// «+ Файл» — лише perms.attach (зовнішньому false): AttachSheet → pickMedia / takePhoto / pickFiles (файли — у кеші застосунку,
// правило 400). Один вибір = одна пачка = один намір (intentFor, ключ на пачку) = один запит uploadTaskFiles через parts.create
// (тихий повтор тим самим ключем після обриву чи 5xx). Черга — по одній пачці в дорозі; прогрес — не частіше раз на 200 мс.
// Помилка — «Не надіслано» + причина, «Спробувати ще» (ті самі файли, той самий ключ), «Прибрати»; успіх — пачка геть (посилань
// на локальні файли не тримаємо). Перейменувати / видалити — лише f.canManage; PATCH / DELETE — parts.act без автоповтору.
import Ionicons from '@expo/vector-icons/Ionicons';
import { useEffect, useRef, useState, type ComponentRef } from 'react';
import { Alert, Image, Pressable, StyleSheet, TextInput, View } from 'react-native';

import { openAttachment, shareAttachment } from '../media/fileShare';
import { pickFiles, pickMedia, takePhoto } from '../media/pick';
import { useMedioraImage } from '../media/useMedioraImage';
import { fileKind } from '../messenger/richText';
import { addPicked, MAX_PICKED, progressLabel, type Picked } from '../messenger/sendCore';
import { fileSize } from '../messenger/threadCore';
import { intentFor, type Intent } from '../tasks/intentKey';
import type { CardFile, TaskCard } from '../tasks/taskCard';
import { renameStem, splitExt } from '../tasks/taskEdit';
import { deleteTaskFile, renameTaskFile, uploadTaskFiles, workItemFileUrl } from '../tasks/tasksApi';
import type { TaskParts } from '../tasks/useTaskParts';
import { useTheme } from '../theme/ThemeProvider';
import { minTouch } from '../theme/tokens';
import { AppText } from '../ui/AppText';
import { Button } from '../ui/Button';
import { useRevealOnFocus } from '../ui/KeyboardScroll';
import { AttachSheet, type AttachKind } from './AttachSheet';
import { FileBadge } from './FileBadge';
import { Item, Sheet } from './TaskMoreSheet';

const THUMB = 56;
const PROGRESS_MS = 200;

type Batch = { intent: Intent; files: Picked[]; status: 'waiting' | 'sending' | 'failed'; progress: number | null; reason: string | null };

export function TaskFilesBlock({ card, parts, onFail }: { card: TaskCard; parts: TaskParts; onFail(text: string): void }) {
  const theme = useTheme();
  const taskId = card.id;
  const canAttach = card.perms.attach;
  const [queue, setQueue] = useState<Batch[]>([]);
  const [attach, setAttach] = useState(false);
  const [note, setNote] = useState<string | null>(null);
  const [menu, setMenu] = useState<CardFile | null>(null);
  const [rename, setRename] = useState<{ f: CardFile; text: string } | null>(null);
  const [fail, setFail] = useState<string | null>(null);
  const tick = useRef<{ key: string; at: number; p: number } | null>(null);

  const patch = (key: string, fn: (b: Batch) => Batch) => setQueue((q) => q.map((b) => (b.intent.key === key ? fn(b) : b)));

  // Прогрес — у стан не частіше раз на 200 мс і лише при зміні на ≥ 1 % (як у чаті).
  const onProgress = (key: string) => (p: number) => {
    const now = Date.now();
    const last = tick.current;
    if (last && last.key === key && (now - last.at < PROGRESS_MS || Math.abs(p - last.p) < 0.01)) return;
    tick.current = { key, at: now, p };
    patch(key, (b) => (b.status === 'sending' ? { ...b, progress: p } : b));
  };

  // По одній пачці в дорозі: наступна чекає попередню.
  useEffect(() => {
    if (queue.some((b) => b.status === 'sending')) return;
    const next = queue.find((b) => b.status === 'waiting');
    if (!next) return;
    const key = next.intent.key;
    patch(key, (b) => ({ ...b, status: 'sending', progress: 0, reason: null }));
    void parts.create(next.intent, (tk, k) => {
      patch(k, (b) => ({ ...b, progress: 0 }));
      return uploadTaskFiles(tk, taskId, next.files, k, onProgress(k));
    }, parts.applyFiles).then((r) => {
      if (r === null) { setQueue((q) => q.filter((b) => b.intent.key !== key)); return; }
      // '' — цей намір уже в дорозі (повторний запуск ефекту) чи вихід з екрана: нічого не міняємо.
      if (r === '') return;
      // 409 client_key_conflict: намір недійсний — пачку геть, текст під розділом.
      if (parts.keep(next.intent) === null) {
        setQueue((q) => q.filter((b) => b.intent.key !== key));
        setNote(r);
        return;
      }
      patch(key, (b) => ({ ...b, status: 'failed', progress: null, reason: r }));
    });
  }, [queue]);

  const onPick = (kind: AttachKind) => {
    setAttach(false);
    setNote(null);
    const run = kind === 'media' ? pickMedia(MAX_PICKED) : kind === 'camera' ? takePhoto() : pickFiles();
    void run.then((r) => {
      if (!r) return;
      if ('denied' in r) { setNote('Немає доступу до камери. Дозволь його в налаштуваннях телефона.'); return; }
      const { list, dropped } = addPicked([], r.files);
      if (dropped > 0) setNote('За раз — до 10 файлів.');
      if (list.length === 0) return;
      const intent = intentFor(null, `files:${taskId}`, list.map((f) => f.uri).join('\n'));
      setQueue((q) => [...q, { intent, files: list, status: 'waiting', progress: null, reason: null }]);
    });
  };

  // MM-9h2: на сервер — ім'я БЕЗ розширення (сервер доклеює розширення з нинішньої назви сам).
  const saveRename = () => {
    if (!rename) return;
    const { base, ext } = splitExt(rename.f.original_filename ?? '');
    const name = renameStem(rename.text, ext);
    if (name === '' || name === base) return;
    const attId = rename.f.id;
    setFail(null);
    void parts.act((tk) => renameTaskFile(tk, taskId, attId, name), parts.applyFiles).then((r) => {
      if (r === null) setRename(null);
      else if (r !== '') setFail(r);
    });
  };

  const remove = (f: CardFile) => {
    Alert.alert('Видалити файл?', 'Файл зникне із завдання.', [
      { text: 'Скасувати', style: 'cancel' },
      { text: 'Видалити', style: 'destructive', onPress: () => {
        setFail(null);
        void parts.act((tk) => deleteTaskFile(tk, taskId, f.id), parts.applyFiles).then((r) => { if (r !== null && r !== '') setFail(r); });
      } },
    ], { cancelable: true });
  };

  if (card.files.length === 0 && queue.length === 0 && !canAttach) return null;
  return (
    <View style={{ gap: theme.space.sm }}>
      <AppText variant="label" accessibilityRole="header">Файли</AppText>
      {card.files.map((f) => (
        rename && rename.f.id === f.id ? (
          <RenameRow key={f.id} f={f} text={rename.text} busy={parts.busy} onChange={(text) => setRename({ f, text })} onSave={saveRename}
            onCancel={() => { setRename(null); setFail(null); }} />
        ) : (
          <FileRow key={f.id} f={f} taskId={taskId} onFail={onFail} onMore={f.canManage ? () => setMenu(f) : undefined} />
        )
      ))}
      {queue.map((b) => (
        <QueueRow key={b.intent.key} b={b}
          onRetry={() => patch(b.intent.key, (x) => ({ ...x, status: 'waiting', reason: null }))}
          onDrop={() => setQueue((q) => q.filter((x) => x.intent.key !== b.intent.key))} />
      ))}
      {canAttach ? (
        <Pressable accessibilityRole="button" onPress={() => { setAttach(true); setNote(null); }}
          style={({ pressed }) => [styles.touch, pressed ? styles.pressed : null]}>
          <AppText variant="label" color="accentText">+ Файл</AppText>
        </Pressable>
      ) : null}
      {note ? <AppText variant="caption" color="danger" accessibilityLiveRegion="polite">{note}</AppText> : null}
      {fail ? <AppText variant="caption" color="danger" accessibilityLiveRegion="polite">{fail}</AppText> : null}
      {attach && canAttach ? <AttachSheet onPick={onPick} onClose={() => setAttach(false)} /> : null}
      {menu && menu.canManage ? (
        <Sheet onClose={() => setMenu(null)}>
          <Item label="Перейменувати" onPress={() => { const f = menu; setMenu(null); setFail(null); setRename({ f, text: splitExt(f.original_filename ?? '').base }); }} />
          <Item label="Видалити файл" danger onPress={() => { const f = menu; setMenu(null); remove(f); }} />
        </Sheet>
      ) : null}
    </View>
  );
}

function FileRow({ f, taskId, onFail, onMore }: { f: CardFile; taskId: string; onFail(text: string): void; onMore?: () => void }) {
  const theme = useTheme();
  const c = theme.colors;
  const k = fileKind(f);
  const thumb = useMedioraImage(k.kind === 'image' ? workItemFileUrl(taskId, f.id, true) : null);
  const file = useMedioraImage(workItemFileUrl(taskId, f.id, false));
  const going = useRef(false);
  const att = { id: Number(f.id), original_filename: f.original_filename, mime_type: f.mime_type, byte_size: f.byte_size };
  const run = (fn: typeof openAttachment) => {
    if (!file || going.current) return;
    going.current = true;
    void fn(file, att).then((r) => {
      going.current = false;
      if (r === 'failed') onFail('Не вдалося відкрити файл.');
    });
  };
  const size = fileSize(f.byte_size);
  // MM-9h2: головний рядок — назва файла (як SharedScreen), тип — у мініатюрі чи значку.
  const name = f.original_filename || 'Файл без назви';
  return (
    <View style={[styles.row, { gap: theme.space.sm }]}>
      <Pressable accessibilityRole="button" accessibilityLabel={`Файл${k.name ? ` ${k.name}` : ''}: ${name}${size ? `, ${size}` : ''}`}
        onPress={() => run(openAttachment)}
        onLongPress={onMore}
        style={({ pressed }) => [styles.row, styles.fill, styles.touch, { gap: theme.space.sm }, pressed ? styles.pressed : null]}>
        {thumb ? (
          <Image source={thumb} style={{ width: THUMB, height: THUMB, borderRadius: theme.radius.sm, backgroundColor: c.bubbleOther }}
            accessibilityIgnoresInvertColors />
        ) : <FileBadge kind={k.kind} label={k.label} size={THUMB} />}
        <View style={styles.fill}>
          <AppText numberOfLines={1} ellipsizeMode="middle">{name}</AppText>
          {size ? <AppText variant="caption" color="textMuted">{size}</AppText> : null}
        </View>
      </Pressable>
      <Pressable accessibilityRole="button" accessibilityLabel="Поділитись" onPress={() => run(shareAttachment)}
        style={({ pressed }) => [styles.iconBtn, pressed ? styles.pressed : null]}>
        <Ionicons name="share-outline" size={20} color={c.accentText} />
      </Pressable>
      {onMore ? (
        <Pressable accessibilityRole="button" accessibilityLabel="Дії з файлом" onPress={onMore}
          style={({ pressed }) => [styles.iconBtn, pressed ? styles.pressed : null]}>
          <Ionicons name="ellipsis-horizontal" size={20} color={c.accentText} />
        </Pressable>
      ) : null}
    </View>
  );
}

// Перейменування (MM-9h2, як веб): у полі — ім'я без розширення (виділено все), розширення — незмінним підписом праворуч;
// «Зберегти» неактивна, коли порожньо чи без змін.
function RenameRow({ f, text, busy, onChange, onSave, onCancel }: {
  f: CardFile; text: string; busy: boolean; onChange(t: string): void; onSave(): void; onCancel(): void;
}) {
  const theme = useTheme();
  const c = theme.colors;
  const { base, ext } = splitExt(f.original_filename ?? '');
  const [sel, setSel] = useState<{ start: number; end: number } | undefined>({ start: 0, end: base.length });
  const stem = renameStem(text, ext);
  // MM-9h (Л9): блок «поле + кнопки» — у видиме після фокусу.
  const block = useRef<ComponentRef<typeof View>>(null);
  const reveal = useRevealOnFocus(block);
  return (
    <View ref={block} style={{ gap: theme.space.sm }}>
      <View style={[styles.row, { gap: theme.space.sm }]}>
        <TextInput
          value={text}
          onChangeText={onChange}
          onFocus={reveal}
          autoFocus
          maxLength={Math.max(1, 255 - ext.length)}
          selection={sel}
          onSelectionChange={() => { if (sel) setSel(undefined); }}
          returnKeyType="done"
          onSubmitEditing={onSave}
          accessibilityLabel="Перейменувати"
          style={[styles.input, styles.fill, {
            backgroundColor: c.surface, borderColor: c.fieldBorder, borderRadius: theme.radius.md,
            paddingHorizontal: theme.space.md, paddingVertical: theme.space.sm, color: c.text, fontSize: theme.type.body.fontSize,
          }, theme.fontsLoaded ? { fontFamily: theme.type.body.fontFamily } : null]}
        />
        {ext ? <AppText color="textMuted">{ext}</AppText> : null}
      </View>
      <View style={[styles.row, { gap: theme.space.sm }]}>
        <View style={styles.fill}><Button label="Зберегти" onPress={onSave} disabled={stem === '' || stem === base} busy={busy} /></View>
        <View style={styles.fill}><Button label="Скасувати" variant="secondary" onPress={onCancel} /></View>
      </View>
    </View>
  );
}

function QueueRow({ b, onRetry, onDrop }: { b: Batch; onRetry(): void; onDrop(): void }) {
  const theme = useTheme();
  const names = b.files.length > 1 ? `${b.files[0].name} і ще ${b.files.length - 1}` : b.files[0]?.name ?? '';
  const failed = b.status === 'failed';
  return (
    <View style={{ gap: theme.space.xs }}>
      <AppText numberOfLines={1}>{names}</AppText>
      {failed ? (
        <>
          <AppText variant="caption" color="danger" accessibilityLiveRegion="polite">{b.reason ? `Не надіслано. ${b.reason}` : 'Не надіслано'}</AppText>
          <View style={[styles.row, { gap: theme.space.sm }]}>
            <View style={styles.fill}><Button label="Спробувати ще" variant="secondary" onPress={onRetry} /></View>
            <View style={styles.fill}><Button label="Прибрати" variant="secondary" onPress={onDrop} /></View>
          </View>
        </>
      ) : (
        <AppText variant="caption" color="textMuted" accessibilityLiveRegion="polite">{progressLabel(b.status === 'sending' ? b.progress : null)}</AppText>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  fill: { flex: 1 },
  row: { flexDirection: 'row', alignItems: 'center' },
  touch: { minHeight: minTouch, justifyContent: 'center' },
  input: { minHeight: minTouch, borderWidth: 1 },
  iconBtn: { minWidth: minTouch, minHeight: minTouch, alignItems: 'center', justifyContent: 'center' },
  pressed: { opacity: 0.6 },
});
