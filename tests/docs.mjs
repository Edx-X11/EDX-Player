// Every piece of RBIScript in the guide, and every file that ships, has to parse. node tests/docs.mjs
import fs from 'node:fs'; import vm from 'node:vm';
const c = vm.createContext({ console, setTimeout, clearTimeout }); c.globalThis = c; for (const f of ['parser', 'interp']) vm.runInContext(fs.readFileSync(`web/thistle/shared/${f}.js`, 'utf8'), c); let bad = 0, n = 0;
const go = (name, code) => { n++; try { c.RBIS.parse(code); } catch (e) { bad++; console.log('BAD ', name, 'line', e.line, e.message); } };
for (const f of ['README.md', ...fs.readdirSync('wiki').map(x => 'wiki/' + x)]) for (const m of fs.readFileSync(f, 'utf8').matchAll(/```rust\n([\s\S]*?)```/g)) go(f, m[1]);
for (const d of ['themes', 'plugins', 'vis']) for (const f of fs.readdirSync('web/' + d)) if (f.endsWith('.rbis')) go(d + '/' + f, fs.readFileSync(`web/${d}/${f}`, 'utf8')); console.log(`${n - bad} of ${n} parse`); process.exit(bad ? 1 : 0);
