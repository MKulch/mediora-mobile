#!/usr/bin/env node
// PreToolUse hook (matcher: Bash) — allow без підтвердження ЛИШЕ для команд, які класифікатор
// bash-readonly.js довів як read-only. Інакше — порожній stdout і exit 0 (звичайний потік дозволів).
// Промах (Bash без allow) дописується рядком JSON у <корінь>/tmp/hook-readonly-misses.jsonl (tmp/ — у .gitignore);
// будь-яка помилка журналу ковтається і рішення не змінює.

'use strict';

const fs = require('fs');
const path = require('path');

const MISS_MAX_BYTES = 1024 * 1024;
const MISS_CMD_MAX = 2000;
let pending = null; // { root, cwd, command } — Bash-виклик, для якого рішення ще не прийнято

function maskSecrets(s) {
  return s.replace(/(?<![A-Za-z0-9_])([A-Za-z0-9_]*(?:PASS|PWD|TOKEN|SECRET|KEY)[A-Za-z0-9_]*)=((?:\\[\s\S]|[^\s;&|"'\\]+|"(?:\\[\s\S]|[^"\\])*"?|'[^']*'?)*)/gi, '$1=***');
}

function logMiss(reason) {
  const p = pending;
  pending = null;
  if (!p) return;
  try {
    const dir = path.join(p.root, 'tmp');
    const file = path.join(dir, 'hook-readonly-misses.jsonl');
    let size = 0;
    try { size = fs.statSync(file).size; } catch (e) { fs.mkdirSync(dir, { recursive: true }); }
    if (size > MISS_MAX_BYTES) return;
    const command = typeof p.command === 'string' ? maskSecrets(p.command).slice(0, MISS_CMD_MAX) : String(p.command);
    fs.appendFileSync(file, JSON.stringify({
      ts: new Date().toISOString(),
      reason: maskSecrets(String(reason)),
      cwd: path.relative(p.root, p.cwd) || '.',
      command,
    }) + '\n');
  } catch (e) { /* журнал не впливає на рішення */ }
}

// Будь-яка затримка чи виняток → нічого не вирішуємо.
setTimeout(() => { logMiss('timeout'); process.exit(0); }, 3000).unref();

function main() {
  const root = process.env.CLAUDE_PROJECT_DIR || '';
  if (!root) return;
  let payload;
  try { payload = JSON.parse(fs.readFileSync(0, 'utf8')); } catch (e) { return; }
  if (!payload || payload.tool_name !== 'Bash' || !payload.tool_input) return;
  const command = payload.tool_input.command;
  const cwd = payload.cwd || root;
  pending = { root, cwd, command };
  const { classify } = require('./bash-readonly');
  const r = classify(command, { root, cwd });
  if (!r || r.ok !== true) { logMiss(r ? r.reason : 'no result'); return; }
  pending = null;
  process.stdout.write(JSON.stringify({
    hookSpecificOutput: {
      hookEventName: 'PreToolUse',
      permissionDecision: 'allow',
      permissionDecisionReason: r.harness
        ? 'approve-readonly-bash: виняток «харнес» (правило 209) — виконання відстеженого tests/ проти дев-бази, НЕ read-only'
        : 'approve-readonly-bash: read-only за граматикою v1',
    },
  }));
}

try { main(); } catch (e) { logMiss('exception: ' + (e && e.message)); }
process.exitCode = 0;
