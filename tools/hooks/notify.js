#!/usr/bin/env node
// Notification / Stop hook — звуковий сигнал власнику (Windows).
// Виклик: node notify.js notification | node notify.js stop
// Notification — два висхідні тони (Claude чогось чекає),
// Stop — один низький довший тон (сесія відпрацювала).
// Завжди exit 0: сигнал ніколи не блокує роботу.

'use strict';

const { spawnSync } = require('child_process');

const TONES = {
  notification: [[880, 140], [1175, 180]],
  stop: [[523, 320]]
};

function main() {
  const kind = (process.argv[2] || 'notification').toLowerCase();
  const tones = TONES[kind] || TONES.notification;

  if (process.platform !== 'win32') process.exit(0);

  const script = tones.map((t) => '[console]::beep(' + t[0] + ',' + t[1] + ')').join('; ');

  try {
    spawnSync('powershell', ['-NoProfile', '-NonInteractive', '-Command', script], {
      windowsHide: true,
      timeout: 8000,
      stdio: 'ignore'
    });
  } catch (e) {
    // Звук — не критичний шлях: будь-який збій ковтаємо.
  }
  process.exit(0);
}

main();
