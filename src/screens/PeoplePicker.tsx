// MM-7h2 (Л9): пошук людей Медіори з вибором кількох — спільний для «Додати учасників» і (MM-7h3) нової розмови й групи.
// Запит — через 300 мс після введення, від 2 знаків; показується відповідь лише на останній запит; вибране — між пошуками.
import Ionicons from '@expo/vector-icons/Ionicons';
import { useEffect, useRef, useState, type ReactNode } from 'react';
import { ActivityIndicator, FlatList, Modal, Pressable, StyleSheet, TextInput, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { ApiError } from '../api/http';
import { useSession } from '../auth/SessionProvider';
import { isExternal } from '../auth/session';
import { useMedioraImage } from '../media/useMedioraImage';
import { convError, parseUsers, type FoundUser } from '../messenger/conversationCore';
import { searchUsers } from '../messenger/messengerApi';
import { useTheme } from '../theme/ThemeProvider';
import { minTouch } from '../theme/tokens';
import { AppText } from '../ui/AppText';
import { Avatar } from '../ui/Avatar';
import { Button } from '../ui/Button';
import { useKeyboardInset } from '../ui/useKeyboardInset';

const PAUSE = 300;

type Found = { status: 'short' } | { status: 'loading' } | { status: 'ready'; users: FoundUser[] } | { status: 'error'; text: string };

// MM-7h3 (Л2): single — тап по людині одразу onConfirm([id], [u]) (без вибору й кнопки; поки запит іде — інші тапи
// ігноруються); lead — рядок між полем і результатами; другий аргумент onConfirm — вибрані в порядку вибору.
// MM-9d (Л8): source — інше джерело кандидатів (учасники простору зовнішнього), від 0 знаків; без нього — searchUsers, як було.
// MM-9h (Л4): includeMe — рядок «я» (з сесії) першим над результатами за будь-якого стану пошуку; у результатах себе як і раніше
// немає (parseUsers / parseMembers відсіюють) — дубля нема. Типово false — месенджер без змін. excludedNote — підпис виключених.
export function PeoplePicker({
  title, exclude, confirmLabel, onConfirm, onClose, single = false, lead, source, includeMe = false, excludedNote = 'уже в групі',
}: {
  title: string;
  exclude: ReadonlySet<number>;
  confirmLabel(n: number): string;
  onConfirm(ids: number[], people: FoundUser[]): Promise<string | null>;
  onClose(): void;
  single?: boolean;
  lead?: ReactNode;
  source?: (q: string) => Promise<FoundUser[]>;
  includeMe?: boolean;
  excludedNote?: string;
}) {
  const theme = useTheme();
  const c = theme.colors;
  const insets = useSafeAreaInsets();
  // MM-9h (Л11): поле пошуку зверху — кінець списку над клавіатурою (низ контейнера = клавіатура), список ховає її при прокрутці.
  const kb = useKeyboardInset();
  const { session, state } = useSession();
  const meId = state.kind === 'signedIn' ? state.user.id : null;
  const me: FoundUser | null = includeMe && state.kind === 'signedIn' && /^[0-9]+$/.test(state.user.id)
    ? { user_id: Number(state.user.id), name: state.user.name, avatar_url: state.user.picture_url ?? null, is_external: isExternal(state.user) }
    : null;
  const [q, setQ] = useState('');
  const [found, setFound] = useState<Found>({ status: 'short' });
  // Вибране — окремо від результатів: новий пошук його не губить.
  const [picked, setPicked] = useState<Map<number, FoundUser>>(new Map());
  const [busy, setBusy] = useState(false);
  const [fail, setFail] = useState<string | null>(null);
  const seq = useRef(0);

  useEffect(() => {
    const my = ++seq.current;
    const text = q.trim();
    if (!source && text.length < 2) {
      setFound({ status: 'short' });
      return undefined;
    }
    setFound({ status: 'loading' });
    const h = setTimeout(() => {
      const find = source ? source(text) : session.authed((t) => searchUsers(t, text)).then((raw) => parseUsers(raw, meId));
      find.then((users) => {
        if (my === seq.current) setFound({ status: 'ready', users });
      }, (e: unknown) => {
        if (my !== seq.current) return;
        const code = e instanceof ApiError ? e.code : 'unknown';
        setFound({ status: 'error', text: convError('search', code, e instanceof ApiError && e.message !== e.code ? e.message : null) });
      });
    }, PAUSE);
    return () => clearTimeout(h);
  }, [q, session, meId, source]);

  const [opening, setOpening] = useState<number | null>(null);
  const toggle = (u: FoundUser) => {
    if (exclude.has(u.user_id)) return;
    if (single) {
      if (busy) return;
      setBusy(true);
      setOpening(u.user_id);
      setFail(null);
      onConfirm([u.user_id], [u]).then((err) => {
        setBusy(false);
        setOpening(null);
        if (err === null) onClose();
        else setFail(err);
      }, () => { setBusy(false); setOpening(null); });
      return;
    }
    setPicked((m) => {
      const next = new Map(m);
      if (next.has(u.user_id)) next.delete(u.user_id);
      else next.set(u.user_id, u);
      return next;
    });
  };

  const n = picked.size;
  const confirm = () => {
    if (busy || n === 0) return;
    setBusy(true);
    setFail(null);
    onConfirm([...picked.keys()], [...picked.values()]).then((err) => {
      setBusy(false);
      if (err === null) onClose();
      else setFail(err);
    }, () => setBusy(false));
  };

  let list;
  if (found.status === 'short') {
    list = <AppText variant="body" color="textMuted">Введи щонайменше 2 літери.</AppText>;
  } else if (found.status === 'loading') {
    list = <ActivityIndicator color={c.accent} accessibilityLabel="Завантаження…" />;
  } else if (found.status === 'error') {
    list = <AppText variant="body" color="danger" accessibilityLiveRegion="polite">{found.text}</AppText>;
  } else if (found.users.length === 0) {
    list = <AppText variant="body" color="textMuted">Нікого не знайдено.</AppText>;
  } else {
    list = (
      <FlatList
        data={found.users}
        keyExtractor={(u) => String(u.user_id)}
        keyboardShouldPersistTaps="handled"
        keyboardDismissMode="on-drag"
        renderItem={({ item }) => (
          <PersonRow u={item} inGroup={exclude.has(item.user_id)} checked={picked.has(item.user_id)} onPress={() => toggle(item)}
            single={single} opening={opening === item.user_id} excludedNote={excludedNote} />
        )}
      />
    );
  }

  return (
    <Modal visible animationType="slide" onRequestClose={onClose}>
      <View style={[styles.fill, {
        backgroundColor: c.bg, paddingTop: insets.top + theme.space.sm, paddingBottom: kb > 0 ? kb : insets.bottom + theme.space.md,
        paddingHorizontal: theme.space.md, gap: theme.space.md,
      }]}>
        <View style={[styles.row, { gap: theme.space.sm }]}>
          <AppText variant="subtitle" accessibilityRole="header" numberOfLines={1} style={styles.fill}>{title}</AppText>
          <Pressable accessibilityRole="button" accessibilityLabel="Скасувати" onPress={onClose} hitSlop={theme.space.xs}
            style={({ pressed }) => [styles.touch, pressed ? styles.pressed : null]}>
            <AppText variant="label" color="accentText">Скасувати</AppText>
          </Pressable>
        </View>
        <TextInput
          value={q}
          onChangeText={setQ}
          autoFocus
          autoCorrect={false}
          placeholder="Пошук людей"
          placeholderTextColor={c.textMuted}
          accessibilityLabel="Пошук людей"
          style={[styles.input, {
            backgroundColor: c.surface, borderColor: c.fieldBorder, borderRadius: theme.radius.lg,
            paddingHorizontal: theme.space.md, paddingVertical: theme.space.sm, color: c.text,
            fontSize: theme.type.body.fontSize,
          }, theme.fontsLoaded ? { fontFamily: theme.type.body.fontFamily } : null]}
        />
        {lead}
        {n > 0 ? (
          <AppText variant="caption" color="textMuted" numberOfLines={2}>
            {[...picked.values()].map((u) => u.name).join(', ')}
          </AppText>
        ) : null}
        {me ? (
          <PersonRow u={me} inGroup={exclude.has(me.user_id)} checked={picked.has(me.user_id)} onPress={() => toggle(me)}
            single={single} opening={opening === me.user_id} excludedNote={excludedNote} isMe />
        ) : null}
        <View style={styles.fill}>{list}</View>
        {fail ? <AppText variant="caption" color="danger" accessibilityLiveRegion="polite">{fail}</AppText> : null}
        {single ? null : <Button label={confirmLabel(n)} onPress={confirm} disabled={n === 0} busy={busy} />}
      </View>
    </Modal>
  );
}

function PersonRow({ u, inGroup, checked, onPress, single, opening, excludedNote, isMe = false }: {
  u: FoundUser; inGroup: boolean; checked: boolean; onPress(): void; single: boolean; opening: boolean; excludedNote: string; isMe?: boolean;
}) {
  const theme = useTheme();
  const c = theme.colors;
  const src = useMedioraImage(u.avatar_url);
  const note = inGroup ? excludedNote : isMe ? 'це ти' : u.is_external ? 'зовнішній' : null;
  let mark = null;
  if (opening) mark = <ActivityIndicator color={c.accent} />;
  else if (!inGroup && !single) {
    mark = <Ionicons name={checked ? 'checkmark-circle' : 'ellipse-outline'} size={24} color={checked ? c.accent : c.textMuted} />;
  }
  return (
    <Pressable
      accessibilityRole="checkbox"
      {...(single ? { accessibilityRole: 'button' as const } : null)}
      accessibilityLabel={note ? u.name + ', ' + note : u.name}
      accessibilityState={inGroup ? { disabled: true } : single ? { busy: opening } : { checked }}
      disabled={inGroup}
      onPress={onPress}
      style={({ pressed }) => [styles.row, styles.touch, { gap: theme.space.md, paddingVertical: theme.space.xs },
        inGroup ? styles.disabled : null, pressed ? styles.pressed : null]}
    >
      <Avatar size={40} name={u.name} pictureUrl={src?.uri ?? null} headers={src?.headers} colorKey={u.user_id} />
      <View style={styles.fill}>
        <AppText variant="body" numberOfLines={1}>{u.name}</AppText>
        {note ? <AppText variant="caption" color="textMuted">{note}</AppText> : null}
      </View>
      {mark}
    </Pressable>
  );
}

const styles = StyleSheet.create({
  fill: { flex: 1 },
  row: { flexDirection: 'row', alignItems: 'center' },
  touch: { minHeight: minTouch, justifyContent: 'center' },
  input: { minHeight: minTouch, borderWidth: StyleSheet.hairlineWidth },
  disabled: { opacity: 0.5 },
  pressed: { opacity: 0.6 },
});
