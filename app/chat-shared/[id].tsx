// MM-7h5 (Л8): «Медіа й файли» розмови `/chat-shared/<id>?k=media|files|links` — тонка обгортка над SharedScreen.
import { useLocalSearchParams } from 'expo-router';

import type { SharedKind } from '../../src/messenger/sharedCore';
import { SharedScreen } from '../../src/screens/SharedScreen';

const KINDS: readonly string[] = ['media', 'files', 'links'];

export default function ChatShared() {
  const { id, k } = useLocalSearchParams<{ id: string; k?: string }>();
  const raw = typeof id === 'string' ? id : '';
  const n = /^\d+$/.test(raw) ? Number(raw) : NaN;
  const initial = (typeof k === 'string' && KINDS.includes(k) ? k : 'media') as SharedKind;
  return <SharedScreen conversationId={Number.isSafeInteger(n) && n > 0 ? n : null} initial={initial} />;
}
