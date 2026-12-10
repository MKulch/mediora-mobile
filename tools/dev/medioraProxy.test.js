'use strict';
// MM-1: харнес проксі Metro → дев Медіори. Запуск: node tools/dev/medioraProxy.test.js
const http = require('http');
const { createMedioraProxy } = require('./medioraProxy');

let pass = 0;
let fail = 0;
function check(name, ok, extra) {
  if (ok) pass++; else { fail++; console.log('FAIL ' + name + (extra ? ' :: ' + extra : '')); }
}

function listen(server) {
  return new Promise((resolve) => server.listen(0, '127.0.0.1', () => resolve(server.address().port)));
}

function get(port, path, headers) {
  return new Promise((resolve, reject) => {
    const req = http.request({ hostname: '127.0.0.1', port, path, method: 'GET', headers: headers || {} }, (res) => {
      let body = '';
      res.setEncoding('utf8');
      res.on('data', (c) => { body += c; });
      res.on('end', () => resolve({ status: res.statusCode, headers: res.headers, body }));
    });
    req.on('error', reject);
    req.end();
  });
}

async function main() {
  // Фальшивий сервер Медіори: запам'ятовує останній запит, ставить Set-Cookie.
  let last = null;
  const fake = http.createServer((req, res) => {
    last = { url: req.url, headers: req.headers };
    res.writeHead(200, { 'Content-Type': 'application/json', 'Set-Cookie': 'sid=secret; HttpOnly', 'X-Fake': '1' });
    res.end(JSON.stringify({ ok: true }));
  });
  const fakePort = await listen(fake);

  const proxy = createMedioraProxy({ target: 'http://127.0.0.1:' + fakePort });
  const front = http.createServer((req, res) => proxy(req, res, () => { res.writeHead(299); res.end('next'); }));
  const frontPort = await listen(front);

  // 1. /__mediora/api/status доходить як /api/status; Origin, Referer, Cookie не доходять.
  last = null;
  const r1 = await get(frontPort, '/__mediora/api/status?x=1', {
    Origin: 'http://evil.example', Referer: 'http://evil.example/page', Cookie: 'sid=abc',
    Authorization: 'Bearer t', 'X-App-Version': '1.0.0', 'X-App-Platform': 'android',
  });
  check('status 200', r1.status === 200, String(r1.status));
  check('path /api/status', last && last.url === '/api/status?x=1', last && last.url);
  check('origin stripped', last && !('origin' in last.headers), last && last.headers.origin);
  check('referer stripped', last && !('referer' in last.headers), last && last.headers.referer);
  check('cookie stripped', last && !('cookie' in last.headers), last && last.headers.cookie);
  check('authorization passed', last && last.headers.authorization === 'Bearer t');
  check('x-app-version passed', last && last.headers['x-app-version'] === '1.0.0');
  check('x-app-platform passed', last && last.headers['x-app-platform'] === 'android');
  check('host = target', last && last.headers.host === '127.0.0.1:' + fakePort, last && last.headers.host);
  check('set-cookie removed', !('set-cookie' in r1.headers), String(r1.headers['set-cookie']));
  check('other headers kept', r1.headers['x-fake'] === '1');
  check('body passed', r1.body === '{"ok":true}', r1.body);

  // 2. Інші шляхи під /__mediora/ → 404, до сервера не доходять.
  for (const p of ['/__mediora/x', '/__mediora/', '/__mediora/apix/status', '/__mediora/api/../x', '/__mediora/api/%2e%2e/x']) {
    last = null;
    const r = await get(frontPort, p);
    check('404 ' + p, r.status === 404 && last === null, r.status + ' ' + (last && last.url));
    if (p === '/__mediora/x') check('404 json', JSON.parse(r.body).error === 'not_found', r.body);
  }

  // 3. Інші шляхи — у next().
  for (const p of ['/', '/index.bundle?platform=android', '/__mediora', '/api/status']) {
    last = null;
    const r = await get(frontPort, p);
    check('next ' + p, r.status === 299 && r.body === 'next' && last === null, r.status + ' ' + r.body);
  }

  // 4. Недоступний сервер → 502 { error: 'dev_unreachable' }.
  const tmp = http.createServer();
  const deadPort = await listen(tmp);
  await new Promise((r) => tmp.close(r));
  const deadProxy = createMedioraProxy({ target: 'http://127.0.0.1:' + deadPort });
  const front2 = http.createServer((req, res) => deadProxy(req, res, () => { res.writeHead(299); res.end(); }));
  const front2Port = await listen(front2);
  const r4 = await get(front2Port, '/__mediora/api/status');
  let err4 = null;
  try { err4 = JSON.parse(r4.body).error; } catch (e) { /* лишається null */ }
  check('502 dev_unreachable', r4.status === 502 && err4 === 'dev_unreachable', r4.status + ' ' + r4.body);

  // 5. Лише http:// як адреса дева.
  let threw = false;
  try { createMedioraProxy({ target: 'https://example.invalid' }); } catch (e) { threw = true; }
  check('https target rejected', threw);

  // 6. MM-7d (Л4): потік text/event-stream — телефон рве з'єднання → дев бачить close запиту.
  let streamReq = null;
  const streamClosed = new Promise((resolve) => {
    const fake3 = http.createServer((req, res) => {
      streamReq = req;
      res.writeHead(200, { 'Content-Type': 'text/event-stream', 'Cache-Control': 'no-cache, no-transform' });
      res.write(': connected\n\n');
      res.on('close', () => { resolve(true); fake3.close(); });
    });
    listen(fake3).then((p3) => {
      const proxy3 = createMedioraProxy({ target: 'http://127.0.0.1:' + p3 });
      const front3 = http.createServer((req, res) => proxy3(req, res, () => { res.writeHead(299); res.end(); }));
      listen(front3).then((f3) => {
        const creq = http.request({ hostname: '127.0.0.1', port: f3, path: '/__mediora/api/mediora/events', method: 'GET' }, (cres) => {
          cres.once('data', () => { creq.destroy(); front3.close(); });
        });
        creq.on('error', () => {});
        creq.end();
      });
    });
    setTimeout(() => resolve(false), 2000);
  });
  const closed = await streamClosed;
  check('stream: dev sees close after client abort', closed === true && streamReq !== null);

  // 7. MM-8c (Л2): рядок [proxy] — лише «Сповіщення» і shared; без рядка запиту; статус і КБ — з відповіді.
  const fake4 = http.createServer((req, res) => {
    res.writeHead(418, { 'Content-Type': 'application/json' });
    res.end('x'.repeat(2150));
  });
  const fake4Port = await listen(fake4);
  const logs = [];
  const proxy4 = createMedioraProxy({ target: 'http://127.0.0.1:' + fake4Port, log: (s) => logs.push(s) });
  const front4 = http.createServer((req, res) => proxy4(req, res, () => { res.writeHead(299); res.end(); }));
  const front4Port = await listen(front4);
  const secret = encodeURIComponent('секрет');
  const cases = [
    ['/__mediora/api/mediora/attention', '/api/mediora/attention'],
    ['/__mediora/api/mediora/notifications?tab=activity&source=work_items', '/api/mediora/notifications'],
    ['/__mediora/api/mediora/conversations/7/shared?kind=links&q=' + secret, '/api/mediora/conversations/7/shared'],
  ];
  for (const [p, shown] of cases) {
    logs.length = 0;
    const r = await get(front4Port, p);
    await new Promise((res) => setTimeout(res, 20));
    const line = logs[0] || '';
    check('proxy log: один рядок ' + shown, logs.length === 1 && r.status === 418, logs.length + ' ' + r.status);
    check('proxy log: формат ' + shown, new RegExp('^\\[proxy\\] GET ' + shown.replace(/\//g, '\\/') + ' 418 · сервер \\d+ мс · усього \\d+ мс · 2\\.1 КБ$').test(line), line);
    check('proxy log: без рядка запиту ' + shown, !line.includes('?') && !line.includes('q=') && !line.includes('секрет') && !line.includes(secret)
      && !line.includes('tab=') && !line.includes('kind='), line);
  }
  for (const p of ['/__mediora/api/mediora/events', '/__mediora/api/mediora/conversations', '/__mediora/api/mediora/presence', '/__mediora/api/mediora/conversations/7/messages']) {
    logs.length = 0;
    await get(front4Port, p);
    await new Promise((res) => setTimeout(res, 20));
    check('proxy log: без рядка ' + p, logs.length === 0, logs.join('|'));
  }
  fake4.close(); front4.close();

  fake.close(); front.close(); front2.close();
  console.log(pass + ' PASS / ' + fail + ' FAIL');
  process.exitCode = fail ? 1 : 0;
  // Незакритий потік (провал випадку 6) не має тримати процес.
  setTimeout(() => process.exit(process.exitCode), 100).unref();
}

main().catch((e) => { console.log('FAIL crash :: ' + (e && e.stack)); process.exitCode = 1; });
