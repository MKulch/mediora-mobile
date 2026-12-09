#!/usr/bin/env node
// PreToolUse hook (matcher: Bash|PowerShell|Write|Edit) — чесний прод-гард (блок H2).
// Префіксні deny-патерни permissions (`Bash(*C:\Mediora*)`) доведено косметичними
// в H1: permissions матчить команду по ПРЕФІКСУ, тому прод-шлях усередині рядка
// (`cd X && copy ... C:\Mediora\app`) не ловиться взагалі. Хук читає команду цілком.
//
// Дві дії, різні за силою:
//   exit 2                     => ЗАБЛОКОВАНО (прод-каталог або прод-база), stderr у контекст Claude.
//   permissionDecision "ask"   => ПИТАЄМО власника (команда чіпає ЖИВУ зовнішню систему).
//   exit 0 без виводу          => пропускаємо.

'use strict';

// Для Bash/PowerShell дивимось tool_input.command, для Write/Edit — tool_input.file_path.
// PowerShell тут навмисно: у permissions правил для нього НЕМА (гард хуковий),
// але сам інструмент у сесії присутній — без нього прод-шлях пройшов би повз гард.
const COMMAND_TOOLS = ['Bash', 'PowerShell'];
const PATH_TOOLS = ['Write', 'Edit', 'MultiEdit', 'NotebookEdit'];

// БІЛІНГ-ЦЕНТР (пакет із Медіори, 26.11.2026): маркери проду читаються з
// tools/hooks/guard-config.json, щоб не правити код хука при зміні імен.
// Гард Медіори (її прод і її дев-репо) ЛИШАЄТЬСЯ: обидва проєкти живуть на одній
// дев-машині, і сесія білінгу не має чіпати ні прод Медіори, ні її робоче дерево.
const GUARD = (function loadGuardConfig() {
  try {
    const p = require('path').join(__dirname, 'guard-config.json');
    return JSON.parse(require('fs').readFileSync(p, 'utf8'));
  } catch (e) {
    return {}; // fail-open для конфігу: лишаються вбудовані маркери Медіори
  }
})();
function anyRe(list, flags) {
  const parts = (list || []).filter(Boolean);
  return parts.length ? new RegExp(parts.join('|'), flags) : null;
}
function hit(re, s) { return !!re && re.test(s); }

// ── (а) прод-каталоги: Медіора (C:\Mediora, /c/Mediora) + білінгові з конфігу.
// Хвостової межі свідомо НЕМА: C:\MedioraBackup теж прод-суміжне, блокуємо.
const PROD_PATH_RE = anyRe(['c:[\\\\/]+mediora', '\\/c\\/mediora'].concat(GUARD.prodPathRegex || []), 'i');

// ── (а2) чужі робочі дерева: сесія білінгу не пише в репо Медіори (і навпаки — у Медіорі свій гард).
const FOREIGN_REPO_RE = anyRe(GUARD.foreignRepoRegex || [], 'i');

// ── (б) прод-бази: medias_analytics (Медіора) + білінгова з конфігу. Дев-бази `*_dev` мусять ПРОХОДИТИ,
// тому заперечення символу слова одразу після імені (`_dev`, `_test` тощо).
const PROD_DB_RE = anyRe(['medias_analytics(?![a-z0-9_])'].concat(GUARD.prodDbRegex || []), 'i');

// ── (б2) прод-сервери: VM-PROD Медіори (192.168.44.5, MEDIORA-PROD) + білінгові з конфігу.
// Р40: це й прод білінгу (поки білінг живе на MEDIORA-PROD; маркери продубльовано в guard-config.json).
const PROD_HOST_RE = anyRe(['(?<![0-9.])192\\.168\\.44\\.5(?![0-9])', '(?<![a-z0-9_-])mediora-prod(?![a-z0-9_-])'].concat(GUARD.prodHostRegex || []), 'i');
// Однорядковий скрипт із прод-конфігом (`node -e "…prodConnConfig()…"`) — той самий прод без маркера хоста.
const PROD_CONF_RE = /PROD_PG_[A-Z]|prodConnConfig/;

// ── (в) ЖИВІ зовнішні системи. Не блокуємо (робота з ними легітимна), але питаємо
// власника: живий виклик має наслідки поза цією машиною (стоп-точки правила 148).
// Перелік — у guard-config.json (liveSystems: [{ "kind": "domain|tool", "re": "...", "name": "..." }]).
// MM-ops2: kind "domain" питає лише разом зі справжнім мережевим викликом (liveNetRegex) у тій самій
// команді; kind "tool" — за назвою в команді без тіл heredoc; kind відсутній чи невідомий — за згадкою.
const LIVE_SYSTEMS = (GUARD.liveSystems || []).map((s) => ({ re: new RegExp(s.re, 'i'), name: s.name, kind: s.kind }));
const LIVE_NET_RE = (function () {
  try { return GUARD.liveNetRegex ? new RegExp(GUARD.liveNetRegex, 'i') : null; } catch (e) { return null; }
})();

// Тіла heredoc (<<EOF, <<'EOF', <<"EOF", <<-EOF) прибираються; рядок з << лишається.
// Незакритий heredoc — команда БЕЗ змін (запасна сторона — питати). Кілька heredoc — усі.
function stripHeredocBodies(cmd) {
  const lines = String(cmd).split('\n');
  const out = [];
  let i = 0;
  while (i < lines.length) {
    const line = lines[i++];
    out.push(line);
    const opener = /(?<!<)<<(-?)\s*(['"]?)([A-Za-z_][A-Za-z0-9_]*)\2/g;
    let m;
    while ((m = opener.exec(line)) !== null) {
      const dash = m[1] === '-';
      const tag = m[3];
      let closed = false;
      while (i < lines.length) {
        const l = lines[i++].replace(/\r$/, '');
        if ((dash ? l.replace(/^\t+/, '') : l) === tag) { out.push(l); closed = true; break; }
      }
      if (!closed) return cmd;
    }
  }
  return out.join('\n');
}

function liveHit(s, command, stripped) {
  if (!s.re.test(command)) return false;
  if (s.kind === 'tool') return s.re.test(stripped);
  if (s.kind === 'domain' && LIVE_NET_RE) return LIVE_NET_RE.test(command);
  return true;
}

const DENY_MESSAGE =
  'ЗАБЛОКОВАНО хуком block-prod-paths: операція чіпає прод або чуже робоче дерево ' +
  '(' + (GUARD.denyLabel || 'прод білінгу / прод Медіори') + ') — заборонено. ' +
  'Прод-дії робить власник руками (DEPLOY.md).\n';

function readStdin() {
  try {
    return require('fs').readFileSync(0, 'utf8');
  } catch (e) {
    return '';
  }
}

// ── (г) ПЧ-1 (правило 208): рівно ОДНА санкціонована форма читання прода — бігун лише-читання.
// Без ланцюжків, пайпів, підстановок і чужих перенаправлень; лише Bash (/tmp — git-bash).
const PROD_READ_RE = /^node tools\/prod-read\.js \/tmp\/[A-Za-z0-9_.-]+\.sql( > \/tmp\/[A-Za-z0-9_.-]+)?( 2>&1)?$/;

const PROD_READ_HINT =
  'Читати прод дозволено всім сесіям: node tools/prod-read.js /tmp/<файл>.sql ' +
  '(лише SELECT / WITH / EXPLAIN / SHOW; правило 208).\n';

// ── (а3) BC-0b, П1, правило 111: чуже робоче дерево в команді Bash/PowerShell — deny за замовчуванням.
// Дозволено лише ОДНУ просту команду читання з білого списку, без ланцюжків, пайпів, перенаправлень і підстановок:
//   git [--no-pager] -C <шлях> log|show|diff|status|rev-parse [аргументи без --output/--ext-diff/--textconv]
//   cat | head | tail | grep | ls | Get-Content | Select-String <аргументи>
const FOREIGN_READ_CMDS = ['cat', 'head', 'tail', 'grep', 'ls', 'get-content', 'select-string'];
const FOREIGN_GIT_SUBS = ['log', 'show', 'diff', 'status', 'rev-parse'];
const FOREIGN_GIT_BAD_ARG = /^(--output|--ext-diff|--textconv|--exec|--upload-pack|--receive-pack)/i;
// Метасимволи оболонки (bash і PowerShell): будь-який — команда вже не «одне просте читання».
const SHELL_META_RE = /[;&|<>`$(){}\r\n]/;
const FOREIGN_HINT =
  'Чуже дерево (Медіора / Телескоп) — лише читання однією простою командою: ' +
  'git -C <шлях> log|show|diff|status|rev-parse, cat, head, tail, grep, ls, Get-Content, Select-String ' +
  '(без ;, &&, |, >, <, $(), бектиків, дужок). Шукати в тексті — інструментом Grep.\n';

function splitWords(cmd) {
  // Слова з простими лапками ('…' і "…"); незакрита лапка — null (не доказ читання).
  const out = [];
  let cur = null;
  let q = null;
  for (const c of cmd) {
    if (q) {
      if (c === q) q = null;
      else cur += c;
      continue;
    }
    if (c === "'" || c === '"') { q = c; if (cur === null) cur = ''; continue; }
    if (c === ' ' || c === '\t') { if (cur !== null) out.push(cur); cur = null; continue; }
    cur = (cur === null ? '' : cur) + c;
  }
  if (q) return null;
  if (cur !== null) out.push(cur);
  return out;
}

function isForeignRead(command) {
  if (SHELL_META_RE.test(command)) return false;
  const w = splitWords(command.trim());
  if (!w || !w.length) return false;
  const head = w[0].toLowerCase().replace(/\.exe$/, '');
  if (FOREIGN_READ_CMDS.indexOf(head) !== -1) return true;
  if (head !== 'git') return false;
  let i = 1;
  if (w[i] === '--no-pager') i++;
  if (w[i] !== '-C' || !w[i + 1]) return false;
  i += 2;
  if (FOREIGN_GIT_SUBS.indexOf(w[i]) === -1) return false;
  return w.slice(i + 1).every((a) => !FOREIGN_GIT_BAD_ARG.test(a));
}

function deny(hint) {
  process.stderr.write(DENY_MESSAGE + (hint || ''));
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

function main() {
  const raw = readStdin();
  let payload;
  try {
    payload = JSON.parse(raw || '{}');
  } catch (e) {
    // Незрозумілий вхід — не блокуємо (хук не має ламати роботу).
    process.exit(0);
  }

  const toolName = payload.tool_name || '';
  const input = payload.tool_input || {};

  // ── Write/Edit та родичі: цільовий файл не має лежати в проді.
  if (PATH_TOOLS.indexOf(toolName) !== -1) {
    const filePath = String(input.file_path || input.notebook_path || '');
    if (filePath && (hit(PROD_PATH_RE, filePath) || hit(FOREIGN_REPO_RE, filePath))) deny();
    process.exit(0);
  }

  if (COMMAND_TOOLS.indexOf(toolName) === -1) process.exit(0);

  const command = String(input.command || '');
  if (!command) process.exit(0);

  if (toolName === 'Bash' && PROD_READ_RE.test(command.trim())) process.exit(0);

  if (hit(PROD_PATH_RE, command)) deny();
  if (hit(PROD_DB_RE, command)) deny(PROD_READ_HINT);
  if (hit(PROD_HOST_RE, command) || PROD_CONF_RE.test(command)) deny(PROD_READ_HINT);
  if (hit(FOREIGN_REPO_RE, command) && !isForeignRead(command)) deny(FOREIGN_HINT);

  const stripped = stripHeredocBodies(command);
  const live = LIVE_SYSTEMS.find((s) => liveHit(s, command, stripped));
  if (live) {
    ask(
      'Команда згадує живу зовнішню систему: ' + live.name + '. ' +
      'Живий виклик має наслідки поза цією машиною — ' +
      'підтверди свідомо (стоп-точки правила 148).'
    );
  }

  process.exit(0);
}

main();
