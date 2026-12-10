// MM-9g (Л3): схема редактора опису — профіль `richTextExtensions` вебу Медіори.
// Джерело — Медіора `web/src/lib/richText/schema.js` (origin/main `ce54f2c1`), контракт — docs/mobile/MOBILE.md §5.13.20 (МП-Х7).
// Змінювати ЛИШЕ разом з рядком «діє з» у §5.13.20: склад вузлів, позначок, атрибутів і дефолтів = те, що перевіряє сервер.
// Лише Tiptap (без RN і DOM): той самий файл тестується в Node (tests/richEditor.test.ts) і йде в DOM-редактор.
// UI-розширення редактора (Placeholder, підказка згадки) — лише в DescEditor.tsx, поверх профілю.
import { Extension, type AnyExtension } from '@tiptap/core';
import Image from '@tiptap/extension-image';
import Mention from '@tiptap/extension-mention';
import { TableKit } from '@tiptap/extension-table';
import { BackgroundColor, Color, TextStyle } from '@tiptap/extension-text-style';
import StarterKit from '@tiptap/starter-kit';

import { isAllowedHref } from './docCore.ts';

export { isAllowedHref };

export const PALETTE: readonly string[] = ['gray', 'brown', 'orange', 'yellow', 'green', 'blue', 'purple', 'pink', 'red'];

export const CODE_LANGUAGES: readonly { id: string; label: string }[] = [
  { id: '1c', label: '1С' },
  { id: 'sql', label: 'SQL' },
  { id: 'json', label: 'JSON' },
  { id: 'xml', label: 'XML' },
  { id: 'html', label: 'HTML' },
  { id: 'javascript', label: 'JavaScript' },
  { id: 'powershell', label: 'PowerShell' },
  { id: 'css', label: 'CSS' },
];

export const BLOCK_ID_TYPES: readonly string[] = [
  'paragraph', 'heading', 'bulletList', 'orderedList', 'listItem', 'blockquote', 'codeBlock', 'horizontalRule',
  'image', 'table', 'tableRow', 'tableCell', 'tableHeader',
];

const paletteName = (v: string | null): string | null => (v !== null && PALETTE.includes(v) ? v : null);

// Картинка опису — лише вкладення цього завдання: attachmentId, alt, width (ціле 10–100). Атрибута src у схемі НЕМАЄ.
export const AttachmentImage = Image.extend({
  addAttributes() {
    return {
      attachmentId: {
        default: null,
        parseHTML: (el: HTMLElement) => el.getAttribute('data-attachment-id'),
        renderHTML: (a: Record<string, unknown>) => (a.attachmentId ? { 'data-attachment-id': a.attachmentId } : {}),
      },
      alt: {
        default: null,
        parseHTML: (el: HTMLElement) => el.getAttribute('alt'),
        renderHTML: (a: Record<string, unknown>) => (a.alt ? { alt: a.alt } : {}),
      },
      width: {
        default: null,
        parseHTML: (el: HTMLElement) => {
          const n = Number.parseInt(el.getAttribute('data-width') ?? '', 10);
          return Number.isInteger(n) && n >= 10 && n <= 100 ? n : null;
        },
        renderHTML: (a: Record<string, unknown>) => (a.width ? { 'data-width': a.width } : {}),
      },
    };
  },
  parseHTML() {
    return [{ tag: 'img[data-attachment-id]' }];
  },
});

// Згадка — вузол без підказки (підказку вмикає лише редактор).
export const MentionNode = Mention.configure({ suggestion: { allow: () => false } });

export const PaletteTextStyle = TextStyle;

export const PaletteColor = Color.extend({
  addGlobalAttributes() {
    return [{
      types: this.options.types,
      attributes: {
        color: {
          default: null,
          parseHTML: (el: HTMLElement) => paletteName(el.getAttribute('data-color')),
          renderHTML: (a: Record<string, unknown>) => (a.color ? { 'data-color': a.color } : {}),
        },
      },
    }];
  },
});

export const PaletteBackgroundColor = BackgroundColor.extend({
  addGlobalAttributes() {
    return [{
      types: this.options.types,
      attributes: {
        backgroundColor: {
          default: null,
          parseHTML: (el: HTMLElement) => paletteName(el.getAttribute('data-bg')),
          renderHTML: (a: Record<string, unknown>) => (a.backgroundColor ? { 'data-bg': a.backgroundColor } : {}),
        },
      },
    }];
  },
});

// Стабільний id блоку (сервер дописує відсутні, криві й дублі замінює) — редактор зберігає наявні.
export const BlockId = Extension.create({
  name: 'blockId',
  addGlobalAttributes() {
    return [{
      types: [...BLOCK_ID_TYPES],
      attributes: {
        id: {
          default: null,
          keepOnSplit: false,
          parseHTML: (el: HTMLElement) => el.getAttribute('data-block-id'),
          renderHTML: (a: Record<string, unknown>) => (a.id ? { 'data-block-id': a.id } : {}),
        },
      },
    }];
  },
});

export const richTextExtensions: AnyExtension[] = [
  StarterKit.configure({ link: { isAllowedUri: (url: string) => isAllowedHref(url) } }),
  TableKit,
  AttachmentImage,
  MentionNode,
  PaletteTextStyle,
  PaletteColor,
  PaletteBackgroundColor,
  BlockId,
];
