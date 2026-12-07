#!/usr/bin/env node
// SessionStart hook — впорскує git-стан репозиторію в контекст сесії.
// stdout SessionStart-хука потрапляє в контекст Claude.
// Завжди exit 0: цей хук нічого не блокує.

'use strict';

const path = require('path');
const { spawnSync } = require('child_process');

const projectDir = process.env.CLAUDE_PROJECT_DIR || path.resolve(__dirname, '..', '..');

function git(args) {
  const res = spawnSync('git', ['-C', projectDir].concat(args), { encoding: 'utf8' });
  if (res.error || res.status !== 0) return null;
  return String(res.stdout || '').trim();
}

function main() {
  const head = git(['log', '-1', '--format=%H %s']);
  if (head === null) process.exit(0); // не git-репо або git недоступний — мовчимо

  const status = git(['status', '--short']);
  const lines = [];
  lines.push('[git] HEAD: ' + head);
  if (status) {
    // Обрізаємо: брудне дерево (напр. після збірки web/) інакше з'їдає контекст
    // сесії сотнями рядків ще до першого промпту.
    const MAX = 30;
    const all = status.split('\n');
    lines.push('[git] status --short (незакомічені зміни):');
    lines.push(all.slice(0, MAX).join('\n'));
    if (all.length > MAX) {
      lines.push('[git] … і ще ' + (all.length - MAX) + ' рядків (усього ' + all.length + ') — `git status --short`');
    }
  } else {
    lines.push('[git] дерево чисте');
  }
  process.stdout.write(lines.join('\n') + '\n');
  process.exit(0);
}

main();
