// MM-8a Т1 (Л4, Л11): чисте ядро вкладки «Сповіщення». Запуск: node --experimental-strip-types tests/notify.test.ts
import {
  badgeOf, feedAuthor, feedSeen, inTab, markFeedRead, markSeen, mode, parseAttention, parseCounts, parseFeed, parseUnread, reasonText,
  rowHead, rowLine, rowTarget, seenBatch, snoozeText, topReason, typeName, type AttnRow,
  ACTION_LABELS, actionError, customDays, customHours, customUntil, dayLabel, liveKind, parsePage, removeRow, rowActions, snoozeOptions,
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
check('unread: tier0/tier1/hasTier2', JSON.stringify(parseUnread({ tier0: 2, tier1: 5, hasTier2: true })) === '{"tier0":2,"tier1":5,"hasTier2":true,"byTasks":null}');
check('unread: кривий → нулі', JSON.stringify(parseUnread('x')) === '{"tier0":0,"tier1":0,"hasTier2":false,"byTasks":null}');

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
check('rowTarget: завдання → /task/5', rowTarget('work_item', '5') === '/task/5');
check('rowTarget: завдання з кривим id → /tasks', rowTarget('work_item', 'x') === '/tasks' && rowTarget('work_item', null) === '/tasks' && rowTarget('work_item', '0') === '/tasks');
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

// MM-8b (Л9): дії рядка, «Відкласти», відмови, сторінки, реальний час.
const base: AttnRow = {
  id: '10', section: 'waiting', subject_type: 'work_item', subject_id: '5', title: 'Звіт', missing: false, access: true, reasons: [],
  last_event_at: null, loudness: 'quiet', seen: false, changes: 0, snoozed_until: null, muted: false, can_mute: true, last: null,
};
const eq = (x: unknown, y: unknown) => JSON.stringify(x) === JSON.stringify(y);
check('rowActions: waiting з предметом', eq(rowActions(base, 'waiting'), ['open', 'done', 'snooze', 'mute']));
check('rowActions: fresh', eq(rowActions({ ...base, section: 'fresh' }, 'fresh'), ['open', 'done', 'snooze', 'mute']));
check('rowActions: seen_today', eq(rowActions({ ...base, section: 'seen_today' }, 'seen_today'), ['open', 'done', 'snooze', 'mute']));
check('rowActions: snoozed', eq(rowActions({ ...base, section: 'snoozed' }, 'snoozed'), ['open', 'unsnooze', 'resnooze', 'mute']));
const objless = { ...base, subject_type: 'notification', subject_id: null };
check('rowActions: сповіщення без предмета → «Зрозуміло», без «Не стежити»', eq(rowActions(objless, 'fresh'), ['done', 'ack', 'snooze']));
check('rowActions: з предметом — без «Зрозуміло»', !rowActions(base, 'fresh').includes('ack'));
check('rowActions: snoozed сповіщення — без «Зрозуміло»', !rowActions({ ...objless, section: 'snoozed' }, 'snoozed').includes('ack'));
check('rowActions: muted → «Стежити знову» без «Не стежити»', eq(rowActions({ ...base, muted: true }, 'waiting'), ['open', 'done', 'snooze', 'unmute']));
check('rowActions: can_mute false → без «Не стежити»', !rowActions({ ...base, can_mute: false }, 'waiting').includes('mute'));
check('rowActions: access false → лише «Готово»', eq(rowActions({ ...base, access: false }, 'waiting'), ['done']));
check('rowActions: без rowTarget — без «Відкрити»', !rowActions({ ...base, subject_type: 'event' }, 'waiting').includes('open'));
check('ACTION_LABELS: тексти вебу', ACTION_LABELS.done === 'Готово' && ACTION_LABELS.ack === 'Зрозуміло' && ACTION_LABELS.resnooze === 'Змінити час'
  && ACTION_LABELS.unsnooze === 'Повернути зараз' && ACTION_LABELS.mute === 'Не стежити' && ACTION_LABELS.unmute === 'Стежити знову' && ACTION_LABELS.open === 'Відкрити');

const wed = new Date(2026, 11, 9, 12, 0); // ср
const so = snoozeOptions(wed);
check('snoozeOptions: звичайний день — 4 варіанти', eq(so.map((o) => o.label), ['Через 3 години', 'Завтра о 9:00', 'У понеділок о 9:00', 'Обрати дату й час…']));
check('snoozeOptions: +3 год', so[0].until === new Date(2026, 11, 9, 15, 0).toISOString() && so[0].hint === 'ср, 15:00');
check('snoozeOptions: завтра 9:00', so[1].until === new Date(2026, 11, 10, 9, 0).toISOString() && so[1].hint === 'чт, 9:00');
check('snoozeOptions: понеділок 9:00, підказка «пн, 9:00»', so[2].until === new Date(2026, 11, 14, 9, 0).toISOString() && so[2].hint === 'пн, 9:00');
check('snoozeOptions: «Обрати…» без часу', so[3].until === null);
const sun = snoozeOptions(new Date(2026, 11, 13, 20, 0)); // нд
check('snoozeOptions: неділя — без «Завтра», понеділок лишається', eq(sun.map((o) => o.label), ['Через 3 години', 'У понеділок о 9:00', 'Обрати дату й час…'])
  && sun[1].until === new Date(2026, 11, 14, 9, 0).toISOString());
const mon = snoozeOptions(new Date(2026, 11, 14, 8, 0)); // пн
check('snoozeOptions: понеділок → наступний понеділок через 7 днів', mon[2].until === new Date(2026, 11, 21, 9, 0).toISOString());

check('customUntil: минуле → null', customUntil(wed, 9, wed) === null && customUntil(wed, 12, wed) === null);
check('customUntil: +31 день → null', customUntil(new Date(2026, 11, 9 + 31), 9, wed) === null);
check('customUntil: +30 днів пізніше межі → null', customUntil(new Date(2026, 11, 9 + 30), 13, wed) === null);
check('customUntil: завтра 9:00 → ISO', customUntil(new Date(2026, 11, 10), 9, wed) === new Date(2026, 11, 10, 9, 0).toISOString());
check('customDays: 31 день від сьогодні', customDays(wed).length === 31 && customDays(wed)[0].getDate() === 9 && customDays(wed)[30].getDate() === 8);
check('customHours: 8…20', customHours.length === 13 && customHours[0] === 8 && customHours[12] === 20);
check('dayLabel', dayLabel(wed, wed) === 'Сьогодні' && dayLabel(new Date(2026, 11, 10), wed) === 'Завтра' && dayLabel(new Date(2026, 11, 15), wed) === 'вт, 15 груд.');

check('actionError: has_obligations', actionError('has_obligations', 409) === 'Тут ще є справа для тебе. Відкрий і заверши її — тоді рядок закриється.');
check('actionError: cannot_mute', actionError('cannot_mute', 403) === 'Від цього не відписатися: воно стосується тебе напряму.');
check('actionError: not_objectless', actionError('not_objectless', 400) === 'Ця дія лише для сповіщень без предмета. Відкрий предмет і розберися там.');
check('actionError: bad_until', actionError('bad_until', 400) === 'Цей час не підходить. Обери момент у майбутньому, не далі ніж за 30 днів.');
check('actionError: 404', actionError('not_found', 404) === 'Цього рядка вже немає. Онови список.');
check('actionError: без статусу', actionError('network', 0) === "Немає зв'язку із сервером. Перевір інтернет і спробуй ще раз." && actionError(null, null) === actionError('network', 0));
check('actionError: інше', actionError('server_error', 500) === 'Не вдалося виконати дію. Спробуй ще раз трохи згодом.');

const pd = parsePage({ items: [{ id: 7, subject_type: 'work_item', subject_id: 3, title: 'Т', done_at: '2026-12-08T10:00:00Z' }, { title: 'без id' }], next: '2026-12-08T10:00:00Z|7' }, 'done');
check('parsePage done: рядок + done_at, без id — пропуск', pd.items.length === 1 && pd.items[0].id === '7' && pd.items[0].done_at === '2026-12-08T10:00:00Z');
check('parsePage done: next', pd.next === '2026-12-08T10:00:00Z|7');
const pa = parsePage({ items: [
  { item_id: 4, subject_type: 'conversation', subject_id: '12', last: { notification_id: 99, event: 'message', actor_user_id: 2, actor_name: 'Оля', title: 'Т', text: 'Привіт', created_at: 'C', reason: 'member' } },
  { item_id: '5', subject_type: 'event', subject_id: null, actor_name: 'Ігор', text: 'Плаский', created_at: 'D' },
  { subject_type: 'event', last: { text: 'без item_id' } },
], next: null }, 'activity');
check('parsePage activity: без ключа — пропуск', pa.items.length === 2);
check('parsePage activity: поля last', pa.items[0].item_id === '4' && pa.items[0].actor_name === 'Оля' && pa.items[0].text === 'Привіт' && pa.items[0].key === '99' && pa.items[0].reason === 'member');
check('parsePage activity: плаский елемент', pa.items[1].actor_name === 'Ігор' && pa.items[1].key === '5|D');
check('parsePage: next null', pa.next === null && parsePage(null, 'done').next === null && parsePage(null, 'done').items.length === 0);

const rr = removeRow(a, '2');
check('removeRow: прибрано', rr.fresh.length === 0 && a.fresh.length === 1 && rr.waiting === a.waiting);
check('removeRow: немає — те саме', removeRow(a, 'zz') === a);
check('liveKind', liveKind({ type: 'notification' }) === 'counts' && liveKind({ type: 'attention_changed' }) === 'sections' && liveKind({ type: 'message' }) === null);

// MM-8c (Л7): лічильник стрічки — hasTier2 і by_source.work_items; вкладки «Важливі · Активність».
const u2 = parseUnread({ tier0: 1, tier1: 0, hasTier2: true, by_source: { work_items: { important: 3, activity: 7 } } });
check('unread: hasTier2 true', u2.hasTier2 === true);
check('unread: byTasks з by_source.work_items', u2.byTasks !== null && u2.byTasks.important === 3 && u2.byTasks.activity === 7);
check('unread: hasTier2 лише true', parseUnread({ hasTier2: 'так' }).hasTier2 === false && parseUnread({ hasTier2: 1 }).hasTier2 === false);
check('unread: by_source сміття → null', parseUnread({ by_source: 'x' }).byTasks === null && parseUnread({ by_source: { work_items: [1] } }).byTasks === null
  && parseUnread({ by_source: null }).byTasks === null && parseUnread({ by_source: {} }).byTasks === null);
const u3 = parseUnread({ by_source: { work_items: { important: 'x', activity: -1 } } });
check('unread: work_items без чисел → нулі', u3.byTasks !== null && u3.byTasks.important === 0 && u3.byTasks.activity === -1);
check('inTab: tier 0 — «Важливі», не «Активність»', inTab({ tier: 0 }, 'important') && !inTab({ tier: 0 }, 'activity'));
check('inTab: tier 1 — «Важливі», не «Активність»', inTab({ tier: 1 }, 'important') && !inTab({ tier: 1 }, 'activity'));
check('inTab: tier 2 — «Активність», не «Важливі»', inTab({ tier: 2 }, 'activity') && !inTab({ tier: 2 }, 'important'));
check('badgeOf feed: hasTier2 не дає крапки', badgeOf('feed', parseUnread({ tier0: 0, tier1: 0, hasTier2: true })).dot === false);

console.log(`${pass} PASS / ${fail} FAIL`);
if (fail) (globalThis as unknown as { process: { exitCode: number } }).process.exitCode = 1;
