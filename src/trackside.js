import * as THREE from 'three';
import { CIRCUIT, CIRCUIT_LENGTH, CIRCUIT_ZONE, circuitCurvature, circuitElevation, circuitFrame, circuitHalf, circuitNearest, circuitRail, circuitRailPoint, circuitSurface } from './circuit.js';
import { TRACK_LENGTH, groundHeight, trackPoint, trackTangent } from './karttrack.js';

/**
 * コースのまわりの飾り（ビジュアルアップデート計画書 5-5・5-6）。見た目だけで、当たり判定・遊び・コースの形には関わらない。
 *   サーキット：看板（架空の名前）、コーナーの外のタイヤの壁、観客、ブレーキの跡、コーナーまでの距離の看板、木立を置く所
 *   カートコース：路面のタイヤの跡
 * 同じ形は InstancedMesh にまとめる
 */
/** これよりきつい所を、コーナーと見る（1/m） */
const TIGHT = 1 / 135;
const _m = new THREE.Matrix4();
const _q = new THREE.Quaternion();
const _p = new THREE.Vector3();
const _s = new THREE.Vector3(1, 1, 1);
const _c = new THREE.Color();
const UP = new THREE.Vector3(0, 1, 0);

function randomizer(seed) {
  let n = seed;
  return () => { n = (n * 16807) % 2147483647; return n / 2147483647; };
}

/** 同じ形を並べる。items：[x, y, z, 向き, 色] */
function many(name, geometry, material, items) {
  const mesh = new THREE.InstancedMesh(geometry, material, items.length);
  mesh.name = name;
  items.forEach(([x, y, z, turn, color], i) => {
    mesh.setMatrixAt(i, _m.compose(_p.set(x, y, z), _q.setFromAxisAngle(UP, turn), _s));
    if (color !== undefined) mesh.setColorAt(i, _c.set(color));
  });
  mesh.computeBoundingSphere();
  return mesh;
}

/** 路面のタイヤの跡。at(i) → { x, y, z, nx, nz（左向き）, dark（0〜1） } を順につなぐ。車輪 2 本ぶん */
function tireMarks(name, count, at, { gauge, width, closed = true }) {
  const pos = [];
  const color = [];
  const idx = [];
  for (const side of [-1, 1]) {
    const base = pos.length / 3;
    const n = closed ? count + 1 : count;
    for (let i = 0; i < n; i++) {
      const p = at(i % count);
      for (const [k, a] of [[-0.5, 0], [-0.2, 1], [0.2, 1], [0.5, 0]]) {   // ふちは薄く
        const w = (side * gauge) / 2 + k * width;
        pos.push(p.x + p.nx * w, p.y, p.z + p.nz * w);
        color.push(0.012, 0.012, 0.014, a * p.dark);
      }
      if (i === 0) continue;
      for (let k = 0; k < 3; k++) {
        const a = base + (i - 1) * 4 + k;
        const b = base + i * 4 + k;
        idx.push(a, a + 1, b, a + 1, b + 1, b);
      }
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('color', new THREE.Float32BufferAttribute(color, 4));
  g.setAttribute('normal', new THREE.Float32BufferAttribute(pos.map((_, i) => (i % 3 === 1 ? 1 : 0)), 3));
  g.setIndex(idx);
  const mesh = new THREE.Mesh(g, new THREE.MeshLambertMaterial({
    vertexColors: true, transparent: true, depthWrite: false, side: THREE.DoubleSide,
    polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -6,
  }));
  mesh.name = name;
  mesh.renderOrder = 1;
  mesh.receiveShadow = true;
  return mesh;
}

/** 看板の絵を 1 枚に並べる（名前はどれも架空） */
const BOARDS = [
  ['KOMUGI', '#c8452f', '#fff4e2'], ['うみねこ珈琲', '#23424f', '#f3e6c8'], ['SEASIDE', '#f2f2ee', '#1d5f9a'], ['おかのうえ放送', '#e2b53a', '#2a2418'],
  ['HOLIDAY GP', '#1f2328', '#f0f0f0'], ['しおかぜ', '#2f8f83', '#ffffff'], ['BLUE HILL', '#27488f', '#ffffff'], ['ひだまり', '#e98a3c', '#fffaf0'],
];
function boardTexture() {
  const canvas = document.createElement('canvas');
  canvas.width = 512;
  canvas.height = 96 * BOARDS.length;
  const c = canvas.getContext('2d');
  c.textAlign = 'center';
  c.textBaseline = 'middle';
  BOARDS.forEach(([text, bg, fg], i) => {
    c.fillStyle = bg;
    c.fillRect(0, i * 96, 512, 96);
    c.fillStyle = fg;
    c.font = 'bold 58px sans-serif';
    c.fillText(text, 256, i * 96 + 50, 480);
  });
  const t = new THREE.CanvasTexture(canvas);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 8;
  return t;
}

/** 立てた板を 1 つの形にまとめる。list：[x, y, z, 向き, 絵の番号]、絵は縦に total 枚 */
function panels(name, texture, list, w, h, total) {
  const pos = [];
  const normal = [];
  const uv = [];
  const idx = [];
  for (const [x, y, z, turn, k] of list) {
    const cx = Math.cos(turn);
    const sx = -Math.sin(turn);
    const b = pos.length / 3;
    for (const [u, v] of [[0, 0], [1, 0], [1, 1], [0, 1]]) {
      pos.push(x + cx * (u - 0.5) * w, y + v * h, z + sx * (u - 0.5) * w);
      normal.push(Math.sin(turn), 0, Math.cos(turn));
      uv.push(u, 1 - (k + 1 - v) / total);
    }
    idx.push(b, b + 1, b + 2, b, b + 2, b + 3);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('normal', new THREE.Float32BufferAttribute(normal, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  g.setIndex(idx);
  const mesh = new THREE.Mesh(g, new THREE.MeshLambertMaterial({ map: texture, side: THREE.DoubleSide }));
  mesh.name = name;
  return mesh;
}

/** 防護壁に沿って len（m、負なら手前へ）進んだ s。壁は道に対して斜めに走るので、道の長さとは違う */
function alongRail(s, side, len) {
  const dir = Math.sign(len);
  const f = { p: new THREE.Vector3(), t: new THREE.Vector3(), n: new THREE.Vector3() };
  const at = (u) => { circuitFrame(u, f); const w = side * circuitRail(u, side); return [f.p.x + f.n.x * w, f.p.z + f.n.z * w]; };
  let now = at(s);
  for (let left = Math.abs(len); left > 1e-6;) {
    const e = Math.min(0.3, left);
    const next = at(s + dir * e);
    s += (dir * e * e) / Math.max(0.05, Math.hypot(next[0] - now[0], next[1] - now[1]));
    now = at(s);
    left -= e;
  }
  return s;
}

/**
 * 防護壁の内側に沿わせた看板。list：[s, side, 絵の番号]、1 枚は w × h（m）。壁の向きと曲がりに合わせて、1 枚を 4 つに折る
 * （平らな板のまま道と平行に置くと、斜めに走る壁から端が離れたり、突き抜けたりする）
 */
function railBoards(name, texture, list, w, h, total) {
  const pos = [];
  const normal = [];
  const uv = [];
  const idx = [];
  for (const [s, side, k] of list) {
    // 左側の看板は進む向きに、右側の看板は逆向きに読む
    const pts = [0, 0.25, 0.5, 0.75, 1].map((u) => circuitRailPoint(alongRail(s, side, side * (u - 0.5) * w), side, 0.25));
    if (pts.some((p) => !p)) continue;   // 壁の無い所（橋の下など）
    for (let j = 0; j < 4; j++) {
      const a = pts[j];
      const c = pts[j + 1];
      const len = Math.hypot(c.x - a.x, c.z - a.z);
      const b = pos.length / 3;
      for (const [p, u, v] of [[a, j / 4, 0], [c, (j + 1) / 4, 0], [c, (j + 1) / 4, 1], [a, j / 4, 1]]) {
        pos.push(p.x, p.y + v * h, p.z);
        normal.push(-(c.z - a.z) / len, 0, (c.x - a.x) / len);
        uv.push(u, 1 - (k + 1 - v) / total);
      }
      idx.push(b, b + 1, b + 2, b, b + 2, b + 3);
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('normal', new THREE.Float32BufferAttribute(normal, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  g.setIndex(idx);
  const mesh = new THREE.Mesh(g, new THREE.MeshLambertMaterial({ map: texture, side: THREE.DoubleSide }));
  mesh.name = name;
  return mesh;
}

/** コーナー（曲がりの強い所が続く区間）：[{ from, to, side（外側。左が +） }] */
function corners() {
  const list = [];
  let open = null;
  for (let s = 0; s < CIRCUIT_LENGTH; s += 2) {
    const k = circuitCurvature(s, 10);
    const side = -Math.sign(k);
    if (Math.abs(k) > TIGHT && circuitElevation(s) < 0.3) {
      if (open && open.side === side) open.to = s;
      else { open = { from: s, to: s, side }; list.push(open); }
    } else if (open && s - open.to > 16) open = null;
  }
  return list.filter((c) => c.to - c.from > 12);
}

export function createTrackside({ quality = 1 } = {}) {
  const group = new THREE.Group();
  group.name = 'trackside';
  const rand = randomizer(9173);
  const f = { p: new THREE.Vector3(), t: new THREE.Vector3(), n: new THREE.Vector3() };
  const bends = corners();
  const yawOf = () => Math.atan2(f.t.x, f.t.z);

  // --- 看板：コースのふちの防護壁の内側。直線と、ゆるいカーブに ----------------------------------------
  const boards = [];
  for (let s = 20; s < CIRCUIT_LENGTH - 10; s += 9) {
    if (circuitElevation(s) > 0.2 || Math.abs(circuitCurvature(s, 10)) > TIGHT) continue;
    const block = Math.floor(s / 110);
    if (block % 3 === 2) continue;   // ところどころ空ける
    const side = block % 2 ? 1 : -1;
    // スタンドとピットの前は、見通しのために置かない
    if (Math.abs(s - CIRCUIT.startAt) < 55) continue;
    boards.push([s, side, (block * 3 + Math.floor(s / 9)) % BOARDS.length]);
  }
  group.add(railBoards('trackside:boards', boardTexture(), boards, 7.2, 1.05, BOARDS.length));

  // --- コーナーの外のタイヤの壁（3 段積み。白と赤と黒） -------------------------------------------------
  const tires = [];
  for (const c of bends) {
    for (let s = c.from - 4; s <= c.to + 10; s = alongRail(s, c.side, 0.9)) {
      const p = circuitRailPoint(s, c.side, 0.55);
      if (!p) continue;
      const paint = Math.floor(s / 5) % 3;
      tires.push([p.x, p.y + 0.42, p.z, rand() * 6, paint === 0 ? 0xb8322a : paint === 1 ? 0xd9d7d0 : 0x1c1d1f]);
    }
  }
  // 横から見て 3 段に見える、くびれのある筒
  const stack = new THREE.LatheGeometry([[0.18, 0.42], [0.33, 0.40], [0.36, 0.28], [0.31, 0.15], [0.36, 0], [0.31, -0.15], [0.36, -0.28], [0.33, -0.42]].map(([r, y]) => new THREE.Vector2(r, y)).reverse(), quality >= 1 ? 10 : 6);
  group.add(many('trackside:tires', stack, new THREE.MeshLambertMaterial({ side: THREE.DoubleSide }), tires));

  // --- 距離の看板：きついコーナーの手前 150・100・50m ----------------------------------------------
  const signs = document.createElement('canvas');
  signs.width = 128;
  signs.height = 384;
  const c2 = signs.getContext('2d');
  ['150', '100', '50'].forEach((text, i) => {
    c2.fillStyle = '#f4f4f0';
    c2.fillRect(0, i * 128, 128, 128);
    c2.fillStyle = '#c62a22';
    c2.fillRect(0, i * 128, 128, 18);
    c2.fillStyle = '#16181c';
    c2.font = 'bold 62px sans-serif';
    c2.textAlign = 'center';
    c2.textBaseline = 'middle';
    c2.fillText(text, 64, i * 128 + 74);
  });
  const signMap = new THREE.CanvasTexture(signs);
  signMap.colorSpace = THREE.SRGBColorSpace;
  signMap.anisotropy = 8;
  const marks = [];
  for (const c of bends) {
    [150, 100, 50].forEach((d, i) => {
      const s = c.from - d;
      if (s < 0 || circuitElevation(s) > 0.2 || bends.some((o) => s > o.from - 6 && s < o.to + 6)) return;
      circuitFrame(s, f);
      const w = c.side * (circuitHalf(s) + 4.5);
      marks.push([f.p.x + f.n.x * w, CIRCUIT.origin.y + circuitSurface(s, w) + 0.35, f.p.z + f.n.z * w, yawOf() + Math.PI, i]);
    });
  }
  if (marks.length) group.add(panels('trackside:distance', signMap, marks, 1.1, 1.1, 3));

  // --- 観客：スタンドの段に座っている -----------------------------------------------------------------
  circuitFrame(CIRCUIT.startAt, f);
  const yaw = yawOf();
  const stand = new THREE.Vector3().copy(f.p).addScaledVector(f.n, -(CIRCUIT.wall + 6)).setY(CIRCUIT_ZONE.y);
  const bodies = [];
  const heads = [];
  const CLOTHES = [0xd8d4cb, 0x3b5f8f, 0xb8473a, 0xe0b04a, 0x4f7f5a, 0x2e3038, 0xc98aa0, 0x7f9fb8];
  const HAIR = [0x1d1815, 0x2c211b, 0x3a2a20, 0xd9cfb8, 0xb03a30];
  for (let row = 0; row < 6; row++) {
    for (let z = -38; z <= 38; z += 0.95) {
      if (rand() > (quality >= 1 ? 0.42 : 0.2)) continue;
      const x = -row * 2.2 + 0.2 + (rand() - 0.5) * 0.3;
      const at = _p.set(x, 0.6 * (row + 1), z + (rand() - 0.5) * 0.3).applyAxisAngle(UP, yaw).add(stand).clone();
      const turn = yaw + (rand() - 0.5) * 0.8;
      bodies.push([at.x, at.y + 0.36, at.z, turn, CLOTHES[Math.floor(rand() * CLOTHES.length)]]);
      heads.push([at.x, at.y + 0.86, at.z, turn, HAIR[Math.floor(rand() * HAIR.length)]]);
    }
  }
  const cloth = new THREE.MeshLambertMaterial();
  group.add(many('trackside:crowd', new THREE.CapsuleGeometry(0.19, 0.36, 2, 8), cloth, bodies));
  group.add(many('trackside:crowdHair', new THREE.SphereGeometry(0.125, 8, 6), cloth, heads));
  // 顔は、髪の玉の少し前（コースの側）に、肌の色の玉を重ねる
  group.add(many('trackside:crowdFace', new THREE.SphereGeometry(0.108, 8, 6).translate(0.045, -0.03, 0), cloth, heads.map(([x, y, z, turn]) => [x, y, z, turn, 0xd9a88a])));

  // --- ブレーキの跡：コーナーの手前からコーナーの中へ（まっすぐな所には付けない） ----------------------------------------------------
  const N = Math.round(CIRCUIT_LENGTH / 3);
  const step = CIRCUIT_LENGTH / N;
  const dark = new Float32Array(N);
  for (const c of bends) {
    for (let s = c.from - 65; s < c.to + 25; s += step) {
      const i = ((Math.round(s / step) % N) + N) % N;
      const a = s < c.from ? 1 - (c.from - s) / 65 : s > c.to ? 1 - (s - c.to) / 25 : 0.75;
      dark[i] = Math.max(dark[i], a * 0.5);
    }
  }
  // 走る線は、コーナーの内側へ寄る（なめらかに）
  const line = Float32Array.from({ length: N }, (_, i) => THREE.MathUtils.clamp(circuitCurvature(i * step, 22) * 210, -3.6, 3.6));
  group.add(tireMarks('trackside:marks', N, (i) => {
    circuitFrame(i * step, f);
    return { x: f.p.x + f.n.x * line[i], y: CIRCUIT.origin.y + circuitSurface(i * step, line[i]) + 0.055, z: f.p.z + f.n.z * line[i], nx: f.n.x, nz: f.n.z, dark: dark[i] };
  }, { gauge: 1.6, width: 0.62 }));

  // --- カートコースのタイヤの跡 -------------------------------------------------------------------------
  const K = Math.round(TRACK_LENGTH / 0.6);
  const at = new THREE.Vector3();
  const to = new THREE.Vector3();
  const next = new THREE.Vector3();
  group.add(tireMarks('kart:marks', K, (i) => {
    const u = i / K;
    trackPoint(u, at);
    trackTangent(u, to);
    trackTangent((u + 0.02) % 1, next);
    const len = Math.hypot(to.x, to.z) || 1;
    const bend = Math.min(1, Math.abs(to.x * next.z - to.z * next.x) / (len * (Math.hypot(next.x, next.z) || 1)) * 2.2);
    return { x: at.x, y: groundHeight(at.x, at.z) + 0.012, z: at.z, nx: to.z / len, nz: -to.x / len, dark: 0.08 + bend * 0.34 };
  }, { gauge: 0.98, width: 0.3 }));

  return { group };
}

/** サーキットのまわりの木立を置く所：[x, y, z, 高さ, 広葉樹か] */
export function circuitGroves({ height, avoid }) {
  const rand = randomizer(5309);
  const f = { p: new THREE.Vector3(), t: new THREE.Vector3(), n: new THREE.Vector3() };
  const list = [];
  for (let s = 0; s < CIRCUIT_LENGTH; s += 46) {
    for (const side of [-1, 1]) {
      if (rand() < 0.35) continue;
      circuitFrame(s + rand() * 20, f);
      const off = side * (circuitRail(s, side) + 12 + rand() * 26);
      const broad = rand() < 0.65;
      const n = 3 + Math.floor(rand() * 4);
      for (let i = 0; i < n; i++) {
        const x = f.p.x + f.n.x * off + (rand() - 0.5) * 22;
        const z = f.p.z + f.n.z * off + (rand() - 0.5) * 22;
        // コースのどの所からも離し（交差やヘアピンの内側）、スタンドとピットも避ける
        const near = circuitNearest(x, z);
        if (Math.abs(near.lateral) < circuitRail(near.s, near.lateral) + 6 || avoid(x, z)) continue;
        circuitFrame(CIRCUIT.startAt, f);
        const along = (x - f.p.x) * f.t.x + (z - f.p.z) * f.t.z;
        const across = (x - f.p.x) * f.n.x + (z - f.p.z) * f.n.z;
        const nearStart = Math.abs(along) < 65 && Math.abs(across) < 46;
        circuitFrame(s, f);
        if (!nearStart) list.push([x, height(x, z), z, 5.5 + rand() * 4.5, broad]);
      }
    }
  }
  return list;
}
