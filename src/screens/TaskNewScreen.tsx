// MM-9f (Л8): повна форма нового завдання `/task-new` (вкладка, «Усі поля», підзавдання, з повідомлення).
// Поля — Field / SwitchField / PersonChip картки (спільні, з TaskScreen); аркуші 9d — від значення (DueSheet, PlanSheet,
// ClientSheet, SpaceSheet), люди — PeoplePicker, теги — TagsField local. Запиту правки тут немає: аркуші лише міняють форму.
// Створення — useTaskCreate (client_key, тихий повтор). Успіх — replace на картку; вихід з введеним — питання (beforeRemove).
// Зовнішньому (§5.14.4, Р60) — лише «Назва», «Опис», «Простір» (обов'язковий), «Відповідальний» (коли простір дозволяє вибір;
// кандидати — учасники простору), «Термін», «З прийняттям», «Спостерігачі» (учасники простору). Права — лише сервер (правило 403).
import Ionicons from '@expo/vector-icons/Ionicons';
import { Stack, router, useNavigation } from 'expo-router';
import { useEffect, useMemo, useRef, useState, type ComponentProps } from 'react';
import { ActivityIndicator, Alert, Pressable, StyleSheet, TextInput, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { ApiError } from '../api/http';
import { useSession } from '../auth/SessionProvider';
import { docIsEmpty, parseDoc } from '../tasks/richDoc';
import { parseCard, planText } from '../tasks/taskCard';
import {
  canCreate, createError, emptyForm, formSig, fromPrefill, putCardNote, takeDraft, type NewTaskCtx, type NewTaskForm, type Pick as Who,
} from '../tasks/taskCreate';
import { filterByName, parseMembers, type Member } from '../tasks/taskEdit';
import { getPrefill, getSpaceMembers, getWorkItem, type PrefillType } from '../tasks/tasksApi';
import { GROUP_TITLES, dueWords } from '../tasks/tasksCore';
import { useTasks } from '../tasks/TasksProvider';
import { useTaskCreate } from '../tasks/useTaskCreate';
import { useTheme } from '../theme/ThemeProvider';
import { minTouch } from '../theme/tokens';
import { AppText } from '../ui/AppText';
import { Button } from '../ui/Button';
import { KeyboardScroll, useRevealOnFocus } from '../ui/KeyboardScroll';
import { Screen } from '../ui/Screen';
import { ClientSheet } from './ClientSheet';
import { DueSheet } from './DueSheet';
import { PeoplePicker } from './PeoplePicker';
import { PlanSheet } from './PlanSheet';
import { RichDocView } from './RichDocView';
import { SpaceSheet } from './SpaceSheet';
import { TagsField } from './TagsField';
import { Field, PersonChip, Section, SwitchField } from './TaskScreen';

const MAX_TITLE = 500;

// Подія beforeRemove стека (react-navigation під expo-router) — вузький тип без прямого імпорту пакета навігації.
type BeforeRemoveNav = {
  addListener(type: 'beforeRemove', cb: (e: { preventDefault(): void; data: { action: unknown } }) => void): () => void;
  dispatch(action: unknown): void;
};

type Editor = 'due'| 'plan' | 'client' | 'space' | 'assignee' | 'acceptor' | 'collaborator' | 'watcher';

export function TaskNewScreen({ ctx }: { ctx: NewTaskCtx | null }) {
  const { external } = useTasks();
  // Зовнішньому parent_id і from: work_item закрито (§5.14.4) — такої форми для нього немає.
  if (!ctx || (external && (ctx.kind === 'sub' || ctx.kind === 'work_item'))) {
    return (
      <Screen insets="bottom" centered>
        <AppText variant="subtitle" style={styles.textCenter}>Завдання недоступне.</AppText>
      </Screen>
    );
  }
  return <NewTaskView ctx={ctx} external={external} />;
}

// MM-9h (Л9): поле форми — у видиме після фокусу (усередині KeyboardScroll; наявний onFocus — зберігається).
function FormInput(props: ComponentProps<typeof TextInput>) {
  const reveal = useRevealOnFocus();
  const { onFocus } = props;
  return <TextInput {...props} onFocus={(e) => { reveal(); onFocus?.(e); }} />;
}

function NewTaskView({ ctx, external }: { ctx: NewTaskCtx; external: boolean }) {
  const theme = useTheme();
  const c = theme.colors;
  const insets = useSafeAreaInsets();
  const navigation = useNavigation() as unknown as BeforeRemoveNav;
  const { session, state } = useSession();
  const meId = state.kind === 'signedIn' ? state.user.id : null;
  const [init] = useState(() => {
    const me: Who | null = state.kind === 'signedIn' ? { id: state.user.id, name: state.user.name, avatar_url: null } : null;
    const empty = emptyForm(me, external);
    const draft = takeDraft();
    return { form: draft ?? empty, empty, draft: draft !== null, base: formSig(empty) };
  });
  const [form, setForm] = useState<NewTaskForm>(init.form);
  const base = useRef(init.base);
  const [editor, setEditor] = useState<Editor | null>(null);
  const [fail, setFail] = useState<string | null>(null);
  const { submit, busy } = useTaskCreate();
  const done = useRef(false);

  // MM-9f (Л10, коміт Б): з повідомлення — спершу передзаповнення сервера (колесо замість полів); помилка — текст і «Спробувати ще».
  // Відповідь для іншого повідомлення (інший ключ) — геть; передзаповнене — нова точка відліку «введеного».
  const fromKey = ctx.kind === 'conversation' || ctx.kind === 'work_item' ? `${ctx.kind}|${ctx.id}|${ctx.anchor}` : null;
  const [pre, setPre] = useState<'loading' | 'ready' | { error: string }>(fromKey ? 'loading' : 'ready');
  const [tick, setTick] = useState(0);
  useEffect(() => {
    if (!fromKey) return undefined;
    const [type, id, anchor] = fromKey.split('|') as [PrefillType, string, string];
    let live = true;
    setPre('loading');
    session.authed((t) => getPrefill(t, type, id, anchor)).then((raw) => {
      if (!live) return;
      const next = fromPrefill(raw, init.empty, external);
      const clean = next.doc !== null && docIsEmpty(parseDoc(next.doc)) ? { ...next, doc: null } : next;
      base.current = formSig(clean);
      setForm(clean);
      setPre('ready');
    }, (e: unknown) => {
      if (!live) return;
      const er = e instanceof ApiError ? e : null;
      setPre({ error: createError(er?.code ?? null, er?.status ?? null, { message: er && er.message !== er.code ? er.message : null }) });
    });
    return () => { live = false; };
  }, [fromKey, tick, session, external, init.empty]);

  // Підзавдання без назви батька в параметрі — назва з картки батька.
  const [parentTitle, setParentTitle] = useState<string | null>(ctx.kind === 'sub' ? ctx.parentTitle : null);
  const parentId = ctx.kind === 'sub' && !ctx.parentTitle ? ctx.parentId : null;
  useEffect(() => {
    if (!parentId) return undefined;
    let live = true;
    session.authed((t) => getWorkItem(t, parentId)).then((raw) => {
      const card = parseCard(raw, external);
      if (live && card) setParentTitle(card.title);
    }, () => {});
    return () => { live = false; };
  }, [parentId, session, external]);

  const ready = canCreate(form, external) && pre === 'ready';
  const upd = (patch: Partial<NewTaskForm>) => { setFail(null); setForm((f) => ({ ...f, ...patch })); };

  // Вихід з введеним — питання; після успішного створення — без питання.
  const dirty = useRef(false);
  dirty.current = formSig(form) !== base.current;
  useEffect(() => navigation.addListener('beforeRemove', (e) => {
    if (done.current || !dirty.current) return;
    e.preventDefault();
    Alert.alert('Відкинути нове завдання?', 'Введене не збережеться.', [
      { text: 'Лишитись', style: 'cancel' },
      { text: 'Відкинути', style: 'destructive', onPress: () => navigation.dispatch(e.data.action) },
    ]);
  }), [navigation]);

  const create = () => {
    if (!ready || busy) return;
    setFail(null);
    void submit(form, ctx).then((r) => {
      if ('error' in r) { if (r.error !== '') setFail(r.error); return; }
      if (r.note) putCardNote(r.id, r.note);
      done.current = true;
      router.replace(`/task/${r.id}`);
    });
  };

  // Люди зовнішнього — лише учасники вибраного простору (як картка 9d); без простору — додавати нікого.
  const spaceId = form.space?.id ?? null;
  const memberCache = useRef<{ spaceId: string; list: Member[] } | null>(null);
  const source = useMemo(() => {
    if (!external || !spaceId) return undefined;
    return async (q: string): Promise<Member[]> => {
      const kept = memberCache.current;
      let list = kept && kept.spaceId === spaceId ? kept.list : null;
      if (!list) {
        list = parseMembers(await session.authed((t) => getSpaceMembers(t, spaceId)), meId);
        memberCache.current = { spaceId, list };
      }
      return filterByName(list, q);
    };
  }, [external, spaceId, session, meId]);
  const canPick = !external || source !== undefined;

  const docBlocks = useMemo(() => (form.doc !== null ? parseDoc(form.doc) : []), [form.doc]);
  const showDoc = form.doc !== null && !docIsEmpty(docBlocks);
  const always = form.space?.acceptanceMode === 'always';
  const day = dueWords(form.dueAt, false, new Date());
  const plan = planText(form.plannedMinutes);
  const toWho = (u: { user_id: number; name: string; avatar_url: string | null }): Who => ({ id: String(u.user_id), name: u.name, avatar_url: u.avatar_url });
  const idSet = (list: readonly (Who | null)[]) => new Set(list.filter((p): p is Who => p !== null).map((p) => Number(p.id)));
  const addTo = (key: 'collaborators' | 'watchers', people: Who[]) =>
    setForm((f) => ({ ...f, [key]: [...f[key], ...people.filter((p) => !f[key].some((x) => x.id === p.id))] }));
  const dropFrom = (key: 'collaborators' | 'watchers', p: Who) => setForm((f) => ({ ...f, [key]: f[key].filter((x) => x.id !== p.id) }));
  const ok = () => Promise.resolve(null);

  const createBtn = (
    <Pressable accessibilityRole="button" accessibilityLabel="Створити" accessibilityState={{ disabled: !ready || busy }}
      disabled={!ready || busy} onPress={create} hitSlop={theme.space.xs}
      style={({ pressed }) => [styles.headerBtn, !ready ? styles.off : null, pressed ? styles.pressed : null]}>
      {busy ? <ActivityIndicator color={c.accent} /> : <AppText variant="label" color="accentText">Створити</AppText>}
    </Pressable>
  );

  return (
    <View style={[styles.fill, { backgroundColor: c.bg }]}>
      <Stack.Screen options={{ title: ctx.kind === 'sub' ? 'Нове підзавдання' : 'Нове завдання', headerRight: () => createBtn }} />
      {/* MM-9h (Л8): KeyboardScroll — відступ клавіатури й прокрутка до поля (ручний відступ — геть, без подвоєння). */}
      <KeyboardScroll style={styles.fill}
        contentContainerStyle={{ padding: theme.space.lg, gap: theme.space.lg, paddingBottom: insets.bottom + theme.space.xl }}>
        {ctx.kind === 'sub' && parentTitle ? (
          <AppText variant="caption" color="textMuted" numberOfLines={2}>{`↑ ${parentTitle}`}</AppText>
        ) : null}
        {fromKey ? <AppText variant="caption" color="textMuted">З повідомлення</AppText> : null}
        {pre === 'loading' ? <ActivityIndicator color={c.accent} accessibilityLabel="Завантаження…" /> : null}
        {typeof pre === 'object' ? (
          <View style={{ gap: theme.space.md }}>
            <AppText color="danger" accessibilityLiveRegion="polite">{pre.error}</AppText>
            <Button label="Спробувати ще" variant="secondary" onPress={() => setTick((n) => n + 1)} />
          </View>
        ) : null}
        {pre === 'ready' ? (<>
        <Section title="Назва">
          <FormInput
            value={form.title}
            onChangeText={(v) => upd({ title: v })}
            autoFocus={!init.draft}
            multiline
            maxLength={MAX_TITLE}
            accessibilityLabel="Назва"
            style={[styles.input, {
              backgroundColor: c.surface, borderColor: c.fieldBorder, borderRadius: theme.radius.md,
              paddingHorizontal: theme.space.md, color: c.text, fontSize: theme.type.body.fontSize,
            }, theme.fontsLoaded ? { fontFamily: theme.type.body.fontFamily } : null]}
          />
        </Section>
        <Section title="Опис">
          {showDoc ? (
            <View style={{ gap: theme.space.sm }}>
              <RichDocView blocks={docBlocks} taskId={ctx.kind === 'work_item' ? ctx.id : ''} onFail={setFail} />
              <Pressable accessibilityRole="button" onPress={() => upd({ doc: null })}
                style={({ pressed }) => [styles.touch, pressed ? styles.pressed : null]}>
                <AppText variant="label" color="danger">Прибрати опис</AppText>
              </Pressable>
            </View>
          ) : (
            <FormInput
              value={form.description}
              onChangeText={(v) => upd({ description: v, doc: null })}
              multiline
              accessibilityLabel="Опис"
              style={[styles.input, styles.desc, {
                backgroundColor: c.surface, borderColor: c.fieldBorder, borderRadius: theme.radius.md,
                paddingHorizontal: theme.space.md, color: c.text, fontSize: theme.type.body.fontSize,
              }, theme.fontsLoaded ? { fontFamily: theme.type.body.fontFamily } : null]}
            />
          )}
        </Section>
        <View>
          {!external || form.space?.chooseAssignee ? (
            <Field label="Відповідальний" onPress={canPick ? () => setEditor('assignee') : undefined}><PersonChip p={form.assignee} /></Field>
          ) : null}
          <Field label="Термін" onPress={() => setEditor('due')}><AppText>{day ? day.text : GROUP_TITLES.none}</AppText></Field>
          <Field label="Простір" onPress={() => setEditor('space')}><AppText>{form.space?.name ?? '—'}</AppText></Field>
          {!external ? (
            <>
              <Field label="Клієнт" onPress={() => setEditor('client')}><AppText>{form.client?.name ?? '—'}</AppText></Field>
              <Field label="Приймає" onPress={() => setEditor('acceptor')}><PersonChip p={form.acceptor} /></Field>
            </>
          ) : null}
          <SwitchField label="З прийняттям" value={always || form.needsAcceptance} disabled={always}
            onChange={(v) => upd({ needsAcceptance: v })} />
          {!external ? (
            <PeopleField label="Співвиконавці" list={form.collaborators} onAdd={() => setEditor('collaborator')} onRemove={(p) => dropFrom('collaborators', p)} />
          ) : null}
          <PeopleField label="Спостерігачі" list={form.watchers} onAdd={canPick ? () => setEditor('watcher') : undefined}
            onRemove={(p) => dropFrom('watchers', p)} />
          {!external ? (
            <>
              <Field label="План" onPress={() => setEditor('plan')}><AppText>{plan ?? '—'}</AppText></Field>
              <SwitchField label="Важливе" value={form.important} disabled={false} onChange={(v) => upd({ important: v })} />
              <Field label="Теги">
                <TagsField tags={form.tags} busy={busy} local={{ onChange: (tags) => upd({ tags }) }} />
              </Field>
            </>
          ) : null}
        </View>
        {fail ? <AppText variant="caption" color="danger" accessibilityLiveRegion="polite">{fail}</AppText> : null}
        <Button label="Створити" onPress={create} disabled={!ready} busy={busy} />
        </>) : null}
      </KeyboardScroll>
      {editor === 'due' ? (
        <DueSheet title={form.title.trim() || 'Нове завдання'} dueAt={form.dueAt} busy={false}
          onSave={(b) => { upd({ dueAt: b.due_at }); return ok(); }} onClose={() => setEditor(null)} />
      ) : null}
      {editor === 'plan' && !external ? (
        <PlanSheet minutes={form.plannedMinutes} busy={false}
          onSave={(b) => { upd({ plannedMinutes: b.planned_minutes }); return ok(); }} onClose={() => setEditor(null)} />
      ) : null}
      {editor === 'client' && !external ? (
        <ClientSheet current={form.client?.id ?? null} busy={false} onClose={() => setEditor(null)}
          onSave={(b, chosen) => {
            if (b.client_id === null) upd({ client: null, clientNone: true });
            else upd({ client: { id: b.client_id, name: chosen?.name ?? '—' }, clientNone: false });
            return ok();
          }} />
      ) : null}
      {editor === 'space' ? (
        <SpaceSheet current={form.space?.id ?? null} busy={false} required={external} onClose={() => setEditor(null)}
          onSave={(b, chosen) => {
            const sp = chosen ? { id: chosen.id, name: chosen.name, acceptanceMode: chosen.acceptanceMode, chooseAssignee: chosen.chooseAssignee } : null;
            // Зовнішньому люди — учасники простору: інший простір — вибір людей скинуто.
            if (external) upd({ space: sp, watchers: sp?.id === form.space?.id ? form.watchers : [], assignee: sp?.id === form.space?.id ? form.assignee : null });
            else upd({ space: sp });
            return ok();
          }} />
      ) : null}
      {editor === 'assignee' ? (
        <PeoplePicker title="Відповідальний" single source={source} includeMe excludedNote="уже обрано" exclude={idSet([form.assignee])} confirmLabel={() => 'Відповідальний'}
          onConfirm={(_ids, people) => { if (people[0]) upd({ assignee: toWho(people[0]) }); return ok(); }} onClose={() => setEditor(null)} />
      ) : null}
      {editor === 'acceptor' && !external ? (
        <PeoplePicker title="Приймає" single includeMe={!external} excludedNote="уже обрано" exclude={idSet([form.acceptor])} confirmLabel={() => 'Приймає'}
          onConfirm={(_ids, people) => { if (people[0]) upd({ acceptor: toWho(people[0]) }); return ok(); }} onClose={() => setEditor(null)} />
      ) : null}
      {editor === 'collaborator' && !external ? (
        <PeoplePicker title="Співвиконавці" includeMe={!external} excludedNote="уже обрано" exclude={idSet(form.collaborators)} confirmLabel={(n) => (n > 0 ? 'Додати (' + n + ')' : 'Додати')}
          onConfirm={(_ids, people) => { addTo('collaborators', people.map(toWho)); return ok(); }} onClose={() => setEditor(null)} />
      ) : null}
      {editor === 'watcher' ? (
        <PeoplePicker title="Спостерігачі" source={source} includeMe={!external} excludedNote="уже обрано" exclude={idSet(form.watchers)} confirmLabel={(n) => (n > 0 ? 'Додати (' + n + ')' : 'Додати')}
          onConfirm={(_ids, people) => { addTo('watchers', people.map(toWho)); return ok(); }} onClose={() => setEditor(null)} />
      ) : null}
    </View>
  );
}

// Люди форми: чипи з «×»; тап по рядку — додати (PeoplePicker).
function PeopleField({ label, list, onAdd, onRemove }: { label: string; list: Who[]; onAdd?: () => void; onRemove(p: Who): void }) {
  const theme = useTheme();
  return (
    <Field label={label} onPress={onAdd}>
      {list.length === 0 ? <AppText>—</AppText> : (
        <View style={[styles.row, styles.wrap, styles.end, { gap: theme.space.sm }]}>
          {list.map((p) => (
            <View key={p.id} style={[styles.row, { gap: theme.space.xs }]}>
              <PersonChip p={p} />
              <Pressable accessibilityRole="button" accessibilityLabel={`Прибрати ${p.name}`} onPress={() => onRemove(p)} hitSlop={theme.space.xs}
                style={({ pressed }) => [styles.x, pressed ? styles.pressed : null]}>
                <Ionicons name="close" size={18} color={theme.colors.textMuted} />
              </Pressable>
            </View>
          ))}
        </View>
      )}
    </Field>
  );
}

const styles = StyleSheet.create({
  fill: { flex: 1 },
  row: { flexDirection: 'row', alignItems: 'center' },
  wrap: { flexWrap: 'wrap' },
  end: { justifyContent: 'flex-end' },
  textCenter: { textAlign: 'center' },
  touch: { minHeight: minTouch, justifyContent: 'center' },
  input: { minHeight: minTouch, maxHeight: 200, borderWidth: 1, textAlignVertical: 'top', paddingVertical: 10 },
  desc: { minHeight: 96 },
  headerBtn: { minWidth: minTouch, minHeight: minTouch, alignItems: 'center', justifyContent: 'center' },
  x: { minWidth: 28, minHeight: 28, alignItems: 'center', justifyContent: 'center' },
  off: { opacity: 0.5 },
  pressed: { opacity: 0.6 },
});
