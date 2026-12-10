// MM-9b (Л6): хук картки завдання. Показ одразу — з пам'яті карток чи заготовка з рядка списку, далі тихо
// запит картки (getWorkItem, §5.13.3). Відповіді для іншого id чи після виходу — відкидаються (номер запиту й alive).
// Статус (§5.13.4): відповідь — не картка, тож після успіху картку перечитуємо.
import { useCallback, useEffect, useRef, useState } from 'react';

import { ApiError } from '../api/http';
import { useSession } from '../auth/SessionProvider';
import { getWorkItem, postWorkItemStatus } from './tasksApi';
import { STATUS_TITLES, obj, str } from './tasksCore';
import { cardError, cardFromRow, getCard, parseCard, putCard, type CardAction, type TaskCard } from './taskCard';
import { useTasks } from './TasksProvider';

const MSG_MS = 3000;

export type TaskCardState = {
  card: TaskCard | null;
  loading: boolean;
  error: boolean;
  notFound: boolean;
  busy: CardAction | null;
  msg: string | null;
  refresh(): Promise<void>;
  run(action: CardAction, comment?: string): Promise<string | null>;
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

  return { card, loading, error, notFound, busy, msg, refresh, run: runAction };
}
