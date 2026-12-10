// MM-7b (Л7б): нитка відкритої розмови — лише в пам'яті, поки змонтовано екран (правило 400).
// Перша сторінка, догрузка старіших за `before`, «прочитано» до найбільшого id (best-effort).
// MM-7c (Л9): надсилання з `client_key`; черга неотриманих — лише в пам'яті екрана; «Повторити» — той самий ключ,
// пауза ≥ 2 с; один ключ — один запит у польоті.
// MM-7d (Л11): живі зміни з потоку (liveBus), дочитування через since після фону й обриву, «друкує…», «прочитано».
// MM-7f (Л5): читачі в групі — heads (мініаватари під повідомленням), readers (імена й аватари), reads (для списку).
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { AppState } from 'react-native';

import { ApiError } from '../api/http';
import { isExternal } from '../auth/session';
import { useSession } from '../auth/SessionProvider';
import { dismissChat } from '../push/tray';
import { onLive } from './liveBus';
import {
  applyLive, applySince, initialSince, liveMessage, parseSincePage, readBump, readBumpAnon, readerInfo, readMap, receipt as receiptFor,
  receiptsMode, seenHeads, type Reader, type Receipts,
  typingAdd, typingDrop, typingLabel, typingNames, typingThrottle, type LiveKind, type Typing,
} from './liveCore';
import { actionError, restoreMentions, toggleReaction, wireBody } from './actionsCore';
import {
  addReaction, deleteMessage, editMessage, getMessages, getReadState, getSince, markRead, markUnread, removeReaction,
  sendMessage, sendMessageFiles, sendTyping,
} from './messengerApi';
import { useMessenger } from './MessengerProvider';
import { getTaskMessages } from '../tasks/tasksApi';
import { failReason, retryWait, uuidV4, type Outgoing, type Picked } from './sendCore';
import { getThread, putThread, threadEpoch } from './threadCache';
import { firstUnreadId, maxId, mergeMessages, needsOlder, parseMessage, parsePage, readTop, type Message } from './threadCore';

// MM-7g2 (Л5): перша сторінка — 30 (догрузка старіших — як була, 50); розігрів на дотику рядка розмови.
const FIRST_PAGE = 30;
type Authed = { authed<T>(fn: (token: string) => Promise<T>): Promise<T> };
const pending = new Map<number, Promise<unknown>>();
const warmedAt = new Map<number, number>();

function firstPage(session: Authed, id: number): Promise<unknown> {
  return pending.get(id) ?? session.authed((t) => getMessages(t, id, null, FIRST_PAGE));
}

// Кешу немає й запиту в польоті немає — перша сторінка у кеш; помилка — тихо; не частіше разу на 10 с на розмову.
export function prefetchThread(session: Authed, id: number): void {
  if (getThread(id) || pending.has(id)) return;
  const n = Date.now();
  if (n - (warmedAt.get(id) ?? 0) < 10000) return;
  warmedAt.set(id, n);
  const ep = threadEpoch();
  const p = session.authed((t) => getMessages(t, id, null, FIRST_PAGE));
  pending.set(id, p);
  p.then((data) => {
    if (ep !== threadEpoch() || getThread(id)) return;
    const pg = parsePage(data);
    putThread(id, { messages: pg.messages, lastReadId: pg.lastReadId, hasMore: pg.hasMore });
  }, () => {}).finally(() => { pending.delete(id); });
}

const NO_TYPING: Typing = new Map();
const NO_HEADS: ReadonlyMap<number, number[]> = new Map();
const NO_READERS: ReadonlyMap<number, Reader> = new Map();

type ThreadState = {
  status: 'loading' | 'ready' | 'error';
  error: string | null;
  messages: Message[];
  lastReadAtOpen: number | null;
  hasMore: boolean;
  loadingOlder: boolean;
};

const LOADING: ThreadState = { status: 'loading', error: null, messages: [], lastReadAtOpen: null, hasMore: false, loadingOlder: false };

type ThreadApi = {
  outgoing: Outgoing[];
  reload(): void;
  loadOlder(): void;
  reveal(messageId: number): Promise<'shown' | 'far' | 'gone'>;
  send(text: string, files?: Picked[], reply?: Outgoing['reply'], chosen?: Record<string, string>): void;
  retry(key: string): void;
  discard(key: string): void;
  typingText: string | null;
  receipt: { messageId: number; label: string } | null;
  heads: ReadonlyMap<number, number[]>;
  readers: ReadonlyMap<number, Reader>;
  reads: ReadonlyMap<number, number> | null;
  // MM-7h9 (Л3): режим «Хто прочитав повідомлення» (§5.14.7); свій — names.
  receipts: Receipts;
  notifyTyping(draft: string): void;
  // MM-7h (Л5)
  edit(messageId: number, text: string, chosen?: Record<string, string>): Promise<string | null>;
  remove(messageId: number): Promise<string | null>;
  react(messageId: number, glyph: string): Promise<string | null>;
  markUnread(messageId: number): Promise<string | null>;
  // MM-7h4 (Л3): посадка на межу «Нові повідомлення» — key нового значення = нова прокрутка.
  landing: { key: string; id: number } | null;
  // MM-7h4 (Л8): найбільший id, який людина бачила на екрані.
  seen(maxVisibleId: number): void;
};

type OlderResult = 'ok' | 'end' | 'busy' | 'fail';

const REVEAL_PAGES = 10;
const REVEAL_LIMIT = 100;

// MM-9c (Л11): opts — обговорення завдання. taskId — події завдання (work_item_message, subject_activity work_item) → тихо
// наздогнати; read — не учасник: сторінки маршрутом завдання (getTaskMessages), без since (перечитати першу сторінку й злити),
// без кешу, «прочитано», read-state, «друкує», надсилання й реакцій. Без opts — 1:1 як було.
export function useThread(id: number | null, isGroup = false, opts?: { taskId?: string; read?: boolean }): ThreadState & ThreadApi {
  const taskId = opts?.taskId ?? null;
  const readMode = opts?.read === true && taskId !== null;
  const { session, state: auth } = useSession();
  const meId = auth.kind === 'signedIn' ? auth.user.id : null;
  // MM-7h9 (Л3): зовнішньому read-state відкрито (§5.14.7) — позначки за режимом відповіді; до неї — none.
  const external = auth.kind === 'signedIn' && isExternal(auth.user);
  const { markReadLocal, reloadQuiet } = useMessenger();
  const [state, setState] = useState<ThreadState>(LOADING);
  const stateRef = useRef(state);
  stateRef.current = state;
  // gen — покоління запитів: зміна id, «Спробувати ще» і розмонтування відкидають старі відповіді.
  const gen = useRef(0);
  const older = useRef(false);
  const marked = useRef<{ id: number | null; upTo: number }>({ id: null, upTo: 0 });
  const [outgoing, setOutgoing] = useState<Outgoing[]>([]);
  const outRef = useRef(outgoing);
  outRef.current = outgoing;
  const inflight = useRef(new Set<string>());
  // MM-7d (Л11)
  const sinceMark = useRef<string | null>(null);
  const catching = useRef<{ busy: boolean; again: boolean; reads: boolean }>({ busy: false, again: false, reads: false });
  const [reads, setReads] = useState<ReadonlyMap<number, number> | null>(null);
  const [readers, setReaders] = useState<ReadonlyMap<number, Reader>>(NO_READERS);
  const readersRef = useRef(readers);
  readersRef.current = readers;
  const readersAt = useRef(0);
  const readersTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const [receipts, setReceipts] = useState<Receipts>(external ? 'none' : 'names');
  const modeRef = useRef(receipts);
  modeRef.current = receipts;
  const [typing, setTyping] = useState<Typing>(NO_TYPING);
  const [now, setNow] = useState(() => Date.now());
  const typingSentAt = useRef<number | null>(null);
  // MM-7g2 (Л5): fresh — показано свіжу першу сторінку (не кеш); fetching — запит першої сторінки в польоті.
  const fresh = useRef(false);
  const fetching = useRef(false);
  const epochAt = useRef(threadEpoch());
  // MM-7h4 (Л3, Л4): посадка на перше непрочитане; hold — після «Позначити непрочитаним» екран більше нічого не позначає.
  const [landing, setLanding] = useState<{ key: string; id: number } | null>(null);
  const landAt = useRef<number | null>(null);
  const hold = useRef(false);
  // olderPage оголошено нижче — reload кличе її через ref.
  const olderRef = useRef<(limit?: number) => Promise<OlderResult>>(() => Promise.resolve('fail'));

  // MM-7h4 (Л8): seenRef — найбільший id, що був на екрані (≥ 50 % щонайменше 250 мс); скидається зі зміною id.
  const seenRef = useRef(0);

  // Позначити прочитаним до побаченого (не далі найбільшого id) — лише вперед, лише для цієї розмови і лише після свіжої сторінки.
  const mark = useCallback((cid: number, messages: readonly Message[], lastRead: number | null) => {
    if (!fresh.current || hold.current) return;
    const top = readTop(messages, seenRef.current);
    if (marked.current.id !== cid) marked.current = { id: cid, upTo: 0 };
    if (top === null || top <= (lastRead ?? 0) || top <= marked.current.upTo) return;
    marked.current.upTo = top;
    session.authed((t) => markRead(t, cid, top)).catch(() => {});
    markReadLocal(cid, top, top >= (maxId(messages) ?? 0));
    void dismissChat(cid, top);
  }, [session, markReadLocal]);

  const seen = useCallback((maxVisibleId: number) => {
    seenRef.current = Math.max(seenRef.current, maxVisibleId);
    if (id !== null && AppState.currentState === 'active') mark(id, stateRef.current.messages, stateRef.current.lastReadAtOpen);
  }, [id, mark]);

  const reload = useCallback(() => {
    const g = ++gen.current;
    older.current = false;
    fresh.current = false;
    if (readMode && taskId !== null) {
      // Не учасник: без кешу і без посадки на межу — свіжа перша сторінка маршрутом завдання.
      setState(LOADING);
      landAt.current = null;
      setLanding(null);
      sinceMark.current = null;
      fetching.current = true;
      session.authed((t) => getTaskMessages(t, taskId, null, FIRST_PAGE)).then((data) => {
        if (g !== gen.current) return;
        fetching.current = false;
        const p = parsePage(data);
        fresh.current = true;
        const next: ThreadState = { status: 'ready', error: null, messages: p.messages, lastReadAtOpen: null, hasMore: p.hasMore, loadingOlder: false };
        stateRef.current = next;
        setState(next);
      }, (e: unknown) => {
        if (g !== gen.current) return;
        fetching.current = false;
        setState({ ...LOADING, status: 'error', error: e instanceof ApiError ? e.code : 'unknown' });
      });
      return;
    }
    if (id === null) {
      setState({ ...LOADING, status: 'error', error: 'invalid_id' });
      return;
    }
    // Є кеш — одразу показ без крутилки; свіжа сторінка — у фоні.
    const cached = getThread(id);
    const shown = new Set(cached ? cached.messages.map((m) => m.id) : []);
    setState(cached
      ? { status: 'ready', error: null, messages: cached.messages, lastReadAtOpen: cached.lastReadId, hasMore: cached.hasMore, loadingOlder: false }
      : LOADING);
    // Посадка з кешу — одразу; свіжа сторінка уточнить (застарілі відкидає gen у ключі).
    const cachedLand = cached ? firstUnreadId(cached.messages, cached.lastReadId) : null;
    landAt.current = cachedLand;
    setLanding(cachedLand === null ? null : { key: 'c' + g, id: cachedLand });
    sinceMark.current = null;
    epochAt.current = threadEpoch();
    fetching.current = true;
    firstPage(session, id).then((data) => {
      if (g !== gen.current) return;
      fetching.current = false;
      const p = parsePage(data);
      // Живі події й свої дописи, що прийшли під час показу кешу і новіші за сторінку, — лишаються.
      const top = maxId(p.messages) ?? 0;
      const cur = stateRef.current;
      const live = cur.status === 'ready' ? cur.messages.filter((m) => m.id > top && !shown.has(m.id)) : [];
      const messages = live.length > 0 ? mergeMessages(p.messages, live) : p.messages;
      fresh.current = true;
      const next: ThreadState = { status: 'ready', error: null, messages, lastReadAtOpen: p.lastReadId, hasMore: p.hasMore, loadingOlder: false };
      // olderPage для посадки читає stateRef до перемальовки — оновити одразу.
      stateRef.current = next;
      setState(next);
      sinceMark.current = initialSince(p.messages);
      mark(id, messages, p.lastReadId);
      // MM-7h4 (Л3): непрочитані старші за сторінку — догрузити до межі (та сама olderPage, до 10 по 100), потім посадка.
      void (async () => {
        let pages = 0;
        let waits = 0;
        while (g === gen.current && pages < REVEAL_PAGES) {
          const s = stateRef.current;
          if (!needsOlder(s.messages, s.lastReadAtOpen, s.hasMore)) break;
          const r = await olderRef.current(REVEAL_LIMIT);
          if (r === 'end' || r === 'fail') break;
          if (r === 'busy') {
            if (++waits > 50) break;
            await new Promise((res) => setTimeout(res, 200));
            continue;
          }
          pages += 1;
        }
        if (g !== gen.current) return;
        const land = firstUnreadId(stateRef.current.messages, stateRef.current.lastReadAtOpen);
        if (land === null || land === landAt.current) return;
        landAt.current = land;
        setLanding({ key: 'f' + g, id: land });
      })();
      // «Прочитано» — best-effort: збій чи 403 — без позначок (зовнішній лишається в none).
      readersAt.current = Date.now();
      session.authed((t) => getReadState(t, id)).then((rs) => {
        if (g === gen.current) applyReadsRef.current(rs);
      }, () => {});
    }, (e: unknown) => {
      if (g !== gen.current) return;
      fetching.current = false;
      // Показано кеш — без екрана помилки; повтор — при наступному дочитуванні (catchUp).
      if (cached) return;
      setState({ ...LOADING, status: 'error', error: e instanceof ApiError ? e.code : 'unknown' });
    });
  }, [id, session, mark, readMode, taskId]);

  useEffect(() => {
    reload();
    return () => { gen.current += 1; };
  }, [reload]);

  // MM-7g2 (Л5): після свіжої сторінки, надсилання й живих подій — у кеш (не частіше разу на 1 с; при закритті — одразу).
  const savedAt = useRef(0);
  const save = useCallback(() => {
    const s = stateRef.current;
    if (id === null || !fresh.current || s.status !== 'ready' || epochAt.current !== threadEpoch()) return;
    savedAt.current = Date.now();
    const upTo = marked.current.id === id ? marked.current.upTo : 0;
    const lastReadId = Math.max(s.lastReadAtOpen ?? 0, upTo);
    putThread(id, { messages: s.messages, lastReadId: lastReadId > 0 ? lastReadId : null, hasMore: s.hasMore });
  }, [id]);
  useEffect(() => {
    if (state.status !== 'ready' || !fresh.current) return;
    const wait = 1000 - (Date.now() - savedAt.current);
    if (wait <= 0) { save(); return; }
    const h = setTimeout(save, wait);
    return () => clearTimeout(h);
  }, [state, save]);
  // MM-7h4 (Л8): вихід з частково прочитаної розмови — лічильник у списку від сервера (локально гасне лише все).
  const reloadListRef = useRef(reloadQuiet);
  reloadListRef.current = reloadQuiet;
  useEffect(() => () => {
    save();
    const s = stateRef.current;
    const top = maxId(s.messages);
    const upTo = marked.current.id === id ? marked.current.upTo : 0;
    if (id === null || hold.current || !fresh.current || top === null || upTo === 0) return;
    // MM-9c (Л11): розмови обговорення в списку чатів немає — список не чіпаємо.
    if (taskId === null && Math.max(upTo, s.lastReadAtOpen ?? 0) < top) void reloadListRef.current();
  }, [save, id, taskId]);

  // MM-7h3 (Л8): одна сторінка старіших — спільна для loadOlder і reveal (один шлях запиту).
  // 'ok' — сторінку додано; 'end' — старіших немає; 'busy' — інша сторінка в польоті; 'fail' — збій чи інша розмова.
  const olderPage = useCallback((limit?: number): Promise<'ok' | 'end' | 'busy' | 'fail'> => {
    const cur = stateRef.current;
    if ((id === null && !readMode) || !fresh.current || cur.status !== 'ready' || cur.messages.length === 0) return Promise.resolve('fail');
    if (!cur.hasMore) return Promise.resolve('end');
    if (older.current) return Promise.resolve('busy');
    older.current = true;
    const g = gen.current;
    const before = cur.messages[0].id;
    setState((s) => ({ ...s, loadingOlder: true }));
    return session.authed((t) => (readMode && taskId !== null ? getTaskMessages(t, taskId, before, limit) : getMessages(t, id ?? 0, before, limit))).then((data) => {
      if (g !== gen.current) return 'fail' as const;
      older.current = false;
      const p = parsePage(data);
      const messages = mergeMessages(stateRef.current.messages, p.messages);
      // Наступна сторінка reveal читає stateRef до перемальовки — оновити його одразу.
      stateRef.current = { ...stateRef.current, messages, hasMore: p.hasMore };
      setState((s) => ({ ...s, messages: mergeMessages(s.messages, p.messages), hasMore: p.hasMore, loadingOlder: false }));
      if (!readMode && id !== null) mark(id, messages, stateRef.current.lastReadAtOpen);
      return 'ok' as const;
    }, () => {
      if (g !== gen.current) return 'fail' as const;
      older.current = false;
      setState((s) => ({ ...s, loadingOlder: false }));
      return 'fail' as const;
    });
  }, [id, session, mark, readMode, taskId]);
  olderRef.current = olderPage;

  const loadOlder = useCallback(() => { void olderPage(); }, [olderPage]);

  // MM-7h3 (Л8): довантажити старіші до повідомлення — до 10 сторінок по 100; повторний виклик — той самий проміс.
  const revealing = useRef<{ id: number; p: Promise<'shown' | 'far' | 'gone'> } | null>(null);
  const reveal = useCallback((messageId: number): Promise<'shown' | 'far' | 'gone'> => {
    if (revealing.current && revealing.current.id === messageId) return revealing.current.p;
    const p = (async (): Promise<'shown' | 'far' | 'gone'> => {
      const has = () => stateRef.current.messages.some((m) => m.id === messageId);
      let pages = 0;
      let waits = 0;
      while (!has()) {
        if (pages >= REVEAL_PAGES) return 'far';
        const r = await olderPage(REVEAL_LIMIT);
        if (r === 'end') return 'gone';
        if (r === 'fail') return 'far';
        if (r === 'busy') {
          if (++waits > 50) return 'far';
          await new Promise((res) => setTimeout(res, 200));
          continue;
        }
        pages += 1;
      }
      return 'shown';
    })();
    revealing.current = { id: messageId, p };
    void p.finally(() => { if (revealing.current?.p === p) revealing.current = null; });
    return p;
  }, [olderPage]);

  // Інша розмова — черга попередньої зникає (відповіді відкидає gen).
  useEffect(() => {
    setOutgoing([]);
    inflight.current = new Set();
    // MM-7d: інша розмова — мапи порожні, дочитування й «друкує» — з нуля.
    setReads(null);
    setReaders(NO_READERS);
    setReceipts(external ? 'none' : 'names');
    readersAt.current = 0;
    if (readersTimer.current !== null) clearTimeout(readersTimer.current);
    readersTimer.current = null;
    setTyping(NO_TYPING);
    sinceMark.current = null;
    catching.current = { busy: false, again: false, reads: false };
    typingSentAt.current = null;
    hold.current = false;
    seenRef.current = 0;
  }, [id, external]);
  useEffect(() => () => { if (readersTimer.current !== null) clearTimeout(readersTimer.current); }, []);

  // MM-7d (Л11): дочитати зміни через since — один запит у польоті, виклик під час польоту — рівно один повтор.
  // MM-7h9 (Л3): withReads — повернення на передній план і resync: після since ще й read-state (§5.11.5, §5.14.5);
  // перша сторінка (reload) перечитує read-state сама.
  const catchUpRef = useRef<(withReads?: boolean) => void>(() => {});
  const catchUp = useCallback((withReads = false) => {
    if (readMode && taskId !== null) {
      // MM-9c (Л11): не учасник — since немає: тихо перечитати першу сторінку й злити за id; серія — один запит і один повтор.
      if (stateRef.current.status !== 'ready') return;
      const rc = catching.current;
      if (rc.busy) { rc.again = true; return; }
      rc.busy = true;
      const rg = gen.current;
      const after = () => {
        rc.busy = false;
        if (rc.again && rg === gen.current) { rc.again = false; catchUpRef.current(); }
      };
      session.authed((t) => getTaskMessages(t, taskId, null, FIRST_PAGE)).then((data) => {
        if (rg === gen.current) {
          const p = parsePage(data);
          setState((s) => ({ ...s, messages: mergeMessages(s.messages, p.messages) }));
        }
        after();
      }, () => { after(); });
      return;
    }
    if (id === null || stateRef.current.status !== 'ready') return;
    const c = catching.current;
    if (withReads) c.reads = true;
    // Показано кеш без свіжої сторінки: запит у польоті — чекати його; збій — повторити першу сторінку.
    if (!fresh.current) { if (!fetching.current) { c.reads = false; reload(); } return; }
    if (c.busy) { c.again = true; return; }
    const since = sinceMark.current;
    if (since === null) { c.reads = false; reload(); return; }
    c.busy = true;
    const g = gen.current;
    const done = () => {
      c.busy = false;
      if (c.again && g === gen.current) { c.again = false; catchUpRef.current(); }
    };
    session.authed((t) => getSince(t, id, since)).then((data) => {
      if (g !== gen.current) { c.busy = false; return; }
      const p = parseSincePage(data);
      if (p.hasMore) { c.busy = false; c.again = false; c.reads = false; reload(); return; }
      if (p.serverTime) sinceMark.current = p.serverTime;
      const next = applySince(stateRef.current.messages, p.changes);
      setState((s) => ({ ...s, messages: applySince(s.messages, p.changes) }));
      if (AppState.currentState === 'active') mark(id, next, stateRef.current.lastReadAtOpen);
      if (c.reads) { c.reads = false; refreshRef.current(); }
      done();
    }, () => { done(); });
  }, [id, session, reload, mark, readMode, taskId]);
  catchUpRef.current = catchUp;

  // MM-7h9 (Л3): відповідь read-state → режим, мапа й читачі. Режим той самий — мапа зливається за максимумом
  // (подія read у польоті запиту не відкочується); режим змінився (власник перемкнув у вебі) — замінюється.
  const applyReads = useCallback((rs: unknown) => {
    const mode = receiptsMode(rs, external);
    const map = readMap(rs, meId, mode);
    const same = mode === modeRef.current;
    modeRef.current = mode;
    setReceipts(mode);
    setReads((r) => {
      if (!same || r === null) return map;
      const next = new Map(map);
      for (const [k, v] of r) if (next.has(k) && (next.get(k) ?? 0) < v) next.set(k, v);
      return next;
    });
    setReaders(mode === 'names' ? readerInfo(rs, meId) : NO_READERS);
  }, [external, meId]);
  const applyReadsRef = useRef(applyReads);
  applyReadsRef.current = applyReads;

  // MM-7f (Л5) / MM-7h9 (Л3): тихо перечитати read-state — не частіше разу на 10 с; виклик у вікні — один запит наприкінці.
  const refreshReaders = useCallback(() => {
    if (id === null) return;
    const wait = 10000 - (Date.now() - readersAt.current);
    if (wait > 0) {
      if (readersTimer.current === null) {
        readersTimer.current = setTimeout(() => { readersTimer.current = null; refreshRef.current(); }, wait);
      }
      return;
    }
    readersAt.current = Date.now();
    const g = gen.current;
    session.authed((t) => getReadState(t, id)).then((rs) => {
      if (g === gen.current) applyReadsRef.current(rs);
    }, () => {});
  }, [id, session]);
  const refreshRef = useRef(refreshReaders);
  refreshRef.current = refreshReaders;

  // Події потоку цієї розмови; іншої — ігнор.
  useEffect(() => {
    if (id === null && !readMode) return;
    return onLive((ev) => {
      const d = ev.data;
      if (ev.type === 'resync') { catchUpRef.current(true); return; }
      // MM-9c (Л11): нове повідомлення обговорення цього завдання — тихо наздогнати (id — рядками).
      if (taskId !== null) {
        const own = (ev.type === 'work_item_message'
            && ((id !== null && String(d.conversation_id) === String(id)) || String(d.work_item_id) === taskId))
          || (ev.type === 'subject_activity' && d.subject_type === 'work_item' && String(d.subject_id) === taskId && d.activity === 'message');
        if (own) { catchUpRef.current(); return; }
      }
      if (id === null) return;
      const cid = ev.type === 'subject_activity' ? (d.subject_type === 'conversation' ? d.subject_id : null) : d.conversation_id;
      if (cid !== id) return;
      switch (ev.type) {
        case 'message':
        case 'message_edited':
        case 'message_deleted': {
          if (stateRef.current.status !== 'ready') return;
          const m = liveMessage(d, meId);
          if (!m || m.conversation_id !== id) return;
          const kind = ev.type as LiveKind;
          const next = applyLive(stateRef.current.messages, m, kind);
          if (next === stateRef.current.messages) return;
          setState((s) => ({ ...s, messages: applyLive(s.messages, m, kind) }));
          if (kind === 'message' && !m.author.is_me) {
            if (AppState.currentState === 'active') mark(id, next, stateRef.current.lastReadAtOpen);
            const uid = m.author.user_id;
            if (uid !== null) setTyping((t) => typingDrop(t, uid));
          }
          return;
        }
        case 'typing':
          setTyping((t) => typingAdd(t, { user_id: d.user_id, name: d.name }, meId, Date.now()));
          setNow(Date.now());
          return;
        case 'read':
          // MM-7h9 (Л3): none — ігнор; user_id: null (зовнішній у count) — особиста: анонімний читач, група: перечитати.
          if (modeRef.current === 'none') return;
          if (d.user_id === null) {
            if (modeRef.current !== 'count') return;
            if (isGroup) refreshRef.current();
            else setReads((r) => (r === null ? r : readBumpAnon(r, d.up_to_message_id)));
            return;
          }
          setReads((r) => (r === null ? r : readBump(r, { user_id: d.user_id, up_to_message_id: d.up_to_message_id }, meId)));
          if (isGroup && modeRef.current === 'names' && typeof d.user_id === 'number' && String(d.user_id) !== meId
            && !readersRef.current.has(d.user_id)) refreshRef.current();
          return;
        case 'conversation_removed':
          reload();
          return;
        case 'subject_activity':
          catchUpRef.current();
          return;
        default:
      }
    });
  }, [id, meId, mark, reload, isGroup, readMode, taskId]);

  // Повернення на передній план — дочитати.
  useEffect(() => {
    const sub = AppState.addEventListener('change', (s) => { if (s === 'active') catchUpRef.current(true); });
    return () => sub.remove();
  }, []);

  // «друкує…» — перерахунок раз на 1 с, поки мапа не порожня.
  useEffect(() => {
    if (typing.size === 0) return;
    const h = setInterval(() => {
      const n = Date.now();
      setNow(n);
      setTyping((t) => (typingNames(t, n).length === 0 ? NO_TYPING : t));
    }, 1000);
    return () => clearInterval(h);
  }, [typing]);

  const typingText = useMemo(() => typingLabel(typingNames(typing, now)), [typing, now]);
  const receipt = useMemo(
    () => (reads === null || receipts === 'none' ? null : receiptFor(state.messages, reads, isGroup)),
    [reads, state.messages, isGroup, receipts],
  );
  const heads = useMemo(
    () => (isGroup && reads !== null && receipts !== 'none' ? seenHeads(state.messages, reads) : NO_HEADS),
    [reads, state.messages, isGroup, receipts],
  );

  // Свій «друкує» — не частіше разу на 3 с і лише з непорожньою чернеткою; best-effort, без повтору.
  const notifyTyping = useCallback((draft: string) => {
    if (id === null) return;
    const n = Date.now();
    if (!typingThrottle(typingSentAt.current, n, draft)) return;
    typingSentAt.current = n;
    session.authed((t) => sendTyping(t, id)).catch(() => {});
  }, [id, session]);

  // MM-7g (Л4): прогрес відправки з файлами — у стан не частіше ніж раз на 200 мс і лише при зміні на ≥ 1 %.
  const progShown = useRef(new Map<string, { at: number; p: number }>());
  const onProgress = useCallback((key: string, g: number, p: number) => {
    if (g !== gen.current) return;
    const n = Date.now();
    const last = progShown.current.get(key);
    if (last && (n - last.at < 200 || Math.abs(p - last.p) < 0.01)) return;
    progShown.current.set(key, { at: n, p });
    setOutgoing((list) => list.map((o) => (o.key === key && o.status === 'sending' ? { ...o, progress: p } : o)));
  }, []);

  const attempt = useCallback((key: string, body: string, files: readonly Picked[], replyTo: number | null) => {
    if (id === null) return;
    const g = gen.current;
    inflight.current.add(key);
    progShown.current.set(key, { at: 0, p: 0 });
    // Той самий key, ті самі файли й та сама цитата при повторі — сервер віддасть перше повідомлення (§5.11.3, правило 402).
    session.authed((t) => (files.length > 0
      ? sendMessageFiles(t, id, body, key, files, (p) => onProgress(key, g, p), replyTo)
      : sendMessage(t, id, body, key, replyTo))).then((data) => {
      inflight.current.delete(key);
      progShown.current.delete(key);
      if (g !== gen.current) return;
      const m = parseMessage(data);
      setOutgoing((list) => list.filter((o) => o.key !== key));
      if (m) {
        setState((s) => ({ ...s, messages: mergeMessages(s.messages, [m]) }));
        // Свій допис посуває курсор прочитаного на сервері (§5.11.7) — окремого POST /read не треба.
        if (marked.current.id !== id) marked.current = { id, upTo: 0 };
        marked.current.upTo = Math.max(marked.current.upTo, m.id);
        markReadLocal(id, m.id);
        void dismissChat(id, m.id);
      }
      if (taskId === null) void reloadQuiet();
    }, (e: unknown) => {
      inflight.current.delete(key);
      progShown.current.delete(key);
      if (g !== gen.current) return;
      const code = e instanceof ApiError ? e.code : 'unknown';
      const msg = e instanceof ApiError && e.message !== e.code ? e.message : null;
      // 401 / 426 обробляє authed.
      setOutgoing((list) => list.map((o) => (o.key === key ? { ...o, status: 'failed', reason: failReason(code, msg) } : o)));
    });
  }, [id, session, markReadLocal, reloadQuiet, onProgress, taskId]);

  const send = useCallback((text: string, files: Picked[] = [], reply: Outgoing['reply'] = null, chosen: Record<string, string> = {}) => {
    const body = text.trim();
    if ((!body && files.length === 0) || id === null || stateRef.current.status !== 'ready') return;
    const key = uuidV4();
    const list = [...files];
    // MM-7h7 (Л7): у черзі — імена (body), на сервер — маркери обраних згадок (wire).
    const wire = wireBody(body, chosen);
    setOutgoing((l) => [...l, {
      key, body, wire, status: 'sending', reason: null, lastAttemptAt: Date.now(), files: list, progress: list.length ? 0 : null, reply,
    }]);
    attempt(key, wire, list, reply?.id ?? null);
  }, [id, attempt]);

  const retry = useCallback((key: string) => {
    const o = outRef.current.find((x) => x.key === key);
    if (!o || o.status !== 'failed' || inflight.current.has(key)) return;
    const g = gen.current;
    inflight.current.add(key);
    setOutgoing((list) => list.map((x) => (x.key === key
      ? { ...x, status: 'sending', reason: null, progress: x.files.length ? 0 : null } : x)));
    setTimeout(() => {
      if (g !== gen.current) { inflight.current.delete(key); return; }
      setOutgoing((list) => list.map((x) => (x.key === key ? { ...x, lastAttemptAt: Date.now() } : x)));
      attempt(key, o.wire, o.files, o.reply?.id ?? null);
    }, retryWait(o.lastAttemptAt, Date.now()));
  }, [attempt]);

  const discard = useCallback((key: string) => {
    if (inflight.current.has(key)) return;
    setOutgoing((list) => list.filter((x) => !(x.key === key && x.status === 'failed')));
  }, []);

  // MM-7h (Л5): дії з повідомленням — null успіх, інакше текст помилки; 401 / 426 обробляє authed.
  const fail = (kind: 'edit' | 'delete' | 'react' | 'unread', e: unknown) => actionError(
    kind, e instanceof ApiError ? e.code : 'unknown', e instanceof ApiError && e.message !== e.code ? e.message : null,
  );
  const find = (messageId: number) => stateRef.current.messages.find((x) => x.id === messageId);

  const edit = useCallback(async (messageId: number, text: string, chosen: Record<string, string> = {}): Promise<string | null> => {
    const m = find(messageId);
    const trimmed = text.trim();
    if (id === null || !m || !trimmed) return null;
    // MM-7h7 (Л7): згадки повідомлення плюс обрані під час редагування.
    const body = restoreMentions(trimmed, { ...m.mentions, ...chosen });
    if (body === m.body) return null;
    const g = gen.current;
    try {
      const parsed = parseMessage(await session.authed((t) => editMessage(t, id, messageId, body)));
      if (g === gen.current && parsed) setState((s) => ({ ...s, messages: applyLive(s.messages, parsed, 'message_edited') }));
      return null;
    } catch (e) {
      return fail('edit', e);
    }
  }, [id, session]);

  const remove = useCallback(async (messageId: number): Promise<string | null> => {
    const m = find(messageId);
    if (id === null || !m) return null;
    const g = gen.current;
    try {
      await session.authed((t) => deleteMessage(t, id, messageId));
      if (g === gen.current) setState((s) => ({ ...s, messages: applyLive(s.messages, m, 'message_deleted') }));
      return null;
    } catch (e) {
      return fail('delete', e);
    }
  }, [id, session]);

  const reacting = useRef(new Set<string>());
  const react = useCallback(async (messageId: number, glyph: string): Promise<string | null> => {
    const m = find(messageId);
    const k = messageId + ':' + glyph;
    if (readMode || !m || reacting.current.has(k)) return null;
    const had = m.reactions.some((r) => r.glyph === glyph && r.mine);
    reacting.current.add(k);
    const g = gen.current;
    // Одразу на екрані; збій — дочитування since поверне справжній стан.
    setState((s) => ({ ...s, messages: s.messages.map((x) => (x.id === messageId ? toggleReaction(x, glyph) : x)) }));
    try {
      await session.authed((t) => (had ? removeReaction(t, messageId, glyph) : addReaction(t, messageId, glyph)));
      return null;
    } catch (e) {
      if (g === gen.current) catchUpRef.current();
      return fail('react', e);
    } finally {
      reacting.current.delete(k);
    }
  }, [session, readMode]);

  const markUnreadAt = useCallback(async (messageId: number): Promise<string | null> => {
    if (id === null) return null;
    try {
      const res = await session.authed((t) => markUnread(t, id, messageId));
      // MM-7h4 (Л4): новий курсор сервера — одразу в стан і кеш; екран більше не позначає (жива подія, save при демонтажі).
      const raw = typeof res === 'object' && res !== null ? (res as { last_read_message_id?: unknown }).last_read_message_id : undefined;
      const border = typeof raw === 'number' && Number.isInteger(raw) && raw >= 0 ? raw : messageId - 1;
      hold.current = true;
      marked.current = { id, upTo: border };
      const lastReadId = border > 0 ? border : null;
      const s = { ...stateRef.current, lastReadAtOpen: lastReadId };
      stateRef.current = s;
      setState((x) => ({ ...x, lastReadAtOpen: lastReadId }));
      if (s.status === 'ready') putThread(id, { messages: s.messages, lastReadId, hasMore: s.hasMore });
      if (taskId === null) void reloadQuiet();
      return null;
    } catch (e) {
      return fail('unread', e);
    }
  }, [id, session, reloadQuiet, taskId]);

  return {
    ...state, outgoing, reload, loadOlder, reveal, send, retry, discard, typingText, receipt, heads, readers, reads, receipts, notifyTyping,
    edit, remove, react, markUnread: markUnreadAt, landing, seen,
  };
}
