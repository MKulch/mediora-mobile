// MM-8b (Л1, Л5): аркуш дій рядка «Для мене» і вибір часу «Відкласти». Зразок — MessageActions: Modal transparent,
// тло scrim, аркуш surface, «Скасувати» внизу. Дії — лише за дотиком людини; сам аркуш нічого не надсилає (провайдер — act).
import Ionicons from '@expo/vector-icons/Ionicons';
import { useMemo, useState } from 'react';
import { Modal, Pressable, ScrollView, StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import {
  ACTION_LABELS, customDays, customHours, customUntil, dayLabel, rowActions, snoozeOptions,
  type ActionKey, type AttnRow,
} from '../notifications/notifyCore';
import { useTheme } from '../theme/ThemeProvider';
import { minTouch } from '../theme/tokens';
import { AppText } from '../ui/AppText';
import { Button } from '../ui/Button';

type Icon = 'open-outline' | 'checkmark-done-outline' | 'checkmark-outline' | 'time-outline' | 'arrow-undo-outline' | 'calendar-outline'
  | 'notifications-off-outline' | 'notifications-outline';

const ICONS: Record<ActionKey, Icon> = {
  open: 'open-outline',
  done: 'checkmark-done-outline',
  ack: 'checkmark-outline',
  snooze: 'time-outline',
  unsnooze: 'arrow-undo-outline',
  resnooze: 'calendar-outline',
  mute: 'notifications-off-outline',
  unmute: 'notifications-outline',
};

export type SheetStep = 'menu' | 'snooze';

export function AttentionActions({ row, start, onOpen, onAct, onClose }: {
  row: AttnRow;
  start: SheetStep;
  onOpen(row: AttnRow): void;
  onAct(row: AttnRow, key: ActionKey, until?: string): void;
  onClose(): void;
}) {
  const theme = useTheme();
  const c = theme.colors;
  const insets = useSafeAreaInsets();
  const [step, setStep] = useState<SheetStep | 'custom'>(start);
  const [now] = useState(() => new Date());
  const days = useMemo(() => customDays(now), [now]);
  const [day, setDay] = useState(0);
  const [hour, setHour] = useState<number | null>(null);
  // «Змінити час» лишає рядок відкладеним; «Відкласти» — відкладає.
  const snoozeKey: ActionKey = row.section === 'snoozed' ? 'resnooze' : 'snooze';
  const until = hour === null ? null : customUntil(days[day], hour, now);

  const pick = (key: ActionKey) => {
    if (key === 'open') { onClose(); onOpen(row); return; }
    if (key === 'snooze' || key === 'resnooze') { setStep('snooze'); return; }
    onClose();
    onAct(row, key);
  };
  const snoozeTo = (iso: string) => {
    onClose();
    onAct(row, snoozeKey, iso);
  };

  let content;
  if (step === 'menu') {
    content = rowActions(row, row.section).map((a) => (
      <Pressable
        key={a}
        accessibilityRole="button"
        accessibilityLabel={ACTION_LABELS[a]}
        onPress={() => pick(a)}
        style={({ pressed }) => [styles.row, { gap: theme.space.md }, pressed ? styles.pressed : null]}
      >
        <Ionicons name={ICONS[a]} size={24} color={c.accentText} />
        <AppText variant="body" style={styles.shrink}>{ACTION_LABELS[a]}</AppText>
      </Pressable>
    ));
  } else if (step === 'snooze') {
    content = snoozeOptions(now).map((o) => (
      <Pressable
        key={o.label}
        accessibilityRole="button"
        accessibilityLabel={o.hint ? `${o.label}, ${o.hint}` : o.label}
        onPress={() => (o.until ? snoozeTo(o.until) : setStep('custom'))}
        style={({ pressed }) => [styles.row, { gap: theme.space.md }, pressed ? styles.pressed : null]}
      >
        <AppText variant="body" style={[styles.shrink, styles.fill]}>{o.label}</AppText>
        {o.hint ? <AppText variant="caption" color="textMuted">{o.hint}</AppText> : null}
      </Pressable>
    ));
  } else {
    content = (
      <View style={{ gap: theme.space.sm }}>
        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: theme.space.xs }}>
          {days.map((d, i) => (
            <Chip key={i} label={dayLabel(d, now)} selected={i === day} onPress={() => setDay(i)} />
          ))}
        </ScrollView>
        <View style={[styles.wrap, { gap: theme.space.xs }]}>
          {customHours.map((h) => (
            <Chip key={h} label={`${h}:00`} selected={h === hour} onPress={() => setHour(h)} />
          ))}
        </View>
        <Button label="Відкласти" disabled={until === null} onPress={() => { if (until) snoozeTo(until); }} />
      </View>
    );
  }

  return (
    <Modal visible transparent animationType="slide" onRequestClose={onClose}>
      <View style={styles.sheet}>
        <Pressable style={[StyleSheet.absoluteFill, { backgroundColor: c.scrim }]} onPress={onClose}
          accessible={false} importantForAccessibility="no" />
        <View style={{
          backgroundColor: c.surface, borderTopLeftRadius: theme.radius.lg, borderTopRightRadius: theme.radius.lg,
          paddingTop: theme.space.lg, paddingHorizontal: theme.space.lg,
          paddingBottom: insets.bottom + theme.space.lg, gap: theme.space.sm,
        }}>
          {content}
          <Button label="Скасувати" variant="secondary" onPress={onClose} />
        </View>
      </View>
    </Modal>
  );
}

function Chip({ label, selected, onPress }: { label: string; selected: boolean; onPress(): void }) {
  const theme = useTheme();
  const c = theme.colors;
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityState={{ selected }}
      onPress={onPress}
      style={({ pressed }) => [styles.chip, {
        paddingHorizontal: theme.space.md, borderRadius: theme.radius.md,
        backgroundColor: selected ? c.accent : c.bubbleOther,
      }, pressed ? styles.pressed : null]}
    >
      <AppText variant="label" color={selected ? 'onAccent' : 'text'}>{label}</AppText>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  sheet: { flex: 1, justifyContent: 'flex-end' },
  fill: { flex: 1 },
  row: { flexDirection: 'row', alignItems: 'center', minHeight: minTouch },
  wrap: { flexDirection: 'row', flexWrap: 'wrap' },
  chip: { minHeight: minTouch, minWidth: minTouch, alignItems: 'center', justifyContent: 'center' },
  shrink: { flexShrink: 1 },
  pressed: { opacity: 0.6 },
});
