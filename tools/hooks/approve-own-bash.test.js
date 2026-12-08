'use strict';
// Харнес хука approve-own-bash (MM-ops; без залежностей; обв'язка — як у block-prod-paths.test.js).
// Запуск: node tools/hooks/approve-own-bash.test.js → «approve-own-bash: N PASS / 0 FAIL».
// HOOK_UNDER_TEST=<шлях> — прогін на зміненій копії (перевірка дискримінативності).

const path = require('path');
const { spawnSync } = require('child_process');

const HOOK = process.env.HOOK_UNDER_TEST || path.join(__dirname, 'approve-own-bash.js');

let pass = 0;
let fail = 0;
function check(name, ok, extra) {
  if (ok) { pass++; return; }
  fail++;
  console.log('FAIL: ' + name + (extra ? ' — ' + extra : ''));
}

function run(stdin) {
  const r = spawnSync(process.execPath, [HOOK], { input: stdin, encoding: 'utf8' });
  return { code: r.status, out: r.stdout || '', err: r.stderr || '' };
}
function input(tool, cmdOrPath) {
  const ti = tool === 'Write' || tool === 'Edit' ? { file_path: cmdOrPath } : { command: cmdOrPath };
  return JSON.stringify({ tool_name: tool, tool_input: ti, cwd: 'C:\\Work\\mediora-mobile' });
}
function isAllow(out) {
  try {
    const j = JSON.parse(out);
    return j.hookSpecificOutput.hookEventName === 'PreToolUse' && j.hookSpecificOutput.permissionDecision === 'allow';
  } catch (e) { return false; }
}
function expectAllow(name, tool, cmd) {
  const r = run(input(tool, cmd));
  check('allow ' + name + ': ' + cmd, r.code === 0 && isAllow(r.out), 'код ' + r.code + ', stdout ' + JSON.stringify(r.out));
}
function expectNone(name, stdin, label) {
  const r = run(stdin);
  check('без рішення ' + name + ': ' + label, r.code === 0 && r.out === '', 'код ' + r.code + ', stdout ' + JSON.stringify(r.out));
}
function expectNoneCmd(name, tool, cmd) { expectNone(name, input(tool, cmd), cmd); }

// ── ALLOW: свої дії гілки.
const ALLOW = [
  ['а1', `f='/c/Users/mk-billing/.claude/projects/C--Work-mediora-mobile/5c2d63ac-1ea1-4549-b605-6ca177be714e/tool-results/mcp-hearthbot-blob-1796674775117-an4vhg.md'; wc -c "$f"; sha256sum "$f"; mkdir -p /c/Temp/MM; cp "$f" /c/Temp/MM/MM-5a_prompt.md; wc -l "$f"`],
  ['а2', 'cd /c/Work/mediora-mobile; npx tsc --noEmit > /c/Temp/MM/MM-x_tsc.txt 2>&1; echo tsc=$?'],
  ['а3', 'for t in headers session; do node --experimental-strip-types tests/$t.test.ts > /c/Temp/MM/MM-x_t1_$t.txt 2>&1; done'],
  ['а4', 'NODE_EXTRA_CA_CERTS=/c/Work/certs/sectigo-chain.pem npx expo install expo-font > C:/Temp/MM/MM-x_deps.txt 2>&1'],
  ['а5', 'npx expo export --platform android --output-dir /c/Temp/MM/MM-x_export > /c/Temp/MM/MM-x_export.txt 2>&1'],
  ['а6', "curl -s -o /dev/null -w '%{http_code}' http://localhost:3000/api/status"],
  ['а7', `P="docs/STATE.md src/a.ts"; git add -- $P && git commit -m 'MM-x: y' -- $P && git push origin main`],
  ['а8', 'hostname; /c/Windows/System32/whoami.exe; git rev-parse --show-toplevel; tail -n1 /c/Temp/MM/MM-x_prompt.md'],
  ['а9', 'rm -r /c/Temp/MM/MM-x_export'],
  ['а10', "wc -c 'C:\\Temp\\MM\\MM-x_report.md'"],
  ['а11', 'npm run brand:icons > /c/Temp/MM/MM-x_render.txt 2>&1'],
  // Додаткові: інші форми своїх тек.
  ['а12', 'ls C:\\Work\\mediora-mobile\\src'],
  ['а13', 'cat /C/TEMP/mm/MM-x_report.md'],
  ['а14', 'mkdir -p /c/Temp/MM'],
];
for (const [n, c] of ALLOW) expectAllow(n, 'Bash', c);

// ── БЕЗ РІШЕННЯ: порожній stdout, код 0.
const NONE = [
  ['н1', 'echo x > /c/Users/mk-billing/a.txt'],
  ['н2', 'cp a.txt /c/Temp/MMX/a.txt'],
  ['н3', 'echo x > /c/Temp/MM.txt'],
  ['н4', 'echo x > /c/Temp/a.txt'],
  ['н5', 'npx eas-cli build -p android --profile development'],
  ['н6', 'curl -s https://mediora-crm.app/api/status'],
  ['н7', 'echo x > /c/Work/telescope-mobile/a.txt'],
  ['н8', 'git add -A'],
  ['н9', 'rm -rf node_modules'],
  ['н10', 'rm -fr /c/Temp/MM/x'],
  ['н11', 'cat ~/.ssh/id_rsa'],
  ['н12', 'cp a.txt $HOME/a.txt'],
  ['н13', 'echo x > ../a.txt'],
  ['н14', 'echo x > /tmp/a.txt'],
  ['н15', 'cat /c/Users/mk-billing/.claude/settings.json'],
  ['н16', 'echo x > D:/a.txt'],
  ['н17', 'cat /c/Users/mk-billing/.claude/projects/C--Work-mediora-mobile/x/tool-results/../../../a.md'],
  ['н18', 'git -C /c/Work/telescope-mobile log -1'],
  ['н19', 'cat .env'],
  ['н20', 'cat .claude/settings.local.json'],
  // Додаткові.
  ['н24', 'rm -r -f /c/Temp/MM/x'],
  ['н25', 'rm --recursive --force /c/Temp/MM/x'],
  ['н26', 'rm -Rf /c/Temp/MM/x'],
  ['н27', 'cp a.txt ${USERPROFILE}/a.txt'],
  ['н28', 'echo x > %TEMP%\\a.txt'],
  ['н29', 'cat C:\\Temp\\MMX\\a.txt'],
  ['н30', 'cat //c/Temp/MM/a.txt'],
  ['н31', 'cat C:/Work/certs/other.pem'],
  ['н32', 'git push --force origin main'],
  ['н33', 'ls .git/hooks'],
  ['н36', 'cat .git/hooks/pre-commit'],
  ['н34', 'echo x > /c/Mediora/a.txt'],
  ['н35', 'cat /c/Users/mk-billing/.claude/projects/C--Work-telescope-mobile/abc/tool-results/a.md'],
];
for (const [n, c] of NONE) expectNoneCmd(n, 'Bash', c);
expectNoneCmd('н21', 'PowerShell', ALLOW[1][1]);
expectNoneCmd('н22', 'Write', 'C:\\Temp\\MM\\a.md');
expectNone('н23', 'not json {', 'stdin не JSON');

console.log('approve-own-bash: ' + pass + ' PASS / ' + fail + ' FAIL');
process.exitCode = fail ? 1 : 0;
