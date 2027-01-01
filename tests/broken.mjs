// Feeds damaged files to everything that reads them, looking for what hangs or throws.   node tests/broken.mjs <folder of music> [rounds]
import fs from 'node:fs'; import vm from 'node:vm'; import path from 'node:path';
const root = path.dirname(path.dirname(new URL(import.meta.url).pathname)), dir = process.argv[2], rounds = +process.argv[3] || 40;
let seed = 7; const rnd = n => { seed = (seed * 1103515245 + 12345) & 0x7fffffff; return seed % n; };
const ctx = vm.createContext({ console: { warn() {}, log() {} }, Blob, TextDecoder, TextEncoder, Uint8Array, Math, String, Number, atob, fetch: () => { throw new Error('no'); } });
vm.runInContext(fs.readFileSync(root + '/web/tags.js', 'utf8') + '\nglobalThis.Tags=Tags', ctx);
const hurt = b => { b = Buffer.from(b); const k = rnd(5); if (k === 0) return b.subarray(0, rnd(b.length)); if (k === 1) { for (let i = 0; i < 1 + rnd(40); i++) b[rnd(Math.min(b.length, 4000))] = rnd(256); return b; } if (k === 2) { const a = rnd(Math.min(b.length, 2000)); return b.fill(rnd(2) * 255, a, a + 4 + rnd(60)); } if (k === 3) return Buffer.concat([b.subarray(0, rnd(3000)), b.subarray(rnd(b.length))]); return b.subarray(0, 16 + rnd(rnd(2) ? 300 : 5000)); };
let bad = 0, n = 0; for (const f of fs.readdirSync(dir)) {
  if (!/\.(mp3|flac|m4a|ogg|opus|mp4|wav)$/i.test(f)) continue; const whole = fs.readFileSync(dir + '/' + f);
  for (let i = 0; i < rounds; i++) {
    const b = i ? hurt(whole) : whole; let reads = 0; const src = { size: b.length }; const blob = new Blob([b]); const wrap = new Proxy(blob, { get: (t, k) => { if (k === 'slice') return (x, y) => { if (++reads > 300) throw new Error('reads for ever'); return t.slice(x, y); }; const v = t[k]; return typeof v === 'function' ? v.bind(t) : v; }, getPrototypeOf: () => Blob.prototype });
    const t = performance.now(); let o; try { o = await ctx.Tags.read(wrap); } catch (e) { bad++; console.log('THROWS', f, i, e.message); continue; } n++; const ms = performance.now() - t; if (reads > 200 || ms > 1500) { bad++; console.log('SLOW', f, i, reads, 'reads', ms | 0, 'ms', b.length); if (bad > 12) process.exit(1); }
    if (o.dur != null && !(o.dur >= 0 && o.dur < 1e7)) { bad++; console.log('ODD length', f, i, o.dur); } for (const k of ['title', 'artist', 'album']) if (o[k] != null && typeof o[k] !== 'string') { bad++; console.log('ODD', k, f, i); }
  }
} console.log(bad ? 'BAD' : 'ok  ', n, 'damaged files read,', bad, 'problems'); process.exit(bad ? 1 : 0);
