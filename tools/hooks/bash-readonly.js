'use strict';
// Класифікатор Bash-команд: доводить, що ВСЯ команда лише читає в межах кореня репо
// (граматика v1 + білий список). Будь-що поза доведеним — { ok: false }: сумнів = звичайний промпт.

const fs = require('fs');
const path = require('path');
const { spawnSync } = require('child_process');

const WIN = process.platform === 'win32';
const MAX_LEN = 10000;
const MAX_STATES = 64;
const WALK_LIMIT = 5000;

class NotProven extends Error {}
function fail(why) { throw new NotProven(why); }

// ───────────────────────── лексер ─────────────────────────
// Слово = частини {k:'lit'|'var'|'sub', v|name|list, q (у лапках), sq (одинарні)}.

const NAME_RE = /^[A-Za-z_][A-Za-z0-9_]*$/;

function lex(src, pos, inSub) {
  const toks = [];
  let word = null;
  const startWord = () => { if (!word) word = { t: 'word', parts: [], glob: false }; return word; };
  const addLit = (ch, q, sq) => {
    const w = startWord();
    const last = w.parts[w.parts.length - 1];
    if (last && last.k === 'lit' && last.q === q && last.sq === sq) last.v += ch;
    else w.parts.push({ k: 'lit', v: ch, q, sq });
  };
  const endWord = () => { if (word) { toks.push(word); word = null; } };
  const lastChar = () => {
    if (!word || !word.parts.length) return '';
    const p = word.parts[word.parts.length - 1];
    return p.k === 'lit' ? p.v[p.v.length - 1] : 'x';
  };

  function dollar(q) {
    const n = src[pos + 1];
    if (n === '(') {
      if (src[pos + 2] === '(') fail('$((');
      const r = lex(src, pos + 2, true);
      pos = r.pos;
      const sub = parseList(r.toks, 0, false).list;
      if (!sub.length) fail('empty $( )');
      startWord().parts.push({ k: 'sub', list: sub, q });
      return;
    }
    if (n === '{') {
      const end = src.indexOf('}', pos + 2);
      if (end < 0) fail('${');
      const name = src.slice(pos + 2, end);
      if (!NAME_RE.test(name)) fail('${…}');
      startWord().parts.push({ k: 'var', name, q });
      pos = end + 1;
      return;
    }
    if (n !== undefined && /[A-Za-z_]/.test(n)) {
      let e = pos + 1;
      while (e < src.length && /[A-Za-z0-9_]/.test(src[e])) e++;
      startWord().parts.push({ k: 'var', name: src.slice(pos + 1, e), q });
      pos = e;
      return;
    }
    if (n === "'" || (n === '"' && !q)) fail('$\'/$"');
    // $? — лише код виходу; допускається тільки в аргументах echo/printf (expandWord).
    if (n === '?') { startWord().parts.push({ k: 'status', q }); pos += 2; return; }
    if (n !== undefined && /[0-9?@*#$!-]/.test(n)) fail('special param');
    addLit('$', q, false);
    pos++;
  }

  while (pos < src.length) {
    const c = src[pos];
    if (c === ' ' || c === '\t') { endWord(); pos++; continue; }
    if (c === '\n') { endWord(); toks.push({ t: 'op', v: '\n' }); pos++; continue; }
    if (c === ';') {
      endWord();
      if (src[pos + 1] === ';' || src[pos + 1] === '&') fail(';;');
      toks.push({ t: 'op', v: ';' }); pos++; continue;
    }
    if (c === '&') {
      endWord();
      if (src[pos + 1] === '&') { toks.push({ t: 'op', v: '&&' }); pos += 2; continue; }
      if (src[pos + 1] === '>') {
        if (src[pos + 2] === '>') fail('&>>');
        pos += 2;
        toks.push({ t: 'redir', fd: 'both', target: readTarget() });
        continue;
      }
      fail('background &');
    }
    if (c === '|') {
      endWord();
      if (src[pos + 1] === '|') { toks.push({ t: 'op', v: '||' }); pos += 2; continue; }
      if (src[pos + 1] === '&') fail('|&');
      toks.push({ t: 'op', v: '|' }); pos++; continue;
    }
    if (c === '>') {
      let fd = 1;
      if (word && word.parts.length === 1 && word.parts[0].k === 'lit' && !word.parts[0].q && /^\d+$/.test(word.parts[0].v)) {
        fd = Number(word.parts[0].v); word = null;
      } else endWord();
      const n = src[pos + 1];
      if (n === '>' || n === '|') fail('>> / >|');
      if (n === '&') {
        let e = pos + 2;
        while (e < src.length && /[0-9]/.test(src[e])) e++;
        if (e === pos + 2) fail('>&word');
        toks.push({ t: 'redir', fd, dup: Number(src.slice(pos + 2, e)) });
        pos = e;
        continue;
      }
      pos++;
      toks.push({ t: 'redir', fd, target: readTarget() });
      continue;
    }
    if (c === ')') {
      if (inSub) { endWord(); return { toks, pos: pos + 1 }; }
      fail(')');
    }
    if ('<({}`#!\r\0'.includes(c)) fail('char ' + JSON.stringify(c));
    if (c === '~') {
      const lc = lastChar();
      if (lc === '' || lc === '=' || lc === ':') fail('tilde');
      addLit(c, false, false); pos++; continue;
    }
    if (c === '\\') {
      const n = src[pos + 1];
      if (n === undefined) fail('trailing \\');
      if (n === '\n') { pos += 2; continue; }
      if (n === '\r' || n === '\0') fail('\\CR');
      addLit(n, true, false); pos += 2; continue;
    }
    if (c === "'") {
      const end = src.indexOf("'", pos + 1);
      if (end < 0) fail("unterminated '");
      startWord();
      word.parts.push({ k: 'lit', v: src.slice(pos + 1, end), q: true, sq: true });
      pos = end + 1;
      continue;
    }
    if (c === '"') {
      startWord();
      pos++;
      for (;;) {
        if (pos >= src.length) fail('unterminated "');
        const d = src[pos];
        if (d === '"') { pos++; break; }
        if (d === '`') fail('backtick');
        if (d === '\\') {
          const n = src[pos + 1];
          if (n === '\n') { pos += 2; continue; }
          if (n === '$' || n === '`' || n === '"' || n === '\\') { addLit(n, true, false); pos += 2; continue; }
          addLit('\\', true, false); pos++; continue;
        }
        if (d === '$') { dollar(true); continue; }
        addLit(d, true, false); pos++;
      }
      // порожні "" — теж слово
      if (!word.parts.length) word.parts.push({ k: 'lit', v: '', q: true, sq: false });
      continue;
    }
    if (c === '$') { dollar(false); continue; }
    if (c === '*' || c === '?' || c === '[') startWord().glob = true;
    addLit(c, false, false);
    pos++;
  }
  if (inSub) fail('unterminated $(');
  endWord();
  return { toks, pos };

  function readTarget() {
    while (src[pos] === ' ' || src[pos] === '\t') pos++;
    let e = pos;
    while (e < src.length && /[A-Za-z0-9_./-]/.test(src[e])) e++;
    if (e === pos) fail('redirect target');
    if (e < src.length && !/[ \t\n;&|)]/.test(src[e])) fail('redirect target chars');
    const t = src.slice(pos, e);
    pos = e;
    return t;
  }
}

// ───────────────────────── парсер ─────────────────────────

function isKw(tok, kw) {
  return tok && tok.t === 'word' && tok.parts.length === 1 && tok.parts[0].k === 'lit' && !tok.parts[0].q && tok.parts[0].v === kw;
}

function parseList(toks, i, untilDone) {
  const items = [];
  let cur = null; // and-or list
  let expectCmd = true;
  let pendingOp = null;
  while (i < toks.length) {
    const t = toks[i];
    if (t.t === 'op') {
      if (t.v === '\n' && (expectCmd)) { i++; continue; } // порожні рядки, перенос після && || |
      if (expectCmd) fail('op ' + t.v + ' without command');
      if (t.v === ';' || t.v === '\n') { items.push(cur); cur = null; expectCmd = true; pendingOp = null; i++; continue; }
      pendingOp = t.v; expectCmd = true; i++; continue;
    }
    if (untilDone && expectCmd && !pendingOp && isKw(t, 'done')) {
      if (cur) items.push(cur);
      return { list: items, i: i + 1 };
    }
    if (!expectCmd) fail('unexpected word');
    const r = parseCommand(toks, i);
    i = r.i;
    if (pendingOp === '|') cur.pipes[cur.pipes.length - 1].cmds.push(r.cmd);
    else if (pendingOp === '&&' || pendingOp === '||') cur.pipes.push({ op: pendingOp, cmds: [r.cmd] });
    else cur = { pipes: [{ op: null, cmds: [r.cmd] }] };
    pendingOp = null;
    expectCmd = false;
  }
  if (untilDone) fail('missing done');
  if (pendingOp) fail('dangling ' + pendingOp);
  if (cur) items.push(cur);
  return { list: items, i };
}

function parseCommand(toks, i) {
  if (isKw(toks[i], 'for')) {
    const nameTok = toks[i + 1];
    if (!nameTok || nameTok.t !== 'word' || nameTok.parts.length !== 1 || nameTok.parts[0].k !== 'lit' || nameTok.parts[0].q || !NAME_RE.test(nameTok.parts[0].v)) fail('for name');
    if (!isKw(toks[i + 2], 'in')) fail('for without in');
    let j = i + 3;
    const values = [];
    while (j < toks.length && toks[j].t === 'word') {
      const w = toks[j];
      if (w.glob || w.parts.some((p) => p.k !== 'lit')) fail('for value not literal');
      values.push(w.parts.map((p) => p.v).join(''));
      j++;
    }
    if (!values.length) fail('empty for list');
    let seps = 0;
    while (j < toks.length && toks[j].t === 'op' && (toks[j].v === ';' || toks[j].v === '\n')) { j++; seps++; }
    if (!seps || !isKw(toks[j], 'do')) fail('for: do');
    const body = parseList(toks, j + 1, true);
    if (!body.list.length) fail('empty for body');
    const nxt = toks[body.i];
    if (nxt && nxt.t !== 'op') fail('after done');
    return { cmd: { type: 'for', name: nameTok.parts[0].v, values, body: body.list }, i: body.i };
  }
  const words = [];
  const redirs = [];
  while (i < toks.length && toks[i].t !== 'op') {
    if (toks[i].t === 'redir') redirs.push(toks[i]);
    else {
      if (!words.length && ['do', 'done', 'in', 'then', 'fi', 'esac', 'if', 'while', 'until', 'case', 'function', 'select', 'time', 'coproc'].some((k) => isKw(toks[i], k))) fail('reserved word');
      words.push(toks[i]);
    }
    i++;
  }
  if (!words.length) fail('redirect without command');
  return { cmd: { type: 'simple', words, redirs }, i };
}

// ───────────────────────── шляхи ─────────────────────────

function canon(p) {
  let s = WIN ? p.replace(/\\/g, '/') : p;
  if (WIN) {
    const m = /^\/([a-zA-Z])(\/.*)?$/.exec(s);
    if (m) s = m[1] + ':' + (m[2] || '/');
    s = s.toLowerCase();
  }
  return s;
}

function normAbs(s) {
  if (WIN && /^[a-z]:\//.test(s)) {
    const rest = path.posix.normalize(s.slice(2));
    return (s.slice(0, 2) + rest).replace(/\/+$/, '') || s.slice(0, 3);
  }
  const r = path.posix.normalize(s);
  return r.length > 1 ? r.replace(/\/+$/, '') : r;
}

function isAbsCanon(s) { return WIN ? /^[a-z]:\//.test(s) : s.startsWith('/'); }

function inside(abs, root) { return abs === root || abs.startsWith(root + '/'); }

// Windows відкидає хвостові крапки/пробіли; ':' — потік (.env::$DATA) або git-ревізія (HEAD:.env): перевіряємо кожен сегмент.
function isEnvName(b) {
  return b.toLowerCase().split(':').some((s) => { s = s.replace(/[. ]+$/, ''); return s === '.env' || s.startsWith('.env.'); });
}

function realCanon(p) { return normAbs(canon(fs.realpathSync.native(p))); }

// Абсолютний канонічний шлях або спец-значення; поза коренем — fail.
function resolvePath(v, cwd, ctx) {
  if (v === '/dev/null') return { special: true };
  if (/^\/tmp\/[A-Za-z0-9_.-]+$/.test(v) && !/^\/tmp\/\.\.?$/.test(v)) return { special: true };
  if (v === '' ) fail('empty path');
  let s = canon(v);
  if (s.startsWith('//')) fail('unc');
  if (!isAbsCanon(s)) {
    if (s.startsWith('/')) fail('msys abs path');
    if (WIN && /^[a-z]:/.test(s)) fail('drive-relative');
    s = cwd + '/' + s;
  }
  const abs = normAbs(s);
  if (!inside(abs, ctx.root)) fail('outside root: ' + v);
  return { abs };
}

function realInside(abs, ctx) {
  let p = abs;
  for (let k = 0; k < 200; k++) {
    let exists = false;
    try { fs.lstatSync(p); exists = true; } catch (e) { exists = false; }
    if (exists) {
      const r = realCanon(p);
      if (!inside(r, ctx.realRoot)) fail('realpath outside root');
      if (p === abs && isEnvName(path.posix.basename(r))) fail('.env via link');
      return;
    }
    const parent = path.posix.dirname(p);
    if (parent === p) fail('no existing ancestor');
    p = parent;
  }
  fail('path too deep');
}

function checkPath(arg, st, ctx, opts) {
  if (arg.v === null) fail('unknown value as path');
  const v = arg.v;
  if (arg.glob) {
    if (!(opts && opts.glob)) fail('glob not allowed here');
    return checkGlob(v, st, ctx);
  }
  const r = resolvePath(v, st.cwd, ctx);
  if (r.special) return r;
  if (isEnvName(path.posix.basename(r.abs))) fail('.env');
  realInside(r.abs, ctx);
  return r;
}

function checkGlob(v, st, ctx) {
  const s = v.replace(/\\/g, '/');
  const slash = s.lastIndexOf('/');
  const dirPart = slash < 0 ? '' : s.slice(0, slash) || '/';
  const pat = s.slice(slash + 1);
  if (/[*?[]/.test(dirPart) || s.split('/').includes('..') || pat.includes('[') || pat.includes('**')) fail('glob shape');
  const dir = checkPath({ v: dirPart || '.', glob: false }, st, ctx);
  if (dir.special) fail('glob in special dir');
  const re = new RegExp('^' + pat.replace(/[.+^${}()|\\]/g, '\\$&').replace(/\*/g, '.*').replace(/\?/g, '.') + '$', WIN ? 'i' : '');
  let names = [];
  try { names = fs.readdirSync(dir.abs); } catch (e) { return dir; }
  if (names.length > WALK_LIMIT) fail('glob dir too big');
  for (const n of names) {
    if (!re.test(n)) continue;
    if (isEnvName(n)) fail('glob matches .env');
    realInside(normAbs(canon(dir.abs + '/' + n)), ctx);
  }
  return dir;
}

// Рекурсивний grep читає все піддерево: там не має бути .env*.
function checkRecursiveDir(abs, ctx) {
  if (abs === ctx.root) fail('recursive over root');
  let st;
  try { st = fs.statSync(abs); } catch (e) { return; }
  if (!st.isDirectory()) return;
  const queue = [abs];
  let seen = 0;
  while (queue.length) {
    const d = queue.shift();
    let ents;
    try { ents = fs.readdirSync(d, { withFileTypes: true }); } catch (e) { continue; }
    for (const e of ents) {
      if (++seen > WALK_LIMIT) fail('recursive tree too big');
      if (isEnvName(e.name)) fail('recursive tree has .env');
      if (e.isDirectory()) queue.push(d + '/' + e.name);
    }
  }
}

// ─────────────────── специфікації опцій ───────────────────

function parseOpts(args, spec, from) {
  const opts = [];
  const ops = [];
  let end = false;
  for (let i = from || 0; i < args.length; i++) {
    const a = args[i];
    const v = a.v;
    if (v === null) fail('unknown arg');
    if (end || v === '-' || v[0] !== '-' || (spec.stopAtFirst && ops.length)) { ops.push(a); if (spec.stopAtFirst) end = true; continue; }
    // Глоб дозволено лише у значенні --NAME=шаблон з spec.nameGlobVals: bash розгорне його хіба у такі ж --NAME=… слова,
    // а форму значення (шаблон імені, не шлях) перевіряє сама команда.
    if (a.glob && !(v.indexOf('=') > 0 && (spec.nameGlobVals || []).includes(v.slice(0, v.indexOf('='))))) fail('glob in option');
    if (v === '--') { end = true; continue; }
    if (v.startsWith('--')) {
      const eq = v.indexOf('=');
      const name = eq < 0 ? v : v.slice(0, eq);
      if ((spec.long || []).includes(name) && eq < 0) { opts.push({ name }); continue; }
      if ((spec.longOpt || []).includes(name)) { opts.push({ name, value: eq < 0 ? null : v.slice(eq + 1) }); continue; }
      if ((spec.longVals || []).includes(name)) {
        let val;
        let arg = null;
        if (eq >= 0) val = v.slice(eq + 1);
        else {
          if (++i >= args.length) fail('missing value');
          arg = args[i]; val = arg.v;
          if (val === null || arg.glob) fail('bad value');
        }
        opts.push({ name, value: val, arg: arg || { v: val, glob: false } });
        continue;
      }
      fail('option ' + name);
    }
    if (spec.num && /^-\d+$/.test(v)) { opts.push({ name: '-N', value: v.slice(1) }); continue; }
    for (let j = 1; j < v.length; j++) {
      const c = v[j];
      if ((spec.flags || '').includes(c)) { opts.push({ name: '-' + c }); continue; }
      if ((spec.vals || '').includes(c)) {
        let val = v.slice(j + 1);
        let arg = null;
        if (!val) {
          if (++i >= args.length) fail('missing value');
          arg = args[i]; val = arg.v;
          if (val === null || arg.glob) fail('bad value');
        }
        opts.push({ name: '-' + c, value: val, arg: arg || { v: val, glob: false } });
        break;
      }
      fail('option -' + c);
    }
  }
  return { opts, ops };
}

const has = (opts, ...names) => opts.some((o) => names.includes(o.name));
const noGlob = (list) => { for (const a of list) if (a.glob || a.v === null) fail('glob/unknown in non-path arg'); };

function readerOf(spec, extra) {
  return (args, st, ctx) => {
    const { opts, ops } = parseOpts(args, spec);
    if (extra) extra(opts, ops);
    for (const o of opts) if (spec.pathVals && spec.pathVals.includes(o.name)) checkPath(o.arg, st, ctx);
    for (const a of ops) checkPath(a, st, ctx, { glob: true });
    return st;
  };
}

function plainArgs(spec) {
  return (args) => { const { ops } = parseOpts(args, spec); noGlob(ops); };
}

// ─────────────────────── sed ───────────────────────

function sedRegex(s, i) {
  // GNU sed (match_slash): \ екранує пару, / закриває, сирий перевід рядка — помилка.
  for (;;) {
    if (i >= s.length) fail('sed: unterminated regex');
    const c = s[i];
    if (c === '\\') { if (i + 1 >= s.length) fail('sed: trailing \\'); i += 2; continue; }
    if (c === '\n') fail('sed: newline in regex');
    if (c === '/') return i + 1;
    i++;
  }
}

function sedAddr(s, i) {
  if (/[0-9]/.test(s[i])) { while (/[0-9]/.test(s[i] || '')) i++; return i; }
  if (s[i] === '$') return i + 1;
  if (s[i] === '/') { i = sedRegex(s, i + 1); if (s[i] === 'I') i++; return i; }
  return -1;
}

function checkSedScript(s) {
  let i = 0;
  for (;;) {
    while (i < s.length && /[ \t\n;]/.test(s[i])) i++;
    if (i >= s.length) return;
    let j = sedAddr(s, i);
    if (j >= 0) {
      i = j;
      if (s[i] === ',') { j = sedAddr(s, i + 1); if (j < 0) fail('sed: addr2'); i = j; }
      while (s[i] === ' ' || s[i] === '\t') i++;
    }
    const c = s[i];
    if (c === 'p' || c === '=') i++;
    else if (c === 'q') { i++; while (/[0-9]/.test(s[i] || '')) i++; }
    else if (c === 's') {
      if (s[i + 1] !== '/') fail('sed: s delimiter');
      i = sedRegex(s, i + 2); // regex
      i = sedRegex(s, i); // replacement (та сама механіка)
      while (i < s.length && /[gpI0-9]/.test(s[i])) i++;
    } else fail('sed: command ' + JSON.stringify(c));
    while (s[i] === ' ' || s[i] === '\t') i++;
    if (i < s.length && s[i] !== ';' && s[i] !== '\n') fail('sed: trailing ' + JSON.stringify(s[i]));
  }
}

function cmdSed(args, st, ctx) {
  const { opts, ops } = parseOpts(args, { flags: 'nErsu', vals: 'e' });
  let files = ops;
  const scripts = opts.filter((o) => o.name === '-e').map((o) => o.value);
  if (!scripts.length) {
    if (!ops.length) fail('sed: no script');
    if (ops[0].glob) fail('sed: glob script');
    scripts.push(ops[0].v);
    files = ops.slice(1);
  }
  scripts.forEach(checkSedScript);
  for (const a of files) checkPath(a, st, ctx, { glob: true });
  return st;
}

// ─────────────────────── awk ───────────────────────

const AWK_BANNED = new Set(['system', 'getline', 'ENVIRON', 'ARGV', 'ARGC', 'PROCINFO']);
const AWK_REGEX_KW = new Set(['print', 'printf', 'return', 'case', 'in']);

function checkAwkProgram(p) {
  let i = 0;
  let regexOk = true; // чи може тут початись /regex/ (очікується операнд)
  let inPrint = false;
  while (i < p.length) {
    const c = p[i];
    if (c === ' ' || c === '\t') { i++; continue; }
    if (c === '\\' && p[i + 1] === '\n') { i += 2; continue; }
    if (c === '\n' || c === ';' || c === '{' || c === '}') { inPrint = false; regexOk = true; i++; continue; }
    if (c === '"') {
      i++;
      for (;;) {
        if (i >= p.length || p[i] === '\n') fail('awk: unterminated string');
        if (p[i] === '\\') { i += 2; continue; }
        if (p[i] === '"') { i++; break; }
        i++;
      }
      regexOk = false;
      continue;
    }
    if (c === '/') {
      if (!regexOk) fail('awk: division is not supported in v1');
      // як gawk: дужки [...] трекаються; / або [ усередині дужок — відмова (без двозначності)
      i++;
      let inBr = false;
      let brStart = -1;
      for (;;) {
        if (i >= p.length || p[i] === '\n') fail('awk: unterminated regex');
        const d = p[i];
        if (d === '\\') { i += 2; continue; }
        if (d === '[') { if (inBr) fail('awk: nested [ in regex'); inBr = true; brStart = i; i++; continue; }
        if (d === ']' && inBr) {
          if (!(i === brStart + 1 || (i === brStart + 2 && p[brStart + 1] === '^'))) inBr = false;
          i++; continue;
        }
        if (d === '/') { if (inBr) fail('awk: / inside bracket'); i++; break; }
        i++;
      }
      regexOk = false;
      continue;
    }
    if (/[A-Za-z_]/.test(c)) {
      let e = i;
      while (e < p.length && /[A-Za-z0-9_]/.test(p[e])) e++;
      const id = p.slice(i, e);
      if (AWK_BANNED.has(id)) fail('awk: ' + id);
      if (id === 'print' || id === 'printf') inPrint = true;
      regexOk = AWK_REGEX_KW.has(id);
      i = e;
      continue;
    }
    if (/[0-9.]/.test(c)) {
      let e = i;
      while (e < p.length && /[0-9.eExXa-fA-F]/.test(p[e])) e++;
      i = e; regexOk = false; continue;
    }
    if (c === '@' || c === '#' || c === '`') fail('awk: ' + c);
    if (c === '|') { if (p[i + 1] === '|') { i += 2; regexOk = true; continue; } fail('awk: pipe'); }
    if (c === '>') { if (inPrint) fail('awk: print redirect'); i += p[i + 1] === '=' ? 2 : 1; regexOk = true; continue; }
    if (c === ')' || c === ']') { i++; regexOk = false; continue; }
    if (c === '$') { if (p[i + 1] === '/') fail('awk: $/'); i++; regexOk = true; continue; }
    if ((c === '+' || c === '-') && p[i + 1] === c) {
      let k = i + 2;
      while (p[k] === ' ' || p[k] === '\t') k++;
      if (p[k] === '/') fail('awk: ++/ ambiguous');
      i += 2; regexOk = false; continue;
    }
    if ('(,!~&?:=<+-*%^'.includes(c)) { i++; regexOk = true; continue; }
    if (c.charCodeAt(0) > 127) { i++; regexOk = false; continue; }
    fail('awk: char ' + JSON.stringify(c));
  }
}

function cmdAwk(args, st, ctx) {
  let i = 0;
  for (; i < args.length; i++) {
    const a = args[i];
    if (a.v === null || a.glob) fail('awk: arg');
    const v = a.v;
    if (v === '--') { i++; break; }
    if (v === '-v' || v === '-F') {
      const val = args[++i];
      if (!val || val.v === null || val.glob) fail('awk: option value');
      if (v === '-v') awkAssign(val.v);
      continue;
    }
    if (v.startsWith('-v') && v.length > 2) { awkAssign(v.slice(2)); continue; }
    if (v.startsWith('-F') && v.length > 2) continue;
    if (v[0] === '-' && v !== '-') fail('awk: option ' + v);
    break;
  }
  const prog = args[i];
  if (!prog || !prog.sqOnly) fail('awk: program must be a single-quoted literal');
  checkAwkProgram(prog.v);
  for (const a of args.slice(i + 1)) {
    if (a.v !== null && !a.glob && /^[A-Za-z_][A-Za-z0-9_]*=/.test(a.v)) continue; // присвоєння-операнд
    checkPath(a, st, ctx, { glob: true });
  }
  return st;
}

function awkAssign(s) {
  if (!/^[A-Za-z_][A-Za-z0-9_]*=/.test(s)) fail('awk: -v');
}

// ─────────────────────── grep / rg / find ───────────────────────

const GREP_SPEC = {
  flags: 'abcEFGhHiIlLnoqrsTuUvVwxyzZP',
  vals: 'efmABCdD',
  num: true,
  long: ['--count', '--extended-regexp', '--fixed-strings', '--basic-regexp', '--perl-regexp', '--with-filename', '--no-filename',
    '--ignore-case', '--no-ignore-case', '--files-with-matches', '--files-without-match', '--line-number', '--only-matching',
    '--quiet', '--silent', '--recursive', '--no-messages', '--invert-match', '--word-regexp', '--line-regexp', '--null',
    '--null-data', '--byte-offset', '--initial-tab', '--text'],
  longOpt: ['--color', '--colour'],
  longVals: ['--regexp', '--file', '--max-count', '--after-context', '--before-context', '--context', '--include', '--exclude',
    '--exclude-dir', '--binary-files', '--label', '--directories', '--devices'],
  nameGlobVals: ['--include', '--exclude', '--exclude-dir'],
};

const ENV_KEYS_PATTERN = '^[A-Z_][A-Z0-9_]*=';

function isEnvRecipe(args) {
  if (args.length !== 3 || args.some((a) => a.v === null || a.glob) || args[2].v !== '.env') return false;
  if (args[0].v === '-o' && args[1].v === ENV_KEYS_PATTERN) return true;
  return args[0].v === '-c' && /^\^[A-Z_][A-Z0-9_]*=$/.test(args[1].v);
}

function cmdGrep(args, st, ctx, name) {
  if (name === 'grep' && isEnvRecipe(args)) {
    checkPath({ v: '.', glob: false }, st, ctx);
    return st;
  }
  const { opts, ops } = parseOpts(args, GREP_SPEC);
  const explicit = has(opts, '-e', '-f', '--regexp', '--file');
  let files = ops;
  if (!explicit) {
    if (!ops.length) fail('grep: no pattern');
    noGlob([ops[0]]);
    files = ops.slice(1);
  }
  for (const o of opts) {
    if ((o.name === '-f' || o.name === '--file')) checkPath(o.arg, st, ctx);
    if ((o.name === '-d' || o.name === '--directories') && !['read', 'skip', 'recurse'].includes(o.value)) fail('grep -d');
    if (GREP_SPEC.nameGlobVals.includes(o.name) && (!o.value || /[\/\\]/.test(o.value) || o.value.includes('..'))) fail('grep: name pattern shape');
  }
  const recursive = has(opts, '-r', '--recursive') || opts.some((o) => (o.name === '-d' || o.name === '--directories') && o.value === 'recurse');
  if (recursive && !files.length) checkRecursiveDir(st.cwd, ctx);
  for (const a of files) {
    const r = checkPath(a, st, ctx, { glob: true });
    if (recursive) {
      if (a.glob) fail('grep -r with glob');
      if (!r.abs) fail('grep -r over /tmp'); // /tmp/<файл> може бути текою чи посиланням назовні
      checkRecursiveDir(r.abs, ctx);
    }
  }
  return st;
}

// diff двох тек читає всі файли верхнього рівня (з -N — і відсутні в другій), тож лише файли.
function cmdDiff(args, st, ctx) {
  const { ops } = parseOpts(args, DIFF_SPEC);
  for (const a of ops) {
    const r = checkPath(a, st, ctx);
    let dir = false;
    if (r.special) dir = a.v !== '/dev/null';
    else { try { dir = fs.statSync(r.abs).isDirectory(); } catch (e) { dir = false; } }
    if (dir) fail('diff: directory or /tmp operand');
  }
  return st;
}

const RG_SPEC = {
  flags: 'cFHhilnNosSvwx0',
  vals: 'egtTmABCdMr',
  long: ['--count', '--fixed-strings', '--ignore-case', '--smart-case', '--case-sensitive', '--line-number', '--no-line-number',
    '--only-matching', '--invert-match', '--word-regexp', '--line-regexp', '--files', '--files-with-matches', '--files-without-match',
    '--no-heading', '--heading', '--with-filename', '--no-filename', '--vimgrep', '--json', '--stats', '--count-matches', '--trim',
    '--column', '--no-messages', '--quiet'],
  longVals: ['--regexp', '--glob', '--iglob', '--type', '--type-not', '--max-count', '--after-context', '--before-context',
    '--context', '--max-depth', '--max-columns', '--sort', '--sortr', '--color', '--replace'],
};

function cmdRg(args, st, ctx) {
  const { opts, ops } = parseOpts(args, RG_SPEC);
  let files = ops;
  if (!has(opts, '-e', '--regexp', '--files')) {
    if (!ops.length) fail('rg: no pattern');
    noGlob([ops[0]]);
    files = ops.slice(1);
  }
  // rg рекурсивний завжди, а -g-глоб пересилює ignore/hidden — дерево не має містити .env*.
  if (!files.length) checkRecursiveDir(st.cwd, ctx);
  for (const a of files) {
    if (a.glob) fail('rg: glob operand');
    const r = checkPath(a, st, ctx);
    if (!r.abs) fail('rg over /tmp');
    checkRecursiveDir(r.abs, ctx);
  }
  return st;
}

const FIND_NOARG = new Set(['-print', '-print0', '-prune', '-o', '-or', '-a', '-and', '-not', '-empty', '-depth', '-true', '-false',
  '-ls', '-quit', '-readable', '-writable', '-executable', '-nowarn', '-warn', '-xdev', '-mount', '-daystart', '!', '(', ')', ',']);
const FIND_ARG = new Set(['-name', '-iname', '-path', '-ipath', '-wholename', '-iwholename', '-type', '-xtype', '-maxdepth',
  '-mindepth', '-mtime', '-mmin', '-atime', '-amin', '-ctime', '-cmin', '-size', '-regex', '-iregex', '-regextype', '-perm', '-user',
  '-group', '-uid', '-gid', '-links', '-printf', '-inum', '-lname', '-ilname', '-used']);
const FIND_PATHARG = new Set(['-newer', '-samefile', '-anewer', '-cnewer']);

function cmdFind(args, st, ctx) {
  let i = 0;
  const starts = [];
  while (i < args.length && args[i].v !== null && !/^[-!(),]/.test(args[i].v)) starts.push(args[i++]);
  for (const a of starts) if (checkPath(a, st, ctx, { glob: true }).special) fail('find over /tmp');
  if (!starts.length) checkPath({ v: '.', glob: false }, st, ctx);
  for (; i < args.length; i++) {
    const a = args[i];
    if (a.v === null || a.glob) fail('find: arg');
    if (FIND_NOARG.has(a.v)) continue;
    if (FIND_ARG.has(a.v) || FIND_PATHARG.has(a.v)) {
      const val = args[++i];
      if (!val || val.v === null || val.glob) fail('find: value');
      if (FIND_PATHARG.has(a.v)) checkPath(val, st, ctx);
      continue;
    }
    fail('find: ' + a.v);
  }
  return st;
}

// ─────────────────────── git ───────────────────────

const GIT_LONG_BANNED = ['--output', '--ext-diff', '--no-index', '--exclude-from', '--contents', '--ignore-revs-file', '--upload-pack',
  '--receive-pack', '--exec', '--config', '--git-dir', '--work-tree', '--open-files-in-pager', '--show-signature', '--orderfile',
  '--textconv', '--filters', '--paginate', '--namespace'];
const GIT_SHORT_OK = /^-([psuwbzRBDWiEFPrtcmlvqaq]|[MC]\d*%?|n\d+|U\d+|\d+)$/;
const GIT_FREE = new Set(['status', 'diff', 'log', 'show', 'rev-parse', 'merge-base', 'ls-files', 'blame', 'describe', 'rev-list']);

function gitRepoCheck(st, ctx) {
  // cwd має належати саме кореневому репо: вкладений .git (чужий конфіг: pager, fsmonitor) — відмова.
  let d = st.cwd;
  while (d !== ctx.root) {
    if (fs.existsSync(d + '/.git')) fail('git: nested repo');
    // неявний gitdir (HEAD + objects без .git): git читає його config (fsmonitor, diff.external)
    if (fs.existsSync(d + '/HEAD') && fs.existsSync(d + '/objects')) fail('git: bare gitdir');
    const parent = path.posix.dirname(d);
    if (parent === d) fail('git: cwd outside root');
    d = parent;
  }
  if (!fs.existsSync(ctx.root + '/.git')) fail('git: root is not a repo');
}

function gitLongOk(v) {
  const name = v.split('=')[0];
  if (GIT_LONG_BANNED.some((b) => b.startsWith(name) || name.startsWith(b))) fail('git: ' + name);
}

function cmdGit(args, st, ctx) {
  let i = 0;
  let pager = false;
  let dirSet = false;
  for (;;) {
    const v = args[i] ? args[i].v : null;
    if (v === '--no-pager' && !pager) { pager = true; i++; continue; }
    // -C <тека> один раз: тека всередині кореня, існує; далі шляхи й перевірка репо — від неї (git так само).
    if (v === '-C' && !dirSet) {
      const d = args[i + 1];
      if (!d || d.v === null || d.glob || d.v === '' || d.v[0] === '-') fail('git -C form');
      const r = checkPath(d, st, ctx);
      if (r.special) fail('git -C special');
      let isDir = false;
      try { isDir = fs.statSync(r.abs).isDirectory(); } catch (e) { isDir = false; }
      if (!isDir) fail('git -C: not an existing directory');
      st = Object.assign({}, st, { cwd: r.abs });
      dirSet = true; i += 2; continue;
    }
    break;
  }
  const sub = args[i] ? args[i].v : null;
  if (!sub || sub[0] === '-') fail('git: global option or no subcommand');
  const rest = args.slice(i + 1);
  for (const a of rest) {
    if (a.v === null || a.glob) fail('git: arg');
    if (a.v.includes('%G')) fail('git: signature format');
  }
  gitRepoCheck(st, ctx);
  const vals = rest.map((a) => a.v);
  if (GIT_FREE.has(sub)) {
    let end = false;
    for (let k = 0; k < rest.length; k++) {
      const v = vals[k];
      if (!end && v === '--') { end = true; continue; }
      if (!end && v.startsWith('--')) { gitLongOk(v); continue; }
      if (!end && v[0] === '-' && v.length > 1) {
        if (sub === 'cat-file') continue;
        if (sub === 'blame' && v === '-S') fail('git blame -S');
        if (sub === 'ls-files' && v.startsWith('-X')) fail('git ls-files -X');
        if (sub === 'status' && /^-u(all|no|normal)$/.test(v)) continue;
        if (!GIT_SHORT_OK.test(v)) fail('git: short option ' + v);
        continue;
      }
      checkPath(rest[k], st, ctx);
    }
    return st;
  }
  if (sub === 'cat-file') {
    if (vals.length !== 2 || !['-p', '-t', '-s', '-e'].includes(vals[0]) || vals[1].startsWith('-')) fail('git cat-file form');
    checkPath(rest[1], st, ctx); // HEAD:.env, HEAD:../x — як шлях
    return st;
  }
  if (sub === 'branch' || sub === 'tag') {
    const flags = sub === 'branch'
      ? ['--show-current', '-a', '-r', '-v', '-vv', '--list', '--all', '--remotes', '--verbose']
      : ['-l', '--list'];
    const withArg = ['--contains', '--merged', '--no-merged'].filter((f) => sub === 'branch' || f === '--contains');
    for (let k = 0; k < vals.length; k++) {
      const v = vals[k];
      if (flags.includes(v)) continue;
      const base = v.split('=')[0];
      if (withArg.includes(base)) {
        if (!v.includes('=') && vals[k + 1] && vals[k + 1][0] !== '-') k++;
        continue;
      }
      fail('git ' + sub + ': ' + v);
    }
    return st;
  }
  if (sub === 'remote') {
    if (!(vals.length === 0 || (vals.length === 1 && (vals[0] === '-v' || vals[0] === '--verbose')))) fail('git remote form');
    return st;
  }
  if (sub === 'config') {
    if (vals.length === 1 && (vals[0] === '--list' || vals[0] === '-l')) return st;
    if ((vals.length === 2 || vals.length === 3) && (vals[0] === '--get' || vals[0] === '--get-all') && !vals.slice(1).some((v) => v[0] === '-')) return st;
    fail('git config form');
  }
  if (sub === 'fetch') {
    const pos = [];
    for (const v of vals) {
      if (v === '-q' || v === '--quiet' || v === '--prune') continue;
      if (v[0] === '-') fail('git fetch option');
      pos.push(v);
    }
    if (pos.length > 2 || (pos[0] !== undefined && pos[0] !== 'origin') || (pos[1] !== undefined && pos[1] !== 'main')) fail('git fetch target');
    return st;
  }
  fail('git: subcommand ' + sub);
}

// ─────────────────────── решта команд ───────────────────────

const DIFF_SPEC = { flags: 'qsuyiwbBEZaptTc', vals: 'UCW', long: ['--brief', '--report-identical-files', '--side-by-side', '--ignore-case', '--ignore-all-space', '--ignore-space-change', '--ignore-blank-lines', '--text', '--strip-trailing-cr', '--normal', '--minimal', '--expand-tabs', '--initial-tab', '--suppress-common-lines', '--left-column'], longOpt: ['--unified', '--context', '--color'], longVals: ['--width'] };

const HEADTAIL = {
  flags: 'qvz', vals: 'nc', num: true,
  long: ['--quiet', '--silent', '--verbose', '--zero-terminated'], longVals: ['--lines', '--bytes'],
};

// node лише як перевірка синтаксису: рівно `--check|-c <файл.js|.mjs|.cjs>` — розбір без виконання.
// NODE_* у середовищі (NODE_OPTIONS --require/--import, NODE_V8_COVERAGE, NODE_REDIRECT_WARNINGS…) виконав би код
// чи писав би файли — дозволено лише явно нешкідливі.
const NODE_ENV_OK = new Set(['NODE_ENV', 'NODE_EXTRA_CA_CERTS', 'NODE_USE_SYSTEM_CA']);
function cmdNode(args, st, ctx) {
  const env = Object.keys(process.env).find((k) => /^NODE_/i.test(k) && !NODE_ENV_OK.has(k.toUpperCase()));
  if (env) fail('node: env ' + env);
  if (args.length && args[0].v !== null && !args[0].glob && args[0].v[0] !== '-') return nodeHarness(args, st, ctx);
  if (args.length !== 2 || (args[0].v !== '--check' && args[0].v !== '-c')) fail('node: only --check <file>');
  const f = args[1];
  if (f.v === null || f.glob || f.v[0] === '-' || !/\.(js|mjs|cjs)$/.test(f.v)) fail('node --check: file form');
  const r = checkPath(f, st, ctx);
  if (r.special) fail('node --check: /tmp'); // /tmp/x.js — поза коренем
  // Тека чи відсутній файл: node шукає package.json "main" / index / x.js.js — прочитав би й надрукував чужий файл.
  let isFile = false;
  try { isFile = fs.statSync(r.abs).isFile(); } catch (e) { isFile = false; }
  if (!isFile) fail('node --check: not an existing regular file');
}

// Виняток «харнес» (правило 209) — ВИКОНАННЯ, не читання: `node <файл> [слова]` без опцій node, файл прямо в
// <корінь>/tests (realpath, не посилання), відстежений git, а .env вказує на дев-базу (PG_DATABASE …_dev;
// PGDATABASE, BILLING_TEST_DATABASE і MEDIORA_TEST_DATABASE — відсутні або …_dev; BILLING_MIGRATE_PROD і
// MEDIORA_MIGRATE_PROD — відсутні). Імена MEDIORA_ лишено поруч із BILLING_ (Р44, BC-1b): пакет перенесено з Медіори.
// Значення .env нікуди не виводиться — лише так/ні.
const HARNESS_ENV_BANNED = ['PG_DATABASE', 'PGDATABASE', 'BILLING_TEST_DATABASE', 'BILLING_MIGRATE_PROD',
  'MEDIORA_TEST_DATABASE', 'MEDIORA_MIGRATE_PROD'];
// Розбір — тим самим dotenv, що й db/pool.js (`KEY: v`, багаторядкові лапки); кожен ключ щонайбільше один і без
// варіантів регістру (process.env на Windows регістронечутливий: першим лягло б інше написання).
// dotenv кладе в харнес УСІ ключі .env, а тестова база білінгу — BILLING_TEST_DATABASE (Медіора — MEDIORA_TEST_DATABASE).
const HARNESS_ENV_DB = { PG_DATABASE: 'required', PGDATABASE: 'dev', BILLING_TEST_DATABASE: 'dev', BILLING_MIGRATE_PROD: 'absent',
  MEDIORA_TEST_DATABASE: 'dev', MEDIORA_MIGRATE_PROD: 'absent' };
function envDbIsDev(root) {
  try {
    const parsed = require('dotenv').parse(fs.readFileSync(root + '/.env'));
    return Object.entries(HARNESS_ENV_DB).every(([name, mode]) => {
      const keys = Object.keys(parsed).filter((k) => k.toUpperCase() === name);
      if (keys.length === 0) return mode !== 'required';
      if (mode === 'absent' || keys.length !== 1 || keys[0] !== name) return false;
      return /^[A-Za-z0-9_]+_dev$/.test(parsed[name]);
    });
  } catch (e) { return false; }
}
function nodeHarness(args, st, ctx) {
  const f = args[0];
  if (!/\.(js|mjs|cjs)$/.test(f.v) || /(^|[\\/])\.\.?([\\/]|$)/.test(f.v)) fail('node harness: file form');
  for (const a of args.slice(1)) {
    if (a.v === null || a.glob || !/^[A-Za-z0-9_.:=-]+$/.test(a.v)) fail('node harness: argument form');
  }
  const r = checkPath(f, st, ctx);
  if (r.special) fail('node harness: /tmp');
  const base = path.posix.basename(r.abs);
  if (path.posix.dirname(r.abs) !== ctx.root + '/tests' || !/^[A-Za-z0-9_.-]+$/.test(base)) fail('node harness: not directly in tests/');
  let st0 = null;
  try { st0 = fs.lstatSync(r.abs); } catch (e) { st0 = null; }
  if (!st0 || !st0.isFile()) fail('node harness: not a regular file');
  if (realCanon(r.abs) !== ctx.realRoot + '/tests/' + base) fail('node harness: realpath not in tests/');
  if (HARNESS_ENV_BANNED.some((k) => Object.keys(process.env).some((e) => e.toUpperCase() === k))) fail('node harness: db env override');
  if (!envDbIsDev(ctx.root)) fail('node harness: .env is not dev db');
  // ім'я — як набрано (на Windows шлях канонізовано в нижній регістр); git звіряє з індексом
  const typed = path.posix.basename(f.v.replace(/\\/g, '/'));
  const g = spawnSync('git', ['-C', ctx.root, 'ls-files', '--error-unmatch', '--', ':(literal)tests/' + typed],
    { stdio: 'ignore', timeout: 1500, windowsHide: true, env: Object.fromEntries(Object.entries(process.env).filter(([k]) => !/^GIT_/i.test(k))) });
  if (g.status !== 0) fail('node harness: not tracked by git');
  ctx.harness = true;
}

function cmdCd(args, st, ctx) {
  if (args.length !== 1 || args[0].v === null || args[0].glob || args[0].v === '' || args[0].v[0] === '-') fail('cd form');
  if (process.env.CDPATH && !/^(\.{1,2}(\/|$)|\/|[A-Za-z]:)/.test(args[0].v)) fail('cd with CDPATH');
  const r = checkPath(args[0], st, ctx);
  if (r.special) fail('cd special');
  let isDir = false;
  try { isDir = fs.statSync(r.abs).isDirectory(); } catch (e) { isDir = false; }
  if (!isDir) fail('cd: not an existing directory');
  return Object.assign({}, st, { cwd: r.abs });
}

const COMMANDS = {
  cat: readerOf({ flags: 'AbeEnstTuv', long: ['--number', '--number-nonblank', '--show-all', '--show-ends', '--show-nonprinting', '--show-tabs', '--squeeze-blank'] }),
  head: readerOf(HEADTAIL),
  tail: readerOf(HEADTAIL),
  wc: readerOf({ flags: 'clmwL', long: ['--bytes', '--chars', '--lines', '--words', '--max-line-length'] }),
  cut: readerOf({ flags: 'sz', vals: 'bcfd', long: ['--complement', '--only-delimited', '--zero-terminated'], longVals: ['--bytes', '--characters', '--fields', '--delimiter', '--output-delimiter'] }),
  tr: plainArgs({ flags: 'cCdst', long: ['--complement', '--delete', '--squeeze-repeats', '--truncate-set1'] }),
  nl: readerOf({ flags: 'p', vals: 'bdfhilnsvw' }),
  comm: readerOf({ flags: '123z', long: ['--check-order', '--nocheck-order', '--total', '--zero-terminated'], longVals: ['--output-delimiter'] }),
  diff: cmdDiff,
  ls: readerOf({ flags: '1aAbBcdfFghGiklmnNopqQrRsStuUvwxXZ', vals: 'IT', long: ['--all', '--almost-all', '--classify', '--human-readable', '--recursive', '--reverse', '--size', '--group-directories-first', '--full-time', '--directory', '--inode', '--numeric-uid-gid'], longOpt: ['--color', '--sort', '--time-style', '--format', '--indicator-style', '--time', '--quoting-style'], longVals: ['--ignore', '--hide', '--width'] }),
  stat: readerOf({ flags: 'Lft', vals: 'c', long: ['--dereference', '--file-system', '--terse'], longVals: ['--format', '--printf'] }),
  basename: plainArgs({ flags: 'az', vals: 's', long: ['--multiple', '--zero'], longVals: ['--suffix'] }),
  dirname: plainArgs({ flags: 'z', long: ['--zero'] }),
  realpath: readerOf({ flags: 'eLmPqsz', long: ['--canonicalize-existing', '--canonicalize-missing', '--logical', '--physical', '--quiet', '--strip', '--no-symlinks', '--zero'], longVals: ['--relative-to', '--relative-base'], pathVals: ['--relative-to', '--relative-base'] }),
  du: readerOf({ flags: 'abchkmsx0S', vals: 'dBt', long: ['--all', '--apparent-size', '--bytes', '--total', '--human-readable', '--summarize', '--si', '--one-file-system', '--separate-dirs', '--null'], longVals: ['--max-depth', '--block-size', '--threshold', '--exclude'] }),
  sort: readerOf({ flags: 'bdfghiMnRrsuVcCz', vals: 'ktS', long: ['--reverse', '--numeric-sort', '--unique', '--ignore-case', '--human-numeric-sort', '--version-sort', '--stable', '--general-numeric-sort', '--month-sort', '--random-sort', '--dictionary-order', '--ignore-leading-blanks', '--ignore-nonprinting', '--check', '--zero-terminated'], longVals: ['--key', '--field-separator', '--buffer-size', '--parallel'] }),
  uniq: readerOf({ flags: 'cdDiuz', vals: 'fsw', long: ['--count', '--repeated', '--ignore-case', '--unique', '--zero-terminated'], longVals: ['--skip-fields', '--skip-chars', '--check-chars'] },
    (opts, ops) => { if (ops.length > 1) fail('uniq: output file operand'); }),
  sha256sum: readerOf({ flags: 'btz', long: ['--binary', '--text', '--tag', '--zero'] }),
  md5sum: readerOf({ flags: 'btz', long: ['--binary', '--text', '--tag', '--zero'] }),
  pwd: (args) => { if (args.some((a) => a.v !== '-L' && a.v !== '-P')) fail('pwd args'); },
  echo: () => {},
  printf: (args) => { if (args[0] && (args[0].v === null || args[0].v.startsWith('-v'))) fail('printf -v'); },
  grep: (a, s, c) => cmdGrep(a, s, c, 'grep'),
  egrep: (a, s, c) => cmdGrep(a, s, c, 'egrep'),
  fgrep: (a, s, c) => cmdGrep(a, s, c, 'fgrep'),
  rg: cmdRg,
  find: cmdFind,
  sed: cmdSed,
  awk: cmdAwk,
  gawk: cmdAwk,
  git: cmdGit,
  node: cmdNode,
  cd: cmdCd,
};

const SUB_OK = new Set(['echo', 'printf']);

// ─────────────────────── змінні ───────────────────────

const FORBIDDEN_VARS = new Set(['PATH', 'IFS', 'HOME', 'CDPATH', 'ENV', 'BASH_ENV', 'PS1', 'PS2', 'PS3', 'PS4', 'PROMPT_COMMAND',
  'SHELLOPTS', 'BASHOPTS', 'GLOBIGNORE', 'EUID', 'UID', 'PPID', 'GROUPS', 'RANDOM', 'SRANDOM', 'SECONDS', 'LINENO', 'OLDPWD', 'PWD',
  'OPTIND', 'OPTARG', 'OPTERR', 'FUNCNAME', 'HOSTNAME', 'TMPDIR', 'LANG', 'LANGUAGE', 'TERM', 'SHELL', 'POSIXLY_CORRECT', 'PAGER',
  'LESS', 'EDITOR', 'VISUAL', 'MAIL', 'MAILPATH', 'COLUMNS', 'LINES', 'TZ', 'AWKPATH', 'AWKLIBPATH', 'RIPGREP_CONFIG_PATH']);
const FORBIDDEN_PREFIX = ['LD_', 'GIT_', 'NODE_', 'PG', 'MEDIORA_', 'BILLING_', 'BASH', 'LC_', 'MSYS', 'GREP', 'HIST', 'CLAUDE'];

function checkVarName(name) {
  if (!NAME_RE.test(name)) fail('var name');
  const up = name.toUpperCase();
  if (FORBIDDEN_VARS.has(up) || FORBIDDEN_PREFIX.some((p) => up.startsWith(p))) fail('forbidden var ' + name);
  // Уже експортована змінна передалась би дочірнім процесам — не чіпаємо.
  if (Object.keys(process.env).some((k) => k.toUpperCase() === up)) fail('var exists in env ' + name);
}

// ─────────────────────── оцінка ───────────────────────

function stateKey(st) { return st.cwd + '\0' + JSON.stringify(Object.entries(st.vars).sort()); }

function uniq(states) {
  const m = new Map();
  for (const s of states) m.set(stateKey(s), s);
  if (m.size > MAX_STATES) fail('too many states');
  return [...m.values()];
}

function expandWord(w, st, ctx, allowSub) {
  let v = '';
  let unknown = false;
  const sqOnly = w.parts.length > 0 && w.parts.every((p) => p.k === 'lit' && p.sq);
  for (const p of w.parts) {
    if (p.k === 'lit') { v += p.v; continue; }
    if (p.k === 'var') {
      if (!Object.prototype.hasOwnProperty.call(st.vars, p.name)) fail('unassigned var $' + p.name);
      const val = st.vars[p.name];
      if (!p.q && (val === '' || /[\s*?[\]]/.test(val))) fail('unquoted var with space/glob/empty');
      v += val;
      continue;
    }
    if (!allowSub) fail(p.k === 'status' ? '$? outside echo/printf' : '$( ) outside echo/printf');
    if (p.k === 'status') { unknown = true; continue; }
    evalList(p.list, [st], ctx); // підоболонка: стан назовні не виходить
    unknown = true;
  }
  return { v: unknown ? null : v, glob: w.glob, sqOnly };
}

function checkRedirs(redirs) {
  for (const r of redirs) {
    if (r.dup !== undefined) {
      if (![1, 2].includes(r.fd) || ![1, 2].includes(r.dup)) fail('dup fd');
      continue;
    }
    if (r.fd !== 'both' && ![1, 2].includes(r.fd)) fail('redirect fd');
    if (r.target === '/dev/null') continue;
    if (r.fd !== 'both' && /^\/tmp\/[A-Za-z0-9_.-]+$/.test(r.target) && !/^\/tmp\/\.\.?$/.test(r.target)) continue;
    fail('redirect to ' + r.target);
  }
}

function evalSimple(cmd, st, ctx, inPipeline) {
  const first = cmd.words[0];
  const fp = first.parts[0];
  if (fp && fp.k === 'lit' && !fp.q && /^[A-Za-z_][A-Za-z0-9_]*=/.test(fp.v)) {
    if (cmd.words.length > 1 || cmd.redirs.length) fail('prefix assignment');
    if (inPipeline) fail('assignment in pipeline');
    const name = fp.v.slice(0, fp.v.indexOf('='));
    checkVarName(name);
    const rest = Object.assign({}, first, { parts: [Object.assign({}, fp, { v: fp.v.slice(name.length + 1) })].concat(first.parts.slice(1)) });
    if (rest.parts.some((p) => p.k !== 'lit')) fail('assignment value not literal');
    const val = rest.parts.map((p) => p.v).join('');
    const vars = Object.assign({}, st.vars, { [name]: val });
    return { ok: [Object.assign({}, st, { vars })], fail: [] };
  }
  if (first.glob || first.parts.some((p) => p.k !== 'lit')) fail('command name not literal');
  const name = first.parts.map((p) => p.v).join('');
  const handler = Object.prototype.hasOwnProperty.call(COMMANDS, name) ? COMMANDS[name] : null;
  if (!handler) fail('command not in allow-list: ' + name);
  checkRedirs(cmd.redirs);
  const args = cmd.words.slice(1).map((w) => expandWord(w, st, ctx, SUB_OK.has(name)));
  if (name === 'cd') {
    if (inPipeline) fail('cd in pipeline');
    if (cmd.redirs.length) fail('cd redirect');
    return { ok: [cmdCd(args, st, ctx)], fail: [] };
  }
  handler(args, st, ctx, name);
  return { ok: [st], fail: [st] };
}

function evalCommand(cmd, states, ctx, inPipeline) {
  if (cmd.type === 'for') {
    if (inPipeline) fail('for in pipeline');
    checkVarName(cmd.name);
    let cur = states;
    for (const val of cmd.values) {
      cur = uniq(cur.map((s) => Object.assign({}, s, { vars: Object.assign({}, s.vars, { [cmd.name]: val }) })));
      cur = evalList(cmd.body, cur, ctx);
    }
    return { ok: cur, fail: cur };
  }
  const ok = [];
  const bad = [];
  for (const st of states) {
    const r = evalSimple(cmd, st, ctx, inPipeline);
    ok.push(...r.ok);
    bad.push(...r.fail);
  }
  return { ok: uniq(ok), fail: uniq(bad) };
}

function evalPipeline(cmds, states, ctx) {
  if (cmds.length === 1) return evalCommand(cmds[0], states, ctx, false);
  for (const c of cmds) evalCommand(c, states, ctx, true);
  return { ok: states, fail: states };
}

function evalList(list, states, ctx) {
  let cur = states;
  for (const item of list) {
    const entry = cur;
    let r = null;
    for (const p of item.pipes) {
      if (!r) { r = evalPipeline(p.cmds, entry, ctx); continue; }
      // недосяжна гілка все одно перевіряється на вхідних станах — нічого не пропускаємо
      const input = p.op === '&&' ? r.ok : r.fail;
      const r2 = evalPipeline(p.cmds, input.length ? input : entry, ctx);
      r = p.op === '&&'
        ? { ok: r2.ok, fail: uniq(r.fail.concat(r2.fail)) }
        : { ok: uniq(r.ok.concat(r2.ok)), fail: r2.fail };
    }
    const next = uniq(r.ok.concat(r.fail));
    cur = next.length ? next : entry;
  }
  return cur;
}

// ─────────────────────── API ───────────────────────

function classify(command, opts) {
  try {
    if (typeof command !== 'string' || !command.trim()) return { ok: false, reason: 'empty' };
    if (command.length > MAX_LEN) return { ok: false, reason: 'too long' };
    const rootEnv = opts && opts.root;
    if (!rootEnv) return { ok: false, reason: 'no root' };
    const root = normAbs(canon(rootEnv));
    if (!isAbsCanon(root)) return { ok: false, reason: 'root not absolute' };
    const ctx = { root, realRoot: realCanon(root) };
    const cwdRaw = opts.cwd || rootEnv;
    const cwd = normAbs(canon(cwdRaw));
    if (!isAbsCanon(cwd) || !inside(cwd, root)) return { ok: false, reason: 'cwd outside root' };
    const { toks } = lex(command, 0, false);
    const { list } = parseList(toks, 0, false);
    if (!list.length) return { ok: false, reason: 'no commands' };
    evalList(list, [{ cwd, vars: {} }], ctx);
    if (ctx.harness) return { ok: true, harness: true, reason: 'harness exception (rule 209): tests/ against dev db, not read-only' };
    return { ok: true, reason: 'read-only' };
  } catch (e) {
    return { ok: false, reason: e instanceof NotProven ? e.message : 'error: ' + (e && e.message) };
  }
}

module.exports = { classify };
