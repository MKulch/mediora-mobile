// MM-7h5 (Л3): «Переслати» — вибір розмови з пошуком (лише особисті й групи, без поточної і без чату з Софі),
// підтвердження, POST …/forward з client_key. Ключ — сталий на пару (повідомлення, ціль), поки відкрито аркуш:
// повторний тап по тій самій цілі після збою — той самий ключ (правило 402); ціль з людьми клієнта — друге
// підтвердження й той самий запит з тим самим ключем і confirm_external (§5.11.3). Зразок вікна — PeoplePicker.
import { useEffect, useMemo, useRef, useState } from 'react';
import { ActivityIndicator, Alert, FlatList, Modal, Pressable, StyleSheet, TextInput, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { ApiError } from '../api/http';
import { isExternal } from '../auth/session';
import { useSession } from '../auth/SessionProvider';
import { useMedioraImage } from '../media/useMedioraImage';
import { forwardError, parseForwardResult } from '../messenger/conversationCore';
import { forwardTargets, type Conversation } from '../messenger/messengerCore';
import { forwardMessage, getSofiUserId } from '../messenger/messengerApi';
import { useMessenger } from '../messenger/MessengerProvider';
import { retryWait, uuidV4 } from '../messenger/sendCore';
import type { Message } from '../messenger/threadCore';
import { useTheme } from '../theme/ThemeProvider';
import { minTouch } from '../theme/tokens';
import { AppText } from '../ui/AppText';
import { useKeyboardInset } from '../ui/useKeyboardInset';
import { Avatar } from '../ui/Avatar';

const wait = (ms: number) => new Promise<void>((r) => setTimeout(r, ms));

export function ForwardSheet({ message, fromId, onDone, onClose }: {
  message: Message; fromId: number; onDone(text: string): void; onClose(): void;
}) {
  const theme = useTheme();
  const c = theme.colors;
  const insets = useSafeAreaInsets();
  // MM-9h (Л11): поле пошуку зверху — кінець списку над клавіатурою (низ контейнера = клавіатура), список ховає її при прокрутці.
  const kb = useKeyboardInset();
  const { session, state: auth } = useSession();
  const external = auth.kind === 'signedIn' && isExternal(auth.user);
  const { conversations, reloadQuiet } = useMessenger();
  const [q, setQ] = useState('');
  const [sofiId, setSofiId] = useState<number | null>(null);
  const [sending, setSending] = useState<number | null>(null);
  const [fail, setFail] = useState<string | null>(null);
  const keys = useRef(new Map<number, string>());
  const lastAt = useRef(new Map<number, number>());
  const busy = useRef(false);

  // Раз при відкритті; поки не прийшов — список уже показується (Р60: зовнішньому — client-dm).
  useEffect(() => {
    let alive = true;
    void session.authed((t) => getSofiUserId(t, external)).then((id) => { if (alive) setSofiId(id); }, () => {});
    return () => { alive = false; };
  }, [session, external]);

  const list = useMemo(() => forwardTargets(conversations ?? [], fromId, sofiId, q), [conversations, fromId, sofiId, q]);

  const send = async (target: Conversation, confirmExternal: boolean) => {
    busy.current = true;
    setSending(target.id);
    setFail(null);
    let key = keys.current.get(target.id);
    if (key === undefined) { key = uuidV4(); keys.current.set(target.id, key); }
    const k = key;
    const pause = retryWait(lastAt.current.get(target.id) ?? 0, Date.now());
    if (pause > 0) await wait(pause);
    lastAt.current.set(target.id, Date.now());
    try {
      const raw = await session.authed((t) => forwardMessage(t, fromId, message.id, target.id, k, confirmExternal));
      if (parseForwardResult(raw) === null) throw new ApiError('unknown', 200);
      busy.current = false;
      setSending(null);
      void reloadQuiet();
      onDone('Переслано');
    } catch (e: unknown) {
      busy.current = false;
      setSending(null);
      const code = e instanceof ApiError ? e.code : 'unknown';
      if (code === 'external_confirm_required' && !confirmExternal) {
        // MM-7h7 (Л4): зовнішній сам учасник цілі — сервер питає завжди; повтор тим самим ключем мовчки.
        if (external) { void send(target, true); return; }
        Alert.alert('Цю розмову бачать люди клієнта', 'Переслати повідомлення сюди?', [
          { text: 'Скасувати', style: 'cancel' },
          { text: 'Переслати', onPress: () => { if (!busy.current) void send(target, true); } },
        ]);
        return;
      }
      setFail(forwardError(code, null, e instanceof ApiError && e.message !== e.code ? e.message : null));
    }
  };

  const pick = (target: Conversation) => {
    if (busy.current) return;
    Alert.alert(`Переслати в «${target.title}»?`, undefined, [
      { text: 'Скасувати', style: 'cancel' },
      { text: 'Переслати', onPress: () => { if (!busy.current) void send(target, false); } },
    ]);
  };

  return (
    <Modal visible animationType="slide" onRequestClose={onClose}>
      <View style={[styles.fill, {
        backgroundColor: c.bg, paddingTop: insets.top + theme.space.sm, paddingBottom: kb > 0 ? kb : insets.bottom + theme.space.md,
        paddingHorizontal: theme.space.md, gap: theme.space.md,
      }]}>
        <View style={[styles.row, { gap: theme.space.sm }]}>
          <AppText variant="subtitle" accessibilityRole="header" numberOfLines={1} style={styles.fill}>Переслати</AppText>
          <Pressable accessibilityRole="button" accessibilityLabel="Скасувати" onPress={onClose} hitSlop={theme.space.xs}
            style={({ pressed }) => [styles.touch, pressed ? styles.pressed : null]}>
            <AppText variant="label" color="accentText">Скасувати</AppText>
          </Pressable>
        </View>
        <TextInput
          value={q}
          onChangeText={setQ}
          autoCorrect={false}
          placeholder="Пошук розмов"
          placeholderTextColor={c.textMuted}
          accessibilityLabel="Пошук розмов"
          style={[styles.input, {
            backgroundColor: c.surface, borderColor: c.fieldBorder, borderRadius: theme.radius.lg,
            paddingHorizontal: theme.space.md, paddingVertical: theme.space.sm, color: c.text,
            fontSize: theme.type.body.fontSize,
          }, theme.fontsLoaded ? { fontFamily: theme.type.body.fontFamily } : null]}
        />
        {fail ? <AppText variant="caption" color="danger" accessibilityLiveRegion="polite">{fail}</AppText> : null}
        <View style={styles.fill}>
          {list.length === 0 ? (
            <AppText variant="body" color="textMuted">Нічого не знайдено.</AppText>
          ) : (
            <FlatList
              data={list}
              keyExtractor={(x) => String(x.id)}
              keyboardShouldPersistTaps="handled"
              keyboardDismissMode="on-drag"
              renderItem={({ item }) => <TargetRow chat={item} sending={sending === item.id} onPress={() => pick(item)} />}
            />
          )}
        </View>
      </View>
    </Modal>
  );
}

function TargetRow({ chat, sending, onPress }: { chat: Conversation; sending: boolean; onPress(): void }) {
  const theme = useTheme();
  const c = theme.colors;
  const src = useMedioraImage(chat.avatar_url);
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={chat.title}
      accessibilityState={{ busy: sending }}
      onPress={onPress}
      style={({ pressed }) => [styles.row, styles.touch, { gap: theme.space.md, paddingVertical: theme.space.xs },
        pressed ? styles.pressed : null]}
    >
      <Avatar size={40} name={chat.title} pictureUrl={src?.uri ?? null} headers={src?.headers} colorKey={chat.id} />
      <AppText variant="body" numberOfLines={1} style={styles.fill}>{chat.title}</AppText>
      {sending ? <ActivityIndicator color={c.accent} /> : null}
    </Pressable>
  );
}

const styles = StyleSheet.create({
  fill: { flex: 1 },
  row: { flexDirection: 'row', alignItems: 'center' },
  touch: { minHeight: minTouch, justifyContent: 'center' },
  input: { minHeight: minTouch, borderWidth: StyleSheet.hairlineWidth },
  pressed: { opacity: 0.6 },
});
