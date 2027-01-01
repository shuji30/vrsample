// ブラウザーの中で動く側：vrsample のコースから、アセットコルサ用の形・絵・配置点を作る（vrsample は読むだけ）
// 座標はサーキットの原点を 0 にする（x, z はそのまま、y は路面の低い所が 0）。+Y が上、左は n = (t.z, 0, -t.x)
import * as THREE from 'three';
import { CIRCUIT, CIRCUIT_LENGTH as L, CIRCUIT_ZONE as Z, circuitFrame, circuitElevation, circuitCurvature, createCircuit } from '/src/circuit.js';
import { createTrackside, circuitGroves } from '/src/trackside.js';
import { hillHeight, SEA_LEVEL } from '/src/hill.js';
import { nearRoad } from '/src/roaddata.js';

const O = CIRCUIT.origin.clone().setX(CIRCUIT.origin.x + CIRCUIT.shift);   // 横へずらした分を戻して、コースの真ん中を 0 にする
const START = CIRCUIT.startAt;
const RAMP = CIRCUIT.bridgeRamp;
const GROUND = -0.15;
const DECK = 14;                 // 橋の下を開ける範囲（交差から前後 m）
const PIT = { from: START - 90, full: START - 50, leave: START + 60, to: START + 100, out: 22.5, wall: 9.6 };
const PITS = 12;
const VERGE = 2;                 // 路肩の幅（路面の傾きをそのまま延ばす）
const DROP = 0.03;               // 逃げ場の下りの傾きの上限（FIA 付則 O 7.6）
const wrap = (s) => ((s % L) + L) % L;
const signed = (s) => { const u = wrap(s); return u > L / 2 ? u - L : u; };   // 橋の真ん中からの距離（符号つき）
const arc = (a, b) => { const d = Math.abs(wrap(a) - wrap(b)); return Math.min(d, L - d); };
const smooth = (t) => { const c = Math.min(1, Math.max(0, t)); return c * c * (3 - 2 * c); };
// 1m ごとの値を、なめらかな曲線でつなぐ（直線でつなぐと 1m ごとに角ができ、ハンドルが震える）
const cubic = (a, s) => { const u = wrap(s); const i = Math.floor(u); const f = u - i; const n = a.length; const [p0, p1, p2, p3] = [a[(i + n - 1) % n], a[i % n], a[(i + 1) % n], a[(i + 2) % n]]; return 0.5 * (2 * p1 + (p2 - p0) * f + (2 * p0 - 5 * p1 + 4 * p2 - p3) * f * f + (3 * p1 - p0 - 3 * p2 + p3) * f * f * f); };
const blur = (a, r, times = 3) => { let x = a; const n = a.length; for (let k = 0; k < times; k++) { const out = new Array(n); let sum = 0; for (let i = -r; i <= r; i++) sum += x[(i + n) % n]; for (let i = 0; i < n; i++) { out[i] = sum / (2 * r + 1); sum += x[(i + r + 1) % n] - x[(i - r + n) % n]; } x = out; } return x; };
const METERS = Array.from({ length: L }, (_, i) => i);
const LX = METERS.map((i) => circuitFrame(i).p.x - O.x); const LZ = METERS.map((i) => circuitFrame(i).p.z - O.z);
const KAPPA = METERS.map((i) => circuitCurvature(i, 8));   // 曲がり（左が +）

// ---- 最初のコーナー（FIA：半径 300m 未満で 45 度以上） ----
const FIRST = (() => { let a = START; while (Math.abs(KAPPA[wrap(a)]) < 1 / 300) a++; let b = a; let turn = 0; while (Math.abs(KAPPA[wrap(b)]) >= 1 / 300) turn += KAPPA[wrap(b++)]; return { from: a, to: b, turn: Math.abs(turn) * 180 / Math.PI }; })();
// ---- 幅：グリッドから最初のコーナーの出口までは 15m、ほかは 12m。変わり目は 20m につき 1m 以下 ----
const WIDE = { a: PIT.from - 105, b: PIT.from - 5, c: FIRST.to, d: FIRST.to + 100 };
const half = (s) => { const u = wrap(s); return 6 + 1.5 * smooth((u - WIDE.a) / (WIDE.b - WIDE.a)) * (1 - smooth((u - WIDE.c) / (WIDE.d - WIDE.c))); };

// ---- 坂：縦の曲がりを、始まりと終わりで徐々に付ける。くぼみと山の半径は 4:3（旧版の R = V²/K、K = 20 と 15。時速 250km） ----
const PROFILE = (() => { const H = CIRCUIT.bridgeHeight; const E = 40; const A = Math.round((RAMP - 20 + E * 4 / 3) / (7 / 3)); const step = 0.05; const n = Math.round(RAMP / step); const ramp = (x) => smooth(Math.min(1, x / E));
  const up = (x) => (x < A ? ramp(x) * ramp(A - x) : 0); const over = (x) => (x > A ? ramp(x - A) : 0); let su = 0; let so = 0; for (let i = 0; i < n; i++) { const x = (i + 0.5) * step; su += up(x); so += over(x); }
  const h = [0]; let v = 0; for (let i = 0; i < n; i++) { const x = (i + 0.5) * step; const k = up(x) / su - over(x) / so; h.push(h[i] + (v + k / 2) * step); v += k; } return { step, h: h.map((y) => (y * H) / h[n]) }; })();
function elev(s) { const x = (RAMP - Math.abs(signed(s))) / PROFILE.step; if (x <= 0) return 0; const i = Math.min(PROFILE.h.length - 2, Math.floor(x)); return PROFILE.h[i] + (PROFILE.h[i + 1] - PROFILE.h[i]) * (x - i); }
const walled = (s) => elev(s) > 0.3;
let dWall = 0; while (walled(dWall)) dWall += 0.25;

// ---- 横の傾き：直線は 2%、コーナーは内側へ最大 4.5%。左が高いと + ----
const BANK = (() => { const sig = KAPPA.map((k) => (Math.abs(k) > 1 / 700 ? -Math.sign(k) : 0)); const at0 = sig.findIndex((x) => x); const out = sig.slice();
  for (let i = at0; i < at0 + L;) { let j = i + 1; while (j < at0 + L && !sig[j % L]) j++; const a = sig[i % L]; const b = sig[j % L]; for (let q = i + 1; q < j; q++) out[q % L] = q - i < (j - i) / 2 ? a : b; i = j; }
  return blur(out.map((d, i) => d * (0.02 + 0.025 * Math.min(1, Math.abs(KAPPA[i]) * 80))), 20); })();
{ const wide = blur(BANK, 45); const own = BANK.slice(); for (let i = 0; i < L; i++) { const d = signed(i); const m = smooth((d + 420) / 90) * (1 - smooth((d + 60) / 60)); BANK[i] = own[i] + (wide[i] - own[i]) * m; } }   // 橋への上りでは、左右の傾きの切り替えを長い距離に分ける
{ const wide = blur(BANK, 32); const own = BANK.slice(); for (let i = 0; i < L; i++) { const d = i - FIRST.to; const m = smooth((d + 100) / 60) * (1 - smooth((d - 60) / 60)); BANK[i] = own[i] + (wide[i] - own[i]) * m; } }   // 最初のコーナーの出口：次の左コーナーへの傾きの切り替えで、車が浮き沈みしないように長くする
const bank = (s) => cubic(BANK, s);
/** コース上の位置 s、横 w（左が +）の、路面・路肩・逃げ場の高さ */
function hs(s, w) {
  const b = bank(s); const H = half(s); const c = elev(s) + H * Math.sqrt(b * b + 0.0002); const a = Math.abs(w); const k = Math.sign(w);
  if (w > H && wrap(s) > PIT.from && wrap(s) < PIT.to) return Math.max(0, (c + b * H) * (1 - (w - H) / (PIT.out - H)));   // ピットの側は、建物の前の平らな所まで、なだらかに
  if (a <= H + VERGE) return c + b * w;
  return Math.max(GROUND, c + b * k * (H + VERGE) - DROP * (a - H - VERGE));
}
const runEnd = (s, k) => { const H = half(s) + VERGE; return H + (hs(s, k * H) - GROUND + 0.04) / DROP; };   // 逃げ場の下りが、地面に着く横の位置

function at(s) {
  const e = 0.25; const x = cubic(LX, s), z = cubic(LZ, s); const dx = cubic(LX, s + e) - cubic(LX, s - e), dz = cubic(LZ, s + e) - cubic(LZ, s - e); const l = Math.hypot(dx, dz);
  return { x, y: hs(s, 0), z, t: new THREE.Vector3(dx / l, 0, dz / l), n: new THREE.Vector3(dz / l, 0, -dx / l) };
}
/** 路面に沿った点。y は路面からの高さ */
const side = (s, w, y = 0) => { const f = at(s); return [f.x + f.n.x * w, hs(s, w) + y, f.z + f.n.z * w]; };

// ---- コースのほかの区間との近さ ----
const line = Array.from({ length: Math.floor(L / 2) }, (_, i) => ({ s: i * 2, ...at(i * 2) }));
function nearest(x, z) {
  let b = null; let d = Infinity;
  for (const p of line) { const e = (p.x - x) ** 2 + (p.z - z) ** 2; if (e < d) { d = e; b = p; } }
  return { s: b.s, lateral: (x - b.x) * b.n.x + (z - b.z) * b.n.z, d: Math.sqrt(d) };
}
/** s の区間の物が、ほかの区間の路面や盛り土にかかっていないか */
function blocked(x, z, s, clear = 15.5) {
  for (const p of line) {
    if (arc(p.s, s) < 90) continue;
    const r = Math.abs(signed(p.s)) < dWall ? 7.7 : clear;
    if ((p.x - x) ** 2 + (p.z - z) ** 2 < r * r) return true;
  }
  return false;
}
// 立体交差の下を通る側の位置
let cross = 0; { let d = Infinity; for (const p of line) if (arc(p.s, 0) > 200 && Math.hypot(p.x - at(0).x, p.z - at(0).z) < d) { d = Math.hypot(p.x - at(0).x, p.z - at(0).z); cross = p.s; } }

const pitEdge = (s) => half(s) + (PIT.out - half(s)) * smooth((s - PIT.from) / (PIT.full - PIT.from)) * (1 - smooth((s - PIT.leave) / (PIT.to - PIT.leave)));
const inPit = (s) => s > PIT.from && s < PIT.to;
// ---- 速さの目安（逃げ場の深さに使う） ----
const SPEED = (() => { const v = KAPPA.map((k) => Math.min(70, Math.sqrt((1.4 * 9.81) / Math.max(1e-5, Math.abs(k))))); for (let q = 0; q < 2; q++) { for (let i = L - 1; i >= 0; i--) v[i] = Math.min(v[i], Math.sqrt(v[(i + 1) % L] ** 2 + 24)); for (let i = 0; i < L; i++) { const a = v[(i + L - 1) % L]; v[i] = Math.min(v[i], Math.sqrt(a * a + 2 * Math.max(0.4, 7.5 - a * 0.105))); } } return v; })();
// ---- 防護壁の横の位置：直線は中心から 16m。コーナーの外側は、路肩の外に 30〜50m の逃げ場（FIA の目安は 30〜100m） ----
const RAIL = [-1, 1].map((k) => { const want = new Array(L).fill(CIRCUIT.wall);
  for (let i = 0; i < L; i++) { if (KAPPA[i] * k > -1 / 250) continue; let v = 0; for (let q = 0; q < 160; q += 4) v = Math.max(v, SPEED[(i - q + L) % L]); const o = half(i) + VERGE + 31 + Math.max(0, Math.min(19, (v - 35) * 0.65)); for (let q = -14; q <= 50; q += 2) want[(i + q + L) % L] = Math.max(want[(i + q + L) % L], o); }
  for (let q = 0; q < 2; q++) { for (let i = 0; i < 2 * L; i++) want[i % L] = Math.max(want[i % L], want[(i + L - 1) % L] - 0.3); for (let i = 2 * L; i--;) want[i % L] = Math.max(want[i % L], want[(i + 1) % L] - 0.3); }
  const lim = want.map((o, i) => (KAPPA[i] * k > 1 / 400 ? Math.max(CIRCUIT.wall, Math.min(o, 0.55 / KAPPA[i] / k)) : o));   // 曲がりの内側では、曲がりの中心を越えない
  return blur(lim, 4, 2); });
function railAt(s, left) {
  const d = Math.abs(signed(s)); let o = Math.max(CIRCUIT.wall, cubic(RAIL[left ? 1 : 0], s)); if (left) o = Math.max(o, pitEdge(wrap(s)) + 0.5);
  return d < RAMP ? 7.5 + (o - 7.5) * smooth((d - dWall) / (RAMP - dWall)) : o;
}
/** vrsample が置いた物（中心から 16m の壁ぎわ）を、ここの壁ぎわと路面の高さへ移す量 */
function move(x, y, z) {
  const q = nearest(x, z); let s = q.s; let f = at(s); for (let i = 0; i < 3; i++) { s += (x - f.x) * f.t.x + (z - f.z) * f.t.z; f = at(s); } const lat = (x - f.x) * f.n.x + (z - f.z) * f.n.z; const k = Math.sign(lat) || 1;
  const to = Math.abs(lat) > 12 ? k * (railAt(s, k > 0) - (CIRCUIT.wall - Math.abs(lat))) : lat; const p = side(s, to);
  return { s: wrap(s), to, d: [p[0] - x, p[1], p[2] - z], bad: blocked(p[0], p[2], s, Math.abs(to) > 12 ? 15 : 12) || (k > 0 && wrap(s) > PIT.from - 8 && wrap(s) < PIT.to + 8) };
}

// ---- 部品 ----
const meshes = [];
const MAXV = 60000;
function emit(name, mat, pos, nor, uv, idx, opt = {}) {
  if (idx.length) meshes.push({ name, mat, pos, nor, uv, idx, ...opt });
}
function normals(pos, idx) {
  const n = new Array(pos.length).fill(0);
  for (let i = 0; i < idx.length; i += 3) {
    const [a, b, c] = [idx[i] * 3, idx[i + 1] * 3, idx[i + 2] * 3];
    const u = [0, 1, 2].map((k) => pos[b + k] - pos[a + k]); const v = [0, 1, 2].map((k) => pos[c + k] - pos[a + k]);
    const x = [u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]];
    for (const q of [a, b, c]) for (let k = 0; k < 3; k++) n[q + k] += x[k];
  }
  for (let i = 0; i < n.length; i += 3) { const l = Math.hypot(n[i], n[i + 1], n[i + 2]) || 1; n[i] /= l; n[i + 1] /= l; n[i + 2] /= l; }
  return n;
}
/** 行（横に並ぶ点 [x,y,z,u,v]）を順につないだ帯。null の行で切る。both で裏も作る。約 300 行ごとに分ける */
function strip(name, mat, rows, { both = false, ...opt } = {}) {
  let part = 0;
  const flush = (run) => {
    if (run.length < 2) return;
    const c = run[0].length;
    const pos = run.flat().flatMap((p) => [p[0], p[1], p[2]]);
    const uv = run.flat().flatMap((p) => [p[3], p[4]]);
    const idx = [];
    for (let r = 0; r + 1 < run.length; r++) for (let k = 0; k + 1 < c; k++) { const a = r * c + k; const b = a + c; idx.push(a, b, a + 1, a + 1, b, b + 1); }
    const nor = normals(pos, idx);
    const N = 300;
    for (let r0 = 0; r0 + 1 < run.length; r0 += N) {
      const r1 = Math.min(run.length - 1, r0 + N);
      const cut = (a, n) => a.slice(r0 * c * n, (r1 + 1) * c * n);
      const p = cut(pos, 3); const n = cut(nor, 3); const u = cut(uv, 2); const ix = idx.slice(0, (r1 - r0) * (c - 1) * 6);
      if (both) { const m = p.length / 3; const back = []; for (let i = 0; i < ix.length; i += 3) back.push(ix[i] + m, ix[i + 2] + m, ix[i + 1] + m); emit(`${name}_${part++}`, mat, [...p, ...p], [...n, ...n.map((q) => -q)], [...u, ...u], [...ix, ...back], opt); }
      else emit(`${name}_${part++}`, mat, p, n, u, ix, opt);
    }
  };
  let run = [];
  for (const r of rows) { if (r) run.push(r); else { flush(run); run = []; } }
  flush(run);
}
const ROWS = Math.round(L / 1.25);
// 板の継ぎ目の角が 0.01mm 以下になるように、傾きの変わる所ほど細かく分ける（1.25m ごと、いちばん細かくて 25cm）。角が大きいと、毎秒 45 回ほどの震えになってハンドルがゴリゴリする
const stations = Array.from({ length: ROWS }, (_, i) => { const d = L / ROWS; const a = i * d; let k = 0; for (const u of [a, a + d / 2, a + d]) { const H = half(u); for (const w of [-H, 0, H]) k = Math.max(k, Math.abs(hs(u - d, w) + hs(u + d, w) - 2 * hs(u, w)) / d / d); k = Math.max(k, Math.abs(cubic(KAPPA, u) * bank(u)), Math.abs(bank(u + 1) - bank(u - 1)) * 3); }   /* 3 つ目：傾きが変わる所は板がねじれる */ const n = Math.abs(signed(a)) < RAMP + 130 ? 5 : Math.max(1, Math.min(5, Math.ceil(d / Math.sqrt(6.4e-5 / Math.max(k, 1e-9))))); return Array.from({ length: n }, (__, j) => a + (d * j) / n); }).flat().concat(L);
/** コースに沿った帯。bands(s, f) → [[横, 高さ（路面から）, u], …] か null。v は s に vk を掛ける */
const along = (name, mat, bands, { vk = 0.25, list = stations, ...opt } = {}) => strip(name, mat, list.map((s) => {
  const b = bands(wrap(s), s); if (!b) return null;
  return b.map(([w, y, u]) => [...side(s, w, y), u, s * vk]);
}), opt);
const range = (a, b, d) => { const n = Math.max(1, Math.round((b - a) / d)); return Array.from({ length: n + 1 }, (_, i) => a + ((b - a) * i) / n); };

// ---- 絵 ----
const textures = {};
function tex(name, w, h, draw) { const c = document.createElement('canvas'); c.width = w; c.height = h; const g = c.getContext('2d', { willReadFrequently: true }); draw(g, c); textures[name] = { w, h, g }; return name; }
function copyTex(name, src, w, h) { return tex(name, w, h, (g) => g.drawImage(src, 0, 0, w, h)); }
const PALETTE = new Map();
const colorUV = (hex) => { if (!PALETTE.has(hex)) PALETTE.set(hex, PALETTE.size); const i = PALETTE.get(hex); return [((i % 16) + 0.5) / 16, (Math.floor(i / 16) + 0.5) / 16]; };
let seed = 7; const rnd = () => { seed = (seed * 16807) % 2147483647; return seed / 2147483647; };

// ---- three.js の部品を取り込む ----
function bake(name, mat, geometry, matrices, { colors = null, both = false, up = false, uvOf = null, quads = null, yOff = 0, yFix = null, ...opt } = {}) {
  const P = geometry.attributes.position; const Nn = geometry.attributes.normal; const U = geometry.attributes.uv;
  const ix = geometry.index ? [...geometry.index.array] : Array.from({ length: P.count }, (_, i) => i);
  let pos = []; let nor = []; let uv = []; let idx = []; let part = 0;
  const flush = () => { emit(`${name}_${part++}`, mat, pos, nor, uv, idx, opt); pos = []; nor = []; uv = []; idx = []; };
  const v = new THREE.Vector3(); const n = new THREE.Vector3(); const nm = new THREE.Matrix3();
  matrices.forEach((m, mi) => {
    if (pos.length / 3 + P.count * (both ? 2 : 1) > MAXV) flush();
    nm.getNormalMatrix(m);
    const base = pos.length / 3;
    for (let f = 0; f < (both ? 2 : 1); f++) for (let i = 0; i < P.count; i++) {
      v.fromBufferAttribute(P, i).applyMatrix4(m); n.fromBufferAttribute(Nn, i).applyMatrix3(nm).normalize().multiplyScalar(f ? -1 : 1);
      pos.push(v.x - O.x, v.y - O.y + yOff + (yFix ? yFix(v.x - O.x, v.y - O.y, v.z - O.z) : 0), v.z - O.z); nor.push(n.x, n.y, n.z);
      uv.push(...(uvOf ? uvOf(i, mi) : colors ? colorUV(colors[mi]) : [U.getX(i), 1 - U.getY(i)]));
    }
    for (let i = 0; i < ix.length; i += 3) {
      let [a, b, c] = [ix[i], ix[i + 1], ix[i + 2]];
      if (quads && !quads(Math.floor(a / 4))) continue;
      const q = (k) => new THREE.Vector3(...pos.slice((base + k) * 3, (base + k) * 3 + 3));
      const face = q(b).sub(q(a)).cross(q(c).sub(q(a)));
      const want = new THREE.Vector3(...nor.slice((base + a) * 3, (base + a) * 3 + 3));
      if (face.dot(want) < 0) [b, c] = [c, b];
      idx.push(base + a, base + b, base + c);
      if (both) idx.push(base + P.count + a, base + P.count + c, base + P.count + b);
    }
  });
  flush();
}

// ---- 平らな箱 ----
const boxGeo = new THREE.BoxGeometry(1, 1, 1);
const world = (x, y, z) => [x + O.x, y + O.y, z + O.z];
const boxAt = (p, yaw, sx, sy, sz) => new THREE.Matrix4().compose(new THREE.Vector3(...world(...p)), new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), yaw), new THREE.Vector3(sx, sy, sz));
const yawAt = (s) => { const f = at(s); return Math.atan2(f.t.x, f.t.z); };

export async function build() {
  const report = { length: L, cross };
  const circuit = createCircuit(); circuit.group.updateMatrixWorld(true);
  const dress = createTrackside({ quality: 1 }).group; dress.updateMatrixWorld(true);

  // 絵
  let asphalt = null; circuit.group.traverse((o) => { if (o.name === 'circuitRoad') asphalt = o.material.map.image; });
  copyTex('asphalt', asphalt, 512, 512);
  tex('line', 16, 16, (g) => { g.fillStyle = '#e6e6e0'; g.fillRect(0, 0, 16, 16); });
  tex('pitroad', 256, 256, (g, c) => { g.drawImage(asphalt, 0, 0, 256, 256); g.fillStyle = 'rgba(150,150,150,.22)'; g.fillRect(0, 0, 256, 256); });
  tex('curb', 64, 128, (g) => { g.fillStyle = '#c8322b'; g.fillRect(0, 0, 64, 64); g.fillStyle = '#ecece6'; g.fillRect(0, 64, 64, 64); });
  tex('grass', 1024, 1024, (g, c) => {
    g.fillStyle = '#4b6a30'; g.fillRect(0, 0, 1024, 1024);
    for (let i = 0; i < 160; i++) { const x = rnd() * 1024, y = rnd() * 1024, r = 60 + rnd() * 140; for (const ox of [-1024, 0, 1024]) for (const oy of [-1024, 0, 1024]) { const q = g.createRadialGradient(x + ox, y + oy, 0, x + ox, y + oy, r); const k = i % 2 ? '96,120,58' : '52,84,36'; q.addColorStop(0, `rgba(${k},.22)`); q.addColorStop(1, `rgba(${k},0)`); g.fillStyle = q; g.fillRect(x + ox - r, y + oy - r, r * 2, r * 2); } }
    for (let i = 0; i < 90000; i++) { const k = rnd(); g.fillStyle = `rgba(${50 + k * 80},${80 + k * 80},${30 + k * 45},.38)`; g.fillRect(rnd() * 1024, rnd() * 1024, 1.5, 2 + rnd() * 4); }
  });
  tex('concrete', 256, 256, (g) => { g.fillStyle = '#aaa69e'; g.fillRect(0, 0, 256, 256); for (let i = 0; i < 9000; i++) { const k = 120 + rnd() * 90; g.fillStyle = `rgba(${k},${k},${k - 6},.2)`; g.fillRect(rnd() * 256, rnd() * 256, 2, 2); } g.fillStyle = 'rgba(60,60,60,.35)'; g.fillRect(0, 0, 256, 2); g.fillRect(0, 0, 2, 256); });
  tex('rail', 128, 128, (g) => { const q = g.createLinearGradient(0, 0, 0, 128); [[0, '#d5d8dc'], [0.16, '#8f959c'], [0.3, '#dfe2e6'], [0.34, '#50545a'], [0.38, '#d5d8dc'], [0.52, '#8f959c'], [0.64, '#dfe2e6'], [0.68, '#50545a'], [0.72, '#c5c9ce'], [0.88, '#858b92'], [1, '#70757b']].forEach(([p, c]) => q.addColorStop(p, c)); g.fillStyle = q; g.fillRect(0, 0, 128, 128); g.fillStyle = '#6a6f75'; g.fillRect(0, 0, 5, 128); });
  tex('marks', 64, 16, (g) => { const d = g.createImageData(64, 16); for (let i = 0; i < 64 * 16; i++) d.data.set([13, 13, 15, Math.round(((i % 64) / 63) * 255)], i * 4); g.putImageData(d, 0, 0); });
  tex('sea', 256, 256, (g) => { g.fillStyle = '#2b5f78'; g.fillRect(0, 0, 256, 256); for (let i = 0; i < 2500; i++) { g.fillStyle = `rgba(${70 + rnd() * 60},${130 + rnd() * 60},${150 + rnd() * 60},.14)`; g.fillRect(rnd() * 256, rnd() * 256, 6 + rnd() * 16, 1.5); } });
  tex('tree', 1024, 512, (g) => {   // 左：広葉樹、右：針葉樹
    g.fillStyle = '#4a3826'; g.fillRect(246, 330, 20, 182); g.fillRect(760, 420, 16, 92);
    for (let i = 0; i < 2600; i++) { const a = rnd() * 6.28, r = Math.sqrt(rnd()); const x = 256 + Math.cos(a) * r * 205, y = 205 + Math.sin(a) * r * 185; const l = 0.5 + 0.5 * ((256 - x) / 420 + (230 - y) / 380) + rnd() * 0.3; g.fillStyle = `rgb(${40 + l * 50},${68 + l * 62},${28 + l * 28})`; g.beginPath(); g.ellipse(x, y, 7 + rnd() * 9, 5 + rnd() * 6, rnd() * 3, 0, 6.3); g.fill(); }
    for (let i = 0; i < 2800; i++) { const t = Math.sqrt(rnd()); const y = 14 + t * 440; const half = (8 + t * 165) * (0.72 + 0.28 * ((t * 7) % 1)); const x = 768 + (rnd() * 2 - 1) * half; const l = rnd() * 0.6 + (768 - x) / 700 + 0.2; g.fillStyle = `rgb(${26 + l * 40},${52 + l * 52},${30 + l * 26})`; g.beginPath(); g.ellipse(x, y, 9 + rnd() * 7, 4 + rnd() * 3, (x - 768) / 260, 0, 6.3); g.fill(); }
  });

  // --- 路面：線も同じ面に作り分ける（重ねないので、ちらつかない） ---
  const uv = (w) => w * 0.25;
  const flat = (ws, y = 0) => ws.map((w) => [w, y, uv(w)]);
  along('1ROAD_main', 'asphalt', (s) => { const h = half(s) - 0.55; return flat(Array.from({ length: 13 }, (_, i) => (h * (i - 6)) / 6)); });
  const kerbRows = range(0, L, 0.5);
  for (const k of [-1, 1]) {
    const o = (a) => (k > 0 ? a : a.slice().reverse().map((x) => -x));
    along(`1ROAD_line${k > 0 ? 'L' : 'R'}`, 'line', (s) => { const h = half(s); return flat(o([h - 0.55, h - 0.3])); });
    along(`1ROAD_edge${k > 0 ? 'L' : 'R'}`, 'asphalt', (s) => { const h = half(s); return flat(o([h - 0.3, h])); });
    // 路肩：ふだんは芝へなだらかに下げる。盛り土の上は平らな舗装
    along(`1GRASS_verge${k > 0 ? 'L' : 'R'}`, 'grass', (s) => {
      if (walled(s) || (k > 0 && inPit(s))) return null;
      const W = half(s); const e = runEnd(s, k); const a = [[W, 0], [W + VERGE, 0], [e, GROUND - 0.04 - hs(s, k * e)]];   // 路肩は路面の傾きのまま、その外は 3% 以下で地面へ
      const b = a.map(([w, y]) => [k * w, y, k * w / 6]); return k > 0 ? b : b.reverse();
    }, { vk: 1 / 6 });
    // 縁石：曲がっている所の両側。山なりで、乗り上げられる
    const bendy = (s) => Math.abs(circuitCurvature(s, 10)) > 1 / 230 && !walled(s) && !(k > 0 && inPit(s));
    // 端は 4m かけて、芝の下から立ち上げる（いきなり 5cm の高さで始まると、乗った時に突き上げる）
    const rise = (s) => { let d = 0; while (d < 4 && bendy(wrap(s - d)) && bendy(wrap(s + d))) d += 0.25; return smooth(d / 4); };
    along(`1KERB_${k > 0 ? 'L' : 'R'}`, 'curb', (s) => { if (!bendy(s)) return null; const r = rise(s); const W = half(s); const b = [[W, 0.002, -0.002, 0.02], [W + 0.35, 0.035, -0.03, 0.3], [W + 0.85, 0.05, -0.05, 0.7], [W + 1.2, -0.06, -0.08, 0.98]].map(([w, y, low, u]) => [k * w, low + (y - low) * r, u]); return k > 0 ? b : b.reverse(); }, { vk: 0.5, list: kerbRows });
  }
  const bridge = stations.map((s) => signed(s)).filter((s) => Math.abs(s) < dWall + 3).sort((a, b) => a - b).filter((s, i, a) => !i || s - a[i - 1] > 1e-6);   // 路肩の芝と重なるまで延ばす（短いと、つなぎ目に穴があく）
  for (const k of [-1, 1]) along(`1ROAD_deck${k > 0 ? 'L' : 'R'}`, 'concrete', (s) => flat(k > 0 ? [half(s), 7.5] : [-7.5, -half(s)]), { list: bridge });

  // --- ピット（元のコースには建物だけなので、建物の前に作り足す） ---
  const pitS = [PIT.from, ...stations.filter((s) => s > PIT.from + 1e-6 && s < PIT.to - 1e-6), PIT.to];
  along('1ROAD_apron', 'pitroad', (s) => { const W = half(s); const e = Math.max(W + 0.01, Math.min(pitEdge(s), 10)); return flat([W, (W + e) / 2, e]); }, { list: pitS });
  along('1PITLANE', 'pitroad', (s) => { const e = pitEdge(s); return e > 10.02 ? flat([10, 10 + (e - 10) / 3, 10 + (2 * (e - 10)) / 3, e]) : null; }, { list: pitS });
  along('1GRASS_pit', 'grass', (s) => { const e = pitEdge(s); const q = e + 3 + Math.max(0, hs(s, e)) / DROP; return [[e, 0, e / 6], [q, GROUND - 0.04 - hs(s, q), q / 6]]; }, { list: pitS, vk: 1 / 6 });

  // --- 壁（見た目と当たり判定を兼ねる） ---
  const wall = (name, mat, list, w, y0, y1, opt = {}) => strip(name, mat, list.map((s) => {
    const lat = w(s); if (lat === null) return null; const [x, e, z] = side(s, lat);   /* e：壁の足もとの高さ */
    return [[x, y0(s, e), z, s / 4, 1], [x, y1(s, e), z, s / 4, 0]];
  }), { both: true, ...opt });
  const loop = range(0, L, 2);
  let skipped = 0;
  for (const k of [-1, 1]) {
    const nm = k > 0 ? 'L' : 'R';
    wall(`1WALL_rail${nm}`, 'rail', loop, (s) => {
      const d = Math.abs(signed(s)); if (d < dWall - 1.9) return null;
      const w = k * railAt(s, k > 0); const [x, , z] = side(s, w); if (d >= dWall && blocked(x, z, s)) { skipped++; return null; } return w;
    }, () => GROUND - 0.1, (s, e) => e + 0.85);
    // 橋と盛り土の側面
    wall(`1WALL_bankA${nm}`, 'concrete', range(-dWall, -DECK, 2), () => k * 7.5, () => GROUND - 0.1, (s, e) => e + 0.95);
    wall(`1WALL_bankB${nm}`, 'concrete', range(DECK, dWall, 2), () => k * 7.5, () => GROUND - 0.1, (s, e) => e + 0.95);
    wall(`1WALL_deck${nm}`, 'concrete', range(-DECK, DECK, 2), () => k * 7.5, (s, e) => e - 0.6, (s, e) => e + 0.95);
    // 橋台（盛り土の端の、下の道に向いた壁）
    strip(`1WALL_abut${nm}`, 'concrete', range(-7.5, 7.5, 2.5).map((w) => { const [x, y, z] = side(k * DECK, w); return [[x, GROUND - 0.1, z, w / 4, 1], [x, y - 0.02, z, w / 4, 0]]; }), { both: true });
  }
  strip('bridge_under', 'concrete', range(-DECK, DECK, 2).map((s) => [[...side(s, 7.5, -0.6), 7.5 / 4, s / 4], [...side(s, -7.5, -0.6), -7.5 / 4, s / 4]]));
  wall('1WALL_pitwall', 'line', range(PIT.full, PIT.leave, 2), () => PIT.wall, () => GROUND, (s, e) => e + 1.0);
  report.railSkipped = skipped;

  // --- 地面（走れる範囲）と、まわりの地形・海 ---
  const gx = range(Z.minX - O.x, Z.maxX - O.x, 20); const gz = range(Z.minZ - O.z, Z.maxZ - O.z, 20);
  for (let c = 0; c * 15 < gz.length - 1; c++) strip(`1GRASS_ground${c}`, 'grass', gx.map((x) => gz.slice(c * 15, c * 15 + 16).reverse().map((z) => [x, GROUND, z, x / 6, z / 6])).map((r) => r), {});
  const grow = (a, far) => { const out = [...a]; let d = 20; while (out[0] > a[0] - far) { out.unshift(out[0] - d); d = Math.min(60, d * 1.12); } d = 20; while (out[out.length - 1] < a[a.length - 1] + far) { out.push(out[out.length - 1] + d); d = Math.min(60, d * 1.12); } return out; };
  const tx = grow(gx, 900); const tz = grow(gz, 900);
  { const pos = []; const uvv = []; const idx = []; const h = (x, z) => Math.max(-30, hillHeight(x + O.x, z + O.z) - O.y) + GROUND;
    const on = (x, z) => x >= gx[0] - 0.01 && x <= gx[gx.length - 1] + 0.01 && z >= gz[0] - 0.01 && z <= gz[gz.length - 1] + 0.01;
    for (const x of tx) for (const z of tz) { pos.push(x, on(x, z) ? GROUND : h(x, z), z); uvv.push(x / 6, z / 6); }
    for (let i = 0; i + 1 < tx.length; i++) for (let j = 0; j + 1 < tz.length; j++) { if (on(tx[i], tz[j]) && on(tx[i + 1], tz[j + 1])) continue; const a = i * tz.length + j; const b = a + tz.length; idx.push(a, a + 1, b, b, a + 1, b + 1); }
    emit('terrain', 'grass', pos, normals(pos, idx), uvv, idx); report.terrainTop = Math.max(...pos.filter((_, i) => i % 3 === 1)); }
  { const R = range(-6000, 6000, 600); const y = SEA_LEVEL - O.y; strip('sea', 'sea', R.map((x) => R.slice().reverse().map((z) => [x, y, z, x / 30, z / 30]))); }

  // --- スタートの線とグリッド（12 台） ---
  const mark = 0.014; const W = half(START);
  tex('checker', 256, 64, (g) => { for (let i = 0; i < 16; i++) for (let j = 0; j < 4; j++) { g.fillStyle = (i + j) % 2 ? '#111' : '#eee'; g.fillRect(i * 16, j * 16, 16, 16); } });
  strip('startline', 'checker', [START - 0.8, START + 0.8].map((s, i) => [-W, W].map((w, j) => [...side(s, w, mark), j, i])), { lod: 600 });
  const dummies = []; const dummy = (name, s, w, y) => { const f = at(s); dummies.push({ name, pos: side(s, w, y), t: [f.t.x, f.t.z] }); };
  for (let i = 0; i < PITS; i++) {
    const left = i % 2 === 0; const front = START - CIRCUIT.grid - i * 6;   /* 1 台につき 6m（FIA 付則 O 7.7） */ const w = left ? 3.6 : -3.6;
    strip(`grid_${i}`, 'line', [front - 0.12, front + 0.12].map((s, r) => [w - 1.2, w + 1.2].map((q, j) => [...side(s, q, mark), j, r])), { lod: 300 });
    dummy(`AC_START_${i}`, front - 2.6, w, 0.3);
    const ps = START - 46 + i * 7; dummy(`AC_PIT_${i}`, ps, 19, 0.3);
    strip(`pitbox_${i}`, 'line', [17, 22].map((q, r) => [ps + 3.44, ps + 3.56].map((s, j) => [...side(s, q, mark), j, r]).reverse()), { both: true, lod: 200 });
  }
  dummy('AC_HOTLAP_START_0', START - 300, 0, 0.3);
  const gate = (i, s, l, r) => { dummy(`AC_TIME_${i}_L`, s, l, 0.5); dummy(`AC_TIME_${i}_R`, s, -r, 0.5); };
  gate(0, START, 22.8, 14);
  const clear = (s) => { let q = s; while (arc(q, cross) < 80) q += 10; return wrap(q); };
  report.sectors = [clear(START + L / 3), clear(START + (2 * L) / 3)]; report.sectors.forEach((s, i) => gate(i + 1, s, 15.5, 15.5));

  // --- 元のコースの建物（スタンド・ピット・信号の門） ---
  const fx = at(START);
  const builds = new Map();
  circuit.group.traverse((o) => {
    if (!o.isMesh || o.isInstancedMesh || o.parent === circuit.group) return;
    if (o.geometry.type === 'PlaneGeometry' && !o.material.map) return;   // グリッドの線
    if (o.geometry.type === 'PlaneGeometry' && o.rotation.x !== 0) return;   // スタートの線
    if (o.geometry.type === 'PlaneGeometry') { copyTex('sign', o.material.map.image, 512, 128); bake('pitsign', 'sign', o.geometry, [o.matrixWorld], {}); return; }
    const m = o.matrixWorld.clone(); const c = o.material.color.getHex();
    const g = o.geometry.parameters;
    if (o.geometry.type === 'BoxGeometry' && g.width === 0.4 && g.height === 7) { const off = Math.sign(o.position.x) * 2.6; const p = new THREE.Vector3(off, 0, 0).applyQuaternion(o.getWorldQuaternion(new THREE.Quaternion())); m.premultiply(new THREE.Matrix4().makeTranslation(p)); }   // 門の柱を路面から離す
    if (o.geometry.type === 'BoxGeometry' && Math.abs(g.width - (CIRCUIT.width + 2.4)) < 0.01) m.multiply(new THREE.Matrix4().makeScale(1.4, 1, 1));
    const key = o.geometry.type === 'CircleGeometry' ? 'lamp' : 'building';
    bake(`${key}_${builds.size}`, 'palette', o.geometry, [m], { colors: [o.geometry.type === 'CircleGeometry' ? 0x5a1414 : c] }); builds.set(o, 1);
  });
  bake('1WALL_post', 'palette', boxGeo, [boxAt(side(START, -9.6, 1 - hs(START, -9.6)), yawAt(START), 0.44, 2, 0.44)], { colors: [0xb8b4ac] });
  report.buildings = builds.size;

  // --- 沿道の飾り ---
  const dropped = { boards: 0, tires: 0 };
  dress.traverse((o) => {
    if (!o.isMesh) return;
    const mats = []; const cols = [];
    if (o.isInstancedMesh) { const m = new THREE.Matrix4(); const c = new THREE.Color(); for (let i = 0; i < o.count; i++) { o.getMatrixAt(i, m); const e = m.elements; if (o.name === 'trackside:tires') { const q = move(e[12] - O.x, 0, e[14] - O.z); if (q.bad) { dropped.tires++; continue; } e[12] += q.d[0]; e[13] += q.d[1]; e[14] += q.d[2]; } mats.push(m.clone()); o.getColorAt(i, c); cols.push(c.getHex()); } }
    if (o.name === 'trackside:tires') { bake('tires', 'palette', o.geometry, mats, { colors: cols }); report.tires = mats.length; }
    else if (o.name.startsWith('trackside:crowd')) bake(o.name.replace(':', '_'), 'palette', o.geometry, mats, { colors: cols, lod: 400 });
    else if (o.name === 'trackside:boards' || o.name === 'trackside:distance') {
      const key = o.name.slice(10); copyTex(key, o.material.map.image, key === 'boards' ? 512 : 128, key === 'boards' ? 768 : 384); const g = o.geometry.clone(); const p = g.attributes.position;   // 1 枚ずつ、新しい壁ぎわへ
      const keep = Array.from({ length: p.count / 4 }, (_, q) => { const v = [0, 1, 2, 3].map((i) => q * 4 + i); const mid = [0, 2].map((c) => v.reduce((a, i) => a + p.array[i * 3 + c], 0) / 4); const r = move(mid[0] - O.x, 0, mid[1] - O.z); for (const i of v) p.setXYZ(i, p.getX(i) + r.d[0], p.getY(i) + r.d[1], p.getZ(i) + r.d[2]); if (r.bad) dropped.boards++; return !r.bad; });
      if (key === 'boards') {   // レールは逃げ場に合わせて道に対して斜めに走り、曲がってもいる。看板は 4 つに折って、レールの内側 15cm に沿わせる
        const P = [], N = [], U = [], I = []; const src = o.geometry.attributes; const v3 = (at0, i) => [at0.getX(i), at0.getY(i), at0.getZ(i)];
        for (let q = 0; q < keep.length; q++) {
          if (!keep[q]) continue;
          const a = v3(src.position, q * 4), b = v3(src.position, q * 4 + 1), n0 = v3(src.normal, q * 4); const h = src.position.getY(q * 4 + 3) - a[1]; const r = move((a[0] + b[0]) / 2 - O.x, 0, (a[2] + b[2]) / 2 - O.z); const k = Math.sign(r.to); const w = Math.hypot(b[0] - a[0], b[2] - a[2]);
          const R = (s) => side(s, k * (railAt(s, k > 0) - 0.15)); const f = at(r.s); const dir = Math.sign((b[0] - a[0]) * f.t.x + (b[2] - a[2]) * f.t.z);
          const go = (len) => { let s = r.s; let c = R(s); const g = Math.sign(len); for (let left = Math.abs(len); left > 1e-6;) { const e = Math.min(0.1, left); const m = R(s + g * e); const l = Math.hypot(m[0] - c[0], m[2] - c[2]); s += (g * e * e) / l; c = R(s); left -= e; } return { s, c }; };
          const pts = [0, 0.25, 0.5, 0.75, 1].map((u) => go(dir * (u - 0.5) * w));
          if (pts.some(({ s, c }) => Math.abs(signed(s)) < dWall || blocked(c[0], c[2], s))) { dropped.boards++; continue; }   // レールの無い所には置かない
          for (let j = 0; j < 4; j++) {
            const c = pts[j].c, e = pts[j + 1].c; const base = P.length / 3; let nx = -(e[2] - c[2]), nz = e[0] - c[0]; const l = Math.hypot(nx, nz) * (nx * n0[0] + nz * n0[2] < 0 ? -1 : 1); nx /= l; nz /= l;
            for (const [x, up, i, u] of [[c, 0, 0, j / 4], [e, 0, 0, (j + 1) / 4], [e, h, 2, (j + 1) / 4], [c, h, 2, j / 4]]) { P.push(x[0] + O.x, x[1] + O.y + up, x[2] + O.z); N.push(nx, 0, nz); U.push(u, src.uv.getY(q * 4 + i)); }
            I.push(base, base + 1, base + 2, base, base + 2, base + 3);
          }
        }
        const fit = new THREE.BufferGeometry(); fit.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); fit.setAttribute('normal', new THREE.Float32BufferAttribute(N, 3)); fit.setAttribute('uv', new THREE.Float32BufferAttribute(U, 2)); fit.setIndex(I); report.boards = P.length / 48;
        bake(key, key, fit, [o.matrixWorld], { both: true });
      } else bake(key, key, g, [o.matrixWorld], { both: true, quads: (q) => keep[q] });
    }
  });
  Object.assign(report, { dropped });

  // --- 木立（板を十字に組む） ---
  const groves = circuitGroves({ height: hillHeight, avoid: (x, z) => nearRoad(x, z, 12) }).map(([x, y, z, ...r]) => { const q = nearest(x - O.x, z - O.z); const f = at(q.s); const k = Math.sign(q.lateral) || 1; const g = railAt(q.s, k > 0) - CIRCUIT.wall; return [x + f.n.x * k * g, y, z + f.n.z * k * g, ...r]; })   // 逃げ場の外へ出す
    .filter(([x, , z]) => { const q = nearest(x - O.x, z - O.z); return Math.abs(q.lateral) > railAt(q.s, q.lateral > 0) + 4 && x > Z.minX && x < Z.maxX && z > Z.minZ && z < Z.maxZ && !(q.s > START - 130 && q.s < START + 130 && Math.abs(q.lateral) < 46); });
  { let pos = []; let nor = []; let uvv = []; let idx = []; let part = 0;
    groves.forEach(([x, y, z, h, broad], i) => { const a0 = rnd() * 3; const w = h * (broad ? 0.42 : 0.34); const u0 = broad ? 0.004 : 0.504; const u1 = broad ? 0.496 : 0.996; const gy = y - O.y + GROUND - 0.1;
      for (const a of [a0, a0 + Math.PI / 2]) for (const f of [1, -1]) { const b = pos.length / 3; const dx = Math.cos(a) * w, dz = Math.sin(a) * w; for (const [p, q] of [[-1, 0], [1, 0], [1, 1], [-1, 1]]) { pos.push(x - O.x + dx * p, gy + q * h, z - O.z + dz * p); nor.push(0, 1, 0); uvv.push(p < 0 ? u0 : u1, 1 - q); } idx.push(...(f > 0 ? [b, b + 1, b + 2, b, b + 2, b + 3] : [b, b + 2, b + 1, b, b + 3, b + 2])); }
      if (i % 120 === 119) { emit(`trees_${part++}`, 'tree', pos, nor, uvv, idx, { cast: true }); pos = []; nor = []; uvv = []; idx = []; } });
    emit(`trees_${part}`, 'tree', pos, nor, uvv, idx); report.trees = groves.length; }

  tex('palette', 256, 256, (g) => { for (const [hex, i] of PALETTE) { g.fillStyle = `#${hex.toString(16).padStart(6, '0')}`; g.fillRect((i % 16) * 16, Math.floor(i / 16) * 16, 16, 16); } }); report.colors = PALETTE.size;

  // --- AI の走るライン ---
  const makeLine = (pts, closed) => pts.map((p, i) => { const n = pts.length; const a = closed ? pts[(i + n - 1) % n] : pts[Math.max(0, i - 1)]; const b = closed ? pts[(i + 1) % n] : pts[Math.min(n - 1, i + 1)]; const d = Math.hypot(b.p[0] - a.p[0], b.p[2] - a.p[2]) || 1; return { ...p, fwd: [(b.p[0] - a.p[0]) / d, (b.p[1] - a.p[1]) / d, (b.p[2] - a.p[2]) / d] }; });
  const M = Math.round(L / 1.5);
  const ideal = (() => { let lat = null; for (const gap of [24, 12, 6, 3]) { const n = Math.round(L / gap); const f = Array.from({ length: n }, (_, i) => at((i * L) / n)); const lim = f.map((_, i) => half((i * L) / n) - 1.5); const prev = lat; const w = Float64Array.from({ length: n }, (_, i) => { if (!prev) return 0; const u = (i * prev.length) / n; const j = Math.floor(u); return prev[j % prev.length] * (1 - u + j) + prev[(j + 1) % prev.length] * (u - j); });
      const X = f.map((q, i) => q.x + q.n.x * w[i]); const Y = f.map((q, i) => q.z + q.n.z * w[i]); const d = (A, i) => A[(i + n - 1) % n] - 2 * A[i % n] + A[(i + 1) % n];
      for (let k = 0; k < 6000; k++) for (let i = 0; i < n; i++) { const a = i + n; const gx = d(X, a - 1) - 2 * d(X, a) + d(X, a + 1); const gz = d(Y, a - 1) - 2 * d(Y, a) + d(Y, a + 1); const q = f[i]; w[i] = Math.max(-lim[i], Math.min(lim[i], w[i] - (1.4 * (gx * q.n.x + gz * q.n.z)) / 6)); X[i] = q.x + q.n.x * w[i]; Y[i] = q.z + q.n.z * w[i]; } lat = w; } return lat; })();
  const lineAt = (s) => { const u = (wrap(s) * ideal.length) / L; const i = Math.floor(u); const f = u - i; const n = ideal.length; const [a, b, c, e] = [ideal[(i + n - 1) % n], ideal[i % n], ideal[(i + 1) % n], ideal[(i + 2) % n]]; return 0.5 * (2 * b + (c - a) * f + (2 * a - 5 * b + 4 * c - e) * f * f + (3 * b - a - 3 * c + e) * f * f * f); };
  const lat = Array.from({ length: M }, (_, i) => lineAt((i * L) / M));
  // ブレーキの跡：走るラインの、減速する所
  { const dark = blur(METERS.map((i) => { const a = (SPEED[(i + 2) % L] ** 2 - SPEED[(i + L - 2) % L] ** 2) / 8; return a < -5 ? 0.42 : Math.abs(KAPPA[i]) > 1 / 130 ? 0.22 : 0; }), 12, 2);
    for (const g of [-0.8, 0.8]) strip(`skidmarks${g > 0 ? 'L' : 'R'}`, 'marks', stations.map((s) => { const a = cubic(dark, s); if (a < 0.02) return null; const w = lineAt(s) + g; return [-0.31, 0, 0.31].map((q) => [...side(s, w + q, 0.012), 0.008 + (q ? 0.15 : 1) * Math.min(1, a) * 0.984, 0.5]); }), { lod: 250, transparent: true }); }
  const fast = makeLine(lat.map((w, i) => { const s = (i * L) / M; return { s, w, e: elev(s), p: side(s, w, 0), left: half(s) - w, right: half(s) + w }; }), true);
  const pitLat = (q) => { const s = q - START + 250; return (s < 155 ? 0 + 4 * smooth((s - 100) / 55) : s < 196 ? 4 + 9 * smooth((s - 158) / 38) : s < 314 ? 13 : 13 - 9 * smooth((s - 314) / 38)); };
  const pit = makeLine(range(START - 150, START + 130, 1.5).map((s) => { const q = s - START + 250; const w = q > 352 ? 4 * (1 - smooth((q - 352) / 28)) + lineAt(s) * smooth((q - 352) / 28) : pitLat(s); return { s, w, p: side(s, w, 0), left: 3, right: 3 }; }), false);

  // --- 検査 ---
  Object.assign(report, { startToCorner: FIRST.from - START, firstCorner: FIRST, gridBack: START - CIRCUIT.grid - (PITS - 1) * 6 - 5, dWall, topSpeed: Math.max(...SPEED) * 3.6, rows: stations.length, rail: RAIL.map((r) => Math.max(...r)) });
  { let worst = 0; for (let i = 0; i < L; i++) for (const w of [-half(i) + 0.5, 0, half(i) - 0.5]) { const k = (hs(i - 2, w) + hs(i + 2, w) - 2 * hs(i, w)) / 4; const g = (Math.abs(k) * SPEED[i] ** 2) / 9.81; if (g > worst) { worst = g; report.verticalG = g; report.verticalAt = [i, w]; } } }
  { const fold = []; for (const k of [-1, 1]) for (let s = 0; s < L; s += 2) { const a = side(s, k * railAt(s, k > 0)), b = side(s + 2, k * railAt(s + 2, k > 0)); const f = at(s); if ((b[0] - a[0]) * f.t.x + (b[2] - a[2]) * f.t.z < 0.2) fold.push([k, s]); } report.railFold = fold.length; report.foldAt = fold.slice(0, 4); }
  let minR = Infinity; for (let s = 0; s < L; s += 2) minR = Math.min(minR, 1 / (Math.abs(circuitCurvature(s, 6)) || 1e-9)); report.minRadius = minR;
  const tex64 = {}; for (const [n, t] of Object.entries(textures)) { const d = t.g.getImageData(0, 0, t.w, t.h).data; let s = ''; for (let i = 0; i < d.length; i += 32768) s += String.fromCharCode(...d.subarray(i, i + 32768)); tex64[n] = { w: t.w, h: t.h, data: btoa(s) }; }
  const round = (a) => a.map((v) => Math.round(v * 1e5) / 1e5);
  report.verts = meshes.reduce((a, m) => a + m.pos.length / 3, 0); report.meshes = meshes.length;
  const corners = []; { let open = null; for (let s = 0; s < L; s += 2) { const c = circuitCurvature(s, 10); if (Math.abs(c) > 1 / 135) { if (open && Math.sign(c) === open.k && s - open.to < 16) open.to = s; else { open = { from: s, to: s, k: Math.sign(c) }; corners.push(open); } } } }
  return { report, textures: tex64, dummies, fast, pit, corners: corners.filter((c) => c.to - c.from > 12), meshes: meshes.map((m) => ({ ...m, pos: m.pos.map((v) => Math.round(v * 1e6) / 1e6), nor: round(m.nor), uv: round(m.uv) })) };
}
window.acBuild = async () => { const d = await build(); const r = await fetch('/upload', { method: 'POST', body: JSON.stringify(d) }); return { ok: r.ok, ...d.report }; };
window.acReady = true;
