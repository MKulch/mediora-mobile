#!/usr/bin/env node
// PreToolUse hook (matcher: Write) — механізація правил 11/54 CLAUDE.md.
// Повний Write на server.js і 1c/dashboardapi.bsl заборонений: на файлах
// >800 рядків кириличного тексту Write має ризик тихого обрізання без помилки.
// exit 2 => виклик заблоковано, stderr іде в контекст Claude.

'use strict';

// БІЛІНГ-ЦЕНТР: перелік захищених файлів — у guard-config.json (fullWriteProtected).
// Додавай туди кожен файл, що переріс ~800 рядків кириличного тексту.
const PROTECTED = (function () {
  try {
    const p = require('path').join(__dirname, 'guard-config.json');
    return JSON.parse(require('fs').readFileSync(p, 'utf8')).fullWriteProtected || [];
  } catch (e) {
    return [];
  }
})();

function readStdin() {
  try {
    return require('fs').readFileSync(0, 'utf8');
  } catch (e) {
    return '';
  }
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
  if (toolName !== 'Write') process.exit(0);

  const filePath = (payload.tool_input && payload.tool_input.file_path) || '';
  if (!filePath) process.exit(0);

  const normalized = String(filePath).replace(/\\/g, '/').toLowerCase();
  const hit = PROTECTED.find((name) => normalized.endsWith('/' + name) || normalized === name);
  if (!hit) process.exit(0);

  process.stderr.write(
    'ЗАБЛОКОВАНО хуком block-full-write: повний Write на ' + hit + ' заборонено ' +
    'правилом 11/54 CLAUDE.md (тихе обрізання кириличних файлів >800 рядків). ' +
    'Використовуй точковий Edit (str_replace). Якщо Edit технічно неможливий — ' +
    'звітуй причину і чекай рішення власника.\n'
  );
  process.exit(2);
}

main();
