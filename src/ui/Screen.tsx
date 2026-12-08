import type { ReactNode } from 'react';
import { KeyboardAvoidingView, ScrollView, StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { useTheme } from '../theme/ThemeProvider';

// MM-5a (Л8): екран — фон bg і відступи безпечних зон; scroll — прокрутка, keyboard — зсув над клавіатурою.
// Android теж 'padding': з edge-to-edge (SDK 58) система не стискає вікно під клавіатуру.
// MM-5c: insets — які безпечні зони бере екран (верх віддає заголовок стека, низ — панель вкладок).
export function Screen({ children, scroll = false, keyboard = false, centered = false, insets: edges = 'all' }: {
  children: ReactNode;
  scroll?: boolean;
  keyboard?: boolean;
  centered?: boolean;
  insets?: 'all' | 'top' | 'bottom';
}) {
  const theme = useTheme();
  const insets = useSafeAreaInsets();
  const top = edges !== 'bottom' ? insets.top : 0;
  const bottom = edges !== 'top' ? insets.bottom : 0;
  const pad = {
    paddingTop: top + theme.space.lg,
    paddingBottom: bottom + theme.space.lg,
    paddingLeft: insets.left + theme.space.lg,
    paddingRight: insets.right + theme.space.lg,
  };
  const layout = centered ? styles.centered : null;

  const body = scroll ? (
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
    <View style={[styles.fill, { backgroundColor: theme.colors.bg }]}>
      {keyboard ? (
        <KeyboardAvoidingView style={styles.fill} behavior="padding">{body}</KeyboardAvoidingView>
      ) : body}
    </View>
  );
}

const styles = StyleSheet.create({
  fill: { flex: 1 },
  centered: { alignItems: 'center', justifyContent: 'center' },
});
