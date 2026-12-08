// MM-7f2 Т1 (Л6): файли з розмови — ім'я, підтеки кешу, прибирання, тип. Запуск: node --experimental-strip-types tests/files.test.ts
import { cacheDirName, FILE_CACHE_MAX_AGE, safeFileName, shareMime, staleDirs } from '../src/media/fileCore.ts';

let pass = 0;
let fail = 0;
function check(name: string, ok: boolean): void {
  if (ok) pass++;
  else { fail++; console.log('FAIL: ' + name); }
}
const eq = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b);

// safeFileName — заборонені символи.
check('/ прибрано', safeFileName('a/b.pdf', 7) === 'ab.pdf');
check('\\ прибрано', safeFileName('a\\b.pdf', 7) === 'ab.pdf');
check('../../x → x', safeFileName('../../x', 7) === 'x');
check(':*?"<>| прибрано', safeFileName('a:*?"<>|b.txt', 7) === 'ab.txt');
check('керівні прибрано', safeFileName('a\u0000b\u001fc\u007fd.txt', 7) === 'abcd.txt');
check('перенос рядка прибрано', safeFileName('a\nb.txt', 7) === 'ab.txt');
// Краї, порожнє.
check('пробіли й крапки з країв', safeFileName('  .звіт.pdf. ', 7) === 'звіт.pdf');
check('null → file-7', safeFileName(null, 7) === 'file-7');
check("'' → file-7", safeFileName('', 7) === 'file-7');
check("'...' → file-7", safeFileName('...', 7) === 'file-7');
check("'..' → file-7", safeFileName('..', 7) === 'file-7');
check("'/' → file-7", safeFileName('/', 7) === 'file-7');
// Кирилиця.
check('кирилиця зберігається', safeFileName('Договір №5 (копія).docx', 7) === 'Договір №5 (копія).docx');
// Довге ім'я.
const long = safeFileName('я'.repeat(150) + '.pdf', 7);
check('150 знаків → ≤ 100', Array.from(long).length <= 100);
check('150 знаків → закінчується .pdf', long.endsWith('.pdf'));
check('150 знаків → основа збережена', long.startsWith('яяя'));
check('рівно 100 — без змін', safeFileName('a'.repeat(96) + '.pdf', 7) === 'a'.repeat(96) + '.pdf');
const noExt = safeFileName('b'.repeat(150), 7);
check('без розширення → 100', noExt === 'b'.repeat(100));
const bigExt = safeFileName('c'.repeat(150) + '.' + 'x'.repeat(20), 7);
check('розширення понад 10 — не зберігається окремо, ≤ 100', Array.from(bigExt).length <= 100);

// cacheDirName.
check('cacheDirName', cacheDirName(42, 1700000000000) === '1700000000000_42');

// staleDirs.
const NOW = 1_800_000_000_000;
const DAY = FILE_CACHE_MAX_AGE;
check('FILE_CACHE_MAX_AGE = доба', DAY === 86_400_000);
check('рівно доба — ні', eq(staleDirs([`${NOW - DAY}_1`], NOW, DAY), []));
check('доба + 1 мс — так', eq(staleDirs([`${NOW - DAY - 1}_1`], NOW, DAY), [`${NOW - DAY - 1}_1`]));
check('свіже — ні', eq(staleDirs([`${NOW - 1000}_2`], NOW, DAY), []));
check('чуже ім\'я — так', eq(staleDirs(['foo', 'x_1', '12_ab'], NOW, DAY), ['foo', 'x_1', '12_ab']));
check('суміш — лише старе й чуже', eq(staleDirs([`${NOW}_3`, `${NOW - 2 * DAY}_4`, 'tmp'], NOW, DAY), [`${NOW - 2 * DAY}_4`, 'tmp']));

// shareMime.
check('shareMime(null) → undefined', shareMime(null) === undefined);
check("shareMime('') → undefined", shareMime('') === undefined);
check("shareMime('Application/PDF') → 'application/pdf'", shareMime('Application/PDF') === 'application/pdf');
check("shareMime('image/jpeg')", shareMime('image/jpeg') === 'image/jpeg');

console.log(`${pass} PASS / ${fail} FAIL`);
if (fail) (globalThis as unknown as { process: { exitCode: number } }).process.exitCode = 1;
