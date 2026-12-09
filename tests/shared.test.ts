// MM-7h5 Т1 (Л7, Л9): ядро «Медіа · Файли · Посилання». Запуск: node --experimental-strip-types tests/shared.test.ts
import {
  fileMeta, groupByMonth, isVideoItem, linkRows, mediaPlan, mergeShared, monthLabel, parseShared, toAttachment, type SharedFile, type SharedLink,
} from '../src/messenger/sharedCore.ts';

let pass = 0;
let fail = 0;
function check(name: string, ok: boolean): void {
  if (ok) pass++;
  else { fail++; console.log('FAIL: ' + name); }
}
const eq = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b);

const FILE = {
  id: 7, original_filename: 'звіт.pdf', mime_type: 'application/pdf', byte_size: 2048, message_id: 70,
  created_at: '2026-12-09T10:00:00Z', author: { id: 3, name: 'Олена' },
};
const LINK = { id: 71, body: 'див. https://a.ua/x', created_at: '2026-12-09T10:00:00Z', author: { id: 3, name: 'Олена' } };

// parseShared
const media = parseShared('media', { items: [FILE, { ...FILE, id: '8' }, { ...FILE, id: 9, message_id: null }, { ...FILE, id: 10, created_at: 5 }, null],
  next_before: 7, has_more: true });
check('parseShared media: валідний рядок', media !== null && eq(media.items, [FILE]));
check('parseShared: рядок без числового id / message_id / created_at — пропущено', media?.items.length === 1);
check('parseShared: next_before / has_more', media?.nextBefore === 7 && media?.hasMore === true);
const files = parseShared('files', { items: [{ ...FILE, original_filename: null, byte_size: 'x', author: null }], next_before: null, has_more: false });
check('parseShared files: null-поля', eq(files?.items[0], { ...FILE, original_filename: null, byte_size: null, author: { id: null, name: null } }));
check('parseShared files: next_before null, has_more false', files?.nextBefore === null && files?.hasMore === false);
const links = parseShared('links', { items: [LINK, { id: 72, created_at: 't' }, { body: 'x', created_at: 't' }], has_more: 'true' });
check('parseShared links: без body / id — пропущено', eq(links?.items, [LINK]));
check("parseShared links: has_more 'true' → false", links?.hasMore === false);
check('parseShared: кривий корінь → null', parseShared('media', null) === null && parseShared('links', []) === null && parseShared('files', { items: 1 }) === null);

// linkRows
const L = (body: string, id = 1): SharedLink => ({ id, body, created_at: '2026-12-09T10:00:00Z', author: { id: null, name: null } });
const two = linkRows([L('https://a.ua і http://b.ua/c.', 5)]);
check('linkRows: два посилання — два рядки', eq(two.map((x) => x.href), ['https://a.ua', 'http://b.ua/c']));
check('linkRows: ключі <id>:<n>', eq(two.map((x) => x.key), ['5:0', '5:1']));
check('linkRows: msg — посилання на повідомлення', two[0].msg.id === 5);
check('linkRows: www. → https://', linkRows([L('www.example.com')])[0]?.href === 'https://www.example.com');
check('linkRows: javascript: — пропущено', eq(linkRows([L('javascript:alert(1) і ftp://x.ua')]), []));
check('linkRows: без посилань → []', eq(linkRows([L('просто текст')]), []));
// MM-7h8 (Л2): голий домен — один рядок; пошта — ні.
{
  const bare = linkRows([L('Прайс: medias.com.ua, пиши на a@b.com', 11)]);
  check('linkRows: голий домен — один рядок', bare.length === 1 && bare[0].href === 'https://medias.com.ua' && bare[0].text === 'medias.com.ua');
}
// MM-7h7 (Л2): елемент «Медіа» / «Файлів» (без body) у linkRows — без винятку, 0 рядків.
{
  let rows: unknown[] | null = null;
  try { rows = linkRows([FILE as unknown as SharedLink, L('https://c.ua', 9)]); } catch { rows = null; }
  check('linkRows: елемент без body — без винятку', rows !== null);
  check('linkRows: елемент без body — 0 рядків від нього', rows !== null && rows.length === 1);
}

// monthLabel
check('monthLabel: грудень', monthLabel('2026-12-15T12:00:00') === 'Грудень 2026');
check('monthLabel: січень', monthLabel('2027-01-15T12:00:00') === 'Січень 2027');
check('monthLabel: невалідна → «Без дати»', monthLabel('учора') === 'Без дати');

// groupByMonth
const at = (created_at: string, id: number) => ({ id, created_at });
const groups = groupByMonth([at('2026-12-20T12:00:00', 1), at('2026-12-02T12:00:00', 2), at('2026-11-30T12:00:00', 3), at('2026-12-01T12:00:00', 4)]);
check('groupByMonth: сусідні одного місяця — одна група', groups[0].items.length === 2);
check('groupByMonth: порядок вхідний', eq(groups.map((g) => g.label), ['Грудень 2026', 'Листопад 2026', 'Грудень 2026']));
check('groupByMonth: ключі різні', new Set(groups.map((g) => g.key)).size === 3);
check('groupByMonth: порожньо → []', eq(groupByMonth([]), []));

// mergeShared
check('mergeShared: повтор — раз, порядок a потім нові з b', eq(mergeShared([{ id: 1 }, { id: 2 }], [{ id: 2 }, { id: 3 }]).map((x) => x.id), [1, 2, 3]));

// toAttachment, fileMeta
check('toAttachment', eq(toAttachment(FILE as SharedFile), { id: 7, mime_type: 'application/pdf', original_filename: 'звіт.pdf', byte_size: 2048 }));
const now = new Date('2026-12-09T18:00:00');
const day = (iso: string) => new Date(iso);
check('fileMeta: розмір · автор · час', fileMeta({ ...FILE, created_at: day('2026-12-09T09:05:00').toISOString() }, now) === '2 КБ · Олена · 09:05');
check('fileMeta: без автора — без зайвого « · »', fileMeta({ ...FILE, author: { id: null, name: null }, created_at: day('2026-12-09T09:05:00').toISOString() }, now) === '2 КБ · 09:05');
check('fileMeta: без розміру й автора', fileMeta({ ...FILE, byte_size: null, author: { id: null, name: null }, created_at: 'x' }, now) === '');

// MM-7h6 (Л4): isVideoItem, mediaPlan
check('isVideoItem: video/mp4', isVideoItem({ mime_type: 'video/mp4' }));
check('isVideoItem: регістр і параметри mime', isVideoItem({ mime_type: 'VIDEO/WebM; codecs=vp9' }));
check('isVideoItem: пробіли', isVideoItem({ mime_type: ' video/3gpp ' }));
check('isVideoItem: image/png — ні', !isVideoItem({ mime_type: 'image/png' }));
check('isVideoItem: null — ні', !isVideoItem({ mime_type: null }));
check('isVideoItem: application/video — ні', !isVideoItem({ mime_type: 'application/video' }));
const M = (id: number, mime_type: string): SharedFile => ({ ...FILE, id, mime_type });
const plan = mediaPlan([M(1, 'image/png'), M(2, 'video/mp4'), M(3, 'video/webm'), M(4, 'image/jpeg')]);
check('mediaPlan: viewer — картинка, mp4, картинка у вхідному порядку, без webm', eq(plan.viewer.map((x) => x.id), [1, 2, 4]));
check('mediaPlan: at картинки після webm = 2', plan.at.get(4) === 2 && plan.at.get(1) === 0 && plan.at.get(2) === 1);
check('mediaPlan: webm — немає в at', !plan.at.has(3) && plan.at.size === 3);

console.log(`${pass} PASS / ${fail} FAIL`);
if (fail) (globalThis as unknown as { process: { exitCode: number } }).process.exitCode = 1;
