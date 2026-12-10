// MM-9b (Л10): кімнати предметів наживо (§5.13.8) — чистий реєстр без RN (тест tests/live.test.ts).
// Лічильник посилань: дві відкриті картки того самого завдання — одна кімната, знімається з останнім зняттям.
// Розмови тут не живуть: їх і далі підписує список useLiveStream. MM-9c: виняток — розмова обговорення завдання
// (її в списку чатів немає): TaskChatScreen бере кімнату conversation:<cid> у фокусі, лише співробітнику-учаснику.

export type Room = { subject_type: string; subject_id: number | string };

type Entry = { room: Room; refs: number };
const rooms = new Map<string, Entry>();
const listeners = new Set<() => void>();

export function roomKey(type: string, id: number | string): string {
  return `${type}:${String(id)}`;
}

function notify(): void {
  for (const fn of [...listeners]) {
    try { fn(); } catch { /* слухач не валить реєстр */ }
  }
}

// id з цифр — числом (як підписка розмов), інакше рядком.
function subjectId(id: string): number | string {
  return /^[1-9][0-9]{0,15}$/.test(id) && Number.isSafeInteger(Number(id)) ? Number(id) : id;
}

export function watchRoom(type: string, id: string): () => void {
  const key = roomKey(type, id);
  const e = rooms.get(key);
  if (e) e.refs += 1;
  else {
    rooms.set(key, { room: { subject_type: type, subject_id: subjectId(id) }, refs: 1 });
    notify();
  }
  let done = false;
  return () => {
    if (done) return;
    done = true;
    const cur = rooms.get(key);
    if (!cur) return;
    cur.refs -= 1;
    if (cur.refs <= 0) {
      rooms.delete(key);
      notify();
    }
  };
}

export function roomsSnapshot(): Room[] {
  return [...rooms.values()].map((e) => e.room);
}

export function onRoomsChange(fn: () => void): () => void {
  listeners.add(fn);
  return () => { listeners.delete(fn); };
}

// Що дописати й що зняти тим самим conn_id: бажане мінус підписане (без заблокованих) і підписане мінус бажане.
export function roomsDiff(want: readonly Room[], have: ReadonlySet<string>, blocked: ReadonlySet<string>): { add: Room[]; remove: Room[]; removeKeys: string[] } {
  const wantKeys = new Set(want.map((r) => roomKey(r.subject_type, r.subject_id)));
  const add = want.filter((r) => {
    const k = roomKey(r.subject_type, r.subject_id);
    return !have.has(k) && !blocked.has(k);
  });
  const removeKeys = [...have].filter((k) => !wantKeys.has(k));
  const remove = removeKeys.map((k) => {
    const at = k.indexOf(':');
    const type = k.slice(0, at);
    return { subject_type: type, subject_id: subjectId(k.slice(at + 1)) };
  });
  return { add, remove, removeKeys };
}

// Відповідь subscribe-batch: кімнати, яких не дали (forbidden / subject_not_found), і чи помер conn_id.
export function roomsSkipped(data: unknown): { refused: string[]; connGone: boolean } {
  const skipped = typeof data === 'object' && data !== null ? (data as { skipped?: unknown }).skipped : undefined;
  const refused: string[] = [];
  let gone = false;
  if (!Array.isArray(skipped)) return { refused, connGone: gone };
  for (const s of skipped) {
    if (typeof s !== 'object' || s === null) continue;
    const o = s as { subject_type?: unknown; subject_id?: unknown; reason?: unknown };
    if (o.reason === 'conn_gone') gone = true;
    else if ((o.reason === 'forbidden' || o.reason === 'subject_not_found') && typeof o.subject_type === 'string'
      && (typeof o.subject_id === 'string' || typeof o.subject_id === 'number')) {
      refused.push(roomKey(o.subject_type, o.subject_id));
    }
  }
  return { refused, connGone: gone };
}

// Лише для тестів: чистий реєстр.
export function resetRoomsForTest(): void {
  rooms.clear();
  listeners.clear();
}
