// Butterchurn keeps a few helpers in AssemblyScript. This is the same arithmetic in plain JavaScript, so the
// visualiser can be bundled without that compiler. After src/assemblyscript/presetFunctions.ts (MIT, Jordan Berg).
const PIXEL = ['warp', 'zoom', 'zoomexp', 'cx', 'cy', 'sx', 'sy', 'dx', 'dy', 'rot'];
const keeper = pool => { const g = Object.values(pool || {}), v = new Float64Array(g.length); return [() => { for (let i = 0; i < g.length; i++) v[i] = g[i].value; }, () => { for (let i = 0; i < g.length; i++) g[i].value = v[i]; }]; };
export default () => '';
export const loader = {
  async instantiate(_, im) {
    const p = im.pixelVarPool, eqs = im.pixelEqs.perPixelEqs, [saveQs, restoreQs] = keeper(im.qVarPool), [saveTs, restoreTs] = keeper(im.tVarPool);
    const exports = { saveQs, restoreQs, saveTs, restoreTs, createFloat32Array: n => new Float32Array(n), __getFloat32ArrayView: a => a,
      runPixelEquations(arr, vert, mw, mh, time, speed, scale, ax, ay) {
        const t = time * speed, inv = 1 / scale, { sin, cos, sqrt, atan2, PI } = Math;
        const f0 = 11.68 + 4 * cos(t * 1.413 + 10), f1 = 8.77 + 3 * cos(t * 1.113 + 7), f2 = 10.54 + 3 * cos(t * 1.233 + 3), f3 = 11.49 + 4 * cos(t * .933 + 5), was = PIXEL.map(k => p[k].value); let [warp, zoom, zoomexp, cx, cy, sx, sy, dx, dy, rot] = was, o = 0;
        for (let iz = 0; iz <= mh; iz++) for (let ix = 0; ix <= mw; ix++) {
          const x = ix / mw * 2 - 1, y = iz / mh * 2 - 1, rad = sqrt(x * x * ax * ax + y * y * ay * ay); p.rad.value = rad;
          if (vert) {
            let a = 0; if (!(iz === mh / 2 && ix === mw / 2)) { a = atan2(y * ay, x * ax); if (a < 0) a += 2 * PI; } p.ang.value = a; p.x.value = x * .5 * ax + .5; p.y.value = y * -.5 * ay + .5;
            for (let i = 0; i < 10; i++) p[PIXEL[i]].value = was[i]; eqs(); warp = p.warp.value; zoom = p.zoom.value; zoomexp = p.zoomexp.value; cx = p.cx.value; cy = p.cy.value; sx = p.sx.value; sy = p.sy.value; dx = p.dx.value; dy = p.dy.value; rot = p.rot.value;
          }
          const z = 1 / zoom ** (zoomexp ** (rad * 2 - 1)); let u = (x * .5 * ax * z + .5 - cx) / sx + cx, v = (-y * .5 * ay * z + .5 - cy) / sy + cy;
          if (warp !== 0) { const w = warp * .0035; u += w * sin(t * .333 + inv * (x * f0 - y * f3)) + w * cos(t * .753 - inv * (x * f1 - y * f2)); v += w * cos(t * .375 - inv * (x * f2 + y * f1)) + w * sin(t * .825 + inv * (x * f0 + y * f3)); }
          const u2 = u - cx, v2 = v - cy, c = cos(rot), s = sin(rot); arr[o++] = (u2 * c - v2 * s + cx - dx - .5) / ax + .5; arr[o++] = (u2 * s + v2 * c + cy - dy - .5) / ay + .5;
        }
      } };
    for (let i = 0; i < 4; i++) [exports[`shape${i}_save`], exports[`shape${i}_restore`]] = keeper(im['shapePool' + i]); return { exports };
  },
};
