// MM-9b (Л7): маршрут картки завдання `/task/<id>` — тонка обгортка над TaskScreen; id не рядок цифр → «Завдання недоступне.».
import { useLocalSearchParams } from 'expo-router';

import { TaskScreen } from '../../src/screens/TaskScreen';

export default function Task() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const raw = typeof id === 'string' ? id : '';
  return <TaskScreen id={/^[1-9][0-9]{0,15}$/.test(raw) ? raw : null} />;
}
