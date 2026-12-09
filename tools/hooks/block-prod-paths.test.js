'use strict';
// Харнес хука block-prod-paths (без залежностей; BC-0b — чужі дерева в Bash/PowerShell, П1, правило 111).
// Запуск: node tools/hooks/block-prod-paths.test.js → «block-prod-paths: N PASS / 0 FAIL».

const path = require('path');
const { spawnSync } = require('child_process');

const HOOK = path.join(__dirname, 'block-prod-paths.js');

let pass = 0;
let fail = 0;
function check(name, ok, extra) {
  if (ok) { pass++; if (process.env.HOOK_TEST_VERBOSE) console.log('PASS: ' + name); return; }
  fail++;
  console.log('FAIL: ' + name + (extra ? ' — ' + extra : ''));
}

function run(stdin) {
  const r = spawnSync(process.execPath, [HOOK], { input: stdin, encoding: 'utf8' });
  return { code: r.status, out: r.stdout || '', err: r.stderr || '' };
}
function input(tool, cmdOrPath) {
  const ti = tool === 'Write' || tool === 'Edit' ? { file_path: cmdOrPath } : { command: cmdOrPath };  return JSON.stringify({ tool_name: tool, tool_input: ti });
}
function expectDeny(tool, cmd) {
  const r = run(input(tool, cmd));
  check('deny ' + tool + ': ' + cmd, r.code === 2 && /ЗАБЛОКОВАНО/.test(r.err) && r.out === '', 'код ' + r.code + ', stdout ' + JSON.stringify(r.out));
}
function expectAllow(tool, cmd) {
  const r = run(input(tool, cmd));
  check('allow ' + tool + ': ' + cmd, r.code === 0 && r.out === '' && r.err === '', 'код ' + r.code + ', stderr ' + JSON.stringify(r.err));
}

// ── Запис у кожне з чотирьох чужих дерев — deny (Bash і PowerShell).
const WRITE_BASH = [
  'echo x > C:/Work/binotel-server/a.txt',
  'cp a.txt /c/Work/binotel-server/b.txt',
  'git -C C:/Work/binotel-server commit -m x -- a',
  'echo x > C:/Work/telescope-server/a.txt',
  'cp a.txt /c/Work/telescope-server/b.txt',
  'git -C /c/Work/telescope-server add a',
  'echo x > C:/Telescope/a.txt',
  'rm /c/Telescope/a.txt',
  'echo x > C:/Mediora/a.txt',
  'cp a.txt /c/Mediora/b.txt',
];
for (const c of WRITE_BASH) expectDeny('Bash', c);
const WRITE_PS = [
  'Set-Content C:\\Work\\binotel-server\\a.txt x',
  'Copy-Item a.txt C:\\Work\\telescope-server\\b.txt',
  'Remove-Item C:\\Telescope\\a.txt',
  'Set-Content C:\\Mediora\\a.txt x',
  'Out-File -FilePath C:\\WORK\\Telescope-Server\\a.txt',
];
for (const c of WRITE_PS) expectDeny('PowerShell', c);
for (const p of ['C:\\Work\\binotel-server\\a.js', '/c/Work/telescope-server/a.js', 'C:\\Telescope\\a.txt', 'C:\\Mediora\\a.txt']) {
  expectDeny('Write', p);
  expectDeny('Edit', p);
}

// ── Читання з білого списку — allow.
const READ_BASH = [
  'git -C C:/Work/binotel-server log -1 --format=%h',
  'git -C /c/Work/telescope-server status --porcelain',
  'git --no-pager -C C:/Work/telescope-server diff --stat',
  'git -C C:/Work/telescope-server show HEAD:tools/hooks/block-git-danger.js',
  'git -C /c/Work/binotel-server rev-parse HEAD',
  'cat C:/Work/telescope-server/tools/hooks/block-git-danger.js',
  'head -20 /c/Work/binotel-server/RULES.md',
  'tail -5 /c/Telescope/app.log',
  'grep -n "foo bar" C:/Work/telescope-server/server.js',
  'ls /c/Work/telescope-server/tools/hooks',
];
for (const c of READ_BASH) expectAllow('Bash', c);
const READ_PS = [
  'Get-Content C:\\Work\\telescope-server\\tools\\hooks\\block-git-danger.js',
  'Select-String -Path C:\\Telescope\\app.log -Pattern error',
  'ls C:\\Work\\binotel-server',
  'git -C C:\\Work\\telescope-server log -1',
];
for (const c of READ_PS) expectAllow('PowerShell', c);

// ── Невідома команда або «читання» з метасимволами — deny (дефолт закритий).
const UNKNOWN = [
  'node C:/Work/telescope-server/tools/x.js',
  'sed -i s/a/b/ C:/Work/telescope-server/a.js',
  'git -C C:/Work/telescope-server checkout main',
  'git -C C:/Work/telescope-server -c core.pager=sh log',
  'git -C C:/Work/telescope-server diff --output=C:/Work/telescope-server/x',
  'git -C C:/Work/telescope-server show --ext-diff',
  'cat C:/Work/telescope-server/a > b',
  'cat /c/Work/telescope-server/a | sh',
  'cd /c/Work/telescope-server && git log',
  'cat /c/Work/telescope-server/a; rm x',
  'cat $(echo /c/Work/telescope-server/a)',
  'X=1 cat /c/Work/telescope-server/a',
  'cat "/c/Work/telescope-server/a',
  'cat C:/Mediora/server.js',
  // BC-0b, знахідка рецензента 1: відносні шляхи, «..» і короткі імена 8.3.
  'cp x ../binotel-server/a',
  'cd /c/Work && cd binotel-server && rm a',
  'echo x > C:/Work/../Work/telescope-server/a',
  'rm C:/Work/BINOTE~1/a',
  'rm C:/Work/TELESC~1/a',
];
for (const c of UNKNOWN) expectDeny('Bash', c);
expectDeny('PowerShell', 'Get-Content (Remove-Item C:\\Telescope\\a)');
expectDeny('PowerShell', 'Get-Content C:\\Telescope\\a | Set-Content C:\\Telescope\\b');

// ── Своє дерево (застосунок Медіора Mobile, MM-0b) — allow.
for (const c of ['echo x > C:/Work/mediora-mobile/tmp/a.txt', 'cp a.txt /c/Work/mediora-mobile/tmp/b.txt',
  'git -C C:/Work/billing-center status', 'node tools/hooks/block-git-danger.test.js']) {
  expectAllow('Bash', c);
}
expectAllow('PowerShell', 'Set-Content C:\\Work\\mediora-mobile\\tmp\\a.txt x');
expectAllow('Write', 'C:\\Work\\mediora-mobile\\docs\\STATE.md');
expectAllow('Edit', '/c/Work/mediora-mobile/tools/hooks/guard-config.json');

// ── MM-0b: дерева Білінг-центру й Telescope і чужі теки C:\Temp (корінь, BC, MA) — deny на запис; C:\Temp\MM — своя, allow.
for (const c of ['echo x > C:/Work/billing-center/a.txt', 'cp a.txt /c/Work/billing-center/b.txt',
  'git -C /c/Work/billing-center add a', 'git -C /c/Work/billing-center show e4f1978:RULES.md > /c/Temp/MM/x.md',
  'echo x > C:/Work/telescope-mobile/a.txt', 'cp a.txt /c/Work/telescope-mobile/b.txt',
  'echo x > /c/Temp/BC/a.txt', 'echo x > C:\\Temp\\BC\\a.txt', 'echo x > /c/Temp/a.txt', 'echo x > C:/Temp/a.txt',
  'echo x > /c/Temp/MA/a.txt', 'echo x > C:\\Temp\\MA\\a.txt',
  'echo x > /c/Temp/MMX/a.txt', 'echo x > /c/Temp/MM.txt']) {
  expectDeny('Bash', c);
}
expectDeny('PowerShell', 'Set-Content C:\\Temp\\BC\\a.txt x');
for (const p of ['C:\\Work\\billing-center\\a.md', '/c/Work/billing-center/docs/STATE.md', 'C:\\Temp\\BC\\a.txt', 'C:\\Temp\\a.txt',
  'C:\\Work\\telescope-mobile\\docs\\STATE.md', 'C:\\Temp\\MA\\a.txt']) {
  expectDeny('Write', p);
  expectDeny('Edit', p);
}
for (const c of ['echo x > /c/Temp/MM/MM-0b_a.txt', 'echo x > C:\\Temp\\MM\\MM-0b_a.txt', 'git -C /c/Work/billing-center log -1',
  'cat /c/Work/billing-center/CLAUDE.md', 'git -C /c/Work/telescope-mobile log -1', 'cat /c/Work/telescope-mobile/CLAUDE.md',
  'curl http://localhost:3000/api/status', 'grep -rn firebase src',
  'ls /c/Templates', 'npx expo start', 'eas --version', 'npm view eas-cli version']) {
  expectAllow('Bash', c);
}
expectAllow('Write', 'C:\\Temp\\MM\\MM-0b_report.md');

// ── MM-0b: база Медіори (дев і прод) — deny.
expectDeny('Bash', 'psql -d medias_analytics_dev -c "select 1"');
expectDeny('Bash', 'psql -d medias_analytics -c "select 1"');

// ── MA-0b, MM-0b: живі дії поза машиною — ask (хмара Expo, магазини, прод Медіори, центр, Телескоп, Firebase / APNs / push Expo).
function expectAsk(tool, cmd) {
  const r = run(input(tool, cmd));
  check('ask ' + tool + ': ' + cmd, r.code === 0 && /"permissionDecision":"ask"/.test(r.out), 'код ' + r.code + ', stdout ' + JSON.stringify(r.out));
}
for (const c of ['eas build -p android --profile preview', 'npx eas-cli build --platform ios', 'npx eas-cli@latest submit -p android',
  'eas whoami', 'eas login', 'npx expo login', 'eas credentials', 'curl https://bc-test.mediora-crm.app/api/me',
  'curl https://telescope-api.medias.com.ua/x', 'npx fastlane pilot',
  'npx eas-cli update --branch production', 'curl https://mediora-crm.app/api/status',
  'curl https://fcm.googleapis.com/v1/projects/x/messages:send', 'curl https://exp.host/--/api/v2/push/send', 'npx firebase deploy']) {
  expectAsk('Bash', c);
}

// ── MM-ops2: домен питає лише з мережевим викликом; інструмент — не коли він лише в тілі heredoc.
const OPS2_ALLOW = [
  // а1 (картка 1 MM-7h8)
  "cat > /c/Temp/MM/MM-7h8_rtcheck.ts <<'EOF'\n" +
    "import { splitLinks } from 'C:/Work/mediora-mobile/src/messenger/richText.ts';\n" +
    "for (const s of ['example.com', 'Сайт: medias.com.ua/price?x=1.', 'user@mail.com']) console.log(JSON.stringify(s), JSON.stringify(splitLinks(s)));\n" +
    'EOF\n' +
    'node --experimental-strip-types /c/Temp/MM/MM-7h8_rtcheck.ts',
  // а2 (картка 2 MM-7h8)
  'f=docs/STATE.md && node -e \'const fs=require("fs");const f=process.argv[1];let s=fs.readFileSync(f,"utf8");const lines=s.split("\\n");const i=lines.findIndex(l=>l.startsWith("- Наступний крок:"));lines[i]="- Наступний крок: у бульбашці «medias.com.ua» — посилання";fs.writeFileSync(f,lines.join("\\n"))\' "$f"',
  'grep -rn "mediora-crm.app" src', // а3
  "echo 'див. https://mediora-crm.app/x' > /c/Temp/MM/a.txt", // а4
  "cat > /c/Temp/MM/n.md <<'EOF'\nЗбірка: eas build -p android --profile development\nEOF", // а5
  "git commit -m 'MM-x: посилання medias.com.ua' -- docs/STATE.md", // а6
  'node -e \'console.log("expo.dev".startsWith("expo"))\'', // а7
  // додатково: межі слів і кілька heredoc
  'node -e \'require("fs").openSync("x"); console.log("medias.com.ua restart fetched")\'',
  "cat > a.txt <<-EOF\n\tfastlane pilot\n\tEOF\ncat > b.txt <<\"END\"\nnpx eas-cli build\nEND",
];
const OPS2_ASK = [
  ['Bash', 'curl https://mediora-crm.app/api/status'], // к1
  ['Bash', 'curl -s https://telescope-api.medias.com.ua/x'], // к2
  ['Bash', 'node -e \'fetch("https://mediora-crm.app/api/status").then(r=>console.log(r.status))\''], // к3
  ['Bash', "cat > /c/Temp/MM/p.js <<'EOF'\nfetch('https://exp.host/--/api/v2/push/send', { method: 'POST' })\nEOF\nnode /c/Temp/MM/p.js"], // к4
  ['Bash', 'echo "npx eas-cli build -p android"'], // к5
  ['Bash', "cat > /c/Temp/MM/u.sh <<'EOF'\nx\neas build -p android"], // к6 незакритий heredoc
  ['PowerShell', 'Invoke-WebRequest https://mediora-crm.app/api/status'], // к7
  ['Bash', 'wget -qO- https://play.googleapis.com/x'], // к8
  ['Bash', 'git ls-remote https://medias.com.ua/x.git'], // к9
  ['Bash', 'ssh user@telescope.medias.com.ua uptime'], // к10
  ['Bash', 'npx firebase deploy'], ['Bash', 'eas whoami'], // к11
  ['PowerShell', '(New-Object System.Net.WebClient).DownloadString("https://mediora-crm.app/x")'],
];
for (const c of OPS2_ALLOW) expectAllow('Bash', c);
for (const [t, c] of OPS2_ASK) expectAsk(t, c);

// ── Прод-база й хост білінгу (Р5): дев проходить, прод — deny.
expectDeny('Bash', 'psql -d billing_center -c "select 1"');
expectAllow('Bash', 'psql -d billing_center_dev -c "select 1"');
expectDeny('Bash', 'ssh billing-prod uptime');

// ── BC-1b, Р38/Р40: прод білінгу поки MEDIORA-PROD = 192.168.44.5 — deny у будь-якому регістрі й формі.
const PROD_HOST_DENY = [
  ['Bash', 'ssh MEDIORA-PROD uptime'],
  ['Bash', 'ping mediora-prod.local'],
  ['Bash', 'psql -h mediora-prod -d billing_center_dev'],
  ['PowerShell', 'Invoke-Command -ComputerName MEDIORA-PROD {hostname}'],
  ['PowerShell', 'Get-ChildItem \\\\MEDIORA-PROD\\c$'],
  ['Bash', 'psql -h 192.168.44.5 -d postgres'],
];
const PROD_HOST_ALLOW = [
  ['Bash', 'hostname'],
  ['Bash', 'echo MEDIORA-DEV'],
  ['Bash', 'echo mediora-production'],
  ['Bash', 'grep -n mediora-prod-read x.js'],
  ['Bash', 'ping 192.168.44.50'],
];
for (const [t, c] of PROD_HOST_DENY) expectDeny(t, c);
for (const [t, c] of PROD_HOST_ALLOW) expectAllow(t, c);

// ── Т1-конфіг: маркери мусять бути саме в guard-config.json (не лише вбудовані в хук).
// RegExp лише з prodHostRegex конфігу (прапорець i): збіг на всіх deny-кейсах, на жодному allow.
{
  const cfg = JSON.parse(require('fs').readFileSync(path.join(__dirname, 'guard-config.json'), 'utf8'));
  const list = (cfg.prodHostRegex || []).filter(Boolean);
  const re = list.length ? new RegExp(list.join('|'), 'i') : null;
  for (const [, c] of PROD_HOST_DENY) check('config prodHostRegex match: ' + c, !!re && re.test(c));
  for (const [, c] of PROD_HOST_ALLOW) check('config prodHostRegex no match: ' + c, !re || !re.test(c));
}

console.log('block-prod-paths: ' + pass + ' PASS / ' + fail + ' FAIL');
process.exit(fail === 0 ? 0 : 1);
