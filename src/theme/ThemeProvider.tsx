import { StatusBar } from 'expo-status-bar';
import * as SystemUI from 'expo-system-ui';
import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from 'react';
import { Appearance, useColorScheme } from 'react-native';

import { savePreference } from './preference';
import { colors, radius, resolveScheme, space, type, type Palette, type Scheme, type SchemePreference } from './tokens';

export type Theme = {
  scheme: Scheme;
  colors: Palette;
  type: typeof type;
  space: typeof space;
  radius: typeof radius;
  preference: SchemePreference;
  setPreference: (p: SchemePreference) => void;
  // Inter завантажено; ні — AppText бере системний шрифт з fontWeight.
  fontsLoaded: boolean;
};

const ThemeContext = createContext<Theme | null>(null);

// Нативні елементи (Alert, клавіатура) і useColorScheme ідуть за вибраною темою; 'unspecified' — назад до системи.
function applyNative(p: SchemePreference): void {
  Appearance.setColorScheme(p === 'system' ? 'unspecified' : p);
}

// MM-5d (Л3): тема на вибір — початкове значення з телефона (корінь), далі власний стан і збереження.
export function ThemeProvider({ initialPreference = 'system', fontsLoaded, children }: {
  initialPreference?: SchemePreference;
  fontsLoaded: boolean;
  children: ReactNode;
}) {
  const [preference, setPreferenceState] = useState<SchemePreference>(initialPreference);
  const system = useColorScheme();
  const scheme = resolveScheme(preference, system === 'dark' || system === 'light' ? system : null);

  useEffect(() => {
    if (initialPreference !== 'system') applyNative(initialPreference);
    // Лише при старті: далі перемикає setPreference.
  }, []);

  const setPreference = useCallback((p: SchemePreference) => {
    setPreferenceState(p);
    void savePreference(p);
    applyNative(p);
  }, []);

  const theme = useMemo<Theme>(
    () => ({ scheme, colors: colors[scheme], type, space, radius, preference, setPreference, fontsLoaded }),
    [scheme, preference, setPreference, fontsLoaded],
  );

  useEffect(() => {
    SystemUI.setBackgroundColorAsync(theme.colors.bg).catch(() => {});
  }, [theme.colors.bg]);

  return (
    <ThemeContext.Provider value={theme}>
      {children}
      <StatusBar style={scheme === 'dark' ? 'light' : 'dark'} />
    </ThemeContext.Provider>
  );
}

export function useTheme(): Theme {
  const theme = useContext(ThemeContext);
  if (!theme) throw new Error('useTheme поза ThemeProvider');
  return theme;
}
