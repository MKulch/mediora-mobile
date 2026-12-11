// MM-9a (Л6): нижній аркуш «Вигляд і фільтри» (артборд 2). Зразок — AttentionActions: Modal transparent, тло scrim.
// Вибір — чернетка аркуша; застосовується кнопкою «Показати». «Клієнт» і «Тег» — значення з рядків вкладки за сесію;
// «Виконавець» — пошук людей месенджера (PeoplePicker). Зовнішньому — лише «Клієнт» (тегів, сигналу й пошуку людей
// у його вітрині немає, §5.14.4).
import Ionicons from '@expo/vector-icons/Ionicons';
import { useState } from 'react';
import { Modal, Pressable, ScrollView, StyleSheet, Switch, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import type { FoundUser } from '../messenger/conversationCore';
import {
  SORTS_LIST, SORT_LABELS, STATUS_FILTERS, STATUS_LABELS, DEFAULT_VIEW, NO_FILTERS,
  type Choice, type Filters, type Groups, type TasksView,
} from '../tasks/tasksCore';
import { useTheme } from '../theme/ThemeProvider';
import { minTouch } from '../theme/tokens';
import { AppText } from '../ui/AppText';
import { Button } from '../ui/Button';
import { PeoplePicker } from './PeoplePicker';

const NO_ONE: ReadonlySet<number> = new Set();
const GROUPS: { key: Groups; label: string }[] = [
  { key: 'due', label: 'За терміном' },
  { key: 'none', label: 'Без груп' },
];

export function TaskFilters({ external, view, filters, clients, tags, onApply, onClose }: {
  external: boolean;
  view: TasksView;
  filters: Filters;
  clients: readonly Choice[];
  tags: readonly string[];
  onApply(view: TasksView, filters: Filters): void;
  onClose(): void;
}) {
  const theme = useTheme();
  const c = theme.colors;
  const insets = useSafeAreaInsets();
  const [v, setV] = useState<TasksView>(view);
  const [f, setF] = useState<Filters>(filters);
  const [open, setOpen] = useState<'client' | 'tag' | null>(null);
  const [picker, setPicker] = useState(false);
  const groupsAllowed = v.sort === 'due' || v.sort === 'due_desc';

  const reset = () => {
    setV({ ...DEFAULT_VIEW, scope: v.scope });
    setF(NO_FILTERS);
    setOpen(null);
  };
  const pickPerson = async (ids: number[], people: FoundUser[]): Promise<string | null> => {
    const p = people[0];
    if (ids.length > 0 && p) setF((cur) => ({ ...cur, assignee: { id: String(ids[0]), name: p.name } }));
    setPicker(false);
    return null;
  };

  // Пошук людей — окремим аркушем замість цього (вкладені Modal на iOS ненадійні); чернетка тут зберігається.
  if (picker && !external) {
    return (
      <PeoplePicker
        single
        includeMe
        excludedNote="уже обрано"
        title="Виконавець"
        exclude={NO_ONE}
        confirmLabel={() => 'Показати'}
        onConfirm={pickPerson}
        onClose={() => setPicker(false)}
      />
    );
  }

  return (
    <Modal visible transparent animationType="slide" onRequestClose={onClose}>
      <View style={styles.sheet}>
        <Pressable style={[StyleSheet.absoluteFill, { backgroundColor: c.scrim }]} onPress={onClose}
          accessible={false} importantForAccessibility="no" />
        <View style={[styles.panel, {
          backgroundColor: c.surface, borderTopLeftRadius: theme.radius.lg, borderTopRightRadius: theme.radius.lg,
          paddingTop: theme.space.lg, paddingHorizontal: theme.space.lg, paddingBottom: insets.bottom + theme.space.lg, gap: theme.space.sm,
        }]}>
          <View style={[styles.row, { gap: theme.space.sm }]}>
            <AppText variant="subtitle" accessibilityRole="header" numberOfLines={1} style={styles.fill}>Вигляд і фільтри</AppText>
            <Pressable accessibilityRole="button" accessibilityLabel="Скинути" onPress={reset} hitSlop={theme.space.xs}
              style={({ pressed }) => [styles.touch, pressed ? styles.pressed : null]}>
              <AppText variant="label" color="accentText">Скинути</AppText>
            </Pressable>
          </View>
          <ScrollView contentContainerStyle={{ gap: theme.space.sm }}>
            <Title text="Статус" />
            <View style={[styles.wrap, { gap: theme.space.xs }]}>
              {STATUS_FILTERS.map((s) => (
                <Chip key={s} label={STATUS_LABELS[s]} selected={v.status === s} onPress={() => setV({ ...v, status: s })} />
              ))}
            </View>
            <Title text="Порядок" />
            <View style={[styles.wrap, { gap: theme.space.xs }]}>
              {SORTS_LIST.map((s) => (
                <Chip key={s} label={SORT_LABELS[s]} selected={v.sort === s} onPress={() => setV({ ...v, sort: s })} />
              ))}
            </View>
            <Title text="Групи" />
            <View style={[styles.wrap, { gap: theme.space.xs }]}>
              {GROUPS.map((g) => (
                <Chip key={g.key} label={g.label} selected={v.groups === g.key} disabled={!groupsAllowed}
                  onPress={() => setV({ ...v, groups: g.key })} />
              ))}
            </View>
            <Title text="Фільтри" />
            <Line label="Клієнт" value={f.client ? f.client.name : 'будь-який'} open={open === 'client'}
              onPress={() => setOpen(open === 'client' ? null : 'client')} />
            {open === 'client' ? (
              <View>
                <Option label="Будь-який" checked={f.client === null} onPress={() => { setF({ ...f, client: null }); setOpen(null); }} />
                {clients.map((x) => (
                  <Option key={x.id} label={x.name} checked={f.client?.id === x.id} onPress={() => { setF({ ...f, client: x }); setOpen(null); }} />
                ))}
              </View>
            ) : null}
            {!external ? (
              <>
                <Line label="Тег" value={f.tag ?? 'будь-який'} open={open === 'tag'} onPress={() => setOpen(open === 'tag' ? null : 'tag')} />
                {open === 'tag' ? (
                  <View>
                    <Option label="Будь-який" checked={f.tag === null} onPress={() => { setF({ ...f, tag: null }); setOpen(null); }} />
                    {tags.map((x) => (
                      <Option key={x} label={x} checked={f.tag === x} onPress={() => { setF({ ...f, tag: x }); setOpen(null); }} />
                    ))}
                  </View>
                ) : null}
                <View style={[styles.row, { gap: theme.space.xs }]}>
                  <View style={styles.fill}>
                    <Line label="Виконавець" value={f.assignee ? f.assignee.name : 'будь-хто'} open={null} onPress={() => setPicker(true)} />
                  </View>
                  {f.assignee ? (
                    <Pressable accessibilityRole="button" accessibilityLabel="будь-хто" onPress={() => setF({ ...f, assignee: null })}
                      style={({ pressed }) => [styles.iconBtn, pressed ? styles.pressed : null]}>
                      <Ionicons name="close-circle" size={20} color={c.textMuted} />
                    </Pressable>
                  ) : null}
                </View>
                <View style={[styles.row, styles.touch, { gap: theme.space.sm }]}>
                  <AppText variant="body" style={styles.fill}>Лише з сигналом «Для мене»</AppText>
                  <Switch
                    value={f.signal}
                    onValueChange={(on) => setF({ ...f, signal: on })}
                    accessibilityLabel="Лише з сигналом «Для мене»"
                    trackColor={{ false: c.fieldBorder, true: c.accent }}
                    thumbColor={c.surface}
                    ios_backgroundColor={c.fieldBorder}
                  />
                </View>
              </>
            ) : null}
          </ScrollView>
          <Button label="Показати" onPress={() => onApply(v, f)} />
        </View>
      </View>
    </Modal>
  );
}

function Title({ text }: { text: string }) {
  return <AppText variant="caption" color="textMuted" accessibilityRole="header">{text}</AppText>;
}

function Chip({ label, selected, disabled = false, onPress }: { label: string; selected: boolean; disabled?: boolean; onPress(): void }) {
  const theme = useTheme();
  const c = theme.colors;
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityState={{ selected, disabled }}
      disabled={disabled}
      onPress={onPress}
      style={({ pressed }) => [styles.chip, {
        paddingHorizontal: theme.space.md, borderRadius: theme.radius.md,
        backgroundColor: selected ? c.accent : c.bubbleOther,
      }, disabled ? styles.dim : null, pressed ? styles.pressed : null]}
    >
      <AppText variant="label" color={selected ? 'onAccent' : 'text'}>{label}</AppText>
    </Pressable>
  );
}

function Line({ label, value, open, onPress }: { label: string; value: string; open: boolean | null; onPress(): void }) {
  const theme = useTheme();
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={`${label}: ${value}`}
      accessibilityState={open === null ? undefined : { expanded: open }}
      onPress={onPress}
      style={({ pressed }) => [styles.row, styles.touch, { gap: theme.space.sm }, pressed ? styles.pressed : null]}
    >
      <AppText variant="body" style={styles.fill}>{label}</AppText>
      <AppText variant="body" color="textMuted" numberOfLines={1} style={styles.shrink}>{value}</AppText>
      <Ionicons name={open ? 'chevron-down' : 'chevron-forward'} size={16} color={theme.colors.textMuted} />
    </Pressable>
  );
}

function Option({ label, checked, onPress }: { label: string; checked: boolean; onPress(): void }) {
  const theme = useTheme();
  return (
    <Pressable
      accessibilityRole="radio"
      accessibilityState={{ checked }}
      accessibilityLabel={label}
      onPress={onPress}
      style={({ pressed }) => [styles.row, styles.touch, { gap: theme.space.sm, paddingStart: theme.space.md }, pressed ? styles.pressed : null]}
    >
      <AppText variant="body" numberOfLines={1} style={styles.fill}>{label}</AppText>
      {checked ? <Ionicons name="checkmark" size={20} color={theme.colors.accentText} /> : null}
    </Pressable>
  );
}

const styles = StyleSheet.create({
  sheet: { flex: 1, justifyContent: 'flex-end' },
  panel: { maxHeight: '90%' },
  fill: { flex: 1 },
  shrink: { flexShrink: 1 },
  row: { flexDirection: 'row', alignItems: 'center' },
  wrap: { flexDirection: 'row', flexWrap: 'wrap' },
  touch: { minHeight: minTouch, justifyContent: 'center' },
  iconBtn: { minWidth: minTouch, minHeight: minTouch, alignItems: 'center', justifyContent: 'center' },
  chip: { minHeight: minTouch, minWidth: minTouch, alignItems: 'center', justifyContent: 'center' },
  dim: { opacity: 0.4 },
  pressed: { opacity: 0.6 },
});
