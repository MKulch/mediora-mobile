// MM-7f2 (Л8): тихий «прочитано» (§5.11.7) у фоні чи в закритому застосунку — фонова задача сповіщень.
// Модуль вантажиться першим (index.ts → тут → expo-router/entry), інакше в закритому застосунку задача не знайдеться.
// Задача лише прибирає сповіщення розмови зі шторки: без мережі, без токена, без журналу; на передньому плані —
// наявний слухач у PushProvider (повтор безпечний — dismissChat ідемпотентний).
import * as Notifications from 'expo-notifications';
import * as TaskManager from 'expo-task-manager';

import { taskReadPush } from './pushCore';
import { PUSH_AVAILABLE, dismissChat } from './tray';

export const READ_TASK = 'mediora-read-push';

TaskManager.defineTask(READ_TASK, async ({ data }) => {
  try {
    const r = taskReadPush(data);
    if (r) await dismissChat(r.conversationId, r.upTo);
  } catch { /* тихо */ }
  return Notifications.BackgroundNotificationTaskResult.NoData;
});

if (PUSH_AVAILABLE) Notifications.registerTaskAsync(READ_TASK).catch(() => {});
