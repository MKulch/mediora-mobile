import { Text, type TextProps } from 'react-native';

import { useTheme } from '../theme/ThemeProvider';
import type { ColorName, TypeVariant } from '../theme/tokens';

export type AppTextProps = TextProps & { variant?: TypeVariant; color?: ColorName };

// MM-5a (Л8): текст за шкалою. З Inter — лише fontFamily (fontWeight разом з Inter ламає накреслення на Android);
// без Inter — системний шрифт з fontWeight. Масштаб тексту системи не обмежуємо.
export function AppText({ variant = 'body', color = 'text', style, ...rest }: AppTextProps) {
  const theme = useTheme();
  const t = theme.type[variant];
  const font = theme.fontsLoaded ? { fontFamily: t.fontFamily } : { fontWeight: t.fontWeight };
  return (
    <Text
      {...rest}
      style={[{ fontSize: t.fontSize, lineHeight: t.lineHeight, color: theme.colors[color] }, font, style]}
    />
  );
}
