// MM-7h3 Т1 (Л7): ядро пошуку повідомлень. Запуск: node --experimental-strip-types tests/search.test.ts
import {
  MIN_QUERY, mergeResults, parseResults, resultTitle, searchText, snippet, type Found,
} from '../src/messenger/searchCore.ts';

let pass = 0;
let fail = 0;
function check(name: string, ok: boolean): void {
  if (ok) pass++;
  else { fail++; console.log('FAIL: ' + name); }
}
const eq = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b);

check('MIN_QUERY = 3', MIN_QUERY === 3);

// parseResults
const full = {
  id: 41, conversation_id: 7, conversation_title: 'Бухгалтерія',
  author: { user_id: 5, name: 'Олена', avatar_url: '/a/5.jpg' }, body: 'Звіт готовий', created_at: '2026-12-08T10:00:00Z',
};
const r = parseResults({
  results: [full, { conversation_id: 7, body: 'без id', created_at: 'x' }, { id: 3, conversation_id: '7', body: 'x', created_at: 'x' },
    { id: 4, conversation_id: 7, body: null, created_at: 'x' }, { id: 6, conversation_id: 8, conversation_title: null, author: null, body: 'b', created_at: 'y' }],
  next_before: 6, has_more: true,
});
check('parseResults: не null', r !== null);
if (r) {
  check('parseResults: повний рядок', eq(r.results[0], full));
  check('parseResults: рядки без id / з рядковим conversation_id / без body — пропущено', eq(r.results.map((x) => x.id), [41, 6]));
  check('parseResults: автор null → поля null', eq(r.results[1].author, { user_id: null, name: null, avatar_url: null }));
  check('parseResults: conversation_title null', r.results[1].conversation_title === null);
  check('parseResults: next_before', r.nextBefore === 6);
  check('parseResults: has_more', r.hasMore === true);
}
const last = parseResults({ results: [], next_before: null, has_more: false });
check('parseResults: остання сторінка', last !== null && last.nextBefore === null && last.hasMore === false);
check('parseResults: кривий корінь → null', parseResults(null) === null && parseResults({ items: [] }) === null && parseResults([]) === null);

// searchText
check('searchText: згадка → @…', searchText('Привіт, @[id:12], глянь') === 'Привіт, @…, глянь');
check('searchText: код у рядку без лапок', searchText('запусти `npm ci` зараз') === 'запусти npm ci зараз');
check('searchText: блок коду без лапок', !searchText('дивись:\n```\nconst a = 1;\n```\nок').includes('`'));
check('searchText: блок коду — текст лишився', searchText('дивись:\n```\nconst a = 1;\n```\nок').includes('const a = 1;'));
check('searchText: переслане без заголовка', searchText('↪ Переслано · Олена · 01.12.2026 10:00\nЗвіт готовий') === 'Звіт готовий');
check('searchText: переноси й пробіли → один пробіл', searchText('рядок 1\n\n  рядок   2') === 'рядок 1 рядок 2');

// snippet
const long = 'а'.repeat(200) + 'Звіт' + 'б'.repeat(200);
const s1 = snippet(long, 'звіт');
check('snippet: збіг посередині — «…» з обох боків', s1.before.startsWith('…') && s1.after.endsWith('…'));
check('snippet: match у регістрі оригіналу', s1.match === 'Звіт');
check('snippet: вікно ≤ max + 2 «…»', (s1.before + s1.match + s1.after).length <= 122);
const s2 = snippet('Квартальний звіт за грудень', 'ЗВІТ');
check('snippet: без регістру кирилицею (ЗВІТ / звіт)', s2.match === 'звіт' && s2.before === 'Квартальний ' && s2.after === ' за грудень');
const s3 = snippet('Звіт готовий', 'звіт');
check('snippet: «Звіт» за запитом «звіт»', s3.match === 'Звіт' && s3.before === '' && s3.after === ' готовий');
check('snippet: короткий текст — без «…»', !(s3.before + s3.after).includes('…'));
check('snippet: немає збігу — перші max знаків', eq(snippet('коротко', 'інше'), { before: 'коротко', match: '', after: '' }));
check('snippet: немає збігу в довгому — обрізано з «…»', snippet(long, 'щось', 50).before === 'а'.repeat(50) + '…');

// resultTitle
const f = (o: Partial<Found>): Found => ({ ...full, ...o } as Found);
const chats = [{ id: 7, title: 'Бухгалтерія' }, { id: 8, title: 'Олена Коваль' }];
check('resultTitle: є conversation_title', resultTitle(f({ conversation_title: 'Група А' }), chats) === 'Група А');
check('resultTitle: null + є в списку', resultTitle(f({ conversation_title: null, conversation_id: 8 }), chats) === 'Олена Коваль');
check('resultTitle: null + немає → «Особиста розмова»', resultTitle(f({ conversation_title: null, conversation_id: 99 }), chats) === 'Особиста розмова');

// mergeResults
const m = mergeResults([f({ id: 50 }), f({ id: 40 })], [f({ id: 40 }), f({ id: 30 })]);
check('mergeResults: повтор за id — раз', m.length === 3);
check('mergeResults: новіші першими', eq(m.map((x) => x.id), [50, 40, 30]));

console.log(`${pass} PASS / ${fail} FAIL`);
if (fail) (globalThis as unknown as { process: { exitCode: number } }).process.exitCode = 1;
