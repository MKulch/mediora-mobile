// MM-9e (Л7): чек-листи на картці завдання (§5.13.12) — замість перегляду 9b (заголовок, «N/M», смужка, пункти — як були).
// Права — лише card.perms (правило 403): perms.tick — відмітка (зовнішньому з can_tick — тілом рівно { is_done }),
// perms.checklist — решта: правка на місці, аркуш дій (довгий тап), «+ Пункт», «+ Чек-лист».
// Відмітка — одразу на екрані, при відмові — назад. Створення — parts.create з наміром intentFor (client_key, тихий повтор);
// PATCH / DELETE — parts.act без автоповтору. Відповідь — повний стан чек-листів (applyChecklists), без GET.
// Помилка — текстом під списком, якого стосується (⛔ Alert для помилок).
// MM-9h (Л9, Л10): кожне поле — onFocus={useRevealOnFocus(блок)} (поле + помилка + кнопки над клавіатурою, KeyboardScroll картки);
// новий чек-лист — одразу поле «+ Пункт» у фокусі (новий id — якого не було до запиту; не визначено однозначно — без автовідкриття).
import Ionicons from '@expo/vector-icons/Ionicons';
import { useEffect, useRef, useState, type ComponentRef, type RefObject } from 'react';
import { Alert, Pressable, StyleSheet, TextInput, View, type AccessibilityActionEvent } from 'react-native';

import { intentFor, type Intent } from '../tasks/intentKey';
import { reorderPatches, type CardChecklist, type CardChecklistItem, type TaskCard } from '../tasks/taskCard';
import type { Perms } from '../tasks/taskEdit';
import { addChecklist, addChecklistItem, deleteChecklist, deleteChecklistItem, patchChecklistItem, renameChecklist } from '../tasks/tasksApi';
import type { TaskParts } from '../tasks/useTaskParts';
import { useTheme } from '../theme/ThemeProvider';
import { minTouch } from '../theme/tokens';
import { AppText } from '../ui/AppText';
import { Button } from '../ui/Button';
import { useRevealOnFocus } from '../ui/KeyboardScroll';
import { Item, Sheet } from './TaskMoreSheet';

type Report = (r: string | null) => void;

export function ChecklistBlock({ card, parts }: { card: TaskCard; parts: TaskParts }) {
  const theme = useTheme();
  const perms = card.perms;
  const [draft, setDraft] = useState<string | null>(null);
  const [fail, setFail] = useState<string | null>(null);
  const [sending, setSending] = useState(false);
  const intent = useRef<Intent | null>(null);
  const newBlock = useRef<ComponentRef<typeof View>>(null);
  const revealNew = useRevealOnFocus(newBlock);
  // Л10: id списків до запиту; після успіху — новий список (рівно один) відкриває «+ Пункт».
  const before = useRef<Set<string> | null>(null);
  const [added, setAdded] = useState(false);
  const [autoAdd, setAutoAdd] = useState<string | null>(null);
  useEffect(() => {
    if (!added) return;
    setAdded(false);
    const prev = before.current;
    before.current = null;
    if (!prev) return;
    const fresh = card.checklists.filter((cl) => !prev.has(cl.id));
    if (fresh.length === 1) setAutoAdd(fresh[0].id);
  }, [added, card.checklists]);
  if (card.checklists.length === 0 && !perms.checklist) return null;

  // Новий список: порожня назва — можна (назву дасть сервер).
  const addList = () => {
    if (draft === null || sending) return;
    const title = draft.trim();
    const it = intentFor(parts.keep(intent.current), `checklists:${card.id}`, title);
    intent.current = it;
    setFail(null);
    setSending(true);
    before.current = new Set(card.checklists.map((cl) => cl.id));
    void parts.create(it, (tk, key) => addChecklist(tk, card.id, title === '' ? null : title, key), parts.applyChecklists).then((r) => {
      setSending(false);
      if (r === null) { intent.current = null; setDraft(null); setAdded(true); }
      else if (r !== '') setFail(r);
    });
  };

  return (
    <View style={{ gap: theme.space.lg }}>
      {card.checklists.map((cl) => (
        <ListView key={cl.id} cl={cl} taskId={card.id} perms={perms} parts={parts}
          autoAdd={autoAdd === cl.id} onAutoAdd={() => setAutoAdd(null)} />
      ))}
      {perms.checklist ? (
        draft === null ? (
          <Pressable accessibilityRole="button" onPress={() => { setDraft(''); setFail(null); }}
            style={({ pressed }) => [styles.touch, pressed ? styles.pressed : null]}>
            <AppText variant="label" color="accentText">+ Чек-лист</AppText>
          </Pressable>
        ) : (
          <View ref={newBlock} style={{ gap: theme.space.sm }}>
            <Field value={draft} onChange={setDraft} placeholder="Назва чек-листа" onSubmit={addList} onFocus={revealNew} />
            {fail ? <AppText variant="caption" color="danger" accessibilityLiveRegion="polite">{fail}</AppText> : null}
            <View style={[styles.row, { gap: theme.space.sm }]}>
              <View style={styles.fill}><Button label="Додати" onPress={addList} busy={sending} /></View>
              <View style={styles.fill}><Button label="Скасувати" variant="secondary" onPress={() => { setDraft(null); setFail(null); }} /></View>
            </View>
          </View>
        )
      ) : null}
    </View>
  );
}

function ListView({ cl, taskId, perms, parts, autoAdd, onAutoAdd }: {
  cl: CardChecklist; taskId: string; perms: Perms; parts: TaskParts; autoAdd: boolean; onAutoAdd(): void;
}) {
  const theme = useTheme();
  const c = theme.colors;
  const [pending, setPending] = useState<Record<string, boolean>>({});
  const ticking = useRef(new Set<string>());
  const [fail, setFail] = useState<string | null>(null);
  const [menu, setMenu] = useState<{ kind: 'list' } | { kind: 'item'; id: string } | null>(null);
  // id: null — назва списку; інакше — пункт.
  const [rename, setRename] = useState<{ id: string | null; text: string } | null>(null);
  const [adding, setAdding] = useState<string | null>(null);
  const [sending, setSending] = useState(false);
  const intent = useRef<Intent | null>(null);
  const input = useRef<ComponentRef<typeof TextInput>>(null);
  const addBlock = useRef<ComponentRef<typeof View>>(null);
  const revealAdd = useRevealOnFocus(addBlock);
  useEffect(() => {
    if (!autoAdd || !perms.checklist) return;
    onAutoAdd();
    setAdding('');
    setFail(null);
  }, [autoAdd, perms.checklist, onAutoAdd]);

  const doneOf = (it: CardChecklistItem): boolean => pending[it.id] ?? it.done;
  const done = cl.items.filter(doneOf).length;
  const part = cl.total > 0 ? done / cl.total : 0;
  const report: Report = (r) => { if (typeof r === 'string' && r !== '') setFail(r); };

  // Відмітка: тіло рівно { is_done }; поки запит цього пункту йде — повторний тап ігнорується; відмова — назад.
  const tick = (it: CardChecklistItem) => {
    if (!perms.tick || ticking.current.has(it.id)) return;
    const v = !doneOf(it);
    ticking.current.add(it.id);
    setPending((p) => ({ ...p, [it.id]: v }));
    setFail(null);
    void parts.act((tk) => patchChecklistItem(tk, taskId, it.id, { is_done: v }), parts.applyChecklists, { lock: 'tick:' + it.id }).then((r) => {
      ticking.current.delete(it.id);
      setPending((p) => { const n = { ...p }; delete n[it.id]; return n; });
      report(r);
    });
  };

  const saveRename = () => {
    if (!rename) return;
    const text = rename.text.trim();
    if (text === '') return;
    const id = rename.id;
    setFail(null);
    void parts.act((tk) => (id === null ? renameChecklist(tk, taskId, cl.id, text) : patchChecklistItem(tk, taskId, id, { title: text })),
      parts.applyChecklists).then((r) => { if (r === null) setRename(null); else report(r); });
  };

  // «Вгору» / «Вниз»: PATCH sort_order по одному, послідовно; перша помилка — стоп, текст, тихо перечитати картку.
  const move = (id: string, dir: 'up' | 'down') => {
    const patches = reorderPatches(cl.items, id, dir);
    if (patches.length === 0) return;
    setFail(null);
    void parts.act(async (tk) => {
      let last: unknown = null;
      for (const p of patches) last = await patchChecklistItem(tk, taskId, p.itemId, { sort_order: p.sortOrder });
      return last;
    }, parts.applyChecklists, { rereadOnError: true }).then(report);
  };

  const removeItem = (id: string) => {
    setFail(null);
    void parts.act((tk) => deleteChecklistItem(tk, taskId, id), parts.applyChecklists).then(report);
  };

  const removeList = () => {
    Alert.alert('Видалити чек-лист?', 'Разом з усіма пунктами.', [
      { text: 'Скасувати', style: 'cancel' },
      { text: 'Видалити', style: 'destructive', onPress: () => {
        setFail(null);
        void parts.act((tk) => deleteChecklist(tk, taskId, cl.id), parts.applyChecklists).then(report);
      } },
    ], { cancelable: true });
  };

  // «+ Пункт»: Enter з непорожнім — створити; успіх — поле порожнє й у фокусі (кілька пунктів поспіль); помилка — введене лишається.
  const addItem = () => {
    if (adding === null || sending) return;
    const title = adding.trim();
    if (title === '') return;
    const it = intentFor(parts.keep(intent.current), `items:${taskId}:${cl.id}`, title);
    intent.current = it;
    setFail(null);
    setSending(true);
    void parts.create(it, (tk, key) => addChecklistItem(tk, taskId, cl.id, title, key), parts.applyChecklists).then((r) => {
      setSending(false);
      if (r === null) {
        intent.current = null;
        setAdding((cur) => (cur !== null && cur.trim() === title ? '' : cur));
        input.current?.focus();
      } else if (r !== '') setFail(r);
    });
  };

  const itemActions = (i: number) => [
    { name: 'rename', label: 'Перейменувати' },
    ...(i > 0 ? [{ name: 'up', label: 'Вгору' }] : []),
    ...(i < cl.items.length - 1 ? [{ name: 'down', label: 'Вниз' }] : []),
    { name: 'delete', label: 'Видалити пункт' },
  ];
  const onItemAction = (it: CardChecklistItem) => (e: AccessibilityActionEvent) => {
    const a = e.nativeEvent.actionName;
    if (a === 'rename') setRename({ id: it.id, text: it.title });
    else if (a === 'up' || a === 'down') move(it.id, a);
    else if (a === 'delete') removeItem(it.id);
  };
  const menuItem = menu?.kind === 'item' ? cl.items.findIndex((x) => x.id === menu.id) : -1;
  const close = () => setMenu(null);

  const head = `${cl.title || 'Чек-лист'} ${done}/${cl.total}`;
  return (
    <View style={{ gap: theme.space.sm }}>
      {rename && rename.id === null ? (
        <EditRow text={rename.text} busy={parts.busy} onChange={(text) => setRename({ id: null, text })} onSave={saveRename}
          onCancel={() => setRename(null)} />
      ) : perms.checklist ? (
        <Pressable accessibilityRole="header" onLongPress={() => setMenu({ kind: 'list' })}
          accessibilityActions={[{ name: 'rename', label: 'Перейменувати список' }, { name: 'delete', label: 'Видалити список' }]}
          onAccessibilityAction={(e) => {
            if (e.nativeEvent.actionName === 'rename') setRename({ id: null, text: cl.title });
            else if (e.nativeEvent.actionName === 'delete') removeList();
          }}
          style={({ pressed }) => [styles.touch, pressed ? styles.pressed : null]}>
          <AppText variant="label">{head}</AppText>
        </Pressable>
      ) : (
        <AppText variant="label" accessibilityRole="header">{head}</AppText>
      )}
      <View style={[styles.bar, { backgroundColor: c.bubbleOther }]}>
        <View style={[styles.barFill, { width: `${Math.round(part * 100)}%`, backgroundColor: c.success }]} />
      </View>
      {cl.items.map((it, i) => {
        const d = doneOf(it);
        const box = d
          ? <Ionicons name="checkbox" size={20} color={c.success} />
          : <View style={[styles.box, { borderColor: c.fieldBorder, borderRadius: 4 }]} />;
        return (
          <View key={it.id} style={[styles.row, styles.item, { gap: theme.space.xs }]}>
            {perms.tick ? (
              <Pressable accessibilityRole="checkbox" accessibilityState={{ checked: d }} accessibilityLabel={it.title} onPress={() => tick(it)}
                style={({ pressed }) => [styles.boxTouch, pressed ? styles.pressed : null]}>
                {box}
              </Pressable>
            ) : (
              <View accessible accessibilityRole="checkbox" accessibilityState={{ checked: d }} accessibilityLabel={it.title} style={styles.boxTouch}>
                {box}
              </View>
            )}
            {rename && rename.id === it.id ? (
              <View style={styles.fill}>
                <EditRow text={rename.text} busy={parts.busy} onChange={(text) => setRename({ id: it.id, text })} onSave={saveRename}
                  onCancel={() => setRename(null)} />
              </View>
            ) : perms.checklist ? (
              <Pressable accessibilityRole="button" accessibilityHint="Змінити" onPress={() => setRename({ id: it.id, text: it.title })}
                onLongPress={() => setMenu({ kind: 'item', id: it.id })}
                accessibilityActions={itemActions(i)} onAccessibilityAction={onItemAction(it)}
                style={({ pressed }) => [styles.fill, styles.touch, pressed ? styles.pressed : null]}>
                <AppText color={d ? 'textMuted' : 'text'} style={d ? styles.struck : null}>{it.title}</AppText>
              </Pressable>
            ) : (
              <AppText color={d ? 'textMuted' : 'text'} style={[styles.fill, d ? styles.struck : null]}>{it.title}</AppText>
            )}
          </View>
        );
      })}
      {perms.checklist ? (
        adding === null ? (
          <Pressable accessibilityRole="button" onPress={() => { setAdding(''); setFail(null); }}
            style={({ pressed }) => [styles.touch, pressed ? styles.pressed : null]}>
            <AppText variant="label" color="accentText">+ Пункт</AppText>
          </Pressable>
        ) : (
          <View ref={addBlock} style={{ gap: theme.space.sm }}>
            <Field inputRef={input} value={adding} onChange={setAdding} onSubmit={addItem} label="+ Пункт" onFocus={revealAdd}
              onBlur={() => setAdding((cur) => (cur !== null && cur.trim() === '' ? null : cur))} />
            {fail ? <AppText variant="caption" color="danger" accessibilityLiveRegion="polite">{fail}</AppText> : null}
          </View>
        )
      ) : null}
      {fail && !(perms.checklist && adding !== null) ? <AppText variant="caption" color="danger" accessibilityLiveRegion="polite">{fail}</AppText> : null}
      {menu?.kind === 'list' ? (
        <Sheet onClose={close}>
          <Item label="Перейменувати список" onPress={() => { close(); setRename({ id: null, text: cl.title }); }} />
          <Item label="Видалити список" danger onPress={() => { close(); removeList(); }} />
        </Sheet>
      ) : null}
      {menu?.kind === 'item' && menuItem >= 0 ? (
        <Sheet onClose={close}>
          <Item label="Перейменувати" onPress={() => { close(); setRename({ id: cl.items[menuItem].id, text: cl.items[menuItem].title }); }} />
          {menuItem > 0 ? <Item label="Вгору" onPress={() => { close(); move(cl.items[menuItem].id, 'up'); }} /> : null}
          {menuItem < cl.items.length - 1 ? <Item label="Вниз" onPress={() => { close(); move(cl.items[menuItem].id, 'down'); }} /> : null}
          <Item label="Видалити пункт" danger onPress={() => { close(); removeItem(cl.items[menuItem].id); }} />
        </Sheet>
      ) : null}
    </View>
  );
}

// Правка назви на місці: порожня після trim — «Зберегти» неактивна.
function EditRow({ text, busy, onChange, onSave, onCancel }: {
  text: string; busy: boolean; onChange(t: string): void; onSave(): void; onCancel(): void;
}) {
  const theme = useTheme();
  const block = useRef<ComponentRef<typeof View>>(null);
  const reveal = useRevealOnFocus(block);
  return (
    <View ref={block} style={{ gap: theme.space.sm }}>
      <Field value={text} onChange={onChange} onSubmit={onSave} onFocus={reveal} />
      <View style={[styles.row, { gap: theme.space.sm }]}>
        <View style={styles.fill}><Button label="Зберегти" onPress={onSave} disabled={text.trim() === ''} busy={busy} /></View>
        <View style={styles.fill}><Button label="Скасувати" variant="secondary" onPress={onCancel} /></View>
      </View>
    </View>
  );
}

function Field({ value, onChange, onSubmit, placeholder, label, inputRef, onBlur, onFocus }: {
  value: string; onChange(t: string): void; onSubmit(): void; placeholder?: string; label?: string;
  inputRef?: RefObject<ComponentRef<typeof TextInput> | null>; onBlur?: () => void; onFocus: () => void;
}) {
  const theme = useTheme();
  const c = theme.colors;
  return (
    <TextInput
      ref={inputRef}
      value={value}
      onChangeText={onChange}
      autoFocus
      maxLength={500}
      returnKeyType="done"
      blurOnSubmit={false}
      onSubmitEditing={onSubmit}
      onBlur={onBlur}
      onFocus={onFocus}
      placeholder={placeholder}
      placeholderTextColor={c.textMuted}
      accessibilityLabel={label ?? placeholder}
      style={[styles.input, {
        backgroundColor: c.surface, borderColor: c.fieldBorder, borderRadius: theme.radius.md,
        paddingHorizontal: theme.space.md, paddingVertical: theme.space.sm, color: c.text, fontSize: theme.type.body.fontSize,
      }, theme.fontsLoaded ? { fontFamily: theme.type.body.fontFamily } : null]}
    />
  );
}

const styles = StyleSheet.create({
  fill: { flex: 1 },
  row: { flexDirection: 'row', alignItems: 'center' },
  touch: { minHeight: minTouch, justifyContent: 'center' },
  input: { minHeight: minTouch, borderWidth: 1 },
  bar: { height: 6, borderRadius: 3, overflow: 'hidden' },
  barFill: { height: 6 },
  item: { minHeight: minTouch },
  boxTouch: { minWidth: minTouch, minHeight: minTouch, alignItems: 'center', justifyContent: 'center' },
  box: { width: 20, height: 20, borderWidth: 2 },
  struck: { textDecorationLine: 'line-through' },
  pressed: { opacity: 0.6 },
});
