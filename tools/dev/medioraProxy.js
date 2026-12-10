'use strict';
// MM-1 (Л3): проксі Metro лише для розробки — телефон (Expo Go через тунель) ходить
// у дев Медіори через той самий адрес Metro: /__mediora/api/* → <MEDIORA_DEV_URL>/api/*.
// Інші шляхи під /__mediora/ → 404. З запиту знімаються Origin, Referer і Cookie,
// з відповіді — Set-Cookie. Без нових залежностей (Node http).

const http = require('http');

const PREFIX = '/__mediora/';
const API_PREFIX = '/__mediora/api/';
const STRIP_REQUEST = ['origin', 'referer', 'cookie'];
// MM-8c (Л2): заміри — лише «Сповіщення» і «Медіа · Файли · Посилання»; у рядку шлях БЕЗ рядка запиту (правило 400).
const MEASURED = /^\/api\/mediora\/(?:(?:attention|notifications)(?:\/|$)|conversations\/\d+\/shared$)/;

function sendJson(res, status, obj) {
  const body = JSON.stringify(obj);
  res.writeHead(status, { 'Content-Type': 'application/json; charset=utf-8', 'Content-Length': Buffer.byteLength(body) });
  res.end(body);
}

function createMedioraProxy(options) {
  const target = (options && options.target) || process.env.MEDIORA_DEV_URL || 'http://127.0.0.1:3000';
  const base = new URL(target);
  if (base.protocol !== 'http:') throw new Error('MEDIORA_DEV_URL: лише http:// (дев Медіори)');
  const log = (options && options.log) || console.log;

  return function medioraProxy(req, res, next) {
    const raw = req.url || '';
    if (!raw.startsWith(PREFIX)) return next();

    // Нормалізація (../, %2e%2e) — щоб нічого поза /__mediora/api/ не пройшло.
    let u;
    try { u = new URL(raw, 'http://proxy.invalid'); } catch (e) { return sendJson(res, 404, { error: 'not_found' }); }
    if (!u.pathname.startsWith(API_PREFIX)) return sendJson(res, 404, { error: 'not_found' });

    const headers = Object.assign({}, req.headers);
    for (const h of STRIP_REQUEST) delete headers[h];
    headers.host = base.host;
    const apiPath = u.pathname.slice('/__mediora'.length);
    const measured = MEASURED.test(apiPath);
    const t0 = Date.now();

    const upstream = http.request({
      hostname: base.hostname,
      port: base.port || 80,
      method: req.method,
      path: apiPath + u.search,
      headers,
    }, (upRes) => {
      const outHeaders = Object.assign({}, upRes.headers);
      delete outHeaders['set-cookie'];
      res.writeHead(upRes.statusCode || 502, outHeaders);
      if (measured) {
        const head = Date.now() - t0;
        let bytes = 0;
        upRes.on('data', (chunk) => { bytes += chunk.length; });
        upRes.on('end', () => {
          log(`[proxy] ${req.method} ${apiPath} ${upRes.statusCode} · сервер ${head} мс · усього ${Date.now() - t0} мс · ${(bytes / 1024).toFixed(1)} КБ`);
        });
      }
      upRes.pipe(res);
    });
    upstream.on('error', () => {
      if (res.destroyed) return;
      if (!res.headersSent) sendJson(res, 502, { error: 'dev_unreachable' });
      else res.destroy();
    });
    // MM-7d (Л4): телефон відключився раніше, ніж відповідь дева скінчилась (потік подій) — закрити запит до дева.
    res.on('close', () => {
      if (!res.writableFinished) upstream.destroy();
    });
    req.pipe(upstream);
  };
}

module.exports = { createMedioraProxy, PREFIX, API_PREFIX };
