'use strict';
// PreToolUse-гард правил 108 і 206 (RULES.md; адаптовано з Телескопа): deny на обхід git-хуків (--no-verify, hooksPath), stash / amend / reset / rebase, commit -a,
// add . / -A / -u і на Write / Edit у .git; ask на будь-яку згадку .git/hooks, крім запуску хука, test, ls, echo. Незрозумілий вхід — exit 0.
// BC-0c (рішення власника Р10): deny цілком — restore (будь-який), clean, update-ref, checkout-index; checkout — крім рівно `checkout -b <нова>`;
// switch — з -f / --force / --discard-changes / -C / --force-create (скорочення довгих опцій і кластери коротких); read-tree з -u (окремо чи в кластері).
// BC-0d (рішення власника Р13): switch --orphan (від --o, --overwrite-ignore дозволено); branch з -f / --force (від --forc), -D, -M, -C
// (окремо чи в кластері коротких; --delete --force ловиться через --force); checkout --orphan — уже deny правилом checkout.
// Дозволено: branch -m / -c / -d без примусу, read-tree без -u.
// Безпечний дефолт (правило 111): аргумент checkout / restore у лапках — deny; опції switch / branch / read-tree перевіряються і в лапках.

const DENY_HEAD = 'Гард git (правила 108 і 206, RULES.md) заблокував дію: ';
const DENY_TAIL =
  '\nЩо робити замість: коміт лише блоком із промпту — git add <шляхи> && git commit -m \'…\' -- <шляхи> && git push;' +
  ' ⛔ обхід хуків, stash, amend, reset, rebase, add . / -A / -u, commit -a, restore, clean, update-ref, checkout-index, read-tree -u,' +
  ' checkout (крім checkout -b <нова>), switch -f / --discard-changes / -C / --orphan, branch -f / --force / -D / -M / -C; помилковий git add — СТОП і звіт, не «виправляти»; .git правиться лише власником.\n';

function readStdin() {
  try {
    return require('fs').readFileSync(0, 'utf8');
  } catch (e) {
    return '';
  }
}

function deny(what) {
  process.stderr.write(DENY_HEAD + what + DENY_TAIL);
  process.exit(2);
}

function ask(reason) {
  process.stdout.write(
    JSON.stringify({
      hookSpecificOutput: {
        hookEventName: 'PreToolUse',
        permissionDecision: 'ask',
        permissionDecisionReason: reason,
      },
    }) + '\n'
  );
  process.exit(0);
}

// Шлях має сегмент .git (без регістру; Windows відкидає кінцеві крапки й пробіли в імені).
function pathHasGitDir(p) {
  return String(p)
    .replace(/\\/g, '/')
    .split('/')
    .some((seg) => seg.replace(/[. ]+$/, '').toLowerCase() === '.git');
}

// Розбір команди на сегменти (&&, ||, ;, |, &, новий рядок, дужки, бектик Bash — поза лапками).
// Токен: full — текст без символів лапок; bare — лише частини поза лапками; quoted — чи була в ньому частина в лапках.
// BC-0c (рецензент, знахідки 1–3): символ екранування — \ у Bash, бектик у PowerShell; екранований символ — звичайний (не лапка,
// не роздільник), екранований перенос рядка — продовження рядка; у PowerShell `` `" `` і подвоєна лапка всередині лапок — літерал.
function parseSegments(cmd, isPowerShell) {
  const esc = isPowerShell ? '`' : '\\';
  const segments = [];
  let seg = { tokens: [], raw: '', redirect: false };
  let tok = null;
  let quote = null;
  const endTok = () => {
    if (tok) seg.tokens.push(tok);
    tok = null;
  };
  const endSeg = () => {
    endTok();
    if (seg.tokens.length) segments.push(seg);
    seg = { tokens: [], raw: '', redirect: false };
  };
  const addChar = (c, inQuote) => {
    if (!tok) tok = { full: '', bare: '', quoted: false };
    tok.full += c;
    if (inQuote) tok.quoted = true;
    else tok.bare += c;
  };
  for (let i = 0; i < cmd.length; i++) {
    const c = cmd[i];
    if (quote) {
      seg.raw += c;
      if (c === quote) {
        if (isPowerShell && cmd[i + 1] === quote) {
          seg.raw += c;
          addChar(c, true);
          i++;
          continue;
        }
        quote = null;
        if (!tok) tok = { full: '', bare: '', quoted: true };
        continue;
      }
      if (quote === '"' && c === esc && i + 1 < cmd.length && (isPowerShell || /["\\$`\n]/.test(cmd[i + 1]))) {
        seg.raw += cmd[i + 1];
        if (cmd[i + 1] !== '\n') addChar(cmd[i + 1], true);
        i++;
        continue;
      }
      addChar(c, true);
      continue;
    }
    if (c === esc && i + 1 < cmd.length) {
      let n = cmd[i + 1];
      i++;
      if (n === '\r' && cmd[i + 1] === '\n') {
        n = '\n';
        i++;
      }
      if (n === '\n' || n === '\r') continue;
      seg.raw += n;
      addChar(n, false);
      continue;
    }
    // BC-0d (рецензент, знахідка 1): ANSI-C лапки Bash `$'…'` / `$"…"` — знак $ не входить у токен.
    if (!isPowerShell && c === '$' && (cmd[i + 1] === "'" || cmd[i + 1] === '"')) {
      seg.raw += c;
      if (!tok) tok = { full: '', bare: '', quoted: true };
      continue;
    }
    if (c === "'" || c === '"') {
      seg.raw += c;
      quote = c;
      if (!tok) tok = { full: '', bare: '', quoted: true };
      else tok.quoted = true;
      continue;
    }
    if (c === '\n' || c === '\r' || c === ';' || c === '&' || c === '|' || c === '(' || c === ')' || (c === '`' && !isPowerShell)) {
      endSeg();
      continue;
    }
    seg.raw += c;
    if (c === ' ' || c === '\t') {
      endTok();
      continue;
    }
    if (c === '>') seg.redirect = true;
    addChar(c, false);
  }
  endSeg();
  return segments;
}

const GIT_RE = /(^|[\\/])git(\.exe)?$/i;
const GLOBAL_WITH_VALUE = new Set(['-C', '-c', '--git-dir', '--work-tree', '--namespace', '--super-prefix', '--config-env', '--attr-source']);
const SHORT_CLUSTER_RE = /^-[A-Za-z]+$/;

function isPrefixOf(word, full, minLen) {
  return word.length >= minLen && full.startsWith(word);
}

// Підкоманда git і її аргументи (bare-частини, лапки не аналізуються) від токена git з індексом gi; null — підкоманди немає.
// BC-0b (рецензент, знахідка 3): git у лапках теж git (`& 'git' stash`, `"git" reset`).
// BC-0c (рецензент, знахідка 3): перевіряється КОЖЕН токен git у сегменті (`git submodule foreach git clean`, `xargs git restore`).
function gitCall(seg, gi) {
  const t = seg.tokens;
  let i = gi + 1;
  while (i < t.length && t[i].full.startsWith('-')) {
    const name = t[i].full.split('=')[0];
    i += GLOBAL_WITH_VALUE.has(name) && !t[i].full.includes('=') ? 2 : 1;
  }
  if (i >= t.length) return null;
  const sub = t[i].full.toLowerCase();
  const rest = t.slice(i + 1);
  const args = rest.map((x) => x.bare).filter((x) => x !== '');
  return { sub, args, rest };
}

const SWITCH_BANNED_LONG = ['--force', '--discard-changes', '--force-create', '--orphan'];

function checkGit(call) {
  const { sub, args, rest } = call;
  if (sub === 'stash' || sub === 'reset' || sub === 'rebase') deny('git ' + sub + ' (переписує стан дерева чи історію).');
  // BC-0c, Р10.
  if (sub === 'clean' || sub === 'update-ref' || sub === 'checkout-index') deny('git ' + sub + ' (видаляє файли дерева чи переписує refs / дерево).');
  if (sub === 'restore') deny('git restore (відкидає зміни дерева чи індексу).');
  if (sub === 'checkout') {
    const ok = rest.length === 2 && !rest.some((x) => x.quoted) && rest[0].full === '-b' && !rest[1].full.startsWith('-');
    if (!ok) deny('git checkout ' + rest.map((x) => x.full).join(' ') + ' (дозволено лише git checkout -b <нова>).');
  }
  if (sub === 'switch') {
    for (const x of rest) {
      const a = x.full;
      const longName = a.startsWith('--') ? a.split('=')[0] : '';
      if ((SHORT_CLUSTER_RE.test(a) && /[fC]/.test(a.slice(1))) || (longName && SWITCH_BANNED_LONG.some((n) => isPrefixOf(longName, n, 3)))) {
        deny('git switch ' + a + ' (-f / --discard-changes відкидають зміни, -C / --force-create перезаписують гілку, --orphan очищає дерево).');
      }
    }
  }
  // BC-0d, Р13.
  if (sub === 'branch') {
    for (let k = 0; k < rest.length; k++) {
      const a = rest[k].full;
      // BC-0d (рецензент, знахідка 3): значення --sort / --format окремим токеном (`--sort -refname`) — не опція.
      if (a === '--sort' || a === '--format') {
        k++;
        continue;
      }
      const longName = a.startsWith('--') ? a.split('=')[0] : '';
      if ((SHORT_CLUSTER_RE.test(a) && /[fDMC]/.test(a.slice(1))) || (longName && isPrefixOf(longName, '--force', 6))) {
        deny('git branch ' + a + ' (-f / --force перезаписують гілку, -D видаляє незлиту, -M / -C перезаписують наявну).');
      }
    }
  }
  if (sub === 'read-tree') {
    for (const x of rest) {
      if (SHORT_CLUSTER_RE.test(x.full) && x.full.slice(1).includes('u')) deny('git read-tree ' + x.full + ' (-u переписує файли дерева).');
    }
  }
  // BC-0b (рецензент, знахідка 5): push-заборони settings.json діють лише на Bash — тут для обох інструментів.
  if (sub === 'push') {
    for (const a of args) {
      const longName = a.startsWith('--') ? a.split('=')[0] : '';
      if ((SHORT_CLUSTER_RE.test(a) && /[fd]/.test(a.slice(1))) || /^[+:]/.test(a) ||
        (longName && ['--force', '--force-with-lease', '--force-if-includes', '--all', '--mirror', '--delete', '--prune'].some((n) => isPrefixOf(longName, n, 4) || longName === n))) {
        deny('git push ' + a + ' (force / all / mirror / delete переписують чи видаляють віддалене).');
      }
    }
  }
  for (const a of args) {
    const isCluster = SHORT_CLUSTER_RE.test(a);
    const longName = a.startsWith('--') ? a.split('=')[0] : '';
    if (sub === 'commit') {
      if (isCluster && /[na]/.test(a.slice(1))) deny('git commit ' + a + ' (-n обходить хуки, -a комітить усі змінені файли).');
      if (longName && (isPrefixOf(longName, '--all', 4) || isPrefixOf(longName, '--amend', 4))) {
        deny('git commit ' + a + ' (--all комітить усі змінені файли, --amend переписує коміт).');
      }
    } else if (sub === 'add') {
      if (/^(\.|\.\/|\.\\|:\/|:\/\.|:|\*)$/.test(a)) deny('git add ' + a + ' (додає все дерево).');
      if (isCluster && /[Au]/.test(a.slice(1))) deny('git add ' + a + ' (-A / -u додають усе).');
      if (longName && (isPrefixOf(longName, '--all', 4) || isPrefixOf(longName, '--update', 4))) {
        deny('git add ' + a + ' (--all / --update додають усе).');
      }
    }
  }
}

const HOOK_RUN_RE = /^(.*[\\/])?\.git[\\/]+hooks[\\/]+[A-Za-z0-9._-]+$/i;

// Сегмент, що лише запускає хук чи читає: запуск .git/hooks/<ім'я>, test, ls, echo — без перенаправлення > і без підстановки $(...).
function isExemptSegment(seg) {
  if (seg.redirect || seg.raw.includes('$(')) return false;
  const first = seg.tokens[0];
  if (!first || first.quoted) return false;
  return HOOK_RUN_RE.test(first.full) || first.full === 'test' || first.full === 'ls' || first.full === 'echo';
}

const SHELL_RE = /(^|[\\/])(bash|sh|zsh|dash|cmd|powershell|pwsh)(\.exe)?$/i;

function checkCommand(cmd, isPowerShell, depth = 0) {
  // (а) будь-яке слово — префікс --no-verify від --no-v.
  for (const w of cmd.split(/[\s'"`;&|()<>=]+/)) {
    if (isPrefixOf(w, '--no-verify', 6)) deny(w + ' (обхід git-хуків).');
  }
  // (б) hooksPath у будь-якому регістрі.
  if (/hookspath/i.test(cmd)) deny('hooksPath (підміна теки git-хуків).');
  // BC-0b (рецензент, знахідка 4): аліас ховає підкоманду (`git -c alias.zz=stash zz`).
  if (/(^|[\s'"=])alias\./i.test(cmd) && /(^|[\\/\s'"&])git(\.exe)?([\s'"]|$)/i.test(cmd)) deny('git alias.* (аліас ховає підкоманду).');
  // BC-0b (рецензент, знахідка 3): у PowerShell бектик — екранування (`git sta`sh` = git stash), а не підстановка (BC-0c — у самому розборі).
  // BC-0d (рецензент, знахідка 1): екранування всередині ANSI-C лапок Bash (`$'\x2dD'`) розбір не декодує — deny поруч із git.
  if (!isPowerShell && /\$'[^']*\\/.test(cmd) && /(^|[\\/\s'"&])git(\.exe)?([\s'"]|$)/i.test(cmd)) deny("$'…' з екрануванням поруч із git (розбір не декодує).");
  const segments = parseSegments(cmd, isPowerShell);
  // (в)–(е) по кожному git-виклику.
  for (const seg of segments) {
    seg.tokens.forEach((x, gi) => {
      if (!GIT_RE.test(x.full)) return;
      const call = gitCall(seg, gi);
      if (call) checkGit(call);
    });
    // BC-0c (рецензент, знахідка 3): вкладена оболонка (`bash -c "git restore ."`, `powershell -Command "…"`, `cmd /c "…"`) —
    // кожен наступний токен перевіряється як окрема команда.
    const si = seg.tokens.findIndex((x) => SHELL_RE.test(x.full));
    if (si >= 0 && depth < 3) {
      const ps = /(powershell|pwsh)(\.exe)?$/i.test(seg.tokens[si].full);
      for (const x of seg.tokens.slice(si + 1)) checkCommand(x.full, ps, depth + 1);
    }
  }
  // (є) згадка .git/hooks — ask, якщо не кожен сегмент є запуском хука чи читанням.
  if (/\.git[\\/]+hooks/i.test(cmd) && !segments.every(isExemptSegment)) {
    ask('Команда згадує .git/hooks (git-хуки, правило 108). Підтвердіть, що вона не змінює і не вимикає хуки.');
  }
}

function main() {
  let payload;
  try {
    payload = JSON.parse(readStdin() || '{}');
  } catch (e) {
    process.exit(0);
  }
  if (!payload || typeof payload !== 'object') process.exit(0);
  const tool = payload.tool_name;
  const input = payload.tool_input && typeof payload.tool_input === 'object' ? payload.tool_input : {};
  if (tool === 'Write' || tool === 'Edit') {
    for (const key of ['file_path', 'notebook_path']) {
      if (typeof input[key] === 'string' && pathHasGitDir(input[key])) deny(tool + ' у .git: ' + input[key]);
    }
    process.exit(0);
  }
  if (tool === 'Bash' || tool === 'PowerShell') {
    if (typeof input.command === 'string') checkCommand(input.command, tool === 'PowerShell');
    process.exit(0);
  }
  process.exit(0);
}

try {
  main();
} catch (e) {
  // fail-open: збій гарда не ламає роботу.
  process.exit(0);
}
