// MM-9g (Л6): маршрут правки опису `/task-desc/<id>` — тонка обгортка над TaskDescScreen;
// id не рядок цифр → «Завдання недоступне.».
import { useLocalSearchParams } from 'expo-router';

import { TaskDescScreen } from '../../src/screens/TaskDescScreen';

export default function TaskDesc() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const raw = typeof id === 'string' ? id : '';
  return <TaskDescScreen id={/^[1-9][0-9]{0,15}$/.test(raw) ? raw : null} />;
}
