// MM-9e (Л2): ключ наміру для створень з client_key (Медіора docs/mobile/MOBILE.md §5.13.19, МП-10) — чисте ядро без RN
// (тест tests/intentKey.test.ts). Ним же — створення завдання (MM-9f).
// Ключ — на намір: та сама ціль і те саме введене — той самий ключ (повтор після обриву не дає дубля, правило 402);
// змінили введене чи ціль — новий ключ. Тихий повтор — лише після обриву чи 5xx, пауза — retryWait (≥ 2 с) з sendCore.
import { RETRY_PAUSE_MS, retryWait, uuidV4 } from '../messenger/sendCore.ts';

export { RETRY_PAUSE_MS, retryWait };

// target — ціль запиту (checklists:<taskId>, items:<taskId>:<listId>, files:<taskId>); sig — те, що ввела людина.
export type Intent = { key: string; target: string; sig: string };

export function intentFor(prev: Intent | null, target: string, sig: string, mk: () => string = () => uuidV4()): Intent {
  if (prev && prev.target === target && prev.sig === sig) return prev;
  return { key: mk(), target, sig };
}

// Тихих повторів після першої спроби (разом — 3).
export const AUTO_RETRIES = 2;

// Обрив (status 0 чи null з кодом network) і 5xx — так; будь-який 4xx (зокрема 409, 422) — ні.
export function retryable(e: { code: string | null; status: number | null }): boolean {
  if (e.status === null || e.status === 0) return e.code === 'network';
  return e.status >= 500 && e.status <= 599;
}

export type KeyOutcome = 'ok' | 'retry' | 'fail' | 'conflict';

export function keyOutcome(code: string | null, status: number | null): KeyOutcome {
  if (code === null && status !== null && status >= 200 && status <= 299) return 'ok';
  if (code === 'client_key_conflict') return 'conflict';
  if (retryable({ code, status })) return 'retry';
  return 'fail';
}
