// MM-6 Т1 (Л3, Л9): чисте ядро пушів. Запуск: node --experimental-strip-types tests/push.test.ts
import { bannerFor, chatPush, isExpoPushToken, isSilentPush, pushRoute, readPush, staleIds, toDismiss } from '../src/push/pushCore.ts';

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
check('task → /tasks', pushRoute({ type: 'task', url: '/mediora/work-items?wi=5' }) === '/tasks');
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

console.log(`${pass} PASS / ${fail} FAIL`);
if (fail) (globalThis as unknown as { process: { exitCode: number } }).process.exitCode = 1;
