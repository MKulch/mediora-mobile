'use strict';
// Харнес хука block-duplicate-session (без залежностей).
// Запуск: node tools/hooks/block-duplicate-session.test.js → «block-duplicate-session: N PASS / 0 FAIL».

const fs = require('fs');
const os = require('os');
const path = require('path');
const { spawn, spawnSync } = require('child_process');

const HOOK = path.join(__dirname, 'block-duplicate-session.js');
const T = fs.mkdtempSync(path.join(os.tmpdir(), 'prompt-guard-test-'));
const DIR = path.join(T, 'marks');

let pass = 0;
let fail = 0;
function check(name, ok, extra) {
  if (ok) { pass++; return; }
  fail++;
  console.log('FAIL: ' + name + (extra ? ' — ' + extra : ''));
}

function env(dir) {
  // BC-1b: BILLING_PROMPT_GUARD_DIR має пріоритет у хуку — успадковане значення прибираємо, інакше тест писав би туди.
  const e = Object.assign({}, process.env, { MEDIORA_PROMPT_GUARD_DIR: dir || DIR });
  for (const k of Object.keys(e)) if (k.toUpperCase() === 'BILLING_PROMPT_GUARD_DIR') delete e[k];
  return e;
}
function run(stdin, dir, extraEnv) {
  const r = spawnSync(process.execPath, [HOOK], { input: stdin, env: Object.assign(env(dir), extraEnv || {}), encoding: 'utf8' });
  return { code: r.status, out: r.stdout, err: r.stderr };
}
function runPrompt(prompt, dir) {
  return run(JSON.stringify({ prompt, session_id: 'test-session' }), dir);
}
function runAsync(stdin) {
  return new Promise((resolve) => {
    const c = spawn(process.execPath, [HOOK], { env: env() });
    let out = '';
    c.stdout.on('data', (d) => { out += d; });
    c.on('close', (code) => resolve({ code, out }));
    c.stdin.end(stdin);
  });
}
function marks() {
  try { return fs.readdirSync(DIR).length; } catch (e) { return 0; }
}

const BODY = 'рядок тіла 1\nрядок тіла 2\nкінець';
const P2 = '# МОДЕЛЬ: Opus\n# ЗУСИЛЛЯ: low\n# СЕСІЯ: ТЕСТ-7 — EXECUTE, свіжа\n' + BODY;

async function main() {
  // (1) без «# СЕСІЯ:»
  let r = runPrompt('Просто питання\nбез шапки');
  check('(1) без маркера', r.code === 0 && r.out === '' && marks() === 0, JSON.stringify(r));

  // (2) маркер у 3-му рядку, перший запуск
  r = runPrompt(P2);
  check('(2) перший запуск', r.code === 0 && r.out === '' && marks() === 1, JSON.stringify(r));

  // (3) той самий промпт удруге
  r = runPrompt(P2);
  check('(3) повтор', r.code === 2 && r.err.includes('Повтор зупинено') && r.err.includes('ТЕСТ-7') && r.out === '', JSON.stringify(r));

  // (4) змінено один символ у тілі
  r = runPrompt(P2.replace('кінець', 'кінеці'));
  check('(4) змінений символ', r.code === 0 && r.out === '', JSON.stringify(r));

  // (5) \r\n і пробіли в кінці рядків
  r = runPrompt(P2.split('\n').map((l) => l + '  \t').join('\r\n'));
  check('(5) CRLF + хвостові пробіли', r.code === 2 && r.out === '', JSON.stringify(r));

  // (6) маркер лише в 10-му рядку
  const before6 = marks();
  r = runPrompt('1\n2\n3\n4\n5\n6\n7\n8\n9\n# СЕСІЯ: ПІЗНО-1 — x\n' + BODY);
  check('(6) маркер у 10-му рядку', r.code === 0 && r.out === '' && marks() === before6, JSON.stringify(r));

  // (7) зламаний JSON
  r = run('{не json');
  check('(7) зламаний JSON', r.code === 0 && r.out === '', JSON.stringify(r));

  // (8) гонка — 5 раундів
  for (let i = 0; i < 5; i++) {
    const stdin = JSON.stringify({ prompt: '# СЕСІЯ: ГОНКА-' + i + ' — x\nтіло ' + i + ' ' + Date.now() });
    const [a, b] = await Promise.all([runAsync(stdin), runAsync(stdin)]);
    const codes = [a.code, b.code].sort().join(',');
    check('(8) гонка #' + (i + 1), codes === '0,2' && a.out === '' && b.out === '', codes);
  }

  // (9) прибирання за віком
  const old = path.join(DIR, 'old0000000000000.json');
  const fresh = path.join(DIR, 'fresh000000000000.json');
  fs.writeFileSync(old, '{}');
  fs.writeFileSync(fresh, '{}');
  const day = 24 * 60 * 60;
  const now = Date.now() / 1000;
  fs.utimesSync(old, now - 15 * day, now - 15 * day);
  fs.utimesSync(fresh, now - 1 * day, now - 1 * day);
  runPrompt('# СЕСІЯ: ПРИБИРАННЯ — x\n' + Date.now());
  check('(9) старша за 14 днів зникла', !fs.existsSync(old));
  check('(9) 1 день — лишилась', fs.existsSync(fresh));

  // (10) тека позначок — це файл
  const notDir = path.join(T, 'not-a-dir');
  fs.writeFileSync(notDir, 'x');
  r = runPrompt(P2 + '\nунікальне ' + Date.now(), notDir);
  check('(10) тека недоступна', r.code === 0 && r.out === '', JSON.stringify(r));

  // (11) вставка в обгортці застосунку з різним id — той самий відбиток
  const wrap = (id, text) => '\n\n<pasted_content id="' + id + '">\n' + text + '\n</pasted_content id="' + id + '">\n';
  const P11 = '# МОДЕЛЬ: Sonnet\n# ЗУСИЛЛЯ: medium\n# СЕСІЯ: ОБГОРТКА-11 — EXECUTE\nтіло 11 ' + Date.now();
  r = runPrompt(wrap('ea09', P11));
  check('(11) обгортка, перший запуск', r.code === 0 && r.out === '', JSON.stringify(r));
  r = runPrompt(wrap('ce87', P11));
  check('(11) обгортка з іншим id — повтор', r.code === 2 && r.err.includes('ОБГОРТКА-11') && r.out === '', JSON.stringify(r));

  // (12) обгорнутий текст, «# СЕСІЯ:» — 3-й рядок вмісту → позначка створена
  const before12 = marks();
  r = runPrompt(wrap('ab12', '# МОДЕЛЬ: Opus\n# ЗУСИЛЛЯ: low\n# СЕСІЯ: ШАПКА-12 — x\nтіло 12 ' + Date.now()));
  check('(12) шапка знайдена в обгортці', r.code === 0 && marks() === before12 + 1, JSON.stringify(r) + ' marks=' + marks());

  // (13) вставка + дописаний людиною рядок поза тегом
  const P13 = '# СЕСІЯ: ДОПИС-13 — EXECUTE\nтіло 13 ' + Date.now();
  r = runPrompt(wrap('aa11', P13) + '\nпродовжуй');
  check('(13) вставка + допис, перший', r.code === 0 && r.out === '', JSON.stringify(r));
  r = runPrompt(wrap('bb22', P13) + '\nпродовжуй');
  check('(13) інший id + той самий допис — повтор', r.code === 2 && r.out === '', JSON.stringify(r));
  r = runPrompt(wrap('cc33', P13) + '\nінший допис');
  check('(13) інший допис — проходить', r.code === 0 && r.out === '', JSON.stringify(r));

  // (14) уся шапка після «СЕСІЯ:» у повідомленні
  const P14 = '# СЕСІЯ: EXECUTE, свіжа, локальна — щось\nтіло 14 ' + Date.now();
  runPrompt(P14);
  r = runPrompt(P14);
  check('(14) повна шапка в stderr', r.code === 2 && r.err.includes('сесія EXECUTE, свіжа, локальна — щось)'), JSON.stringify(r));

  // (15) «# СЕСІЯ:» лише в 8-му непорожньому рядку (з порожніми між ними) → позначки немає
  const before15 = marks();
  r = runPrompt('1\n\n2\n3\n\n4\n5\n6\n7\n\n# СЕСІЯ: ПІЗНО-15 — x\nтіло ' + Date.now());
  check('(15) маркер у 8-му непорожньому рядку', r.code === 0 && r.out === '' && marks() === before15, JSON.stringify(r));

  // (16) BC-1b (П6): обидві змінні на різні теки — позначка лягає в теку BILLING_PROMPT_GUARD_DIR, MEDIORA_ — запасна.
  const BDIR = path.join(T, 'billing-marks');
  const MDIR = path.join(T, 'mediora-marks');
  const P16 = '# СЕСІЯ: ІМЕНА-16 — x\nтіло 16 ' + Date.now();
  r = run(JSON.stringify({ prompt: P16 }), MDIR, { BILLING_PROMPT_GUARD_DIR: BDIR });
  const cnt = (d) => { try { return fs.readdirSync(d).length; } catch (e) { return 0; } };
  check('(16) обидві змінні — позначка в теці BILLING_', r.code === 0 && cnt(BDIR) === 1 && cnt(MDIR) === 0,
    JSON.stringify(r) + ' billing=' + cnt(BDIR) + ' mediora=' + cnt(MDIR));
}

main()
  .catch((e) => { fail++; console.log('FAIL: виняток харнесу — ' + (e && e.stack || e)); })
  .finally(() => {
    try { fs.rmSync(T, { recursive: true, force: true }); } catch (e) { /* мовчки */ }
    console.log('block-duplicate-session: ' + pass + ' PASS / ' + fail + ' FAIL');
    process.exit(fail ? 1 : 0);
  });
