// MM-7d (Л3): чисте ядро потоку подій GET /api/mediora/events (§5.11.4) — потоковий UTF-8 і розбір SSE
// без пакетів і без react-native / expo: тестується node --experimental-strip-types.

const REPLACEMENT = String.fromCharCode(0xfffd);

// Потоковий UTF-8: незавершену послідовність у кінці шматка тримає до наступного; невалідне — U+FFFD.
export function utf8Decoder(): { decode(bytes: Uint8Array): string } {
  let tail: number[] = [];
  return {
    decode(bytes: Uint8Array): string {
      const b = tail.length ? Uint8Array.from([...tail, ...bytes]) : bytes;
      tail = [];
      let out = '';
      let i = 0;
      while (i < b.length) {
        const c = b[i];
        if (c < 0x80) { out += String.fromCharCode(c); i++; continue; }
        let need = 0;
        let cp = 0;
        let min = 0;
        if (c >= 0xc2 && c <= 0xdf) { need = 1; cp = c & 0x1f; min = 0x80; }
        else if (c >= 0xe0 && c <= 0xef) { need = 2; cp = c & 0x0f; min = 0x800; }
        else if (c >= 0xf0 && c <= 0xf4) { need = 3; cp = c & 0x07; min = 0x10000; }
        else { out += REPLACEMENT; i++; continue; }
        let j = 1;
        for (; j <= need && i + j < b.length; j++) {
          const d = b[i + j];
          if ((d & 0xc0) !== 0x80) break;
          cp = (cp << 6) | (d & 0x3f);
        }
        if (j <= need) {
          if (i + j >= b.length) { tail = Array.from(b.subarray(i)); break; } // шматок скінчився посеред символу
          out += REPLACEMENT; i += j; continue; // обірвана послідовність
        }
        if (cp < min || cp > 0x10ffff || (cp >= 0xd800 && cp <= 0xdfff)) { out += REPLACEMENT; i += need + 1; continue; }
        out += String.fromCodePoint(cp);
        i += need + 1;
      }
      return out;
    },
  };
}

export type SseFrame = { event: string; data: string; id: string | null };

// Розбір text/event-stream: рядки — \n, \r\n або \r (\r в кінці шматка і \n на початку наступного — один розрив).
export function sseParser(onFrame: (f: SseFrame) => void): { push(text: string): void } {
  let buf = '';
  let skipLf = false;
  let event = '';
  let data: string[] = [];
  let id: string | null = null;
  const line = (l: string) => {
    if (l === '') {
      if (data.length) onFrame({ event: event || 'message', data: data.join('\n'), id });
      event = ''; data = []; id = null;
      return;
    }
    if (l[0] === ':') return;
    const k = l.indexOf(':');
    const field = k < 0 ? l : l.slice(0, k);
    let value = k < 0 ? '' : l.slice(k + 1);
    if (value[0] === ' ') value = value.slice(1);
    if (field === 'event') event = value;
    else if (field === 'data') data.push(value);
    else if (field === 'id') id = value;
    // retry та інші поля — без кадру
  };
  return {
    push(text: string): void {
      let s = text;
      if (skipLf && s[0] === '\n') s = s.slice(1);
      skipLf = false;
      buf += s;
      let start = 0;
      for (let i = 0; i < buf.length; i++) {
        const ch = buf[i];
        if (ch !== '\n' && ch !== '\r') continue;
        line(buf.slice(start, i));
        if (ch === '\r') {
          if (i + 1 < buf.length) { if (buf[i + 1] === '\n') i++; }
          else skipLf = true;
        }
        start = i + 1;
      }
      buf = buf.slice(start);
    },
  };
}

type Obj = Record<string, unknown>;
const isObj = (v: unknown): v is Obj => typeof v === 'object' && v !== null && !Array.isArray(v);

function json(data: string): unknown {
  try { return JSON.parse(data); } catch { return null; }
}

// Конверт події { id, kind, type, ts, data }.
export function parseEnvelope(data: string): { type: string; data: Record<string, unknown> } | null {
  const v = json(data);
  if (!isObj(v) || typeof v.type !== 'string' || !isObj(v.data)) return null;
  return { type: v.type, data: v.data };
}

// Перша подія потоку: { conn_id }.
export function parseConn(data: string): string | null {
  const v = json(data);
  return isObj(v) && typeof v.conn_id === 'string' && v.conn_id !== '' ? v.conn_id : null;
}

const BACKOFF = [1000, 2000, 5000, 10000, 30000];
export function backoffMs(attempt: number): number {
  return BACKOFF[Math.max(0, Math.min(Math.floor(attempt), BACKOFF.length - 1))];
}

export function chunk<T>(items: readonly T[], size: number): T[][] {
  const out: T[][] = [];
  const n = Math.max(1, Math.floor(size));
  for (let i = 0; i < items.length; i += n) out.push(items.slice(i, i + n));
  return out;
}
