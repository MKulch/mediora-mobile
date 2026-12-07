#!/usr/bin/env node
// PostToolUse hook (matcher: Edit|Write) — механізація правила 2 CLAUDE.md
// («після змін node --check обов'язково»).
// Синтаксична перевірка щойно записаного .js-файлу.
// exit 2 => Claude бачить помилку і мусить її полагодити; exit 0 => тихо.

'use strict';

const fs = require('fs');
const { spawnSync } = require('child_process');

function readStdin() {
  try {
    return fs.readFileSync(0, 'utf8');
  } catch (e) {
    return '';
  }
}

function checkAs(filePath, asModule) {
  if (!asModule) {
    return spawnSync(process.execPath, ['--check', filePath], { encoding: 'utf8' });
  }
  // Фолбек для ESM-файлів із розширенням .js (CommonJS-парсер їх відкидає).
  return spawnSync(process.execPath, ['--input-type=module', '--check'], {
    input: fs.readFileSync(filePath, 'utf8'),
    encoding: 'utf8'
  });
}

function main() {
  let payload;
  try {
    payload = JSON.parse(readStdin() || '{}');
  } catch (e) {
    process.exit(0);
  }

  const filePath =
    (payload.tool_response && payload.tool_response.filePath) ||
    (payload.tool_input && payload.tool_input.file_path) ||
    '';

  if (!filePath) process.exit(0);
  if (!/\.(js|cjs|mjs)$/i.test(String(filePath))) process.exit(0);

  let exists = false;
  try {
    exists = fs.statSync(filePath).isFile();
  } catch (e) {
    exists = false;
  }
  if (!exists) process.exit(0);

  const isModule = /\.mjs$/i.test(String(filePath));
  let res = checkAs(filePath, isModule);

  if (res.status !== 0 && !isModule) {
    const err = String(res.stderr || '');
    if (/import statement outside a module|Unexpected token 'export'|await is only valid/i.test(err)) {
      const retry = checkAs(filePath, true);
      if (retry.status === 0) process.exit(0);
      res = retry;
    }
  }

  if (res.status === 0) process.exit(0);

  process.stderr.write(
    'node --check ПРОВАЛЕНО для ' + filePath + ' (правило 2 CLAUDE.md):\n' +
    String(res.stderr || res.stdout || '(без виводу)').trim() + '\n'
  );
  process.exit(2);
}

main();
