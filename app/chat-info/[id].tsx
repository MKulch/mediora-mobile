// MM-7h2 (Л8): маршрут «Про розмову» `/chat-info/<id>` — тонка обгортка над ChatInfoScreen; id не ціле додатне → «Розмова недоступна.».
import { useLocalSearchParams } from 'expo-router';

import { ChatInfoScreen } from '../../src/screens/ChatInfoScreen';

export default function ChatInfo() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const raw = typeof id === 'string' ? id : '';
  const n = /^\d+$/.test(raw) ? Number(raw) : NaN;
  return <ChatInfoScreen id={Number.isSafeInteger(n) && n > 0 ? n : null} />;
}
