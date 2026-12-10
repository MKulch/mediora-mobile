// MM-9b (Л6): хук картки завдання. Показ одразу — з пам'яті карток чи заготовка з рядка списку, далі тихо
// запит картки (getWorkItem, §5.13.3). Відповіді для іншого id чи після виходу — відкидаються (номер запиту й alive).
// Статус (§5.13.4): відповідь — не картка, тож після успіху картку перечитуємо.
// Кожен показ (фокус екрана) — «прочитано» предмета (§5.12.4) і кімната завдання наживо (§5.13.8): subject_activity
// цього завдання, resync і повернення з фону — тихе перечитування (≤ раз на 1 с, серія — один запит).
// MM-9d (Л5): правка — edit(fn): без автоповтору, поки йде — editing (повтор ігнорується); успіх — картку перечитуємо (load).
import { useFocusEffect } from 'expo-router';
import { useCallback, useEffect, useRef, useState } from 'react';
import { AppState } from 'react-native';

import { ApiError } from '../api/http';
import { useSession } from '../auth/SessionProvider';
import { emitLive, onLive } from '../messenger/liveBus';
import { watchRoom } from '../messenger/liveRooms';
import { postReadSubject } from '../notifications/notifyApi';
import { deleteWorkItem, getSpaceMembers, getWorkItem, postWorkItemStatus } from './tasksApi';
import { STATUS_TITLES, obj, str } from './tasksCore';
import { cardError, cardFromRow, getCard, parseCard, putCard, type CardAction, type TaskCard } from './taskCard';
import { editError, filterByName, moveFingerprint, parseMembers, type Member } from './taskEdit';
import { useTasks } from './TasksProvider';

const MSG_MS = 3000;
const LIVE_MS = 1000;

// Підсумок правки: null — успіх; рядок — текст відмови ('' — дію проігноровано, бо попередня ще йде);
// { moveFingerprint } — 409 space_move_confirm: спитати людину і повторити PATCH з confirm_space_move.
export type EditResult = null | string | { moveFingerprint: string };
export type EditOpts = { okMsg?: string; rereadOnError?: boolean };

export type TaskCardState = {
  card: TaskCard | null;
  loading: boolean;
  error: boolean;
  notFound: boolean;
  busy: CardAction | null;
  msg: string | null;
  refresh(): Promise<void>;
  run(action: CardAction, comment?: string): Promise<string | null>;
  editing: boolean;
  edit(fn: (token: string) => Promise<unknown>, opts?: EditOpts): Promise<EditResult>;
  // MM-9d (Л9): «Видалити завдання» — без повтору; успіх — рядок геть зі списку (екран сам іде назад).
  remove(): Promise<string | null>;
  // MM-9d (Л8): кандидати зовнішнього — учасники простору завдання (раз на простір, фільтр за іменем на телефоні); інакше null.
  members: ((q: string) => Promise<Member[]>) | null;
  external: boolean;
  meId: string | null;
  // MM-9e (Л3): частина картки з відповіді дії (чек-листи, файли) — у картку одразу, без GET; тихе перечитування.
  patchCard(fn: (c: TaskCard) => TaskCard): void;
  reload(): Promise<void>;
};

export function useTaskCard(id: string): TaskCardState {
  const { state, session } = useSession();
  const signedIn = state.kind === 'signedIn';
  const tasks = useTasks();
  const tasksRef = useRef(tasks);
  tasksRef.current = tasks;
  const externalRef = useRef(tasks.external);
  externalRef.current = tasks.external;
  const signedInRef = useRef(signedIn);
  signedInRef.current = signedIn;

  const [card, setCard] = useState<TaskCard | null>(() => {
    const kept = getCard(id);
    if (kept) return kept;
    const row = tasks.rowById(id);
    return row ? cardFromRow(row) : null;
  });
  const cardRef = useRef(card);
  cardRef.current = card;
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState(false);
  const [notFound, setNotFound] = useState(false);
  const [busy, setBusy] = useState<CardAction | null>(null);
  const busyRef = useRef(false);
  const [msg, setMsg] = useState<string | null>(null);
  const msgTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const alive = useRef(true);
  const run = useRef(0);
  const idRef = useRef(id);
  idRef.current = id;

  const showMsg = useCallback((text: string) => {
    if (!alive.current) return;
    if (msgTimer.current) clearTimeout(msgTimer.current);
    setMsg(text);
    msgTimer.current = setTimeout(() => { msgTimer.current = null; setMsg(null); }, MSG_MS);
  }, []);

  // mode: quiet — без колеса; gesture — жест оновлення.
  const load = useCallback(async (mode: 'quiet' | 'gesture'): Promise<TaskCard | null> => {
    if (!signedInRef.current) return null;
    const my = ++run.current;
    const forId = id;
    const fresh = () => alive.current && my === run.current && forId === idRef.current && signedInRef.current;
    if (mode === 'gesture') setLoading(true);
    const t0 = Date.now();
    try {
      const c = parseCard(await session.authed((t) => getWorkItem(t, forId)), externalRef.current);
      if (!fresh()) return null;
      if (!c || c.id !== forId) {
        if (!cardRef.current || cardRef.current.partial) setError(true);
        return null;
      }
      putCard(forId, c);
      setCard(c);
      setError(false);
      setNotFound(false);
      tasksRef.current.noteCard(c);
      if (__DEV__) console.log(`[tasks] картка ${Date.now() - t0} мс`);
      return c;
    } catch (e) {
      if (!fresh()) return null;
      if (e instanceof ApiError && e.status === 404) setNotFound(true);
      else if (!cardRef.current || cardRef.current.partial) setError(true);
      return null;
    } finally {
      if (my === run.current && alive.current) setLoading(false);
    }
  }, [id, session]);

  useEffect(() => {
    alive.current = true;
    void load('quiet');
    return () => {
      alive.current = false;
      if (msgTimer.current) clearTimeout(msgTimer.current);
    };
  }, [load]);

  const refresh = useCallback(async () => { await load('gesture'); }, [load]);

  // Тихе перечитування наживо: не частіше раз на 1 с; серія подій — один запит.
  const liveTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const liveLast = useRef(0);
  const focused = useRef(false);
  const liveReload = useCallback(() => {
    if (liveTimer.current || !focused.current) return;
    liveTimer.current = setTimeout(() => {
      liveTimer.current = null;
      liveLast.current = Date.now();
      if (focused.current && alive.current) void load('quiet');
    }, Math.max(0, liveLast.current + LIVE_MS - Date.now()));
  }, [load]);

  // Показ: «прочитано» предмета → лічильники «Сповіщень» і завдань; кімната — поки екран у фокусі.
  const shown = useRef(false);
  useFocusEffect(useCallback(() => {
    focused.current = true;
    if (shown.current) liveReload();
    shown.current = true;
    if (signedInRef.current) {
      const forId = id;
      session.authed((t) => postReadSubject(t, 'work_item', forId)).then(() => {
        if (!signedInRef.current) return;
        emitLive({ type: 'notification_read_local', data: {} });
        tasksRef.current.refreshCounts();
      }, () => {});
    }
    const unwatch = watchRoom('work_item', id);
    return () => {
      focused.current = false;
      unwatch();
    };
  }, [id, session, liveReload]));

  useEffect(() => onLive((ev) => {
    if (ev.type === 'resync') { liveReload(); return; }
    if (ev.type !== 'subject_activity') return;
    const d = ev.data;
    if (d.subject_type === 'work_item' && String(d.subject_id) === idRef.current) liveReload();
  }), [liveReload]);

  useEffect(() => {
    const sub = AppState.addEventListener('change', (st) => { if (st === 'active') liveReload(); });
    return () => {
      sub.remove();
      if (liveTimer.current) clearTimeout(liveTimer.current);
      liveTimer.current = null;
    };
  }, [liveReload]);

  // Зміна статусу: без повтору, поки йде запит. Повертає текст відмови (null — успіх).
  const runAction = useCallback(async (action: CardAction, comment?: string): Promise<string | null> => {
    if (busyRef.current || !signedInRef.current) return null;
    busyRef.current = true;
    setBusy(action);
    const forId = id;
    try {
      const raw = await session.authed((t) => postWorkItemStatus(t, forId, action, comment));
      if (!alive.current || forId !== idRef.current) return null;
      const next = await load('quiet');
      const status = str(obj(raw)?.status) ?? next?.status ?? null;
      const title = next?.title ?? cardRef.current?.title ?? '';
      if (status) showMsg(`${STATUS_TITLES[status] ?? status} · ${title}`);
      tasksRef.current.refreshCounts();
      return null;
    } catch (e) {
      const code = e instanceof ApiError ? e.code : null;
      const st = e instanceof ApiError ? e.status : null;
      const text = cardError(code, st);
      if (!alive.current) return text;
      // Відмову «Повернути в роботу» показує аркуш; решту — смужка.
      if (action !== 'return') showMsg(text);
      if (st === 409) void load('quiet');
      return text;
    } finally {
      busyRef.current = false;
      if (alive.current) setBusy(null);
    }
  }, [id, session, load, showMsg]);

  // MM-9d (Л5): правка поля чи ролі. ⛔ автоповтор; повторний виклик, поки йде попередній, — ігнорується ('').
  const [editing, setEditing] = useState(false);
  const editingRef = useRef(false);
  const edit = useCallback(async (fn: (token: string) => Promise<unknown>, opts?: EditOpts): Promise<EditResult> => {
    if (editingRef.current || !signedInRef.current) return '';
    editingRef.current = true;
    setEditing(true);
    const forId = id;
    try {
      await session.authed(fn);
      if (!alive.current || forId !== idRef.current) return null;
      await load('quiet');
      if (opts?.okMsg) showMsg(opts.okMsg);
      return null;
    } catch (e) {
      const code = e instanceof ApiError ? e.code : null;
      const st = e instanceof ApiError ? e.status : null;
      if (code === 'space_move_confirm' && st === 409) {
        const fp = moveFingerprint(e instanceof ApiError ? e.body : null);
        if (fp) return { moveFingerprint: fp };
      }
      const message = e instanceof ApiError && e.message !== e.code ? e.message : null;
      if (alive.current && forId === idRef.current && (code === 'concurrent_update' || opts?.rereadOnError)) await load('quiet');
      return editError(code, st, { message });
    } finally {
      editingRef.current = false;
      if (alive.current) setEditing(false);
    }
  }, [id, session, load, showMsg]);

  const remove = useCallback(async (): Promise<string | null> => {
    if (editingRef.current || !signedInRef.current) return '';
    editingRef.current = true;
    setEditing(true);
    const forId = id;
    try {
      await session.authed((t) => deleteWorkItem(t, forId));
      tasksRef.current.dropRow(forId);
      return null;
    } catch (e) {
      const code = e instanceof ApiError ? e.code : null;
      const st = e instanceof ApiError ? e.status : null;
      return editError(code, st);
    } finally {
      editingRef.current = false;
      if (alive.current) setEditing(false);
    }
  }, [id, session]);

  const spaceId = card?.spaceId ?? null;
  const memberCache = useRef<{ spaceId: string; list: Member[] } | null>(null);
  const members = useCallback(async (q: string): Promise<Member[]> => {
    if (!spaceId) return [];
    const kept = memberCache.current;
    let list = kept && kept.spaceId === spaceId ? kept.list : null;
    if (!list) {
      list = parseMembers(await session.authed((t) => getSpaceMembers(t, spaceId)), tasks.meId);
      memberCache.current = { spaceId, list };
    }
    return filterByName(list, q);
  }, [spaceId, session, tasks.meId]);

  // MM-9e (Л3): той самий шлях, що load: пам'ять карток, стан, рядок списку (noteCard).
  const patchCard = useCallback((fn: (c: TaskCard) => TaskCard) => {
    const cur = cardRef.current;
    if (!alive.current || !cur || cur.partial || cur.id !== idRef.current) return;
    const next = fn(cur);
    cardRef.current = next;
    putCard(next.id, next);
    setCard(next);
    tasksRef.current.noteCard(next);
  }, []);
  const reload = useCallback(async () => { await load('quiet'); }, [load]);

  return {
    card, loading, error, notFound, busy, msg, refresh, run: runAction, editing, edit, remove,
    members: tasks.external && spaceId ? members : null,
    external: tasks.external, meId: tasks.meId, patchCard, reload,
  };
}
