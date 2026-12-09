// MM-7e Т1 (Л5): розмітка тіла як у вебі Медіори. Запуск: node --experimental-strip-types tests/rich.test.ts
import {
  attachmentPath, fileKind, INLINE_IMAGE_MAX, isInlineImage, isPlayableVideo, parseForwarded, POSTER_MAX, posterEligible, plainText, richBody, safeHref, splitCode, splitLinks,
} from '../src/messenger/richText.ts';
import { messageLabel, type Message } from '../src/messenger/threadCore.ts';

let pass = 0;
let fail = 0;
function check(name: string, ok: boolean): void {
  if (ok) pass++;
  else { fail++; console.log('FAIL: ' + name); }
}
const eq = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b);
const T = (value: string) => ({ type: 'text', value });
const B = (value: string) => ({ type: 'block', value });
const I = (value: string) => ({ type: 'inline', value });
const L = (href: string, value = href) => ({ type: 'link', href, value });

// splitCode
check('код: мова js відкинута, переноси до й після поглинуто', eq(splitCode('до\n```js\nconst a = 1;\n```\nпісля'), [T('до'), B('const a = 1;'), T('після')]));
check('код: мова без регістру (JSON)', eq(splitCode('```JSON\n{}\n```'), [B('{}')]));
check('код: невідоме перше слово лишається', eq(splitCode('```hello world\nx\n```'), [B('hello world\nx')]));
check('код: без закривних — текст', eq(splitCode('```js\nx'), [T('```js\nx')]));
check('код: порожній блок — текст', eq(splitCode('```\n  \n```'), [T('```\n  \n```')]));
check('код: закривні в кінці тексту', eq(splitCode('```a```'), [B('a')]));
check('код: закривні в кінці з пробілами', eq(splitCode('x\n```\nb```  '), [T('x'), B('b')]));
check('код: два блоки', eq(splitCode('```\na\n```\nі\n```\nb\n```'), [B('a'), T('і'), B('b')]));
check('код: порожній мовний рядок відкинуто', eq(splitCode('```\nq\n```'), [B('q')]));
check('inline `a`', eq(splitCode('x `a` y'), [T('x '), I('a'), T(' y')]));
check('inline: подвійні — не код', eq(splitCode('``a``'), [T('``a``')]));
check('inline: перенос — не код', eq(splitCode('`a\nb`'), [T('`a\nb`')]));
check('inline: пробіл — не код', eq(splitCode('` `'), [T('` `')]));
check('inline: закривна відкриває наступний', eq(splitCode('`\n`b`'), [T('`\n'), I('b')]));
check('null і порожнє', eq(splitCode(null), []) && eq(splitCode(''), []));

// splitLinks
check('посилання: крапка в кінці відрізана', eq(splitLinks('див. https://x.ua/a.'), [T('див. '), L('https://x.ua/a'), T('.')]));
check('посилання: www → https', eq(splitLinks('www.x.ua'), [L('https://www.x.ua', 'www.x.ua')]));
check('посилання: дужка в адресі лишається', eq(splitLinks('(див. https://uk.wikipedia.org/wiki/A_(b))'),
  [T('(див. '), L('https://uk.wikipedia.org/wiki/A_(b)'), T(')')]));
check('посилання: javascript: — текст', eq(splitLinks('javascript:alert(1)'), [T('javascript:alert(1)')]));
check('посилання: кирилиця поруч', eq(splitLinks('Сайт https://мій.укр/шлях, дякую'), [T('Сайт '), L('https://мій.укр/шлях'), T(', дякую')]));
check('посилання: HTTP великими', eq(splitLinks('HTTP://X.UA!'), [L('HTTP://X.UA'), T('!')]));
// MM-7h8 (Л2): голий домен — як у вебі й на сервері Медіори.
check('голий домен: example.com → https://', eq(splitLinks('example.com'), [L('https://example.com', 'example.com')]));
check('голий домен: шлях, крапка в кінці відрізана', eq(splitLinks('Сайт: medias.com.ua/price?x=1.'),
  [T('Сайт: '), L('https://medias.com.ua/price?x=1', 'medias.com.ua/price?x=1'), T('.')]));
check('голий домен: пошта — текст', eq(splitLinks('user@mail.com'), [T('user@mail.com')]));
check('голий домен: звіт.pdf — текст', eq(splitLinks('звіт.pdf'), [T('звіт.pdf')]));
check('голий домен: 1.5 — текст', eq(splitLinks('1.5'), [T('1.5')]));
check('голий домен: abc.comx — текст', eq(splitLinks('abc.comx'), [T('abc.comx')]));
check('голий домен: тест.com — текст', eq(splitLinks('тест.com'), [T('тест.com')]));
check('голий домен: example.comд — текст', eq(splitLinks('example.comд'), [T('example.comд')]));
check('голий домен: https://a.b — як було', eq(splitLinks('https://a.b'), [L('https://a.b')]));
check('голий домен: www.x.y — як було', eq(splitLinks('www.x.y'), [L('https://www.x.y', 'www.x.y')]));
check('голий домен: порт і дужки', eq(splitLinks('див. shop.example.org:8080/x, (site.io)'),
  [T('див. '), L('https://shop.example.org:8080/x', 'shop.example.org:8080/x'), T(', ('), L('https://site.io', 'site.io'), T(')')]));
check('голий домен: /path.com — текст', eq(splitLinks('/a/b.com'), [T('/a/b.com')]));
check("splitLinks(''), не-рядок → []", eq(splitLinks(''), []) && eq(splitLinks(null as unknown as string), []));
check('голий домен: двічі поспіль (lastIndex скинуто)', eq(splitLinks('a.ua'), splitLinks('a.ua')) && splitLinks('a.ua').length === 1);

// parseForwarded
const H = '· Олена · 01.12.2026 10:00\nТекст';
const fw = (src: string) => parseForwarded(`↪ Переслано з ${src} ${H}`);
check('переслано: особистий чат', eq(fw('особистого чату з Іван Петренко'),
  { author: 'Олена', at: '01.12.2026 10:00', source: 'Особистий чат · Іван Петренко', rest: 'Текст' }));
check('переслано: обговорення', fw('обговорення «План»')?.source === 'Обговорення «План»');
check('переслано: розмова', fw('розмови «Відділ»')?.source === 'Розмова «Відділ»');
check('переслано: група', fw('«Група А»')?.source === 'Група «Група А»');
check('переслано: без джерела', eq(parseForwarded(`↪ Переслано ${H}`), { author: 'Олена', at: '01.12.2026 10:00', source: null, rest: 'Текст' }));
check('переслано: невідоме джерело → null', fw('каналу Новини') === null);
check('переслано: тіло без \\n', eq(parseForwarded('↪ Переслано · Олена · 01.12.2026 10:00'), { author: 'Олена', at: '01.12.2026 10:00', source: null, rest: '' }));
check('переслано: не той перший рядок → null', parseForwarded('↪ Переслано вчора\nТекст') === null);
check('переслано: звичайне → null', parseForwarded('Привіт') === null && parseForwarded(null) === null);

// richBody і plainText
const M = (p: Partial<Message> = {}): Message => ({
  id: 1, conversation_id: 7, author: { user_id: 2, name: 'Олена', is_me: false, avatar_url: null }, body: 'Привіт', deleted: false,
  edited: false, created_at: '2026-12-08T10:00:00Z', reactions: [], mentions: {}, attachments: [], ...p,
});
const rich = M({ body: '↪ Переслано · Олена · 01.12.2026 10:00\nДив. www.test.ua, @[id:5] і @[id:9]\n```\nx @[id:5]\n```', mentions: { 5: 'www.test' } });
check('richBody: переслане + посилання + згадки + код', eq(richBody(rich), [
  { kind: 'forward', author: 'Олена', at: '01.12.2026 10:00', source: null },
  { kind: 'para', parts: [T('Див. '), L('https://www.test.ua', 'www.test.ua'), T(', '), T('@www.test'), T(' і '), T('@…')] },
  { kind: 'code', text: 'x @www.test' },
]));
check('richBody: ім\'я згадки www.test — не посилання', !JSON.stringify(richBody(M({ body: '@[id:5]', mentions: { 5: 'www.test' } }))).includes('link'));
check('richBody: inline', eq(richBody(M({ body: 'a `b` c' })), [{ kind: 'para', parts: [T('a '), I('b'), T(' c')] }]));
check('richBody: видалене → []', eq(richBody(M({ deleted: true, body: null })), []));
check('plainText: переслане з кодом', plainText(rich) === 'Переслано від Олена, 01.12.2026 10:00. Див. www.test.ua, @www.test і @…\nx @www.test');
check('plainText: без лапок', plainText(M({ body: 'a `b` c' })) === 'a b c');
check('plainText: звичайне', plainText(M()) === 'Привіт');

// safeHref
check('safeHref: https', safeHref('https://x.ua') === 'https://x.ua');
check('safeHref: HTTP://', safeHref('HTTP://X.UA') === 'HTTP://X.UA');
check('safeHref: ftp → null', safeHref('ftp://x.ua') === null);
check('safeHref: javascript: → null', safeHref('javascript:alert(1)') === null);

// MM-7e Б (Л12): фото в бульбашці й адреса вкладення.
const A = (mime_type: string | null, byte_size: number | null) => ({ id: 3, mime_type, original_filename: 'f', byte_size });
const MB = 1024 * 1024;
check('isInlineImage: jpeg 1 МБ', isInlineImage(A('image/jpeg', MB)));
// MM-7f (Л12): відео — mp4 і mov (регістр не важить), розмір не обмежуємо.
check('isPlayableVideo: mp4', isPlayableVideo(A('video/mp4', 900 * MB)));
check('isPlayableVideo: VIDEO/QUICKTIME', isPlayableVideo(A('VIDEO/QUICKTIME', null)));
check('isPlayableVideo: webm — ні', !isPlayableVideo(A('video/webm', MB)));
check('isPlayableVideo: mkv — ні', !isPlayableVideo(A('video/x-matroska', MB)));
check('isPlayableVideo: null — ні', !isPlayableVideo(A(null, MB)));
check('isInlineImage: IMAGE/PNG', isInlineImage(A('IMAGE/PNG', 10)));
check('isInlineImage: gif і webp', isInlineImage(A('image/gif', 10)) && isInlineImage(A('image/webp', 10)));
check('isInlineImage: heic — ні', !isInlineImage(A('image/heic', 10)));
check('isInlineImage: pdf — ні', !isInlineImage(A('application/pdf', 10)));
check('isInlineImage: 15 МБ — так', INLINE_IMAGE_MAX === 15 * MB && isInlineImage(A('image/png', 15 * MB)));
check('isInlineImage: 15 МБ + 1 — ні', !isInlineImage(A('image/png', 15 * MB + 1)));
check('isInlineImage: byte_size null — ні', !isInlineImage(A('image/png', null)));
check('isInlineImage: mime null — ні', !isInlineImage(A(null, 10)));
check('attachmentPath: inline', attachmentPath(42, true) === '/api/mediora/attachments/42/download?inline=1');
check('attachmentPath: файл', attachmentPath(42, false) === '/api/mediora/attachments/42/download');
check('messageLabel: фото і файл разом', messageLabel(M({
  body: 'Ось', created_at: 'x',
  attachments: [{ id: 1, mime_type: 'image/jpeg', original_filename: 'a.jpg', byte_size: 2048 }, { id: 2, mime_type: 'application/pdf', original_filename: 'b.pdf', byte_size: 2048 }],
})) === 'Олена: Ось. Фото: a.jpg. Файл: b.pdf, 2 КБ');
check('messageLabel: код у рядку — без лапок', messageLabel(M({ body: 'a `b` c', created_at: 'x' })) === 'Олена: a b c');

// MM-7g2 (Л8): posterEligible — відтворюване відео до 50 МБ включно.
check('posterEligible: межа 50 МБ', POSTER_MAX === 50 * MB);
check('posterEligible: mp4 10 МБ — так', posterEligible(A('video/mp4', 10 * MB)) === true);
check('posterEligible: mp4 рівно 50 МБ — так', posterEligible(A('video/mp4', 50 * MB)) === true);
check('posterEligible: mp4 51 МБ — ні', posterEligible(A('video/mp4', 51 * MB)) === false);
check('posterEligible: byte_size null — ні', posterEligible(A('video/mp4', null)) === false);
check('posterEligible: webm — ні', posterEligible(A('video/webm', 1 * MB)) === false);


// MM-7h (Л2): тип файлу — за MIME, невпізнаний — за розширенням.
const K = (mime_type: string | null, original_filename: string | null) => fileKind({ mime_type, original_filename });
check('fileKind: PDF за MIME', eq(K('application/pdf', 'x'), { kind: 'pdf', label: 'PDF', name: 'PDF' }));
check('fileKind: docx за MIME → word DOC', eq(K('application/vnd.openxmlformats-officedocument.wordprocessingml.document', 'a.docx'), { kind: 'word', label: 'DOC', name: 'Word' }));
check('fileKind: MIME з параметром і регістром', K('Application/PDF; charset=binary', null).kind === 'pdf');
check('fileKind: octet-stream + звіт.XLSX → excel XLS', eq(K('application/octet-stream', 'звіт.XLSX'), { kind: 'excel', label: 'XLS', name: 'Excel' }));
check('fileKind: text/csv → CSV', eq(K('text/csv', 'a'), { kind: 'excel', label: 'CSV', name: 'Excel' }));
check('fileKind: x-rar-compressed → RAR', eq(K('application/x-rar-compressed', 'a'), { kind: 'archive', label: 'RAR', name: 'архів' }));
check('fileKind: zip → ZIP', K('application/zip', 'a.zip').label === 'ZIP');
check('fileKind: null + a.7z → 7Z', K(null, 'a.7z').label === '7Z');
check('fileKind: pptx за розширенням → PPT', eq(K(null, 'a.pptx'), { kind: 'slides', label: 'PPT', name: 'PowerPoint' }));
check('fileKind: text/plain → TXT', eq(K('text/plain', 'a'), { kind: 'text', label: 'TXT', name: 'текст' }));
check('fileKind: audio/mpeg → audio без мітки', eq(K('audio/mpeg', 'a.mp3'), { kind: 'audio', label: '', name: 'аудіо' }));
check('fileKind: video/x-msvideo → video', eq(K('video/x-msvideo', 'a'), { kind: 'video', label: '', name: 'відео' }));
check('fileKind: image/heic → image', eq(K('image/heic', 'a'), { kind: 'image', label: '', name: 'зображення' }));
check('fileKind: null + a.cf → other CF', eq(K(null, 'a.cf'), { kind: 'other', label: 'CF', name: '' }));
check('fileKind: null + архів (без розширення) → other без мітки', eq(K(null, 'архів'), { kind: 'other', label: '', name: '' }));
check('fileKind: null + x.abcdef → other без мітки', eq(K(null, 'x.abcdef'), { kind: 'other', label: '', name: '' }));
check('fileKind: null + null → other', eq(K(null, null), { kind: 'other', label: '', name: '' }));

console.log(`${pass} PASS / ${fail} FAIL`);
if (fail) process.exitCode = 1;
