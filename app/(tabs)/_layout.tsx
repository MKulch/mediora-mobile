// MM-5c (Л5): вкладки на JS (expo-router/js-tabs). «Назад» Android: з інших вкладок — на «Чати», з «Чатів» — вихід.
import Ionicons from '@expo/vector-icons/Ionicons';
import { Tabs } from 'expo-router/js-tabs';
import type { ComponentProps } from 'react';

import { badgeText } from '../../src/messenger/messengerCore';
import { useMessenger } from '../../src/messenger/MessengerProvider';
import { useTheme } from '../../src/theme/ThemeProvider';

type IconName = ComponentProps<typeof Ionicons>['name'];

const TABS: { name: string; title: string; icon: IconName; iconFocused: IconName }[] = [
  { name: 'index', title: 'Чати', icon: 'chatbubbles-outline', iconFocused: 'chatbubbles' },
  { name: 'notifications', title: 'Сповіщення', icon: 'notifications-outline', iconFocused: 'notifications' },
  { name: 'tasks', title: 'Мої завдання', icon: 'checkbox-outline', iconFocused: 'checkbox' },
];

export default function TabsLayout() {
  const theme = useTheme();
  const c = theme.colors;
  const { unread } = useMessenger();
  const font = theme.fontsLoaded ? { fontFamily: theme.type.caption.fontFamily } : null;
  // MM-7a (Л6): значок непрочитаних розмов — лише на «Чатах».
  const chats = {
    tabBarBadge: badgeText(unread),
    tabBarBadgeStyle: { backgroundColor: c.badge, color: c.onBadge, ...font },
    tabBarAccessibilityLabel: unread > 0 ? `Чати, непрочитаних розмов: ${unread}` : 'Чати',
  };
  return (
    <Tabs
      backBehavior="firstRoute"
      screenOptions={{
        headerShown: false,
        tabBarActiveTintColor: c.accentText,
        tabBarInactiveTintColor: c.textMuted,
        tabBarStyle: { backgroundColor: c.surface, borderTopColor: c.border },
        tabBarLabelStyle: { fontSize: 12, lineHeight: 16, ...(theme.fontsLoaded ? { fontFamily: theme.type.caption.fontFamily } : null) },
        tabBarHideOnKeyboard: true,
        sceneStyle: { backgroundColor: c.bg },
      }}
    >
      {TABS.map((t) => (
        <Tabs.Screen
          key={t.name}
          name={t.name}
          options={{
            title: t.title,
            tabBarLabel: t.title,
            tabBarAccessibilityLabel: t.title,
            tabBarIcon: ({ focused }) => (
              <Ionicons name={focused ? t.iconFocused : t.icon} size={24} color={focused ? c.accentText : c.textMuted} />
            ),
            ...(t.name === 'index' ? chats : null),
          }}
        />
      ))}
    </Tabs>
  );
}
