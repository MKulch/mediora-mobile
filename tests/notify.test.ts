// MM-8a Т1 (Л4, Л11): чисте ядро вкладки «Сповіщення». Запуск: node --experimental-strip-types tests/notify.test.ts
import {
  badgeOf, feedAuthor, feedSeen, markFeedRead, markSeen, mode, parseAttention, parseCounts, parseFeed, parseUnread, reasonText,
  rowHead, rowLine, rowTarget, seenBatch, snoozeText, topReason, typeName, type AttnRow,
} from '../src/notifications/notifyCore.ts';

let pass = 0;
let fail = 0;
function check(name: string, ok: boolean): void {
  if (ok) pass++;
  else { fail++; console.log('FAIL: ' + name); }
}

// parseAttention
const raw = {
  waiting: [{ id: 1, subject_type: 'work_item', subject_id: 5, title: 'Звіт', reasons: ['assignee', 'must_ack'], loudness: 'loud', seen: false, changes: 0, last: null }],
  fresh: [
    { id: '2', subject_type: 'conversation', subject_id: '12', title: '', reasons: ['member'], loudness: 'quiet', seen: false, changes: 3,
      last: { notification_id: 9, event: 'message', actor_user_id: 4, actor_name: 'Оля', title: 'Нове повідомлення', text: 'Привіт', created_at: '2026-12-09T10:00:00Z', chat_avatar_url: '/a.png' } },
    { subject_type: 'work_item', title: 'без id' },
    { id: null, title: 'id null' },
  ],
  seen_today: [{ id: 3, subject_type: 'event', subject_id: null, title: 'Подія', seen: true, last: { title: 'Нарада о 10', text: '' }, extra: 1 }],
  snoozed: 'не масив',
};
const a = parseAttention(raw);
check('attention: waiting 1', a.waiting.length === 1);
check('attention: id рядком', a.waiting[0].id === '1' && a.fresh[0].id === '2');
check('attention: subject_id рядком', a.waiting[0].subject_id === '5' && a.fresh[0].subject_id === '12');
check('attention: без id — пропуск', a.fresh.length === 1);
check('attention: last null', a.waiting[0].last === null);
check('attention: last.notification_id рядком', a.fresh[0].last?.notification_id === '9');
check('attention: last.actor_user_id числом', a.fresh[0].last?.actor_user_id === 4);
check('attention: snoozed не масив → []', a.snoozed.length === 0);
check('attention: секція в рядку', a.waiting[0].section === 'waiting' && a.seen_today[0].section === 'seen_today');
check('attention: access типово true', a.waiting[0].access === true);
check('attention: access === false → false', parseAttention({ waiting: [{ id: 1, access: false }] }).waiting[0].access === false);
check('attention: кривий data → порожньо', [null, 5, 'x', []].every((d) => { const p = parseAttention(d); return p.waiting.length + p.fresh.length + p.seen_today.length + p.snoozed.length === 0; }));

// parseCounts / parseUnread
check('counts: write за замовчуванням true', parseCounts({ loud: 2, dot: 1 }).write === true);
check('counts: write false', parseCounts({ loud: 2, dot: 0, write: false }).write === false);
check('counts: dot число → boolean', parseCounts({ dot: 3 }).dot === true && parseCounts({ dot: 0 }).dot === false);
check('counts: loud', parseCounts({ loud: 7 }).loud === 7 && parseCounts(null).loud === 0);
check('unread: tier0/tier1', JSON.stringify(parseUnread({ tier0: 2, tier1: 5, hasTier2: true })) === '{"tier0":2,"tier1":5}');
check('unread: кривий → нулі', JSON.stringify(parseUnread('x')) === '{"tier0":0,"tier1":0}');

// parseFeed
const f = parseFeed({
  items: [
    { id: 10, actor_user_id: 4, event: 'task_assigned', subject_type: 'work_item', subject_id: 5, payload: { title: 'Нове завдання', text: 'Звіт', actor_name: 'Оля' }, read_at: null, created_at: '2026-12-09T10:00:00Z', tier: 0 },
    { id: '11', event: 'x', payload: {}, read_at: '2026-12-09T10:00:00Z', tier: 1 },
    { event: 'без id' },
  ],
  count: 3,
});
check('feed: без id — пропуск', f.items.length === 2);
check('feed: id рядком', f.items[0].id === '10' && f.items[1].id === '11');
check('feed: title з payload', f.items[0].title === 'Нове завдання');
check("feed: title порожній → 'Сповіщення'", f.items[1].title === 'Сповіщення');
check('feed: subject_id рядком', f.items[0].subject_id === '5');
check('feed: count', f.count === 3);
check('feed: без tier → 0', parseFeed({ items: [{ id: 1 }] }).items[0].tier === 0);
check('feedAuthor: є chat_header — без автора', feedAuthor({ ...f.items[0], chat_header: 'Група' }) === '' && feedAuthor(f.items[0]) === 'Оля');

// rowHead / rowLine
const row = (o: Partial<AttnRow>): AttnRow => ({
  id: '1', section: 'fresh', subject_type: 'work_item', subject_id: '5', title: 'Звіт', missing: false, access: true, reasons: [],
  last_event_at: null, loudness: 'quiet', seen: false, changes: 0, snoozed_until: null, muted: false, can_mute: false, last: null, ...o,
});
check('rowHead: з предметом — title', rowHead(row({ last: { ...a.fresh[0].last!, title: 'інше' } })) === 'Звіт');
check('rowHead: розмова без назви → автор', rowHead(a.fresh[0]) === 'Оля · 3');
check('rowHead: changes 3 → « · 3»', rowHead(row({ changes: 3 })) === 'Звіт · 3');
check('rowHead: changes 1 — без лічильника', rowHead(row({ changes: 1 })) === 'Звіт');
check('rowHead: без предмета — last.title', rowHead(a.seen_today[0]) === 'Нарада о 10');
check('rowHead: без предмета і last — title', rowHead(row({ subject_id: null, title: 'Т' })) === 'Т');
check('rowHead: без назви — тип', rowHead(row({ title: '', subject_type: 'lead' })) === 'Лід');
check('rowLine: text', rowLine(a.fresh[0]) === 'Привіт');
check('rowLine: без text — title', rowLine(a.seen_today[0]) === 'Нарада о 10');
check('rowLine: без last → порожньо', rowLine(row({})) === '');

// reasonText / topReason / typeName
check('reason: author для work_item → «ти постановник»', reasonText('author', 'work_item') === 'ти постановник');
check('reason: author для space → «ти автор»', reasonText('author', 'space') === 'ти автор');
check('reason: collaborator для work_item → «ти співвиконавець»', reasonText('collaborator', 'work_item') === 'ти співвиконавець');
check('reason: member для conversation → «ти учасник розмови»', reasonText('member', 'conversation') === 'ти учасник розмови');
check('reason: participant → «ти учасник»', reasonText('participant', 'space') === 'ти учасник');
check('reason: must_ack', reasonText('must_ack', 'work_item') === 'потрібне твоє підтвердження');
check('reason: audience', reasonText('audience', 'space') === 'допис для тебе особисто');
check('reason: невідомий код → порожньо', reasonText('zzz', 'work_item') === '' && reasonText(null, 'x') === '');
check('topReason: must_ack сильніша за assignee', topReason(['assignee', 'must_ack']) === 'must_ack');
check('topReason: mention сильніша за watcher', topReason(['watcher', 'mention', 'system']) === 'mention');
check('topReason: невідомі ігноруються', topReason(['zzz', 'manual']) === 'manual');
check('topReason: порожньо → null', topReason([]) === null && topReason(['zzz']) === null);
check('typeName', typeName('work_item') === 'Завдання' && typeName('approval_request') === 'Погодження' && typeName('zzz') === 'Сповіщення');

// badgeOf
check('badgeOf attention', JSON.stringify(badgeOf('attention', { loud: 3, dot: true, write: true })) === '{"count":3,"dot":true}');
check('badgeOf feed', JSON.stringify(badgeOf('feed', { tier0: 2, tier1: 0 })) === '{"count":2,"dot":false}');
check('badgeOf feed: tier1 > 0 → крапка', badgeOf('feed', { tier0: 0, tier1: 4 }).dot === true);
check('badgeOf: null → нулі', JSON.stringify(badgeOf('feed', null)) === '{"count":0,"dot":false}');
check('badgeOf: режим і дані не збігаються → нулі', badgeOf('feed', { loud: 3, dot: true, write: true }).count === 0);

// seenBatch
const vis = [
  { id: '1', section: 'waiting', seen: false },
  { id: '2', section: 'fresh', seen: false },
  { id: '3', section: 'seen_today', seen: false },
  { id: '4', section: 'snoozed', seen: false },
  { id: '5', section: 'fresh', seen: true },
  { id: '6', section: 'fresh', seen: false },
];
check('seenBatch: лише waiting/fresh, seen=false, без надісланих', JSON.stringify(seenBatch(vis, new Set(['6']))) === '["1","2"]');
check('seenBatch: seen_today — ні', !seenBatch(vis, new Set()).includes('3'));
check('seenBatch: snoozed — ні', !seenBatch(vis, new Set()).includes('4'));
const many = Array.from({ length: 250 }, (_, i) => ({ id: String(i), section: 'fresh', seen: false }));
check('seenBatch: межа 200', seenBatch(many, new Set()).length === 200);
check('seenBatch: дубль id — раз', seenBatch([vis[0], vis[0]], new Set()).length === 1);

// feedSeen
const fi = parseFeed({ items: [{ id: 1, tier: 1 }, { id: 2, tier: 0 }, { id: 3, tier: 2, read_at: '2026-01-01T00:00:00Z' }, { id: 4, tier: 1 }] }).items;
check('feedSeen: лише tier ≠ 0 непрочитані, без надісланих', JSON.stringify(feedSeen(fi, new Set(['4']))) === '["1"]');

// rowTarget
check('rowTarget: розмова → /chat/12', rowTarget('conversation', '12') === '/chat/12');
check('rowTarget: розмова з кривим id → null', rowTarget('conversation', 'x') === null && rowTarget('conversation', null) === null && rowTarget('conversation', '0') === null);
check('rowTarget: завдання → /tasks', rowTarget('work_item', '5') === '/tasks');
check('rowTarget: подія → null', rowTarget('event', '5') === null && rowTarget('space', '1') === null);

// mode
check('mode: зовнішній з write true → feed', mode(true, true) === 'feed');
check('mode: зовнішній з write false → feed', mode(true, false) === 'feed');
check('mode: співробітник write false → feed', mode(false, false) === 'feed');
check('mode: співробітник write true → attention', mode(false, true) === 'attention');

// snoozeText / markSeen / markFeedRead
const now = new Date(2026, 11, 9, 12, 0); // ср, 9 грудня
check('snoozeText: пн, 9:00', snoozeText(new Date(2026, 11, 14, 9, 0).toISOString(), now) === 'відкладено до пн, 9:00');
check('snoozeText: далеко — дата', snoozeText(new Date(2026, 11, 25, 9, 5).toISOString(), now) === 'відкладено до 25.12, 9:05');
check('snoozeText: порожньо', snoozeText(null, now) === '' && snoozeText('x', now) === '');
const ms = markSeen(a, new Set(['2']));
check('markSeen: fresh 2 → seen', ms.fresh[0].seen === true && a.fresh[0].seen === false);
check('markSeen: інші без змін', ms.waiting[0] === a.waiting[0]);
const fr = markFeedRead(f.items, 'all', 'T');
check('markFeedRead all', fr.every((x) => x.read_at !== null) && fr[1].read_at === f.items[1].read_at);

console.log(`${pass} PASS / ${fail} FAIL`);
if (fail) (globalThis as unknown as { process: { exitCode: number } }).process.exitCode = 1;
