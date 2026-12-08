// MM-5d (Л5): аватар — фото з Google колом, інакше ініціали на акценті. Декоративний: назву несе кнопка чи текст поруч.
import { useState } from 'react';
import { Image, View } from 'react-native';

import { useTheme } from '../theme/ThemeProvider';
import { AppText } from './AppText';
import { initials } from './initials';

type Props = {
  name: string;
  pictureUrl: string | null | undefined;
  size: number;
};

export function Avatar({ name, pictureUrl, size }: Props) {
  const theme = useTheme();
  const [broken, setBroken] = useState(false);
  const round = size / 2;

  if (pictureUrl && !broken) {
    return (
      <Image
        source={{ uri: pictureUrl }}
        accessible={false}
        accessibilityIgnoresInvertColors
        onError={() => setBroken(true)}
        style={{ width: size, height: size, borderRadius: round, backgroundColor: theme.colors.border }}
      />
    );
  }

  // Великий шрифт системи — коло росте за текстом (minWidth / minHeight), а не обрізає його.
  const fontSize = Math.round(size * 0.4);
  return (
    <View
      accessible={false}
      importantForAccessibility="no-hide-descendants"
      style={{
        minWidth: size,
        minHeight: size,
        borderRadius: round,
        paddingHorizontal: theme.space.xs,
        backgroundColor: theme.colors.accent,
        alignItems: 'center',
        justifyContent: 'center',
      }}
    >
      <AppText variant="label" color="onAccent" style={{ fontSize, lineHeight: Math.round(fontSize * 1.25) }}>
        {initials(name)}
      </AppText>
    </View>
  );
}
