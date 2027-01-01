import * as THREE from 'three';
import { asphaltTexture } from './karttrack.js';
import { lineTangent, smoothLine } from './circuitline.js';

/**
 * 広いサーキット。丘の東のふもとにある、立体交差の 8 の字コース（1 周約 3.77km、幅 12m・グリッドから最初のコーナーの出口までは 15m）。
 * 形は日本の有名な 8 の字のコースを参考にした（名前やロゴは使わない）：
 *   メインストレート → 1・2 コーナー（右）→ S 字 → デグナー（右）→ 立体交差の下をくぐる →
 *   ヘアピン（左）→ 右の長いカーブ → スプーン（左 2 つ）→ バックストレートで橋を渡る → シケイン → メインストレート
 *
 * 形・横の傾き・道幅・逃げ場は、国際基準（FIA 付則 O 2023 年版）に合わせたアセットコルサ用のコースと同じ：
 *   - 点の並び（POINTS）を SCALE 倍して、短い波打ちを消す（circuitline.js）
 *   - 横の傾き：直線 2%、コーナーは内側へ最大 4.5%（circuitBank）。逃げ場は 3% 以下で地面へ下りる
 *   - コーナーの外側の防護壁は、路面の外 30〜50m（circuitRail）。直線は中心線から 16m
 *   - 交差の上を通る側（s = 0 のまわり）は、前後 330m かけて 6m まで上がる（橋）
 * 路面の高さは circuitSurface(s, 横) で決まる。車の高さも見た目の板も、ここから作る。
 * コース上の位置は、前の位置（sHint）のまわり ±80m だけを探す（交差の所で、上と下を取り違えないように）。
 */
export const CIRCUIT = {
  origin: new THREE.Vector3(790, -10, -8),
  /** いちばん狭い所の道幅（場所ごとの幅は circuitHalf の 2 倍） */
  width: 12,
  curb: 1.2,
  /** 直線での、外側の防護壁までの距離（中心線から。場所ごとには circuitRail） */
  wall: 16,
  bridgeHeight: 6,
  bridgeRamp: 330,
  /** スタートの線（中心線の長さの位置、m） */
  startAt: 480,
  /** スタートの線から、グリッドの先頭の枠まで（m）。近いと、屋根に隠れて信号が見えない */
  grid: 30,
  /** グリッドの枠の、左右のずれ（m。同じ側の次の枠までは、この 2 倍） */
  slot: 6,
  laps: 3,
};

// 中心線の点（ローカル、m）。上から見た図を描いて形を詰めた。
// 橋からメインストレートへの下り（[60, -38]〜[258, -100]）は、1 つのゆるい右カーブにする（半径 200m 以上）。そこから [385, -106] までは、まっすぐ（ゴールの線の前後で、ハンドルを切り続けなくてよいように）。点の並びが少しでも波打つと、
// 半径 40〜70m の切り返しが 10m おきに続く形になり、時速 200km を超えて来る車が急にふらついた
const POINTS = [[0, 0], [60, -38], [112, -67.8], [136.4, -79.9], [162.1, -89.1], [188.7, -95.1], [215.9, -98],
  [258.2, -99.9], [300.4, -101.8], [342.7, -103.7], [385, -105.6], [430, -95],
  [450, -60], [440, -25], [410, -5], [375, 10], [350, 40], [335, 75], [300, 95], [240, 100], [160, 95], [110, 70],
  [60, 40], [-60, -40], [-110, -70], [-170, -95], [-230, -110], [-270, -100], [-285, -70], [-270, -45], [-235, -35],
  [-205, -10], [-200, 25], [-225, 55], [-265, 62], [-310, 70], [-338, 98], [-318, 132], [-270, 138], [-190, 125],
  [-120, 95], [-60, 40]];

/** 点の並びを大きくする倍率と、これより短い波打ちを消す長さ（m）、橋への上りの左右の切り返しをゆるやかにする所（s = 0 からの m） */
const SCALE = 1.8;
const SMOOTH = 144;
const CLIMB = { from: -460, to: 0, ease: 130, r: 40 };
const LINE = (() => {
  const curve = new THREE.CatmullRomCurve3(POINTS.map(([x, z]) => new THREE.Vector3(x * SCALE, 0, z * SCALE)), true, 'centripetal');
  curve.arcLengthDivisions = 8000;
  const n = Math.round(curve.getLength());
  return smoothLine(curve.getSpacedPoints(n).slice(0, n).map((p) => [p.x, p.z]), SMOOTH, CLIMB);
})();
export const CIRCUIT_LENGTH = LINE.length;     // ちょうど整数 m
const N = CIRCUIT_LENGTH;                      // 1m ごと
const samples = LINE.map(([x, z]) => new THREE.Vector3(x, 0, z));
const tangents = LINE.map((_, i) => { const [x, z] = lineTangent(LINE, i); return new THREE.Vector3(x, 0, z); });

const wrap = (s) => ((s % CIRCUIT_LENGTH) + CIRCUIT_LENGTH) % CIRCUIT_LENGTH;
const smooth = (t) => { const c = Math.min(1, Math.max(0, t)); return c * c * (3 - 2 * c); };

/** s = 0（橋の真ん中）からの距離（符号つき） */
const signed = (s) => { const u = wrap(s); return u > N / 2 ? u - N : u; };
/** 橋の坂の形：縦の曲がりを、始まりと終わりで徐々に付ける（くぼみと山の半径は 4:3）。5cm ごとの高さ */
const PROFILE = (() => {
  const H = CIRCUIT.bridgeHeight;
  const R = CIRCUIT.bridgeRamp;
  const E = 40;
  const A = Math.round((R - 20 + (E * 4) / 3) / (7 / 3));
  const step = 0.05;
  const n = Math.round(R / step);
  const ramp = (x) => smooth(Math.min(1, x / E));
  const up = (x) => (x < A ? ramp(x) * ramp(A - x) : 0);
  const over = (x) => (x > A ? ramp(x - A) : 0);
  let su = 0;
  let so = 0;
  for (let i = 0; i < n; i++) { const x = (i + 0.5) * step; su += up(x); so += over(x); }
  const h = [0];
  let v = 0;
  for (let i = 0; i < n; i++) { const x = (i + 0.5) * step; const k = up(x) / su - over(x) / so; h.push(h[i] + (v + k / 2) * step); v += k; }
  return { step, h: h.map((y) => (y * H) / h[n]) };
})();
/** 橋と坂のぶんの高さ（横の傾きは入れない。路面の高さは circuitSurface） */
export function circuitElevation(s) {
  const x = (CIRCUIT.bridgeRamp - Math.abs(signed(s))) / PROFILE.step;
  if (x <= 0) return 0;
  const i = Math.min(PROFILE.h.length - 2, Math.floor(x));
  return PROFILE.h[i] + (PROFILE.h[i + 1] - PROFILE.h[i]) * (x - i);
}

/** 中心線の点（ワールド）と、進む向き・左向き */
export function circuitFrame(s, out = { p: new THREE.Vector3(), t: new THREE.Vector3(), n: new THREE.Vector3() }) {
  const u = wrap(s);
  const i = Math.floor(u) % N;
  const j = (i + 1) % N;
  const f = u - Math.floor(u);
  out.p.lerpVectors(samples[i], samples[j], f).add(CIRCUIT.origin);
  out.p.y = CIRCUIT.origin.y + circuitSurface(u, 0);
  out.t.lerpVectors(tangents[i], tangents[j], f).normalize();
  out.n.set(out.t.z, 0, -out.t.x);   // 左（進む向きを上から見て左回りに 90°）
  return out;
}

/**
 * いちばん近いコース上の位置。sHint を渡すと、そのまわり ±range だけを探す（交差の所で上と下を
 * 取り違えないように）。{ s, lateral（左が +）, y（その位置の路面の高さ） }
 */
export function circuitNearest(x, z, sHint = null, range = 80) {
  const lx = x - CIRCUIT.origin.x;
  const lz = z - CIRCUIT.origin.z;
  let best = 0;
  let bestD = Infinity;
  const check = (i) => {
    const p = samples[i];
    const d = (p.x - lx) ** 2 + (p.z - lz) ** 2;
    if (d < bestD) { bestD = d; best = i; }
  };
  if (sHint === null) for (let i = 0; i < N; i += 2) check(i);
  else for (let k = -range; k <= range; k += 2) check(Math.floor(wrap(sHint + k)) % N);
  // 前後 3m を 1m ごとに詰めて、線分に落とす
  for (let k = -3; k <= 3; k++) check((best + k + N) % N);
  const i = best;
  const t = tangents[i];
  const dx = lx - samples[i].x;
  const dz = lz - samples[i].z;
  const along = dx * t.x + dz * t.z;
  const s = wrap(i + along);
  const lateral = dx * t.z - dz * t.x;
  return { s, lateral, y: CIRCUIT.origin.y + circuitSurface(s, lateral) };
}

/** 曲がり具合（1/半径、左が +）。s のまわり ±span で見る */
export function circuitCurvature(s, span = 6) {
  const a = tangents[Math.floor(wrap(s - span)) % N];
  const b = tangents[Math.floor(wrap(s + span)) % N];
  const d = Math.atan2(a.x * b.z - a.z * b.x, a.x * b.x + a.z * b.z);
  return -d / (2 * span);
}

// --- 道幅・横の傾き・防護壁（1m ごとの表） ---------------------------------------------------
/** まわりの地面（origin.y から）。路面の低い側の端より少し下げて、路肩が地面にもぐらないようにする */
const GROUND = -0.15;
const VERGE = 2;      // 路面の傾きのまま続く路肩の幅（m）
const DROP = 0.03;    // 逃げ場の下りの傾き
const KAPPA = samples.map((_, i) => circuitCurvature(i, 8));
/** 1m ごとの値を、なめらかな曲線でつなぐ */
const cubic = (a, s) => {
  const u = wrap(s);
  const i = Math.floor(u) % N;
  const f = u - Math.floor(u);
  const [p0, p1, p2, p3] = [a[(i + N - 1) % N], a[i], a[(i + 1) % N], a[(i + 2) % N]];
  return 0.5 * (2 * p1 + (p2 - p0) * f + (2 * p0 - 5 * p1 + 4 * p2 - p3) * f * f + (3 * p1 - p0 - 3 * p2 + p3) * f * f * f);
};
/** 前後 r の平均を times 回（なめらかにする） */
const blur = (a, r, times = 3) => {
  let x = a;
  for (let k = 0; k < times; k++) {
    const out = new Array(N);
    let sum = 0;
    for (let i = -r; i <= r; i++) sum += x[(i + N) % N];
    for (let i = 0; i < N; i++) { out[i] = sum / (2 * r + 1); sum += x[(i + r + 1) % N] - x[(i - r + N) % N]; }
    x = out;
  }
  return x;
};
/** 最初のコーナー（半径 300m より小さい所）の終わり */
const FIRST_END = (() => { let s = CIRCUIT.startAt; while (Math.abs(KAPPA[wrap(s)]) < 1 / 300) s++; while (Math.abs(KAPPA[wrap(s)]) >= 1 / 300) s++; return s; })();
/** 道幅の半分。グリッドから最初のコーナーの出口までは 7.5m、ほかは 6m（100m かけて変わる） */
export function circuitHalf(s) {
  const u = wrap(s);
  const from = CIRCUIT.startAt - 195;
  return CIRCUIT.width / 2 + 1.5 * smooth((u - from) / 100) * (1 - smooth((u - FIRST_END) / 100));
}
/** 横の傾き（左が高いと +）。直線は 2%、コーナーは内側へ最大 4.5% */
const BANK = (() => {
  const sig = KAPPA.map((k) => (Math.abs(k) > 1 / 700 ? -Math.sign(k) : 0));
  const first = sig.findIndex((x) => x);
  const out = sig.slice();
  // 直線では、前半は前のコーナー、後半は次のコーナーの向きに傾ける
  for (let i = first; i < first + N;) {
    let j = i + 1;
    while (j < first + N && !sig[j % N]) j++;
    for (let q = i + 1; q < j; q++) out[q % N] = q - i < (j - i) / 2 ? sig[i % N] : sig[j % N];
    i = j;
  }
  const bank = blur(out.map((d, i) => d * (0.02 + 0.025 * Math.min(1, Math.abs(KAPPA[i]) * 80))), 20);
  // 左右の傾きの切り替えを長い距離に分ける所：橋への上り、最初のコーナーの出口
  const spread = (r, amount) => { const wide = blur(bank, r); const own = bank.slice(); for (let i = 0; i < N; i++) bank[i] = own[i] + (wide[i] - own[i]) * amount(i); };
  spread(45, (i) => smooth((signed(i) + 420) / 90) * (1 - smooth((signed(i) + 60) / 60)));
  spread(32, (i) => smooth((i - FIRST_END + 100) / 60) * (1 - smooth((i - FIRST_END - 60) / 60)));
  return bank;
})();
/** s・横 w（左が +）の、路面・路肩・逃げ場の高さ（origin.y から） */
export function circuitSurface(s, w) {
  const b = cubic(BANK, s);
  const H = circuitHalf(s);
  const c = circuitElevation(s) + H * Math.sqrt(b * b + 0.0002);
  const a = Math.abs(w);
  if (a <= H + VERGE) return c + b * w;
  return Math.max(GROUND, c + b * Math.sign(w) * (H + VERGE) - DROP * (a - H - VERGE));
}
/** s・横 w での、横の傾き（左が高いと +） */
export const circuitBank = (s, w = 0) => circuitSurface(s, w + 0.5) - circuitSurface(s, w - 0.5);

/** 橋の下を通る側の位置 */
const CROSS = (() => { let best = 0; let d = Infinity; for (let i = 200; i < N - 200; i++) { const e = (samples[i].x - samples[0].x) ** 2 + (samples[i].z - samples[0].z) ** 2; if (e < d) { d = e; best = i; } } return best; })();
/** 橋の下を開けておく範囲（橋の側の前後 m）と、坂の両脇がコンクリートの壁になる所（坂の高さ 30cm から上） */
const DECK = 14;
const walled = (s) => circuitElevation(s) > 0.3;
const D_WALL = (() => { let d = 0; while (walled(d)) d += 0.25; return d; })();
/** 防護壁の横の位置（[右, 左]）。直線は 16m、コーナーの外側は路肩の外に 30〜50m の逃げ場。来る速さが速いほど深い */
const RAIL = (() => {
  const v = KAPPA.map((k) => Math.min(70, Math.sqrt((1.4 * 9.81) / Math.max(1e-5, Math.abs(k)))));
  for (let q = 0; q < 2; q++) {
    for (let i = N - 1; i >= 0; i--) v[i] = Math.min(v[i], Math.sqrt(v[(i + 1) % N] ** 2 + 24));
    for (let i = 0; i < N; i++) { const a = v[(i + N - 1) % N]; v[i] = Math.min(v[i], Math.sqrt(a * a + 2 * Math.max(0.4, 7.5 - a * 0.105))); }
  }
  return [-1, 1].map((k) => {
    const want = new Array(N).fill(CIRCUIT.wall);
    for (let i = 0; i < N; i++) {
      if (KAPPA[i] * k > -1 / 250) continue;
      let fast = 0;
      for (let q = 0; q < 160; q += 4) fast = Math.max(fast, v[(i - q + N) % N]);
      const o = circuitHalf(i) + VERGE + 31 + Math.max(0, Math.min(19, (fast - 35) * 0.65));
      for (let q = -14; q <= 50; q += 2) want[(i + q + N) % N] = Math.max(want[(i + q + N) % N], o);
    }
    for (let i = 0; i < 2 * N; i++) want[i % N] = Math.max(want[i % N], want[(i + N - 1) % N] - 0.3);
    for (let i = 2 * N; i--;) want[i % N] = Math.max(want[i % N], want[(i + 1) % N] - 0.3);
    return blur(want.map((o, i) => {
      const inner = KAPPA[i] * k > 1 / 400 ? Math.max(CIRCUIT.wall, Math.min(o, 0.55 / (KAPPA[i] * k))) : o;   // 曲がりの内側では、曲がりの中心を越えない
      return Math.min(inner, 9.5 + 0.25 * Math.max(0, Math.abs(i - CROSS) - 16));                              // 橋の下は、橋げたのあいだへ絞る
    }), 4, 2);
  });
})();
/** 防護壁までの距離（中心線から、+）。side：左が 1、右が -1。橋の上は路面の縁の壁（7.5m） */
export function circuitRail(s, side) {
  const o = cubic(RAIL[side > 0 ? 1 : 0], s);
  const d = Math.abs(signed(s));
  return d < CIRCUIT.bridgeRamp ? 7.5 + (o - 7.5) * smooth((d - D_WALL) / (CIRCUIT.bridgeRamp - D_WALL)) : o;
}
/** 防護壁に沿う向き t と、コースの側から見て外向きでない左向き n（壁は道に対して斜めに走るので、当たりはこの向きで計算する） */
export function circuitWall(s, side) {
  const f = circuitFrame(s);
  const w = side * circuitRail(s, side);
  const along = 1 - cubic(KAPPA, s) * w;
  const out = side * (circuitRail(s + 1, side) - circuitRail(s - 1, side)) / 2;
  f.t.multiplyScalar(Math.max(0.2, along)).addScaledVector(f.n, out).setY(0).normalize();
  f.n.set(f.t.z, 0, -f.t.x);
  return f;
}
/** 物が、ほかの区間の道や坂の壁にかかっていないか */
function blocked(x, z, s, clear = 15.5) {
  for (let i = 0; i < N; i += 2) {
    const d = Math.abs(i - wrap(s));
    if (Math.min(d, N - d) < 90) continue;
    const r = Math.abs(signed(i)) < D_WALL ? 7.7 : clear;
    if ((samples[i].x - x) ** 2 + (samples[i].z - z) ** 2 < r * r) return true;
  }
  return false;
}
/** 防護壁の足もとの点（ワールド）。inset だけコースの側。壁の無い所（橋の上・ほかの区間と重なる所）は null */
export function circuitRailPoint(s, side, inset = 0) {
  if (walled(s)) return null;
  const f = circuitFrame(s);
  const w = side * (circuitRail(s, side) - inset);
  f.p.addScaledVector(f.n, w);
  if (blocked(f.p.x - CIRCUIT.origin.x, f.p.z - CIRCUIT.origin.z, s, Math.abs(wrap(s) - CROSS) < 60 ? 8 : 15.5)) return null;
  f.p.y = CIRCUIT.origin.y + circuitSurface(s, w);
  return f.p;
}

/**
 * 平らな所（地形の高さを y にそろえる範囲、ワールド）。hill.js が読む。防護壁の外 12m まで。
 * 1 つの長方形だと、北の沖の灯台・クジラの海・クルーザーの道まで陸になるので、東西に 3 つに分ける
 */
export const CIRCUIT_ZONES = (() => {
  const splits = [-Infinity, 200, 280, Infinity];
  const box = (x0, x1) => {
    const b = { minX: Infinity, maxX: -Infinity, minZ: Infinity, maxZ: -Infinity };
    for (let s = 0; s < N; s += 4) {
      for (const side of [-1, 0, 1]) {
        const w = side ? side * (circuitRail(s, side) + 12) : 0;
        const x = samples[s].x + tangents[s].z * w + CIRCUIT.origin.x;
        const z = samples[s].z - tangents[s].x * w + CIRCUIT.origin.z;
        if (x < x0 || x > x1) continue;
        b.minX = Math.min(b.minX, x); b.maxX = Math.max(b.maxX, x); b.minZ = Math.min(b.minZ, z); b.maxZ = Math.max(b.maxZ, z);
      }
    }
    for (const k of Object.keys(b)) b[k] = Math.round(b[k]);
    return b;
  };
  /** 高速道路の東の直線と、ガレージへ戻るループ橋（roaddata.js）の下。ここも平らにしておかないと、道が丘に埋まる */
  const road = { minX: 90, maxX: 200, minZ: -158, maxZ: 167 };
  return [road, ...[0, 1, 2].map((i) => { const b = box(splits[i], splits[i + 1]); return { ...b, minX: i ? splits[i] : b.minX, maxX: i < 2 ? splits[i + 1] : b.maxX }; })];
})();
export const CIRCUIT_ZONE = {
  minX: Math.min(...CIRCUIT_ZONES.map((b) => b.minX)), maxX: Math.max(...CIRCUIT_ZONES.map((b) => b.maxX)),
  minZ: Math.min(...CIRCUIT_ZONES.map((b) => b.minZ)), maxZ: Math.max(...CIRCUIT_ZONES.map((b) => b.maxZ)), y: CIRCUIT.origin.y + GROUND,
};

/** リボン（中心線に沿った帯。路面の傾きに乗る）。from〜to は中心線からの横の位置（s の関数でもよい）、step は区切り、filter で作る所を選ぶ。world なら UV は地面と同じ（x, -z） */
function ribbon({ from, to, lift = 0.04, cols = 1, step = 2, filter = null, uvScale = 1, lengthUv = false, world = false }) {
  const pos = [];
  const uv = [];
  const idx = [];
  const f = { p: new THREE.Vector3(), t: new THREE.Vector3(), n: new THREE.Vector3() };
  let run = -1;
  for (let s = 0; s <= CIRCUIT_LENGTH + 0.01; s += step) {
    const keep = !filter || filter(s);
    if (!keep) { run = -1; continue; }
    circuitFrame(s, f);
    const base = pos.length / 3;
    const a = typeof from === 'function' ? from(s) : from;
    const b = typeof to === 'function' ? to(s) : to;
    for (let c = 0; c <= cols; c++) {
      const w = a + ((b - a) * c) / cols;
      const x = f.p.x + f.n.x * w;
      const z = f.p.z + f.n.z * w;
      pos.push(x, CIRCUIT.origin.y + circuitSurface(s, w) + lift, z);
      if (world) uv.push(x, -z);
      else uv.push(lengthUv ? (c / cols) : (w * uvScale), (lengthUv ? s : s) * uvScale);
    }
    if (run >= 0) {
      for (let c = 0; c < cols; c++) {
        const a = run + c;
        const b = base + c;
        idx.push(a, b, a + 1, a + 1, b, b + 1);
      }
    }
    run = base;
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  g.setIndex(idx);
  g.computeVertexNormals();
  return g;
}

function stripes(a, b, n) {
  const canvas = document.createElement('canvas');
  canvas.width = 16;
  canvas.height = 16 * n;
  const ctx = canvas.getContext('2d');
  for (let i = 0; i < n; i++) { ctx.fillStyle = i % 2 ? b : a; ctx.fillRect(0, i * 16, 16, 16); }
  const t = new THREE.CanvasTexture(canvas);
  t.colorSpace = THREE.SRGBColorSpace;
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  return t;
}

function textPlane(lines, { w = 8, h = 2, bg = '#1c2436', fg = '#fff', font = 'bold 64px sans-serif' } = {}) {
  const canvas = document.createElement('canvas');
  canvas.width = 512;
  canvas.height = Math.round(512 * (h / w));
  const ctx = canvas.getContext('2d');
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  ctx.fillStyle = fg;
  ctx.font = font;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  lines.forEach((line, i) => ctx.fillText(line, canvas.width / 2, (canvas.height * (i + 0.5)) / lines.length));
  const t = new THREE.CanvasTexture(canvas);
  t.colorSpace = THREE.SRGBColorSpace;
  return new THREE.Mesh(new THREE.PlaneGeometry(w, h), new THREE.MeshStandardMaterial({ map: t, roughness: 0.7 }));
}

/** @param {{ ground?: THREE.Material }} options ground は丘の地面の材質（逃げ場の芝を、まわりの地面とつなぎ目なく見せる） */
export function createCircuit({ ground = new THREE.MeshStandardMaterial({ color: 0x5f8f45, roughness: 1 }) } = {}) {
  const group = new THREE.Group();
  group.name = 'circuit';
  const W = circuitHalf(CIRCUIT.startAt);   // スタートのあたりの道幅の半分
  const groundY = CIRCUIT.origin.y + GROUND;   // まわりの地面の高さ
  const shade = (m) => { m.receiveShadow = true; return m; };

  // 路面
  // 路面の模様はカートコースと同じ（UV はメートル。4m で 1 枚）
  const asphaltMap = asphaltTexture();
  asphaltMap.wrapS = asphaltMap.wrapT = THREE.RepeatWrapping;
  asphaltMap.repeat.set(0.25, 0.25);
  asphaltMap.anisotropy = 8;
  // 重ねて置く面（路面・縁石・白線）は、遠くで前後が入れ替わってちらつかないように、上のものほど手前に扱う
  const over = (n) => ({ polygonOffset: true, polygonOffsetFactor: -n, polygonOffsetUnits: -n * 4 });
  const asphalt = new THREE.MeshStandardMaterial({ map: asphaltMap, roughness: 0.92, metalness: 0, ...over(1) });
  const road = shade(new THREE.Mesh(ribbon({ from: (s) => -circuitHalf(s), to: circuitHalf, cols: 4, step: 2 }), asphalt));
  road.name = 'circuitRoad';
  group.add(road);
  // 路肩と逃げ場の芝：路面の傾きのまま 2m、その外は 3% で地面へ下りる。坂の壁のある所は、代わりに舗装の路肩
  for (const side of [-1, 1]) {
    const edge = (s) => side * (circuitHalf(s) + VERGE);
    const end = (s) => edge(s) + side * Math.max(0.5, (circuitSurface(s, edge(s)) - GROUND) / DROP);
    const add = (from, to, material, options) => group.add(shade(new THREE.Mesh(ribbon({ from: side > 0 ? from : to, to: side > 0 ? to : from, ...options }), material)));
    add((s) => side * circuitHalf(s), edge, ground, { lift: 0.02, world: true, filter: (s) => !walled(s) });
    add(edge, end, ground, { lift: 0.02, world: true, filter: (s) => !walled(s) });
  }
  // 白線（両端）
  const white = new THREE.MeshStandardMaterial({ color: 0xf2f2ee, roughness: 0.6, ...over(2) });
  for (const side of [-1, 1]) {
    group.add(shade(new THREE.Mesh(ribbon({ from: (s) => side * circuitHalf(s) - (side > 0 ? 0.55 : -0.3), to: (s) => side * circuitHalf(s) - (side > 0 ? 0.3 : -0.55), lift: 0.05, step: 2 }), white)));
  }
  // 縁石（曲がっている所の両側。赤白）
  const curbTex = stripes('#d2352e', '#f4f4f0', 2);
  curbTex.anisotropy = 8;
  const curbMat = new THREE.MeshStandardMaterial({ map: curbTex, roughness: 0.7, ...over(3) });
  const bendy = (s) => Math.abs(circuitCurvature(s, 10)) > 1 / 230 && !walled(s);
  for (const side of [-1, 1]) {
    const g = ribbon({ from: (s) => (side > 0 ? circuitHalf(s) : -circuitHalf(s) - CIRCUIT.curb), to: (s) => (side > 0 ? circuitHalf(s) + CIRCUIT.curb : -circuitHalf(s)), lift: 0.06, step: 1, filter: bendy, uvScale: 0.5, lengthUv: true });
    group.add(shade(new THREE.Mesh(g, curbMat)));
  }
  // スタートの線（白黒の市松）と、グリッドの枠
  const checker = (() => {
    const c = document.createElement('canvas');
    c.width = 128; c.height = 32;
    const x = c.getContext('2d');
    for (let i = 0; i < 16; i++) for (let j = 0; j < 4; j++) { x.fillStyle = (i + j) % 2 ? '#111' : '#f4f4f4'; x.fillRect(i * 8, j * 8, 8, 8); }
    const t = new THREE.CanvasTexture(c);
    t.colorSpace = THREE.SRGBColorSpace;
    return t;
  })();
  const f = { p: new THREE.Vector3(), t: new THREE.Vector3(), n: new THREE.Vector3() };
  circuitFrame(CIRCUIT.startAt, f);
  const lineHolder = new THREE.Group();
  lineHolder.position.copy(f.p).setY(f.p.y + 0.065);
  lineHolder.rotation.y = Math.atan2(f.t.x, f.t.z);
  const lineMesh = new THREE.Mesh(new THREE.PlaneGeometry(W * 2, 1.6), new THREE.MeshStandardMaterial({ map: checker, roughness: 0.7, ...over(4) }));
  lineMesh.rotation.set(-Math.PI / 2, Math.atan(circuitBank(CIRCUIT.startAt)), 0);   // 路面の横の傾きに合わせる
  lineHolder.add(lineMesh);
  group.add(lineHolder);
  for (let k = 0; k < 4; k++) {
    for (const side of [-1, 1]) {
      circuitFrame(CIRCUIT.startAt - CIRCUIT.grid - k * 2 * CIRCUIT.slot - (side > 0 ? 0 : CIRCUIT.slot), f);
      const box = new THREE.Group();
      const gridS = CIRCUIT.startAt - CIRCUIT.grid - k * 2 * CIRCUIT.slot - (side > 0 ? 0 : CIRCUIT.slot);
      box.position.copy(f.p).addScaledVector(f.n, side * 3).setY(CIRCUIT.origin.y + circuitSurface(gridS, side * 3) + 0.065);
      box.rotation.y = Math.atan2(f.t.x, f.t.z);
      const bar = new THREE.Mesh(new THREE.PlaneGeometry(2.4, 0.25), white);
      bar.rotation.set(-Math.PI / 2, Math.atan(circuitBank(gridS)), 0);
      box.add(bar);
      group.add(box);
    }
  }

  // 橋：上を通る側の、高い所の両脇の壁と、交差の所の橋げた・柱
  const concrete = new THREE.MeshStandardMaterial({ color: 0xb8b4ac, roughness: 0.9 });
  for (const side of [-1, 1]) {
    // 路面の縁から地面までの壁（盛り土の側面）。交差のすぐ上（±DECK）は開けて、下の道を通す
    const pos = [];
    const idx = [];
    let run = -1;
    for (let s = -CIRCUIT.bridgeRamp; s <= CIRCUIT.bridgeRamp; s += 2) {
      const open = Math.abs(s) < DECK;
      if (!walled(s) || open) { run = -1; continue; }
      circuitFrame(s, f);
      const x = f.p.x + f.n.x * side * 7.5;
      const z = f.p.z + f.n.z * side * 7.5;
      const base = pos.length / 3;
      pos.push(x, CIRCUIT.origin.y + circuitSurface(s, side * 7.5) + 0.9, z, x, groundY - 0.1, z);
      if (run >= 0) idx.push(run, base, run + 1, run + 1, base, base + 1);
      run = base;
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    g.setIndex(idx);
    g.computeVertexNormals();
    const wallMesh = new THREE.Mesh(g, concrete);
    wallMesh.material = concrete.clone();
    wallMesh.material.side = THREE.DoubleSide;
    group.add(wallMesh);
  }
  // 坂と橋の、路面の縁から壁までの舗装
  for (const side of [-1, 1]) group.add(shade(new THREE.Mesh(ribbon({ from: (s) => (side > 0 ? circuitHalf(s) : -7.5), to: (s) => (side > 0 ? 7.5 : -circuitHalf(s)), lift: 0.03, step: 2, filter: walled }), concrete)));
  // 橋の上の、交差の所の低い壁（下の道を通すので、地面までは下ろさない）
  for (const side of [-1, 1]) {
    const parapet = new THREE.InstancedMesh(new THREE.BoxGeometry(0.2, 1.5, 2.04), concrete, DECK);
    const m = new THREE.Matrix4();
    for (let k = 0; k < DECK; k++) {
      const s = -DECK + 1 + k * 2;
      circuitFrame(s, f);
      m.makeRotationY(Math.atan2(f.t.x, f.t.z)).setPosition(f.p.x + f.n.x * side * 7.5, CIRCUIT.origin.y + circuitSurface(s, side * 7.5) + 0.15, f.p.z + f.n.z * side * 7.5);
      parapet.setMatrixAt(k, m);
    }
    parapet.castShadow = true;
    group.add(parapet);
  }
  // 橋の下の側（交差の ±DECK）は、路面の下に厚みと、その下の柱
  group.add(new THREE.Mesh(ribbon({ from: 7.5, to: -7.5, lift: -0.6, step: 1, filter: (s) => Math.abs(signed(s)) <= DECK + 1 }), concrete));
  for (const s of [-DECK, DECK]) {
    circuitFrame(s, f);
    for (const side of [-1, 1]) {
      const pillar = new THREE.Mesh(new THREE.BoxGeometry(1.2, CIRCUIT.bridgeHeight, 1.2), concrete);
      pillar.position.copy(f.p).addScaledVector(f.n, side * 6).setY(CIRCUIT.origin.y + (f.p.y - CIRCUIT.origin.y) / 2);
      pillar.castShadow = true;
      group.add(pillar);
    }
  }

  // 外側の防護壁（低いガードレール。1 つの InstancedMesh）
  const railMat = new THREE.MeshStandardMaterial({ color: 0xc8ccd2, metalness: 0.6, roughness: 0.4 });
  const railGeo = new THREE.BoxGeometry(0.15, 0.8, 4.1);
  const pieces = [];
  const up = new THREE.Vector3(0, 1, 0);
  for (const side of [-1, 1]) {
    let from = circuitRailPoint(0, side);
    for (let s = 4; s <= CIRCUIT_LENGTH; s += 4) {
      const to = circuitRailPoint(s, side);
      // 壁の位置どうしを結ぶ（コーナーの外側では、道に対して斜めに走り、1 枚も長くなる）
      if (from && to) {
        const length = Math.hypot(to.x - from.x, to.z - from.z);
        pieces.push(new THREE.Matrix4().compose(from.clone().add(to).multiplyScalar(0.5).add({ x: 0, y: 0.4, z: 0 }), new THREE.Quaternion().setFromAxisAngle(up, Math.atan2(to.x - from.x, to.z - from.z)), new THREE.Vector3(1, 1, (length + 0.1) / 4.1)));
      }
      from = to;
    }
  }
  const rails = new THREE.InstancedMesh(railGeo, railMat, pieces.length);
  rails.name = 'circuitRails';
  pieces.forEach((m, i) => rails.setMatrixAt(i, m));
  group.add(rails);

  // スタンド・ピットの建物・スタートの信号（メインストレートの脇）
  circuitFrame(CIRCUIT.startAt, f);
  const yaw = Math.atan2(f.t.x, f.t.z);
  const stand = new THREE.Group();
  stand.position.copy(f.p).addScaledVector(f.n, -(CIRCUIT.wall + 6)).setY(groundY);
  stand.rotation.y = yaw;
  const seatMat = new THREE.MeshStandardMaterial({ color: 0x2f5aa8, roughness: 0.7 });
  for (let k = 0; k < 6; k++) {
    const step = new THREE.Mesh(new THREE.BoxGeometry(2.2, 0.6, 80), k % 2 ? seatMat : concrete);
    step.position.set(-k * 2.2, 0.3 + k * 0.6, 0);
    step.scale.y = 1 + k * 1.0;
    step.position.y = (0.6 * (1 + k)) / 2;
    stand.add(step);
  }
  const roof = new THREE.Mesh(new THREE.BoxGeometry(14, 0.4, 82), new THREE.MeshStandardMaterial({ color: 0xe8e8e8, roughness: 0.6 }));
  roof.position.set(-5.5, 7, 0);
  stand.add(roof);
  group.add(stand);
  const pits = new THREE.Group();
  pits.position.copy(f.p).addScaledVector(f.n, CIRCUIT.wall + 8).setY(groundY);
  pits.rotation.y = yaw;
  const pitBody = new THREE.Mesh(new THREE.BoxGeometry(10, 6, 90), new THREE.MeshStandardMaterial({ color: 0xf0f0ec, roughness: 0.7 }));
  pitBody.position.set(4, 3, -10);
  pitBody.castShadow = true;
  pits.add(pitBody);
  const sign = textPlane(['GT サーキット'], { w: 16, h: 3 });
  sign.position.set(-1.05, 7.8, -10);
  sign.rotation.y = -Math.PI / 2;
  pits.add(sign);
  group.add(pits);
  // スタートの信号（5 つの赤いランプ。race.js が点ける）
  const gantry = new THREE.Group();
  gantry.position.copy(f.p);
  gantry.rotation.y = yaw;
  for (const side of [-1, 1]) {
    const post = new THREE.Mesh(new THREE.BoxGeometry(0.4, 7, 0.4), concrete);
    post.position.set(side * (W + 1), 3.3, 0);
    gantry.add(post);
  }
  const beam = new THREE.Mesh(new THREE.BoxGeometry(W * 2 + 2.4, 1.2, 0.5), new THREE.MeshStandardMaterial({ color: 0x1e1e22, roughness: 0.6 }));
  beam.position.set(0, 6.6, 0);
  gantry.add(beam);
  const lamps = [];
  for (let k = 0; k < 5; k++) {
    const mat = new THREE.MeshStandardMaterial({ color: 0x331010, emissive: 0x000000, roughness: 0.4 });
    const lamp = new THREE.Mesh(new THREE.CircleGeometry(0.42, 24), mat);
    lamp.position.set((k - 2) * 1.2, 6.6, -0.26);
    lamp.rotation.y = Math.PI;
    lamp.userData.mover = true;   // 色を変えるので、まとめない（merge.js）
    gantry.add(lamp);
    lamps.push(mat);
  }
  group.add(gantry);

  return {
    group,
    /** スタートの信号：n 個赤く点ける（0 で消す）。green で緑 */
    setLights(n, green = false) {
      lamps.forEach((m, k) => {
        const on = green || k < n;
        m.color.setHex(on ? (green ? 0x14c850 : 0xc00c06) : 0x331010);
        m.emissive.setHex(on ? (green ? 0x10a040 : 0xf00000) : 0x000000);
        m.emissiveIntensity = on ? 1.1 : 0;
      });
    },
  };
}
