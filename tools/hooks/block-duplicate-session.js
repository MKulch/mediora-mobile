#!/usr/bin/env node
// UserPromptSubmit hook — зупиняє дослівний повтор промпту сесії (рядок «# СЕСІЯ:» серед перших 6 непорожніх рядків).
// Перший запуск лишає позначку <тека>/<відбиток>.json (атомарно, 'wx'); повтор того самого тексту → exit 2,
// повідомлення в stderr (бачить лише людина). stdout не пишеться НІКОЛИ: при exit 0 він іде в контекст моделі.
// Будь-яка помилка → exit 0 без виводу (хук fail-open, промпт проходить).

'use strict';

const fs = require('fs');
const path = require('path');
const os = require('os');
const crypto = require('crypto');

const HEAD_LINES = 6;
const MARK = '# СЕСІЯ:';
const MAX_AGE_MS = 14 * 24 * 60 * 60 * 1000;
const WRAP_TAG = /<\/?pasted_content\b[^>]*>/g;
const MAX_CODE = 80;

// Застосунок обгортає кожну вставку тегом pasted_content з випадковим id — вирізаємо перед усім іншим.
function normalize(prompt) {
  return prompt.replace(WRAP_TAG, '').replace(/\r\n/g, '\n').split('\n').map((l) => l.replace(/\s+$/, '')).join('\n').trim();
}

function sessionCode(norm) {
  const lines = norm.split('\n').filter((l) => l.trim() !== '').slice(0, HEAD_LINES);
  for (const line of lines) {
    const t = line.replace(/^\s+/, '');
    if (!t.startsWith(MARK)) continue;
    const rest = t.slice(MARK.length).trim();
    if (!rest) return 'без коду';
    return rest.length > MAX_CODE ? rest.slice(0, MAX_CODE) + '…' : rest;
  }
  return null;
}

function fingerprint(norm) {
  return crypto.createHash('sha256').update(norm, 'utf8').digest('hex').slice(0, 16);
}

function kyivTime(iso) {
  const d = new Date(iso);
  if (!iso || Number.isNaN(d.getTime())) return 'невідомо';
  const p = {};
  for (const x of new Intl.DateTimeFormat('en-GB', {
    timeZone: 'Europe/Kyiv', year: 'numeric', month: '2-digit', day: '2-digit',
    hour: '2-digit', minute: '2-digit', hourCycle: 'h23',
  }).formatToParts(d)) p[x.type] = x.value;
  return p.day + '.' + p.month + '.' + p.year + ' ' + p.hour + ':' + p.minute;
}

function sweep(dir) {
  try {
    const now = Date.now();
    for (const name of fs.readdirSync(dir)) {
      try {
        const f = path.join(dir, name);
        const st = fs.statSync(f);
        if (st.isFile() && now - st.mtimeMs > MAX_AGE_MS) fs.unlinkSync(f);
      } catch (e) { /* мовчки */ }
    }
  } catch (e) { /* мовчки */ }
}

function main() {
  const input = JSON.parse(fs.readFileSync(0, 'utf8'));
  const prompt = input && input.prompt;
  if (typeof prompt !== 'string') return 0;
  const norm = normalize(prompt);
  const code = sessionCode(norm);
  if (code === null) return 0;

  // BC-1b (П6, Р44): ім'я білінгу першим, MEDIORA_ — запасне (пакет перенесено з Медіори).
  const dir = process.env.BILLING_PROMPT_GUARD_DIR || process.env.MEDIORA_PROMPT_GUARD_DIR ||
    path.join(os.tmpdir(), 'billing-prompt-guard');
  fs.mkdirSync(dir, { recursive: true });
  sweep(dir);

  const file = path.join(dir, fingerprint(norm) + '.json');
  let fd;
  try {
    fd = fs.openSync(file, 'wx');
  } catch (e) {
    if (e.code !== 'EEXIST') return 0;
    let prev = {};
    try { prev = JSON.parse(fs.readFileSync(file, 'utf8')) || {}; } catch (e2) { prev = {}; }
    const shownCode = typeof prev.code === 'string' && prev.code ? prev.code : code;
    const winPath = path.resolve(file).replace(/\//g, '\\');
    process.stderr.write(
      'Повтор зупинено: цей промпт (сесія ' + shownCode + ') уже запускали ' + kyivTime(prev.at) +
      ' за Києвом. Друга сесія не стартувала.\n' +
      'Якщо повторюєте свідомо — зніміть позначку і надішліть промпт ще раз:\n' +
      'Remove-Item "' + winPath + '"\n'
    );
    return 2;
  }
  try {
    fs.writeSync(fd, JSON.stringify({
      code,
      at: new Date().toISOString(),
      session_id: typeof input.session_id === 'string' ? input.session_id : null,
    }));
  } finally {
    fs.closeSync(fd);
  }
  return 0;
}

let rc = 0;
try { rc = main(); } catch (e) { rc = 0; }
process.exit(rc);
