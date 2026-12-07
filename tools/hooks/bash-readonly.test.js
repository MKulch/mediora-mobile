'use strict';
// Харнес класифікатора read-only Bash і хука approve-readonly-bash (без залежностей).
// Запуск: node tools/hooks/bash-readonly.test.js → «N PASS / 0 FAIL».

const path = require('path');
const { spawnSync } = require('child_process');
const { classify } = require('./bash-readonly');

const ROOT = path.resolve(__dirname, '..', '..');
const HOOK = path.join(__dirname, 'approve-readonly-bash.js');
const fs = require('fs');
const os = require('os');
const T = fs.mkdtempSync(path.join(os.tmpdir(), 'hook-misses-'));
const BT = '`';
// БІЛІНГ (BC-0b): виняток «харнес» читає .env через dotenv. Поки в репо немає package.json / node_modules і .env дева,
// allow-кейси харнесу недоказові — вони йдуть у SKIP із підрахунком, а не у FAIL. Не-allow кейси .env без dotenv
// проходять з тієї ж причини (недискримінативні, правило 117) — зняти SKIP, щойно з'явиться dotenv.
const HAS_DOTENV = (() => { try { require.resolve('dotenv', { paths: [__dirname] }); return true; } catch (e) { return false; } })();
const ROOT_ENV = HAS_DOTENV && fs.existsSync(path.join(ROOT, '.env'));
let skipN = 0;
function checkIf(cond, why, name, ok, extra) {
  if (!cond) { skipN++; console.log('SKIP ' + name + ' (' + why + ')'); return; }
  check(name, ok, extra);
}

// Ф5 — дослівно (бектики підставлено через ${BT}, решта байтів — як у сесії).
const F5 = [
  String.raw`cd /c/Work/mediora-mobile/tools/hooks && F=bash-readonly.test.js; sed -n '136,147p' $F | cut -c1-330; echo ----; sed -n '391p;399p' $F; echo ----; sed -n '153p' $F | cut -c200-700`,
  String.raw`git branch --show-current && git fetch -q && git rev-parse HEAD origin/main && git merge-base --is-ancestor af66c0c HEAD && echo ANC_OK; echo "cached:"; git diff --cached --stat; echo "status:"; git status --porcelain; echo "pp diff:"; git diff --stat -- PROJECT_PLAN.md; for n in 113 123 134; do echo "$n: $(grep -cE "^$n\. " RULES.md)"; done`,
  String.raw`awk -v n=123 'index($0, n". ")==1 {p=1; print; next} p && /^[0-9]+(а)?\. / {exit} p' RULES.md | head -c 3000; echo; echo ===; f=docs/sofi/SOFI.md; for s in 'на проді — з наступним накатом.' 'спершу кнопка-посилання, шлях меню — запасний;' 'автоперевірки (слово «картк…», «ви адміністратор»)' 'Картка ${BT}docs/features/tasks/bitrix-import.md${BT} (від контуру Bitrix) — у корпусі Софі на деві; на проді — з наступним накатом.' '## 7. Послідовність блоків' '## 8. Метрики й евали' '## 15. Наступні кроки' '## 16. Розвідка фундаменту'; do echo "$(grep -c -F -- "$s" $f) :: $s"; done; echo ===; for s in 'далі — ${BT}messenger_qa@7${BT}, маршрути карток, вкладки «Налаштування → Софі» (+ «Оцінки»). Усе — ${BT}docs/sofi/SOFI.md${BT}.' '${BT}docs: накати 01.10 (ніч — Софі і Bitrix 153/154; день — особи 158), підсумок контуру Bitrix, журнал Софі${BT} (2026-10-01)'; do echo "$(grep -c -F -- "$s" PROJECT_PLAN.md) :: $s"; done; grep -n -F -e '## 7. Послідовність блоків' -e '## 8. Метрики й евали' -e '## 15. Наступні кроки' -e '## 16. Розвідка фундаменту' -e 'на проді — з наступним накатом.' $f`,
];

// Ф2 (промпт власника 2026-10-01) — дослівно: глоб без лапок у значенні grep --include=.
const F2 = String.raw`grep -n -E 'crumbs|page__title|svelte:head|isAdmin|role|getModuleState|<div class="page"' web/src/routes/settings/sofi/console/+page.svelte | head -20; echo ---; grep -n -E 'getSofiGaps|listGaps|errorText|status === 404|\$effect|export|\$props|id="gaps"|Card ' web/src/lib/sofi/settings/SofiGapsSettings.svelte | head; echo ---; grep -n -i 'sofi' web/src/routes/settings/+page.svelte; echo ---; grep -n 'sofi_' web/src/lib/notificationLinks.ts; echo ---; grep -rln 'Простори' web/src/routes/work-items web/src/lib --include=*.svelte | head`;

// Ф2 (промпт власника 2026-10-01, коло 2) — дослівно: node --check у ланцюжку.
const F2B = String.raw`cd C:/Work/mediora-mobile && ls migrations | grep -E '^15[0-9]|^16'; grep -ln "CREATE TABLE IF NOT EXISTS work_item_statuses\|CREATE TABLE work_item_statuses" migrations/*.sql; grep -n "in_progress\|deferred\|'done'" migrations/*work_item*.sql | head; node --check tools/hooks/block-git-danger.js && node --check tools/hooks/block-prod-paths.js && node --check tools/hooks/bash-readonly.js && node --check tools/hooks/block-duplicate-session.js && node --check tools/hooks/notify.js && echo OK`;

const ALLOW = F5.concat([
  F2,
  F2B,
  'node -c tools/hooks/bash-readonly.js',
  'echo "exit=$?"; echo rc=$?',
  'git status --porcelain -uall',
  'git status -uno',
  'git -C C:/Work/mediora-mobile diff -- tools/hooks/bash-readonly.js',
  'git -C tools log -1 -- hooks/bash-readonly.js',
  'git --no-pager -C . log -1',
  'grep -rn x tools/hooks --exclude-dir=node* --exclude=*.md',
  String.raw`awk -v n=157 'index($0, n". ")==1 {p=1; print; next} p && /^[0-9]+(а)?\. / {exit} p' RULES.md`,
  String.raw`awk '/^## 6\. Поточна позиція/{p=1} /^## 7\./{p=0} p' PROJECT_PLAN.md > /tmp/pp6.txt; wc -c /tmp/pp6.txt`,
  String.raw`grep -o '^[A-Z_][A-Z0-9_]*=' .env`,
  String.raw`grep -c '^ANTHROPIC_API_KEY=' .env`,
  'grep -rn foo lib/',
  'git log --oneline -5',
  'git --no-pager log -1',
  'cd docs && grep -c x ../RULES.md',
  'diff RULES.md CLAUDE.md',
  'rg -n foo tools/hooks',
]);

const DENY = String.raw`sed -i 's/a/b/' RULES.md
sed -n '1p;w /tmp/x' RULES.md
sed -n '1e ls' RULES.md
awk 'BEGIN{system("ls")}'
awk '{print > "out.txt"}' RULES.md
awk '{print | "sh"}' RULES.md
awk -f p.awk RULES.md
grep x RULES.md > out.txt
grep x RULES.md | sh
grep x RULES.md | tee out
echo $(rm -rf x)
echo ${BT}whoami${BT}
F=x; rm $F
PATH=/tmp; ls
F=/c/Users; cat $F/a
cat ../../x
cat ~/.ssh/id_rsa
cat .env
sed -n 1p .env
grep -o '.*' .env
git push
git -c core.pager=sh log
git fetch --upload-pack=x origin
git branch -D x
git diff --output=x
rg --pre sh x
sort -o RULES.md RULES.md
find . -delete
cd /tmp && ls
ls & ls
for f in $(ls); do cat $f; done
echo $HOME
bash -c 'ls'
xargs cat
X=1 grep x RULES.md
grep -c '^anthropic_key=' .env
grep -c -i '^ANTHROPIC_API_KEY=' .env
git cat-file -p HEAD:.env
cat '.env::$DATA'
cat '.env '
awk 'BEGIN{print "x" > "tmp/hook-probe.txt"}'
grep -c x /c/Mediora/app/server.js
diff -N . web
diff . web
grep -r x /tmp/x
find /tmp/x
rg -g .env KEY .
rg x /tmp/x
grep -rln x tools/hooks --include=../x
grep -rln x tools/hooks --include=/c/x
grep -rln x tools/hooks --include=../*.js
grep -rln x tools/hooks --include=/c/*.js
grep -rln x tools/hooks --exclude-dir='a\b'
grep -rn x --include=*.svelte
grep -rn x tools/hooks --include *.js
grep -n x --file=*.txt
grep -n x RULES.md --label=*.md
node --check --require x a.js
node --require x --check a.js
node -e 1
node -p 1
node --check a.js b.js
node --check ../x.js
node --check /c/x.js
node --check a.txt
node a.js
node --check /tmp/x.js
node --check .env.js
node --check *.js
node --import x a.js
node -c
node --check -- a.js
node --check --require=x.js
cat $?
grep $? RULES.md
for f in $?; do echo $f; done
F=$?; echo $F
$? x
git diff -uall
git log -uall
git status -ufoo
git -C .. log
git -C /c/x log
git -C tools/hooks/bash-readonly.js log
git -C . -C tools log
git -C . -c core.pager=sh log
git -C . --git-dir=x log
git -C`.split('\n');

let pass = 0;
let failN = 0;
function check(name, cond, extra) {
  if (cond) pass++;
  else { failN++; console.log('FAIL ' + name + (extra ? ' :: ' + extra : '')); }
}

for (const c of ALLOW) {
  const r = classify(c, { root: ROOT, cwd: ROOT });
  check('allow: ' + c.slice(0, 70), r.ok, r.reason);
}
for (const c of DENY) {
  const r = classify(c, { root: ROOT, cwd: ROOT });
  check('deny: ' + c, !r.ok, r.reason);
}
{
  const prev = process.env.NODE_OPTIONS;
  process.env.NODE_OPTIONS = '--require ./x.js';
  check('node --check with NODE_OPTIONS → not proven', !classify('node -c tools/hooks/bash-readonly.js', { root: ROOT, cwd: ROOT }).ok);
  if (prev === undefined) delete process.env.NODE_OPTIONS; else process.env.NODE_OPTIONS = prev;
  process.env.NODE_V8_COVERAGE = '/c/x';
  check('node --check with NODE_V8_COVERAGE → not proven', !classify('node -c tools/hooks/bash-readonly.js', { root: ROOT, cwd: ROOT }).ok);
  delete process.env.NODE_V8_COVERAGE;
}
// node --check: лише наявний звичайний файл (тека x.js → package.json "main" читав би чужий файл).
fs.writeFileSync(path.join(T, 'a.mjs'), '');
fs.writeFileSync(path.join(T, 'b.cjs'), '');
fs.mkdirSync(path.join(T, 'evil.js'));
fs.writeFileSync(path.join(T, 'evil.js', 'package.json'), '{"main":"../.env"}');
check('node --check .mjs/.cjs → allow', classify('node --check a.mjs; node -c b.cjs', { root: T, cwd: T }).ok);
check('node --check dir.js → not proven', !classify('node --check evil.js', { root: T, cwd: T }).ok);
check('node --check missing file → not proven', !classify('node --check c.js', { root: T, cwd: T }).ok);
fs.rmSync(path.join(T, 'evil.js'), { recursive: true, force: true });
// неявний gitdir (HEAD + objects) усередині кореня — git читав би його config.
fs.mkdirSync(path.join(T, 'bare', 'objects'), { recursive: true });
fs.writeFileSync(path.join(T, 'bare', 'HEAD'), 'ref: refs/heads/main\n');
fs.mkdirSync(path.join(T, '.git'));
check('git -C into bare gitdir → not proven', !classify('git -C bare status', { root: T, cwd: T }).ok);
check('cd into bare gitdir; git → not proven', !classify('cd bare && git status', { root: T, cwd: T }).ok);
fs.rmSync(path.join(T, 'bare'), { recursive: true, force: true });
fs.rmSync(path.join(T, '.git'), { recursive: true, force: true });
// git -C переносить перевірку репо в цільову теку: вкладене репо (чужий конфіг) — не доведено.
fs.mkdirSync(path.join(T, 'nested', '.git'), { recursive: true });
fs.mkdirSync(path.join(T, '.git'));
check('git in temp root repo → allow (control)', classify('git log -1', { root: T, cwd: T }).ok);
check('git -C into nested repo → not proven', !classify('git -C nested log -1', { root: T, cwd: T }).ok);
fs.rmSync(path.join(T, 'nested'), { recursive: true, force: true });
fs.rmSync(path.join(T, '.git'), { recursive: true, force: true });
check('empty root',!classify('ls', { root: '', cwd: ROOT }).ok);
check('cwd outside root', !classify('ls', { root: ROOT, cwd: path.dirname(ROOT) }).ok);
check('too long', !classify('echo ' + 'a'.repeat(10001), { root: ROOT, cwd: ROOT }).ok);

// Виняток «харнес» (правило 209): робочий корінь (.env тут — дев) і тимчасовий git-корінь H.
for (const c of ['node tests/hooks-harness.js', 'node tests/hooks-harness.js --child x_1:2=3',
  'node tests/hooks-harness.js 2>&1 | tail -20', 'cd tests && node hooks-harness.js']) {
  const res = classify(c, { root: ROOT, cwd: ROOT });
  checkIf(ROOT_ENV, 'немає dotenv або .env дева в корені', 'harness allow: ' + c, res.ok && res.harness === true && /harness/.test(res.reason), res.reason);
}
check('read-only reason unchanged', classify('ls', { root: ROOT, cwd: ROOT }).reason === 'read-only');
const H = fs.mkdtempSync(path.join(os.tmpdir(), 'hook-harness-'));
for (const d of ['tests/sub', 'tools']) fs.mkdirSync(path.join(H, d), { recursive: true });
for (const f of ['tests/a.js', 'tests/u.js', 'tests/sub/a.js', 'tests/a.txt', 'tools/x.js']) fs.writeFileSync(path.join(H, f), '');
spawnSync('git', ['init', '-q'], { cwd: H });
spawnSync('git', ['add', 'tests/a.js', 'tests/sub/a.js', 'tests/a.txt', 'tools/x.js'], { cwd: H });
const ENV_DEV = 'PG_HOST=h\nPG_DATABASE=secretvalue_dev\r\n';
fs.writeFileSync(path.join(H, '.env'), ENV_DEV);
const hc = (c) => classify(c, { root: H, cwd: H });
checkIf(HAS_DOTENV, 'немає dotenv', 'harness temp root → allow (control)', hc('node tests/a.js').ok);
for (const c of ['node --require x tests/a.js', 'node --inspect tests/a.js', 'node tests/sub/a.js', 'node tests/../tools/x.js',
  'node tools/x.js', 'node tests/u.js', 'node tests/a.txt', 'node tests/a.js /c/x', 'X=1 node tests/a.js', "node tests/a.js 'a\\b'",
  'node tests/a.js *', 'node -e 1 tests/a.js', 'node tests/missing.js', 'cd tests && node ../tools/x.js']) {
  check('harness not proven: ' + c, !hc(c).ok);
}
try {
  fs.symlinkSync(path.join(H, 'tools', 'x.js'), path.join(H, 'tests', 'l.js'));
  spawnSync('git', ['add', 'tests/l.js'], { cwd: H });
  check('harness symlink in tests/ → not proven', !hc('node tests/l.js').ok);
} catch (e) { console.log('SKIP symlink (no privilege)'); }
// tests/ як junction (Windows, без привілеїв) на чужу теку: realpath файлу поза <корінь>/tests.
const HJ = fs.mkdtempSync(path.join(os.tmpdir(), 'hook-harness-j-'));
fs.writeFileSync(path.join(HJ, '.env'), ENV_DEV);
spawnSync('git', ['init', '-q'], { cwd: HJ });
fs.symlinkSync(path.join(H, 'tools'), path.join(HJ, 'tests'), 'junction');
check('harness tests/ is junction → not proven', !classify('node tests/x.js', { root: HJ, cwd: HJ }).ok);
fs.rmSync(path.join(HJ, 'tests'));
fs.rmSync(HJ, { recursive: true, force: true });
process.env.MEDIORA_TEST_DATABASE = 'medias_analytics';
check('harness with MEDIORA_TEST_DATABASE in env → not proven', !hc('node tests/a.js').ok);
delete process.env.MEDIORA_TEST_DATABASE;
// BC-1b (П6, Р44): імена білінгу BILLING_ — поруч із MEDIORA_.
for (const k of ['BILLING_MIGRATE_PROD', 'BILLING_TEST_DATABASE']) {
  process.env[k] = k === 'BILLING_MIGRATE_PROD' ? 'on' : 'billing_center';
  const res = hc('node tests/a.js');
  check('harness with ' + k + ' in env → db env override', !res.ok && res.reason === 'node harness: db env override', res.reason);
  delete process.env[k];
}
{
  const res = classify('BILLING_X=1; echo $BILLING_X', { root: ROOT, cwd: ROOT });
  check('BILLING_ var assignment → forbidden var', !res.ok && res.reason === 'forbidden var BILLING_X', res.reason);
}
for (const [n, t] of [['BILLING_MIGRATE_PROD present', ENV_DEV + 'BILLING_MIGRATE_PROD=on\n'],
  ['BILLING_TEST_DATABASE not _dev', ENV_DEV + 'BILLING_TEST_DATABASE=secretvalue\n'],
  ['BILLING_TEST_DATABASE case variant', ENV_DEV + 'BILLING_TEST_DATABASE=x_dev\nbilling_test_database=secretvalue\n']]) {
  fs.writeFileSync(path.join(H, '.env'), t);
  const res = hc('node tests/a.js');
  checkIf(HAS_DOTENV, 'немає dotenv', 'harness .env ' + n + ' → not proven', !res.ok && !/secretvalue/.test(res.reason || ''), res.reason);
}
fs.writeFileSync(path.join(H, '.env'), ENV_DEV + 'BILLING_TEST_DATABASE=secretvalue_dev\n');
checkIf(HAS_DOTENV, 'немає dotenv', 'harness .env BILLING_TEST_DATABASE _dev → allow', hc('node tests/a.js').ok);
fs.writeFileSync(path.join(H, '.env'), 'PG_DATABASE=secretvalue_dev\nPG_DATABASE=secretvalue\n');
const noDev = hc('node tests/a.js');
check('harness .env without _dev → not proven', !noDev.ok);
check('harness reason has no .env value', !/secretvalue/.test(noDev.reason), noDev.reason);
for (const [n, t] of [['colon form', 'PG_DATABASE=x_dev\nPG_DATABASE: secretvalue\n'],
  ['multiline quotes', 'PG_DATABASE=secretvalue\nFOO="\nPG_DATABASE=x_dev\n"\n'], ['case variant', 'pg_database=secretvalue\nPG_DATABASE=x_dev\n']]) {
  fs.writeFileSync(path.join(H, '.env'), t);
  check('harness .env ' + n + ' → not proven', !hc('node tests/a.js').ok);
}
fs.writeFileSync(path.join(H, '.env'), 'PG_HOST=h\n');
check('harness .env without PG_DATABASE → not proven', !hc('node tests/a.js').ok);
// Інші ключі бази в .env: dotenv кладе їх у харнес, testDb.js бере MEDIORA_TEST_DATABASE.
for (const [n, t] of [['MEDIORA_TEST_DATABASE not _dev', ENV_DEV + 'MEDIORA_TEST_DATABASE=secretvalue\n'],
  ['PGDATABASE not _dev', ENV_DEV + 'PGDATABASE=secretvalue\n'], ['MEDIORA_MIGRATE_PROD present', ENV_DEV + 'MEDIORA_MIGRATE_PROD=on\n'],
  ['MEDIORA_TEST_DATABASE case variant', ENV_DEV + 'MEDIORA_TEST_DATABASE=x_dev\nmediora_test_database=secretvalue\n']]) {
  fs.writeFileSync(path.join(H, '.env'), t);
  const res = hc('node tests/a.js');
  check('harness .env ' + n + ' → not proven', !res.ok && !/secretvalue/.test(res.reason || ''), res.reason);
}
fs.writeFileSync(path.join(H, '.env'), ENV_DEV + 'MEDIORA_TEST_DATABASE=secretvalue_dev\n');
checkIf(HAS_DOTENV, 'немає dotenv', 'harness .env MEDIORA_TEST_DATABASE _dev → allow', hc('node tests/a.js').ok);
fs.rmSync(path.join(H, '.env'));
check('harness without .env → not proven', !hc('node tests/a.js').ok);
fs.writeFileSync(path.join(H, '.env'), ENV_DEV);

// end-to-end: хук зі stdin-JSON
function runHook(input, rootEnv) {
  const env = Object.assign({}, process.env, { CLAUDE_PROJECT_DIR: rootEnv });
  return spawnSync(process.execPath, [HOOK], { input, env, encoding: 'utf8', timeout: 10000 });
}
const payload = (command, extra) => JSON.stringify(Object.assign({ hook_event_name: 'PreToolUse', tool_name: 'Bash', tool_input: { command }, cwd: ROOT }, extra));

let r = runHook(payload('git log --oneline -5'), ROOT);
let out = null;
try { out = JSON.parse(r.stdout); } catch (e) { out = null; }
check('hook allow → JSON', r.status === 0 && out && out.hookSpecificOutput && out.hookSpecificOutput.hookEventName === 'PreToolUse'
  && out.hookSpecificOutput.permissionDecision === 'allow', r.stdout + r.stderr);
r = runHook(payload('git push', { cwd: T }), T); // промах — у журнал тимчасового кореня, не робочого
check('hook not proven → empty', r.status === 0 && r.stdout === '', r.stdout);
r = runHook('{"tool_name":"Bash", broken', ROOT);
check('hook broken JSON → empty, exit 0', r.status === 0 && r.stdout === '', r.stdout);
r = runHook(payload('git log --oneline -5'), '');
check('hook empty root → empty', r.status === 0 && r.stdout === '', r.stdout);
r = runHook(payload('git log --oneline -5', { tool_name: 'Write' }), ROOT);
check('hook other tool → empty', r.status === 0 && r.stdout === '', r.stdout);
r = runHook(payload('node tests/a.js', { cwd: H }), H);
checkIf(HAS_DOTENV, 'немає dotenv', 'hook harness → allow, reason says harness, no .env value', r.status === 0 && /"allow"/.test(r.stdout) && /харнес/.test(r.stdout)
  && !/secretvalue/.test(r.stdout + r.stderr), r.stdout);
fs.rmSync(H, { recursive: true, force: true });

// журнал промахів: <корінь>/tmp/hook-readonly-misses.jsonl (тимчасовий корінь, щоб не чіпати робочий tmp/)
fs.rmSync(path.join(T, 'tmp'), { recursive: true, force: true });
const MISSES = path.join(T, 'tmp', 'hook-readonly-misses.jsonl');
const missLines = () => { try { return fs.readFileSync(MISSES, 'utf8').split('\n').filter(Boolean).map((l) => JSON.parse(l)); } catch (e) { return []; } };
r = runHook(payload(String.raw`MY_Api_Token="s3cr3t x\" y" DB_PASS=hunter2 X_KEY=ab\ c3t git push`, { cwd: T }), T);
let ml = missLines();
check('miss → one line, decision empty', r.status === 0 && r.stdout === '' && ml.length === 1 && ml[0].reason && ml[0].cwd === '.'
  && ml[0].ts, JSON.stringify(ml));
check('miss → secrets masked', ml.length === 1 && !/s3cr3t|hunter2|y"|c3t/.test(ml[0].command) && ml[0].command.includes('MY_Api_Token=***')
  && ml[0].command.includes('DB_PASS=***') && ml[0].command.includes('git push'), ml[0] && ml[0].command);
r = runHook(payload('ls', { cwd: T }), T); // T — не git-репо, тож allow-зразок без git
check('allow → no journal line', r.status === 0 && r.stdout.includes('"allow"') && missLines().length === 1, r.stdout);
fs.writeFileSync(MISSES, 'x'.repeat(1024 * 1024 + 1));
r = runHook(payload('git push', { cwd: T }), T);
check('journal > 1 MB → not appended', r.status === 0 && r.stdout === '' && fs.statSync(MISSES).size === 1024 * 1024 + 1);
fs.rmSync(path.join(T, 'tmp'), { recursive: true, force: true });
fs.writeFileSync(path.join(T, 'tmp'), 'not a dir'); // журнал недоступний
r = runHook(payload('git push', { cwd: T }), T);
check('journal unavailable → same decision (empty)', r.status === 0 && r.stdout === '' && r.stderr === '', r.stdout + r.stderr);
r = runHook(payload('ls', { cwd: T }), T);
check('journal unavailable → allow intact', r.status === 0 && r.stdout.includes('"allow"'), r.stdout + r.stderr);
fs.rmSync(T, { recursive: true, force: true });

if (process.argv.includes('--time')) {
  const n = 10;
  const t0 = Date.now();
  for (let k = 0; k < n; k++) runHook(payload(F5[2]), ROOT);
  console.log('hook avg ms: ' + ((Date.now() - t0) / n).toFixed(1));
}

if (skipN) console.log('SKIP: ' + skipN + ' (потрібні dotenv і .env дева)');
console.log(pass + ' PASS / ' + failN + ' FAIL');
process.exit(failN ? 1 : 0);
