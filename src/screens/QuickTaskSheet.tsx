// MM-9f (Л7): швидке створення завдання (співробітник) — нижній аркуш з вкладки «Мої завдання»: назва, чипи «Термін»
// (DueSheet), «Відповідальний: Я» (PeoplePicker single), «Важливе»; «Усі поля» — повна форма з введеним (putDraft);
// «Створити» — useTaskCreate (client_key, тихий повтор). Успіх — аркуш закривається, відкривається картка; помилка — текст тут.
// Зразок аркуша — PlanSheet (Modal + scrim, useKeyboardInset). Аркуш ховається, поки відкрито DueSheet чи пікер (без вкладених Modal).
import { router } from 'expo-router';
import { useState } from 'react';
import { Modal, Pressable, StyleSheet, TextInput, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { useSession } from '../auth/SessionProvider';
import { canCreate, emptyForm, putCardNote, putDraft, type NewTaskForm } from '../tasks/taskCreate';
import { dueParts, saveLabel } from '../tasks/taskEdit';
import { useTaskCreate } from '../tasks/useTaskCreate';
import { useTheme } from '../theme/ThemeProvider';
import { minTouch } from '../theme/tokens';
import { AppText } from '../ui/AppText';
import { Button } from '../ui/Button';
import { useKeyboardInset } from '../ui/useKeyboardInset';
import { DueSheet } from './DueSheet';
import { PeoplePicker } from './PeoplePicker';

const MAX_TITLE = 500;
const TAB = { kind: 'tab' } as const;

export function QuickTaskSheet({ onClose }: { onClose(): void }) {
  const theme = useTheme();
  const c = theme.colors;
  const insets = useSafeAreaInsets();
  const kb = useKeyboardInset();
  const { state } = useSession();
  const me = state.kind === 'signedIn' ? { id: state.user.id, name: state.user.name, avatar_url: null } : null;
  const [form, setForm] = useState<NewTaskForm>(() => emptyForm(me, false));
  const [editor, setEditor] = useState<'due' | 'assignee' | null>(null);
  const [fail, setFail] = useState<string | null>(null);
  const { submit, busy } = useTaskCreate();
  const ready = canCreate(form, false);
  const upd = (patch: Partial<NewTaskForm>) => { setFail(null); setForm((f) => ({ ...f, ...patch })); };

  const create = () => {
    if (!ready || busy) return;
    setFail(null);
    void submit(form, TAB).then((r) => {
      if ('error' in r) { if (r.error !== '') setFail(r.error); return; }
      if (r.note) putCardNote(r.id, r.note);
      onClose();
      router.push(`/task/${r.id}`);
    });
  };
  const allFields = () => {
    putDraft(form);
    onClose();
    router.push('/task-new');
  };

  const due = dueParts(form.dueAt);
  const who = !form.assignee ? 'Відповідальний' : form.assignee.id === me?.id ? 'Відповідальний: Я' : `Відповідальний: ${form.assignee.name}`;

  return (
    <>
      <Modal visible={editor === null} transparent animationType="slide" onRequestClose={onClose}>
        <View style={styles.fill}>
          <Pressable style={[StyleSheet.absoluteFill, { backgroundColor: c.scrim }]} onPress={onClose}
            accessible={false} importantForAccessibility="no" />
          <View style={{
            backgroundColor: c.surface, borderTopLeftRadius: theme.radius.lg, borderTopRightRadius: theme.radius.lg,
            paddingTop: theme.space.lg, paddingHorizontal: theme.space.lg,
            paddingBottom: (kb > 0 ? kb : insets.bottom) + theme.space.lg, gap: theme.space.md,
          }}>
            <AppText variant="subtitle" accessibilityRole="header">Нове завдання</AppText>
            <TextInput
              value={form.title}
              onChangeText={(v) => upd({ title: v })}
              autoFocus
              multiline
              maxLength={MAX_TITLE}
              placeholder="Що треба зробити?"
              placeholderTextColor={c.textMuted}
              accessibilityLabel="Що треба зробити?"
              style={[styles.input, {
                backgroundColor: c.bg, borderColor: c.fieldBorder, borderRadius: theme.radius.md,
                paddingHorizontal: theme.space.md, color: c.text, fontSize: theme.type.body.fontSize,
              }, theme.fontsLoaded ? { fontFamily: theme.type.body.fontFamily } : null]}
            />
            <View style={[styles.row, styles.wrap, { gap: theme.space.xs }]}>
              <Chip label={due ? saveLabel(due.date, due.time) : 'Термін'} on={due !== null} onPress={() => setEditor('due')} />
              <Chip label={who} on={form.assignee !== null} onPress={() => setEditor('assignee')} />
              <Chip label="Важливе" on={form.important} onPress={() => upd({ important: !form.important })} toggle />
            </View>
            {fail ? <AppText variant="caption" color="danger" accessibilityLiveRegion="polite">{fail}</AppText> : null}
            <View style={[styles.row, { gap: theme.space.sm }]}>
              <View style={styles.grow}><Button label="Усі поля" variant="secondary" onPress={allFields} disabled={busy} /></View>
              <View style={styles.grow}><Button label="Створити" onPress={create} disabled={!ready} busy={busy} /></View>
            </View>
          </View>
        </View>
      </Modal>
      {editor === 'due' ? (
        <DueSheet title={form.title.trim() || 'Нове завдання'} dueAt={form.dueAt} busy={false}
          onSave={(b) => { upd({ dueAt: b.due_at }); return Promise.resolve(null); }} onClose={() => setEditor(null)} />
      ) : null}
      {editor === 'assignee' ? (
        <PeoplePicker title="Відповідальний" single includeMe excludedNote="уже обрано" exclude={new Set(form.assignee ? [Number(form.assignee.id)] : [])}
          confirmLabel={() => 'Відповідальний'}
          onConfirm={(ids, people) => {
            const u = people[0];
            if (u) upd({ assignee: { id: String(u.user_id), name: u.name, avatar_url: u.avatar_url } });
            return Promise.resolve(null);
          }}
          onClose={() => setEditor(null)} />
      ) : null}
    </>
  );
}

function Chip({ label, on, onPress, toggle = false }: { label: string; on: boolean; onPress(): void; toggle?: boolean }) {
  const theme = useTheme();
  const c = theme.colors;
  return (
    <Pressable
      accessibilityRole={toggle ? 'switch' : 'button'}
      accessibilityState={toggle ? { checked: on } : undefined}
      accessibilityLabel={label}
      onPress={onPress}
      style={({ pressed }) => [styles.chip, {
        paddingHorizontal: theme.space.md, borderRadius: theme.radius.md, backgroundColor: on ? c.accent : c.bubbleOther,
      }, pressed ? styles.pressed : null]}
    >
      <AppText variant="label" color={on ? 'onAccent' : 'text'} numberOfLines={1}>{label}</AppText>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  fill: { flex: 1, justifyContent: 'flex-end' },
  grow: { flex: 1 },
  row: { flexDirection: 'row', alignItems: 'center' },
  wrap: { flexWrap: 'wrap' },
  input: { minHeight: minTouch, maxHeight: 160, borderWidth: 1, textAlignVertical: 'top', paddingVertical: 10 },
  chip: { minHeight: minTouch, justifyContent: 'center', maxWidth: '100%' },
  pressed: { opacity: 0.6 },
});
