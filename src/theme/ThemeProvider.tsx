import { StatusBar } from 'expo-status-bar';
import * as SystemUI from 'expo-system-ui';
import { createContext, useContext, useEffect, useMemo, type ReactNode } from 'react';
import { useColorScheme } from 'react-native';

import { colors, radius, resolveScheme, space, type, type Palette, type Scheme, type SchemePreference } from './tokens';

export type Theme = {
  scheme: Scheme;
  colors: Palette;
  type: typeof type;
  space: typeof space;
  radius: typeof radius;
  preference: SchemePreference;
  // Inter завантажено; ні — AppText бере системний шрифт з fontWeight.
  fontsLoaded: boolean;
};

const ThemeContext = createContext<Theme | null>(null);

// MM-5a (Л6): схема — за системою через resolveScheme; preference у MM-5a завжди 'system' (перемикач — MM-5c).
export function ThemeProvider({ preference = 'system', fontsLoaded, children }: {
  preference?: SchemePreference;
  fontsLoaded: boolean;
  children: ReactNode;
}) {
  const system = useColorScheme();
  const scheme = resolveScheme(preference, system === 'dark' || system === 'light' ? system : null);
  const theme = useMemo<Theme>(
    () => ({ scheme, colors: colors[scheme], type, space, radius, preference, fontsLoaded }),
    [scheme, preference, fontsLoaded],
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
