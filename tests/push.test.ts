// MM-6 Т1 (Л3, Л9): чисте ядро пушів. Запуск: node --experimental-strip-types tests/push.test.ts
import { attentionDismiss, attentionReadPush, bannerFor, chatPush, hideForOpenChat, hideForOpenTask, isExpoPushToken, isSilentPush, pushRoute, pushTap, readPush, staleIds, taskAttentionRead, taskReadPush, toDismiss } from '../src/push/pushCore.ts';

let pass = 0;
let fail = 0;
function check(name: string, ok: boolean): void {
  if (ok) pass++;
  else { fail++; console.log('FAIL: ' + name); }
}

// pushRoute
check('message → /chat/1', pushRoute({ type: 'message', url: '/mediora/messenger?c=1&m=2', conversation_id: 1, message_id: 2 }) === '/chat/1');
check('message_mention → /chat/1', pushRoute({ type: 'message_mention', conversation_id: 1, message_id: 2 }) === '/chat/1');
// MM-7b (Л5): без цілого додатного conversation_id — вкладка «Чати».
for (const [name, v] of [['без conversation_id', undefined], ["'1'", '1'], ['0', 0], ['-2', -2], ['1.5', 1.5]] as [string, unknown][]) {
  check(`message з conversation_id ${name} → /`, pushRoute({ type: 'message', conversation_id: v, message_id: 2 }) === '/');
}
check('message_mention з conversation_id 42 → /chat/42', pushRoute({ type: 'message_mention', conversation_id: 42 }) === '/chat/42');
check('task без work_item_id → /tasks', pushRoute({ type: 'task', url: '/mediora/work-items?wi=5' }) === '/tasks');
check('notification → /notifications', pushRoute({ type: 'notification', url: '/x' }) === '/notifications');
check('read → null', pushRoute({ type: 'read', conversation_id: 1, up_to_message_id: 2 }) === null);
check("невідомий type 'foo' → /notifications", pushRoute({ type: 'foo' }) === '/notifications');
for (const [name, v] of [['null', null], ['undefined', undefined], ["'message'", 'message'], ['{}', {}], ['{type:1}', { type: 1 }]] as [string, unknown][]) {
  check(`pushRoute(${name}) → null`, pushRoute(v) === null);
}

// isSilentPush
check('isSilentPush read — так', isSilentPush({ type: 'read' }) === true);
check('isSilentPush message — ні', isSilentPush({ type: 'message' }) === false);
check('isSilentPush null — ні', isSilentPush(null) === false);

// isExpoPushToken
check('ExponentPushToken[abc] — так', isExpoPushToken('ExponentPushToken[abc]'));
check('ExpoPushToken[abc] — так', isExpoPushToken('ExpoPushToken[abc]'));
check('ExponentPushToken[] — ні', !isExpoPushToken('ExponentPushToken[]'));
check('abc — ні', !isExpoPushToken('abc'));
check("'' — ні", !isExpoPushToken(''));
check('null — ні', !isExpoPushToken(null));
const long = 'ExponentPushToken[' + 'a'.repeat(257 - 'ExponentPushToken[]'.length) + ']';
check('довжина 257 — справді 257', long.length === 257);
check('257 знаків — ні', !isExpoPushToken(long));
check('256 знаків — так', isExpoPushToken(long.slice(0, 255) + ']'));

// bannerFor — уся матриця Л3
check('null → none', bannerFor(null, false) === 'none');
check('null, dismissed → none', bannerFor(null, true) === 'none');
for (const can of [true, false]) {
  check(`granted (canAskAgain ${can}) → none`, bannerFor({ status: 'granted', canAskAgain: can }, false) === 'none');
  check(`undetermined (canAskAgain ${can}) → ask`, bannerFor({ status: 'undetermined', canAskAgain: can }, false) === 'ask');
  for (const status of ['granted', 'undetermined', 'denied'] as const) {
    check(`${status} (canAskAgain ${can}), dismissed → none`, bannerFor({ status, canAskAgain: can }, true) === 'none');
  }
}
check('denied + canAskAgain → ask', bannerFor({ status: 'denied', canAskAgain: true }, false) === 'ask');
check('denied без canAskAgain → settings', bannerFor({ status: 'denied', canAskAgain: false }, false) === 'settings');

// MM-7d (Л6, Л7): тихий «прочитано» і шторка
check('readPush валідний', JSON.stringify(readPush({ type: 'read', conversation_id: 3, up_to_message_id: 40 })) === '{"conversationId":3,"upTo":40}');
check('readPush: рядкові id → null', readPush({ type: 'read', conversation_id: '3', up_to_message_id: 40 }) === null);
check('readPush: не read → null', readPush({ type: 'message', conversation_id: 3, up_to_message_id: 40 }) === null);
check('readPush: 0 → null', readPush({ type: 'read', conversation_id: 3, up_to_message_id: 0 }) === null);
check('chatPush message', JSON.stringify(chatPush({ type: 'message', conversation_id: 3, message_id: 40 })) === '{"conversationId":3,"messageId":40}');
check('chatPush message_mention', chatPush({ type: 'message_mention', conversation_id: 3, message_id: 41 })?.messageId === 41);
check('chatPush: рядкові id → null', chatPush({ type: 'message', conversation_id: '3', message_id: '40' }) === null);
check('chatPush: task → null', chatPush({ type: 'task', conversation_id: 3, message_id: 40 }) === null);
const shown = [
  { id: 'a', data: { type: 'message', conversation_id: 3, message_id: 39 } },
  { id: 'b', data: { type: 'message_mention', conversation_id: 3, message_id: 40 } },
  { id: 'c', data: { type: 'message', conversation_id: 3, message_id: 41 } },
  { id: 'd', data: { type: 'message', conversation_id: 4, message_id: 10 } },
  { id: 'e', data: { type: 'read', conversation_id: 3, up_to_message_id: 40 } },
  { id: 'f', data: null },
];
check('toDismiss: межа ≤, інша розмова й тихий — не чіпати', toDismiss(shown, 3, 40).join() === 'a,b');
const left = shown.filter((p) => !['a', 'b'].includes(p.id));
check('toDismiss: повтор на вже прибраному → []', toDismiss(left, 3, 40).length === 0);
check('toDismiss: повтор — той самий результат', toDismiss(shown, 3, 40).join() === 'a,b');
check('staleIds', staleIds(shown, new Map([[3, 39], [4, 10]])).join() === 'a,d');
check('staleIds: розмови немає в мапі — не чіпати', staleIds(shown, new Map([[4, 9]])).length === 0);

// MM-7f2 (Л10): taskReadPush — дані фонової задачі.
const RD = { conversationId: 5, upTo: 9 };
const same = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b);
check('task: Android dataString', same(taskReadPush({ notification: null, data: { dataString: '{"type":"read","conversation_id":5,"up_to_message_id":9}' } }), RD));
check('task: iOS полями data', same(taskReadPush({ notification: null, data: { type: 'read', conversation_id: 5, up_to_message_id: 9 } }), RD));
check('task: iOS у data.body', same(taskReadPush({ notification: null, data: { body: { type: 'read', conversation_id: 5, up_to_message_id: 9 } } }), RD));
check('task: сам payload', same(taskReadPush({ type: 'read', conversation_id: 5, up_to_message_id: 9 }), RD));
let threw = false;
let bad: unknown = 'x';
try { bad = taskReadPush({ data: { dataString: '{' } }); } catch { threw = true; }
check('task: кривий dataString → null без винятку', !threw && bad === null);
check('task: кривий dataString, але поля data — з полів', same(taskReadPush({ data: { dataString: '{', type: 'read', conversation_id: 5, up_to_message_id: 9 } }), RD));
check('task: type message → null', taskReadPush({ data: { dataString: '{"type":"message","conversation_id":5,"message_id":9}' } }) === null);
check('task: actionIdentifier → null', taskReadPush({ actionIdentifier: 'expo.modules.notifications.actions.DEFAULT',
  notification: { request: { content: { data: { type: 'read', conversation_id: 5, up_to_message_id: 9 } } } },
  data: { type: 'read', conversation_id: 5, up_to_message_id: 9 } }) === null);
check('task: null → null', taskReadPush(null) === null);
check('task: undefined → null', taskReadPush(undefined) === null);
check('task: рядок → null', taskReadPush('read') === null);
check('task: без id → null', taskReadPush({ data: { dataString: '{"type":"read"}' } }) === null);

// MM-7g2 (Л3): hideForOpenChat — пуш про повідомлення відкритої розмови не показується.
const pm = { type: 'message', conversation_id: 5, message_id: 9 };
check('hide: та сама розмова → true', hideForOpenChat(pm, 5) === true);
check('hide: згадка в тій самій → true', hideForOpenChat({ ...pm, type: 'message_mention' }, 5) === true);
check('hide: інша розмова → false', hideForOpenChat(pm, 6) === false);
check('hide: openId null → false', hideForOpenChat(pm, null) === false);
check('hide: read з тим самим conversation_id → false', hideForOpenChat({ ...pm, type: 'read' }, 5) === false);
check('hide: task з тим самим conversation_id → false', hideForOpenChat({ ...pm, type: 'task' }, 5) === false);
check('hide: notification з тим самим conversation_id → false', hideForOpenChat({ ...pm, type: 'notification' }, 5) === false);
check('hide: кривий data → false', [null, undefined, 'x', 5, [], { type: 'message' }, { type: 'message', conversation_id: '5', message_id: 9 }]
  .every((d) => hideForOpenChat(d, 5) === false));

// MM-8a (Л2, Л11): тихий «розібрано» (§5.12.9) і тап по пушу (§5.12.6).
const ar = { type: 'attention_read', attention_item_ids: [7, 8] };
check('8a: isSilentPush attention_read — так', isSilentPush(ar) === true);
check('8a: isSilentPush notification — ні', isSilentPush({ type: 'notification' }) === false);
check('8a: pushRoute attention_read → null', pushRoute(ar) === null);
check('8a: attentionReadPush числа → рядки', JSON.stringify(attentionReadPush(ar)) === '["7","8"]');
check("8a: attentionReadPush [1,'x',-2,3] → ['1','3']", JSON.stringify(attentionReadPush({ type: 'attention_read', attention_item_ids: [1, 'x', -2, 3] })) === '["1","3"]');
check('8a: attentionReadPush 1.5 і 0 — пропуск', JSON.stringify(attentionReadPush({ type: 'attention_read', attention_item_ids: [1.5, 0, 4] })) === '["4"]');
check('8a: attentionReadPush не той тип → null', attentionReadPush({ type: 'read', attention_item_ids: [1] }) === null);
check('8a: attentionReadPush порожньо → null', attentionReadPush({ type: 'attention_read', attention_item_ids: [] }) === null);
check('8a: attentionReadPush без масиву → null', attentionReadPush({ type: 'attention_read', attention_item_ids: 5 }) === null);
check('8a: attentionReadPush кривий data → null', [null, undefined, 'x', 5, []].every((d) => attentionReadPush(d) === null));
check('8a: taskAttentionRead Android dataString', JSON.stringify(taskAttentionRead({ data: { dataString: JSON.stringify(ar) } })) === '["7","8"]');
check('8a: taskAttentionRead iOS body', JSON.stringify(taskAttentionRead({ data: { body: ar } })) === '["7","8"]');
check('8a: taskAttentionRead iOS data', JSON.stringify(taskAttentionRead({ data: ar })) === '["7","8"]');
check('8a: taskAttentionRead кривий рядок → null', taskAttentionRead({ data: { dataString: '{кривий' } }) === null);
check('8a: taskAttentionRead тап → null', taskAttentionRead({ actionIdentifier: 'x', data: ar }) === null);
let threw8a = false;
try { for (const v of [null, undefined, 5, 'x', { data: null }, { data: { dataString: 5 } }]) taskAttentionRead(v); } catch { threw8a = true; }
check('8a: taskAttentionRead не кидає', threw8a === false);
check('8a: taskReadPush і далі працює', JSON.stringify(taskReadPush({ data: { dataString: JSON.stringify({ type: 'read', conversation_id: 1, up_to_message_id: 2 }) } })) === '{"conversationId":1,"upTo":2}');
const shown8a = [
  { id: 'a', data: { type: 'notification', attention_item_id: 7 } },
  { id: 'b', data: { type: 'task', attention_item_id: '8' } },
  { id: 'c', data: { type: 'notification', attention_item_id: 9 } },
  { id: 'd', data: { type: 'message', conversation_id: 7, message_id: 7 } },
  { id: 'e', data: null },
];
check('8a: attentionDismiss число і рядок; чужі — ні', JSON.stringify(attentionDismiss(shown8a, ['7', '8'])) === '["a","b"]');
check('8a: attentionDismiss порожній список → []', attentionDismiss(shown8a, []).length === 0);
check('8a: pushTap notification зі згадкою',
  JSON.stringify(pushTap({ type: 'notification', notification_id: 5, url: '/mediora/?n=5&e=message_mention&sid=12&mid=9' })) === '{"readId":"5","route":"/chat/12"}');
check('8a: pushTap notification без згадки → /notifications',
  JSON.stringify(pushTap({ type: 'notification', notification_id: 5, url: '/mediora/?n=5&e=task_assigned&sid=12' })) === '{"readId":"5","route":"/notifications"}');
check('8a: pushTap notification sid не число → /notifications',
  pushTap({ type: 'notification', url: '/mediora/?e=message_mention&sid=x' }).route === '/notifications');
check('8a/9b: pushTap task з notification_id', JSON.stringify(pushTap({ type: 'task', notification_id: 6, work_item_id: 3 })) === '{"readId":"6","route":"/task/3"}');
check('8a: pushTap message без notification_id', JSON.stringify(pushTap({ type: 'message', conversation_id: 4, message_id: 1 })) === '{"readId":null,"route":"/chat/4"}');
check('8a: pushTap attention_read → обидва null', JSON.stringify(pushTap(ar)) === '{"readId":null,"route":null}');
check('8a: pushTap read → обидва null', JSON.stringify(pushTap({ type: 'read', notification_id: 5 })) === '{"readId":null,"route":null}');
check("8a: pushTap notification_id '5' рядком → readId null", pushTap({ type: 'notification', notification_id: '5' }).readId === null);
check('8a: pushTap null → обидва null', JSON.stringify(pushTap(null)) === '{"readId":null,"route":null}');

// MM-9b (Л9): пуш task — картка work_item_id; без цілого id — вкладка.
check('9b: task з work_item_id 5 → /task/5', pushRoute({ type: 'task', work_item_id: 5 }) === '/task/5');
check('9b: task без work_item_id → /tasks', pushRoute({ type: 'task', notification_id: 7 }) === '/tasks');
check('9b: task з work_item_id "5" (рядок) → /tasks', pushRoute({ type: 'task', work_item_id: '5' }) === '/tasks');
check('9b: task з work_item_id 0 / -1 / 1.5 → /tasks', [0, -1, 1.5].every((v) => pushRoute({ type: 'task', work_item_id: v }) === '/tasks'));
check('9b: task — readId як був', pushTap({ type: 'task', notification_id: 9, work_item_id: 5 }).readId === '9'
  && pushTap({ type: 'task', work_item_id: 5 }).readId === null);

// MM-9c (Л12): пуш про повідомлення обговорення — на це повідомлення; відкрите обговорення пушу не показує.
check('9c: task work_item_id 5 + message_id 9 → /task-chat/5?m=9', pushRoute({ type: 'task', work_item_id: 5, message_id: 9 }) === '/task-chat/5?m=9');
check('9c: task лише work_item_id 5 → /task/5', pushRoute({ type: 'task', work_item_id: 5 }) === '/task/5');
check('9c: task message_id не ціле → картка', pushRoute({ type: 'task', work_item_id: 5, message_id: '9' }) === '/task/5');
check('9c: pushTap task з повідомленням і notification_id', JSON.stringify(pushTap({ type: 'task', notification_id: 6, work_item_id: 5, message_id: 9 })) === '{"readId":"6","route":"/task-chat/5?m=9"}');
check('9c: hideForOpenTask — те саме завдання → true', hideForOpenTask({ type: 'task', work_item_id: 5, message_id: 9 }, '5') === true);
check('9c: hideForOpenTask — інше завдання → false', hideForOpenTask({ type: 'task', work_item_id: 6, message_id: 9 }, '5') === false);
check('9c: hideForOpenTask — без message_id → false', hideForOpenTask({ type: 'task', work_item_id: 5 }, '5') === false);
check('9c: hideForOpenTask — нічого не відкрито → false', hideForOpenTask({ type: 'task', work_item_id: 5, message_id: 9 }, null) === false);
check('9c: hideForOpenTask — не task → false', hideForOpenTask({ type: 'message', work_item_id: 5, message_id: 9, conversation_id: 5 }, '5') === false);

console.log(`${pass} PASS / ${fail} FAIL`);
if (fail) (globalThis as unknown as { process: { exitCode: number } }).process.exitCode = 1;
