// MM-5c (Л3, Л7): маршрут профілю — тонка обгортка над ProfileScreen.
import Constants from 'expo-constants';

import { useSession } from '../src/auth/SessionProvider';
import { ProfileScreen } from '../src/screens/ProfileScreen';

export default function Profile() {
  const { state, session, devLine } = useSession();
  if (state.kind !== 'signedIn') return null;
  return (
    <ProfileScreen
      user={state.user}
      version={Constants.expoConfig?.version ?? '0.0.0'}
      devLine={devLine}
      onLogout={() => void session.logout()}
    />
  );
}
