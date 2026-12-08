// MM-5c (Л3, Л6): вкладка «Сповіщення» — порожній стан.
import { TabPlaceholder } from '../../src/screens/TabPlaceholder';

export default function Notifications() {
  return (
    <TabPlaceholder
      title="Сповіщення"
      icon="notifications"
      text="Згадки, нові завдання й нагадування — ті самі, що в дзвіночку Медіори."
    />
  );
}
