// MM-9e (Л9): маршрут «Історії» завдання `/task-history/<id>` — тонка обгортка над TaskHistoryScreen;
// id не рядок цифр → «Завдання недоступне.».
import { useLocalSearchParams } from 'expo-router';

import { TaskHistoryScreen } from '../../src/screens/TaskHistoryScreen';

export default function TaskHistory() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const raw = typeof id === 'string' ? id : '';
  return <TaskHistoryScreen id={/^[1-9][0-9]{0,15}$/.test(raw) ? raw : null} />;
}
