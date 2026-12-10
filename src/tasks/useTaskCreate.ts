// MM-9f (Л4): створення завдання з client_key (Медіора docs/mobile/MOBILE.md §5.13.9, §5.13.19; рішення Р86).
// Ключ — на намір: intentFor(prev, createTarget(ctx), formSig(тіло)) — те саме введене — той самий ключ; змінили поле — новий.
// Тихий повтор — лише withRetries (обрив чи 5xx, ≤ AUTO_RETRIES, пауза ≥ 2 с). 4xx — текст, намір лишається; 409 client_key_conflict —
// загальний текст, намір скинуто (наступне «Створити» — новий ключ). Поки запит іде — повторний виклик ігнорується.
// Успіх: теги (лише свому) — по одному, послідовно; далі оновити свій список і лічильники (наживо нове завдання не приходить).
// Ключ і намір — лише в пам'яті екрана (⛔ AsyncStorage).
import { useCallback, useEffect, useRef, useState } from 'react';

import { ApiError } from '../api/http';
import { useSession } from '../auth/SessionProvider';
import { intentFor, keyOutcome, withRetries, type Intent } from './intentKey';
import { NO_LINK, TAGS_PARTIAL, createBody, createError, createTarget, formSig, type NewTaskCtx, type NewTaskForm } from './taskCreate';
import { EDIT_FALLBACK } from './taskEdit';
import { addTag, createWorkItem } from './tasksApi';
import { idStr, obj } from './tasksCore';
import { useTasks } from './TasksProvider';

const sleep = (ms: number) => new Promise<void>((res) => setTimeout(res, ms));
const errOf = (e: unknown) => ({
  code: e instanceof ApiError ? e.code : null,
  status: e instanceof ApiError ? e.status : null,
  message: e instanceof ApiError && e.message !== e.code ? e.message : null,
});

// error '' — виклик проігноровано (уже йде чи вихід з екрана). note — текст для смужки картки (теги додано не всі).
export type CreateResult = { id: string; note: string | null } | { error: string };

export function useTaskCreate(): { submit(form: NewTaskForm, ctx: NewTaskCtx): Promise<CreateResult>; busy: boolean } {
  const { session } = useSession();
  const tasks = useTasks();
  const tasksRef = useRef(tasks);
  tasksRef.current = tasks;
  const alive = useRef(true);
  useEffect(() => {
    alive.current = true;
    return () => { alive.current = false; };
  }, []);
  const intent = useRef<Intent | null>(null);
  const running = useRef(false);
  const [busy, setBusy] = useState(false);

  const submit = useCallback(async (form: NewTaskForm, ctx: NewTaskCtx): Promise<CreateResult> => {
    if (running.current) return { error: '' };
    running.current = true;
    setBusy(true);
    try {
      const external = tasksRef.current.external;
      const body = createBody(form, ctx, external);
      const it = intentFor(intent.current, createTarget(ctx), formSig(body));
      intent.current = it;
      const r = await withRetries(() => session.authed((tk) => createWorkItem(tk, body, it.key)), {
        sleep,
        now: () => Date.now(),
        alive: () => alive.current,
        classify: (e) => { const er = errOf(e); return keyOutcome(er.code, er.status); },
      });
      if (!r.ok) {
        if (__DEV__) console.log(`[tasks] нове завдання: ${r.outcome}`);
        if (r.outcome === 'gone') return { error: '' };
        if (r.outcome === 'exhausted') return { error: NO_LINK };
        if (r.outcome === 'conflict') {
          intent.current = null;
          return { error: EDIT_FALLBACK };
        }
        const er = errOf(r.error);
        return { error: createError(er.code, er.status, { message: er.message }) };
      }
      const id = idStr(obj(r.data)?.id);
      if (!id) return { error: EDIT_FALLBACK };
      // Створено: цей намір виконано — наступне завдання з тієї самої форми — новий ключ.
      intent.current = null;
      let tagsOk = true;
      if (!external) {
        for (const tag of form.tags) {
          try {
            await session.authed((tk) => addTag(tk, id, tag));
          } catch {
            tagsOk = false;
          }
        }
      }
      void tasksRef.current.refresh();
      tasksRef.current.refreshCounts();
      return { id, note: tagsOk ? null : TAGS_PARTIAL };
    } finally {
      running.current = false;
      if (alive.current) setBusy(false);
    }
  }, [session]);

  return { submit, busy };
}
