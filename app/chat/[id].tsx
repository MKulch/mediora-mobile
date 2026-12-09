// MM-7b (Л7а): маршрут розмови `/chat/<id>` — тонка обгортка над ChatScreen; id не ціле додатне → «Розмова недоступна.».
// MM-7h3 (Л8): `?m=<повідомлення>` — відкрити на цьому повідомленні (focusId); не ціле додатне → null.
import { useLocalSearchParams } from 'expo-router';

import { ChatScreen } from '../../src/screens/ChatScreen';

const posInt = (v: unknown) => {
  const n = typeof v === 'string' && /^\d+$/.test(v) ? Number(v) : NaN;
  return Number.isSafeInteger(n) && n > 0 ? n : null;
};

export default function Chat() {
  const { id, m } = useLocalSearchParams<{ id: string; m?: string }>();
  const focusId = posInt(m);
  return <ChatScreen id={posInt(id)} focusId={focusId} />;
}
