// MM-9e (Л3): дії над частинами картки — чек-листи й файли (Медіора docs/mobile/MOBILE.md §5.13.12, §5.13.14, §5.13.19).
// create — створення з client_key: ключ на намір (intentFor), тихий повтор тим самим ключем лише після обриву чи 5xx
// (≤ AUTO_RETRIES, пауза retryWait ≥ 2 с); 4xx ключ не витрачає (лишається); 409 client_key_conflict — перечитати картку,
// намір скинути (keep(prev) → null: наступне натискання — новий ключ). act — PATCH / DELETE: ⛔ автоповтор (як Р85).
// Відповідь — повний стан частини: у картку одразу (patchCard), без GET. Ключ і намір — лише в пам'яті екрана (⛔ AsyncStorage).
import { useCallback, useEffect, useRef, useState } from 'react';

import { ApiError } from '../api/http';
import { useSession } from '../auth/SessionProvider';
import { AUTO_RETRIES, keyOutcome, retryWait, type Intent } from './intentKey';
import { parseChecklistsReply, parseFilesReply } from './taskCard';
import { EDIT_FALLBACK, NO_LINK, editError } from './taskEdit';
import type { TaskCardState } from './useTaskCard';

const GONE = new Set(['checklist_not_found', 'checklist_item_not_found', 'attachment_not_found']);
const sleep = (ms: number) => new Promise<void>((res) => setTimeout(res, ms));

export type ActOpts = { lock?: string; rereadOnError?: boolean };

export type TaskParts = {
  // null — успіх; рядок — текст відмови ('' — проігноровано: цей намір уже в дорозі чи вихід з екрана).
  create<T>(intent: Intent, fn: (token: string, key: string) => Promise<T>, apply: (data: T) => void): Promise<string | null>;
  act<T>(fn: (token: string) => Promise<T>, apply: (data: T) => void, opts?: ActOpts): Promise<string | null>;
  // Намір після 409 client_key_conflict — недійсний: null, щоб intentFor дав новий ключ.
  keep(prev: Intent | null): Intent | null;
  applyChecklists(data: unknown): void;
  applyFiles(data: unknown): void;
  busy: boolean;
};

const errOf = (e: unknown) => ({
  code: e instanceof ApiError ? e.code : null,
  status: e instanceof ApiError ? e.status : null,
  message: e instanceof ApiError && e.message !== e.code ? e.message : null,
});

export function useTaskParts(t: TaskCardState): TaskParts {
  const { session } = useSession();
  const alive = useRef(true);
  useEffect(() => {
    alive.current = true;
    return () => { alive.current = false; };
  }, []);
  const tRef = useRef(t);
  tRef.current = t;

  const inflight = useRef(new Set<string>());
  const dead = useRef(new Set<string>());
  const keep = useCallback((prev: Intent | null) => (prev && !dead.current.has(prev.key) ? prev : null), []);

  const create = useCallback(async <T,>(intent: Intent, fn: (token: string, key: string) => Promise<T>, apply: (data: T) => void) => {
    if (inflight.current.has(intent.key) || dead.current.has(intent.key)) return '';
    inflight.current.add(intent.key);
    try {
      let last = 0;
      for (let attempt = 0; attempt <= AUTO_RETRIES; attempt++) {
        if (attempt > 0) await sleep(retryWait(last, Date.now()));
        if (!alive.current) return '';
        last = Date.now();
        try {
          const data = await session.authed((tk) => fn(tk, intent.key));
          if (alive.current) apply(data);
          return null;
        } catch (e) {
          const er = errOf(e);
          const out = keyOutcome(er.code, er.status);
          if (__DEV__) console.log(`[tasks] створення: ${out} ${er.status ?? '-'} спроба ${attempt + 1}`);
          if (out === 'retry') continue;
          if (out === 'conflict') {
            dead.current.add(intent.key);
            if (alive.current) void tRef.current.reload();
            return EDIT_FALLBACK;
          }
          return editError(er.code, er.status, { message: er.message });
        }
      }
      return NO_LINK;
    } finally {
      inflight.current.delete(intent.key);
    }
  }, [session]);

  const [busy, setBusy] = useState(false);
  const locks = useRef(new Set<string>());
  const act = useCallback(async <T,>(fn: (token: string) => Promise<T>, apply: (data: T) => void, opts?: ActOpts) => {
    const lock = opts?.lock ?? 'act';
    if (locks.current.has(lock)) return '';
    locks.current.add(lock);
    if (lock === 'act') setBusy(true);
    try {
      const data = await session.authed(fn);
      if (alive.current) apply(data);
      return null;
    } catch (e) {
      const er = errOf(e);
      if (alive.current && ((er.code !== null && GONE.has(er.code)) || opts?.rereadOnError)) void tRef.current.reload();
      return editError(er.code, er.status, { message: er.message });
    } finally {
      locks.current.delete(lock);
      if (lock === 'act' && alive.current) setBusy(false);
    }
  }, [session]);

  const applyChecklists = useCallback((data: unknown) => {
    const list = parseChecklistsReply(data, tRef.current.external);
    if (list) tRef.current.patchCard((c) => ({ ...c, checklists: list }));
  }, []);
  const applyFiles = useCallback((data: unknown) => {
    const list = parseFilesReply(data, tRef.current.external);
    if (list) tRef.current.patchCard((c) => ({ ...c, files: list }));
  }, []);

  return { create, act, keep, applyChecklists, applyFiles, busy };
}
