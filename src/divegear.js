import * as THREE from 'three';

/**
 * ダイビングの道具の形（divegame.js が女の子に付ける。タンクは浜の受付 diving.js にも並べる）。
 *
 *   タンク　　　……肩の丸いアルミの筒に、ラベルの帯・底の黒いゴム・バルブ・つまみ・ファーストステージ
 *   背中の装備　……背板・左右の浮き袋・タンクを留める帯 2 本・肩ひもと腰のベルト（体の形を測って沿わせる）
 *   レギュレーター……丸い本体・前のボタン・排気の口・マウスピース。ホースは右肩の上を通ってタンクへ（頭の動きについてくる）
 *   マスク　　　……ガラス・青い枠・鼻の入る袋・顔に沿う黒いゴム・左右の留め具・平たいベルト
 *   フィン　　　……つま先を包むゴムの靴と、先の広がった板（両側の厚いふち・まん中の溝・先の切れこみ）
 */
/** 材質とテクスチャは 1 回だけ作って、受付のタンクとも使い回す（潜るたびに作ると、消えずに残って増えていった） */
let shared = null;
const mats = () => (shared ??= {
  paint: new THREE.MeshStandardMaterial({ color: 0xf0b90c, roughness: 0.32, metalness: 0.15 }),
  metal: new THREE.MeshStandardMaterial({ color: 0xc9ced3, roughness: 0.24, metalness: 0.65 }),
  rubber: new THREE.MeshStandardMaterial({ color: 0x15171a, roughness: 0.72, side: THREE.DoubleSide }),
  cloth: new THREE.MeshStandardMaterial({ color: 0x1c222b, roughness: 0.92 }),
  strap: new THREE.MeshStandardMaterial({ color: 0x101215, roughness: 0.85 }),
  blue: new THREE.MeshStandardMaterial({ color: 0x1470c8, roughness: 0.38, metalness: 0.1, side: THREE.DoubleSide }),
  dark: new THREE.MeshStandardMaterial({ color: 0x23272d, roughness: 0.45, metalness: 0.1 }),
  label: new THREE.MeshStandardMaterial({ map: labelTexture(), roughness: 0.45 }),
  lens: new THREE.MeshStandardMaterial({ map: shineTexture(), transparent: true, roughness: 0.04, metalness: 0.1, depthWrite: false, side: THREE.DoubleSide }),
  dial: new THREE.MeshStandardMaterial({ color: 0xe9eee6, roughness: 0.2 }),
  light: new THREE.MeshBasicMaterial({ color: 0xf2fbff, fog: false }),
});
const mesh = (geo, mat, x = 0, y = 0, z = 0) => { const m = new THREE.Mesh(geo, mat); m.position.set(x, y, z); return m; };

/** 輪切り（同じ数の点の輪）をつないだ面 */
function loft(rings, { closed = true, caps = false } = {}) {
  const n = rings[0].length;
  const pos = rings.flat().flatMap((p) => [p.x, p.y, p.z]);
  const index = [];
  const cols = closed ? n : n - 1;
  for (let r = 0; r + 1 < rings.length; r++) for (let i = 0; i < cols; i++) {
    const a = r * n + i;
    const b = r * n + (i + 1) % n;
    index.push(a, b, a + n, b, b + n, a + n);
  }
  if (caps) for (const r of [0, rings.length - 1]) for (let i = 1; i + 1 < n; i++) index.push(r * n, r * n + (r ? i : i + 1), r * n + (r ? i + 1 : i));
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setIndex(index);
  g.computeVertexNormals();
  return g;
}
/** 平たい帯。points に沿って、centers から外を向く面に置く */
function ribbon(points, outward, width, thick, closed = false) {
  const curve = new THREE.CatmullRomCurve3(points, closed, 'centripetal');
  const N = points.length * 5;
  const rings = [];
  const t = new THREE.Vector3();
  for (let i = 0; i <= N; i++) {
    const p = curve.getPoint(i / N);
    curve.getTangent(i / N, t);
    const n = outward(p).addScaledVector(t, -outward(p).dot(t)).normalize();
    const w = new THREE.Vector3().crossVectors(t, n).normalize();
    rings.push([[-1, 0], [-0.85, 1], [0.85, 1], [1, 0]].map(([a, b]) => p.clone().addScaledVector(w, a * width / 2).addScaledVector(n, b * thick)));
  }
  const g = loft(rings);
  return g;
}

function labelTexture() {
  const c = document.createElement('canvas');
  c.width = 1024; c.height = 256;
  const x = c.getContext('2d');
  x.fillStyle = '#f4f4ee'; x.fillRect(0, 0, 1024, 256);
  x.fillStyle = '#1b6e3c'; x.fillRect(0, 0, 1024, 34); x.fillRect(0, 222, 1024, 34);
  x.fillStyle = '#1a1d20'; x.textAlign = 'center';
  for (const cx of [256, 768]) {
    x.font = 'bold 104px sans-serif'; x.fillText('AIR', cx, 142);
    x.font = '30px sans-serif'; x.fillText('10 L  ・  20 MPa', cx, 194);
  }
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 4;
  return t;
}

/** マスクのガラスの、うっすら見える斜めの光の帯 */
function shineTexture() {
  const c = document.createElement('canvas');
  c.width = 128; c.height = 64;
  const x = c.getContext('2d');
  x.fillStyle = 'rgba(150,215,240,0.05)'; x.fillRect(0, 0, 128, 64);
  x.transform(1, 0, -0.5, 1, 30, 0);
  x.fillStyle = 'rgba(255,255,255,0.14)'; x.fillRect(2, 0, 6, 64); x.fillRect(12, 0, 2, 64); x.fillRect(118, 0, 5, 64);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

/** タンク（まん中が原点、上が +Y、長さ 0.46 とバルブ） */
export function createTank(M = mats()) {
  const g = new THREE.Group();
  const V = (r, y) => new THREE.Vector2(r, y);
  g.add(mesh(new THREE.LatheGeometry([V(0.001, -0.226), V(0.05, -0.226), V(0.072, -0.216), V(0.081, -0.198), V(0.083, -0.18), V(0.083, 0.13), V(0.0825, 0.14)], 32), M.paint));
  // 肩は地の金属
  g.add(mesh(new THREE.LatheGeometry([V(0.0825, 0.139), V(0.08, 0.158), V(0.072, 0.18), V(0.058, 0.199), V(0.041, 0.212), V(0.028, 0.218), V(0.025, 0.226), V(0.025, 0.24), V(0.001, 0.24)], 32), M.metal));
  // 底のゴム
  g.add(mesh(new THREE.LatheGeometry([V(0.001, -0.232), V(0.07, -0.232), V(0.084, -0.222), V(0.087, -0.205), V(0.087, -0.172), V(0.0835, -0.168)], 32), M.rubber));
  g.add(mesh(new THREE.CylinderGeometry(0.0836, 0.0836, 0.1, 32, 1, true).rotateY(Math.PI / 2), M.label, 0, 0.06));     // 文字を後ろへ
  // バルブ：横向きの本体と、つまみ（溝つき）
  g.add(mesh(new THREE.CylinderGeometry(0.016, 0.019, 0.05, 16), M.metal, 0, 0.262));
  const cross = mesh(new THREE.CylinderGeometry(0.011, 0.011, 0.075, 14), M.metal, 0.022, 0.272);
  cross.rotation.z = Math.PI / 2;
  g.add(cross);
  const knob = new THREE.Shape();
  for (let i = 0; i <= 48; i++) { const a = i / 48 * Math.PI * 2; const r = 0.0175 + 0.0018 * Math.cos(a * 8); knob[i ? 'lineTo' : 'moveTo'](Math.cos(a) * r, Math.sin(a) * r); }
  const grip = mesh(new THREE.ExtrudeGeometry(knob, { depth: 0.016, bevelEnabled: true, bevelSize: 0.0015, bevelThickness: 0.002, bevelSegments: 2 }), M.rubber, 0.058, 0.272);
  grip.rotation.y = Math.PI / 2;
  g.add(grip);
  return g;
}

/** マスク。原点は両目の真ん中、+Z が前。strapRadius(angle) は頭と髪の外側の半径、eyes は頭の骨から見た目の位置 */
function createMask(M, eyes, strapRadius) {
  const g = new THREE.Group();
  const N = 72;
  /** 角の丸い横長の輪。下のまん中は、鼻を通すために上へくぼむ。z は関数でもよい */
  const ring = (w, h, z, notch = 0, drop = 0) => Array.from({ length: N }, (_, i) => {
    const a = i / N * Math.PI * 2;
    const c = Math.cos(a);
    const s = Math.sin(a);
    const x = Math.sign(c) * Math.abs(c) ** 0.55 * w;
    let y = Math.sign(s) * Math.abs(s) ** 0.62 * h + drop;
    if (s < 0) y += notch * Math.exp(-((x / 0.017) ** 2)) - Math.abs(x / w) * 0.003;
    return new THREE.Vector3(x, y, typeof z === 'function' ? z(x, y) : z);
  });
  // 枠：ガラスのふちを囲む、少し丸い青い輪
  g.add(mesh(loft([ring(0.0645, 0.0325, 0.041, 0.017), ring(0.066, 0.034, 0.0455, 0.017), ring(0.0705, 0.0385, 0.046, 0.016), ring(0.074, 0.042, 0.043, 0.015), ring(0.0745, 0.0425, 0.036, 0.014)]), M.blue));
  // 顔に沿うゴム：こめかみへ向かって後ろへ回りこむ
  const face = (x) => 0.016 - 0.045 * (Math.abs(x) / 0.078) ** 2.2;
  g.add(mesh(loft([ring(0.0735, 0.0415, 0.04, 0.014), ring(0.0725, 0.0405, 0.033, 0.012), ring(0.0755, 0.0435, (x) => 0.024 - 0.022 * (x / 0.076) ** 2, 0.008), ring(0.0785, 0.047, face, 0.004), ring(0.0765, 0.0455, (x) => face(x) - 0.004, 0.004)]), M.rubber));
  // 鼻の袋
  const nose = mesh(new THREE.SphereGeometry(1, 20, 14), M.rubber, 0, -0.031, 0.03);
  nose.scale.set(0.0165, 0.0175, 0.026);
  g.add(nose);
  // ガラス
  const outline = ring(0.0655, 0.0335, 0, 0.017);
  const lensGeo = new THREE.ShapeGeometry(new THREE.Shape(outline.map((p) => new THREE.Vector2(p.x, p.y))));
  const uv = lensGeo.attributes.uv;
  for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) / 0.131 + 0.5, uv.getY(i) / 0.067 + 0.5);
  const lens = mesh(lensGeo, M.lens, 0, 0, 0.0425);
  lens.renderOrder = 2;
  g.add(lens);
  // 左右の留め具と、頭の後ろへ回る平たいベルト
  const SIDE = -0.012;
  for (const s of [-1, 1]) {
    const buckle = mesh(new THREE.BoxGeometry(0.007, 0.02, 0.026), M.dark, s * 0.0795, 0.002, 0.008);
    buckle.rotation.y = s * -0.14;
    g.add(buckle);
    const pin = mesh(new THREE.CylinderGeometry(0.0035, 0.0035, 0.022, 10), M.metal, s * 0.083, 0.002, -0.001);
    g.add(pin);
  }
  const belt = [new THREE.Vector3(0.081, 0.002, 0.004)];
  const first = Math.atan2(0.084, eyes.z + SIDE - 0.02);
  for (let i = 0; i <= 14; i++) {
    const a = first + (Math.PI * 2 - first * 2) * i / 14;     // 0 が顔の前、π が後ろ
    const r = strapRadius(a) + 0.002;
    belt.push(new THREE.Vector3(Math.sin(a) * r, 0.002 + 0.012 * (1 - Math.cos(a)) / 2, Math.cos(a) * r - eyes.z));
  }
  belt.push(new THREE.Vector3(-0.081, 0.002, 0.004));
  g.add(mesh(ribbon(belt, (p) => new THREE.Vector3(p.x, 0, p.z + eyes.z), 0.017, 0.0028), M.rubber));
  // ヘッドライト（夜だけ）：右の留め具の上に付けた、小さな筒のライト
  const lamp = new THREE.Group();
  lamp.name = 'DiveLamp';
  const V = (r, y) => new THREE.Vector2(r, y);
  const tube = mesh(new THREE.LatheGeometry([V(0.001, -0.032), V(0.009, -0.032), V(0.0105, -0.029), V(0.0105, 0.012), V(0.0135, 0.018), V(0.0145, 0.024), V(0.0145, 0.032), V(0.0125, 0.032), V(0.0115, 0.027)], 24), M.dark);
  tube.rotation.x = Math.PI / 2;
  const band = mesh(new THREE.TorusGeometry(0.0108, 0.0013, 6, 24), M.blue, 0, 0, 0.004);
  const glow = mesh(new THREE.CircleGeometry(0.0118, 24), M.light, 0, 0, 0.0285);
  glow.name = 'DiveLampGlass';
  lamp.add(tube, band, glow, mesh(new THREE.BoxGeometry(0.01, 0.012, 0.022), M.dark, 0.006, -0.011, 0));
  lamp.position.set(-0.0925, 0.022, 0.012);
  lamp.visible = false;
  g.add(lamp);
  g.userData.lamp = lamp;
  g.position.set(0, eyes.y - 0.002, eyes.z);
  return g;
}

/** セカンドステージ（口にくわえる所）。原点は口の前、+Z が前。hose はホースの付け根（装着した人の右） */
function createSecondStage(M) {
  const g = new THREE.Group();
  const V = (r, y) => new THREE.Vector2(r, y);
  const body = mesh(new THREE.LatheGeometry([V(0.001, -0.016), V(0.018, -0.016), V(0.027, -0.01), V(0.0305, 0), V(0.0305, 0.007), V(0.028, 0.011), V(0.0255, 0.012)], 28), M.dark);
  body.rotation.x = Math.PI / 2;
  g.add(body);
  // 前のカバーと、押すボタン（輪の溝）
  const cover = mesh(new THREE.LatheGeometry([V(0.0255, 0.0115), V(0.024, 0.014), V(0.0215, 0.0135), V(0.02, 0.0155), V(0.0172, 0.0145), V(0.0158, 0.0165), V(0.013, 0.0155), V(0.0118, 0.018), V(0.006, 0.0192), V(0.0005, 0.0195)], 28), M.rubber);
  cover.rotation.x = Math.PI / 2;
  g.add(cover);
  const ringOf = mesh(new THREE.TorusGeometry(0.0272, 0.0014, 8, 32), M.blue, 0, 0, 0.0115);
  g.add(ringOf);
  // 排気の口（下の左右へ）
  const tee = mesh(new THREE.CapsuleGeometry(0.0085, 0.032, 4, 10), M.rubber, 0, -0.03, -0.004);
  tee.rotation.z = Math.PI / 2;
  tee.scale.z = 1.2;
  g.add(tee);
  // マウスピース
  const bite = mesh(new THREE.CapsuleGeometry(0.0075, 0.014, 4, 10), M.rubber, 0, 0, -0.022);
  bite.rotation.z = Math.PI / 2;
  bite.scale.z = 1.9;
  g.add(bite);
  const joint = mesh(new THREE.CylinderGeometry(0.0072, 0.0072, 0.016, 12), M.metal, -0.035, 0, 0);
  joint.rotation.z = Math.PI / 2;
  g.add(joint);
  const hose = new THREE.Object3D();
  hose.position.set(-0.043, 0, 0);
  g.add(hose);
  return { group: g, hose };
}

/** フィン。toe は足の骨から見たつま先（靴の先のまん中）、half は靴の半分の幅 */
function createFin(M, { toe, half, slice, reach, heel }, side) {
  const fin = new THREE.Group();
  const g = new THREE.Group();
  fin.add(g);
  const len = 0.40;
  // 足の骨からつま先へ向かう軸。つま先の上がった靴・ヒールでも、靴の向きへまっすぐ伸びる
  g.position.copy(toe);
  g.rotation.x = Math.atan2(-toe.y * 0.55, toe.z);
  const oval = (w, h, z, y = 0, flat = 0.8) => Array.from({ length: 28 }, (_, i) => { const a = i / 28 * Math.PI * 2; const c = Math.cos(a); const s = Math.sin(a); return new THREE.Vector3(Math.sign(c) * Math.abs(c) ** flat * w, y + Math.sign(s) * Math.abs(s) ** flat * h, z); });
  const w = half + 0.008;
  // 靴の部分：甲の途中から、つま先の先まで。ブーツの断面を測って沿わせる（足の骨から見た座標）
  g.updateMatrix();
  const fit = (back, grow) => { const s = slice(toe.z - back); return oval(s.w + grow, s.h + grow, toe.z - back, s.y, 0.85).map((p) => p.setX(p.x + s.x)); };
  const ahead = (ring) => ring.map((p) => p.applyMatrix4(g.matrix));
  fin.add(mesh(loft([fit(0.098, 0.0015), fit(0.1, 0.006), fit(0.096, 0.008), fit(0.075, 0.006), fit(0.05, 0.006), fit(0.025, 0.006), ahead(oval(w * 1.0, 0.018, 0.016)), ahead(oval(w * 0.9, 0.009, 0.05))], { caps: false }), M.rubber));
  // かかとのバンド：靴の部分の両わきから、かかとの後ろを回る
  const s0 = slice(toe.z - 0.09);
  const hs = slice(heel.z + 0.025);
  // 足のわきに沿う点（バンドの高さの幅を測る）
  const beside = (k, t) => { const z = THREE.MathUtils.lerp(toe.z - 0.088, heel.z + 0.028, t); const y = THREE.MathUtils.lerp(s0.y + 0.002, heel.y, t); return new THREE.Vector3(hs.x + k * (reach(k, z, y) + 0.0035), y, z); };
  const strap = [...[0, 0.35, 0.7, 1].map((t) => beside(-1, t)), new THREE.Vector3(hs.x - hs.w * 0.6, heel.y, heel.z + 0.006), new THREE.Vector3(hs.x, heel.y, heel.z - 0.003), new THREE.Vector3(hs.x + hs.w * 0.6, heel.y, heel.z + 0.006), ...[1, 0.7, 0.35, 0].map((t) => beside(1, t))];
  const side0 = (k) => beside(k, 0);
  fin.add(mesh(ribbon(strap, (p) => new THREE.Vector3(p.x - hs.x, 0, Math.min(0, p.z - heel.z - 0.03)), 0.02, 0.004), M.rubber));
  for (const k of [-1, 1]) fin.add(mesh(new THREE.BoxGeometry(0.008, 0.024, 0.026), M.dark, side0(k).x, side0(k).y, side0(k).z));
  // 板：先へ広がり、先のふちは浅い V。両側のふちは厚く、まん中に柔らかい溝
  const W = (t) => w * 0.95 + (0.098 - w * 0.95) * THREE.MathUtils.smoothstep(t, 0, 0.75);
  const sag = (t) => -0.02 * t * t;
  const cols = 24;
  const rows = 14;
  const face = (up) => Array.from({ length: rows + 1 }, (_, r) => Array.from({ length: cols + 1 }, (_, i) => {
    const u = i / cols * 2 - 1;
    const t = r / rows;
    const tip = 1 - 0.12 * (1 - Math.abs(u)) ** 1.3 - 0.05 * Math.max(0, Math.abs(u) - 0.8) / 0.2;
    const ribs = 0.0022 * (Math.exp(-(((Math.abs(u) - 0.38) / 0.05) ** 2)) + Math.exp(-(((Math.abs(u) - 0.68) / 0.05) ** 2))) * (1 - t * 0.5);
    const channel = -0.0012 * Math.exp(-((u / 0.2) ** 2));
    return new THREE.Vector3(u * W(t), sag(t) + up * (0.0026 * (1 - t * 0.5) + ribs + channel), 0.02 + t * tip * len);
  }));
  const top = face(1);
  const bottom = face(-1);
  g.add(mesh(loft(top, { closed: false }), M.blue));
  g.add(mesh(loft(bottom, { closed: false }), M.blue));
  // 先の切り口
  g.add(mesh(loft([top[rows], bottom[rows]], { closed: false }), M.blue));
  for (const s of [-1, 1]) {
    const rail = new THREE.CatmullRomCurve3(Array.from({ length: 9 }, (_, i) => { const t = i / 8 * 0.95; return new THREE.Vector3(s * W(t), sag(t), t * len); }));
    const tube = mesh(new THREE.TubeGeometry(rail, 24, 0.0062, 8), M.rubber);
    g.add(tube);
  }
  fin.userData.side = side;
  return fin;
}

/** 曲がるホース：毎コマ、points（親から見た点）を通るように形を直す */
function createHose(M, radius = 0.0062, rows = 28, sides = 8) {
  const pos = new THREE.BufferAttribute(new Float32Array((rows + 1) * sides * 3), 3);
  const nor = new THREE.BufferAttribute(new Float32Array((rows + 1) * sides * 3), 3);
  const index = [];
  for (let r = 0; r < rows; r++) for (let i = 0; i < sides; i++) { const a = r * sides + i; const b = r * sides + (i + 1) % sides; index.push(a, a + sides, b, b, a + sides, b + sides); }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', pos);
  g.setAttribute('normal', nor);
  g.setIndex(index);
  const m = new THREE.Mesh(g, M.rubber);
  m.frustumCulled = false;
  const curve = new THREE.CatmullRomCurve3([], false, 'centripetal');
  const p = new THREE.Vector3();
  const t = new THREE.Vector3();
  const u = new THREE.Vector3();
  const w = new THREE.Vector3();
  return {
    mesh: m,
    set(points) {
      curve.points = points;
      for (let r = 0; r <= rows; r++) {
        curve.getPoint(r / rows, p);
        curve.getTangent(r / rows, t);
        u.set(0.3, 0.2, 1).addScaledVector(t, -(0.3 * t.x + 0.2 * t.y + t.z)).normalize();
        w.crossVectors(t, u);
        for (let i = 0; i < sides; i++) {
          const a = i / sides * Math.PI * 2;
          const c = Math.cos(a);
          const s = Math.sin(a);
          const k = r * sides + i;
          nor.setXYZ(k, u.x * c + w.x * s, u.y * c + w.y * s, u.z * c + w.z * s);
          pos.setXYZ(k, p.x + nor.getX(k) * radius, p.y + nor.getY(k) * radius, p.z + nor.getZ(k) * radius);
        }
      }
      pos.needsUpdate = nor.needsUpdate = true;
    },
  };
}

/** 靴の先（足の骨から見た位置）と、半分の幅を測る */
function measureShoe(vrm, side) {
  const raw = vrm.humanoid.getRawBoneNode(`${side}Foot`);
  const at = new THREE.Vector3();
  const box = new THREE.Box3();
  const tip = new THREE.Box3();
  const p = new THREE.Vector3();
  const found = [];
  const booted = vrm.scene.getObjectByName('DiveSuit')?.visible;      // ウェットスーツのブーツに合わせる
  vrm.scene.traverse((o) => {
    if (!o.isSkinnedMesh || !o.skeleton.bones.includes(raw) || (booted && o.name !== 'DiveSuit')) return;
    const mine = new Set();
    raw.traverse((b) => { const i = o.skeleton.bones.indexOf(b); if (i >= 0) mine.add(i); });
    at.setFromMatrixPosition(o.skeleton.boneInverses[o.skeleton.bones.indexOf(raw)].clone().invert());
    const { position, skinIndex, skinWeight } = o.geometry.attributes;
    for (let i = 0; i < position.count; i++) {
      let w = 0;
      for (let k = 0; k < 4; k++) if (mine.has(skinIndex.getComponent(i, k))) w += skinWeight.getComponent(i, k);
      if (w < 0.6) continue;
      found.push(p.fromBufferAttribute(position, i).applyMatrix4(o.bindMatrix).sub(at).clone());
    }
  });
  for (const q of found) box.expandByPoint(q);
  // つま先への向きに切った断面（まん中 x・y と、半分の幅・高さ）
  const slice = (z) => {
    const b = new THREE.Box3();
    for (const q of found) if (Math.abs(q.z - z) < 0.014) b.expandByPoint(q);
    if (b.isEmpty()) return { x: 0, y: -0.045, w: 0.042, h: 0.03 };
    // 足首の高さまで含めない（甲の高さは 7cm まで）
    const top = Math.min(b.max.y, b.min.y + 0.07);
    return { x: (b.min.x + b.max.x) / 2, y: (b.min.y + top) / 2, w: (b.max.x - b.min.x) / 2, h: (top - b.min.y) / 2 };
  };
  if (box.isEmpty()) return { toe: new THREE.Vector3(0, -0.06, 0.13), half: 0.045, slice, reach: () => 0.042, heel: new THREE.Vector3(0, -0.05, -0.05) };
  /** 奥行き z・高さ y の所の、まん中（かかとの x）から外側（k = ±1）までの幅 */
  const reach = (k, z, y) => { const mid = slice(box.min.z + 0.025).x; let far = 0; for (const q of found) if (Math.abs(q.z - z) < 0.014 && Math.abs(q.y - y) < 0.016) far = Math.max(far, (q.x - mid) * k); return far || 0.035; };
  const back = new THREE.Box3();
  for (const q of found) if (q.z < box.min.z + 0.03) back.expandByPoint(q);
  const heelY = Math.min(back.max.y, back.min.y + 0.028);
  // バンドの高さでの、かかとの後ろの面
  let heelZ = 0;
  for (const q of found) if (Math.abs(q.y - heelY) < 0.014) heelZ = Math.min(heelZ, q.z);
  const heel = new THREE.Vector3(0, heelY, heelZ);
  for (const q of found) if (q.z > box.max.z - 0.05) tip.expandByPoint(q);
  return { toe: new THREE.Vector3((tip.min.x + tip.max.x) / 2, (tip.min.y + tip.max.y) / 2, box.max.z), half: THREE.MathUtils.clamp((tip.max.x - tip.min.x) / 2, 0.03, 0.055), slice, reach, heel };
}

/**
 * 女の子に道具を付ける
 * @param {object} o
 * @param {import('@pixiv/three-vrm').VRM} o.vrm
 * @param {ReturnType<import('./divebody.js').measureTorso>} o.torso
 * @param {(y: number) => (angle: number) => number} o.headOutline 頭と髪の外側の形
 */
export function createDiveGear({ vrm, torso, headOutline }) {
  const bone = (n) => vrm.humanoid.getNormalizedBoneNode(n);
  const M = mats();
  const parts = [];
  const add = (parent, obj) => { if (parent) { parent.add(obj); parts.push(obj); } };
  const V = (x, y, z) => new THREE.Vector3(x, y, z);
  const chest = bone('chest') ?? bone('upperChest') ?? bone('spine');
  const back = (x, y) => torso.back(x, y) ?? -0.08;
  const front = (x, y) => torso.front(x, y) ?? 0.08;

  // --- 背中：背板・浮き袋・タンク（背中のいちばん出ている所の、髪のぶんだけ後ろ） ---
  let zb = 0;
  for (let y = -0.16; y <= 0.1; y += 0.02) for (const x of [-0.08, 0, 0.08]) zb = Math.min(zb, back(x, y));
  const pack = new THREE.Group();
  const PLATE_Y = -0.02;
  const board = new THREE.Shape();
  board.moveTo(-0.07, -0.17); board.lineTo(0.07, -0.17); board.quadraticCurveTo(0.1, -0.17, 0.1, -0.13); board.lineTo(0.085, 0.13);
  board.quadraticCurveTo(0.08, 0.16, 0.05, 0.16); board.lineTo(-0.05, 0.16); board.quadraticCurveTo(-0.08, 0.16, -0.085, 0.13); board.lineTo(-0.1, -0.13); board.quadraticCurveTo(-0.1, -0.17, -0.07, -0.17);
  const plate = mesh(new THREE.ExtrudeGeometry(board, { depth: 0.012, bevelEnabled: true, bevelSize: 0.006, bevelThickness: 0.006, bevelSegments: 3, curveSegments: 6 }), M.cloth, 0, PLATE_Y, zb - 0.05);
  pack.add(plate);
  for (const s of [-1, 1]) {
    const wing = mesh(new THREE.CapsuleGeometry(0.042, 0.19, 6, 14), M.cloth, s * 0.108, PLATE_Y - 0.02, zb - 0.062);
    wing.scale.z = 0.62;
    wing.rotation.z = s * 0.06;
    pack.add(wing);
    const pipe = mesh(new THREE.CapsuleGeometry(0.0035, 0.21, 3, 6), M.blue, s * 0.137, PLATE_Y - 0.02, zb - 0.082);
    pipe.rotation.z = s * 0.06;
    pack.add(pipe);
  }
  const tank = createTank(M);
  const tz = zb - 0.056 - 0.088;
  tank.position.set(0, 0.0, tz);
  pack.add(tank);
  for (const y of [-0.09, 0.008]) {
    pack.add(mesh(new THREE.CylinderGeometry(0.0865, 0.0865, 0.034, 32, 1, true), M.strap, 0, y, tz));
    pack.add(mesh(new THREE.BoxGeometry(0.036, 0.04, 0.012), M.dark, 0.05, y, tz - 0.073).rotateY(Math.PI - 0.6));
  }
  // ファーストステージ（バルブの前）
  const stage = mesh(new THREE.CylinderGeometry(0.017, 0.017, 0.045, 18), M.metal, -0.03, 0.272, tz);
  stage.rotation.z = Math.PI / 2;
  pack.add(stage);
  const cap = mesh(new THREE.CylinderGeometry(0.0185, 0.0185, 0.012, 18), M.dark, -0.056, 0.272, tz);
  cap.rotation.z = Math.PI / 2;
  pack.add(cap);

  // --- 肩ひも（背板の上 → 肩 → 胸の横 → わきの下 → 背板）と、腰のベルト ---
  const OFF = 0.006;
  const out = (p) => V(p.x * 0.6, Math.max(0, p.y - 0.06) * 1.6, p.z + 0.01);
  for (const s of [-1, 1]) {
    const x = s * 0.078;
    const wide = [-0.018, 0, 0.018];      // ひもの幅。いちばん出ている所に合わせる
    const top = Math.max(...wide.map((dx) => torso.top(x + dx)).filter(Number.isFinite));
    const over = (side, y) => { const L = wide.map((dx) => torso[side](x + dx, y)).filter(Number.isFinite); return L.length ? (side === 'back' ? Math.min(...L) - OFF : Math.max(...L) + OFF) : null; };
    const pts = [V(x * 0.9, 0.05, zb - 0.036), V(x * 0.95, top - 0.05, back(x, top - 0.05) - OFF - 0.012)];
    const zm = (back(x, top - 0.015) + front(x, top - 0.015)) / 2;
    for (const y of [top - 0.03, top - 0.014]) { const z = over('back', y); if (z !== null) pts.push(V(x, y + 0.003, z)); }
    pts.push(V(x, top + OFF, zm));
    for (const y of [top - 0.01, top - 0.022]) { const z = over('front', y); if (z !== null) pts.push(V(x, y + 0.003, z)); }
    // 胸の前：ひもの幅のなかで、いちばん出ている所に合わせる（斜めの面で埋まらないように、こまかく）
    const high = (px, y) => Math.max(...[-0.018, 0, 0.018].flatMap((dx) => [-0.01, 0.01].map((dy) => front(px + dx, y + dy))));
    for (let y = top - 0.04; y > -0.07; y -= 0.028) { const kx = 1 + 0.42 * THREE.MathUtils.clamp((top - 0.04 - y) / (top + 0.02), 0, 1) ** 1.6; pts.push(V(x * kx, y, high(x * kx, y) + OFF)); }
    const edge = torso.side(-0.11);
    const mid = (back(s * edge * 0.9, -0.11) + front(s * edge * 0.9, -0.11)) / 2;
    pts.push(V(s * (edge + OFF), -0.105, mid), V(s * 0.1, -0.12, zb - 0.036));
    pack.add(mesh(ribbon(pts, out, 0.032, 0.004), M.strap));
    // 留め具
    const by = 0.045;
    const clip = mesh(new THREE.BoxGeometry(0.04, 0.02, 0.008), M.dark, x * 1.1, by, front(x * 1.1, by) + OFF + 0.005);
    clip.rotation.x = -0.1;
    pack.add(clip);
  }
  const WY = -0.15;
  const edge = torso.side(WY) + OFF;
  const zc = (back(0, WY) + front(0, WY)) / 2;
  // 腰まわりの断面を、外側だけ（凸包）で一周する。くぼみへは沿わず、体にも埋まらない
  const waist = [];
  for (let x = -0.22; x <= 0.221; x += 0.01) for (const y of [WY - 0.018, WY, WY + 0.018]) for (const z of [torso.front(x, y), torso.back(x, y)]) if (Number.isFinite(z)) waist.push([x, z]);
  for (const y of [WY - 0.018, WY + 0.018]) for (const k of [-1, 1]) waist.push([k * torso.side(y), zc]);
  waist.sort((a, b) => a[0] - b[0] || a[1] - b[1]);
  const half = (L) => { const h = []; for (const p of L) { while (h.length > 1) { const [a, b] = h.slice(-2); if ((b[0] - a[0]) * (p[1] - a[1]) - (b[1] - a[1]) * (p[0] - a[0]) > 0) break; h.pop(); } h.push(p); } return h.slice(0, -1); };
  const hull = [...half(waist), ...half([...waist].reverse())];
  const belt = Array.from({ length: 28 }, (_, i) => {
    const a = i / 28 * Math.PI * 2;
    const [dx, dz] = [Math.sin(a), Math.cos(a)];
    let far = 0.1;
    hull.forEach((p, k) => {
      const q = hull[(k + 1) % hull.length];
      const [ex, ez] = [q[0] - p[0], q[1] - p[1]];
      const det = dx * ez - dz * ex;
      if (Math.abs(det) < 1e-9) return;
      const t = (p[0] * ez - (p[1] - zc) * ex) / det;
      const u = (p[0] * dz - (p[1] - zc) * dx) / det;
      if (t > 0 && u >= -0.001 && u <= 1.001) far = t;
    });
    return V(dx * (far + OFF), WY, zc + dz * (far + OFF));
  });
  pack.add(mesh(ribbon(belt, (p) => V(p.x, 0, p.z - zc), 0.036, 0.004, true), M.strap));
  const buckle = mesh(new THREE.BoxGeometry(0.05, 0.042, 0.01), M.dark, 0, WY, front(0, WY) + OFF + 0.006);
  pack.add(buckle);
  add(chest, pack);

  // --- 顔 ---
  // 頭の骨から目までの高さ・奥行きはモデルごとに違う（高さ 1.6〜4.9cm、前 8.4〜10.8cm）ので、目の骨の真ん中を基準に置く
  const eyes = V(0, 0.03, 0.095);
  const [leftEye, rightEye] = [bone('leftEye'), bone('rightEye')];
  if (leftEye && rightEye) eyes.addVectors(leftEye.position, rightEye.position).multiplyScalar(0.5);
  const mask = createMask(M, eyes, headOutline(eyes.y + 0.008));
  add(bone('head'), mask);
  const { lamp } = mask.userData;
  const second = createSecondStage(M);
  second.group.position.set(0, eyes.y - 0.068, eyes.z + 0.052);
  add(bone('head'), second.group);

  // --- ホース：ファーストステージから右肩の上を通って口へ。もう 1 本は左の腰の計器へ ---
  const hose = createHose(M);
  add(chest, hose.mesh);
  const shoulder = torso.top(-0.12);
  const line = [V(-0.035, 0.258, tz + 0.014), V(-0.1, 0.262, tz + 0.05), V(-0.165, shoulder + 0.05, zb + 0.03), V(-0.15, shoulder + 0.05, 0.09), V(0, 0, 0)];
  const gauge = createHose(M, 0.005);
  add(chest, gauge.mesh);
  const gx = torso.side(-0.12) + 0.02;
  gauge.set([V(0.03, 0.258, tz + 0.012), V(0.13, 0.2, tz + 0.03), V(0.16, 0.02, zb - 0.03), V(gx + 0.01, -0.1, 0), V(gx, -0.2, 0.05)]);
  const dial = new THREE.Group();
  const face = mesh(new THREE.CylinderGeometry(0.021, 0.021, 0.014, 22), M.rubber);
  const glass = mesh(new THREE.CylinderGeometry(0.0165, 0.0165, 0.001, 22), M.dial, 0, 0.0075);
  dial.add(face, glass);
  dial.rotation.set(Math.PI / 2 - 0.2, 0, -0.3);
  dial.position.set(gx, -0.215, 0.055);
  add(chest, dial);

  // --- 足 ---
  for (const side of ['left', 'right']) add(bone(`${side}Foot`), createFin(M, measureShoe(vrm, side), side));

  const end = V(0, 0, 0);
  return {
    /** ホースを口の位置へ合わせる */
    update() {
      second.hose.updateWorldMatrix(true, false);
      chest.updateWorldMatrix(true, false);
      end.setFromMatrixPosition(second.hose.matrixWorld);
      chest.worldToLocal(end);
      line[4].copy(end);
      line[3].set(Math.min(-0.13, end.x - 0.08), (shoulder + 0.05 + end.y) / 2, Math.max(0.05, end.z - 0.03));
      hose.set(line);
    },
    /** マスクのヘッドライト（夜）を付ける・外す */
    setLamp(v) { lamp.visible = Boolean(v); },
    /** ヘッドライトの先の位置と向き（ワールド）。付けていなければ false */
    lampPose(pos, dir) {
      if (!lamp.visible) return false;
      lamp.updateWorldMatrix(true, false);
      pos.set(0, 0, 0.05).applyMatrix4(lamp.matrixWorld);
      dir.set(0, 0, 1).transformDirection(lamp.matrixWorld);
      return true;
    },
    /** 外す。材質とテクスチャは使い回すので、形だけ片づける */
    remove() { for (const p of parts) { p.parent?.remove(p); p.traverse((o) => { o.geometry?.dispose(); }); } },
  };
}
