'use dom';
// MM-9g (Л5): редактор опису — DOM-компонент Expo (веб-бандл у нативному @expo/dom-webview). Tiptap 3.28.0, як у вебі Медіори.
// Схема — профіль richTextExtensions (./schema); поверх — лише Placeholder і підказка згадки (коли mentions).
// Сюди НЕ йде токен і адреса Медіори: картинки — data URL з нативної частини (images), кандидати згадок — нативна дія onMention.
// У JSON документа src не потрапляє: картинка показується вузлом-переглядом з images[attachmentId], атрибута src у схемі немає.
// Команди — пропом cmd з лічильником n (новий n — виконати раз); стан панелі — нативна дія onState.
import { EditorContent, useEditor, type Editor } from '@tiptap/react';
import Placeholder from '@tiptap/extension-placeholder';
import { useEffect, useMemo, useRef } from 'react';

import { AttachmentImage, MentionNode, isAllowedHref, richTextExtensions } from './schema';

export type EditorCmd = { n: number; type: string; arg?: unknown } | null;
export type EditorState = {
  bold: boolean; italic: boolean; underline: boolean; strike: boolean; code: boolean; link: boolean;
  heading: number; bulletList: boolean; orderedList: boolean; blockquote: boolean; codeBlock: boolean;
  canUndo: boolean; canRedo: boolean;
};
export type MentionUser = { id: string; name: string };
export type EditorPalette = {
  text: string; muted: string; bg: string; accent: string; border: string; surface: string; fontSize: number; lineHeight: number;
};

type Props = {
  doc: unknown;
  placeholder: string;
  images: Record<string, string>;
  mentions: boolean;
  cmd: EditorCmd;
  palette: EditorPalette;
  onChange(doc: unknown): Promise<void>;
  onState(state: EditorState): Promise<void>;
  onMention(q: string): Promise<MentionUser[]>;
  onReady(): Promise<void>;
  dom?: import('expo/dom').DOMProps;
};

const MENTION_ROWS = 8;

// Картинки для показу — спільне сховище вузлів-переглядів (оновлюється з пропу images).
const imageStore: { map: Record<string, string>; subs: Set<() => void> } = { map: {}, subs: new Set() };

const EditorImage = AttachmentImage.extend({
  addNodeView() {
    return ({ node }) => {
      let cur = node;
      const dom = document.createElement('div');
      dom.className = 'img';
      const paint = () => {
        const id = String(cur.attrs.attachmentId ?? '');
        const url = imageStore.map[id];
        dom.replaceChildren();
        if (url) {
          const img = document.createElement('img');
          img.setAttribute('src', url);
          img.alt = typeof cur.attrs.alt === 'string' ? cur.attrs.alt : '';
          if (typeof cur.attrs.width === 'number') img.style.width = `${cur.attrs.width}%`;
          dom.appendChild(img);
        } else {
          const ph = document.createElement('div');
          ph.className = 'ph';
          ph.textContent = typeof cur.attrs.alt === 'string' && cur.attrs.alt !== '' ? cur.attrs.alt : 'Картинка';
          dom.appendChild(ph);
        }
      };
      paint();
      imageStore.subs.add(paint);
      return {
        dom,
        update: (n) => {
          if (n.type !== cur.type) return false;
          cur = n;
          paint();
          return true;
        },
        destroy: () => { imageStore.subs.delete(paint); },
      };
    };
  },
});

// Мітка згадки: 1–200 знаків без переносів (§5.13.20).
const mentionLabel = (name: string): string => Array.from(name.replace(/\s+/g, ' ').trim()).slice(0, 200).join('');

type Ask = (q: string) => Promise<MentionUser[]>;

function mentionExt(ask: { current: Ask }) {
  return MentionNode.configure({
    suggestion: {
      char: '@',
      allow: () => true,
      items: async ({ query }: { query: string }) => {
        if (query.length < 2) return [];
        try {
          return (await ask.current(query)).slice(0, MENTION_ROWS);
        } catch {
          return [];
        }
      },
      render: () => {
        let box: HTMLDivElement | null = null;
        let pick: ((u: MentionUser) => void) | null = null;
        const draw = (items: MentionUser[], rect: DOMRect | null) => {
          if (!box) {
            box = document.createElement('div');
            box.className = 'mention-list';
            document.body.appendChild(box);
          }
          box.replaceChildren();
          if (items.length === 0 || !rect) { box.style.display = 'none'; return; }
          box.style.display = 'block';
          box.style.top = `${rect.bottom + window.scrollY + 4}px`;
          box.style.left = `${Math.max(8, Math.min(rect.left, window.innerWidth - 248))}px`;
          for (const u of items) {
            const row = document.createElement('button');
            row.type = 'button';
            row.className = 'mention-row';
            row.textContent = u.name;
            row.addEventListener('mousedown', (e) => { e.preventDefault(); pick?.(u); });
            box.appendChild(row);
          }
        };
        type P = { items: MentionUser[]; clientRect?: (() => DOMRect | null) | null; command(a: { id: string; label: string }): void };
        const sync = (p: P) => {
          pick = (u) => p.command({ id: String(u.id), label: mentionLabel(u.name) });
          draw(p.items, p.clientRect ? p.clientRect() : null);
        };
        return {
          onStart: (p: P) => sync(p),
          onUpdate: (p: P) => sync(p),
          onKeyDown: ({ event }: { event: KeyboardEvent }) => {
            if (event.key === 'Escape') { if (box) box.style.display = 'none'; return true; }
            return false;
          },
          onExit: () => { box?.remove(); box = null; pick = null; },
        };
      },
    },
  });
}

function stateOf(e: Editor): EditorState {
  const level = [1, 2, 3, 4, 5, 6].find((l) => e.isActive('heading', { level: l })) ?? 0;
  return {
    bold: e.isActive('bold'), italic: e.isActive('italic'), underline: e.isActive('underline'), strike: e.isActive('strike'),
    code: e.isActive('code'), link: e.isActive('link'), heading: level,
    bulletList: e.isActive('bulletList'), orderedList: e.isActive('orderedList'), blockquote: e.isActive('blockquote'),
    codeBlock: e.isActive('codeBlock'), canUndo: e.can().undo(), canRedo: e.can().redo(),
  };
}

function run(e: Editor, type: string, arg: unknown): void {
  const c = e.chain().focus();
  switch (type) {
    case 'bold': c.toggleBold().run(); break;
    case 'italic': c.toggleItalic().run(); break;
    case 'underline': c.toggleUnderline().run(); break;
    case 'strike': c.toggleStrike().run(); break;
    case 'code': c.toggleCode().run(); break;
    case 'heading': {
      const lv = typeof arg === 'number' ? arg : 0;
      if (lv >= 1 && lv <= 3) c.setHeading({ level: lv as 1 | 2 | 3 }).run();
      else c.setParagraph().run();
      break;
    }
    case 'bulletList': c.toggleBulletList().run(); break;
    case 'orderedList': c.toggleOrderedList().run(); break;
    case 'blockquote': c.toggleBlockquote().run(); break;
    case 'codeBlock': c.toggleCodeBlock().run(); break;
    case 'link': {
      if (arg === null) { c.extendMarkRange('link').unsetLink().run(); break; }
      if (!isAllowedHref(arg)) break;
      const href = String(arg);
      if (e.state.selection.empty && !e.isActive('link')) {
        c.insertContent({ type: 'text', text: href, marks: [{ type: 'link', attrs: { href } }] }).run();
      } else {
        c.extendMarkRange('link').setLink({ href }).run();
      }
      break;
    }
    case 'mention': {
      const { $from } = e.state.selection;
      const before = $from.parent.textBetween(Math.max(0, $from.parentOffset - 1), $from.parentOffset, '\n', ' ');
      c.insertContent(before === '' || /\s/.test(before) ? '@' : ' @').run();
      break;
    }
    case 'image': {
      const a = (arg ?? {}) as { attachmentId?: unknown; alt?: unknown };
      const id = typeof a.attachmentId === 'string' && /^[0-9]+$/.test(a.attachmentId) ? a.attachmentId : null;
      if (!id) break;
      c.insertContent({ type: 'image', attrs: { attachmentId: id, alt: typeof a.alt === 'string' ? a.alt : null } }).run();
      break;
    }
    case 'undo': c.undo().run(); break;
    case 'redo': c.redo().run(); break;
    case 'focus': c.run(); break;
    default: break;
  }
}

export default function DescEditor(props: Props) {
  const { doc, placeholder, images, mentions, cmd, palette } = props;
  const cb = useRef(props);
  cb.current = props;
  const ask = useRef<Ask>((q) => cb.current.onMention(q));
  const lastState = useRef('');

  const extensions = useMemo(() => {
    const base = richTextExtensions.map((x) => {
      if (x.name === 'image') return EditorImage;
      if (x.name === 'mention') return mentions ? mentionExt(ask) : x;
      return x;
    });
    return [...base, Placeholder.configure({ placeholder })];
    // Набір розширень — раз на життя редактора (зміна mentions — новий екран).
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const report = (e: Editor) => {
    const s = stateOf(e);
    const key = JSON.stringify(s);
    if (key === lastState.current) return;
    lastState.current = key;
    void cb.current.onState(s);
  };

  const editor = useEditor({
    extensions,
    content: doc as object,
    immediatelyRender: true,
    onCreate: ({ editor: e }) => {
      void cb.current.onChange(e.getJSON());
      report(e);
      void cb.current.onReady();
    },
    onUpdate: ({ editor: e }) => { void cb.current.onChange(e.getJSON()); },
    onTransaction: ({ editor: e }) => report(e),
    onSelectionUpdate: ({ editor: e }) => report(e),
  });

  useEffect(() => {
    imageStore.map = images ?? {};
    for (const s of imageStore.subs) s();
  }, [images]);

  const done = useRef(0);
  useEffect(() => {
    if (!editor || !cmd || cmd.n === done.current) return;
    done.current = cmd.n;
    run(editor, cmd.type, cmd.arg);
  }, [editor, cmd]);

  const css = `
    html, body { margin: 0; padding: 0; background: ${palette.bg}; }
    body { font-family: -apple-system, system-ui, Roboto, sans-serif; font-size: ${palette.fontSize}px; line-height: ${palette.lineHeight}px;
      color: ${palette.text}; -webkit-text-size-adjust: 100%; }
    .wrap { padding: 12px 16px 48px; }
    .ProseMirror { outline: none; min-height: 60vh; word-wrap: break-word; }
    .ProseMirror p { margin: 0 0 8px; }
    .ProseMirror h1, .ProseMirror h2, .ProseMirror h3, .ProseMirror h4, .ProseMirror h5, .ProseMirror h6 { margin: 12px 0 8px; line-height: 1.25; }
    .ProseMirror h1 { font-size: 1.5em; } .ProseMirror h2 { font-size: 1.3em; } .ProseMirror h3 { font-size: 1.15em; }
    .ProseMirror ul, .ProseMirror ol { padding-left: 24px; margin: 0 0 8px; }
    .ProseMirror blockquote { margin: 0 0 8px; padding-left: 12px; border-left: 3px solid ${palette.border}; color: ${palette.muted}; }
    .ProseMirror code { background: ${palette.surface}; border-radius: 4px; padding: 0 3px; font-family: monospace; }
    .ProseMirror pre { background: ${palette.surface}; border-radius: 8px; padding: 8px 12px; overflow-x: auto; }
    .ProseMirror pre code { background: none; padding: 0; }
    .ProseMirror a { color: ${palette.accent}; }
    .ProseMirror hr { border: none; border-top: 1px solid ${palette.border}; margin: 12px 0; }
    .ProseMirror table { border-collapse: collapse; display: block; overflow-x: auto; max-width: 100%; margin: 0 0 8px; }
    .ProseMirror td, .ProseMirror th { border: 1px solid ${palette.border}; padding: 4px 8px; min-width: 60px; vertical-align: top; }
    .ProseMirror [data-type="mention"] { color: ${palette.accent}; }
    .ProseMirror .img img { max-width: 100%; border-radius: 8px; display: block; }
    .ProseMirror .img .ph { background: ${palette.surface}; color: ${palette.muted}; border-radius: 8px; padding: 24px 12px; text-align: center; }
    .ProseMirror .img.ProseMirror-selectednode { outline: 2px solid ${palette.accent}; border-radius: 8px; }
    .ProseMirror p.is-editor-empty:first-child::before { content: attr(data-placeholder); color: ${palette.muted}; float: left; height: 0; pointer-events: none; }
    .mention-list { position: absolute; z-index: 10; width: 240px; background: ${palette.bg}; border: 1px solid ${palette.border};
      border-radius: 8px; overflow: hidden; }
    .mention-row { display: block; width: 100%; min-height: 44px; padding: 8px 12px; text-align: left; border: none; background: none;
      color: ${palette.text}; font: inherit; }
  `;

  return (
    <div className="wrap">
      <style>{css}</style>
      <EditorContent editor={editor} />
    </div>
  );
}
