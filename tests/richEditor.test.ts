// MM-9g (Л4, Л14): ядро документа опису (docCore) і схема редактора (schema) — у Node без DOM, як сервер Медіори.
// Запуск: node --experimental-strip-types tests/richEditor.test.ts
import { getSchema } from '@tiptap/core';

import {
  KNOWN_MARKS, KNOWN_NODES, conflictText, descError, docBytes, docFromText, imageIds, isAllowedHref, isEmptyDoc, sameDoc, saveBody,
  stripUnknown, unknownIn,
} from '../src/richEditor/docCore.ts';
import { BLOCK_ID_TYPES, CODE_LANGUAGES, PALETTE, richTextExtensions } from '../src/richEditor/schema.ts';
import { EDIT_FALLBACK, NO_LINK } from '../src/tasks/taskEdit.ts';

let pass = 0;
let fail = 0;
function check(name: string, ok: boolean): void {
  if (ok) pass++;
  else { fail++; console.log('FAIL: ' + name); }
}
const eq = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b);
const sameSet = (a: readonly string[], b: readonly string[]) => a.length === b.length && [...a].sort().join() === [...b].sort().join();

// Схема = профіль §5.13.20.
const schema = getSchema(richTextExtensions);
check('схема: вузли = KNOWN_NODES', sameSet(Object.keys(schema.nodes), KNOWN_NODES));
check('схема: позначки = KNOWN_MARKS', sameSet(Object.keys(schema.marks), KNOWN_MARKS));
const defaults = (attrs: Record<string, { default?: unknown }> | undefined) =>
  Object.fromEntries(Object.entries(attrs ?? {}).map(([k, v]) => [k, v.default]));
const nd = (n: string) => defaults(schema.nodes[n].spec.attrs as Record<string, { default?: unknown }>);
const md = (n: string) => defaults(schema.marks[n].spec.attrs as Record<string, { default?: unknown }>);
check('image: attachmentId / alt / width — null, без src', eq(nd('image'), { id: null, attachmentId: null, alt: null, width: null }));
check('mention: id / label null, mentionSuggestionChar @', eq(nd('mention'), { id: null, label: null, mentionSuggestionChar: '@' }));
check('heading: level 1', nd('heading').level === 1);
check('orderedList: start 1, type null', nd('orderedList').start === 1 && nd('orderedList').type === null);
check('codeBlock: language null', nd('codeBlock').language === null);
check('tableCell: colspan 1, rowspan 1, colwidth null, align null',
  eq(nd('tableCell'), { id: null, colspan: 1, rowspan: 1, colwidth: null, align: null }));
check('tableHeader: як tableCell', eq(nd('tableHeader'), { id: null, colspan: 1, rowspan: 1, colwidth: null, align: null }));
check('link: target _blank, rel noopener noreferrer nofollow, class / title null',
  eq(md('link'), { href: null, target: '_blank', rel: 'noopener noreferrer nofollow', class: null, title: null }));
check('textStyle: color / backgroundColor null', eq(md('textStyle'), { color: null, backgroundColor: null }));
for (const t of BLOCK_ID_TYPES) check(`id блоку в ${t} (дефолт null)`, 'id' in nd(t) && nd(t).id === null);
check('id не в text / mention-атрибутах блоку: doc без id', !('id' in nd('doc')));
check('PALETTE — 9 назв', PALETTE.length === 9 && PALETTE.includes('gray') && PALETTE.includes('red'));
check('CODE_LANGUAGES — 8 ids', eq(CODE_LANGUAGES.map((l) => l.id), ['1c', 'sql', 'json', 'xml', 'html', 'javascript', 'powershell', 'css']));
check('isAllowedHref: http / https / mailto / tel', ['http://a', 'HTTPS://a', 'mailto:x@y', 'tel:+380'].every(isAllowedHref));
check('isAllowedHref: javascript: / ftp / відносна — ні', !['javascript:alert(1)', 'ftp://a', '/x', 'a.com', null].some(isAllowedHref));

// Зразковий документ з усіма вузлами й позначками.
const SAMPLE = {
  type: 'doc',
  content: [
    { type: 'heading', attrs: { level: 2, id: 'b1' }, content: [{ type: 'text', text: 'Заголовок' }] },
    { type: 'paragraph', attrs: { id: 'b2' }, content: [
      { type: 'text', text: 'жирний', marks: [{ type: 'bold' }, { type: 'italic' }, { type: 'underline' }, { type: 'strike' }] },
      { type: 'hardBreak' },
      { type: 'text', text: 'код', marks: [{ type: 'code' }] },
      { type: 'text', text: 'лінк', marks: [{ type: 'link', attrs: { href: 'https://x.ua' } }, { type: 'textStyle', attrs: { color: 'red', backgroundColor: 'yellow' } }] },
      { type: 'mention', attrs: { id: '7', label: 'Марія', mentionSuggestionChar: '@' } },
    ] },
    { type: 'blockquote', content: [{ type: 'paragraph', content: [{ type: 'text', text: 'цитата' }] }] },
    { type: 'bulletList', content: [{ type: 'listItem', content: [{ type: 'paragraph', content: [{ type: 'text', text: 'а' }] }] }] },
    { type: 'orderedList', attrs: { start: 3 }, content: [{ type: 'listItem', content: [{ type: 'paragraph', content: [{ type: 'text', text: 'б' }] }] }] },
    { type: 'codeBlock', attrs: { language: 'sql' }, content: [{ type: 'text', text: 'select 1' }] },
    { type: 'horizontalRule' },
    { type: 'image', attrs: { attachmentId: '42', alt: 'схема', width: 50 } },
    { type: 'table', content: [
      { type: 'tableRow', content: [
        { type: 'tableHeader', content: [{ type: 'paragraph', content: [{ type: 'text', text: 'Н' }] }] },
        { type: 'tableCell', content: [{ type: 'paragraph', content: [{ type: 'text', text: 'К' }] }] },
      ] },
    ] },
  ],
};
let parsed = true;
try { schema.nodeFromJSON(SAMPLE).check(); } catch { parsed = false; }
check('nodeFromJSON: зразок з усіма вузлами й позначками — так', parsed);
let taskRejected = false;
try {
  schema.nodeFromJSON({ type: 'doc', content: [{ type: 'taskList', content: [{ type: 'taskItem', attrs: { checked: false }, content: [{ type: 'paragraph' }] }] }] });
} catch { taskRejected = true; }
check('nodeFromJSON: taskList — відкинуто', taskRejected);
let srcDropped = false;
try {
  const n = schema.nodeFromJSON({ type: 'doc', content: [{ type: 'image', attrs: { attachmentId: '1', src: 'https://evil/x.png' } }] });
  srcDropped = !JSON.stringify(n.toJSON()).includes('src');
} catch { srcDropped = false; }
check('nodeFromJSON: src картинки — не в документі', srcDropped);
check('id блоків зберігаються (b1, b2)', JSON.stringify(schema.nodeFromJSON(SAMPLE).toJSON()).includes('"id":"b1"')
  && JSON.stringify(schema.nodeFromJSON(SAMPLE).toJSON()).includes('"id":"b2"'));

// unknownIn / stripUnknown.
check('unknownIn: зразок — порожньо', unknownIn(SAMPLE).length === 0);
const ODD = {
  type: 'doc',
  content: [
    { type: 'paragraph', content: [{ type: 'text', text: 'до' }, { type: 'docVar', attrs: { key: 'x' }, content: [{ type: 'text', text: 'ЗМІННА' }] },
      { type: 'text', text: 'хайлайт', marks: [{ type: 'highlight' }, { type: 'bold' }] }] },
    { type: 'taskList', content: [{ type: 'taskItem', attrs: { checked: true }, content: [{ type: 'paragraph', content: [{ type: 'text', text: 'пункт' }] }] }] },
    { type: 'taskList', content: [{ type: 'taskItem', content: [{ type: 'paragraph' }] }] },
    { type: 'bulletList', content: [{ type: 'weird', content: [{ type: 'text', text: 'в списку' }] }] },
    { type: 'image', attrs: { attachmentId: '5', src: 'https://evil/y.png', alt: null } },
  ],
};
check('unknownIn: docVar, highlight, taskList, taskItem, weird', sameSet(unknownIn(ODD), ['docVar', 'highlight', 'taskList', 'taskItem', 'weird']));
const clean = stripUnknown(ODD);
const cleanS = JSON.stringify(clean);
check('stripUnknown: невідомих не лишилось', unknownIn(clean).length === 0);
check('stripUnknown: без taskList / docVar / highlight', !/taskList|taskItem|docVar|highlight/.test(cleanS));
check('stripUnknown: inline-невідомий → його текст', cleanS.includes('ЗМІННА'));
check('stripUnknown: невідома позначка геть, відома лишилась', eq((clean.content as { content?: unknown[] }[])[0].content?.[2],
  { type: 'text', text: 'хайлайт', marks: [{ type: 'bold' }] }));
check('stripUnknown: невідомий блок → абзац з текстом', eq((clean.content as unknown[])[1], { type: 'paragraph', content: [{ type: 'text', text: 'пункт' }] }));
check('stripUnknown: порожній невідомий блок — геть', (clean.content as unknown[]).length === 4);
check('stripUnknown: у списку — listItem з абзацом', eq((clean.content as unknown[])[2],
  { type: 'bulletList', content: [{ type: 'listItem', content: [{ type: 'paragraph', content: [{ type: 'text', text: 'в списку' }] }] }] }));
check('stripUnknown: у документі немає src', !cleanS.includes('src'));
check('stripUnknown: результат приймає схема', (() => { try { schema.nodeFromJSON(clean).check(); return true; } catch { return false; } })());
check('stripUnknown: зразок — без змін', sameDoc(stripUnknown(SAMPLE), SAMPLE));
check('stripUnknown: не документ — порожній абзац', eq(stripUnknown(null), { type: 'doc', content: [{ type: 'paragraph' }] }));

// isEmptyDoc.
check('isEmptyDoc: null — так', isEmptyDoc(null));
check('isEmptyDoc: порожній абзац — так', isEmptyDoc({ type: 'doc', content: [{ type: 'paragraph' }] }));
check('isEmptyDoc: пробіли — так', isEmptyDoc({ type: 'doc', content: [{ type: 'paragraph', content: [{ type: 'text', text: '  ' }] }] }));
check('isEmptyDoc: лише згадка — ні', !isEmptyDoc({ type: 'doc', content: [{ type: 'paragraph', content: [{ type: 'mention', attrs: { id: '1' } }] }] }));
check('isEmptyDoc: лише картинка — ні', !isEmptyDoc({ type: 'doc', content: [{ type: 'image', attrs: { attachmentId: '1' } }] }));
check('isEmptyDoc: текст — ні', !isEmptyDoc(SAMPLE));

// sameDoc.
check('sameDoc: порядок ключів не важить', sameDoc({ a: 1, b: { c: [1, 2] } }, { b: { c: [1, 2] }, a: 1 }));
check('sameDoc: інший текст — ні', !sameDoc(SAMPLE, stripUnknown({ ...SAMPLE, content: SAMPLE.content.slice(1) })));
check('sameDoc: інший id блоку — ні', !sameDoc({ type: 'paragraph', attrs: { id: 'a' } }, { type: 'paragraph', attrs: { id: 'b' } }));
check('sameDoc: undefined = відсутній', sameDoc({ a: 1, b: undefined }, { a: 1 }));

// imageIds, docBytes.
check('imageIds: 42', eq(imageIds(SAMPLE), ['42']));
check('imageIds: без дублів і кривих', eq(imageIds({ type: 'doc', content: [
  { type: 'image', attrs: { attachmentId: '1' } }, { type: 'image', attrs: { attachmentId: 1 } }, { type: 'image', attrs: { attachmentId: 'x' } },
  { type: 'image', attrs: { attachmentId: '2' } }] }), ['1', '2']));
check('docBytes: ASCII', docBytes({ a: 'b' }) === 9);
check('docBytes: кирилиця — 2 байти', docBytes('ї') === 4);
check('docBytes: емодзі — 4 байти', docBytes('😀') === 6);

// saveBody.
check('saveBody: документ і версія як є', eq(saveBody(SAMPLE, 7), { description_doc: SAMPLE, description_rev: 7 }));
check('saveBody: порожній → null', eq(saveBody({ type: 'doc', content: [{ type: 'paragraph' }] }, 0), { description_doc: null, description_rev: 0 }));
check('saveBody: завжди з description_rev', 'description_rev' in saveBody(null, 3) && !('description' in saveBody(SAMPLE, 3)));

// docFromText.
check('docFromText: абзаци й переноси', eq(docFromText('а\nб\n\nв'), { type: 'doc', content: [
  { type: 'paragraph', content: [{ type: 'text', text: 'а' }, { type: 'hardBreak' }, { type: 'text', text: 'б' }] },
  { type: 'paragraph', content: [{ type: 'text', text: 'в' }] }] }));
check('docFromText: null — порожній абзац', eq(docFromText(null), { type: 'doc', content: [{ type: 'paragraph' }] }));

// conflictText.
const at = new Date(2026, 11, 10, 9, 5);
check('conflictText: з іменем', conflictText({ error: 'description_conflict', description_rev: 4, changed_by: 12, changed_by_name: 'Олена Коваль',
  changed_at: at.toISOString() }, new Date()) === 'Опис змінено: Олена Коваль, 10.12 09:05. Твої зміни ще не збережено.');
check('conflictText: changed_by null — Софі', conflictText({ changed_by: null, changed_by_name: null, changed_at: at.toISOString() }, new Date())
  === 'Опис змінено: Софі, 10.12 09:05. Твої зміни ще не збережено.');
check('conflictText: без дати — now', conflictText({ changed_by: null }, at) === 'Опис змінено: Софі, 10.12 09:05. Твої зміни ще не збережено.');

// descError (Л13).
const L13: [string | null, number | null, unknown, string][] = [
  ['bad_description', 400, { reason: 'too_large' }, 'Опис завеликий.'],
  ['bad_description', 400, { reason: 'foreign_attachment' }, 'Картинка не з цього завдання — прибери її і збережи ще раз.'],
  ['bad_description', 400, { reason: 'bad_schema' }, 'Медіора не прийняла опис. Спробуй прибрати незвичне форматування.'],
  ['bad_description', 400, { reason: 'bad_attr' }, 'Медіора не прийняла опис. Спробуй прибрати незвичне форматування.'],
  ['bad_description', 400, { reason: 'bad_json' }, 'Медіора не прийняла опис. Спробуй прибрати незвичне форматування.'],
  ['rich_text_unavailable', 503, null, 'Медіора зараз не може зберегти опис. Спробуй пізніше.'],
  ['description_rev_required', 400, null, EDIT_FALLBACK],
  ['bad_description_rev', 400, null, EDIT_FALLBACK],
  ['inline_one_file', 400, null, 'Можна вставити лише зображення.'],
  ['bad_inline_type', 400, null, 'Можна вставити лише зображення.'],
  ['too_large', 400, null, 'Файл завеликий — до 25 МБ.'],
  ['upload_error', 400, null, 'Не вдалося завантажити файл.'],
  ['client_key_conflict', 409, null, EDIT_FALLBACK],
  ['bad_client_key', 400, null, EDIT_FALLBACK],
  ['retries_exhausted', null, null, NO_LINK],
  ['network', 0, null, NO_LINK],
  ['forbidden', 403, null, 'Немає права на цю зміну.'],
];
for (const [code, st, body, text] of L13) check(`descError ${code}${body ? ' ' + JSON.stringify(body) : ''}`, descError(code, st, body) === text);

console.log(`${pass} PASS / ${fail} FAIL`);
if (fail) (globalThis as unknown as { process: { exitCode: number } }).process.exitCode = 1;
