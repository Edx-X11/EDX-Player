// Rebuilds web/lib/butterchurn.js and the preset pack.
//   node tools/butterchurn/build.mjs <folder with butterchurn, eel-wasm and butterchurn-presets cloned in it>
import { createRequire } from 'node:module'; import fs from 'node:fs'; import path from 'node:path';
const req = createRequire(process.env.ESBUILD || import.meta.url), esbuild = req('esbuild'), from = path.resolve(process.argv[2]), here = import.meta.dirname, out = path.join(here, '../../web/lib');
await esbuild.build({ entryPoints: [from + '/butterchurn/src/index.js'], bundle: true, minify: true, format: 'iife', globalName: 'butterchurnLib', outfile: out + '/butterchurn.js', legalComments: 'none', footer: { js: 'globalThis.butterchurn=butterchurnLib.default||butterchurnLib;' },
  banner: { js: '/* Butterchurn, MilkDrop for WebGL. Copyright Jordan Berg, MIT. eel-wasm, copyright Jordan Eldredge, MIT. Licences: lib/LICENSES.txt */' },
  plugins: [{ name: 'parts', setup(b) {
    b.onResolve({ filter: /^eel-wasm$/ }, () => ({ path: from + '/eel-wasm/packages/compiler/src/index.ts' })); b.onResolve({ filter: /^@assemblyscript\/loader$/ }, () => ({ path: 'loader', namespace: 'asc' })); b.onLoad({ filter: /.*/, namespace: 'asc' }, () => ({ contents: 'export { loader as default } from "pf"', resolveDir: here }));
    b.onResolve({ filter: /presetFunctions\.ts$|^pf$/ }, () => ({ path: here + '/presetFunctions.js' })); b.onResolve({ filter: /^ecma-proposal-math-extensions/ }, () => ({ path: 'none', namespace: 'none' })); b.onLoad({ filter: /.*/, namespace: 'none' }, () => ({ contents: 'Math.clamp ||= (x, lo, hi) => Math.min(Math.max(x, lo), hi);' }));
    b.onResolve({ filter: /parser\.js$/ }, a => a.importer.includes('eel-wasm') ? { path: fs.existsSync(path.join(a.resolveDir, a.path)) ? path.join(a.resolveDir, a.path) : fs.existsSync(path.join(a.resolveDir, a.path.replace(/\.js$/, '.ts'))) ? path.join(a.resolveDir, a.path.replace(/\.js$/, '.ts')) : from + '/eel-wasm/packages/compiler/build/parser.js' } : null);
  } }] });
const names = [...fs.readFileSync(from + '/butterchurn-presets/minimal.js', 'utf8').matchAll(/presets\["(.+?)"\]/g)].map(m => m[1]), pack = {}; for (const n of names) pack[n] = JSON.parse(fs.readFileSync(`${from}/butterchurn-presets/presets/converted/${n}.json`, 'utf8'));
fs.writeFileSync(out + '/presets.json', JSON.stringify(pack)); console.log(names.length, 'presets', fs.statSync(out + '/presets.json').size >> 10, 'kB,', fs.statSync(out + '/butterchurn.js').size >> 10, 'kB of Butterchurn');
