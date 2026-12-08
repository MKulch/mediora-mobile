#!/usr/bin/env node
// PreToolUse hook (matcher: Bash) — allow без картки для СВОЇХ дій гілки (MM-ops, Р-рішення власника 2026-12-08).
// Рішення allow — ЛИШЕ коли виконано все:
//  (а) гарди block-prod-paths.js і block-git-danger.js, запущені дочірнім процесом з тим самим stdin,
//      обидва дали код 0 і порожній stdout (не deny і не ask); їхню логіку тут НЕ дублюємо;
//  (б) немає rm з рекурсією і примусом разом (deny settings.json `Bash(rm -rf *)` лишається чинним);
//  (в) кожен абсолютний шлях у команді — з білого списку (свої теки, сертифікат, whoami, tool-results проєкту);
//  (г) немає ~, $HOME / $USERPROFILE / $APPDATA / $LOCALAPPDATA / $TEMP / $TMP, %ІМ'Я% і сегмента `..`;
//  (д) немає маркерів секретів;
//  (е) немає згадки .git/hooks (картка лишається завжди, Л5).
// Інакше — порожній stdout і exit 0 (звичайний потік дозволів, тобто картка). Помилка чи час > 3 с — так само.

'use strict';

const fs = require('fs');
const path = require('path');
const { spawnSync } = require('child_process');

const STARTED = Date.now();
const LIMIT_MS = 3000;
const GUARDS = ['block-prod-paths.js', 'block-git-danger.js'];

// Будь-яка затримка → нічого не вирішуємо.
setTimeout(() => process.exit(0), LIMIT_MS).unref();

// Межі слова, після яких починається шлях: початок, пробіл, лапки, =, >, <, (, ;, |, &.
const START = String.raw`(?:^|[\s'"\x60=<>(;|&])`;
// Символи, що закінчують шлях.
const END_CH = String.raw`[\s'"\x60<>;|&()]`;

// (в) Білий список — після нормалізації: нижній регістр, \ → /, /c/ → c:/.
const ALLOW_TREES = ['c:/work/mediora-mobile', 'c:/temp/mm'];
const ALLOW_FILES = ['c:/work/certs/sectigo-chain.pem', 'c:/windows/system32/whoami.exe', '/dev/null'];
const TOOL_RESULTS = /^c:\/users\/[^/]+\/\.claude\/projects\/c--work-mediora-mobile\/[a-z0-9-]+\/tool-results\/[a-z0-9._-]+$/;

function normalize(p) {
  let s = p.replace(/\\/g, '/').toLowerCase();
  const m = /^\/([a-z])(\/|$)/.exec(s);
  if (m) s = m[1] + ':' + s.slice(2);
  s = s.replace(/\/{2,}/g, '/');
  if (s.length > 3 && s.endsWith('/')) s = s.slice(0, -1);
  return s;
}

function isAllowedPath(raw) {
  // //c/… та інші подвійні слеші на початку — не наші форми.
  if (/^[\/\\]{2}/.test(raw)) return false;
  const s = normalize(raw);
  for (const t of ALLOW_TREES) {
    if (s === t || s.startsWith(t + '/')) return true;
  }
  if (ALLOW_FILES.includes(s)) return true;
  return TOOL_RESULTS.test(s);
}

// Усі абсолютні шляхи в тексті команди: /<щось>…, <буква>:\…, <буква>:/…, <буква>: окремим словом.
function absolutePaths(cmd) {
  const re = new RegExp(START + String.raw`((?:\/(?!\/)|[\/\\]{2}|[A-Za-z]:(?=[\\/]|` + END_CH + String.raw`|$))[^\s'"\x60<>;|&()]*)`, 'g');
  const out = [];
  let m;
  while ((m = re.exec(cmd)) !== null) {
    const tok = m[1];
    // Голий «/» (напр. у awk-виразі) теж шлях — до кореня; не наш.
    out.push(tok);
    if (m[0].length === 0) re.lastIndex++;
  }
  return out;
}

// Адреси http(s) — не шляхи: вирізаємо перед пошуком шляхів (живі хости вже ловить гард).
function stripUrls(cmd) {
  return cmd.replace(/\b(?:https?|ftp|wss?):\/\/[^\s'"\x60<>;|&()]*/gi, ' ');
}

// (б) rm з рекурсією і примусом разом.
function hasRmRecursiveForce(cmd) {
  const re = /(?:^|[\s;|&(\x60])(?:\S*\/)?rm(?=\s)([^;|&\n]*)/g;
  let m;
  while ((m = re.exec(cmd)) !== null) {
    const args = m[1].split(/\s+/).filter(Boolean).map((a) => a.replace(/^['"]|['"]$/g, ''));
    let rec = false;
    let force = false;
    for (const a of args) {
      if (a === '--recursive') rec = true;
      else if (a === '--force') force = true;
      else if (/^-[A-Za-z]+$/.test(a)) {
        if (/[rR]/.test(a)) rec = true;
        if (/f/.test(a)) force = true;
      }
    }
    if (rec && force) return true;
  }
  return false;
}

// (г) Домашні й тимчасові змінні, ~, %ІМ'Я%, сегмент `..`.
function hasEscapes(cmd) {
  if (new RegExp(START + '~').test(cmd)) return true;
  if (/\$\{?(?:HOME|USERPROFILE|APPDATA|LOCALAPPDATA|TEMP|TMP)(?![A-Za-z0-9_])/i.test(cmd)) return true;
  if (/%[A-Za-z_][A-Za-z0-9_()]*%/.test(cmd)) return true;
  if (/(?:^|[\/\\\s'"\x60=<>(;|&])\.\.(?=[\/\\\s'"\x60<>;|&)]|$)/.test(cmd)) return true;
  return false;
}

// (д) Маркери секретів; дозволений сертифікат вирізаємо перед перевіркою .pem.
function hasSecrets(cmd) {
  const c = cmd.replace(/(?:[A-Za-z]:|\/[A-Za-z])[\\/]Work[\\/]certs[\\/]sectigo-chain\.pem/gi, ' ');
  return /\.env(?![A-Za-z0-9_])|settings\.local\.json|\.ssh(?![A-Za-z0-9_])|id_rsa|\.(?:jks|keystore|p8|p12|pem)(?![A-Za-z0-9_])|credentials\.json|\.npmrc|\.expo[\\/]/i.test(c);
}

// (а) Гарди дочірнім процесом: обидва — код 0 і порожній stdout.
function guardsClean(stdin) {
  for (const g of GUARDS) {
    const left = LIMIT_MS - (Date.now() - STARTED) - 100;
    if (left <= 0) return false;
    const r = spawnSync(process.execPath, [path.join(__dirname, g)], {
      input: stdin,
      encoding: 'utf8',
      timeout: Math.min(1500, left),
      env: process.env,
      windowsHide: true,
    });
    if (r.error || r.status !== 0 || (r.stdout || '').trim() !== '') return false;
  }
  return true;
}

function decide(stdin) {
  let payload;
  try { payload = JSON.parse(stdin); } catch (e) { return false; }
  if (!payload || payload.tool_name !== 'Bash' || !payload.tool_input) return false;
  const cmd = payload.tool_input.command;
  if (typeof cmd !== 'string' || cmd.trim() === '') return false;
  if (hasRmRecursiveForce(cmd)) return false;
  if (hasEscapes(cmd)) return false;
  if (hasSecrets(cmd)) return false;
  // Л5: будь-яка згадка .git/hooks лишається карткою (гард git пропускає ls / echo — тут суворіше).
  if (/\.git[\\/]+hooks/i.test(cmd)) return false;
  for (const p of absolutePaths(stripUrls(cmd))) {
    if (!isAllowedPath(p)) return false;
  }
  if (!guardsClean(stdin)) return false;
  return Date.now() - STARTED < LIMIT_MS;
}

function main() {
  let stdin;
  try { stdin = fs.readFileSync(0, 'utf8'); } catch (e) { return; }
  if (!decide(stdin)) return;
  process.stdout.write(JSON.stringify({
    hookSpecificOutput: {
      hookEventName: 'PreToolUse',
      permissionDecision: 'allow',
      permissionDecisionReason: 'approve-own-bash: свої теки, без живих систем',
    },
  }));
}

try { main(); } catch (e) { /* fail-open: без рішення */ }
process.exitCode = 0;
