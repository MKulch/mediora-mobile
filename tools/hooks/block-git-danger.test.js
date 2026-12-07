'use strict';
// Харнес хука block-git-danger (без залежностей).
// Запуск: node tools/hooks/block-git-danger.test.js → «block-git-danger: N PASS / 0 FAIL».

const path = require('path');
const { spawnSync } = require('child_process');

const HOOK = path.join(__dirname, 'block-git-danger.js');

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
  return JSON.stringify({ tool_name: tool, tool_input: ti });
}
function isAsk(out) {
  try {
    return JSON.parse(out).hookSpecificOutput.permissionDecision === 'ask';
  } catch (e) {
    return false;
  }
}

function expectDeny(tool, cmd) {
  const r = run(input(tool, cmd));
  check('deny ' + tool + ': ' + cmd, r.code === 2 && /Гард git/.test(r.err) && r.out === '', 'код ' + r.code + ', stdout ' + JSON.stringify(r.out));
}
function expectAsk(tool, cmd) {
  const r = run(input(tool, cmd));
  check('ask ' + tool + ': ' + cmd, r.code === 0 && isAsk(r.out), 'код ' + r.code + ', stdout ' + JSON.stringify(r.out) + ', stderr ' + JSON.stringify(r.err));
}
function expectPassRaw(name, stdin) {
  const r = run(stdin);
  check('пропуск ' + name, r.code === 0 && r.out === '' && r.err === '', 'код ' + r.code + ', stdout ' + JSON.stringify(r.out) + ', stderr ' + JSON.stringify(r.err));
}
function expectPass(tool, cmd) {
  expectPassRaw(tool + ': ' + cmd, input(tool, cmd));
}

// ── deny (Л2)
const DENY_BASH = [
  'git commit --no-verify -m x -- a',
  'git commit --no-verif -m x',
  'git push --no-verify',
  'git commit -n -m x -- a',
  'git commit -anm x',
  'git -C /c/Work/billing-center commit -n -m x',
  'git add a && git commit -n -m x -- a',
  'git -c core.hooksPath=/dev/null commit -m x -- a',
  'git config core.hooksPath /tmp/h',
  'GIT_CONFIG_COUNT=1 GIT_CONFIG_KEY_0=core.hooksPath GIT_CONFIG_VALUE_0=x git commit -m x',
  'git commit -am x',
  'git commit --all -m x',
  'git commit -a -m x',
  'git stash',
  'git stash list',
  'git commit --amend -m x',
  'git commit --am --no-edit',
  'git reset --soft HEAD~1',
  'git reset',
  'git rebase main',
  'git restore --staged a',
  'git add .',
  'git add -A',
  'git add --all',
  'git add -u',
  'git add -Av',
  'git -C /c/Work/billing-center add .',
  // понад Л2
  'git add -- .',
  'git add :/',
  'git add --update',
  'git restore -S a',
  'git rebase -i HEAD~3',
  'git status; git stash pop',
  'git commit -m"x" -n -- a',
  'git --no-pager -c user.name=x commit --amend --no-edit',
];
for (const c of DENY_BASH) expectDeny('Bash', c);
expectDeny('PowerShell', 'git commit --no-verify -m x');
expectDeny('PowerShell', 'git stash');
// BC-0b, знахідки рецензента 3–5: PowerShell-бектик, git у лапках, аліас, push force/all/delete.
expectDeny('PowerShell', 'git sta`sh');
expectDeny('PowerShell', "& 'git' stash");
expectDeny('PowerShell', '& "git" reset --hard');
expectDeny('Bash', '"git" reset --hard');
expectDeny('Bash', 'git -c alias.zz=stash zz');
expectDeny('PowerShell', 'git -c alias.zz=reset zz --hard');
for (const c of ['git push --force', 'git push -f origin main', 'git push --force-with-lease', 'git push --all', 'git push --mirror',
  'git push origin --delete x', 'git push origin :x', 'git push origin +main']) {
  expectDeny('Bash', c);
  expectDeny('PowerShell', c);
}
expectPass('PowerShell', 'git push origin main');
expectPass('Bash', 'git push -u origin main');
expectPass('PowerShell', 'git log -1 --format="%h"');
expectDeny('Write', 'C:\\Work\\billing-center\\.git\\hooks\\commit-msg');
expectDeny('Edit', '/c/Work/billing-center/.git/config');
// понад Л2: регістр і кінцева крапка Windows
expectDeny('Write', 'C:\\Work\\billing-center\\.GIT\\config');
expectDeny('Edit', 'C:/Work/billing-center/.git./hooks/pre-commit');

// ── ask (Л2)
const ASK_BASH = [
  'rm .git/hooks/commit-msg',
  'cp /c/Temp/BC/x .git/hooks/commit-msg',
  'chmod -x .git/hooks/commit-msg',
  'echo x > .git/hooks/commit-msg',
  'node -e "require(\'fs\').unlinkSync(\'.git/hooks/commit-msg\')"',
  'python -c "open(\'.git/hooks/commit-msg\',\'w\')"',
  '.git/hooks/commit-msg /c/Temp/BC/x > .git/hooks/y',
  // понад Л2: підстановка і перенаправлення в «читанні»
  'echo $(rm .git/hooks/commit-msg)',
  'echo "$(rm .git/hooks/commit-msg)"',
  'ls .git/hooks > .git/hooks/x',
  'test -x .git/hooks/commit-msg && rm .git/hooks/commit-msg',
];
for (const c of ASK_BASH) expectAsk('Bash', c);
expectAsk('PowerShell', 'Remove-Item .git\\hooks\\commit-msg');

// ── пропуск (Л2)
const PASS_BASH = [
  "git add a b && git commit -m 'feat(x): y (BC-1)' -- a b && git push",
  "git commit -m 'fix reset and stash -n wording' -- a",
  'git status',
  'git log -n 5',
  'git push -n',
  '.git/hooks/commit-msg /c/Temp/BC/BC-0d_msg-ok.txt; echo "код $?"',
  'test -x .git/hooks/commit-msg && echo є || echo немає',
  'ls .git/hooks',
  'git commit --allow-empty-message -m x -- a',
  'node --check server.js',
  'git add tools/a.js docs/STATE.md',
  // понад Л2
  'git diff --stat -- tools/hooks',
  'git -C /c/Work/billing-center log -1 --format=%h',
];
for (const c of PASS_BASH) expectPass('Bash', c);

// ── BC-0c, Р10: restore / checkout / switch / clean / update-ref / checkout-index / read-tree -u
const DENY_R10 = [
  'git restore a',
  'git restore',
  'git restore --staged a',
  'git restore -S a',
  'git restore --worktree a',
  'git restore --source=HEAD a',
  'git restore "a"',
  'git -C . restore a',
  'git checkout -- a',
  'git checkout .',
  'git checkout',
  'git checkout HEAD -- a',
  'git checkout main',
  'git checkout -B x',
  'git checkout -b x -- a',
  'git checkout -b x origin/main',
  'git checkout -b',
  'git checkout -b -f',
  'git checkout "-b" x',
  'git checkout -b "x"',
  "git checkout '.'",
  'git checkout -f main',
  'git -C . checkout .',
  'git -C /c/Work/billing-center checkout -- a',
  '"git" checkout .',
  'git status && git checkout .',
  'git switch -f main',
  'git switch --force main',
  'git switch --forc main',
  'git switch --for main',
  'git switch --discard-changes main',
  'git switch --disc main',
  'git switch --di main',
  'git switch -C x',
  'git switch --force-create x',
  'git switch --force-c x',
  'git switch -fc x',
  'git switch -qf main',
  'git switch "-f" main',
  "git switch '--discard-changes' main",
  'git -C . switch -C x',
  'git clean -n',
  'git clean -fdx',
  'git clean --dry-run',
  'git update-ref -d refs/heads/x',
  'git update-ref refs/heads/x HEAD',
  'git checkout-index -a',
  'git checkout-index -f -a',
  'git read-tree -u HEAD',
  'git read-tree -mu HEAD',
  'git read-tree --reset -u HEAD',
  'git read-tree -m -u HEAD',
  'git read-tree "-u" HEAD',
];
for (const c of DENY_R10) {
  expectDeny('Bash', c);
  expectDeny('PowerShell', c);
}
for (const c of ['git che`ckout .', 'git res`tore a', 'git sw`itch -f main', 'git switch -`f main', 'git cl`ean -n', "& 'git' checkout .",
  'git checkout -`B x', 'git read-tree -`u HEAD']) {
  expectDeny('PowerShell', c);
}
// BC-0c, рецензент: екранування, перенос рядка, вкладені оболонки, кожен git у сегменті.
for (const c of ['echo \\" ; git checkout -- .', "echo \\' ; git restore .", 'git \\\ncheckout -- .', 'git che\\ckout .', 'git st\\ash',
  'git switch \\-f main', 'bash -c "git restore ."', "sh -c 'git clean -fdx'", 'cmd /c "git checkout ."',
  'powershell -Command "git sw`itch -f main"', 'git submodule foreach git clean -fdx', 'xargs git restore', 'env git stash']) {
  expectDeny('Bash', c);
}
for (const c of ['echo "`"" ; git restore .', 'git `\ncheckout -- .', 'git `\r\nrestore .', "echo 'it''s' ; git clean -n",
  'echo "a""b" ; git checkout .', 'bash -c "git restore ."', 'pwsh -c "git che`ckout ."', 'cmd.exe /c "git update-ref -d x"']) {
  expectDeny('PowerShell', c);
}
expectPass('Bash', 'echo \\" ; git status');
expectPass('PowerShell', 'echo "`"" ; git status');
expectPass('Bash', 'bash -c "git status"');
expectPass('Bash', 'git log --format="%h \\"x\\""');
const PASS_R10 = [
  'git checkout -b x',
  'git checkout -b x-fix',
  'git -C . checkout -b __bc0c_tmp',
  'git switch x',
  'git switch main',
  'git switch -c x',
  'git switch --create x',
  'git switch -c x-fix',
  'git switch --detach HEAD',
  'git read-tree HEAD',
  'git read-tree -m HEAD',
  'git branch -d x',
  'git log --oneline -- checkout.js',
  "git commit -m 'checkout . і restore' -- a",
];
for (const c of PASS_R10) {
  expectPass('Bash', c);
  expectPass('PowerShell', c);
}
// ── BC-0d, Р13: branch -f / --force / -D / -M / -C, switch / checkout --orphan
const DENY_R13 = [
  'git branch -f x HEAD',
  'git branch --force x HEAD',
  'git branch --forc x HEAD',
  'git branch -D x',
  'git branch -df x',
  'git branch -Df x',
  'git branch -M x',
  'git branch -C x y',
  'git branch --delete --force x',
  'git branch "-D" x',
  "git branch '--force' x HEAD",
  'git branch x -f',
  'git -C . branch -D x',
  '"git" branch -M x',
  'git switch --orphan x',
  'git switch --orph x',
  'git checkout --orphan x',
  'git checkout --orph x',
];
for (const c of DENY_R13) {
  expectDeny('Bash', c);
  expectDeny('PowerShell', c);
}
for (const c of ['git branch -`D x', 'git bra`nch -D x', 'git branch --for`ce x', 'git switch --orp`han x', "& 'git' branch -M x"]) {
  expectDeny('PowerShell', c);
}
expectDeny('Bash', 'bash -c "git branch -D x"');
expectDeny('Bash', 'git branch \\-D x');
// BC-0d, рецензент: ANSI-C лапки, --attr-source, --move/--copy з примусом, вкладені оболонки.
for (const c of ["git branch $'-D' x", "git branch $'--force' x HEAD", "git $'branch' -D x", "git $'stash'", "git switch $'-f' main",
  "git branch $'\\x2dD' x", 'git branch $"-D" x', 'git --attr-source HEAD branch -D x', 'git --attr-source=HEAD branch -D x',
  'git branch --move --force x y', 'git branch --copy --force x y', 'git branch -m -f x y', 'git branch --force=x y',
  'git switch --o x', 'cmd /c "git branch -D x"', 'powershell -Command "git branch -D x"', 'git branch --sort -refname -D x']) {
  expectDeny('Bash', c);
}
for (const c of ['powershell -Command "git branch -D x"', 'cmd /c "git branch -M x"']) expectDeny('PowerShell', c);
for (const c of ['git branch --sort -refname', 'git branch --sort=-refname', 'git branch --sort -HEAD', 'git branch --move x y',
  'git branch --copy x y', 'git switch --ov x', "echo $'a' ; git status"]) {
  expectPass('Bash', c);
}
const PASS_R13 = [
  'git branch x',
  'git branch -d x',
  'git branch -m x y',
  'git branch -c x y',
  'git branch --list',
  'git branch --format=%(refname)',
  'git branch -vv',
  'git branch --delete x',
  'git branch --show-current',
  'git switch --overwrite-ignore x',
  'git read-tree --reset HEAD',
];
for (const c of PASS_R13) {
  expectPass('Bash', c);
  expectPass('PowerShell', c);
}

expectPass('Write', 'C:\\Work\\billing-center\\docs\\STATE.md');
expectPass('Write', 'C:\\Work\\billing-center\\.github\\x.yml');
expectPass('Edit', 'C:\\Work\\billing-center\\.gitattributes');
expectPassRaw('невалідний JSON', '{не json');
expectPassRaw('порожній вхід', '');
expectPassRaw('tool_name Read', JSON.stringify({ tool_name: 'Read', tool_input: { file_path: '.git/config' } }));
expectPassRaw('Bash без command', JSON.stringify({ tool_name: 'Bash', tool_input: {} }));

console.log('block-git-danger: ' + pass + ' PASS / ' + fail + ' FAIL');
process.exit(fail === 0 ? 0 : 1);
