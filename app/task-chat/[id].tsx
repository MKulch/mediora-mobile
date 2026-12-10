// MM-9c (Л10): маршрут обговорення завдання `/task-chat/<id>` — тонка обгортка над TaskChatScreen;
// id не рядок цифр → «Завдання недоступне.»; `?m=<повідомлення>` — відкрити на ньому (focusId), інакше null.
import { useLocalSearchParams } from 'expo-router';

import { TaskChatScreen } from '../../src/screens/TaskChatScreen';

const posInt = (v: unknown) => {
  const n = typeof v === 'string' && /^\d+$/.test(v) ? Number(v) : NaN;
  return Number.isSafeInteger(n) && n > 0 ? n : null;
};

export default function TaskChat() {
  const { id, m } = useLocalSearchParams<{ id: string; m?: string }>();
  const raw = typeof id === 'string' ? id : '';
  return <TaskChatScreen id={/^[1-9][0-9]{0,15}$/.test(raw) ? raw : null} focusId={posInt(m)} />;
}
