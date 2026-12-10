// MM-9b (Л7): картка завдання `/task/<id>` (артборд 3 ескізу): батьківське, назва й пігулки, поля, опис
// (RichDocView), чек-листи й підзавдання (перегляд), файли (відкрити / поділитись), співвиконавці й спостерігачі,
// нижня панель — рівно дії, дозволені сервером. Обговорення — MM-9c.
// MM-9d (Л6, Л12): правка полів на місці — лише під прапорцями картки (card.perms); запити — через t.edit (без автоповтору,
// після успіху — перечитування картки). Помилка — текст під полем чи в аркуші; успіх — аркуш закривається.
import Ionicons from '@expo/vector-icons/Ionicons';
import { router } from 'expo-router';
import { useMemo, useRef, useState, type ReactNode } from 'react';
import { ActivityIndicator, Image, Pressable, RefreshControl, ScrollView, StyleSheet, Switch, TextInput, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { openAttachment, shareAttachment } from '../media/fileShare';
import { useMedioraImage } from '../media/useMedioraImage';
import { fileKind } from '../messenger/richText';
import { fileSize } from '../messenger/threadCore';
import { discussionRoute } from '../tasks/discussion';
import { docIsEmpty, parseDoc, plainBlocks } from '../tasks/richDoc';
import { CARD_ACTION_LABELS, actionTone, planText, type CardAction, type CardChild, type CardFile, type TaskCard } from '../tasks/taskCard';
import { patchBody } from '../tasks/taskEdit';
import { patchWorkItem, workItemFileUrl } from '../tasks/tasksApi';
import { GROUP_TITLES, dueWords, statusIcon } from '../tasks/tasksCore';
import type { Person } from '../tasks/tasksCore';
import { useTaskCard, type EditResult, type TaskCardState } from '../tasks/useTaskCard';
import { useTheme } from '../theme/ThemeProvider';
import { minTouch } from '../theme/tokens';
import { AppText } from '../ui/AppText';
import { Avatar } from '../ui/Avatar';
import { Button } from '../ui/Button';
import { Screen } from '../ui/Screen';
import { ClientSheet } from './ClientSheet';
import { DueSheet } from './DueSheet';
import { FileBadge } from './FileBadge';
import { PlanSheet } from './PlanSheet';
import { RichDocView } from './RichDocView';
import { SpaceSheet } from './SpaceSheet';
import { TagsField } from './TagsField';
import { TaskReturnSheet } from './TaskReturnSheet';

const AVATAR = 24;
const THUMB = 56;
const NOTE_MS = 3000;

type Editor = 'due' | 'plan' | 'client' | 'space';

export function TaskScreen({ id }: { id: string | null }) {
  if (!id) {
    return (
      <Screen insets="bottom" centered>
        <AppText variant="subtitle" style={styles.textCenter}>Завдання недоступне.</AppText>
      </Screen>
    );
  }
  return <TaskCardView id={id} />;
}

function TaskCardView({ id }: { id: string }) {
  const theme = useTheme();
  const c = theme.colors;
  const insets = useSafeAreaInsets();
  const t = useTaskCard(id);
  const { card, notFound, error, loading, busy } = t;
  const [sheet, setSheet] = useState(false);
  const [editor, setEditor] = useState<Editor | null>(null);
  const [note, setNote] = useState<string | null>(null);
  const noteTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const showNote = (text: string) => {
    if (noteTimer.current) clearTimeout(noteTimer.current);
    setNote(text);
    noteTimer.current = setTimeout(() => { noteTimer.current = null; setNote(null); }, NOTE_MS);
  };
  const now = new Date();

  if (notFound) {
    return (
      <Screen insets="bottom" centered>
        <View style={{ gap: theme.space.md, alignItems: 'stretch' }}>
          <AppText variant="subtitle" style={styles.textCenter}>Завдання не знайдено або тобі його не видно.</AppText>
          <Button label="Назад" variant="secondary" onPress={() => { if (router.canGoBack()) router.back(); else router.replace('/tasks'); }} />
        </View>
      </Screen>
    );
  }
  if (!card) {
    return (
      <Screen insets="bottom" centered>
        {error ? (
          <View style={{ gap: theme.space.md, alignItems: 'stretch' }}>
            <AppText variant="subtitle" style={styles.textCenter}>Не вдалося завантажити завдання.</AppText>
            <Button label="Спробувати ще" onPress={() => void t.refresh()} busy={loading} />
          </View>
        ) : <ActivityIndicator color={c.accent} />}
      </Screen>
    );
  }

  const strip = note ?? t.msg;
  const onAction = (a: CardAction) => {
    if (a === 'return') setSheet(true);
    else void t.run(a);
  };
  // Правка полів картки — тіло PATCH рівно з полями, що міняються (§5.13.10).
  const patch = (body: Record<string, unknown>): Promise<EditResult> => t.edit((tk) => patchWorkItem(tk, card.id, body));

  return (
    <View style={[styles.fill, { backgroundColor: c.bg }]}>
      <ScrollView
        style={styles.fill}
        contentContainerStyle={{ padding: theme.space.lg, gap: theme.space.lg, paddingBottom: theme.space.xl }}
        refreshControl={
          <RefreshControl refreshing={loading} onRefresh={() => void t.refresh()} colors={[c.accent]} tintColor={c.accent}
            progressBackgroundColor={c.surface} />
        }
      >
        <Head card={card} now={now} t={t} patch={patch} />
        {card.partial ? (
          error ? (
            <View style={{ gap: theme.space.md }}>
              <AppText color="textMuted">Не вдалося завантажити завдання.</AppText>
              <Button label="Спробувати ще" variant="secondary" onPress={() => void t.refresh()} busy={loading} />
            </View>
          ) : <ActivityIndicator color={c.accent} />
        ) : (
          <>
            <Fields card={card} now={now} t={t} patch={patch} open={setEditor} />
            <Description card={card} onFail={showNote} />
            {card.checklists.map((cl) => <ChecklistView key={cl.id} cl={cl} />)}
            <Children list={card.children} now={now} />
            <Files list={card.files} taskId={card.id} onFail={showNote} />
            <People title="Співвиконавці" list={card.people.collaborators} />
            <People title="Спостерігачі" list={card.people.watchers} />
          </>
        )}
      </ScrollView>
      {strip ? (
        <View style={{ backgroundColor: c.elevated, borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: c.border, padding: theme.space.md }}>
          <AppText variant="caption" accessibilityLiveRegion="polite">{strip}</AppText>
        </View>
      ) : null}
      {/* MM-9c (Л13): панель є завжди — дії статусу (коли є) і «Обговорення». */}
      <View style={[styles.actions, {
        backgroundColor: c.surface, borderTopColor: c.border, gap: theme.space.sm,
        paddingHorizontal: theme.space.lg, paddingTop: theme.space.sm, paddingBottom: insets.bottom + theme.space.sm,
      }]}>
        {!card.partial ? card.actions.map((a) => (
          <ActionButton key={a} action={a} status={card.status} busy={busy} onPress={onAction} />
        )) : null}
        <DiscussionButton unread={card.discussion?.unread ?? 0} onPress={() => router.push(discussionRoute(card.id))} />
      </View>
      {sheet ? (
        <TaskReturnSheet busy={busy === 'return'} onSubmit={(comment) => t.run('return', comment)} onClose={() => setSheet(false)} />
      ) : null}
      {editor === 'due' ? (
        <DueSheet title={card.title} dueAt={card.dueAt} busy={t.editing} onSave={patch} onClose={() => setEditor(null)} />
      ) : null}
      {editor === 'plan' ? (
        <PlanSheet minutes={card.plannedMinutes} busy={t.editing} onSave={patch} onClose={() => setEditor(null)} />
      ) : null}
      {editor === 'client' ? (
        <ClientSheet current={card.clientId} busy={t.editing} onSave={patch} onClose={() => setEditor(null)} />
      ) : null}
      {editor === 'space' ? (
        <SpaceSheet current={card.spaceId} busy={t.editing} onSave={patch} onClose={() => setEditor(null)} />
      ) : null}
    </View>
  );
}

function ActionButton({ action, status, busy, onPress }: {
  action: CardAction; status: string; busy: CardAction | null; onPress(a: CardAction): void;
}) {
  const theme = useTheme();
  const c = theme.colors;
  const tone = actionTone(action, status);
  const filled = tone === 'primary';
  const bg = filled ? (action === 'complete' || action === 'accept' ? c.success : c.accent) : c.surface;
  const fg = filled ? 'onAccent' : tone === 'danger' ? 'danger' : 'accentText';
  const mine = busy === action;
  const off = busy !== null && !mine;
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityState={{ disabled: busy !== null, busy: mine }}
      disabled={busy !== null}
      onPress={() => onPress(action)}
      style={({ pressed }) => [styles.action, {
        backgroundColor: bg, borderRadius: theme.radius.md, paddingHorizontal: theme.space.md, gap: theme.space.xs,
        borderWidth: filled ? 0 : 1, borderColor: c.fieldBorder,
      }, pressed ? styles.pressed : null, off ? styles.off : null]}
    >
      {mine ? <ActivityIndicator color={c[fg]} /> : null}
      <AppText variant="label" color={fg} style={styles.textCenter}>{CARD_ACTION_LABELS[action]}</AppText>
    </Pressable>
  );
}

// MM-9c (Л13): «Обговорення» — обведена кнопка з іконкою; нових > 0 — число на значку (зовнішньому числа немає: discussion — null).
function DiscussionButton({ unread, onPress }: { unread: number; onPress(): void }) {
  const theme = useTheme();
  const c = theme.colors;
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={unread > 0 ? `Обговорення, ${unread} нових` : 'Обговорення'}
      onPress={onPress}
      style={({ pressed }) => [styles.action, styles.row, {
        backgroundColor: c.surface, borderRadius: theme.radius.md, paddingHorizontal: theme.space.md, gap: theme.space.xs,
        borderWidth: 1, borderColor: c.fieldBorder,
      }, pressed ? styles.pressed : null]}
    >
      <View>
        <Ionicons name="chatbubbles-outline" size={20} color={c.accentText} />
        {unread > 0 ? (
          <View style={[styles.discCount, { backgroundColor: c.badge, paddingHorizontal: theme.space.xs }]}>
            <AppText variant="caption" color="onAccent">{unread > 99 ? '99+' : String(unread)}</AppText>
          </View>
        ) : null}
      </View>
      <AppText variant="label" color="accentText" style={styles.textCenter}>Обговорення</AppText>
    </Pressable>
  );
}

function Head({ card, now, t, patch }: { card: TaskCard; now: Date; t: TaskCardState; patch(body: Record<string, unknown>): Promise<EditResult> }) {
  const theme = useTheme();
  const c = theme.colors;
  const icon = statusIcon(card.status);
  const due = dueWords(card.dueAt, card.isOpen, now);
  const [draft, setDraft] = useState<string | null>(null);
  const [fail, setFail] = useState<string | null>(null);
  const clean = draft?.trim() ?? '';
  const saveTitle = () => {
    if (clean === '' || t.editing) return;
    if (clean === card.title) { setDraft(null); return; }
    setFail(null);
    void patch(patchBody('title', clean)).then((r) => {
      if (r === null) setDraft(null);
      else if (typeof r === 'string' && r !== '') setFail(r);
    });
  };
  return (
    <View style={{ gap: theme.space.sm }}>
      {card.parent ? (
        <Pressable accessibilityRole="link" onPress={() => router.push(`/task/${card.parent?.id ?? ''}`)} style={styles.touch}>
          <AppText color="accentText" numberOfLines={2}>{`↑ ${card.parent.title}`}</AppText>
        </Pressable>
      ) : null}
      {draft !== null ? (
        <View style={{ gap: theme.space.sm }}>
          <TextInput
            value={draft}
            onChangeText={setDraft}
            autoFocus
            multiline
            maxLength={500}
            style={[styles.titleInput, {
              backgroundColor: c.surface, borderColor: c.fieldBorder, borderRadius: theme.radius.md,
              paddingHorizontal: theme.space.md, paddingVertical: theme.space.sm, color: c.text, fontSize: theme.type.subtitle.fontSize,
            }, theme.fontsLoaded ? { fontFamily: theme.type.subtitle.fontFamily } : null]}
          />
          {fail ? <AppText variant="caption" color="danger" accessibilityLiveRegion="polite">{fail}</AppText> : null}
          <View style={[styles.row, { gap: theme.space.sm }]}>
            <View style={styles.fill}><Button label="Зберегти" onPress={saveTitle} disabled={clean === ''} busy={t.editing} /></View>
            <View style={styles.fill}><Button label="Скасувати" variant="secondary" onPress={() => { setDraft(null); setFail(null); }} /></View>
          </View>
        </View>
      ) : card.perms.title ? (
        <Pressable accessibilityRole="button" accessibilityHint="Змінити" onPress={() => setDraft(card.title)}
          style={({ pressed }) => [styles.touch, pressed ? styles.pressed : null]}>
          <AppText variant="subtitle" accessibilityRole="header">{card.title}</AppText>
        </Pressable>
      ) : (
        <AppText variant="subtitle" accessibilityRole="header" selectable>{card.title}</AppText>
      )}
      <View style={[styles.row, styles.wrap, { gap: theme.space.sm }]}>
        <Pill>
          <Ionicons name={icon.name} size={14} color={c[icon.color]} />
          <AppText variant="caption" color={icon.color}>{card.statusTitle}</AppText>
        </Pill>
        {due ? (
          <Pill>
            <AppText variant="caption" color={due.tone === 'overdue' ? 'danger' : due.tone === 'today' ? 'warning' : 'textMuted'}>{due.text}</AppText>
          </Pill>
        ) : null}
        {card.isImportant ? (
          <Pill>
            <Ionicons name="flame" size={14} color={c.warning} />
            <AppText variant="caption" color="warning">Важливе</AppText>
          </Pill>
        ) : null}
      </View>
    </View>
  );
}

function Pill({ children }: { children: ReactNode }) {
  const theme = useTheme();
  return (
    <View style={[styles.row, styles.pill, { gap: theme.space.xs, borderColor: theme.colors.border, borderRadius: theme.radius.lg, paddingHorizontal: theme.space.sm }]}>
      {children}
    </View>
  );
}

function Section({ title, extra, children }: { title: string; extra?: string; children: ReactNode }) {
  const theme = useTheme();
  return (
    <View style={{ gap: theme.space.sm }}>
      <AppText variant="label" accessibilityRole="header">{extra ? `${title} ${extra}` : title}</AppText>
      {children}
    </View>
  );
}

// MM-9d (Л6): поле з правом — рядок-кнопка (≥ minTouch, підказка «Змінити»); без права — як у 9b.
function Field({ label, children, onPress }: { label: string; children: ReactNode; onPress?: () => void }) {
  const theme = useTheme();
  const inner = (
    <>
      <AppText color="textMuted" style={styles.fieldLabel}>{label}</AppText>
      <View style={[styles.fill, styles.fieldValue]}>{children}</View>
    </>
  );
  if (!onPress) {
    return <View style={[styles.row, styles.field, { gap: theme.space.md, borderBottomColor: theme.colors.border }]}>{inner}</View>;
  }
  return (
    <Pressable accessibilityRole="button" accessibilityHint="Змінити" onPress={onPress}
      style={({ pressed }) => [styles.row, styles.field, { gap: theme.space.md, borderBottomColor: theme.colors.border }, pressed ? styles.pressed : null]}>
      {inner}
    </Pressable>
  );
}

// MM-9d (Л6): «Важливе» і «З прийняттям» — перемикачі; простір always — прийняття увімкнено й неактивне.
function SwitchField({ label, value, disabled, onChange }: { label: string; value: boolean; disabled: boolean; onChange(v: boolean): void }) {
  const theme = useTheme();
  const c = theme.colors;
  return (
    <View style={[styles.row, styles.field, { gap: theme.space.md, borderBottomColor: c.border }]}>
      <AppText color="textMuted" style={styles.fill}>{label}</AppText>
      <Switch value={value} disabled={disabled} onValueChange={onChange} accessibilityLabel={label}
        trackColor={{ true: c.accent, false: c.fieldBorder }} />
    </View>
  );
}

function PersonChip({ p }: { p: Person | null }) {
  const theme = useTheme();
  const src = useMedioraImage(p?.avatar_url ?? null);
  if (!p) return <AppText>—</AppText>;
  return (
    <View style={[styles.row, { gap: theme.space.xs }]}>
      <Avatar name={p.name} pictureUrl={src?.uri ?? null} headers={src?.headers} colorKey={Number(p.id)} size={AVATAR} />
      <AppText numberOfLines={1} style={styles.shrink}>{p.name || '—'}</AppText>
    </View>
  );
}

function Fields({ card, now, t, patch, open }: {
  card: TaskCard; now: Date; t: TaskCardState; patch(body: Record<string, unknown>): Promise<EditResult>; open(e: Editor): void;
}) {
  const theme = useTheme();
  const p = card.people;
  const perms = card.perms;
  const day = dueWords(card.dueAt, false, now);
  const plan = planText(card.plannedMinutes);
  const [fail, setFail] = useState<string | null>(null);
  const always = card.spaceAcceptanceMode === 'always';
  const flip = (field: 'is_important' | 'needs_acceptance', v: boolean) => {
    if (t.editing) return;
    setFail(null);
    void patch(patchBody(field, v)).then((r) => { if (typeof r === 'string' && r !== '') setFail(r); });
  };
  return (
    <View>
      <Field label="Відповідальний"><PersonChip p={p.assignee} /></Field>
      <Field label="Поставив"><PersonChip p={p.author} /></Field>
      {card.needsAcceptance || p.acceptor ? <Field label="Приймає"><PersonChip p={p.acceptor} /></Field> : null}
      <Field label="Термін" onPress={perms.due ? () => open('due') : undefined}><AppText>{day ? day.text : GROUP_TITLES.none}</AppText></Field>
      <Field label="Клієнт" onPress={perms.client ? () => open('client') : undefined}><AppText>{card.clientName ?? '—'}</AppText></Field>
      <Field label="Простір" onPress={perms.space ? () => open('space') : undefined}><AppText>{card.spaceName ?? '—'}</AppText></Field>
      {perms.important ? (
        <SwitchField label="Важливе" value={card.isImportant} disabled={t.editing} onChange={(v) => flip('is_important', v)} />
      ) : null}
      {perms.acceptance ? (
        <SwitchField label="З прийняттям" value={always || card.needsAcceptance} disabled={always || t.editing}
          onChange={(v) => flip('needs_acceptance', v)} />
      ) : null}
      {fail ? <AppText variant="caption" color="danger" accessibilityLiveRegion="polite">{fail}</AppText> : null}
      {perms.tags ? (
        <Field label="Теги">
          <TagsField taskId={card.id} tags={card.tags} busy={t.editing} edit={t.edit} />
        </Field>
      ) : card.tags.length > 0 ? (
        <Field label="Теги">
          <View style={[styles.row, styles.wrap, styles.end, { gap: theme.space.xs }]}>
            {card.tags.map((tag) => (
              <View key={tag} style={[styles.tag, { backgroundColor: theme.colors.bubbleOther, borderRadius: theme.radius.sm, paddingHorizontal: theme.space.sm }]}>
                <AppText variant="caption">{tag}</AppText>
              </View>
            ))}
          </View>
        </Field>
      ) : null}
      {perms.plan ? (
        <Field label="План" onPress={() => open('plan')}><AppText>{plan ?? '—'}</AppText></Field>
      ) : plan ? <Field label="План"><AppText>{plan}</AppText></Field> : null}
    </View>
  );
}

function Description({ card, onFail }: { card: TaskCard; onFail(text: string): void }) {
  const blocks = useMemo(() => {
    const doc = parseDoc(card.doc);
    if (!docIsEmpty(doc)) return doc;
    return plainBlocks(card.description);
  }, [card.doc, card.description]);
  if (docIsEmpty(blocks)) return null;
  return (
    <Section title="Опис">
      <RichDocView blocks={blocks} taskId={card.id} onFail={onFail} />
    </Section>
  );
}

function ChecklistView({ cl }: { cl: TaskCard['checklists'][number] }) {
  const theme = useTheme();
  const c = theme.colors;
  const part = cl.total > 0 ? cl.done / cl.total : 0;
  return (
    <Section title={cl.title || 'Чек-лист'} extra={`${cl.done}/${cl.total}`}>
      <View style={[styles.bar, { backgroundColor: c.bubbleOther }]}>
        <View style={[styles.barFill, { width: `${Math.round(part * 100)}%`, backgroundColor: c.success }]} />
      </View>
      {cl.items.map((it) => (
        <View key={it.id} style={[styles.row, styles.item, { gap: theme.space.sm }]} accessible
          accessibilityRole="checkbox" accessibilityState={{ checked: it.done }} accessibilityLabel={it.title}>
          {it.done
            ? <Ionicons name="checkbox" size={20} color={c.success} />
            : <View style={[styles.box, { borderColor: c.fieldBorder, borderRadius: 4 }]} />}
          <AppText color={it.done ? 'textMuted' : 'text'} style={[styles.fill, it.done ? styles.struck : null]}>{it.title}</AppText>
        </View>
      ))}
    </Section>
  );
}

function Children({ list, now }: { list: CardChild[]; now: Date }) {
  if (list.length === 0) return null;
  const done = list.filter((x) => !x.isOpen).length;
  return (
    <Section title="Підзавдання" extra={`${done}/${list.length}`}>
      {list.map((x) => <ChildRow key={x.id} x={x} now={now} />)}
    </Section>
  );
}

function ChildRow({ x, now }: { x: CardChild; now: Date }) {
  const theme = useTheme();
  const c = theme.colors;
  const icon = statusIcon(x.status);
  const due = dueWords(x.dueAt, x.isOpen, now);
  const src = useMedioraImage(x.assignee?.avatar_url ?? null);
  return (
    <Pressable accessibilityRole="button" accessibilityLabel={[x.title, due?.text ?? '', x.assignee?.name ?? ''].filter(Boolean).join('. ')}
      onPress={() => router.push(`/task/${x.id}`)}
      style={({ pressed }) => [styles.row, styles.touch, { gap: theme.space.sm }, pressed ? styles.pressed : null]}>
      <Ionicons name={icon.name} size={20} color={c[icon.color]} />
      <View style={styles.fill}>
        <AppText numberOfLines={2}>{x.title}</AppText>
        {due ? <AppText variant="caption" color={due.tone === 'overdue' ? 'danger' : due.tone === 'today' ? 'warning' : 'textMuted'}>{due.text}</AppText> : null}
      </View>
      {x.assignee ? (
        <Avatar name={x.assignee.name} pictureUrl={src?.uri ?? null} headers={src?.headers} colorKey={Number(x.assignee.id)} size={AVATAR} />
      ) : null}
    </Pressable>
  );
}

function Files({ list, taskId, onFail }: { list: CardFile[]; taskId: string; onFail(text: string): void }) {
  if (list.length === 0) return null;
  return (
    <Section title="Файли">
      {list.map((f) => <FileRow key={f.id} f={f} taskId={taskId} onFail={onFail} />)}
    </Section>
  );
}

function FileRow({ f, taskId, onFail }: { f: CardFile; taskId: string; onFail(text: string): void }) {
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
  return (
    <View style={[styles.row, { gap: theme.space.sm }]}>
      <Pressable accessibilityRole="button" accessibilityLabel={[k.name, size].filter(Boolean).join(', ')} onPress={() => run(openAttachment)}
        style={({ pressed }) => [styles.row, styles.fill, styles.touch, { gap: theme.space.sm }, pressed ? styles.pressed : null]}>
        {thumb ? (
          <Image source={thumb} style={{ width: THUMB, height: THUMB, borderRadius: theme.radius.sm, backgroundColor: c.bubbleOther }}
            accessibilityIgnoresInvertColors />
        ) : <FileBadge kind={k.kind} label={k.label} size={THUMB} />}
        <View style={styles.fill}>
          <AppText numberOfLines={2}>{k.name}</AppText>
          {size ? <AppText variant="caption" color="textMuted">{size}</AppText> : null}
        </View>
      </Pressable>
      <Pressable accessibilityRole="button" accessibilityLabel="Поділитись" onPress={() => run(shareAttachment)}
        style={({ pressed }) => [styles.iconBtn, pressed ? styles.pressed : null]}>
        <Ionicons name="share-outline" size={20} color={c.accentText} />
      </Pressable>
    </View>
  );
}

function People({ title, list }: { title: string; list: Person[] }) {
  const theme = useTheme();
  if (list.length === 0) return null;
  return (
    <Section title={title}>
      <View style={[styles.row, styles.wrap, { gap: theme.space.md }]}>
        {list.map((p) => <PersonChip key={p.id} p={p} />)}
      </View>
    </Section>
  );
}

const styles = StyleSheet.create({
  fill: { flex: 1 },
  row: { flexDirection: 'row', alignItems: 'center' },
  wrap: { flexWrap: 'wrap' },
  shrink: { flexShrink: 1 },
  end: { justifyContent: 'flex-end' },
  textCenter: { textAlign: 'center' },
  touch: { minHeight: minTouch, justifyContent: 'center' },
  pill: { minHeight: 28, borderWidth: StyleSheet.hairlineWidth },
  field: { minHeight: minTouch, borderBottomWidth: StyleSheet.hairlineWidth },
  fieldLabel: { minWidth: 120 },
  fieldValue: { alignItems: 'flex-end' },
  titleInput: { minHeight: minTouch, maxHeight: 200, borderWidth: 1 },
  tag: { minHeight: 28, justifyContent: 'center' },
  bar: { height: 6, borderRadius: 3, overflow: 'hidden' },
  barFill: { height: 6 },
  item: { minHeight: 32 },
  box: { width: 20, height: 20, borderWidth: 2 },
  struck: { textDecorationLine: 'line-through' },
  actions: { flexDirection: 'row', flexWrap: 'wrap', borderTopWidth: StyleSheet.hairlineWidth },
  discCount: { position: 'absolute', top: -8, right: -12, minWidth: 18, borderRadius: 999, alignItems: 'center' },
  action: { minHeight: minTouch, flexGrow: 1, flexDirection: 'row', alignItems: 'center', justifyContent: 'center' },
  iconBtn: { minWidth: minTouch, minHeight: minTouch, alignItems: 'center', justifyContent: 'center' },
  pressed: { opacity: 0.6 },
  off: { opacity: 0.5 },
});
