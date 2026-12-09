// MM-7h3 (Л6): маршрут пошуку повідомлень `/search` (усі розмови) і `/search?c=<id>` (одна розмова).
// MM-7h4 (Л14): зовнішньому пошук закрито (§5.14.3) — назад на головну, SearchScreen не монтується.
import { Redirect, useLocalSearchParams } from 'expo-router';

import { isExternal } from '../src/auth/session';
import { useSession } from '../src/auth/SessionProvider';
import { SearchScreen } from '../src/screens/SearchScreen';

export default function Search() {
  const { state } = useSession();
  const { c } = useLocalSearchParams<{ c?: string }>();
  if (state.kind === 'signedIn' && isExternal(state.user)) return <Redirect href="/" />;
  const raw = typeof c === 'string' ? c : '';
  const n = /^\d+$/.test(raw) ? Number(raw) : NaN;
  return <SearchScreen conversationId={Number.isSafeInteger(n) && n > 0 ? n : null} />;
}
