// MM-9c (Л8): адреса файлу повідомлення для бульбашки й перегляду. За замовчуванням — загальний маршрут розмови
// (attachmentPath); обговорення завдання для не учасника підставляє маршрут завдання (загальний пускає лише учасника).
// Bearer — як був: адресу далі бере useMedioraImage (лише Медіорі).
import { createContext, useContext, type ReactNode } from 'react';

import { attachmentPath } from '../messenger/richText';

export type AttachmentPathFn = (id: number, inline: boolean) => string;

const AttachmentPathContext = createContext<AttachmentPathFn>(attachmentPath);

export function AttachmentPathProvider({ path, children }: { path: AttachmentPathFn; children: ReactNode }) {
  return <AttachmentPathContext.Provider value={path}>{children}</AttachmentPathContext.Provider>;
}

export function useAttachmentPath(): AttachmentPathFn {
  return useContext(AttachmentPathContext);
}
