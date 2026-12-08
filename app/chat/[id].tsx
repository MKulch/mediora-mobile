// MM-7b (Л7а): маршрут розмови `/chat/<id>` — тонка обгортка над ChatScreen; id не ціле додатне → «Розмова недоступна.».
import { useLocalSearchParams } from 'expo-router';

import { ChatScreen } from '../../src/screens/ChatScreen';

export default function Chat() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const raw = typeof id === 'string' ? id : '';
  const n = /^\d+$/.test(raw) ? Number(raw) : NaN;
  return <ChatScreen id={Number.isSafeInteger(n) && n > 0 ? n : null} />;
}
