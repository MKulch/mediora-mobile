// MM-9f (Л8): маршрут нового завдання `/task-new` — тонка обгортка над TaskNewScreen. Параметри: parent, parentTitle
// (підзавдання), from, id, anchor (з повідомлення); id — лише рядок цифр, інакше «Завдання недоступне.» (ctxFromParams).
import { useLocalSearchParams } from 'expo-router';

import { TaskNewScreen } from '../src/screens/TaskNewScreen';
import { ctxFromParams } from '../src/tasks/taskCreate';

export default function TaskNew() {
  const params = useLocalSearchParams();
  return <TaskNewScreen ctx={ctxFromParams(params)} />;
}
