// MM-5c (Л5): вкладки на JS (expo-router/js-tabs). «Назад» Android: з інших вкладок — на «Чати», з «Чатів» — вихід.
import Ionicons from '@expo/vector-icons/Ionicons';
import { Tabs } from 'expo-router/js-tabs';
import type { ComponentProps } from 'react';

import { badgeText } from '../../src/messenger/messengerCore';
import { useMessenger } from '../../src/messenger/MessengerProvider';
import { useNotifications } from '../../src/notifications/NotificationsProvider';
import { useTasks } from '../../src/tasks/TasksProvider';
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
  const { badge } = useNotifications();
  const { unread: tasksUnread } = useTasks();
  const font = theme.fontsLoaded ? { fontFamily: theme.type.caption.fontFamily } : null;
  // MM-7a (Л6): значок непрочитаних розмов — лише на «Чатах».
  const chats = {
    tabBarBadge: badgeText(unread),
    tabBarBadgeStyle: { backgroundColor: c.badge, color: c.onBadge, ...font },
    tabBarAccessibilityLabel: unread > 0 ? `Чати, непрочитаних розмов: ${unread}` : 'Чати',
  };
  // MM-8a (Л7): значок «Сповіщень» — число (як у «Чатах») чи лише крапка, малим кружком без числа.
  const notes = {
    tabBarBadge: badge.count > 0 ? badgeText(badge.count) : badge.dot ? '' : undefined,
    tabBarBadgeStyle: badge.count > 0
      ? { backgroundColor: c.badge, color: c.onBadge, ...font }
      : { backgroundColor: c.badge, color: c.onBadge, minWidth: 10, height: 10, borderRadius: 5, top: 0, end: 0 },
    tabBarAccessibilityLabel: badge.count > 0 ? `Сповіщення, потрібна дія: ${badge.count}` : badge.dot ? 'Сповіщення, є нове' : 'Сповіщення',
  };
  // MM-9a (Л7): значок «Моїх завдань» — число відкритих завдань із сигналом «Для мене» (як «Чати»).
  const signals = tasksUnread ? tasksUnread.count : 0;
  const tasks = {
    tabBarBadge: badgeText(signals),
    tabBarBadgeStyle: { backgroundColor: c.badge, color: c.onBadge, ...font },
    tabBarAccessibilityLabel: signals > 0 ? `Мої завдання, з сигналом: ${signals}` : 'Мої завдання',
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
            ...(t.name === 'index' ? chats : t.name === 'notifications' ? notes : t.name === 'tasks' ? tasks : null),
          }}
        />
      ))}
    </Tabs>
  );
}
