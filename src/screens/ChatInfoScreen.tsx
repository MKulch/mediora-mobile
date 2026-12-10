// MM-7h2 (Л8): «Про розмову» — сповіщення й закріплення перемикачами, учасники групи (посада, позначки),
// «Написати особисто», «Додати учасників» (PeoplePicker), «Прибрати з групи», «Вийти з групи».
// Права — лише з відповіді сервера (can_manage_members, membership_locked; правило 403); відмова — текстом сервера.
import Ionicons from '@expo/vector-icons/Ionicons';
import { router } from 'expo-router';
import { useEffect, useMemo, useRef, useState } from 'react';
import { ActivityIndicator, Alert, Pressable, ScrollView, StyleSheet, Switch, View } from 'react-native';

import { ApiError } from '../api/http';
import { isExternal } from '../auth/session';
import { useSession } from '../auth/SessionProvider';
import { useMedioraImage } from '../media/useMedioraImage';
import { convError, membersLabel, parseOpened, peopleCount, type ConvErrorKind, type Person } from '../messenger/conversationCore';
import {
  addParticipants, leaveConversation, openDirect, removeParticipant, setMuted, setPinned,
} from '../messenger/messengerApi';
import { useMessenger } from '../messenger/MessengerProvider';
import { useParticipants } from '../messenger/useParticipants';
import { useTheme } from '../theme/ThemeProvider';
import { minTouch } from '../theme/tokens';
import { AppText } from '../ui/AppText';
import { Avatar } from '../ui/Avatar';
import { Button } from '../ui/Button';
import { Screen } from '../ui/Screen';
import { ActionSheet } from './ChatActions';
import { PeoplePicker } from './PeoplePicker';

type PersonAction = 'write' | 'remove';

const failText = (kind: ConvErrorKind, e: unknown) => convError(
  kind, e instanceof ApiError ? e.code : 'unknown', e instanceof ApiError && e.message !== e.code ? e.message : null,
);

export function ChatInfoScreen({ id }: { id: number | null }) {
  const theme = useTheme();
  const c = theme.colors;
  const { session, state: auth } = useSession();
  // MM-7h4 (Л14): зовнішньому пошук, додати / прибрати учасників і вихід закриті (§5.14.3) — рядків немає.
  const external = auth.kind === 'signedIn' && isExternal(auth.user);
  const { conversations, reloadQuiet } = useMessenger();
  const chat = id === null ? undefined : conversations?.find((x) => x.id === id);
  const isGroup = chat ? chat.type !== 'direct' : false;
  const members = useParticipants(id, chat !== undefined);
  const data = members.data;
  const [shown, setShown] = useState<{ muted?: boolean; pinned?: boolean }>({});
  const [fail, setFail] = useState<string | null>(null);
  const [person, setPerson] = useState<Person | null>(null);
  const [adding, setAdding] = useState(false);
  const busy = useRef(false);
  const src = useMedioraImage(chat?.avatar_url ?? null);
  const exclude = useMemo(() => new Set((data?.people ?? []).map((p) => p.user_id)), [data]);

  useEffect(() => {
    if (fail === null) return undefined;
    const h = setTimeout(() => setFail(null), 4000);
    return () => clearTimeout(h);
  }, [fail]);

  if (id === null || conversations === null || chat === undefined) {
    return (
      <Screen insets="bottom">
        <View style={styles.center}>
          {id !== null && conversations === null
            ? <ActivityIndicator size="large" color={c.accent} accessibilityLabel="Завантаження…" />
            : <AppText variant="body" style={styles.textCenter}>Розмова недоступна.</AppText>}
        </View>
      </Screen>
    );
  }
  const cid = chat.id;
  const muted = shown.muted ?? chat.muted;
  const pinned = shown.pinned ?? chat.pinned;
  const canManage = data !== null && data.canManage && !data.locked;
  const other = !isGroup && data ? data.people.find((p) => !p.is_me) : undefined;

  // Перемикач: нове значення — одразу, після запиту — список з сервера; збій — повернути і рядок помилки.
  const toggle = (key: 'muted' | 'pinned', value: boolean) => {
    if (busy.current) return;
    busy.current = true;
    setShown((s) => ({ ...s, [key]: value }));
    const call = key === 'muted' ? (t: string) => setMuted(t, cid, value) : (t: string) => setPinned(t, cid, value);
    session.authed(call).then(() => reloadQuiet(), (e: unknown) => setFail(failText('settings', e))).finally(() => {
      busy.current = false;
      setShown((s) => ({ ...s, [key]: undefined }));
    });
  };

  const onPersonAction = (p: Person, a: PersonAction) => {
    setPerson(null);
    if (a === 'write') {
      session.authed((t) => openDirect(t, p.user_id)).then(async (raw) => {
        const nid = parseOpened(raw);
        if (nid === null) { setFail(failText('open', null)); return; }
        await reloadQuiet();
        router.push('/chat/' + nid);
      }, (e: unknown) => setFail(failText('open', e)));
      return;
    }
    Alert.alert('Прибрати ' + p.name + ' з групи?', undefined, [
      { text: 'Скасувати', style: 'cancel' },
      {
        text: 'Прибрати', style: 'destructive', onPress: () => {
          session.authed((t) => removeParticipant(t, cid, p.user_id))
            .then(() => members.reload(), (e: unknown) => setFail(failText('remove', e)));
        },
      },
    ]);
  };

  const leave = () => {
    Alert.alert('Вийти з групи?', 'Повернутись можна, лише якщо тебе знову додадуть.', [
      { text: 'Скасувати', style: 'cancel' },
      {
        text: 'Вийти', style: 'destructive', onPress: () => {
          session.authed((t) => leaveConversation(t, cid)).then(() => {
            void reloadQuiet();
            if (router.canDismiss()) router.dismissAll();
            else router.replace('/');
          }, (e: unknown) => setFail(failText('leave', e)));
        },
      },
    ]);
  };

  const add = (ids: number[]): Promise<string | null> => session.authed((t) => addParticipants(t, cid, ids)).then(
    () => { members.reload(); return null; },
    (e: unknown) => failText('add', e),
  );

  const switchProps = { trackColor: { false: c.fieldBorder, true: c.accent }, thumbColor: c.surface, ios_backgroundColor: c.fieldBorder };

  return (
    <Screen insets="bottom">
      <ScrollView contentContainerStyle={{ padding: theme.space.lg, gap: theme.space.md }}>
        <View style={[styles.head, { gap: theme.space.sm }]}>
          <Avatar size={72} name={chat.title} pictureUrl={src?.uri ?? null} headers={src?.headers} colorKey={chat.id} />
          <AppText variant="title" accessibilityRole="header" style={styles.textCenter}>{chat.title}</AppText>
          {isGroup && data ? <AppText variant="body" color="textMuted">{membersLabel(peopleCount(data.people))}</AppText> : null}
          {other?.position ? <AppText variant="body" color="textMuted" style={styles.textCenter}>{other.position}</AppText> : null}
        </View>

        {/* MM-7h9 (Л5): пошук у розмові — і зовнішньому (§5.14.7); cid — відкрита розмова. */}
        <Pressable accessibilityRole="button" accessibilityLabel="Пошук у розмові" onPress={() => router.push('/search?c=' + cid)}
          style={({ pressed }) => [styles.row, styles.touch, { gap: theme.space.md }, pressed ? styles.pressed : null]}>
          <Ionicons name="search-outline" size={24} color={c.accentText} />
          <AppText variant="body" color="accentText" style={styles.fill}>Пошук у розмові</AppText>
        </Pressable>
        {/* MM-7h5 (Л8): медіа, файли, посилання — зовнішньому теж (маршрут відкритий, §5.14.3). */}
        {([
          ['media', 'images-outline', 'Медіа'], ['files', 'document-outline', 'Файли'], ['links', 'link-outline', 'Посилання'],
        ] as const).map(([k, icon, label]) => (
          <Pressable key={k} accessibilityRole="button" accessibilityLabel={label} onPress={() => router.push('/chat-shared/' + cid + '?k=' + k)}
            style={({ pressed }) => [styles.row, styles.touch, { gap: theme.space.md }, pressed ? styles.pressed : null]}>
            <Ionicons name={icon} size={24} color={c.accentText} />
            <AppText variant="body" color="accentText" style={styles.fill}>{label}</AppText>
          </Pressable>
        ))}
        <View style={[styles.row, styles.touch, { gap: theme.space.md }]}>
          <AppText variant="body" style={styles.fill}>Сповіщення</AppText>
          <Switch value={!muted} onValueChange={(v) => toggle('muted', !v)} accessibilityLabel="Сповіщення" {...switchProps} />
        </View>
        <View style={[styles.row, styles.touch, { gap: theme.space.md }]}>
          <AppText variant="body" style={styles.fill}>Закріпити в списку</AppText>
          <Switch value={pinned} onValueChange={(v) => toggle('pinned', v)} accessibilityLabel="Закріпити в списку" {...switchProps} />
        </View>

        {fail ? <AppText variant="caption" color="danger" accessibilityLiveRegion="polite">{fail}</AppText> : null}

        {isGroup ? (
          <View style={{ gap: theme.space.sm }}>
            <AppText variant="subtitle" accessibilityRole="header">Учасники</AppText>
            {members.error && !data ? (
              <View style={{ gap: theme.space.sm }}>
                <AppText variant="body">{members.error}</AppText>
                <Button label="Спробувати ще" onPress={members.reload} />
              </View>
            ) : data === null ? (
              <ActivityIndicator color={c.accent} accessibilityLabel="Завантаження…" />
            ) : (
              <>
                {!external && canManage ? (
                  <Pressable accessibilityRole="button" accessibilityLabel="Додати учасників" onPress={() => setAdding(true)}
                    style={({ pressed }) => [styles.row, styles.touch, { gap: theme.space.md }, pressed ? styles.pressed : null]}>
                    <Ionicons name="person-add-outline" size={24} color={c.accentText} />
                    <AppText variant="body" color="accentText" style={styles.fill}>Додати учасників</AppText>
                  </Pressable>
                ) : null}
                {data.people.map((p) => (
                  <PersonRow key={p.user_id} p={p} onPress={p.is_me || p.is_sofi ? undefined : () => setPerson(p)} />
                ))}
              </>
            )}
            {!external && data && !data.locked ? (
              <Pressable accessibilityRole="button" accessibilityLabel="Вийти з групи" onPress={leave}
                style={({ pressed }) => [styles.row, styles.touch, { gap: theme.space.md }, pressed ? styles.pressed : null]}>
                <Ionicons name="exit-outline" size={24} color={c.danger} />
                <AppText variant="body" color="danger" style={styles.fill}>Вийти з групи</AppText>
              </Pressable>
            ) : null}
          </View>
        ) : null}
      </ScrollView>
      {person !== null ? (
        <ActionSheet<PersonAction>
          title={person.name}
          rows={[
            { key: 'write', icon: 'chatbubble-outline', label: 'Написати особисто' },
            ...(!external && isGroup && canManage ? [{ key: 'remove' as const, icon: 'person-remove-outline' as const, label: 'Прибрати з групи', danger: true }] : []),
          ]}
          onAction={(a) => onPersonAction(person, a)}
          onClose={() => setPerson(null)}
        />
      ) : null}
      {adding ? (
        <PeoplePicker
          title="Додати учасників"
          exclude={exclude}
          confirmLabel={(n) => (n > 0 ? 'Додати (' + n + ')' : 'Додати')}
          onConfirm={add}
          onClose={() => setAdding(false)}
        />
      ) : null}
    </Screen>
  );
}

function PersonRow({ p, onPress }: { p: Person; onPress?(): void }) {
  const theme = useTheme();
  const src = useMedioraImage(p.avatar_url);
  const tag = p.is_me ? 'це ти' : p.is_sofi ? 'асистент' : p.is_external ? 'зовнішній' : null;
  const label = [p.name, p.position, tag].filter(Boolean).join(', ');
  const inner = (
    <>
      <Avatar size={40} name={p.name} pictureUrl={src?.uri ?? null} headers={src?.headers} colorKey={p.user_id} />
      <View style={styles.fill}>
        <AppText variant="body" numberOfLines={1}>{p.name}</AppText>
        {p.position ? <AppText variant="caption" color="textMuted">{p.position}</AppText> : null}
      </View>
      {tag ? <AppText variant="caption" color="textMuted">{tag}</AppText> : null}
    </>
  );
  const style = [styles.row, styles.touch, { gap: theme.space.md, paddingVertical: theme.space.xs }];
  if (!onPress) return <View accessible accessibilityLabel={label} style={style}>{inner}</View>;
  return (
    <Pressable accessibilityRole="button" accessibilityLabel={label} onPress={onPress}
      style={({ pressed }) => [...style, pressed ? styles.pressed : null]}>
      {inner}
    </Pressable>
  );
}

const styles = StyleSheet.create({
  fill: { flex: 1 },
  center: { flex: 1, alignItems: 'center', justifyContent: 'center' },
  textCenter: { textAlign: 'center' },
  head: { alignItems: 'center' },
  row: { flexDirection: 'row', alignItems: 'center' },
  touch: { minHeight: minTouch },
  pressed: { opacity: 0.6 },
});
