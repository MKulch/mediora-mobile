// MM-7h3 (Л6): маршрут пошуку повідомлень `/search` (усі розмови) і `/search?c=<id>` (одна розмова).
// MM-7h9 (Л5): зовнішньому пошук відкрито (§5.14.7) — без переадресації; c — лише з відкритої розмови.
import { useLocalSearchParams } from 'expo-router';

import { SearchScreen } from '../src/screens/SearchScreen';

export default function Search() {
  const { c } = useLocalSearchParams<{ c?: string }>();
  const raw = typeof c === 'string' ? c : '';
  const n = /^\d+$/.test(raw) ? Number(raw) : NaN;
  return <SearchScreen conversationId={Number.isSafeInteger(n) && n > 0 ? n : null} />;
}
