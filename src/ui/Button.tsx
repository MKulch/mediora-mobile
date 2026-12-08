import { ActivityIndicator, Image, Pressable, StyleSheet, Text, View } from 'react-native';

import { useTheme } from '../theme/ThemeProvider';
import { minTouch, type ColorName } from '../theme/tokens';
import { AppText } from './AppText';

export type ButtonVariant = 'primary' | 'secondary' | 'google' | 'destructive';

const VARIANTS: Record<ButtonVariant, { bg: ColorName; pressedBg: ColorName; border?: ColorName; text: ColorName }> = {
  primary: { bg: 'accent', pressedBg: 'accentPressed', text: 'onAccent' },
  secondary: { bg: 'surface', pressedBg: 'bubbleOther', border: 'fieldBorder', text: 'accentText' },
  google: { bg: 'googleBg', pressedBg: 'googleBg', border: 'googleBorder', text: 'googleText' },
  destructive: { bg: 'surface', pressedBg: 'bubbleOther', border: 'fieldBorder', text: 'danger' },
};

// MM-5a (Л8): кнопка ≥ 48, підпис переноситься; busy — спінер поруч підпису й кнопка неактивна.
export function Button({ label, onPress, variant = 'primary', disabled = false, busy = false }: {
  label: string;
  onPress: () => void;
  variant?: ButtonVariant;
  disabled?: boolean;
  busy?: boolean;
}) {
  const theme = useTheme();
  const v = VARIANTS[variant];
  const inactive = disabled || busy;
  const fg = theme.colors[v.text];
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityState={{ disabled: inactive, busy }}
      disabled={inactive}
      onPress={onPress}
      android_ripple={{ color: variant === 'primary' ? 'rgba(255,255,255,0.24)' : 'rgba(127,127,127,0.2)' }}
      style={({ pressed }) => [
        styles.base,
        {
          borderRadius: theme.radius.md,
          paddingHorizontal: theme.space.lg,
          paddingVertical: theme.space.md,
          backgroundColor: theme.colors[pressed ? v.pressedBg : v.bg],
        },
        v.border ? { borderWidth: 1, borderColor: theme.colors[v.border] } : null,
        pressed && variant === 'google' ? styles.pressedDim : null,
        inactive && !busy ? styles.disabled : null,
      ]}
    >
      <View style={[styles.row, { gap: theme.space.sm }]}>
        {busy ? <ActivityIndicator color={fg} /> : null}
        {variant === 'google' && !busy ? (
          <Image source={require('../../assets/brand/google-g.png')} style={styles.googleG} accessibilityIgnoresInvertColors />
        ) : null}
        {variant === 'google' ? (
          // Правила бренду Google: підпис — системним шрифтом накреслення 500.
          <Text style={[styles.label, styles.googleLabel, { fontSize: theme.type.label.fontSize, lineHeight: theme.type.label.lineHeight, color: fg }]}>
            {label}
          </Text>
        ) : (
          <AppText variant="label" color={v.text} style={styles.label}>{label}</AppText>
        )}
      </View>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  base: { minHeight: minTouch, justifyContent: 'center', overflow: 'hidden' },
  row: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center' },
  label: { flexShrink: 1, textAlign: 'center' },
  googleLabel: { fontWeight: '500' },
  googleG: { width: 20, height: 20 },
  pressedDim: { opacity: 0.85 },
  disabled: { opacity: 0.5 },
});
