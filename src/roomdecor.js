import * as THREE from 'three';
import { ROOM, EAST_DOOR } from './room.js';
import { softBox } from './shapes.js';

/**
 * 家の中の飾り（ビジュアルアップデート計画書 5-1）。
 *
 * 壁と天井が無地で広く、人の住む部屋に見えなかった。ソファの後ろの壁を板張りにし、カーテン・絵・時計・
 * 観葉植物・小さな台を足す。どれも見た目だけで、当たり判定・歩ける範囲・遊びには関わらない。
 * 壁から 35cm より内側（world.js の MARGIN。人が歩ける所）には、なるべく出さない。
 */

/** 毎回同じ並びになる乱数 */
function seeded(seed) {
  let s = seed >>> 0;
  return () => {
    s = (s + 0x6d2b79f5) >>> 0;
    let t = Math.imul(s ^ (s >>> 15), 1 | s);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** 明るい木。walnut のテクスチャは暗い（反射率 5% ほど）ので、色を 1 より大きくして持ち上げる */
export const PALE_WOOD = new THREE.Color(5.4, 6.9, 7.0);

/**
 * 縦の板張り。1 枚ずつ、面と両脇の面取りだけの帯にして、板の境目に細い溝が見えるようにする。
 * ローカル x が壁に沿う向き、+Z が部屋の内側。t は板の厚み（壁に掛けた地図の枠が埋もれない薄さにする）
 */
function boardsGeometry(width, height, { board = 0.128, t = 0.007, bevel = 0.0035, seed = 5 } = {}) {
  const random = seeded(seed);
  const n = Math.round(width / board);
  const w = width / n;
  const position = [];
  const normal = [];
  const uv = [];
  const color = [];
  const index = [];
  const strip = (x0, z0, x1, z1, u0, tone) => {
    const nx = -(z1 - z0);
    const nz = x1 - x0;
    const len = Math.hypot(nx, nz);
    const base = position.length / 3;
    for (const [x, y, z] of [[x0, 0, z0], [x1, 0, z1], [x1, height, z1], [x0, height, z0]]) {
      position.push(x, y, z);
      normal.push(nx / len, 0, nz / len);
      // 木目は板の長いほうへ通る（テクスチャの u が木目の向き）
      uv.push(y * 0.5 + u0, x + u0 * 3.7);
      color.push(tone[0], tone[1], tone[2]);
    }
    index.push(base, base + 1, base + 2, base, base + 2, base + 3);
  };
  for (let i = 0; i < n; i++) {
    const a = -width / 2 + i * w;
    const lift = 0.9 + random() * 0.2;
    const warm = 0.97 + random() * 0.06;
    const tone = [lift * warm, lift, lift / warm];
    const dark = tone.map((c) => c * 0.45);
    const u0 = random() * 7;
    strip(a, 0.001, a + bevel, t, u0, dark);
    strip(a + bevel, t, a + w - bevel, t, u0, tone);
    strip(a + w - bevel, t, a + w, 0.001, u0, dark);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(position, 3));
  g.setAttribute('normal', new THREE.Float32BufferAttribute(normal, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  g.setAttribute('color', new THREE.Float32BufferAttribute(color, 3));
  g.setIndex(index);
  return g;
}

/** 寄せたカーテン。ローカル x が幅、y は床から、+Z が部屋の内側。ひだは上でそろい、裾へ向かって少し乱れて広がる */
function curtainGeometry(width, top, { folds = 6, depth = 0.036, bottom = 0.02, seed = 1 } = {}) {
  const random = seeded(seed);
  const nx = folds * 10;
  const ny = 14;
  const g = new THREE.PlaneGeometry(1, 1, nx, ny);
  const p = g.attributes.position;
  const uv = g.attributes.uv;
  const phase = Array.from({ length: folds + 2 }, () => (random() - 0.5) * 1.1);
  const size = Array.from({ length: folds + 2 }, () => 0.75 + random() * 0.5);
  for (let i = 0; i < p.count; i++) {
    const u = p.getX(i) + 0.5;
    const v = p.getY(i) + 0.5;           // 0 = 裾、1 = 上
    const down = 1 - v;
    const k = Math.floor(u * folds);
    const f = u * folds - k;
    const s = f * f * (3 - 2 * f);
    const wander = (phase[k] + (phase[k + 1] - phase[k]) * s) * Math.min(1, down * 1.4);
    const amp = depth * (size[k] + (size[k + 1] - size[k]) * s) * (0.62 + 0.38 * Math.min(1, down * 3));
    const spread = 1 + 0.10 * down * down;
    p.setXYZ(i, (u - 0.5) * width * spread, bottom + v * (top - bottom), Math.sin(u * folds * Math.PI * 2 + wander) * amp);
    uv.setXY(i, u * width * 1.9, v * (top - bottom));
  }
  g.computeVertexNormals();
  return g;
}

/** 葉 1 枚。付け根が原点、+Z へ伸び、表が +Y。長さ 1、幅 1（置くときに縮める）。中ほどで折れ、先が垂れる */
function leafGeometry() {
  const g = new THREE.PlaneGeometry(1, 1, 4, 7);
  const p = g.attributes.position;
  for (let i = 0; i < p.count; i++) {
    const across = p.getX(i) * 2;
    const along = p.getY(i) + 0.5;
    const half = 0.5 * Math.pow(Math.sin(Math.PI * Math.pow(along, 0.8)), 0.75) + 0.012;
    p.setXYZ(i, across * half, Math.abs(across) * half * 0.28 - along * along * 0.30, along);
  }
  // 板の表は +Z を向いていたので、(x, y)→(x, z) に寝かせると裏返る。面の向きを入れ替える
  const index = g.index;
  for (let i = 0; i < index.count; i += 3) {
    const b = index.getX(i + 1);
    index.setX(i + 1, index.getX(i + 2));
    index.setX(i + 2, b);
  }
  g.computeVertexNormals();
  return g;
}

/** 葉の絵：まん中の葉脈と側脈。色は 1 枚ずつ付けるので、ここは明るさだけ */
function leafTexture() {
  const c = document.createElement('canvas');
  c.width = 64;
  c.height = 128;
  const ctx = c.getContext('2d');
  ctx.fillStyle = '#d2d2d2';
  ctx.fillRect(0, 0, 64, 128);
  ctx.strokeStyle = 'rgba(255,255,255,0.75)';
  ctx.lineWidth = 2.5;
  ctx.beginPath();
  ctx.moveTo(32, 0);
  ctx.lineTo(32, 128);
  ctx.stroke();
  ctx.lineWidth = 1;
  ctx.strokeStyle = 'rgba(255,255,255,0.4)';
  for (let y = 10; y < 128; y += 11) {
    ctx.beginPath();
    ctx.moveTo(4, y - 12);
    ctx.quadraticCurveTo(20, y - 4, 32, y);
    ctx.quadraticCurveTo(44, y - 4, 60, y - 12);
    ctx.stroke();
  }
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

/** 額に入れる絵。白い台紙（マット）の中に刷った版画 */
function printTexture(kind) {
  const W = 512;
  const H = 680;
  const c = document.createElement('canvas');
  c.width = W;
  c.height = H;
  const ctx = c.getContext('2d');
  const random = seeded(kind.length * 31 + 7);
  ctx.fillStyle = '#efeae0';
  ctx.fillRect(0, 0, W, H);
  const m = 62;
  const w = W - m * 2;
  const h = H - m * 2;
  ctx.save();
  ctx.beginPath();
  ctx.rect(m, m, w, h);
  ctx.clip();
  ctx.translate(m, m);
  if (kind === 'sea') {
    // 丘から見た夕方の海
    const sky = ctx.createLinearGradient(0, 0, 0, h * 0.58);
    sky.addColorStop(0, '#5f86a3');
    sky.addColorStop(0.6, '#e3b591');
    sky.addColorStop(1, '#f3d3a4');
    ctx.fillStyle = sky;
    ctx.fillRect(0, 0, w, h);
    ctx.fillStyle = '#fbeccb';
    ctx.beginPath();
    ctx.arc(w * 0.62, h * 0.46, 30, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#7d93a3';
    ctx.beginPath();
    ctx.moveTo(0, h * 0.58);
    ctx.lineTo(w * 0.05, h * 0.53);
    ctx.quadraticCurveTo(w * 0.18, h * 0.47, w * 0.3, h * 0.55);
    ctx.lineTo(w * 0.36, h * 0.58);
    ctx.fill();
    const sea = ctx.createLinearGradient(0, h * 0.58, 0, h);
    sea.addColorStop(0, '#7ba0ad');
    sea.addColorStop(1, '#23506a');
    ctx.fillStyle = sea;
    ctx.fillRect(0, h * 0.58, w, h);
    for (let i = 0; i < 130; i++) {
      const y = random() ** 1.6;
      const near = 1 - Math.min(1, Math.abs(random() - 0.5) * 2);
      ctx.fillStyle = `rgba(253,231,192,${0.18 + near * 0.4})`;
      const len = 6 + y * 34;
      ctx.fillRect(w * 0.62 + (random() - 0.5) * (50 + y * 170) - len / 2, h * (0.585 + y * 0.24), len, 1 + y * 2.4);
    }
    // 手前の丘
    ctx.fillStyle = '#3f5a3a';
    ctx.beginPath();
    ctx.moveTo(0, h * 0.84);
    ctx.bezierCurveTo(w * 0.3, h * 0.78, w * 0.6, h * 0.92, w, h * 0.86);
    ctx.lineTo(w, h);
    ctx.lineTo(0, h);
    ctx.fill();
  } else if (kind === 'hills') {
    // 重なる丘
    ctx.fillStyle = '#e9dcc6';
    ctx.fillRect(0, 0, w, h);
    ctx.fillStyle = '#d77f55';
    ctx.beginPath();
    ctx.arc(w * 0.36, h * 0.27, 46, 0, Math.PI * 2);
    ctx.fill();
    ['#b9c4b6', '#94a998', '#6d8a78', '#48695c', '#2c4a44'].forEach((color, i) => {
      const y = h * (0.42 + i * 0.12);
      ctx.fillStyle = color;
      ctx.beginPath();
      ctx.moveTo(0, y + 20 * Math.sin(i * 2.1));
      for (let x = 0; x <= w; x += 8) ctx.lineTo(x, y + Math.sin(x / (62 + i * 17) + i * 1.9) * (32 - i * 3) + Math.sin(x / 29 + i) * 5);
      ctx.lineTo(w, h);
      ctx.lineTo(0, h);
      ctx.fill();
    });
  }
  // 紙の目
  for (let i = 0; i < 2600; i++) {
    ctx.fillStyle = random() < 0.5 ? 'rgba(255,255,255,0.05)' : 'rgba(0,0,0,0.045)';
    ctx.fillRect(random() * w, random() * h, 2, 2);
  }
  ctx.restore();
  // 台紙の切り口の細い影
  ctx.strokeStyle = 'rgba(70,60,48,0.45)';
  ctx.lineWidth = 2;
  ctx.strokeRect(m - 1, m - 1, w + 2, h + 2);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 8;
  return t;
}

/** 時計の文字盤 */
function clockTexture() {
  const c = document.createElement('canvas');
  c.width = c.height = 512;
  const ctx = c.getContext('2d');
  ctx.fillStyle = '#f4f0e6';
  ctx.fillRect(0, 0, 512, 512);
  ctx.translate(256, 256);
  ctx.fillStyle = '#2b2a28';
  for (let i = 0; i < 60; i++) {
    ctx.save();
    ctx.rotate((i / 60) * Math.PI * 2);
    if (i % 5) ctx.fillRect(-1.5, -232, 3, 12);
    else ctx.fillRect(-4, -232, 8, 28);
    ctx.restore();
  }
  ctx.font = '600 50px "Helvetica Neue", Arial, sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  for (let n = 1; n <= 12; n++) {
    const a = (n / 12) * Math.PI * 2;
    ctx.fillText(String(n), Math.sin(a) * 168, -Math.cos(a) * 168 + 3);
  }
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 8;
  return t;
}

/**
 * @param {THREE.Object3D} parent 部屋の group
 * @param {ReturnType<import('./textures.js').createTextures>} tex
 */
export function createRoomDecor(parent, tex) {
  const group = new THREE.Group();
  group.name = 'roomDecor';
  parent.add(group);
  const add = (geometry, material, x, y, z, to = group, shadow = true) => {
    const m = new THREE.Mesh(geometry, material);
    m.position.set(x, y, z);
    m.castShadow = shadow;
    m.receiveShadow = true;
    to.add(m);
    return m;
  };

  const darkWood = tex.material('walnut', { sizeX: 0.6, sizeY: 0.6, roughness: 1, normalScale: new THREE.Vector2(0.15, 0.15) });
  const paleWood = tex.material('walnut', { sizeX: 0.6, sizeY: 0.6, color: PALE_WOOD, roughness: 1, normalScale: new THREE.Vector2(0.15, 0.15) });
  const black = new THREE.MeshStandardMaterial({ color: 0x26241f, roughness: 0.45, metalness: 0.6 });
  const ceramic = new THREE.MeshStandardMaterial({ color: 0xe6dfd2, roughness: 0.35 });
  const clay = new THREE.MeshStandardMaterial({ color: 0xa9674a, roughness: 0.8 });
  const soil = new THREE.MeshStandardMaterial({ color: 0x2f241b, roughness: 1 });

  // --- ソファの後ろの壁：板張り（窓のある壁から、ビリヤードの部屋への出入り口の枠まで） --------
  {
    const z0 = ROOM.minZ;
    const z1 = EAST_DOOR.z - EAST_DOOR.width / 2 - 0.05;
    const material = tex.material('walnut', {
      uvInMeters: true, color: PALE_WOOD, roughness: 1, vertexColors: true, normalScale: new THREE.Vector2(0.16, 0.16),
    });
    const boards = add(boardsGeometry(z1 - z0, ROOM.height), material, ROOM.maxX, 0, (z0 + z1) / 2, group, false);
    boards.rotation.y = -Math.PI / 2;
  }

  // --- カーテン -------------------------------------------------------------
  // 掃き出し窓は、通り抜ける開口（x 1.6 まで）の外側に寄せておく。左の窓は窓台の端の外側
  const curtainMaterial = tex.material('linen', {
    uvInMeters: true, color: 0xd9cdb8, roughness: 1, side: THREE.DoubleSide, normalScale: new THREE.Vector2(0.3, 0.3),
  });
  const RAIL = 2.45;
  const hang = (centre, yaw, half, inner, seed) => {
    const g = new THREE.Group();
    g.position.copy(centre);
    g.rotation.y = yaw;
    const out = 0.135;                   // 壁からの出
    const W = 0.40;
    const rail = add(new THREE.CylinderGeometry(0.0125, 0.0125, (half + W + 0.08) * 2, 12), black, 0, RAIL, out, g);
    rail.rotation.z = Math.PI / 2;
    for (const s of [-1, 1]) {
      add(new THREE.SphereGeometry(0.024, 14, 10), black, s * (half + W + 0.09), RAIL, out, g, false);
      add(new THREE.BoxGeometry(0.014, 0.022, out), black, s * (half + W + 0.03), RAIL, out / 2, g, false);
      add(curtainGeometry(W, RAIL - 0.012, { seed: seed + s }), curtainMaterial, s * (half + W / 2 - inner), 0, out, g);
      for (let i = 0; i < 7; i++) {
        const ring = add(new THREE.TorusGeometry(0.019, 0.0028, 6, 14), black, s * (half + W / 2 - inner) + (i / 6 - 0.5) * W * 0.94, RAIL - 0.006, out, g, false);
        ring.rotation.y = Math.PI / 2;
      }
    }
    group.add(g);
  };
  hang(new THREE.Vector3(0, 0, ROOM.minZ), 0, 1.6, -0.05, 11);
  hang(new THREE.Vector3(ROOM.minX, 0, -0.7), Math.PI / 2, 0.9, -0.08, 23);

  // --- 絵 -------------------------------------------------------------------
  const picture = (kind, w, h, x, y, z, yaw) => {
    const g = new THREE.Group();
    g.position.set(x, y, z);
    g.rotation.y = yaw;
    const F = 0.022;
    const D = 0.03;
    for (const [bw, bh, px, py] of [[w + F * 2, F, 0, (h + F) / 2], [w + F * 2, F, 0, -(h + F) / 2], [F, h, (w + F) / 2, 0], [F, h, -(w + F) / 2, 0]]) {
      add(new THREE.BoxGeometry(bw, bh, D), darkWood, px, py, D / 2, g);
    }
    const face = add(new THREE.PlaneGeometry(w, h), new THREE.MeshStandardMaterial({ map: printTexture(kind), roughness: 0.9 }), 0, 0, 0.014, g, false);
    face.name = `picture-${kind}`;
    group.add(g);
  };
  picture('sea', 0.54, 0.717, 2.53, 1.55, ROOM.minZ, 0);
  picture('hills', 0.36, 0.478, ROOM.maxX - 0.007, 1.62, -1.08, -Math.PI / 2);

  // --- 時計（いまの時刻を指す） -----------------------------------------------
  {
    const g = new THREE.Group();
    g.position.set(2.25, 1.86, ROOM.maxZ);
    g.rotation.y = Math.PI;
    const rim = add(new THREE.TorusGeometry(0.155, 0.013, 12, 48), darkWood, 0, 0, 0.02, g);
    rim.scale.z = 1.6;
    const face = add(new THREE.CircleGeometry(0.155, 40), new THREE.MeshStandardMaterial({ map: clockTexture(), roughness: 0.7 }), 0, 0, 0.012, g, false);
    face.name = 'clockFace';
    const hands = [[0.085, 0.011], [0.128, 0.007]].map(([length, width], i) => {
      const geometry = new THREE.BoxGeometry(width, length, 0.002);
      geometry.translate(0, length / 2 - 0.018, 0);
      const hand = add(geometry, black, 0, 0, 0.018 + i * 0.003, g, false);
      hand.userData.mover = true;
      return hand;
    });
    const pin = add(new THREE.CylinderGeometry(0.008, 0.008, 0.008, 14), black, 0, 0, 0.022, g, false);
    pin.rotation.x = Math.PI / 2;
    // 見えているときだけ、描く前に針を合わせる
    face.onBeforeRender = () => {
      const now = new Date();
      const minutes = now.getMinutes() + now.getSeconds() / 60;
      hands[0].rotation.z = -((now.getHours() % 12) + minutes / 60) / 12 * Math.PI * 2;
      hands[1].rotation.z = -minutes / 60 * Math.PI * 2;
    };
    group.add(g);
  }

  // --- 観葉植物 -------------------------------------------------------------
  // 葉は 1 つの InstancedMesh にまとめる（鉢が増えても描画命令は増えない）
  const leaves = [];
  const _x = new THREE.Vector3();
  const _y = new THREE.Vector3();
  const _z = new THREE.Vector3();
  const UP = new THREE.Vector3(0, 1, 0);
  /** 葉を付ける。dir へ伸ばし、表をなるべく上へ */
  const leaf = (at, dir, length, width, color) => {
    _z.copy(dir).normalize();
    _x.crossVectors(UP, _z);
    if (_x.lengthSq() < 1e-4) _x.set(1, 0, 0);
    _x.normalize();
    _y.crossVectors(_z, _x);
    const matrix = new THREE.Matrix4().makeBasis(_x, _y, _z).scale(new THREE.Vector3(width, length, length)).setPosition(at);
    leaves.push({ matrix, color });
  };
  const stem = (points, r) => add(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(points), points.length * 5, r, 6), clay2, 0, 0, 0);
  const clay2 = new THREE.MeshStandardMaterial({ color: 0x6a5638, roughness: 0.9 });
  const pot = (x, y, z, r, h, material) => {
    const profile = [[0, 0], [r * 0.72, 0], [r * 0.78, h * 0.04], [r * 0.97, h * 0.86], [r, h * 0.94], [r, h], [r * 0.92, h], [r * 0.90, h * 0.86], [0, h * 0.86]].map(([a, b]) => new THREE.Vector2(a, b));
    add(new THREE.LatheGeometry(profile, 32), material, x, y, z);
    const top = add(new THREE.CircleGeometry(r * 0.9, 24), soil, x, y + h * 0.875, z, group, false);
    top.rotation.x = -Math.PI / 2;
  };
  const inside = (v) => {
    // 壁を突き抜けない
    v.x = Math.max(ROOM.minX + 0.03, Math.min(ROOM.maxX - 0.03, v.x));
    v.z = Math.max(ROOM.minZ + 0.03, Math.min(ROOM.maxZ - 0.03, v.z));
    return v;
  };

  // 床に置く背の高い鉢（二つの窓のあいだの隅）
  {
    const random = seeded(77);
    const X = ROOM.minX + 0.33;
    const Z = ROOM.minZ + 0.33;
    pot(X, 0, Z, 0.17, 0.32, ceramic);
    for (let s = 0; s < 3; s++) {
      const a = s * 2.1 + 0.4;
      const height = [1.62, 1.28, 0.98][s];
      const points = [0, 0.33, 0.66, 1].map((t) => new THREE.Vector3(
        X + Math.cos(a) * (0.03 + 0.13 * t * t) + 0.03 * t, 0.26 + (height - 0.26) * t, Z + Math.sin(a) * (0.03 + 0.13 * t * t) + 0.03 * t));
      stem(points, 0.010 - s * 0.0015);
      const curve = new THREE.CatmullRomCurve3(points);
      const n = 17 - s * 3;
      for (let i = 0; i < n; i++) {
        const t = 0.30 + 0.70 * (i / (n - 1));
        const at = curve.getPoint(t);
        const turn = i * 2.4 + s;
        const rise = -0.1 + 0.95 * t ** 3 + (random() - 0.5) * 0.25;
        const dir = new THREE.Vector3(Math.cos(turn), rise, Math.sin(turn));
        let length = (0.27 - 0.08 * t) * (0.85 + random() * 0.3);
        // 壁の側へ伸びる葉は、壁の手前で止まる長さにする
        const tip = at.clone().addScaledVector(dir.clone().normalize(), length);
        const over = inside(tip.clone()).distanceTo(tip);
        length = Math.max(0.09, length - over);
        leaf(at, dir, length, length * 0.56, new THREE.Color().setHSL(0.29 + random() * 0.035, 0.42, 0.17 + random() * 0.10 + (t > 0.9 ? 0.06 : 0)));
      }
    }
  }
  // 本棚の上から垂れるポトス
  {
    const random = seeded(31);
    const X = -2.22;
    const Y = 1.803;
    const Z = ROOM.maxZ - 0.19;
    pot(X, Y, Z, 0.085, 0.13, clay);
    for (let s = 0; s < 7; s++) {
      const a = -Math.PI / 2 + (s / 6 - 0.5) * 2.5;
      const drop = [0.18, 0.42, 0.30, 0.62, 0.36, 0.50, 0.22][s];
      const reach = 0.20;
      const front = Math.sin(a) * reach;
      const points = [
        new THREE.Vector3(X, Y + 0.12, Z), new THREE.Vector3(X + Math.cos(a) * 0.09, Y + 0.17, Z + front * 0.5),
        new THREE.Vector3(X + Math.cos(a) * 0.16, Y + 0.09, Z + front - 0.01), new THREE.Vector3(X + Math.cos(a) * 0.19, Y - drop * 0.5, Z + front - 0.025),
        new THREE.Vector3(X + Math.cos(a) * 0.21, Y - drop, Z + front - 0.02)];
      stem(points, 0.0028);
      const curve = new THREE.CatmullRomCurve3(points);
      const n = Math.round(6 + drop * 16);
      for (let i = 1; i <= n; i++) {
        const at = curve.getPoint(i / n);
        const turn = a + (i % 2 ? 1 : -1) * (0.5 + random() * 0.6);
        const size = 0.055 + random() * 0.03;
        leaf(at, new THREE.Vector3(Math.cos(turn), -0.35 - random() * 0.5, Math.min(-0.15, Math.sin(turn))), size, size * 0.85, new THREE.Color().setHSL(0.25 + random() * 0.04, 0.5, 0.24 + random() * 0.12));
      }
    }
  }
  // 左の窓台の、小さな多肉
  [[-0.98, clay, 0.27], [-0.42, ceramic, 0.38]].forEach(([z, material, hue], k) => {
    const x = ROOM.minX + 0.055;
    pot(x, 0.42, z, 0.042, 0.065, material);
    for (let i = 0; i < 22; i++) {
      const t = i / 21;
      const a = i * 2.4 + k;
      const size = 0.052 * (1 - t * 0.55);
      leaf(new THREE.Vector3(x, 0.478 + t * 0.012, z), new THREE.Vector3(Math.cos(a), 0.25 + t * 2.4, Math.sin(a)), size, size * 0.5, new THREE.Color().setHSL(hue, 0.25, 0.30 + t * 0.12));
    }
  });
  {
    const mesh = new THREE.InstancedMesh(leafGeometry(), new THREE.MeshStandardMaterial({ map: leafTexture(), roughness: 0.5, side: THREE.DoubleSide }), leaves.length);
    leaves.forEach((l, i) => { mesh.setMatrixAt(i, l.matrix); mesh.setColorAt(i, l.color); });
    mesh.name = 'houseplants';
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    mesh.computeBoundingSphere();
    group.add(mesh);
  }

  // --- ソファの横の小さな台 ---------------------------------------------------
  {
    const X = ROOM.maxX - 0.26;
    const Z = -0.93;
    const top = 0.52;
    add(new THREE.CylinderGeometry(0.205, 0.198, 0.022, 40), paleWood, X, top - 0.011, Z);
    for (let i = 0; i < 3; i++) {
      const a = i * Math.PI * 2 / 3 + 0.5;
      const leg = add(new THREE.CylinderGeometry(0.013, 0.009, 0.51, 10), paleWood, X + Math.cos(a) * 0.145, 0.25, Z + Math.sin(a) * 0.145);
      leg.rotation.set(Math.sin(a) * 0.13, 0, -Math.cos(a) * 0.13, 'XYZ');
      leg.rotation.x *= -1;
      leg.rotation.z *= -1;
    }
    // 読みかけの本 2 冊
    const cover = (color) => new THREE.MeshStandardMaterial({ color, roughness: 0.75 });
    const paper = new THREE.MeshStandardMaterial({ color: 0xe9e2d2, roughness: 0.95 });
    let y = top;
    for (const [w, d, h, yaw, color] of [[0.15, 0.21, 0.024, 0.35, 0x39556a], [0.13, 0.19, 0.018, 0.05, 0xb5563c]]) {
      const b = new THREE.Group();
      b.position.set(X - 0.055, y, Z - 0.05);
      b.rotation.y = yaw;
      add(new THREE.BoxGeometry(w, 0.0025, d), cover(color), 0, 0.00125, 0, b, false);
      add(new THREE.BoxGeometry(w, 0.0025, d), cover(color), 0, h - 0.00125, 0, b, false);
      add(new THREE.BoxGeometry(0.0025, h, d), cover(color), w / 2, h / 2, 0, b, false);
      add(new THREE.BoxGeometry(w - 0.008, h - 0.005, d - 0.008), paper, 0.002, h / 2, 0, b, false);
      group.add(b);
      y += h;
    }
    // マグカップ
    const mug = [[0, 0], [0.034, 0], [0.038, 0.004], [0.039, 0.085], [0.0365, 0.087], [0.035, 0.084], [0.034, 0.012], [0, 0.010]].map(([a, b]) => new THREE.Vector2(a, b));
    const glaze = new THREE.MeshStandardMaterial({ color: 0x5f7f86, roughness: 0.25 });
    add(new THREE.LatheGeometry(mug, 28), glaze, X + 0.02, top, Z + 0.11);
    const handle = add(new THREE.TorusGeometry(0.024, 0.0055, 8, 18, Math.PI), glaze, X - 0.017, top + 0.045, Z + 0.118, group, false);
    handle.rotation.set(0, 0.2, Math.PI / 2);
    const coffee = add(new THREE.CircleGeometry(0.035, 24), new THREE.MeshStandardMaterial({ color: 0x2a160c, roughness: 0.15 }), X + 0.02, top + 0.068, Z + 0.11, group, false);
    coffee.rotation.x = -Math.PI / 2;
  }

  // 床のかご（膝掛けを丸めて入れておく。ドアと出入り口のあいだの隅）
  {
    const X = ROOM.maxX - 1.05;
    const Z = ROOM.maxZ - 0.24;
    const wicker = tex.material('linen', { sizeX: 1.1, sizeY: 0.28, color: 0xb18a5a, roughness: 1, side: THREE.DoubleSide, normalScale: new THREE.Vector2(1.4, 1.4) });
    const wall = [[0, 0.004], [0.15, 0.004], [0.165, 0.02], [0.185, 0.15], [0.178, 0.27], [0.186, 0.285], [0.172, 0.285], [0.166, 0.26]].map(([a, b]) => new THREE.Vector2(a, b));
    add(new THREE.LatheGeometry(wall, 36), wicker, X, 0, Z);
    const throwMaterial = tex.material('wool', { uvInMeters: true, color: 0xc9a24f, roughness: 1, normalScale: new THREE.Vector2(0.8, 0.8) });
    for (const [dx, dy, dz, rx, ry] of [[-0.03, 0.22, 0.02, 0.2, 0.3], [0.05, 0.26, -0.02, -0.25, 1.2]]) {
      const roll = add(softBox(0.24, 0.13, 0.17, 0.06, 10, { puff: 0.02 }), throwMaterial, X + dx, dy, Z + dz);
      roll.rotation.set(rx, ry, 0.12);
    }
  }

  return { group };
}
