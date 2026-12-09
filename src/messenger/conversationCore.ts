// MM-7h2 (Л2): чисте ядро керування розмовою — учасники (§5.11), кількість у заголовку групи, пошук людей,
// дії з чатом у списку, тексти помилок. Чистий модуль без залежностей застосунку: tests/conversation.test.ts.

export type Person = {
  user_id: number;
  name: string;
  position: string | null;
  avatar_url: string | null;
  is_external: boolean;
  is_sofi: boolean;
  is_me: boolean;
};

const isObj = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v);
const str = (v: unknown): string | null => (typeof v === 'string' && v !== '' ? v : null);

// Корінь без масиву participants → null; рядок без числового user_id — пропустити; порядок — сервера.
export function parseParticipants(
  data: unknown, meId: string | null,
): { people: Person[]; canManage: boolean; locked: boolean } | null {
  if (!isObj(data) || !Array.isArray(data.participants)) return null;
  const people: Person[] = [];
  for (const p of data.participants) {
    if (!isObj(p) || typeof p.user_id !== 'number' || !Number.isSafeInteger(p.user_id)) continue;
    people.push({
      user_id: p.user_id,
      name: typeof p.name === 'string' ? p.name : 'Невідомий',
      position: str(p.position),
      avatar_url: str(p.avatar_url),
      is_external: p.is_external === true,
      is_sofi: p.is_sofi === true,
      is_me: meId !== null && String(p.user_id) === meId,
    });
  }
  return { people, canManage: data.can_manage_members === true, locked: data.membership_locked === true };
}

// Людей у групі — без асистента Софі.
export function peopleCount(people: readonly Person[]): number {
  return people.filter((p) => !p.is_sofi).length;
}

export function membersLabel(n: number): string {
  const d = n % 10;
  const h = n % 100;
  if (d === 1 && h !== 11) return n + ' учасник';
  if (d >= 2 && d <= 4 && (h < 12 || h > 14)) return n + ' учасники';
  return n + ' учасників';
}

export type FoundUser = { user_id: number; name: string; avatar_url: string | null; is_external: boolean };

// /users/search: id — рядок цифр; себе сервер не відсіює — відсіюємо тут; без повторів.
export function parseUsers(data: unknown, meId: string | null): FoundUser[] {
  if (!isObj(data) || !Array.isArray(data.users)) return [];
  const out: FoundUser[] = [];
  const seen = new Set<number>();
  for (const u of data.users) {
    if (!isObj(u)) continue;
    const raw = u.id;
    if (typeof raw !== 'string' || !/^\d+$/.test(raw)) continue;
    const id = Number(raw);
    if (!Number.isSafeInteger(id) || id <= 0 || String(id) === meId || seen.has(id)) continue;
    seen.add(id);
    out.push({
      user_id: id,
      name: typeof u.name === 'string' ? u.name : 'Невідомий',
      avatar_url: str(u.avatar_url),
      is_external: u.is_external === true,
    });
  }
  return out;
}

export type ConvAction = 'pin' | 'unpin' | 'mute' | 'unmute' | 'info';

export function chatActions(c: { pinned: boolean; muted: boolean }): ConvAction[] {
  return [c.pinned ? 'unpin' : 'pin', c.muted ? 'unmute' : 'mute', 'info'];
}

const FALLBACK = {
  settings: 'Не вдалося змінити налаштування розмови.',
  load: 'Не вдалося завантажити учасників.',
  add: 'Не вдалося додати учасників.',
  remove: 'Не вдалося прибрати учасника.',
  leave: 'Не вдалося вийти з групи.',
  open: 'Не вдалося відкрити розмову.',
  search: 'Не вдалося знайти людей.',
  create: 'Не вдалося створити групу.',
  forward: 'Не вдалося переслати.',
} as const;

// MM-7h3 (Л3): відповідь POST /conversations — { id, existed }; id — ціле додатне число, інакше null.
export function parseOpened(data: unknown): number | null {
  if (!isObj(data)) return null;
  const id = data.id;
  return typeof id === 'number' && Number.isSafeInteger(id) && id > 0 ? id : null;
}

export type ConvErrorKind = keyof typeof FALLBACK;

export function convError(kind: ConvErrorKind, code: string, serverMessage: string | null): string {
  if (serverMessage) return serverMessage;
  if (code === 'network') return "Немає зв'язку.";
  if (code === 'space_group') return 'Склад групи простору змінюється в просторі.';
  return FALLBACK[kind];
}

// MM-7h5 (Л2): відмови «Переслати» (§5.11.1) — текст сервера має перевагу.
export function forwardError(
  code: string, extra: { name?: string; limit?: number; limit_mb?: number } | null, message: string | null,
): string {
  if (message) return message;
  switch (code) {
    case 'not_forwardable': return 'Це повідомлення не можна переслати.';
    case 'bad_target': return 'Сюди переслати не можна.';
    case 'same_conversation': return 'Це та сама розмова.';
    case 'too_many': return typeof extra?.limit === 'number' ? `Забагато файлів (понад ${extra.limit}).` : FALLBACK.forward;
    case 'file_too_large':
      return extra?.name && typeof extra.limit_mb === 'number' ? `Файл «${extra.name}» завеликий (понад ${extra.limit_mb} МБ).` : FALLBACK.forward;
    case 'file_unavailable': return 'Файл уже недоступний.';
    case 'space_archived': return 'Розмову заархівовано.';
    case 'network': return "Немає зв'язку.";
    default: return FALLBACK.forward;
  }
}

// MM-7h5 (Л2): відповідь «Переслати» — { ok, target: { type, id }, message_id }; id — рядки (числа теж приймаємо).
export function parseForwardResult(data: unknown): { messageId: string; targetId: string } | null {
  if (!isObj(data) || !isObj(data.target)) return null;
  const s = (v: unknown): string | null => (typeof v === 'string' && v !== '' ? v : typeof v === 'number' && Number.isFinite(v) ? String(v) : null);
  const messageId = s(data.message_id);
  const targetId = s(data.target.id);
  return messageId !== null && targetId !== null ? { messageId, targetId } : null;
}
