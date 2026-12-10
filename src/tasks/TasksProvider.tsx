// MM-9a (Л4): вкладка «Мої завдання» — лише в пам'яті (правило 400); на телефоні пам'ятається лише вигляд
// (вкладка, статус, порядок, групи) — ключ mediora.tasksView; пошук і фільтри — ні. Зразок — NotificationsProvider:
// epoch (вихід) і номер запиту (gen — вигляд) відкидають запізнілі відповіді.
// Зовнішній (§5.14.4): лише його вкладки (ключі tabs), у запиті — без tag / assignee_id / signal (queryFor).
import AsyncStorage from '@react-native-async-storage/async-storage';
import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { AppState } from 'react-native';

import { ApiError } from '../api/http';
import { isExternal } from '../auth/session';
import { useSession } from '../auth/SessionProvider';
import { onLive } from '../messenger/liveBus';
import { clearCards, parseCard, patchRow, putCard, type TaskCard } from './taskCard';
import { editError } from './taskEdit';
import { getWorkItem, getWorkItems, getWorkItemsUnread, patchWorkItem, postWorkItemStatus } from './tasksApi';
import {
  applyStatus, canSwipe, defaultScope, filterCount, keepRow, mergeClients, mergeTags, normalizeScope, parseList, parseUnread, parseView,
  primaryAction, queryFor, scopesFor, statusError, DEFAULT_VIEW, NO_FILTERS, TASKS_LIVE_TYPES,
  type Choice, type Filters, type Scope, type TaskRow, type TasksView, type Unread,
} from './tasksCore';

export const VIEW_KEY = 'mediora.tasksView';

// Лічильник без жесту — не частіше раз на 30 с; потік: лічильник за 500 мс, список — не частіше раз на 2 с.
const COUNTS_MS = 30000;
const LIST_MS = 30000;
const LIVE_COUNTS_MS = 500;
const LIVE_LIST_MS = 2000;
const PAGE = 50;
const MAX_PAGE = 200;
const ACTION_MSG_MS = 3000;

type Ctx = {
  external: boolean;
  meId: string | null;
  unread: Unread | null;
  scopes: Scope[];
  view: TasksView;
  query: string;
  filters: Filters;
  filtersOn: number;
  items: TaskRow[] | null;
  hasMore: boolean;
  loading: boolean;
  loadingMore: boolean;
  error: string | null;
  clients: Choice[];
  tags: string[];
  actionMsg: { text: string; error: boolean } | null;
  refresh(): Promise<void>;
  loadMore(): void;
  setFocused(focused: boolean): void;
  setScope(scope: Scope): void;
  applyView(view: TasksView, filters: Filters): void;
  setQuery(q: string): void;
  changeStatus(row: TaskRow): void;
  // MM-9b (Л6, Л9): картка — заготовка з рядка, свіжа картка — у рядок списку, лічильник тихо.
  rowById(id: string): TaskRow | null;
  noteCard(card: TaskCard): void;
  refreshCounts(): void;
  // MM-9d (Л9, Л11): правка зі свайпу списку (термін, «важливе») — без повтору; рядок — тим самим тихим шляхом (noteCard);
  // видалене завдання — геть зі списку. Підсумок editRow: null — успіх, рядок — відмова ('' — попередня дія ще йде).
  editRow(id: string, body: Record<string, unknown>): Promise<string | null>;
  dropRow(id: string): void;
};

const TasksContext = createContext<Ctx | null>(null);

export function TasksProvider({ children }: { children: ReactNode }) {
  const { state, session } = useSession();
  const signedIn = state.kind === 'signedIn';
  const external = state.kind === 'signedIn' && isExternal(state.user);
  const meId = state.kind === 'signedIn' ? state.user.id : null;
  const signedInRef = useRef(signedIn);
  const externalRef = useRef(external);
  externalRef.current = external;
  const meRef = useRef(meId);
  meRef.current = meId;

  const [unread, setUnread] = useState<Unread | null>(null);
  const [canManage, setCanManage] = useState(false);
  const canManageRef = useRef(false);
  const [view, setViewState] = useState<TasksView>(DEFAULT_VIEW);
  const viewRef = useRef<TasksView>(DEFAULT_VIEW);
  const [query, setQueryState] = useState('');
  const queryRef = useRef('');
  const [filters, setFiltersState] = useState<Filters>(NO_FILTERS);
  const filtersRef = useRef<Filters>(NO_FILTERS);
  const [items, setItems] = useState<TaskRow[] | null>(null);
  const itemsRef = useRef<TaskRow[] | null>(null);
  itemsRef.current = items;
  const [hasMore, setHasMore] = useState(false);
  const hasMoreRef = useRef(false);
  hasMoreRef.current = hasMore;
  const [loading, setLoading] = useState(false);
  const [loadingMore, setLoadingMore] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [actionMsg, setActionMsg] = useState<{ text: string; error: boolean } | null>(null);
  // «Клієнт» і «Тег» — значення з рядків кожної вкладки за сесію.
  const choicesRef = useRef(new Map<Scope, { clients: Choice[]; tags: string[] }>());
  const [choices, setChoices] = useState<{ clients: Choice[]; tags: string[] }>({ clients: [], tags: [] });

  const epoch = useRef(0);
  const gen = useRef(0);
  const listRun = useRef(0);
  const countsRun = useRef(0);
  const lastCounts = useRef(0);
  const lastList = useRef(0);
  const focusedRef = useRef(false);
  const ready = useRef(false);
  const stale = useRef(false);
  const moreBusy = useRef(false);
  const busy = useRef(new Set<string>());
  const liveCountsTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const liveListTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const liveListLast = useRef(0);
  const msgTimer = useRef<ReturnType<typeof setTimeout> | null>(null);

  const noteChoices = useCallback((scope: Scope, rows: readonly TaskRow[]) => {
    const prev = choicesRef.current.get(scope) ?? { clients: [], tags: [] };
    const next = { clients: mergeClients(prev.clients, rows), tags: mergeTags(prev.tags, rows) };
    choicesRef.current.set(scope, next);
    if (scope === viewRef.current.scope) setChoices(next);
  }, []);

  const loadCounts = useCallback(async (force: boolean) => {
    if (!signedInRef.current) return;
    if (!force && Date.now() - lastCounts.current < COUNTS_MS) return;
    lastCounts.current = Date.now();
    const run = ++countsRun.current;
    const ep = epoch.current;
    const t0 = Date.now();
    try {
      const u = parseUnread(await session.authed((t) => getWorkItemsUnread(t)));
      if (run !== countsRun.current || ep !== epoch.current || !signedInRef.current) return;
      setUnread(u);
      if (__DEV__) console.log(`[tasks] лічильник ${Date.now() - t0} мс`);
    } catch {
      // Збій лічильника — лишити показаний.
    }
  }, [session]);

  // mode: first — з нуля (колесо по центру), gesture — жест (колесо зверху), quiet — тихо, без колеса й скидання прокрутки.
  const loadList = useCallback(async (mode: 'first' | 'gesture' | 'quiet') => {
    if (!signedInRef.current || !ready.current) return;
    lastList.current = Date.now();
    stale.current = false;
    const run = ++listRun.current;
    const ep = epoch.current;
    const g = gen.current;
    const fresh = () => run === listRun.current && ep === epoch.current && g === gen.current && signedInRef.current;
    const loaded = itemsRef.current?.length ?? 0;
    const limit = mode === 'quiet' ? Math.min(MAX_PAGE, Math.max(PAGE, loaded)) : PAGE;
    const v = viewRef.current;
    const q = queryFor(v, filtersRef.current, queryRef.current, externalRef.current, limit, 0);
    if (mode === 'gesture') setLoading(true);
    const t0 = Date.now();
    try {
      const p = parseList(await session.authed((t) => getWorkItems(t, q)));
      if (!fresh()) return;
      setItems(p.items);
      setHasMore(p.hasMore);
      setError(null);
      noteChoices(v.scope, p.items);
      if (!externalRef.current && p.canManage === true && !canManageRef.current) {
        canManageRef.current = true;
        setCanManage(true);
      }
      if (__DEV__) console.log(`[tasks] список ${v.scope} ${p.items.length} ${Date.now() - t0} мс`);
    } catch (e) {
      if (!fresh()) return;
      setError(e instanceof ApiError ? e.code : 'unknown');
    } finally {
      if (run === listRun.current) setLoading(false);
    }
  }, [session, noteChoices]);

  // Зміна вигляду — з нуля; відповіді попереднього вигляду відкидає gen.
  const restart = useCallback(() => {
    gen.current += 1;
    moreBusy.current = false;
    setLoadingMore(false);
    setItems(null);
    setHasMore(false);
    setError(null);
    const c = choicesRef.current.get(viewRef.current.scope) ?? { clients: [], tags: [] };
    setChoices(c);
    void loadList('first');
  }, [loadList]);

  const putView = useCallback((v: TasksView) => {
    viewRef.current = v;
    setViewState(v);
    AsyncStorage.setItem(VIEW_KEY, JSON.stringify(v)).catch(() => {});
  }, []);

  // Вхід — лічильник і збережений вигляд; вихід і 401 — стерти все з пам'яті.
  useEffect(() => {
    signedInRef.current = signedIn;
    if (signedIn) {
      void loadCounts(true);
      const ep = epoch.current;
      // До першої відповіді «Керую» ще можливе — звірка з усіма вкладками; без can_manage — переключить нижче.
      AsyncStorage.getItem(VIEW_KEY).catch(() => null).then((raw) => {
        if (ep !== epoch.current || !signedInRef.current) return;
        const v = parseView(raw, scopesFor(externalRef.current, true, null));
        viewRef.current = v;
        setViewState(v);
        ready.current = true;
        if (focusedRef.current) void loadList('first');
      });
      return;
    }
    epoch.current += 1;
    gen.current += 1;
    ready.current = false;
    stale.current = false;
    lastCounts.current = 0;
    lastList.current = 0;
    moreBusy.current = false;
    busy.current.clear();
    choicesRef.current.clear();
    canManageRef.current = false;
    setCanManage(false);
    setUnread(null);
    viewRef.current = DEFAULT_VIEW;
    setViewState(DEFAULT_VIEW);
    queryRef.current = '';
    setQueryState('');
    filtersRef.current = NO_FILTERS;
    setFiltersState(NO_FILTERS);
    setItems(null);
    setHasMore(false);
    setLoading(false);
    setLoadingMore(false);
    setError(null);
    setActionMsg(null);
    setChoices({ clients: [], tags: [] });
    clearCards();
  }, [signedIn, loadCounts, loadList]);

  // Перелік вкладок: «Керую» — після can_manage; зовнішньому — ключі tabs. Обрана, якої в переліку немає, — типова.
  const scopes = useMemo(() => scopesFor(external, canManage, unread ? unread.tabs : null), [external, canManage, unread]);
  const scopesKnown = external ? unread !== null : canManage || items !== null;
  useEffect(() => {
    if (!signedIn || !ready.current || !scopesKnown) return;
    const cur = viewRef.current.scope;
    if (scopes.includes(cur)) return;
    putView({ ...viewRef.current, scope: normalizeScope(defaultScope(external), scopes) });
    restart();
  }, [signedIn, scopes, scopesKnown, external, view.scope, putView, restart]);

  // Передній план — лічильник (≤ раз на 30 с) і поточна сторінка тихо (≤ раз на 30 с, лише коли список уже є).
  useEffect(() => {
    const sub = AppState.addEventListener('change', (s) => {
      if (s !== 'active' || !signedInRef.current) return;
      void loadCounts(false);
      if (itemsRef.current === null) return;
      if (focusedRef.current && Date.now() - lastList.current >= LIST_MS) void loadList('quiet');
      else if (!focusedRef.current) stale.current = true;
    });
    return () => sub.remove();
  }, [loadCounts, loadList]);

  // Потік /events: лічильник — один запит на серію за 500 мс; список — у фокусі, не частіше раз на 2 с, інакше «застаріло».
  useEffect(() => {
    if (!signedIn) return;
    return onLive((ev) => {
      if (!TASKS_LIVE_TYPES.has(ev.type)) return;
      if (!liveCountsTimer.current) {
        liveCountsTimer.current = setTimeout(() => {
          liveCountsTimer.current = null;
          void loadCounts(true);
        }, LIVE_COUNTS_MS);
      }
      if (itemsRef.current === null) return;
      if (!focusedRef.current) {
        stale.current = true;
        return;
      }
      if (liveListTimer.current) return;
      liveListTimer.current = setTimeout(() => {
        liveListTimer.current = null;
        liveListLast.current = Date.now();
        if (focusedRef.current) void loadList('quiet');
        else stale.current = true;
      }, Math.max(0, liveListLast.current + LIVE_LIST_MS - Date.now()));
    });
  }, [signedIn, loadCounts, loadList]);

  useEffect(() => () => {
    if (liveCountsTimer.current) clearTimeout(liveCountsTimer.current);
    if (liveListTimer.current) clearTimeout(liveListTimer.current);
    if (msgTimer.current) clearTimeout(msgTimer.current);
  }, []);

  // Фокус вкладки: перший раз — з нуля; «застаріло» — тихо.
  const setFocused = useCallback((focused: boolean) => {
    focusedRef.current = focused;
    if (!focused || !signedInRef.current || !ready.current) return;
    if (itemsRef.current === null) void loadList('first');
    else if (stale.current) void loadList('quiet');
  }, [loadList]);

  const refresh = useCallback(async () => {
    await Promise.all([loadList('gesture'), loadCounts(true)]);
  }, [loadList, loadCounts]);

  const loadMore = useCallback(() => {
    const list = itemsRef.current;
    if (!signedInRef.current || moreBusy.current || !hasMoreRef.current || !list || list.length === 0) return;
    moreBusy.current = true;
    setLoadingMore(true);
    const ep = epoch.current;
    const g = gen.current;
    const run = listRun.current;
    const v = viewRef.current;
    const q = queryFor(v, filtersRef.current, queryRef.current, externalRef.current, PAGE, list.length);
    session.authed((t) => getWorkItems(t, q)).then((raw) => {
      // Список тим часом перечитано (жест, потік) — сторінка вже не того зсуву.
      if (ep !== epoch.current || g !== gen.current || run !== listRun.current) return;
      const p = parseList(raw);
      setItems((cur) => {
        if (!cur) return cur;
        const have = new Set(cur.map((r) => r.id));
        return [...cur, ...p.items.filter((r) => !have.has(r.id))];
      });
      setHasMore(p.hasMore);
      noteChoices(v.scope, p.items);
    }, () => {}).finally(() => {
      if (g === gen.current) {
        moreBusy.current = false;
        setLoadingMore(false);
      }
    });
  }, [session, noteChoices]);

  const setScope = useCallback((scope: Scope) => {
    if (!signedInRef.current || scope === viewRef.current.scope) return;
    putView({ ...viewRef.current, scope });
    restart();
  }, [putView, restart]);

  const applyView = useCallback((v: TasksView, f: Filters) => {
    if (!signedInRef.current) return;
    const ext = externalRef.current;
    const nextFilters: Filters = ext ? { ...NO_FILTERS, client: f.client } : f;
    const cur = viewRef.current;
    const nextView: TasksView = { ...v, scope: cur.scope };
    const sameView = nextView.status === cur.status && nextView.sort === cur.sort && nextView.groups === cur.groups;
    const curF = filtersRef.current;
    const sameFilters = nextFilters.client?.id === curF.client?.id && nextFilters.tag === curF.tag
      && nextFilters.assignee?.id === curF.assignee?.id && nextFilters.signal === curF.signal;
    if (!sameView) putView(nextView);
    filtersRef.current = nextFilters;
    setFiltersState(nextFilters);
    // Лише групи змінились — той самий запит, перечитувати не треба.
    const sameQuery = sameFilters && nextView.status === cur.status && nextView.sort === cur.sort;
    if (!sameQuery) restart();
  }, [putView, restart]);

  const setQuery = useCallback((q: string) => {
    if (q === queryRef.current) return;
    queryRef.current = q;
    setQueryState(q);
    if (signedInRef.current && ready.current) restart();
  }, [restart]);

  const showMsg = useCallback((text: string, isError: boolean) => {
    if (msgTimer.current) clearTimeout(msgTimer.current);
    setActionMsg({ text, error: isError });
    msgTimer.current = setTimeout(() => {
      msgTimer.current = null;
      setActionMsg(null);
    }, ACTION_MSG_MS);
  }, []);

  // Свайп статусу (§5.13.4): лише головна дія, лише де людина має право (canSwipe), без повтору, поки йде запит.
  const changeStatus = useCallback((row: TaskRow) => {
    if (!signedInRef.current) return;
    const action = primaryAction(row.status);
    if (!action || !canSwipe(row, viewRef.current.scope, meRef.current, externalRef.current)) return;
    if (busy.current.has(row.id)) return;
    busy.current.add(row.id);
    const ep = epoch.current;
    session.authed((t) => postWorkItemStatus(t, row.id, action)).then((raw) => {
      if (ep !== epoch.current) return;
      const next = applyStatus(row, raw);
      const status = viewRef.current.status;
      setItems((cur) => {
        if (!cur) return cur;
        return keepRow(next, status) ? cur.map((r) => (r.id === row.id ? next : r)) : cur.filter((r) => r.id !== row.id);
      });
      showMsg(`${next.status_title ?? next.status} · ${row.title}`, false);
      void loadCounts(true);
    }, (e: unknown) => {
      if (ep !== epoch.current) return;
      const code = e instanceof ApiError ? e.code : null;
      const st = e instanceof ApiError ? e.status : null;
      showMsg(statusError(code, st), true);
      if (st === 409) void loadList('quiet');
    }).finally(() => { busy.current.delete(row.id); });
  }, [session, showMsg, loadCounts, loadList]);

  const rowById = useCallback((id: string) => itemsRef.current?.find((r) => r.id === id) ?? null, []);

  // Свіжа картка (показ, зміна статусу) — у рядок списку; рядок, що вже не під фільтр статусу, — геть.
  const noteCard = useCallback((card: TaskCard) => {
    if (!signedInRef.current || card.partial) return;
    const status = viewRef.current.status;
    setItems((cur) => {
      if (!cur) return cur;
      const at = cur.findIndex((r) => r.id === card.id);
      if (at < 0) return cur;
      const next = patchRow(cur[at], card);
      const was = cur[at];
      if (next.status === was.status && next.title === was.title && next.due_at === was.due_at && next.is_important === was.is_important) return cur;
      return keepRow(next, status) ? cur.map((r, i) => (i === at ? next : r)) : cur.filter((_, i) => i !== at);
    });
  }, []);

  const refreshCounts = useCallback(() => { void loadCounts(true); }, [loadCounts]);

  const editRow = useCallback(async (id: string, body: Record<string, unknown>): Promise<string | null> => {
    if (!signedInRef.current || busy.current.has(id)) return '';
    busy.current.add(id);
    try {
      await session.authed((t) => patchWorkItem(t, id, body));
    } catch (e) {
      const code = e instanceof ApiError ? e.code : null;
      const st = e instanceof ApiError ? e.status : null;
      busy.current.delete(id);
      if (code === 'concurrent_update') void loadList('quiet');
      return editError(code, st, { message: e instanceof ApiError && e.message !== e.code ? e.message : null });
    }
    try {
      const card = parseCard(await session.authed((t) => getWorkItem(t, id)), externalRef.current);
      if (card && card.id === id) {
        putCard(id, card);
        noteCard(card);
      }
    } catch {
      void loadList('quiet');
    } finally {
      busy.current.delete(id);
    }
    return null;
  }, [session, noteCard, loadList]);

  const dropRow = useCallback((id: string) => {
    setItems((cur) => (cur ? cur.filter((r) => r.id !== id) : cur));
    void loadCounts(true);
  }, [loadCounts]);

  const filtersOn = filterCount(filters, external);
  const value = useMemo<Ctx>(() => ({
    external, meId, unread, scopes, view, query, filters, filtersOn, items, hasMore, loading, loadingMore, error,
    clients: choices.clients, tags: choices.tags, actionMsg,
    refresh, loadMore, setFocused, setScope, applyView, setQuery, changeStatus, rowById, noteCard, refreshCounts, editRow, dropRow,
  }), [external, meId, unread, scopes, view, query, filters, filtersOn, items, hasMore, loading, loadingMore, error, choices, actionMsg,
    refresh, loadMore, setFocused, setScope, applyView, setQuery, changeStatus, rowById, noteCard, refreshCounts, editRow, dropRow]);
  return <TasksContext.Provider value={value}>{children}</TasksContext.Provider>;
}

export function useTasks(): Ctx {
  const v = useContext(TasksContext);
  if (!v) throw new Error('useTasks поза TasksProvider');
  return v;
}
