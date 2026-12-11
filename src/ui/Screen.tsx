import type { ReactNode } from 'react';
import { ScrollView, StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { useTheme } from '../theme/ThemeProvider';
import type { ColorName } from '../theme/tokens';
import { KeyboardScroll } from './KeyboardScroll';
import { useKeyboardInset } from './useKeyboardInset';

// MM-5a (Л8): екран — фон і відступи безпечних зон; scroll — прокрутка, keyboard — зсув над клавіатурою.
// MM-7c2 (Л2): keyboard — нижній відступ = висота клавіатури (обгортка RN «avoiding view» на Android edge-to-edge
// відступу не давала: система не стискає вікно, а рамку вона міряє відносно батька під заголовком стека).
// MM-5c: insets — які безпечні зони бере екран (верх віддає заголовок стека, низ — панель вкладок).
// MM-9h (Л8): scroll + keyboard — KeyboardScroll (відступ клавіатури й прокрутка до поля — там; тут без подвоєння);
// keyboard без scroll (ChatScreen) — як було.
export function Screen({ children, scroll = false, keyboard = false, centered = false, insets: edges = 'all', background = 'bg' }: {
  children: ReactNode;
  scroll?: boolean;
  keyboard?: boolean;
  centered?: boolean;
  insets?: 'all' | 'top' | 'bottom';
  background?: ColorName;
}) {
  const theme = useTheme();
  const insets = useSafeAreaInsets();
  const kbScroll = scroll && keyboard;
  const kb = useKeyboardInset(keyboard && !kbScroll);
  const top = edges !== 'bottom' ? insets.top : 0;
  const bottom = edges !== 'top' ? insets.bottom : 0;
  const pad = {
    paddingTop: top + theme.space.lg,
    paddingBottom: kb > 0 ? kb + theme.space.sm : bottom + theme.space.lg,
    paddingLeft: insets.left + theme.space.lg,
    paddingRight: insets.right + theme.space.lg,
  };
  const layout = centered ? styles.centered : null;

  const body = kbScroll ? (
    <KeyboardScroll
      style={styles.fill}
      contentContainerStyle={[{ flexGrow: 1 }, pad, layout]}
    >
      {children}
    </KeyboardScroll>
  ) : scroll ? (
    <ScrollView
      style={styles.fill}
      contentContainerStyle={[{ flexGrow: 1 }, pad, layout]}
      keyboardShouldPersistTaps="handled"
    >
      {children}
    </ScrollView>
  ) : (
    <View style={[styles.fill, pad, layout]}>{children}</View>
  );

  return (
    <View style={[styles.fill, { backgroundColor: theme.colors[background] }]}>{body}</View>
  );
}

const styles = StyleSheet.create({
  fill: { flex: 1 },
  centered: { alignItems: 'center', justifyContent: 'center' },
});
