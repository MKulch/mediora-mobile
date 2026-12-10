// MM-7b (Л7): розмова — бульбашки, дні, «Нові повідомлення», цитати, реакції, файли (показ), згадки іменами.
// Новіше внизу (FlatList inverted), старіші догружаються прокруткою вгору.
// MM-7c (Л9): поле вводу, надсилання, черга неотриманих («Надсилається…», «Не надіслано»), швидкі відповіді.
// MM-7h (Л13): аркуш дій з повідомленням, відповідь і редагування смужкою над полем, копіювання, видалення, «непрочитане».
import Ionicons from '@expo/vector-icons/Ionicons';
import * as Clipboard from 'expo-clipboard';
import { Stack, useFocusEffect, useNavigation, useRouter } from 'expo-router';
// MM-7f (Л3): кнопка «вниз» з лічильником нових; (Л5) список «Прочитали» в групі. Бульбашка — MessageBubble.tsx.
import { useCallback, useEffect, useMemo, useRef, useState, type ComponentRef, type ReactNode } from 'react';
import {
  ActivityIndicator, Alert, FlatList, Pressable, ScrollView, StyleSheet, TextInput, View,
  type NativeScrollEvent, type ListViewToken, type NativeSyntheticEvent,
} from 'react-native';

import { isExternal } from '../auth/session';
import { useSession } from '../auth/SessionProvider';
import { useMedioraImage } from '../media/useMedioraImage';
import {
  applyMention, canReact, codeText, copyText, editText, mentionCandidates, mentionQuery, messageActions, replyPreview, MENTION_LIST_MAX,
  type MentionCandidate, type MessageAction,
} from '../messenger/actionsCore';
import { getSofiUserId } from '../messenger/messengerApi';
import { liftToSeriesEnd, newCount, showJump, type Reader } from '../messenger/liveCore';
import { useMessenger } from '../messenger/MessengerProvider';
import { fileKind, type FileKind } from '../messenger/richText';
import { pickFiles, pickMedia, takePhoto } from '../media/pick';
import { addPicked, MAX_PICKED, outgoingLabel, progressLabel, quickReplies, type Outgoing, type Picked } from '../messenger/sendCore';
import {
  fileSize, LAND_HOLD_FIXES, landHold, maxId, seenMax, threadItems, type LandEvent, type LandHold, type Message, type ThreadItem,
} from '../messenger/threadCore';
import { useThread } from '../messenger/useThread';
import { membersLabel, peopleCount } from '../messenger/conversationCore';
import { useParticipants } from '../messenger/useParticipants';
import { setOpenChat, setOpenTask } from '../push/tray';
import { mergeMentions } from '../tasks/discussion';
import { getMentionCandidates } from '../tasks/tasksApi';
import { useTheme } from '../theme/ThemeProvider';
import { minTouch } from '../theme/tokens';
import { AppText } from '../ui/AppText';
import { Avatar } from '../ui/Avatar';
import { Button } from '../ui/Button';
import { Screen } from '../ui/Screen';
import { HIDDEN, Item } from './MessageBubble';
import { AttachSheet, type AttachKind } from './AttachSheet';
import { FileBadge } from './FileBadge';
import { ForwardSheet } from './ForwardSheet';
import { MessageActions } from './MessageActions';
import { PickedStrip, type PickNote } from './PickedStrip';
import { ReactionsSheet } from './ReactionsSheet';
import { ReadersSheet } from './ReadersSheet';

const UNKNOWN = (uid: number): Reader => ({ user_id: uid, name: 'Невідомий', avatar_url: null });

type Row = ThreadItem | { kind: 'out'; key: string; o: Outgoing };

// MM-7h4 (Л3): список перевернутий — нуль його координат унизу екрана; scrollToIndex рахує
// max(0, offset − viewPosition × (видимо − висота рядка)), тож 1 ставить рядок угору екрана, 0 — униз.
// Межа «Нові повідомлення» — вгорі, нижче — перше непрочитане; межа й так на першому екрані — список лишається внизу.
const LAND_VIEW_POSITION = 1;

// MM-9c (Л9): обговорення завдання — той самий екран розмови в рамках завдання (артборд 9). Без пропа task — як було.
export type TaskChat = {
  id: string;
  conversationId: number | null;
  mode: 'chat' | 'read';
  title: string;
  onJoin?: () => Promise<string | null>;
  strip?: ReactNode;
};

// MM-9c (Л9, Л10): «до картки» — назад, коли попередній екран — картка цього завдання; інакше відкрити картку.
export function useToTaskCard(taskId: string): () => void {
  const router = useRouter();
  const navigation = useNavigation();
  return useCallback(() => {
    const st = navigation.getState();
    const prev = st && st.index > 0 ? st.routes[st.index - 1] : undefined;
    const prevId = prev?.params && typeof prev.params === 'object' ? (prev.params as { id?: unknown }).id : undefined;
    if (prev?.name === 'task/[id]' && String(prevId) === taskId) router.back();
    else router.push('/task/' + taskId);
  }, [navigation, router, taskId]);
}

export function ChatScreen({ id, focusId = null, task }: { id: number | null; focusId?: number | null; task?: TaskChat }) {
  const theme = useTheme();
  const c = theme.colors;
  const { conversations } = useMessenger();
  // MM-7h5 (Л5): зовнішньому «хто поставив реакцію» закритий (§5.14.3, Р60).
  const { session, state: auth } = useSession();
  const external = auth.kind === 'signedIn' && isExternal(auth.user);
  // MM-9c (Л9): в обговоренні розмова — task.conversationId (лише учасником); не учасник — читання без розмови.
  const readOnly = task?.mode === 'read';
  const convId = task ? (task.mode === 'chat' ? task.conversationId : null) : id;
  const chat = task || id === null ? undefined : conversations?.find((x) => x.id === id);
  const title = task ? 'Обговорення' : chat?.title || 'Розмова';
  const isGroup = task ? true : chat ? chat.type !== 'direct' : false;
  const t = useThread(convId, isGroup, task ? { taskId: task.id, read: readOnly } : undefined);
  // MM-7h2 (Л5): у групі під назвою — кількість людей (без асистента); особиста — без запиту учасників.
  // MM-9c: у режимі читання convId = null — учасників не питаємо.
  const members = useParticipants(convId, isGroup);
  const subtitle = task ? task.title : isGroup && members.data ? membersLabel(peopleCount(members.data.people)) : null;
  // MM-7g2 (Л3): розмова у фокусі — пуш про неї не показується; втрата фокуса чи демонтаж — скинути (якщо досі ця).
  useFocusEffect(useCallback(() => {
    if (convId === null) return undefined;
    setOpenChat(convId);
    return () => setOpenChat(null, convId);
  }, [convId]));
  // MM-9c (Л12): обговорення у фокусі — пуш про його повідомлення не показується.
  const taskId = task?.id ?? null;
  useFocusEffect(useCallback(() => {
    if (taskId === null) return undefined;
    setOpenTask(taskId);
    return () => setOpenTask(null, taskId);
  }, [taskId]));
  const toCard = useToTaskCard(taskId ?? '');
  const thread = useMemo(() => threadItems(t.messages, t.lastReadAtOpen, isGroup, new Date()), [t.messages, t.lastReadAtOpen, isGroup]);
  const items = useMemo<Row[]>(
    () => [
      // Черга — після повідомлень (новіше внизу); список перевернутий, тож вона — на початку даних.
      ...t.outgoing.map((o) => ({ kind: 'out' as const, key: 'out:' + o.key, o })).reverse(),
      ...[...thread].reverse(),
    ],
    [thread, t.outgoing],
  );
  // MM-7g2 (Л2): мініаватари — під останньою бульбашкою серії (прапорці first / last з threadItems).
  // anchor — найменший id, з якого підняли аватари: список «Прочитали» при тапі містить усіх, чиї аватари видно.
  const { heads, anchor } = useMemo(() => {
    const ends = new Map<number, number>();
    let run: number[] = [];
    for (const it of thread) {
      if (it.kind !== 'msg') continue;
      if (it.first) run = [];
      run.push(it.m.id);
      if (it.last) { for (const mid of run) ends.set(mid, it.m.id); run = []; }
    }
    // MM-7h10 (Л2): переносимо лише тих, хто дочитав до кінця серії; reads === null — без переносу.
    const reads: ReadonlyMap<number, number> = t.reads ?? new Map();
    const at = new Map<number, number>();
    for (const [k, uids] of t.heads) {
      const to = ends.get(k);
      if (to === undefined || to === k) continue;
      if (uids.some((uid) => (reads.get(uid) ?? -Infinity) >= to)) at.set(to, Math.min(at.get(to) ?? to, k));
    }
    return { heads: liftToSeriesEnd(t.heads, ends, reads), anchor: at };
  }, [thread, t.heads, t.reads]);
  const [draft, setDraft] = useState('');
  // MM-7h7 (Л7): згадки «@» — лише в групі; каретка з onSelectionChange; обрані цього разу (id → ім'я) — на сервер маркером.
  const [caret, setCaret] = useState(0);
  const [sel, setSel] = useState<{ start: number; end: number } | undefined>(undefined);
  const [chosen, setChosen] = useState<Record<string, string>>({});
  const [sofiId, setSofiId] = useState<number | null>(null);
  const sofiAsked = useRef(false);
  useEffect(() => {
    // Пункт «Софі» — лише працівнику в групі; раз на екран; збій — без пункту.
    // MM-9c (Л9): в обговоренні Софі немає — getSofiUserId не кличеться.
    if (!isGroup || external || task || sofiAsked.current) return undefined;
    sofiAsked.current = true;
    let alive = true;
    void session.authed((tk) => getSofiUserId(tk, false)).then((sid) => { if (alive) setSofiId(sid); }, () => {});
    return () => { alive = false; };
  }, [session, isGroup, external, task]);
  const mq = isGroup && members.data ? mentionQuery(draft, caret) : null;
  const sofiOn = isGroup && !external && !task && sofiId !== null;
  // MM-9c (Л9): згадки в обговоренні — люди розмови + серверні кандидати getMentionCandidates (лише співробітнику; q ≥ 2; ≤ 1 запит на 300 мс;
  // відповідь для старого q — геть).
  const [server, setServer] = useState<{ q: string; data: unknown } | null>(null);
  const mqText = mq?.q ?? null;
  const mqNow = useRef(mqText);
  mqNow.current = mqText;
  useEffect(() => {
    if (taskId === null || external || mqText === null || mqText.length < 2) return undefined;
    const q = mqText;
    const h = setTimeout(() => {
      void session.authed((tk) => getMentionCandidates(tk, taskId, q)).then((data) => {
        if (mqNow.current === q) setServer({ q, data });
      }, () => {});
    }, 300);
    return () => clearTimeout(h);
  }, [session, taskId, external, mqText]);
  const serverNow = server !== null && mq !== null && server.q === mq.q ? server.data : null;
  const cands = useMemo(() => {
    if (!mq || !members.data) return null;
    if (task) return mergeMentions(mentionCandidates(members.data.people, mq.q, false), serverNow, mq.q, MENTION_LIST_MAX);
    return mentionCandidates(members.data.people, mq.q, sofiOn);
  }, [mq?.start, mq?.q, members.data, sofiOn, task, serverNow]);
  const clearDraft = () => { setDraft(''); setChosen({}); };
  const pickMention = (m: MentionCandidate) => {
    if (!mq) return;
    const r = applyMention(draft, mq, caret, m.insert);
    setDraft(r.text);
    setCaret(r.caret);
    setSel({ start: r.caret, end: r.caret });
    // Софі — лише текст «@Софі », без маркера.
    if (m.id !== null) setChosen((cur) => ({ ...cur, [String(m.id)]: m.name }));
  };
  // MM-7h (Л13): аркуш дій, відповідь, редагування; рядок-повідомлення над полем — сам зникає через 3 с.
  const router = useRouter();
  const inputRef = useRef<ComponentRef<typeof TextInput>>(null);
  const [actionsFor, setActionsFor] = useState<Message | null>(null);
  const [replyTo, setReplyTo] = useState<Message | null>(null);
  const [editing, setEditing] = useState<Message | null>(null);
  // MM-7h5 (Л3): аркуш «Переслати».
  const [forwarding, setForwarding] = useState<Message | null>(null);
  const [reactorsFor, setReactorsFor] = useState<{ m: Message; glyph: string } | null>(null);
  const [note, setNote] = useState<{ text: string } | null>(null);
  const showNote = useCallback((text: string | null) => { if (text) setNote({ text }); }, []);
  useEffect(() => {
    if (note === null) return undefined;
    const h = setTimeout(() => setNote(null), 3000);
    return () => clearTimeout(h);
  }, [note]);
  // Поле — після того, як аркуш закрився.
  const focusInput = () => setTimeout(() => inputRef.current?.focus(), 300);
  const onAction = (a: MessageAction, m: Message) => {
    setActionsFor(null);
    if (a === 'reply') {
      if (editing) clearDraft();
      setEditing(null);
      setReplyTo(m);
      focusInput();
    } else if (a === 'copy' || a === 'copyCode') {
      Clipboard.setStringAsync(a === 'copy' ? copyText(m) : codeText(m)).then(() => showNote('Скопійовано'), () => {});
    } else if (a === 'forward') {
      setForwarding(m);
    } else if (a === 'edit') {
      setReplyTo(null);
      setEditing(m);
      setChosen({});
      setDraft(editText(m));
      focusInput();
    } else if (a === 'delete') {
      Alert.alert('Видалити повідомлення?', 'Його більше не побачить ніхто в розмові.', [
        { text: 'Скасувати', style: 'cancel' },
        { text: 'Видалити', style: 'destructive', onPress: () => void t.remove(m.id).then(showNote) },
      ]);
    } else {
      // Відкритий екран знову позначив би прочитаним — після успіху назад до списку.
      void t.markUnread(m.id).then((err) => {
        if (err) { showNote(err); return; }
        if (router.canGoBack()) router.back();
        else router.replace(taskId !== null ? '/task/' + taskId : '/');
      });
    }
  };
  // MM-9f (Л10): «Створити завдання» — звичайне (не службове, не видалене) повідомлення з id. Чат — і зовнішньому (право —
  // на сервері: subject_forbidden); обговорення — лише співробітнику (from: work_item зовнішньому закрито).
  const createTaskFrom = (m: Message): (() => void) | undefined => {
    if (!canReact(m) || !(m.id > 0)) return undefined;
    const go = (path: string) => () => { setActionsFor(null); router.push(path); };
    if (task) return !external ? go(`/task-new?from=work_item&id=${task.id}&anchor=${m.id}`) : undefined;
    return convId !== null ? go(`/task-new?from=conversation&id=${convId}&anchor=${m.id}`) : undefined;
  };
  const onReact = (m: Message, glyph: string) => void t.react(m.id, glyph).then(showNote);
  // MM-9c (Л9): не учасник — тап по реакції нічого; довгий тап — лише копіювання (без аркуша дій).
  const noReact = () => {};
  const copyOnly = (m: Message) => {
    const can = messageActions(m).filter((a): a is 'copy' | 'copyCode' => a === 'copy' || a === 'copyCode');
    if (can.length === 0) return;
    Alert.alert('', undefined, [
      ...can.map((a) => ({ text: a === 'copy' ? 'Копіювати' : 'Копіювати код', onPress: () => onAction(a, m) })),
      { text: 'Скасувати', style: 'cancel' as const },
    ]);
  };
  const [joining, setJoining] = useState(false);
  const [joinError, setJoinError] = useState<string | null>(null);
  const join = () => {
    if (!task?.onJoin || joining) return;
    setJoining(true);
    setJoinError(null);
    void task.onJoin().then((err) => { setJoining(false); setJoinError(err); }, () => { setJoining(false); });
  };
  // Поки щось у черзі — швидких відповідей немає (щоб не надіслати дві поспіль); у режимі редагування — теж.
  const last = t.outgoing.length === 0 ? t.messages[t.messages.length - 1] : undefined;
  const quick = editing ? [] : quickReplies(isGroup, last, draft);
  // MM-7f (Л3): кнопка «вниз» — коли прокручено вгору; лічильник — нові вхідні від моменту, як людина пішла вгору.
  const listRef = useRef<FlatList<Row>>(null);
  const [jump, setJump] = useState(false);
  const jumpRef = useRef(false);
  const [sinceId, setSinceId] = useState<number | null>(null);
  const onScroll = (e: NativeSyntheticEvent<NativeScrollEvent>) => {
    const away = showJump(e.nativeEvent.contentOffset.y);
    if (away === jumpRef.current) return;
    jumpRef.current = away;
    setJump(away);
    setSinceId(away ? maxId(t.messages) : null);
  };
  const toBottom = () => listRef.current?.scrollToOffset({ offset: 0, animated: true });
  const fresh = jump ? newCount(t.messages, sinceId) : 0;
  const send = (text: string) => {
    t.send(text);
    if (jumpRef.current) toBottom();
  };
  // MM-7g (Л8): вибране для надсилання — лише в пам'яті екрана; межу й розмір перевіряє сервер.
  const [picked, setPicked] = useState<Picked[]>([]);
  const [pickNote, setPickNote] = useState<PickNote>(null);
  const [attach, setAttach] = useState(false);
  const canSend = draft.trim() !== '' || (!editing && picked.length > 0);
  const submit = () => {
    if (!canSend) return;
    if (editing) {
      const target = editing;
      void t.edit(target.id, draft, chosen).then((err) => {
        if (err) { showNote(err); return; }
        setEditing((cur) => (cur?.id === target.id ? null : cur));
        clearDraft();
      });
      return;
    }
    t.send(draft, picked, replyTo ? { id: replyTo.id, ...replyPreview(replyTo) } : null, chosen);
    if (jumpRef.current) toBottom();
    clearDraft();
    setPicked([]);
    setPickNote(null);
    setReplyTo(null);
  };
  const bar = editing ?? replyTo;
  const onPick = (kind: AttachKind) => {
    setAttach(false);
    if (picked.length >= MAX_PICKED) { setPickNote('limit'); return; }
    // Системний вибір — після того, як аркуш закрився.
    setTimeout(() => {
      const run = kind === 'media' ? pickMedia(MAX_PICKED - picked.length) : kind === 'camera' ? takePhoto() : pickFiles();
      void run.then((r) => {
        if (r === null) return;
        if ('denied' in r) { setPickNote('denied'); return; }
        // Поки відкритий системний вибір, людина вибране не змінює — picked з цього рендера актуальний.
        const next = addPicked(picked, r.files);
        setPicked(next.list);
        setPickNote(next.dropped > 0 ? 'limit' : null);
      });
    }, 300);
  };
  // MM-7f (Л5): читачі в групі — мініаватари під повідомленням, тап — список «Прочитали».
  const [sheet, setSheet] = useState<number | null>(null);
  // MM-7h3 (Л8): перехід до повідомлення — зі знайденого (?m= → focusId, раз на значення) і з цитати (без зміни адреси).
  // reveal догружає старіші (межа — у useThread); прокрутка — коли повідомлення вже в items; підсвітка — 2 с.
  const [highlight, setHighlight] = useState<number | null>(null);
  const [scrollTo, setScrollTo] = useState<number | null>(null);
  const retried = useRef(false);
  // MM-7h4 (Л3): останній запит прокрутки — повтор після onScrollToIndexFailed з тими самими параметрами.
  const lastScroll = useRef<{ animated: boolean; viewPosition: number }>({ animated: true, viewPosition: 0.5 });
  // MM-7h7 (Л5): режим останньої прокрутки — посадка на межу (утримання, до LAND_HOLD_FIXES повторів невдалої
  // прокрутки через 150 мс) чи перехід до повідомлення (?m=, цитата — як було: один повтор через 300 мс).
  const scrollMode = useRef<'land' | 'jump'>('jump');
  const hold = useRef<LandHold>({ active: false, fixes: 0, lastAt: 0 });
  const failTries = useRef(0);
  const itemsNow = useRef(items);
  itemsNow.current = items;
  const holdStep = (ev: LandEvent): boolean => {
    const r = landHold(hold.current, ev);
    hold.current = r.next;
    return r.scroll;
  };
  const scrollRow = (index: number, opts: { animated: boolean; viewPosition: number }) => {
    lastScroll.current = opts;
    listRef.current?.scrollToIndex({ index, ...opts });
  };
  const landIndex = () => itemsNow.current.findIndex((it) => it.kind === 'new');
  const reland = () => {
    const index = landIndex();
    if (index >= 0) scrollRow(index, { animated: false, viewPosition: LAND_VIEW_POSITION });
  };
  const { reveal } = t;
  const jumpTo = useCallback((mid: number) => {
    void reveal(mid).then((r) => {
      if (r === 'shown') { retried.current = false; setScrollTo(mid); }
      else showNote(r === 'far' ? 'Повідомлення далеко в історії — прокрути вгору, щоб його знайти.' : 'Повідомлення недоступне.');
    });
  }, [reveal, showNote]);
  const focused = useRef<number | null>(null);
  useEffect(() => {
    if (t.status !== 'ready' || focusId === null || focused.current === focusId) return;
    focused.current = focusId;
    jumpTo(focusId);
  }, [t.status, focusId, jumpTo]);
  useEffect(() => {
    if (scrollTo === null) return;
    const index = items.findIndex((it) => it.kind === 'msg' && it.m.id === scrollTo);
    if (index < 0) return;
    setScrollTo(null);
    holdStep({ type: 'stop' });
    scrollMode.current = 'jump';
    scrollRow(index, { animated: true, viewPosition: 0.5 });
    setHighlight(scrollTo);
  }, [scrollTo, items]);
  // MM-7h4 (Л3): посадка на межу «Нові повідомлення» — раз на ключ; перехід з ?m= має перевагу; людина гортала — ні.
  const dragged = useRef(false);
  const landed = useRef<string | null>(null);
  useEffect(() => { dragged.current = false; landed.current = null; holdStep({ type: 'stop' }); }, [id]);
  useEffect(() => {
    const l = t.landing;
    if (l === null || focusId !== null || dragged.current || landed.current === l.key) return;
    const index = items.findIndex((it) => it.kind === 'new');
    if (index < 0) return;
    landed.current = l.key;
    retried.current = false;
    failTries.current = 0;
    scrollMode.current = 'land';
    holdStep({ type: 'start', now: Date.now() });
    scrollRow(index, { animated: false, viewPosition: LAND_VIEW_POSITION });
  }, [t.landing, items, focusId]);
  // MM-7h7 (Л5): висоти рядків нижче межі ще ростуть (картинки, заставки, цитати) — у перевернутому списку це штовхає
  // межу вгору за екран; поки триває утримання, кожна зміна висоти вмісту повертає межу на місце.
  const onContentSize = () => {
    if (scrollMode.current !== 'land' || dragged.current) return;
    if (holdStep({ type: 'fix', now: Date.now() })) reland();
  };
  const onDrag = () => {
    dragged.current = true;
    holdStep({ type: 'drag' });
  };
  useEffect(() => {
    if (highlight === null) return undefined;
    const h = setTimeout(() => setHighlight(null), 2000);
    return () => clearTimeout(h);
  }, [highlight]);
  // MM-7h4 (Л8): «прочитано» — лише побачене (≥ 50 % щонайменше 250 мс); обидва пропси сталі — FlatList не дозволяє їх міняти.
  const seenNow = useRef(t.seen);
  seenNow.current = t.seen;
  const viewabilityConfig = useRef({ itemVisiblePercentThreshold: 50, minimumViewTime: 250 }).current;
  const onViewableItemsChanged = useRef(({ viewableItems }: { viewableItems: ListViewToken[] }) => {
    const max = seenMax(viewableItems.map((v) => v.item as Row).flatMap((it) => (it.kind === 'msg' ? [it.m.id] : [])));
    if (max > 0) seenNow.current(max);
  }).current;
  const onScrollFail = (info: { index: number; averageItemLength: number }) => {
    listRef.current?.scrollToOffset({ offset: info.averageItemLength * info.index, animated: false });
    if (scrollMode.current === 'land') {
      // Межа далеко за відмальованим вікном: оцінка зсуву, далі повтор через 150 мс — до LAND_HOLD_FIXES разів на ключ.
      if (dragged.current || failTries.current >= LAND_HOLD_FIXES) return;
      failTries.current += 1;
      setTimeout(() => { if (scrollMode.current === 'land' && !dragged.current) reland(); }, 150);
      return;
    }
    if (retried.current) return;
    retried.current = true;
    const opts = lastScroll.current;
    setTimeout(() => listRef.current?.scrollToIndex({ index: info.index, ...opts }), 300);
  };
  // MM-7h9 (Л4): names — мініаватари й аркуш «Прочитали»; count — лише кількість (viewedLabel) без імен; none — нічого.
  const names = !readOnly && t.receipts === 'names';
  const extra = useMemo(() => ({ receipt: t.receipt, heads, readers: t.readers, highlight, receipts: t.receipts }),
    [t.receipt, heads, t.readers, highlight, t.receipts]);

  let body;
  if (t.status === 'loading') {
    body = (
      <View style={styles.center}>
        <ActivityIndicator size="large" color={c.accent} accessibilityLabel="Завантаження…" />
      </View>
    );
  } else if (t.status === 'error') {
    const closed = t.error === 'forbidden' || t.error === 'invalid_id';
    body = (
      <View style={[styles.center, { gap: theme.space.md }]}>
        <AppText variant="body" style={styles.textCenter}>
          {t.error === 'network' ? "Немає зв'язку з Медіорою." : closed ? 'Розмова недоступна.' : 'Не вдалося завантажити розмову.'}
        </AppText>
        {closed ? null : <Button label="Спробувати ще" onPress={t.reload} />}
      </View>
    );
  } else if (t.messages.length === 0 && t.outgoing.length === 0) {
    body = (
      <View style={styles.center}>
        <AppText variant="body" color="textMuted" style={styles.textCenter}>Повідомлень ще немає.</AppText>
      </View>
    );
  } else {
    body = (
      <View style={styles.flex}>
        <FlatList
          ref={listRef}
          inverted
          data={items}
          keyExtractor={(item) => item.key}
          renderItem={({ item }) => (item.kind === 'out'
            ? <OutBubble o={item.o} onRetry={t.retry} onDiscard={t.discard} />
            : <Item item={item} directKey={isGroup ? null : chat?.id ?? null}
              receipt={item.kind === 'msg' && t.receipt && item.m.id === t.receipt.messageId ? t.receipt.label : null}
              heads={item.kind === 'msg' && names ? heads.get(item.m.id)?.map((uid) => t.readers.get(uid) ?? UNKNOWN(uid)) : undefined}
              viewed={item.kind === 'msg' && !readOnly && t.receipts === 'count' ? heads.get(item.m.id)?.length : undefined}
              onHeads={names ? (mid) => setSheet(anchor.get(mid) ?? mid) : undefined}
              onLongPress={(m) => (readOnly ? copyOnly(m) : setActionsFor(m))} onReact={readOnly ? noReact : onReact}
              onReactors={!external && !readOnly ? (m, glyph) => setReactorsFor({ m, glyph }) : undefined}
              highlight={item.kind === 'msg' && item.m.id === highlight} onQuote={jumpTo} />)}
          extraData={extra}
          onScrollToIndexFailed={onScrollFail}
          onScroll={onScroll}
          onScrollBeginDrag={onDrag}
          onContentSizeChange={onContentSize}
          viewabilityConfig={viewabilityConfig}
          onViewableItemsChanged={onViewableItemsChanged}
          scrollEventThrottle={64}
          onEndReached={t.loadOlder}
          onEndReachedThreshold={0.3}
          initialNumToRender={15}
          maxToRenderPerBatch={10}
          windowSize={7}
          ListFooterComponent={t.loadingOlder ? <ActivityIndicator color={c.accent} accessibilityLabel="Завантаження…" /> : undefined}
        />
        {jump ? (
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={`До останніх повідомлень${fresh > 0 ? `, нових: ${fresh}` : ''}`}
            onPress={toBottom}
            style={({ pressed }) => [styles.fab, {
              right: theme.space.md, bottom: theme.space.sm, backgroundColor: c.surface, borderColor: c.border,
            }, pressed ? styles.pressed : null]}
          >
            <Ionicons name="chevron-down" size={24} color={c.text} />
            {fresh > 0 ? (
              <View style={[styles.count, { backgroundColor: c.accent, paddingHorizontal: theme.space.xs }]} {...HIDDEN}>
                <AppText variant="caption" color="onAccent">{fresh > 99 ? '99+' : String(fresh)}</AppText>
              </View>
            ) : null}
          </Pressable>
        ) : null}
        {sheet !== null && t.reads && names ? (
          <ReadersSheet messageId={sheet} reads={t.reads} readers={t.readers} onClose={() => setSheet(null)} />
        ) : null}
        {reactorsFor && !external ? (
          <ReactionsSheet message={reactorsFor.m} initial={reactorsFor.glyph} onClose={() => setReactorsFor(null)} />
        ) : null}
      </View>
    );
  }

  return (
    <Screen insets="bottom" keyboard background="chatBg">
      {task ? (
        <Stack.Screen options={{ title, headerTitle: () => <DiscussionTitle title={title} subtitle={task.title} onPress={toCard} /> }} />
      ) : (
        <Stack.Screen options={{ title, headerTitle: () => <ChatTitle title={title} subtitle={subtitle} avatarUrl={chat?.avatar_url ?? null} colorKey={chat?.id}
          onPress={id === null ? undefined : () => router.push('/chat-info/' + id)} /> }} />
      )}
      {task?.strip ?? null}
      {body}
      {readOnly && t.status !== 'loading' ? (
        <View style={{ gap: theme.space.sm, padding: theme.space.md, borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: c.border, backgroundColor: c.surface }}>
          {note ? <AppText variant="caption" accessibilityLiveRegion="polite">{note.text}</AppText> : null}
          <AppText variant="body" color="textMuted">Ти не учасник обговорення — можна лише читати.</AppText>
          {task?.onJoin ? <Button label="Приєднатися" onPress={join} busy={joining} /> : null}
          {joinError ? <AppText variant="caption" color="danger" accessibilityLiveRegion="polite">{joinError}</AppText> : null}
        </View>
      ) : null}
      {!readOnly && t.status === 'ready' ? (
        <View style={{ gap: theme.space.sm, paddingTop: theme.space.sm }}>
          {t.typingText ? (
            <AppText variant="caption" color="textMuted" accessibilityLiveRegion="polite" style={{ paddingHorizontal: theme.space.md }}>
              {t.typingText}
            </AppText>
          ) : null}
          {quick.length > 0 ? (
            <View accessibilityLabel="Швидкі відповіді">
              <ScrollView horizontal showsHorizontalScrollIndicator={false} keyboardShouldPersistTaps="handled" contentContainerStyle={{ gap: theme.space.sm }}>
                {quick.map((q) => (
                  <Pressable
                    key={q}
                    accessibilityRole="button"
                    onPress={() => send(q)}
                    hitSlop={theme.space.xs}
                    style={({ pressed }) => [styles.chip, pressed ? styles.pressed : null, {
                      backgroundColor: c.surface, borderColor: c.border, borderRadius: theme.radius.lg, paddingHorizontal: theme.space.md,
                    }]}
                  >
                    <AppText variant="label">{q}</AppText>
                  </Pressable>
                ))}
              </ScrollView>
            </View>
          ) : null}
          {note ? (
            <AppText variant="caption" accessibilityLiveRegion="polite" style={{ paddingHorizontal: theme.space.md }}>{note.text}</AppText>
          ) : null}
          {bar ? (
            <View style={[styles.row, { gap: theme.space.sm, paddingLeft: theme.space.md }]}>
              <View style={[styles.barLine, { backgroundColor: c.accent }]} />
              <View style={styles.flex}>
                <AppText variant="caption" color="accentText">{editing ? 'Редагування' : `Відповідь: ${replyPreview(bar).author}`}</AppText>
                <AppText variant="caption" numberOfLines={1}>{replyPreview(bar).text}</AppText>
              </View>
              <Pressable
                accessibilityRole="button"
                accessibilityLabel={editing ? 'Скасувати редагування' : 'Скасувати відповідь'}
                onPress={() => { if (editing) { setEditing(null); clearDraft(); } else setReplyTo(null); }}
                style={({ pressed }) => [styles.send, pressed ? styles.pressed : null]}
              >
                <Ionicons name="close" size={20} color={c.textMuted} />
              </Pressable>
            </View>
          ) : null}
          <PickedStrip picked={picked} note={pickNote}
            onRemove={(uri) => { setPicked((cur) => cur.filter((p) => p.uri !== uri)); setPickNote(null); }} />
          {cands ? (
            <View style={[styles.mentions, {
              backgroundColor: c.surface, borderColor: c.border, borderRadius: theme.radius.lg, marginHorizontal: theme.space.md,
              maxHeight: minTouch * 5,
            }]}>
              {cands.length === 0 ? (
                <AppText variant="body" color="textMuted" style={{ padding: theme.space.md }}>Нікого не знайдено.</AppText>
              ) : (
                <ScrollView keyboardShouldPersistTaps="handled" nestedScrollEnabled>
                  {cands.map((m) => <MentionRow key={m.id ?? 'sofi'} m={m} onPress={() => pickMention(m)} />)}
                </ScrollView>
              )}
            </View>
          ) : null}
          <View style={[styles.composer, { gap: theme.space.xs }]}>
            <Pressable
              accessibilityRole="button"
              accessibilityLabel="Прикріпити"
              accessibilityState={{ disabled: editing !== null }}
              disabled={editing !== null}
              onPress={() => setAttach(true)}
              style={({ pressed }) => [styles.send, editing ? styles.disabled : null, pressed ? styles.pressed : null]}
            >
              <Ionicons name="attach" size={24} color={c.textMuted} />
            </Pressable>
            <TextInput
              ref={inputRef}
              multiline
              value={draft}
              selection={sel}
              onSelectionChange={(e) => { setCaret(e.nativeEvent.selection.end); if (sel) setSel(undefined); }}
              onChangeText={(text) => { setDraft(text); t.notifyTyping(text); }}
              placeholder="Повідомлення"
              placeholderTextColor={c.textMuted}
              accessibilityLabel="Повідомлення"
              style={[styles.input, {
                backgroundColor: c.surface, borderColor: c.fieldBorder, borderRadius: theme.radius.lg,
                paddingHorizontal: theme.space.md, paddingVertical: theme.space.sm, color: c.text,
                fontSize: theme.type.body.fontSize,
              }, theme.fontsLoaded ? { fontFamily: theme.type.body.fontFamily } : null]}
            />
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={editing ? 'Зберегти' : 'Надіслати'}
              accessibilityState={{ disabled: !canSend }}
              disabled={!canSend}
              onPress={submit}
              style={({ pressed }) => [styles.send, { backgroundColor: c.accent }, !canSend ? styles.disabled : null, pressed ? styles.pressed : null]}
            >
              <Ionicons name={editing ? 'checkmark' : 'send'} size={20} color={c.onAccent} />
            </Pressable>
          </View>
          {attach ? <AttachSheet onPick={onPick} onClose={() => setAttach(false)} /> : null}
          {actionsFor ? (
            <MessageActions m={actionsFor} onAction={onAction} onReact={onReact} onClose={() => setActionsFor(null)} onCreateTask={createTaskFrom(actionsFor)} />
          ) : null}
          {forwarding && convId !== null ? (
            <ForwardSheet message={forwarding} fromId={convId} onDone={(text) => { setForwarding(null); showNote(text); }}
              onClose={() => setForwarding(null)} />
          ) : null}
        </View>
      ) : null}
    </Screen>
  );
}

// MM-7c (Л9): моя неотримана бульбашка — «Надсилається…» чи «Не надіслано» з «Повторити» / «Видалити».
// MM-7g (Л5): файли рядками над текстом, «Надсилається… N %» і смужка прогресу.
function OutBubble({ o, onRetry, onDiscard }: { o: Outgoing; onRetry(key: string): void; onDiscard(key: string): void }) {
  const theme = useTheme();
  const c = theme.colors;
  const failed = o.status === 'failed';
  return (
    <View style={{ alignItems: 'flex-end', paddingVertical: theme.space.xs, gap: theme.space.xs }}>
      <View
        accessible
        accessibilityLabel={outgoingLabel(o)}
        style={[styles.bubble, {
          backgroundColor: c.accent, borderRadius: theme.radius.lg, borderBottomRightRadius: theme.radius.sm,
          paddingHorizontal: theme.space.md, paddingVertical: theme.space.sm, gap: theme.space.xs,
        }, failed ? styles.faded : null]}
      >
        {o.reply ? (
          <View style={{ backgroundColor: c.accentPressed, borderRadius: theme.radius.sm, padding: theme.space.sm }} {...HIDDEN}>
            <AppText variant="caption" color="onAccent">{o.reply.author}</AppText>
            <AppText variant="caption" color="onAccent" numberOfLines={2}>{o.reply.text}</AppText>
          </View>
        ) : null}
        {o.files.map((f) => (
          <View key={f.uri} style={[styles.row, { gap: theme.space.xs }]} {...HIDDEN}>
            <FileBadge {...badge(f)} size={28} />
            <AppText variant="caption" color="onAccent" numberOfLines={1} style={styles.shrink}>
              {f.name}{f.size !== null ? ` · ${fileSize(f.size)}` : ''}
            </AppText>
          </View>
        ))}
        {o.body ? <AppText variant="body" color="onAccent" {...HIDDEN}>{o.body}</AppText> : null}
        {failed ? null : <AppText variant="caption" color="onAccent" style={styles.stamp} {...HIDDEN}>{progressLabel(o.progress)}</AppText>}
        {!failed && o.progress !== null ? (
          // Смужка прогресу: тло — onAccent з прозорістю, заповнення — onAccent.
          <View style={[styles.track, { borderRadius: theme.radius.sm }]} {...HIDDEN}>
            <View style={[StyleSheet.absoluteFill, styles.trackBg, { backgroundColor: c.onAccent }]} />
            <View style={[styles.trackFill, { backgroundColor: c.onAccent, width: `${Math.round(Math.min(1, Math.max(0, o.progress)) * 100)}%` }]} />
          </View>
        ) : null}
      </View>
      {failed ? (
        <View style={[styles.failed, { gap: theme.space.xs }]}>
          <AppText variant="caption" color="danger" style={styles.textEnd}>
            {o.reason ? `Не надіслано\n${o.reason}` : 'Не надіслано'}
          </AppText>
          <View style={[styles.row, { gap: theme.space.md }]}>
            <Pressable accessibilityRole="button" onPress={() => onRetry(o.key)} style={({ pressed }) => [styles.textButton, pressed ? styles.pressed : null]}>
              <AppText variant="label" color="accentText">Повторити</AppText>
            </Pressable>
            <Pressable accessibilityRole="button" onPress={() => onDiscard(o.key)} style={({ pressed }) => [styles.textButton, pressed ? styles.pressed : null]}>
              <AppText variant="label" color="accentText">Видалити</AppText>
            </Pressable>
          </View>
        </View>
      ) : null}
    </View>
  );
}

// MM-7h (Л2): плитка типу вибраного файлу — та сама, що в бульбашці.
function badge(f: Picked): { kind: FileKind; label: string } {
  const k = fileKind({ mime_type: f.mime, original_filename: f.name });
  return { kind: k.kind, label: k.label };
}

// MM-7h7 (Л7): рядок списку згадок — аватар і ім'я; Софі — літера, без картинки.
function MentionRow({ m, onPress }: { m: MentionCandidate; onPress(): void }) {
  const theme = useTheme();
  const src = useMedioraImage(m.avatar_url);
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={`Згадати: ${m.name}`}
      onPress={onPress}
      style={({ pressed }) => [styles.mentionRow, { gap: theme.space.sm, paddingHorizontal: theme.space.md }, pressed ? styles.pressed : null]}
    >
      <View {...HIDDEN}>
        <Avatar size={28} name={m.name} pictureUrl={src?.uri ?? null} headers={src?.headers} colorKey={m.id ?? 0} />
      </View>
      <AppText variant="body" numberOfLines={1} style={styles.shrink} {...HIDDEN}>{m.name}</AppText>
    </Pressable>
  );
}

// MM-9c (Л9): заголовок обговорення — «Обговорення» і назва завдання (1 рядок); тап — до картки.
function DiscussionTitle({ title, subtitle, onPress }: { title: string; subtitle: string; onPress(): void }) {
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={subtitle ? title + ', ' + subtitle : title}
      onPress={onPress}
      style={({ pressed }) => [styles.shrink, styles.textButton, pressed ? styles.pressed : null]}
    >
      <View style={styles.shrink} {...HIDDEN}>
        <AppText variant="subtitle" numberOfLines={1}>{title}</AppText>
        {subtitle ? <AppText variant="caption" color="textMuted" numberOfLines={1}>{subtitle}</AppText> : null}
      </View>
    </Pressable>
  );
}

// MM-7c2 (Л7): заголовок розмови — аватар і назва.
// MM-7h2 (Л5): кнопка «Про розмову»; у групі під назвою — кількість учасників; для читача — назва і кількість.
function ChatTitle({ title, subtitle, avatarUrl, colorKey, onPress }: {
  title: string; subtitle: string | null; avatarUrl: string | null; colorKey: number | undefined; onPress?(): void;
}) {
  const theme = useTheme();
  const src = useMedioraImage(avatarUrl);
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={subtitle ? title + ', ' + subtitle : title}
      accessibilityHint="Про розмову"
      onPress={onPress}
      disabled={!onPress}
      style={({ pressed }) => [styles.row, styles.shrink, styles.textButton, { gap: theme.space.sm }, pressed ? styles.pressed : null]}
    >
      <View {...HIDDEN}>
        <Avatar size={32} name={title} pictureUrl={src?.uri ?? null} headers={src?.headers} colorKey={colorKey} />
      </View>
      <View style={styles.shrink} {...HIDDEN}>
        <AppText variant="subtitle" numberOfLines={1}>{title}</AppText>
        {subtitle ? <AppText variant="caption" color="textMuted" numberOfLines={1}>{subtitle}</AppText> : null}
      </View>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  center: { flex: 1, alignItems: 'center', justifyContent: 'center' },
  textCenter: { textAlign: 'center' },
  row: { flexDirection: 'row', alignItems: 'center' },
  shrink: { flexShrink: 1 },
  bubble: { maxWidth: '80%' },
  stamp: { alignSelf: 'flex-end' },
  fab: {
    position: 'absolute', width: minTouch, height: minTouch, borderRadius: minTouch / 2,
    borderWidth: StyleSheet.hairlineWidth, alignItems: 'center', justifyContent: 'center',
  },
  count: { position: 'absolute', top: -4, right: -4, minWidth: 20, borderRadius: 999, alignItems: 'center' },
  textEnd: { textAlign: 'right' },
  failed: { alignItems: 'flex-end', maxWidth: '80%' },
  faded: { opacity: 0.7 },
  textButton: { minHeight: minTouch, justifyContent: 'center' },
  chip: { minHeight: 40, justifyContent: 'center', borderWidth: StyleSheet.hairlineWidth },
  composer: { flexDirection: 'row', alignItems: 'flex-end' },
  mentions: { borderWidth: StyleSheet.hairlineWidth, overflow: 'hidden' },
  mentionRow: { flexDirection: 'row', alignItems: 'center', minHeight: minTouch },
  input: { flex: 1, minHeight: minTouch, maxHeight: 120, borderWidth: StyleSheet.hairlineWidth },
  send: { width: minTouch, height: minTouch, borderRadius: minTouch / 2, alignItems: 'center', justifyContent: 'center' },
  track: { height: 3, overflow: 'hidden', alignSelf: 'stretch', minWidth: 120 },
  trackBg: { opacity: 0.3 },
  trackFill: { height: 3 },
  disabled: { opacity: 0.4 },
  barLine: { width: 2, alignSelf: 'stretch' },
  pressed: { opacity: 0.6 },
});
