// 潜るときのウェットスーツの形（models/divesuit.bin）を作る。元の .blend は変えない（読むだけ）。
//   1. 体の形を取り出す（one-piece → onepiece.json、one-piece 2 → onepiece2.json、knit → knit.json の 3 回）：
//      blender -b --factory-startup --disable-autoexec <元の .blend> -P blender/divesuit/body.py -- <フォルダー>/onepiece.json
//   2. node blender/divesuit/build_divesuit.mjs <フォルダー> models/divesuit.bin
// 体の形をなめらかにならして（布らしく）、4mm ほど外へふくらませる。3 つの体で網目は同じなので、面と重みは 1 組だけ。
// ほかのモデルは one-piece の形を骨の位置に合わせて使う（src/divesuit.js）
import fs from 'node:fs';
import path from 'node:path';
const [dir, out] = process.argv.slice(2);
const KEYS = { 'one-piece': 'onepiece', 'one-piece 2': 'onepiece2', knit: 'knit' };
const src = Object.entries(KEYS).map(([name, f]) => ({ name, ...JSON.parse(fs.readFileSync(path.join(dir, `${f}.json`), 'utf8')) }));
const BODY = 13380;      // MakeHuman の体の頂点はここまで（あとは補助の形）
const base = src[0];
// one-piece 2 の元データは、体の網目が骨より 3cm ほど高い（胴の長さを変える前の体）。同じ番号の頂点と骨の並びから、網目の中での関節の位置を求め直す
{
  const B = src.find((s) => s.name === 'one-piece 2');
  for (const b of Object.keys(base.bones)) {
    if (!B.bones[b] || /Foot|Toes/.test(b)) continue;
    const J = base.bones[b];
    const near = [];
    for (let i = 0; i < BODY; i++) if (Math.hypot(...base.V[i].map((x, k) => x - J[k])) < 0.07) near.push(i);
    if (near.length > 20) B.bones[b] = J.map((x, k) => x + near.reduce((t, i) => t + B.V[i][k] - base.V[i][k], 0) / near.length);
  }
}
const sum = (w, re) => Object.entries(w).reduce((s, [k, v]) => s + (re.test(k) ? v : 0), 0);
// 重みの付いていない点（のどの前など）は、となりの点の重みの平均を使う
{
  const link = new Map();
  for (const f of base.F) f.forEach((a, k) => { const b = f[(k + 1) % f.length]; if (a < BODY && b < BODY) { for (const [x, y] of [[a, b], [b, a]]) { if (!link.has(x)) link.set(x, new Set()); link.get(x).add(y); } } });
  let empty = base.W.map((w, i) => i).filter((i) => i < BODY && !Object.keys(base.W[i]).length);
  for (let pass = 0; pass < 40 && empty.length; pass++) {
    const fill = [];
    for (const i of empty) {
      const has = [...(link.get(i) ?? [])].filter((j) => Object.keys(base.W[j]).length);
      if (!has.length) continue;
      const w = {};
      for (const j of has) { const t = sum(base.W[j], /./); for (const [k, v] of Object.entries(base.W[j])) w[k] = (w[k] ?? 0) + v / t / has.length; }
      fill.push([i, w]);
    }
    for (const [i, w] of fill) base.W[i] = w;
    empty = empty.filter((i) => !Object.keys(base.W[i]).length);
  }
  console.log('重みの無いまま', empty.length);
}
const keep = base.V.map((p, i) => {
  if (i >= BODY) return false;
  const w = base.W[i];
  const all = sum(w, /./);
  if (!all) return false;
  // のどは頭の重みが大きい。襟のふち（首の骨の少し上）までは残す
  const throat = p[1] < base.bones.neck[1] + 0.05;
  return (throat || sum(w, /head|Eye|hair/i) / all < 0.6) && sum(w, /Hand|Thumb|Index|Middle|Ring|Little/) / all < 0.9;
});
const faces = base.F.filter((f) => f.every((i) => keep[i]));
const ids = [...new Set(faces.flat())].sort((a, b) => a - b);
const at = new Map(ids.map((v, i) => [v, i]));
const F = faces.map((f) => f.map((i) => at.get(i)));
const N = ids.length;
const near = Array.from({ length: N }, () => new Set());
for (const f of F) f.forEach((a, k) => { const b = f[(k + 1) % f.length]; near[a].add(b); near[b].add(a); });
const tri = F.flatMap((f) => (f.length === 4 ? [f[0], f[1], f[2], f[0], f[2], f[3]] : f));
const rim = new Set();
{ const e = new Map(); for (const f of F) f.forEach((a, k) => { const b = f[(k + 1) % f.length]; const key = a < b ? `${a},${b}` : `${b},${a}`; e.set(key, (e.get(key) ?? 0) + 1); }); for (const [k, n] of e) if (n === 1) k.split(',').forEach((i) => rim.add(+i)); }
const normals = (P) => {
  const n = P.map(() => [0, 0, 0]);
  for (let t = 0; t < tri.length; t += 3) { const [a, b, c] = [P[tri[t]], P[tri[t + 1]], P[tri[t + 2]]]; const u = b.map((v, i) => v - a[i]); const w = c.map((v, i) => v - a[i]); const x = [u[1] * w[2] - u[2] * w[1], u[2] * w[0] - u[0] * w[2], u[0] * w[1] - u[1] * w[0]]; for (let k = 0; k < 3; k++) for (let i = 0; i < 3; i++) n[tri[t + k]][i] += x[i]; }
  return n.map((v) => { const l = Math.hypot(...v) || 1; return v.map((x) => x / l); });
};
const BONES = ['hips', 'spine', 'chest', 'upperChest', 'neck', 'head', ...['left', 'right'].flatMap((s) => ['Shoulder', 'UpperArm', 'LowerArm', 'Hand', 'UpperLeg', 'LowerLeg', 'Foot', 'Toes'].map((b) => s + b))];
const torso = ids.map((i) => sum(base.W[i], /^(hips|spine|chest|upperChest)$/) / sum(base.W[i], /./));
const toes = ids.map((i) => (base.V[i][1] < 0.09 ? 1 : 0));
const shapes = src.map((s) => {
  const body = ids.map((i) => s.V[i]);
  let P = body.map((p) => [...p]);
  for (let k = 0; k < 24; k++) P = P.map((p, i) => {
    const w = rim.has(i) ? 0 : 0.5 * (k < 3 ? 1 : Math.max(torso[i], toes[i]));
    if (!w) return p;
    const m = [0, 0, 0]; for (const j of near[i]) for (let c = 0; c < 3; c++) m[c] += P[j][c] / near[i].size;
    return p.map((v, c) => v + (m[c] - v) * w);
  });
  const n = normals(P); const nb = normals(body);
  let min = 9; let max = -9;
  P = P.map((p, i) => {
    let d = p.map((v, c) => v + n[i][c] * 0.004);
    const gap = d.reduce((a, v, c) => a + (v - body[i][c]) * nb[i][c], 0);
    min = Math.min(min, gap); max = Math.max(max, gap);
    const need = Math.max(0, 0.003 - gap) * (1 - Math.max(torso[i], toes[i]));      // 手足では、体より内側へ入らないように
    return d.map((v, c) => v + nb[i][c] * need);
  });
  // 肘のまわり 8cm は、上腕と前腕の断面をつなぐ、なめらかに曲がる筒に置きかえる
  for (const side of ['left', 'right']) {
    const [A, E, H] = ['UpperArm', 'LowerArm', 'Hand'].map((b) => s.bones[side + b]);
    const sub = (a, b) => a.map((x, k) => x - b[k]); const dot = (a, b) => a.reduce((t, x, k) => t + x * b[k], 0);
    const unit = (a) => { const l = Math.hypot(...a); return a.map((x) => x / l); };
    const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
    const u = unit(sub(E, A)); const v = unit(sub(H, E)); const axis = unit(u.map((x, k) => x + v[k])); const h = unit(cross(u, v));
    const R = 0.085;
    const line = (t) => { const q = (t + 1) / 2; const P0 = E.map((x, k) => x - R * u[k]); const P2 = E.map((x, k) => x + R * v[k]); return { c: E.map((x, k) => (1 - q) ** 2 * P0[k] + 2 * q * (1 - q) * x + q * q * P2[k]), d: unit(u.map((x, k) => (1 - q) * x + q * v[k])) }; };
    const mine = ids.map((id, i) => i).filter((i) => { const w = base.W[ids[i]]; return ((w[side + 'UpperArm'] ?? 0) + (w[side + 'LowerArm'] ?? 0)) > 0.6 * sum(w, /./) && Math.hypot(...sub(P[i], E)) < 0.16; });
    const place = (i) => { const d = sub(P[i], E); const s0 = dot(d, axis); // 中心線のいちばん近い所
      let t = Math.max(-1.6, Math.min(1.6, s0 / (R * 0.95)));
      for (let k = 0; k < 6; k++) { const L = line(Math.max(-1, Math.min(1, t))); const over = t - Math.max(-1, Math.min(1, t)); const c = L.c.map((x, j) => x + L.d[j] * over * R); t += dot(sub(P[i], c), L.d) / R; }
      const tc = Math.max(-1, Math.min(1, t)); const L = line(tc); const c = L.c.map((x, j) => x + L.d[j] * (t - tc) * R); const n = cross(L.d, h); const o = sub(P[i], c); return { t, c, n, a: Math.atan2(dot(o, n), dot(o, h)), r: Math.hypot(dot(o, n), dot(o, h)) }; };
    const at = new Map(mine.map((i) => [i, place(i)]));
    // 両はしの断面：向きごとの半径を、なめらかな式（cos・sin の 2 次まで）で表す
    const basis = (a) => [1, Math.cos(a), Math.sin(a), Math.cos(2 * a), Math.sin(2 * a)];
    const fit = (lo, hi) => {
      const L = [...at.values()].filter((q) => q.t > lo && q.t < hi);
      const M = Array.from({ length: 5 }, () => Array(6).fill(0));
      for (const q of L) { const b = basis(q.a); for (let i = 0; i < 5; i++) { for (let j = 0; j < 5; j++) M[i][j] += b[i] * b[j]; M[i][5] += b[i] * q.r; } }
      for (let i = 0; i < 5; i++) { M[i][i] += 1e-6; for (let r = 0; r < 5; r++) if (r !== i) { const f = M[r][i] / M[i][i]; for (let j = i; j < 6; j++) M[r][j] -= f * M[i][j]; } }
      const k = M.map((row, i) => row[5] / row[i]); return { n: L.length, r: (a) => basis(a).reduce((t, b, i) => t + b * k[i], 0) };
    };
    const [lo, hi] = [fit(-1.35, -0.8), fit(0.8, 1.35)];
    console.log('  肘', side, lo.n, hi.n, '半径 mm', (lo.r(0) * 1e3).toFixed(1), (hi.r(0) * 1e3).toFixed(1));
    const ease = (x) => { const q = Math.min(1, Math.max(0, x)); return q * q * (3 - 2 * q); };
    for (const [i, q] of at) {
      const w = 1 - ease((Math.abs(q.t) - 0.75) / 0.5); if (!w) continue;
      const m = (q.t + 1) / 2; const k = Math.min(1, Math.max(0, m)); const r = lo.r(q.a) * (1 - k) + hi.r(q.a) * k;
      const to = q.c.map((x, j) => x + r * (Math.cos(q.a) * h[j] + Math.sin(q.a) * q.n[j]));
      P[i] = P[i].map((x, j) => x + (to[j] - x) * w);
    }
  }
  console.log(s.name, '体との間 mm', (min * 1e3).toFixed(1), (max * 1e3).toFixed(1));
  return { name: s.name, P, bones: BONES.map((b) => (s.bones[b] ?? s.bones.chest).map((v) => +v.toFixed(5))) };
});
const joints = new Uint8Array(N * 4); const weights = new Uint8Array(N * 4);
ids.forEach((v, i) => {
  const w = {};
  for (const [k, x] of Object.entries(base.W[v])) { const s = k.match(/^(left|right)/)?.[0]; const b = BONES.includes(k) ? k : s && /Thumb|Index|Middle|Ring|Little/.test(k) ? `${s}Hand` : 'head'; w[b] = (w[b] ?? 0) + x; }
  const top = Object.entries(w).sort((a, b) => b[1] - a[1]).slice(0, 4); const t = top.reduce((a, x) => a + x[1], 0); let left = 255;
  top.forEach(([b, x], k) => { joints[i * 4 + k] = BONES.indexOf(b); const q = Math.min(left, Math.round(x / t * 255)); weights[i * 4 + k] = q; left -= q; }); weights[i * 4] += left;
});
const SCALE = 16000;
let head = Buffer.from(JSON.stringify({ verts: N, index: tri.length, scale: SCALE, bones: BONES, shapes: shapes.map(({ name, bones }) => ({ name, bones })) }));
head = Buffer.concat([head, Buffer.alloc((4 - head.length % 4) % 4, 32)]);
const len = Buffer.alloc(4); len.writeUInt32LE(head.length);
const pos = shapes.map((s) => Buffer.from(Int16Array.from(s.P.flat(), (v) => Math.round(v * SCALE)).buffer));
const idx = Buffer.from(Uint16Array.from(tri).buffer);
fs.mkdirSync(path.dirname(out), { recursive: true });
fs.writeFileSync(out, Buffer.concat([len, head, Buffer.from(joints.buffer), Buffer.from(weights.buffer), ...pos, idx]));
console.log('頂点', N, '三角形', tri.length / 3, 'KB', fs.statSync(out).size >> 10);
