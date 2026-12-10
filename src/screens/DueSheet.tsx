// MM-9d (Л7): аркуш «Правка терміну» (ескіз 4) — швидкі дати, календар місяця, час кроком 30 хв, «Прибрати».
// Без нативного пакета дат. «Без часу» — 23:59 місцевого часу (dueIso); у запиті — завжди ISO з поясом.
// Відкривається з картки й зі свайпу списку; запит робить той, хто відкрив (onSave); помилка — текст, аркуш лишається.
import Ionicons from '@expo/vector-icons/Ionicons';
import { useMemo, useState } from 'react';
import { Modal, Pressable, ScrollView, StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import {
  MONTH_NAMES, QUICK_LABELS, TIME_SLOTS, WEEKDAYS, clockText, dayLabel, dueIso, dueParts, monthGrid, quickDates, sameDate, saveLabel,
  type Clock,
} from '../tasks/taskEdit';
import type { EditResult } from '../tasks/useTaskCard';
import { useTheme } from '../theme/ThemeProvider';
import { minTouch } from '../theme/tokens';
import { AppText } from '../ui/AppText';
import { Button } from '../ui/Button';

const DAY = 40;

export function DueSheet({ title, dueAt, busy, onSave, onClose }: {
  title: string;
  dueAt: string | null;
  busy: boolean;
  onSave(body: { due_at: string | null }): Promise<EditResult>;
  onClose(): void;
}) {
  const theme = useTheme();
  const c = theme.colors;
  const insets = useSafeAreaInsets();
  const now = useMemo(() => new Date(), []);
  const start = useMemo(() => dueParts(dueAt), [dueAt]);
  const [day, setDay] = useState<Date>(() => start?.date ?? new Date(now.getFullYear(), now.getMonth(), now.getDate()));
  const [time, setTime] = useState<Clock | null>(() => (start ? start.time : { h: 18, m: 0 }));
  const [month, setMonth] = useState(() => ({ y: day.getFullYear(), m: day.getMonth() }));
  const [times, setTimes] = useState(false);
  const [fail, setFail] = useState<string | null>(null);
  const weeks = useMemo(() => monthGrid(month.y, month.m), [month]);

  const save = (body: { due_at: string | null }) => {
    if (busy) return;
    setFail(null);
    void onSave(body).then((r) => {
      if (r === null) onClose();
      else if (typeof r === 'string' && r !== '') setFail(r);
    });
  };
  const shift = (n: number) => setMonth((cur) => {
    const d = new Date(cur.y, cur.m + n, 1);
    return { y: d.getFullYear(), m: d.getMonth() };
  });
  const pick = (d: Date) => {
    setDay(d);
    setMonth({ y: d.getFullYear(), m: d.getMonth() });
  };

  return (
    <Modal visible transparent animationType="slide" onRequestClose={onClose}>
      <View style={styles.fill}>
        <Pressable style={[StyleSheet.absoluteFill, { backgroundColor: c.scrim }]} onPress={onClose}
          accessible={false} importantForAccessibility="no" />
        <View style={[styles.sheet, {
          backgroundColor: c.surface, borderTopLeftRadius: theme.radius.lg, borderTopRightRadius: theme.radius.lg,
          paddingTop: theme.space.lg, paddingHorizontal: theme.space.lg, paddingBottom: insets.bottom + theme.space.lg,
        }]}>
          <ScrollView contentContainerStyle={{ gap: theme.space.md }} keyboardShouldPersistTaps="handled">
            <AppText variant="caption" color="textMuted" numberOfLines={1}>{title}</AppText>
            <View style={[styles.row, { gap: theme.space.sm }]}>
              <AppText variant="subtitle" accessibilityRole="header" style={styles.fill}>Термін</AppText>
              {dueAt ? (
                <Pressable accessibilityRole="button" disabled={busy} onPress={() => save({ due_at: null })}
                  style={({ pressed }) => [styles.touch, pressed ? styles.pressed : null]}>
                  <AppText variant="label" color="danger">Прибрати</AppText>
                </Pressable>
              ) : null}
            </View>
            {quickDates(now).map((q) => (
              <Pressable key={q.key} accessibilityRole="button" accessibilityState={{ selected: sameDate(q.date, day) }}
                onPress={() => pick(q.date)}
                style={({ pressed }) => [styles.row, styles.touch, { gap: theme.space.sm }, pressed ? styles.pressed : null]}>
                <AppText color={sameDate(q.date, day) ? 'accentText' : 'text'} style={styles.fill}>{QUICK_LABELS[q.key]}</AppText>
                <AppText color="textMuted">{dayLabel(q.date)}</AppText>
              </Pressable>
            ))}
            <View style={[styles.row, { gap: theme.space.sm }]}>
              <AppText variant="label" style={styles.fill}>{`${MONTH_NAMES[month.m]} ${month.y}`}</AppText>
              <Pressable accessibilityRole="button" accessibilityLabel="Попередній місяць" onPress={() => shift(-1)}
                style={({ pressed }) => [styles.icon, pressed ? styles.pressed : null]}>
                <Ionicons name="chevron-back" size={20} color={c.accentText} />
              </Pressable>
              <Pressable accessibilityRole="button" accessibilityLabel="Наступний місяць" onPress={() => shift(1)}
                style={({ pressed }) => [styles.icon, pressed ? styles.pressed : null]}>
                <Ionicons name="chevron-forward" size={20} color={c.accentText} />
              </Pressable>
            </View>
            <View style={styles.week}>
              {WEEKDAYS.map((w) => <AppText key={w} variant="caption" color="textMuted" style={styles.cellText}>{w}</AppText>)}
            </View>
            {weeks.map((wk, i) => (
              <View key={i} style={styles.week}>
                {wk.map((d, j) => {
                  if (d === null) return <View key={j} style={styles.cell} />;
                  const date = new Date(month.y, month.m, d);
                  const on = sameDate(date, day);
                  const today = sameDate(date, now);
                  return (
                    <Pressable key={j} accessibilityRole="button" accessibilityLabel={dayLabel(date)} accessibilityState={{ selected: on }}
                      onPress={() => pick(date)}
                      style={({ pressed }) => [styles.cell, {
                        borderRadius: DAY / 2, backgroundColor: on ? c.accent : 'transparent',
                        borderWidth: today && !on ? 1 : 0, borderColor: c.accent,
                      }, pressed ? styles.pressed : null]}>
                      <AppText color={on ? 'onAccent' : 'text'}>{String(d)}</AppText>
                    </Pressable>
                  );
                })}
              </View>
            ))}
            <Pressable accessibilityRole="button" accessibilityState={{ expanded: times }} onPress={() => setTimes((v) => !v)}
              style={({ pressed }) => [styles.row, styles.touch, { gap: theme.space.sm }, pressed ? styles.pressed : null]}>
              <AppText style={styles.fill}>Час</AppText>
              <AppText color="accentText">{time ? clockText(time) : 'Без часу'}</AppText>
            </Pressable>
            {times ? (
              <ScrollView style={[styles.times, { borderColor: c.border, borderRadius: theme.radius.md }]} nestedScrollEnabled>
                <TimeRow text="Без часу" on={time === null} onPress={() => { setTime(null); setTimes(false); }} />
                {TIME_SLOTS.map((s) => (
                  <TimeRow key={clockText(s)} text={clockText(s)} on={time !== null && time.h === s.h && time.m === s.m}
                    onPress={() => { setTime(s); setTimes(false); }} />
                ))}
              </ScrollView>
            ) : null}
            {fail ? <AppText variant="caption" color="danger" accessibilityLiveRegion="polite">{fail}</AppText> : null}
            <Button label={`Зберегти · ${saveLabel(day, time)}`} onPress={() => save({ due_at: dueIso(day, time) })} busy={busy} />
            <Button label="Скасувати" variant="secondary" onPress={onClose} />
          </ScrollView>
        </View>
      </View>
    </Modal>
  );
}

function TimeRow({ text, on, onPress }: { text: string; on: boolean; onPress(): void }) {
  const theme = useTheme();
  return (
    <Pressable accessibilityRole="button" accessibilityState={{ selected: on }} onPress={onPress}
      style={({ pressed }) => [styles.touch, {
        paddingHorizontal: theme.space.md, backgroundColor: on ? theme.colors.bubbleOther : 'transparent',
      }, pressed ? styles.pressed : null]}>
      <AppText color={on ? 'accentText' : 'text'}>{text}</AppText>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  fill: { flex: 1, justifyContent: 'flex-end' },
  sheet: { maxHeight: '92%' },
  row: { flexDirection: 'row', alignItems: 'center' },
  touch: { minHeight: minTouch, justifyContent: 'center' },
  icon: { minWidth: minTouch, minHeight: minTouch, alignItems: 'center', justifyContent: 'center' },
  week: { flexDirection: 'row', justifyContent: 'space-between' },
  cell: { width: DAY, height: DAY, alignItems: 'center', justifyContent: 'center' },
  cellText: { width: DAY, textAlign: 'center' },
  times: { maxHeight: 220, borderWidth: StyleSheet.hairlineWidth },
  pressed: { opacity: 0.6 },
});
