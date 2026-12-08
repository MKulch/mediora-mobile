// MM-5c (Л3): маршрут входу — тонка обгортка над LoginScreen.
import Constants from 'expo-constants';

import { useSession } from '../src/auth/SessionProvider';
import { LoginScreen } from '../src/screens/LoginScreen';

export default function Login() {
  const { state, session, signInWithGoogle } = useSession();
  return (
    <LoginScreen
      sessionEnded={state.kind === 'signedOut' && state.reason === 'session_ended'}
      version={Constants.expoConfig?.version ?? '0.0.0'}
      onLogin={(email, password) => session.login(email, password)}
      onGoogle={signInWithGoogle}
    />
  );
}
