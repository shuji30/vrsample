import * as THREE from 'three';
import { roadCorridor, nearRoad } from './roaddata.js';
import { CIRCUIT_ZONE, CIRCUIT_ZONES } from './circuit.js';
import { waveCalm, waveHeight, waveUniforms, waveVertex } from './waves.js';

/**
 * 海の見える丘。家・庭・公園は丘の上の平らな所（PLATEAU）にあり、まわりの土地が下っていく。
 *
 * 北（テニスコートの奥、-Z）は、平らな所の端から 40m ほどで急に下って、30m 下の海岸へ落ちる。
 * 砂浜のあとに海が地平線まで広がる。ほかの三方はなだらかな丘になって、遠くでやはり海へ下る。
 * 夜の花火は、この海の上に上がる。
 *
 * 地形は 1 枚のメッシュ。格子は、平らな所のまわり（北の斜面を含む）だけ 2.5m 間隔と細かく、
 * 外へ行くほど粗くする（遠くは霧に溶けるので粗くて足りる）。平らな所の中は芝生（park.js）の
 * すぐ下（-2cm）に置き、芝生の端とぴったり合うよう、端の座標を格子の線に入れる。
 * 色は芝生と同じ草の模様に、急な斜面は岩、海の近くは砂を混ぜる（onBeforeCompile で高さから）。
 *
 * 海は大きな円盤。見ている人のまわりは本当に波打たせ（waves.js。船の動きと同じ波）、細かい凹凸は法線の模様を流して、
 * きらきらさせる。遠くの丘には木を点々と植える。
 */
export const PLATEAU = { minX: -35, maxX: 35, minZ: -41, maxZ: 15 };
export const SEA_LEVEL = -26;
/** パットゴルフ（golf.js）の芝地。観覧車の南、平らな所のすぐ外を平ら（高さ 0）にする */
export const GOLF_ZONE = { minX: -38, maxX: -15, minZ: 13, maxZ: 35 };
/** ゴルフの芝地にどれだけ入っているか（1 = 中、0 = 12m より外） */
export function golfFlat(x, z) {
  const Z = GOLF_ZONE;
  const dx = Math.max(Z.minX - x, 0, x - Z.maxX);
  const dz = Math.max(Z.minZ - z, 0, z - Z.maxZ);
  return 1 - smooth(Math.hypot(dx, dz) / 12);
}
/** ジェットコースター（coaster.js）のコースが通る所。遠くの丘の木を植えない */
export const COASTER_ZONE = { minX: -14, maxX: 40, minZ: 8, maxZ: 118 };
/**
 * 丘の南西のふもとの飛行場（cessna.js）。高さ -20（海面の 6m 上。まわりのふもとは海の下なので、盛り上げた台地）の平らな所で、まわり 45m でなめらかにつなぐ。
 * 東のサーキットの平らな所（y -10）とは 400m 以上離して、あいだに段差ができないようにしてある
 */
export const AIRFIELD_ZONE = { minX: -440, maxX: -30, minZ: 185, maxZ: 255, y: -20 };
/** 飛行場の平らな所にどれだけ入っているか（1 = 中、0 = 45m より外） */
export function airfieldFlat(x, z) {
  const Z = AIRFIELD_ZONE;
  const dx = Math.max(Z.minX - x, 0, x - Z.maxX);
  const dz = Math.max(Z.minZ - z, 0, z - Z.maxZ);
  return 1 - smooth(Math.hypot(dx, dz) / 45);
}

const smooth = (t) => { const c = Math.min(1, Math.max(0, t)); return c * c * (3 - 2 * c); };

/**
 * 北の崖の下の砂浜（beach.js）。崖のすそから 2m は平ら（海面の 1m 上）、そのあとは 10% の勾配で海へ入る
 * （z -88 で波打ちぎわ、-94 で水深 0.6m）。x の端と沖では、もとの地形へなめらかに戻す
 */
export const BEACH = { minX: -45, maxX: 35, backZ: -76, shoreZ: -88, top: SEA_LEVEL + 1.0 };
function beachShelf(z) { return BEACH.top - Math.max(0, BEACH.backZ - 2 - z) * 0.1; }
function beachWeight(x, z) {
  const wx = 1 - smooth(Math.max(BEACH.minX - x, 0, x - BEACH.maxX) / 40);
  const wz = smooth((-70 - z) / 6) * (1 - smooth((-112 - z) / 12));
  return wx * wz;
}

/** 丘の地面の高さ（平らな所の中は 0） */
export function hillHeight(x, z) {
  const P = PLATEAU;
  const dN = Math.max(0, P.minZ - z);
  const dS = Math.max(0, z - P.maxZ);
  const dW = Math.max(0, P.minX - x);
  const dE = Math.max(0, x - P.maxX);
  if (dN + dS + dW + dE === 0) return 0;
  // 北は急（60m で 34m 下がる）、ほかはなだらか（260m で下がりきる）。方角ごとの下がり方を重ねる
  const keep = (1 - smooth(dN / 60)) * (1 - smooth(dW / 260)) * (1 - smooth(dE / 260)) * (1 - smooth(dS / 260));
  let h = -34 * (1 - keep);
  // なだらかな起伏（平らな所の近くでは小さく）
  const d = Math.hypot(dN + dS, dW + dE);
  const wobble = Math.sin(x * 0.021) * Math.cos(z * 0.017) * 5 + Math.sin((x + z) * 0.043) * 2 + Math.sin(x * 0.11 + z * 0.07) * 0.6;
  h += wobble * smooth(d / 40) * (dN > 0 ? 0.35 : 1);
  // 北の崖の下の砂浜
  if (dN > 20) {
    const wb = beachWeight(x, z);
    if (wb > 0) h += (beachShelf(z) - h) * wb;
  }
  // 観覧車の南のゴルフの芝地（高さ 0）。まわり 12m でなめらかにつなぐ
  const wg = golfFlat(x, z);
  if (wg > 0) h += (0 - h) * wg;
  // 東のふもとのサーキットの平らな所（y -10）。まわり 70m でなめらかにつなぐ
  const w = circuitFlat(x, z);
  if (w > 0) h += (CIRCUIT_ZONE.y - h) * w;
  // 南西のふもとの飛行場の平らな所（y -20）
  const wa = airfieldFlat(x, z);
  if (wa > 0) h += (AIRFIELD_ZONE.y - h) * wa;
  // 丘の東のふもとへ下る取り付け道路（roaddata.js）の下は、路面の高さにならす（切り通し・盛り土）
  const rc = roadCorridor(x, z);
  return rc ? h + (rc.y - h) * rc.w : h;
}

/** サーキットの平らな所にどれだけ入っているか（1 = 中、0 = 70m より外） */
export function circuitFlat(x, z) {
  let d = Infinity;
  for (const Z of CIRCUIT_ZONES) d = Math.min(d, Math.hypot(Math.max(Z.minX - x, 0, x - Z.maxX), Math.max(Z.minZ - z, 0, z - Z.maxZ)));
  return 1 - smooth(d / 70);
}

/** 格子の座標：dense の範囲は step 間隔、その外は ratio 倍ずつ広げて limit まで。must は必ず入れる */
function axis(denseMin, denseMax, step, limit, ratio, must) {
  const out = new Set();
  for (let v = denseMin; v <= denseMax + 1e-6; v += step) out.add(Math.round(v * 1000) / 1000);
  let s = step;
  let v = denseMax;
  while (v < limit) { s *= ratio; v += s; out.add(Math.round(Math.min(v, limit))); }
  s = step;
  v = denseMin;
  while (v > -limit) { s *= ratio; v -= s; out.add(Math.round(Math.max(v, -limit))); }
  for (const m of must) out.add(m);
  return [...out].sort((a, b) => a - b);
}

/**
 * 針葉樹の葉：すその広い 3 段を重ねた形（高さ 1・半径 1、原点は真ん中）。1 つの円すいだと、積み木の三角に見える。
 * 頂点色で、段の先（外側の下の縁）を明るい緑、段の付け根と内側を影の色にする
 */
function coniferGeometry() {
  // 5 段：下ほど広く、段どうしを深く重ねる（3 段だと、すきまから積み木の形が見える）
  const tiers = [[-0.5, -0.12, 1.0], [-0.36, 0.06, 0.86], [-0.2, 0.24, 0.7], [-0.03, 0.4, 0.52], [0.14, 0.5, 0.33]];   // [下の高さ, 上の高さ, 半径]
  const pos = [];
  const col = [];
  const idx = [];
  const SEG = 13;
  const light = new THREE.Color(0x5d9440);
  const dark = new THREE.Color(0x27492a);
  const c = new THREE.Color();
  for (const [y0, y1, r] of tiers) {
    const base = pos.length / 3;
    // 頂点（段の先端）
    pos.push(0, y1, 0);
    c.copy(light).lerp(dark, 0.25);
    col.push(c.r, c.g, c.b);
    for (let k = 0; k < SEG; k++) {
      const a = (k / SEG) * Math.PI * 2;
      // すそを交互に少し上下させて、まっすぐな縁にしない
      // すそは 1 つおきに引っ込めて上げ、枝先がぎざぎざに垂れるように
      const wob = k % 2 ? 0.78 : 1.0;
      pos.push(Math.cos(a) * r * wob, y0 + (k % 2 ? 0.07 : 0), Math.sin(a) * r * wob);
      c.copy(light).lerp(dark, k % 2 ? 0.35 : 0.0);
      col.push(c.r, c.g, c.b);
    }
    // 底の真ん中（下から見える面。影の色）
    pos.push(0, y0 + 0.06, 0);
    col.push(dark.r * 0.7, dark.g * 0.7, dark.b * 0.7);
    const center = base + SEG + 1;
    for (let k = 0; k < SEG; k++) {
      const a = base + 1 + k;
      const b = base + 1 + ((k + 1) % SEG);
      idx.push(base, b, a);
      idx.push(center, a, b);
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  g.setIndex(idx);
  g.computeVertexNormals();
  return g;
}

/**
 * 広葉樹の樹冠：でこぼこの球（高さ 1・半径 1 ほど、原点は真ん中）。針葉樹だけだと、同じ形が並んで見える。
 * 上ほど明るく、下とくぼみを影の色にする
 */
function broadleafGeometry() {
  const g = new THREE.IcosahedronGeometry(1, 2);
  const p = g.attributes.position;
  const col = new Float32Array(p.count * 3);
  const light = new THREE.Color(0x6c9a42);
  const dark = new THREE.Color(0x2c4a26);
  const c = new THREE.Color();
  for (let i = 0; i < p.count; i++) {
    const [x, y, z] = [p.getX(i), p.getY(i), p.getZ(i)];
    const bump = Math.sin(x * 4.1 + 1.3) * Math.sin(y * 4.7 + 0.4) * Math.sin(z * 4.3 + 2.1) + 0.5 * Math.sin(x * 8.3 + z * 7.1) * Math.sin(y * 7.7);
    const r = 1 + bump * 0.2;
    p.setXYZ(i, x * r, (y * r) * (y < 0 ? 0.42 : 0.56), z * r);
    c.copy(dark).lerp(light, Math.max(0, Math.min(1, 0.45 + y * 0.4 + bump * 0.35)));
    col.set([c.r, c.g, c.b], i * 3);
  }
  g.setAttribute('color', new THREE.BufferAttribute(col, 3));
  // 面ごとの法線だと多面体に見える。中心からの向きを法線にして、丸い茂みに見せる
  const normal = g.attributes.normal;
  const n = new THREE.Vector3();
  for (let i = 0; i < p.count; i++) { n.set(p.getX(i), p.getY(i) * 2.2, p.getZ(i)).normalize(); normal.setXYZ(i, n.x, n.y, n.z); }
  return g;
}

/** 波の凹凸（法線の模様）。いくつかの向きの正弦波を重ねて、つなぎ目の無い模様にする */
function waveNormalTexture(size = 256) {
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');
  const img = ctx.createImageData(size, size);
  // 向きと波長の違う 24 本の波（整数の波数なので継ぎ目なく繰り返す）。本数が少ないと規則正しい格子に見える。
  // 振幅は波長に比例（短い波ほど小さい）、位相はばらばら。乱数は固定の種で、毎回同じ模様にする
  let seed = 7;
  const rnd = () => { seed = (seed * 16807) % 2147483647; return seed / 2147483647; };
  const waves = [];
  while (waves.length < 24) {
    const kx = Math.round((rnd() - 0.5) * 24);
    const ky = Math.round((rnd() - 0.5) * 24);
    const k = Math.hypot(kx, ky);
    if (k < 2 || k > 12) continue;
    waves.push([kx, ky, 1.1 / k, rnd() * Math.PI * 2]);
  }
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      let dx = 0;
      let dy = 0;
      for (const [kx, ky, a, ph] of waves) {
        const p = ((kx * x + ky * y) / size) * Math.PI * 2 + ph;
        const c = Math.cos(p) * a;
        dx += c * kx;
        dy += c * ky;
      }
      const n = new THREE.Vector3(-dx * 0.06, -dy * 0.06, 1).normalize();
      const i = (y * size + x) * 4;
      img.data[i] = (n.x * 0.5 + 0.5) * 255;
      img.data[i + 1] = (n.y * 0.5 + 0.5) * 255;
      img.data[i + 2] = (n.z * 0.5 + 0.5) * 255;
      img.data[i + 3] = 255;
    }
  }
  ctx.putImageData(img, 0, 0);
  const t = new THREE.CanvasTexture(canvas);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  return t;
}

/**
 * 海の水深の地図（地形の高さ hillHeight から）。浅瀬の色と岸の白波に使う。
 * 2.5m ごと。島のまわり（海岸線がある範囲）だけ作り、外は深い海とみなす
 */
function seaDepthTexture() {
  const bounds = new THREE.Vector4(-560, -380, 520, 640);
  const STEP = 2.5;
  const w = Math.round((bounds.z - bounds.x) / STEP);
  const h = Math.round((bounds.w - bounds.y) / STEP);
  const data = new Uint8Array(w * h);
  for (let j = 0; j < h; j++) {
    const z = bounds.y + (j + 0.5) * STEP;
    for (let i = 0; i < w; i++) {
      const x = bounds.x + (i + 0.5) * STEP;
      const depth = SEA_LEVEL - hillHeight(x, z);
      data[j * w + i] = Math.round(Math.min(Math.max(depth, 0), 9) / 9 * 255);
    }
  }
  const texture = new THREE.DataTexture(data, w, h, THREE.RedFormat, THREE.UnsignedByteType);
  texture.magFilter = THREE.LinearFilter;
  texture.minFilter = THREE.LinearFilter;
  texture.needsUpdate = true;
  return { texture, bounds };
}

/** その場所での、波の大きさ（0〜1。浅い所ほど小さい） */
export const seaCalm = (x, z) => waveCalm(SEA_LEVEL - hillHeight(x, z));

const SEA_RADIUS = 1900;
/**
 * 海の網目：まん中（見ている人の真下）ほど細かい円盤。輪の間隔は 0.8m から始めて、外へ行くほど広げる。
 * 回さずに水平に作る（波を足すシェーダーが、上下を Y として扱う）
 */
function seaGeometry() {
  const SEG = 144;
  const radii = [];
  for (let r = 0.8, step = 0.8; r < SEA_RADIUS; r += step) { radii.push(r); step = Math.max(step, r * 0.06); }
  radii.push(SEA_RADIUS);
  const pos = [0, 0, 0];
  const normal = [0, 1, 0];
  const uv = [0.5, 0.5];
  const index = [];
  radii.forEach((r, j) => {
    for (let i = 0; i < SEG; i++) {
      // 1 周おきに半目ずらして、網目が放射状の筋に見えないように
      const a = ((i + (j % 2) / 2) / SEG) * Math.PI * 2;
      pos.push(Math.cos(a) * r, 0, Math.sin(a) * r);
      normal.push(0, 1, 0);
      uv.push(0.5 + (Math.cos(a) * r) / SEA_RADIUS / 2, 0.5 - (Math.sin(a) * r) / SEA_RADIUS / 2);
    }
    const now = 1 + j * SEG;
    for (let i = 0; i < SEG; i++) {
      const n = (i + 1) % SEG;
      if (j === 0) { index.push(0, now + n, now + i); continue; }
      const was = now - SEG;
      // ずらした向きに合わせて、対角線を選ぶ
      if (j % 2) index.push(was + i, was + n, now + i, was + n, now + n, now + i);
      else index.push(was + i, now + n, now + i, was + i, was + n, now + n);
    }
  });
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('normal', new THREE.Float32BufferAttribute(normal, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  g.setIndex(index);
  return g;
}

export function createHill(tex) {
  const group = new THREE.Group();
  group.name = 'hill';
  const P = PLATEAU;

  // --- 地形 --------------------------------------------------------------------
  // 飛行場の縁と滑走路のまわりにも格子の線を入れる（遠くは格子が粗く、縁の坂が滑走路の上へかぶらないように）
  // サーキットの平らな所の縁にも入れる（最初のコーナーは敷地の東の端の近くで、粗い格子が外の下り坂まで一またぎし、
  // 道の下の地面が 5m 下がって、道の左に海が透けて見えた）。+35・+70 は、外の坂の途中とすそ
  const A = AIRFIELD_ZONE;
  const edges = (low, high) => CIRCUIT_ZONES.flatMap((b) => [b[low] - 70, b[low] - 35, b[low], b[high], b[high] + 35, b[high] + 70]);
  const xs = axis(-130, 130, 2.5, 1800, 1.14, [P.minX, P.maxX, A.minX, A.minX + 20, A.maxX - 20, A.maxX, ...edges('minX', 'maxX')]);
  const zs = axis(-150, 80, 2.5, 1800, 1.14, [P.minZ, P.maxZ, A.minZ, A.minZ + 12, 204, 226, A.maxZ - 8, A.maxZ, ...edges('minZ', 'maxZ')]);
  const nx = xs.length;
  const nz = zs.length;
  const pos = new Float32Array(nx * nz * 3);
  const uv = new Float32Array(nx * nz * 2);
  const sand = new Float32Array(nx * nz);
  const rock = new Float32Array(nx * nz);
  for (let j = 0; j < nz; j++) {
    for (let i = 0; i < nx; i++) {
      const k = j * nx + i;
      const x = xs[i];
      const z = zs[j];
      const inside = x >= P.minX && x <= P.maxX && z >= P.minZ && z <= P.maxZ;
      const y = inside ? -0.02 : hillHeight(x, z);
      pos[k * 3] = x;
      pos[k * 3 + 1] = y;
      pos[k * 3 + 2] = z;
      uv[k * 2] = x;
      uv[k * 2 + 1] = -z;
      sand[k] = 1 - smooth((y - (SEA_LEVEL + 1.2)) / 2.2);
    }
  }
  const index = [];
  for (let j = 0; j < nz - 1; j++) {
    for (let i = 0; i < nx - 1; i++) {
      const a = j * nx + i;
      const b = a + 1;
      const c = a + nx;
      const d = c + 1;
      // 平らな所の中（芝生の下）の四角は作らない（見えないし、芝生と重なって影がちらつく）
      const cx = (xs[i] + xs[i + 1]) / 2;
      const cz = (zs[j] + zs[j + 1]) / 2;
      if (cx > P.minX && cx < P.maxX && cz > P.minZ && cz < P.maxZ) continue;
      index.push(a, c, b, b, c, d);
    }
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  geo.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
  geo.setIndex(index);
  geo.computeVertexNormals();
  // 急な斜面は岩
  const normals = geo.attributes.normal;
  for (let k = 0; k < nx * nz; k++) {
    rock[k] = 1 - smooth((normals.getY(k) - 0.62) / 0.18);
    // 切り立った所に砂は積もらない（崖のすそが、白い漆喰の壁に見えていた）
    sand[k] *= 1 - rock[k];
  }
  geo.setAttribute('sand', new THREE.BufferAttribute(sand, 1));
  geo.setAttribute('rock', new THREE.BufferAttribute(rock, 1));
  const ground = tex.material('grass', { uvInMeters: true, normalScale: new THREE.Vector2(0.22, 0.22) });
  ground.onBeforeCompile = (shader) => {
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nattribute float sand;\nattribute float rock;\nvarying float vSand;\nvarying float vRock;\nvarying vec3 vHillPos;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvSand = sand;\nvRock = rock;\nvHillPos = position;');
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', `#include <common>
varying float vSand;
varying float vRock;
varying vec3 vHillPos;
// 砂浜（計画書 5-4）。0 = 乾いた砂、1 = 波に濡れた砂。高さで決めるので、どの浜でも水ぎわが濡れる
float sandWet = 0.0;
float sandBump = 0.0;
/** 足あと：x の向きに歩いた列。line は列の z、stride は 1 歩（m） */
float footTrack( vec2 p, float line, float stride, float seed ) {
  float path = line + 0.55 * sin( p.x * 0.13 + seed ) + 0.12 * sin( p.x * 0.7 + seed * 2.0 );
  float n = floor( p.x / stride );
  float side = mod( n, 2.0 ) * 2.0 - 1.0;
  vec2 d = p - vec2( ( n + 0.5 ) * stride, path + side * 0.085 );
  d.y -= d.x * side * 0.12;                                   // つま先が少し外を向く
  float ball = length( ( d - vec2( 0.055, 0.0 ) ) / vec2( 0.075, 0.05 ) );
  float heel = length( ( d + vec2( 0.075, 0.0 ) ) / vec2( 0.05, 0.036 ) );
  float arch = length( ( d + vec2( 0.012, 0.0 ) ) / vec2( 0.09, 0.028 ) );
  float inside = min( min( ball, heel ), arch );
  return ( 1.0 - smoothstep( 0.65, 1.05, inside ) ) - 0.22 * smoothstep( 1.0, 1.15, inside ) * ( 1.0 - smoothstep( 1.15, 1.6, inside ) );
}
float hillHash( vec3 p ) { p = fract( p * 0.1031 ); p += dot( p, p.zyx + 31.32 ); return fract( ( p.x + p.y ) * p.z ); }
float hillNoise( vec3 p ) {
  vec3 i = floor( p ); vec3 f = p - i; f = f * f * ( 3.0 - 2.0 * f );
  return mix( mix( mix( hillHash( i ), hillHash( i + vec3( 1, 0, 0 ) ), f.x ), mix( hillHash( i + vec3( 0, 1, 0 ) ), hillHash( i + vec3( 1, 1, 0 ) ), f.x ), f.y ),
              mix( mix( hillHash( i + vec3( 0, 0, 1 ) ), hillHash( i + vec3( 1, 0, 1 ) ), f.x ), mix( hillHash( i + vec3( 0, 1, 1 ) ), hillHash( i + vec3( 1, 1, 1 ) ), f.x ), f.y ), f.z );
}`)
      .replace('#include <map_fragment>', `#include <map_fragment>
        if ( vRock > 0.01 ) {
          // 岩：横に走る地層と、割れ目の影、ところどころの草
          float warp = hillNoise( vHillPos * vec3( 0.13, 0.3, 0.13 ) );
          float band = hillNoise( vec3( vHillPos.x * 0.05, vHillPos.y * 1.7 + warp * 3.0, vHillPos.z * 0.05 ) );
          float grain = hillNoise( vHillPos * 2.6 ) * 0.6 + hillNoise( vHillPos * 7.0 ) * 0.4;
          float crack = smoothstep( 0.30, 0.42, hillNoise( vHillPos * vec3( 1.5, 0.35, 1.5 ) ) );
          vec3 stone = mix( vec3( 0.12, 0.10, 0.082 ), vec3( 0.26, 0.22, 0.175 ), band ) * ( 0.7 + 0.55 * grain ) * ( 0.55 + 0.45 * crack );
          float ivy = smoothstep( 0.45, 0.8, hillNoise( vHillPos * 0.3 + 9.0 ) * 0.55 + hillNoise( vHillPos * 1.3 ) * 0.3 + hillNoise( vHillPos * 4.5 ) * 0.2 );
          stone = mix( stone, diffuseColor.rgb * 0.8, ivy * 0.75 );
          diffuseColor.rgb = mix( diffuseColor.rgb, stone, vRock );
        }
        if ( vSand > 0.01 ) {
          vec3 q = vHillPos;
          float far = length( vViewPosition );
          float close = 1.0 - smoothstep( 6.0, 26.0, far );
          float broad = hillNoise( vec3( q.xz * 0.21, 3.0 ) );
          float lumps = hillNoise( vec3( q.xz * 1.7, 7.0 ) );
          float dimple = hillNoise( vec3( q.xz * 5.2, 1.0 ) );
          float grains = mix( 0.5, hillNoise( vec3( q.xz * 95.0, 2.0 ) ), close );
          float above = q.y - seaTop + ( broad - 0.5 ) * 0.16 + ( lumps - 0.5 ) * 0.04;
          sandWet = 1.0 - smoothstep( 0.16, 0.44, above );
          // 踏み荒らされた浜のでこぼこ。波がならした所は平ら
          float dry = 1.0 - sandWet;
          sandBump = ( lumps * 0.07 + dimple * 0.03 * close ) * ( 0.12 + 0.88 * dry );
          // 足あと：波打ちぎわに沿って、ふたり並んで歩いた跡
          float walk = smoothstep( -4.0, 0.0, q.x ) * ( 1.0 - smoothstep( 22.0, 26.0, q.x ) ) * close;
          float foot = 0.0;
          if ( walk > 0.0 && q.z < -82.0 && q.z > -87.0 ) foot = ( footTrack( q.xz, -84.1, 0.36, 0.0 ) + footTrack( q.xz + vec2( 0.13, 0.0 ), -83.45, 0.31, 0.25 ) ) * walk;
          sandBump -= foot * 0.016;
          vec3 sandCol = vec3( 0.47, 0.375, 0.245 ) * ( 0.8 + 0.22 * broad + 0.16 * lumps + 0.1 * dimple ) * ( 0.86 + 0.28 * grains );
          sandCol *= 1.0 - 0.22 * max( foot, 0.0 );
          // 満ち潮の線：乾いた海藻や木くずの、細い黒っぽい帯
          float tide = exp( -pow( ( above - 0.62 ) / 0.03, 2.0 ) );
          float bits = smoothstep( 0.62, 0.74, hillNoise( vec3( q.x * 17.0, q.z * 34.0, 5.0 ) ) * 0.75 + 0.3 * dimple ) * mix( 0.5, 1.0, close );
          sandCol = mix( sandCol, vec3( 0.075, 0.055, 0.03 ), tide * bits * 0.7 );
          sandCol *= mix( vec3( 1.0 ), vec3( 0.42, 0.40, 0.40 ), sandWet );
          diffuseColor.rgb = mix( diffuseColor.rgb, sandCol, vSand );
        }`)
      .replace( '#include <roughnessmap_fragment>', `#include <roughnessmap_fragment>
        roughnessFactor = mix( roughnessFactor, mix( 0.95, 0.24, sandWet * sandWet ), vSand );` )
      .replace( '#include <normal_fragment_maps>', `#include <normal_fragment_maps>
        {
          // 砂のでこぼこ（高さ sandBump から面の傾きを出す）
          float h = sandBump * vSand;
          vec3 px = dFdx( - vViewPosition );
          vec3 py = dFdy( - vViewPosition );
          vec3 r1 = cross( py, normal );
          vec3 r2 = cross( normal, px );
          float det = dot( px, r1 );
          if ( vSand > 0.01 && abs( det ) > 1e-12 ) normal = normalize( abs( det ) * normal - sign( det ) * ( dFdx( h ) * r1 + dFdy( h ) * r2 ) );
        }` );
    shader.uniforms.seaTop = { value: SEA_LEVEL };
    shader.fragmentShader = 'uniform float seaTop;\n' + shader.fragmentShader;
  };
  const terrain = new THREE.Mesh(geo, ground);
  terrain.name = 'hillTerrain';
  terrain.receiveShadow = true;
  group.add(terrain);

  // --- 遠くの丘の木（円すいの葉と幹。1 つの InstancedMesh ずつ） ---------------------
  const leafMat = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.9, vertexColors: true });
  const trunkMat = new THREE.MeshStandardMaterial({ color: 0x5a4632, roughness: 0.95 });
  const spots = [];
  let seed = 7;
  const rand = () => { seed = (seed * 16807) % 2147483647; return seed / 2147483647; };
  for (let n = 0; spots.length < 260 && n < 6000; n++) {
    const a = rand() * Math.PI * 2;
    const r = 50 + rand() * 420;
    const x = Math.cos(a) * r;
    const z = -13 + Math.sin(a) * r;
    if (x > P.minX - 4 && x < P.maxX + 4 && z > P.minZ - 4 && z < P.maxZ + 4) continue;
    if (z < P.minZ - 10 && Math.abs(x) < 140) continue;     // 北の海への眺めを空けておく
    const C = COASTER_ZONE;
    if (x > C.minX - 6 && x < C.maxX + 6 && z > C.minZ - 6 && z < C.maxZ + 6) continue;   // コースターのコース
    if (golfFlat(x, z) > 0.02) continue;   // ゴルフの芝地
    if (airfieldFlat(x, z) > 0.02) continue;   // 飛行場
    if (nearRoad(x, z, 12)) continue;   // 高速道路と取り付け道路
    const y = hillHeight(x, z);
    if (y < SEA_LEVEL + 2.5 || circuitFlat(x, z) > 0.05) continue;
    spots.push([x, y, z, 5 + rand() * 6]);
  }
  // 3 本に 1 本は広葉樹。1 本ごとに、向き・太さ・傾きも変える
  const broad = spots.map((_, i) => (i * 29) % 3 === 0);
  const broadCount = broad.filter(Boolean).length;
  const leaves = new THREE.InstancedMesh(coniferGeometry(), leafMat, spots.length - broadCount);
  const crowns = new THREE.InstancedMesh(broadleafGeometry(), leafMat, broadCount);
  const turn = new THREE.Quaternion();
  const euler = new THREE.Euler();
  const used = [0, 0];
  const treeTint = new THREE.Color();
  const trunks = new THREE.InstancedMesh(new THREE.CylinderGeometry(0.15, 0.2, 1, 6), trunkMat, spots.length);
  const m4 = new THREE.Matrix4();
  spots.forEach(([x, y, z, h], i) => {
    const wide = 0.82 + ((i * 41) % 13) / 12 * 0.42;
    turn.setFromEuler(euler.set((((i * 17) % 9) / 8 - 0.5) * 0.09, i * 2.4, (((i * 23) % 9) / 8 - 0.5) * 0.09));
    const mesh = broad[i] ? crowns : leaves;
    const slot = used[broad[i] ? 1 : 0]++;
    if (broad[i]) m4.compose(new THREE.Vector3(x, y + h * 0.56, z), turn, new THREE.Vector3(h * 0.36 * wide, h * 0.62, h * 0.36 * wide));
    else m4.compose(new THREE.Vector3(x, y + h * 0.62, z), turn, new THREE.Vector3(h * 0.3 * wide, h * 0.8, h * 0.3 * wide));
    mesh.setMatrixAt(slot, m4);
    // 1 本ごとに、明るさと色味を少しずらす（同じ色が並ぶと、判で押したように見える）
    const k = ((i * 37) % 11) / 10;
    mesh.setColorAt(slot, treeTint.setRGB(0.85 + k * 0.3, 0.9 + ((i * 53) % 7) / 6 * 0.2, 0.85 + k * 0.15));
    m4.compose(new THREE.Vector3(x, y + h * 0.12, z), new THREE.Quaternion(), new THREE.Vector3(h * 0.5, h * 0.3, h * 0.5));
    trunks.setMatrixAt(i, m4);
  });
  for (const mesh of [leaves, crowns]) if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
  group.add(leaves, crowns, trunks);

  // --- 海 ------------------------------------------------------------------------
  const normalMap = waveNormalTexture();
  normalMap.repeat.set(220, 220);
  // 金属度は 0（水は誘電体）。真下を見ると 2% ほどしか映らず水の色が見え、遠くの浅い角度ほど空を映す（フレネル）。
  // 以前は 0.15 で、足もとまで空が白く映り、水の色が出なかった（売り物の水準 A6）
  const seaMat = new THREE.MeshStandardMaterial({
    color: 0x0e4f6e, roughness: 0.08, metalness: 0,
    normalMap, normalScale: new THREE.Vector2(0.45, 0.45),
  });
  const seaDepth = seaDepthTexture();
  // 波の模様を 2 枚重ねる：2 枚目は 0.37 倍の細かさで 37° 回し、逆向きに流す（1 枚だと 17m ごとの繰り返しと、
  // 遠くの格子状の照り返しが目立つ）。遠いほど凹凸を弱める（30m から 300m で 15% まで。VR でのちらつきを抑える）
  normalMap.anisotropy = 8;
  const seaWave = { value: new THREE.Vector2() };
  waveUniforms.seaDepth.value = seaDepth.texture;
  waveUniforms.seaDepthBounds.value = seaDepth.bounds;
  seaMat.onBeforeCompile = (shader) => {
    waveVertex(shader);
    shader.uniforms.seaWave = seaWave;
    shader.uniforms.seaBeach = { value: new THREE.Vector4(BEACH.minX - 6, -104, BEACH.maxX + 6, -70) };
    shader.vertexShader = 'varying vec3 vSeaPos;\n' + shader.vertexShader
      .replace('#include <project_vertex>', `#include <project_vertex>
      vSeaPos = ( modelMatrix * vec4( transformed, 1.0 ) ).xyz;`)
      // 模様は場所で決める（網目は見ている人について動くので、網目の座標だと模様まで動く）
      .replace('#include <uv_vertex>', `#include <uv_vertex>
      vNormalMapUv = ( normalMapTransform * vec3( vec2( seaAt.x, - seaAt.y ) / ${(SEA_RADIUS * 2).toFixed(1)} + 0.5, 1.0 ) ).xy;`);
    shader.fragmentShader = shader.fragmentShader
      .replace('void main() {', `uniform vec2 seaWave;
uniform float seaTime;
uniform sampler2D seaDepth;
uniform vec4 seaDepthBounds;
uniform vec4 seaBeach;
varying vec3 vSeaPos;
float seaHash( vec2 p ) {
  vec3 p3 = fract( vec3( p.xyx ) * 0.1031 );
  p3 += dot( p3, p3.yzx + 33.33 );
  return fract( ( p3.x + p3.y ) * p3.z );
}
float seaNoise( vec2 p ) {
  vec2 i = floor( p );
  vec2 f = p - i;
  vec2 u = f * f * ( 3.0 - 2.0 * f );
  return mix( mix( seaHash( i ), seaHash( i + vec2( 1.0, 0.0 ) ), u.x ),
              mix( seaHash( i + vec2( 0.0, 1.0 ) ), seaHash( i + vec2( 1.0, 1.0 ) ), u.x ), u.y );
}
void main() {
  // 水深（m）。地形の高さ（hillHeight）から作った地図。範囲の外は深い
  vec2 seaRel = ( vSeaPos.xz - seaDepthBounds.xy ) / ( seaDepthBounds.zw - seaDepthBounds.xy );
  float seaD = 9.0;
  if ( all( greaterThan( seaRel, vec2( 0.0 ) ) ) && all( lessThan( seaRel, vec2( 1.0 ) ) ) ) seaD = texture2D( seaDepth, seaRel ).r * 9.0;
  // 砂浜（beach.js）は自前の寄せ波を持つので、白波は足さない
  float seaNotBeach = 1.0 - step( seaBeach.x, vSeaPos.x ) * step( vSeaPos.x, seaBeach.z ) * step( seaBeach.y, vSeaPos.z ) * step( vSeaPos.z, seaBeach.w );`)
      // 法線マップの処理は #include のままなので、先に展開してから書き換える
      // （以前は展開せずに置き換えようとしていて、2 枚重ねの波が効いていなかった）
      .replace('#include <normal_fragment_maps>', THREE.ShaderChunk.normal_fragment_maps)
      .replace(
        'vec3 mapN = texture2D( normalMap, vNormalMapUv ).xyz * 2.0 - 1.0;',
        `vec2 seaUv2 = mat2(0.799, 0.602, -0.602, 0.799) * vNormalMapUv * 0.37 + seaWave;
        vec3 mapN = texture2D( normalMap, vNormalMapUv ).xyz * 2.0 - 1.0;
        vec3 mapN2 = texture2D( normalMap, seaUv2 ).xyz * 2.0 - 1.0;
        mapN = vec3( mapN.xy * 0.6 + mapN2.xy * 0.55, mapN.z * mapN2.z );
        // 風の当たり方のむら：数十 m の大きさで、波の立つ所と凪いだ所を作る（模様の繰り返しを隠す）
        mapN.xy *= 0.55 + 0.9 * seaNoise( vSeaPos.xz / 70.0 + seaTime * 0.01 );
        // 太陽の照り返し用に、遠くでも弱めない凹凸を取っておく
        vec2 seaGlitXY = mapN.xy;
        mapN.xy *= mix( 1.0, 0.15, smoothstep( 30.0, 300.0, length( vViewPosition ) ) );`,
      )
      .replace('#include <map_fragment>', `#include <map_fragment>
      {
        // 浅い所は、底の砂が透けて明るい青緑に
        float shallow = smoothstep( 5.0, 0.2, seaD );
        diffuseColor.rgb = mix( diffuseColor.rgb, vec3( 0.05, 0.3, 0.32 ), shallow * 0.6 );
        // 岸の白波：岸から 0.1〜1.2m の水深の帯を、沖から岸へ寄せる縞で
        float wave = sin( seaD * 7.0 - seaTime * 1.6 + seaNoise( vSeaPos.xz * 0.15 ) * 6.0 );
        float foam = smoothstep( 1.4, 0.1, seaD ) * smoothstep( 0.2, 0.9, wave * 0.5 + 0.5 );
        foam = max( foam, smoothstep( 0.35, 0.0, seaD ) );
        foam *= seaNotBeach * ( 0.55 + 0.45 * seaNoise( vSeaPos.xz * 0.6 + seaTime * 0.2 ) );
        diffuseColor.rgb = mix( diffuseColor.rgb, vec3( 0.85, 0.88, 0.9 ), foam * 0.85 );
      }`)
      .replace('#include <opaque_fragment>', `
      #if NUM_DIR_LIGHTS > 0
      {
        // 太陽（月）の光の帯。遠いほど面が粗く見えるので、照り返しを広げて縦に伸びた帯にする
        vec3 gN = normalize( tbn * vec3( seaGlitXY * 1.2, 1.0 ) );
        vec3 gV = normalize( vViewPosition );
        vec3 gL = directionalLights[ 0 ].direction;
        vec3 gH = normalize( gL + gV );
        float dist = length( vViewPosition );
        float shine = mix( 900.0, 60.0, smoothstep( 15.0, 500.0, dist ) );
        float glint = pow( max( dot( gN, gH ), 0.0 ), shine ) * ( shine + 8.0 ) / 8.0;
        // 低い太陽ほど強い（夕日の帯）。真上の太陽は、もとの照り返しで足りる
        float low = 0.35 + 0.65 * smoothstep( 0.6, 0.05, dot( gL, normalize( ( viewMatrix * vec4( 0.0, 1.0, 0.0, 0.0 ) ).xyz ) ) );
        outgoingLight += directionalLights[ 0 ].color * glint * 0.06 * low;
      }
      #endif
      #include <opaque_fragment>`);
  };
  seaMat.customProgramCacheKey = () => 'sea4';
  const sea = new THREE.Mesh(seaGeometry(), seaMat);
  sea.frustumCulled = false;
  sea.position.y = SEA_LEVEL;
  sea.name = 'sea';
  group.add(sea);
  // --- 沖の景色：島・灯台・ヨット ------------------------------------------------
  const islandMat = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.95, vertexColors: true });
  const islands = [];   // nature.js が Blender の島に入れ替える
  for (const [x, z, r, h] of [[-260, -520, 70, 36], [340, -760, 110, 55], [-60, -900, 50, 22]]) {
    // 円すいに凹凸を付けて、ピラミッドに見えないように（頂上は丸め、すそは広げる）
    const g = new THREE.ConeGeometry(r, h, 64, 16);
    const p = g.attributes.position;
    const tint = new Float32Array(p.count * 3);
    for (let k = 0; k < p.count; k++) {
      const vx = p.getX(k);
      const vy = p.getY(k);
      const vz = p.getZ(k);
      const t = (vy + h / 2) / h;                    // 0 = すそ、1 = 頂上
      // 尾根と谷：向きごとに張り出しを変える（すその海岸線も、まっすぐな円にならない）
      const a = Math.atan2(vz, vx);
      const ridge = Math.sin(a * 3 + r) * 0.5 + Math.sin(a * 7 + r * 1.7 + t * 2) * 0.3 + Math.sin(a * 13 + r * 0.6 - t * 3) * 0.2;
      const bump = 1 + ridge * 0.2 * (1 - t * 0.5);
      // すそは岩、上は木の緑（尾根ほど明るい）
      const shore = Math.max(0, Math.min(1, (0.2 + ridge * 0.05 - t) / 0.07));
      const lit = 0.8 + ridge * 0.35;
      tint.set([(0.07 * lit) * (1 - shore) + 0.24 * shore, (0.155 * lit) * (1 - shore) + 0.21 * shore, (0.05 * lit) * (1 - shore) + 0.17 * shore], k * 3);
      const flare = 1 + 0.35 * (1 - t) ** 2;
      p.setXYZ(k, vx * bump * flare, (vy + h / 2) * (0.62 + 0.3 * Math.sqrt(t)) * (1 + ridge * 0.14 * t * (1 - t) * 4) - h / 2, vz * bump * flare);
    }
    g.setAttribute('color', new THREE.BufferAttribute(tint, 3));
    g.computeVertexNormals();
    const island = new THREE.Mesh(g, islandMat);
    island.position.set(x, SEA_LEVEL + h / 2 - 3, z);
    island.scale.z = 0.7;
    group.add(island);
    islands.push({ mesh: island, x, z, r, h });
  }
  const lighthouse = new THREE.Group();
  const white = new THREE.MeshStandardMaterial({ color: 0xf4f4f0, roughness: 0.6 });
  const redMat = new THREE.MeshStandardMaterial({ color: 0xc83a32, roughness: 0.6 });
  const tower = new THREE.Mesh(new THREE.CylinderGeometry(1.6, 2.4, 16, 12), white);
  tower.position.y = 8;
  lighthouse.add(tower);
  const band = new THREE.Mesh(new THREE.CylinderGeometry(1.9, 2.1, 2.2, 12), redMat);
  band.position.y = 9;
  lighthouse.add(band);
  const lampMat = new THREE.MeshStandardMaterial({ color: 0xfff4c0, emissive: 0xffe08a, emissiveIntensity: 0.4 });
  const lamp = new THREE.Mesh(new THREE.CylinderGeometry(1.3, 1.3, 2, 12), lampMat);
  lamp.position.y = 17;
  lighthouse.add(lamp);
  const cap = new THREE.Mesh(new THREE.ConeGeometry(1.8, 2, 12), redMat);
  cap.position.y = 19;
  lighthouse.add(cap);
  const rockBase = new THREE.Mesh(new THREE.DodecahedronGeometry(9, 0), new THREE.MeshStandardMaterial({ color: 0x6e6a62, roughness: 1, flatShading: true }));
  rockBase.scale.y = 0.5;
  lighthouse.add(rockBase);
  lighthouse.position.set(150, SEA_LEVEL + 1, -230);
  group.add(lighthouse);
  const boats = [];
  const sailMat = new THREE.MeshStandardMaterial({ color: 0xfafafa, roughness: 0.7, side: THREE.DoubleSide });
  const hullMat = new THREE.MeshStandardMaterial({ color: 0x2c3e66, roughness: 0.6 });
  for (const [x, z, s] of [[-120, -300, 1], [60, -420, 1.3]]) {
    const boat = new THREE.Group();
    const hull = new THREE.Mesh(new THREE.BoxGeometry(1.6, 0.8, 5), hullMat);
    hull.position.y = 0.3;
    boat.add(hull);
    const sail = new THREE.Mesh(new THREE.BufferGeometry().setFromPoints([new THREE.Vector3(0, 0.8, -1.8), new THREE.Vector3(0, 7, 0.2), new THREE.Vector3(0, 0.8, 1.8)]), sailMat);
    sail.geometry.computeVertexNormals();
    boat.add(sail);
    boat.scale.setScalar(s * 1.6);
    boat.position.set(x, SEA_LEVEL, z);
    boat.rotation.y = 0.9;
    group.add(boat);
    boats.push({ boat, x, z, calm: seaCalm(x, z), phase: Math.random() * 6 });
  }

  let time = 0;
  return {
    group,
    sea,
    groundMaterial: ground,
    far: { spots, broad, old: [leaves, crowns, trunks], islands },
    lighthouseLamp: lampMat,
    /** eye：見ている人の位置（波打たせる網目を、そのまわりに置く） */
    update(dt, eye = null) {
      time += dt;
      if (eye) {
        sea.position.x = eye.x;
        sea.position.z = eye.z;
        waveUniforms.waveEye.value.x = eye.x;
        waveUniforms.waveEye.value.y = eye.z;
      }
      // 波を流す
      normalMap.offset.set(time * 0.012, time * 0.007);
      seaWave.value.set(-time * 0.009, time * 0.011);
      waveUniforms.seaTime.value = time;
      for (const b of boats) {
        b.boat.position.x = b.x + Math.sin(time * 0.02 + b.phase) * 40;
        b.boat.position.y = SEA_LEVEL + waveHeight(b.boat.position.x, b.z, b.calm) * 0.8;
        b.boat.rotation.z = Math.sin(time * 0.8 + b.phase) * 0.05;
      }
    },
    /** 夜は灯台が光る */
    setNight(on) { lampMat.emissiveIntensity = on ? 2.5 : 0.4; },
  };
}
