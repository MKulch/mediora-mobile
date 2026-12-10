// MM-9c (Л5): чисте ядро обговорення завдання (§5.13.6) — без react-native / expo, тестується node --experimental-strip-types.
// Блок discussion картки, режим екрана (учасник — розмова, інакше — читання), фраза службового рядка work_item_change
// (як «Історія» вебу: historyActor / historyText), згадки (люди розмови + серверні кандидати) і адреса екрана.
// actionsCore тут — лише тип (без циклу threadCore → discussion → actionsCore → threadCore).
import type { MentionCandidate } from '../messenger/actionsCore.ts';
import { isDayOnly, STATUS_TITLES } from './tasksCore.ts';

export type Discussion = { conversationId: number | null; isParticipant: boolean; unread: number; muted: boolean };

const isObj = (v: unknown): v is Record<string, unknown> => v !== null && typeof v === 'object' && !Array.isArray(v);

function cid(v: unknown): number | null {
  if (typeof v === 'number' && Number.isSafeInteger(v) && v > 0) return v;
  if (typeof v === 'string' && /^[1-9][0-9]{0,15}$/.test(v)) return Number(v);
  return null;
}

export function parseDiscussion(v: unknown): Discussion | null {
  if (!isObj(v)) return null;
  const conversationId = cid(v.conversation_id);
  const u = v.unread_count;
  return {
    conversationId,
    isParticipant: v.is_participant === true && conversationId !== null,
    unread: typeof u === 'number' && Number.isInteger(u) && u >= 0 ? u : 0,
    muted: v.muted === true,
  };
}

export function chatMode(d: Discussion | null): 'chat' | 'read' {
  return d !== null && d.isParticipant && d.conversationId !== null ? 'chat' : 'read';
}

// ── Службовий рядок work_item_change ─────────────────────────────────────────────────────────────
const LABEL_MAX = 80;
const s = (v: unknown): string => (v === null || v === undefined ? '' : typeof v === 'string' ? v : String(v));
// L(x): обрізаний підпис або «—».
function L(v: unknown): string {
  const t = s(v).trim();
  if (t === '') return '—';
  return t.length > LABEL_MAX ? t.slice(0, LABEL_MAX - 1) + '…' : t;
}
const pad = (n: number): string => (n < 10 ? '0' : '') + n;
function due(v: unknown): string {
  const t = s(v).trim();
  if (t === '') return 'без терміну';
  const d = new Date(t);
  if (Number.isNaN(d.getTime())) return t;
  const day = `${pad(d.getDate())}.${pad(d.getMonth() + 1)}.${d.getFullYear()}`;
  return isDayOnly(d) ? day : `${day} ${pad(d.getHours())}:${pad(d.getMinutes())}`;
}
function minutes(v: unknown): string {
  const t = s(v).trim();
  if (t === '') return '—';
  const n = Number(t);
  if (!Number.isFinite(n)) return t;
  const h = Math.floor(n / 60);
  const m = Math.round(n - h * 60);
  if (h > 0 && m > 0) return `${h} год ${m} хв`;
  if (h > 0) return `${h} год`;
  return `${m} хв`;
}
const yes = (v: unknown): boolean => ['true', 't', '1'].includes(s(v).trim().toLowerCase());
const statusName = (v: unknown): string => { const t = s(v).trim(); return t === '' ? '—' : STATUS_TITLES[t] ?? t; };
function timeworkSide(label: unknown, value: unknown): string {
  const t = s(label).trim() || s(value).trim();
  if (t === '') return '—';
  const m = /^#(\d+)\s+(.+)$/.exec(t);
  return m ? `«${m[2].trim()}» (#${m[1]})` : t;
}

// MM-9e (Л9): той самий рядок — і запис «Історії» завдання (§5.13.17); фраза й актор — єдине джерело (historyPhrase, historyActor).
export type HistoryRow = { field: string; old_value: unknown; new_value: unknown; old_label: unknown; new_label: unknown; masked: boolean };
type Row = HistoryRow;

const ROLE_FIELDS: Record<string, string> = { assignee: 'Відповідальний', acceptor: 'Приймаючий', author: 'Постановник' };
const PLACE_FIELDS: Record<string, string> = { space_id: 'Простір', client_id: 'Клієнт' };

export function historyPhrase(r: Row): string {
  const { field } = r;
  const empty = (v: unknown) => s(v).trim() === '';
  switch (field) {
    case 'created': return 'Створено завдання';
    case 'title': return `Назва: ${L(r.old_value)} → ${L(r.new_value)}`;
    case 'description': return 'Опис змінено';
    case 'description_sofi': return 'Опис доповнено із Софі';
    case 'due_at': return `Термін: ${due(r.old_value)} → ${due(r.new_value)}`;
    case 'planned_minutes': return `Оцінка: ${minutes(r.old_value)} → ${minutes(r.new_value)}`;
    case 'is_important': return yes(r.new_value) ? 'Позначено важливим' : 'Знято позначку важливого';
    case 'needs_acceptance': return `З прийняттям: ${yes(r.new_value) ? 'так' : 'ні'}`;
    case 'status': return `Статус: ${statusName(r.old_value)} → ${statusName(r.new_value)}`;
    case 'return_comment': return `Повернуто на доопрацювання: ${L(r.new_value)}`;
    case 'deleted_at': return empty(r.new_value) ? 'Відновлено завдання' : 'Видалено завдання';
    case 'collaborator':
    case 'watcher': {
      const [added, removed, both] = field === 'collaborator'
        ? ['Додано співвиконавця', 'Прибрано співвиконавця', 'Співвиконавець']
        : ['Додано спостерігача', 'Прибрано спостерігача', 'Спостерігач'];
      const hadOld = !empty(r.old_value) || !empty(r.old_label);
      const hasNew = !empty(r.new_value) || !empty(r.new_label);
      if (!hadOld && hasNew) return `${added}: ${L(r.new_label)}`;
      if (hadOld && !hasNew) return `${removed}: ${L(r.old_label)}`;
      return `${both}: ${L(r.old_label)} → ${L(r.new_label)}`;
    }
    case 'parent_id':
      return r.masked ? 'Батьківське змінено (немає доступу)' : `Батьківське: ${L(r.old_label)} → ${L(r.new_label)}`;
    case 'attachment':
      if (!empty(r.old_value) && !empty(r.new_value)) return `Перейменовано файл ${s(r.old_value)} → ${s(r.new_value)}`;
      if (!empty(r.new_label)) return `Додано файл ${s(r.new_label)}`;
      return `Видалено файл ${L(r.old_label)}`;
    case 'timework': {
      const nw = s(r.new_label).trim() || s(r.new_value).trim();
      return nw !== ''
        ? 'Додано задачу TimeWork ' + timeworkSide(r.new_label, r.new_value)
        : 'Прибрано задачу TimeWork ' + timeworkSide(r.old_label, r.old_value);
    }
    case 'subject':
      if (r.masked) return 'Звʼязок із предметом змінено (немає доступу)';
      return !empty(r.new_value) ? `Привʼязано до ${L(r.new_label)}` : `Відвʼязано від ${L(r.old_label)}`;
    case 'module_note': return L(r.new_value);
    default:
      if (ROLE_FIELDS[field]) return `${ROLE_FIELDS[field]}: ${L(r.old_label)} → ${L(r.new_label)}`;
      if (PLACE_FIELDS[field]) return `${PLACE_FIELDS[field]}: ${L(r.old_label)} → ${L(r.new_label)}`;
      return `${field}: змінено`;
  }
}

export const CHANGE_FALLBACK = 'Зміна в завданні';

export function changeText(body: string | null): string {
  if (typeof body !== 'string' || body.trim() === '') return CHANGE_FALLBACK;
  let data: unknown;
  try { data = JSON.parse(body); } catch { return CHANGE_FALLBACK; }
  if (!isObj(data) || !Array.isArray(data.rows)) return CHANGE_FALLBACK;
  const phrases: string[] = [];
  for (const raw of data.rows) {
    if (!isObj(raw) || typeof raw.field !== 'string' || raw.field === '') continue;
    phrases.push(historyPhrase({
      field: raw.field, old_value: raw.old_value, new_value: raw.new_value, old_label: raw.old_label, new_label: raw.new_label,
      masked: raw.masked === true,
    }));
  }
  if (phrases.length === 0) return CHANGE_FALLBACK;
  return `${historyActor(data.actor_kind, data.actor_name)}: ${phrases.join('; ')}`;
}

export function historyActor(kind: unknown, name: unknown): string {
  const k = s(kind);
  return k === 'auto_accept' ? 'Автоприйняття' : k === 'import' ? 'Перенесено з Bitrix' : s(name).trim() || 'Система';
}

// MM-9e (Л9): сторінка «Історії» (§5.13.17): { items, limit, offset, has_more }, найновіші першими. Сміття — порожня сторінка.
export type HistoryEntry = { id: string; row: HistoryRow; actor: string; changedAt: string };
export type HistoryPage = { items: HistoryEntry[]; nextOffset: number; hasMore: boolean };

export function parseHistoryPage(data: unknown, offset: number): HistoryPage {
  const items: HistoryEntry[] = [];
  const raw = isObj(data) && Array.isArray(data.items) ? data.items : [];
  for (const r of raw) {
    if (!isObj(r) || typeof r.field !== 'string' || r.field === '') continue;
    const id = s(r.id).trim();
    if (id === '') continue;
    items.push({
      id,
      row: { field: r.field, old_value: r.old_value, new_value: r.new_value, old_label: r.old_label, new_label: r.new_label, masked: r.masked === true },
      actor: historyActor(r.actor_kind, r.actor_name),
      changedAt: s(r.changed_at),
    });
  }
  const at = isObj(data) && typeof data.offset === 'number' && Number.isSafeInteger(data.offset) && data.offset >= 0 ? data.offset : offset;
  return { items, nextOffset: at + raw.length, hasMore: isObj(data) && data.has_more === true && raw.length > 0 };
}

// ── Згадки ───────────────────────────────────────────────────────────────────────────────────────
// people — люди розмови, уже відібрані mentionCandidates(people, q, false) (без Софі і без себе);
// server — відповідь getMentionCandidates (tasksApi); серверні — лише коли q ≥ 2 знаки; без дублів за id рядком.
// max = MENTION_LIST_MAX з actionsCore (тест звіряє).
export function mergeMentions(people: readonly MentionCandidate[], server: unknown, q: string, max = 20): MentionCandidate[] {
  const out: MentionCandidate[] = [];
  const seen = new Set<string>();
  for (const p of people) {
    if (out.length >= max) return out;
    if (p.id === null) continue;
    const k = String(p.id);
    if (seen.has(k)) continue;
    seen.add(k);
    out.push(p);
  }
  if (q.length < 2) return out;
  const users = isObj(server) && Array.isArray(server.users) ? server.users : Array.isArray(server) ? server : [];
  for (const u of users) {
    if (out.length >= max) break;
    if (!isObj(u)) continue;
    const id = cid(u.id);
    const name = typeof u.name === 'string' ? u.name.trim() : '';
    if (id === null || name === '' || seen.has(String(id))) continue;
    seen.add(String(id));
    out.push({ id, name, avatar_url: typeof u.avatar_url === 'string' && u.avatar_url !== '' ? u.avatar_url : null, insert: '@' + name + ' ' });
  }
  return out;
}

// ── Адреса екрана ────────────────────────────────────────────────────────────────────────────────
const digits = (v: unknown): string | null => {
  const t = typeof v === 'number' && Number.isSafeInteger(v) && v > 0 ? String(v) : typeof v === 'string' ? v : '';
  return /^[1-9][0-9]{0,15}$/.test(t) ? t : null;
};

export function discussionRoute(taskId: string | number, messageId?: string | number | null): string {
  const t = digits(taskId);
  if (t === null) return '/tasks';
  const m = digits(messageId);
  return '/task-chat/' + t + (m !== null ? '?m=' + m : '');
}
