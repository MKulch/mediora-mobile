// MM-7h (Л2): плитка типу файлу — колір за видом (fileColors), мітка (PDF, DOC, XLS…) чи піктограма (аудіо, відео,
// зображення). Читачу екрана тип говорить мітка рядка, тож плитка прихована.
import Ionicons from '@expo/vector-icons/Ionicons';
import { View } from 'react-native';

import type { FileKind } from '../messenger/richText';
import { useTheme } from '../theme/ThemeProvider';
import { fileColors } from '../theme/tokens';
import { AppText } from '../ui/AppText';

const ICONS: Partial<Record<FileKind, 'musical-notes' | 'videocam' | 'image'>> = {
  audio: 'musical-notes', video: 'videocam', image: 'image',
};

export function FileBadge({ kind, label, size = 36 }: { kind: FileKind; label: string; size?: number }) {
  const theme = useTheme();
  const c = theme.colors;
  return (
    <View
      style={{
        width: size, height: size, borderRadius: theme.radius.sm, backgroundColor: fileColors[kind],
        alignItems: 'center', justifyContent: 'center',
      }}
      accessible={false}
      accessibilityElementsHidden
      importantForAccessibility="no-hide-descendants"
    >
      {label ? (
        <AppText variant="caption" color="onAccent" numberOfLines={1}>{label}</AppText>
      ) : (
        <Ionicons name={ICONS[kind] ?? 'document-text'} size={Math.round(size / 2)} color={c.onAccent} />
      )}
    </View>
  );
}
