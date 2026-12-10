// MM-9b Т1 (Л4, Л14): розбір документа опису (Tiptap) у дерево показу. Запуск: node --experimental-strip-types tests/richDoc.test.ts
import { docIsEmpty, docSize, parseDoc, plainBlocks, safeDocHref, type RBlock, type RSpan } from '../src/tasks/richDoc.ts';

let pass = 0;
let fail = 0;
function check(name: string, ok: boolean): void {
  if (ok) pass++;
  else { fail++; console.log('FAIL: ' + name); }
}

const doc = (...content: unknown[]) => ({ type: 'doc', content });
const p = (...content: unknown[]) => ({ type: 'paragraph', content });
const t = (text: string, ...marks: unknown[]) => ({ type: 'text', text, ...(marks.length ? { marks } : {}) });
const spansOf = (b: RBlock | undefined): RSpan[] => (b && (b.type === 'p' || b.type === 'h') ? b.spans : []);
const text = (b: RBlock | undefined) => spansOf(b).map((s) => s.text).join('');

// Абзац і позначки.
const marks = parseDoc(doc(p(
  t('жирне', { type: 'bold' }), t('курсив', { type: 'italic' }), t('закреслене', { type: 'strike' }), t('підкреслене', { type: 'underline' }),
  t('код', { type: 'code' }), t('лінк', { type: 'bold' }, { type: 'link', attrs: { href: 'https://mediora-crm.app/x' } }),
)));
const ms = spansOf(marks[0]);
check('p: шість спанів', marks.length === 1 && marks[0].type === 'p' && ms.length === 6);
check('позначки: bold / italic / strike / underline / code', ms[0].bold && ms[1].italic && ms[2].strike && ms[3].underline && ms[4].code && !ms[0].italic);
check('позначки разом: bold + link', ms[5].bold && ms[5].href === 'https://mediora-crm.app/x');

// Посилання — лише http(s) / mailto / tel.
const link = (href: unknown) => spansOf(parseDoc(doc(p(t('x', { type: 'link', attrs: { href } }))))[0])[0].href;
check('href javascript: → без посилання', link('javascript:alert(1)') === null);
check('href /relative → без посилання', link('/relative') === null);
check('href data: → без посилання', link('data:text/html,x') === null);
check('href MAILTO:x@y → є', link('MAILTO:x@y') === 'MAILTO:x@y');
check('href tel: і http: → є', link('tel:+380001') === 'tel:+380001' && link('http://a.b') === 'http://a.b');
check('href не рядок → без посилання', link(5) === null && safeDocHref(null) === null);

// Згадка, розрив рядка, колір.
const mix = spansOf(parseDoc(doc(p(
  t('a'), { type: 'hardBreak' }, { type: 'mention', attrs: { id: 3, label: 'Іван' } }, { type: 'mention', attrs: { id: 4 } },
  t('червоне', { type: 'textStyle', attrs: { color: 'red' } }), t('зле', { type: 'textStyle', attrs: { color: '#ff0000', backgroundColor: 'yellow' } }),
)))[0]);
check('hardBreak → \\n', mix[1].text === '\n');
check('mention → @label', mix[2].text === '@Іван' && mix[2].mention);
check('mention без label → @', mix[3].text === '@' && mix[3].mention);
check('колір з палітри', mix[4].color === 'red');
check('колір не з палітри → null', mix[5].color === null);

// Заголовки.
const hs = parseDoc(doc(
  { type: 'heading', attrs: { level: 1 }, content: [t('H1')] },
  { type: 'heading', attrs: { level: 5 }, content: [t('H5')] },
  { type: 'heading', attrs: { level: 2, id: 'blk-1' }, content: [t('H2')] },
));
check('heading 1 → 1', hs[0].type === 'h' && hs[0].level === 1 && text(hs[0]) === 'H1');
check('heading 5 → 3', hs[1].type === 'h' && hs[1].level === 3);
check('heading з attrs.id — без впливу', hs[2].type === 'h' && hs[2].level === 2);

// Списки.
const lists = parseDoc(doc(
  { type: 'bulletList', content: [{ type: 'listItem', content: [p(t('один'))] }, { type: 'listItem', content: [p(t('два')),
    { type: 'bulletList', content: [{ type: 'listItem', content: [p(t('вкладене'))] }] }] }] },
  { type: 'orderedList', attrs: { start: 3 }, content: [{ type: 'listItem', content: [p(t('три'))] }] },
  { type: 'orderedList', content: [{ type: 'listItem', content: [p(t('x'))] }] },
));
check('bulletList → ul з пунктами', lists[0].type === 'ul' && lists[0].items.length === 2 && text(lists[0].items[0][0]) === 'один');
check('ul: вкладений список', lists[0].type === 'ul' && lists[0].items[1][1]?.type === 'ul');
check('orderedList start 3', lists[1].type === 'ol' && lists[1].start === 3 && text(lists[1].items[0][0]) === 'три');
check('orderedList без start → 1', lists[2].type === 'ol' && lists[2].start === 1);

// Цитата, код, лінія.
const misc = parseDoc(doc(
  { type: 'blockquote', content: [p(t('цитата'))] },
  { type: 'codeBlock', attrs: { language: 'sql' }, content: [t('SELECT 1;\nSELECT 2;')] },
  { type: 'codeBlock', attrs: { language: 'brainfuck' }, content: [t('+++')] },
  { type: 'horizontalRule' },
));
check('blockquote → quote', misc[0].type === 'quote' && text(misc[0].children[0]) === 'цитата');
check('codeBlock → code з мовою', misc[1].type === 'code' && misc[1].text === 'SELECT 1;\nSELECT 2;' && misc[1].language === 'sql');
check('codeBlock: невідома мова → null', misc[2].type === 'code' && misc[2].language === null);
check('horizontalRule → hr', misc[3].type === 'hr');

// Картинка.
const imgs = parseDoc(doc(
  { type: 'image', attrs: { attachmentId: '12', alt: 'схема', width: 50 } },
  { type: 'image', attrs: { attachmentId: 13, width: 5 } },
  { type: 'image', attrs: { attachmentId: '12a' } },
  { type: 'image', attrs: {} },
));
check('image → img', imgs[0].type === 'img' && imgs[0].attachmentId === '12' && imgs[0].alt === 'схема' && imgs[0].width === 50);
check('image: число id, ширина поза 10–100 → null', imgs[1].type === 'img' && imgs[1].attachmentId === '13' && imgs[1].width === null && imgs[1].alt === null);
check('image attachmentId "12a" і без id → блок геть', imgs.length === 2);

// Таблиця.
const tbl = parseDoc(doc({ type: 'table', content: [
  { type: 'tableRow', content: [{ type: 'tableHeader', attrs: { colspan: 2, rowspan: 1, colwidth: null }, content: [p(t('Назва'))] }] },
  { type: 'tableRow', content: [{ type: 'tableCell', content: [p(t('а')), p(t('б', { type: 'bold' }))] }, { type: 'tableCell', content: [p()] }] },
] }));
check('table: рядки, заголовок', tbl[0].type === 'table' && tbl[0].rows.length === 2 && tbl[0].rows[0].header && !tbl[0].rows[1].header);
check('table з colspan — без падіння, одна клітинка', tbl[0].type === 'table' && tbl[0].rows[0].cells.length === 1 && tbl[0].rows[0].cells[0][0].text === 'Назва');
check('table: абзаци клітинки — через \\n', tbl[0].type === 'table' && tbl[0].rows[1].cells[0].map((s) => s.text).join('') === 'а\nб'
  && tbl[0].rows[1].cells[0][2].bold && tbl[0].rows[1].cells.length === 2);

// Невідомий вузол, глибина, сміття.
const unk = parseDoc(doc({ type: 'callout', content: [p(t('важливий текст'))] }, { type: 'mystery' }));
check('невідомий вузол з текстом → текст не загублено', unk.length === 1 && text(unk[0]) === 'важливий текст');
let deep: unknown = p(t('дно'));
for (let i = 0; i < 25; i++) deep = { type: 'blockquote', content: [deep] };
let deepOk = true;
let deepRes: RBlock[] = [];
try { deepRes = parseDoc(doc(deep)); } catch { deepOk = false; }
check('глибина 25 → без падіння', deepOk && deepRes.length === 1);
check('сміття → []', parseDoc(null).length === 0 && parseDoc('x').length === 0 && parseDoc([1]).length === 0 && parseDoc({ type: 'doc' }).length === 0);
check('сміття всередині — без падіння', parseDoc(doc(null, 5, 'x', p(null, { type: 'text' }, t('ок')))).length === 1);

// Порожній, простий текст, розмір.
check('docIsEmpty: порожній документ', docIsEmpty(parseDoc(doc())) && docIsEmpty(parseDoc(doc(p(), p(t('  '))))));
check('docIsEmpty: з текстом / лінією — ні', !docIsEmpty(parseDoc(doc(p(t('x'))))) && !docIsEmpty(parseDoc(doc({ type: 'horizontalRule' }))));
const pb = plainBlocks('Перший\nрядок\n\nДругий\n \n\n\nТретій');
check('plainBlocks ділить за порожніми рядками', pb.length === 3 && text(pb[0]) === 'Перший\nрядок' && text(pb[2]) === 'Третій');
check('plainBlocks: порожнє → []', plainBlocks(null).length === 0 && plainBlocks('  \n\n ').length === 0);
check('docSize — блоки верхнього рівня', docSize(lists) === 3 && docSize([]) === 0);

console.log(`${pass} PASS / ${fail} FAIL`);
if (fail) (globalThis as unknown as { process: { exitCode: number } }).process.exitCode = 1;
