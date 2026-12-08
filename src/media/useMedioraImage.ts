// MM-7c (Л4): фото з Медіори — адреса й заголовки для `Image`. Токен береться раз на вхід через
// session.authed і живе лише в пам'яті (правило 401); вихід — заголовків немає.
import Constants from 'expo-constants';
import { useEffect, useMemo, useState } from 'react';
import { Platform } from 'react-native';

import { appPlatform } from '../api/headers';
import { apiBaseUrl } from '../api/http';
import { useSession } from '../auth/SessionProvider';
import { authHeaders, imageSource, type ImageSource } from './imageSource';

function useAuthHeaders(): Record<string, string> | null {
  const { state, session } = useSession();
  const signedIn = state.kind === 'signedIn';
  const [auth, setAuth] = useState<Record<string, string> | null>(null);

  useEffect(() => {
    if (!signedIn) {
      setAuth(null);
      return;
    }
    let live = true;
    const platform = appPlatform(Platform.OS);
    if (!platform) return;
    const version = Constants.expoConfig?.version ?? '0.0.0';
    session.authed((t) => Promise.resolve(t)).then(
      (t) => { if (live) setAuth(authHeaders(t, version, platform)); },
      () => { if (live) setAuth(null); },
    );
    return () => { live = false; };
  }, [signedIn, session]);

  return auth;
}

export function useMedioraImage(url: string | null | undefined): ImageSource | null {
  const auth = useAuthHeaders();
  return useMemo(() => imageSource(url, apiBaseUrl(), auth), [url, auth]);
}
