import * as THREE from 'three';
import { mergeGeometries, mergeVertices } from 'three/addons/utils/BufferGeometryUtils.js';

/**
 * サンゴ礁の、サンゴと岩の形と質感（並べるのは reef.js）。
 *
 * 形　　：枝サンゴ 3 種（細長い枝・太い指・こまかい茂み）、テーブルサンゴ（板の上に短い枝がびっしり）、脳サンゴ、
 *         口の厚い筒の海綿、ふさふさのソフトコーラル、先の丸いイソギンチャク、ウミウチワ（こまかい網）、でこぼこの岩
 * 陰と先：根元や内側の暗さ・伸びている先の白っぽさは、頂点の色（インスタンスの色に掛ける）
 * 表面　：1 枚の小さな立体ノイズの絵（48×48×48）を引いて、色むらと凹凸をシェーダーで付ける。絵には縮小版が付くので、遠くではひとりでに滑らかになる
 *   rock   ……石灰藻のピンク・紫、海藻の緑茶、砂のたまり、くぼみの暗さ
 *   maze   ……脳サンゴの、うねった溝
 *   polyp  ……枝やテーブルの、小さなポリプのつぶつぶ
 *   sponge ……海綿の、たてのすじと小さな穴
 */
export function mulberry(seed) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

// --- 立体ノイズ（8 マスで 1 まわりする） ----------------------------------------------------------
const CELLS = 8;
const lattice = (seed) => { const r = mulberry(seed); return Float32Array.from({ length: CELLS ** 3 }, r); };
const wrap = (i) => ((i % CELLS) + CELLS) % CELLS;
function smooth(grid, x, y, z) {
  const [ix, iy, iz] = [Math.floor(x), Math.floor(y), Math.floor(z)];
  const f = (t) => t * t * (3 - 2 * t);
  const [fx, fy, fz] = [f(x - ix), f(y - iy), f(z - iz)];
  let v = 0;
  for (let k = 0; k < 8; k++) {
    const [a, b, c] = [k & 1, (k >> 1) & 1, k >> 2];
    v += grid[wrap(ix + a) + CELLS * (wrap(iy + b) + CELLS * wrap(iz + c))] * (a ? fx : 1 - fx) * (b ? fy : 1 - fy) * (c ? fz : 1 - fz);
  }
  return v;
}
const bumps = lattice(41);
/** 形をでこぼこにするためのノイズ（−1〜1 ほど） */
const lumps = (x, y, z) => (smooth(bumps, x, y, z) - 0.5) * 1.3 + (smooth(bumps, x * 2.1 + 3, y * 2.1, z * 2.1) - 0.5) * 0.65 + (smooth(bumps, x * 4.3, y * 4.3 + 5, z * 4.3) - 0.5) * 0.3;

let noiseMap = null;
/** R：なめらかなノイズ G：別のノイズ B：つぶ（点からの近さ） */
function noiseTexture() {
  if (noiseMap) return noiseMap;
  const S = 48;
  const A = lattice(7);
  const B = lattice(19);
  const r = mulberry(23);
  const dots = Float32Array.from({ length: CELLS ** 3 * 3 }, () => 0.2 + r() * 0.6);
  const data = new Uint8Array(S * S * S * 4);
  const k = CELLS / S;
  let o = 0;
  for (let z = 0; z < S; z++) for (let y = 0; y < S; y++) for (let x = 0; x < S; x++) {
    const [px, py, pz] = [(x + 0.5) * k, (y + 0.5) * k, (z + 0.5) * k];
    data[o++] = smooth(A, px, py, pz) * 255;
    data[o++] = smooth(B, px, py, pz) * 255;
    let best = 1;
    const [ix, iy, iz] = [Math.floor(px), Math.floor(py), Math.floor(pz)];
    for (let c = -1; c <= 1; c++) for (let b = -1; b <= 1; b++) for (let a = -1; a <= 1; a++) {
      const q = (wrap(ix + a) + CELLS * (wrap(iy + b) + CELLS * wrap(iz + c))) * 3;
      const d = (ix + a + dots[q] - px) ** 2 + (iy + b + dots[q + 1] - py) ** 2 + (iz + c + dots[q + 2] - pz) ** 2;
      if (d < best) best = d;
    }
    data[o++] = (1 - Math.sqrt(best)) * 255;
    data[o++] = 255;
  }
  noiseMap = new THREE.Data3DTexture(data, S, S, S);
  noiseMap.wrapS = noiseMap.wrapT = noiseMap.wrapR = THREE.RepeatWrapping;
  noiseMap.minFilter = THREE.LinearMipmapLinearFilter;
  noiseMap.magFilter = THREE.LinearFilter;
  noiseMap.generateMipmaps = true;
  noiseMap.needsUpdate = true;
  return noiseMap;
}

// --- 表面 -------------------------------------------------------------------------------------
/** p は実寸（m）。bump は凹凸の高さ（m）、tone は色 */
const SURFACE = {
  rock: `
    vec3 q = vec3( p.x * 0.8 + p.z * 0.6, p.y, p.z * 0.8 - p.x * 0.6 ) + 0.35 * ( reefNoise( p * 0.21 ).rgb - 0.5 );
    vec3 n1 = reefNoise( q * 0.24 ).rgb;
    vec3 n2 = reefNoise( q * 0.62 + 0.3 ).rgb;
    vec3 n3 = reefNoise( p * 2.3 ).rgb;
    vec3 n4 = reefNoise( q * 7.0 ).rgb;
    float rough = n2.r * 0.35 + n3.r * 0.35 + n4.r * 0.3;
    float pit = smoothstep( 0.6, 0.35, n3.r ) * smoothstep( 0.4, 0.6, n2.g );
    bump = n2.r * 0.07 + abs( n3.r - 0.5 ) * 0.05 + n4.r * 0.008 + n4.b * 0.004 - pit * 0.03;
    tone *= 0.35 + 1.1 * rough;
    float ragged = ( n3.g - 0.5 ) * 0.35 + ( n4.g - 0.5 ) * 0.3;
    tone = mix( tone, vec3( 0.30, 0.14, 0.17 ) * ( 0.45 + 1.1 * rough ), smoothstep( 0.5, 0.66, n1.r + ragged ) * 0.75 );        // 石灰藻
    tone = mix( tone, vec3( 0.115, 0.125, 0.05 ) * ( 0.3 + 1.5 * n4.g ), smoothstep( 0.46, 0.62, n1.g + ragged ) * 0.85 );         // 海藻
    tone = mix( tone, vec3( 0.42, 0.17, 0.05 ) * ( 0.5 + 0.8 * n4.b ), smoothstep( 0.72, 0.78, n2.g + ragged * 0.7 ) * 0.85 );     // 薄く広がる海綿
    tone *= 1.0 - 0.6 * pit;`,
  maze: `
    vec3 n1 = reefNoise( p * 1.1 ).rgb;
    vec3 q = p * 105.0 + 7.0 * ( n1 - 0.5 );
    float w = dot( sin( q ), cos( q.yzx ) );
    float seen = 1.0 - smoothstep( 0.6, 1.8, fwidth( q.x ) + fwidth( q.y ) + fwidth( q.z ) );
    float ridge = mix( 0.62, smoothstep( -0.55, 0.35, w ), seen );
    float fine = texture( uNoise, p * 9.0 ).b;
    bump = ridge * 0.010 * seen + fine * 0.001;
    tone = mix( tone * vec3( 0.36, 0.46, 0.36 ), tone * ( 0.9 + 0.3 * fine ), ridge );
    tone *= 0.7 + 0.6 * texture( uNoise, p * 0.4 ).g;`,
  polyp: `
    vec3 n1 = texture( uNoise, p * 0.9 ).rgb;
    float dots = texture( uNoise, p * 7.5 ).b;
    float cup = smoothstep( 0.55, 0.8, dots );
    bump = smoothstep( 0.35, 0.7, dots ) * 0.004 - cup * 0.0015;
    tone *= 0.72 + 0.5 * n1.r;
    tone = mix( tone * 0.72, tone * 1.18 + 0.02, smoothstep( 0.3, 0.7, dots ) );`,
  sponge: `
    vec3 n1 = texture( uNoise, p * vec3( 2.2, 0.35, 2.2 ) ).rgb;
    float pore = smoothstep( 0.62, 0.78, texture( uNoise, p * 4.0 ).b );
    bump = n1.r * 0.022 - pore * 0.005;
    tone *= ( 0.6 + 0.75 * n1.r ) * ( 1.0 - 0.45 * pore );`,
};
/** 夜の海で、サンゴがほのかに光る強さ（昼・夕方は 0）と時間 */
export const reefGlow = { amount: { value: 0 }, time: { value: 0 } };
const GLOW = { rock: 0.07, maze: 0.42, polyp: 0.5, sponge: 0.4 };
/** 光る色：その色を鮮やかにして、青緑へ寄せる。ふちほど明るく、場所ごとにゆっくり明るさが変わる。seed は場所（GLSL の式） */
export function addGlow(shader, strength, seed) {
  shader.uniforms.uGlow = reefGlow.amount;
  shader.uniforms.uGlowTime = reefGlow.time;
  shader.fragmentShader = shader.fragmentShader
    .replace('#include <common>', '#include <common>\nuniform float uGlow;\nuniform float uGlowTime;')
    .replace('#include <emissivemap_fragment>', `#include <emissivemap_fragment>
      if ( uGlow > 0.0 ) {
        vec3 c = diffuseColor.rgb;
        float m = max( c.r, max( c.g, c.b ) ) + 0.001;
        vec3 hue = mix( pow( c / m, vec3( 2.2 ) ), vec3( 0.03, 0.62, 0.85 ), 0.45 );
        float rim = pow( 1.0 - abs( dot( normal, normalize( vViewPosition ) ) ), 2.0 );
        float wave = 0.55 + 0.45 * sin( uGlowTime * 0.6 + ${seed} );
        totalEmissiveRadiance += hue * smoothstep( 0.02, 0.6, m ) * ( 0.45 + 1.1 * rim ) * wave * uGlow * ${strength.toFixed(3)};
      }`);
}
/** 材質に、立体ノイズの色むらと凹凸を足す（すでにある onBeforeCompile ＝ ゆれ も残す） */
export function textured(mat, kind) {
  const before = mat.onBeforeCompile;
  const key = mat.customProgramCacheKey.bind(mat)();
  mat.vertexColors = true;
  mat.onBeforeCompile = (shader, renderer) => {
    before?.call(mat, shader, renderer);
    shader.uniforms.uNoise = { value: noiseTexture() };
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nvarying vec3 vReef;')
      .replace('#include <begin_vertex>', `vReef = position;
        #ifdef USE_INSTANCING
          vReef = position * vec3( length( instanceMatrix[ 0 ].xyz ), length( instanceMatrix[ 1 ].xyz ), length( instanceMatrix[ 2 ].xyz ) ) + instanceMatrix[ 3 ].xyz * 0.73;
        #endif
        #include <begin_vertex>`);
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', '#include <common>\nprecision highp sampler3D;\nuniform sampler3D uNoise;\nvarying vec3 vReef;\nfloat reefBump;\n/** 近くでも升目が見えないように、なめらかに引く */\nvec4 reefNoise( vec3 p ) { vec3 t = p * 48.0 + 0.5; vec3 i = floor( t ); vec3 f = t - i; f = f * f * ( 3.0 - 2.0 * f ); return texture( uNoise, ( i + f - 0.5 ) / 48.0 ); }')
      .replace('#include <color_fragment>', `#include <color_fragment>
        {
          vec3 p = vReef;
          vec3 tone = diffuseColor.rgb;
          float bump = 0.0;
          ${SURFACE[kind]}
          diffuseColor.rgb = max( tone, vec3( 0.0 ) );
          reefBump = bump;
        }`)
      .replace('#include <normal_fragment_maps>', `#include <normal_fragment_maps>
        {
          vec3 sx = dFdx( - vViewPosition );
          vec3 sy = dFdy( - vViewPosition );
          vec3 r1 = cross( sy, normal );
          vec3 r2 = cross( normal, sx );
          float det = dot( sx, r1 );
          vec3 grad = sign( det ) * ( dFdx( reefBump ) * r1 + dFdy( reefBump ) * r2 );
          normal = normalize( abs( det ) * normal - grad * 0.55 );
        }`);
    addGlow(shader, GLOW[kind], 'vReef.x * 0.9 + vReef.z * 1.3');
  };
  mat.customProgramCacheKey = () => `${key}|reef-${kind}`;
  return mat;
}

// --- 形 ---------------------------------------------------------------------------------------
const UP = new THREE.Vector3(0, 1, 0);
/** 頂点ごとの明るさを付ける */
function shade(g, f) {
  const p = g.attributes.position;
  const c = new Float32Array(p.count * 3);
  for (let i = 0; i < p.count; i++) { const k = f(p.getX(i), p.getY(i), p.getZ(i), i); if (Array.isArray(k)) c.set(k, i * 3); else c.fill(k, i * 3, i * 3 + 3); }
  g.setAttribute('color', new THREE.BufferAttribute(c, 3));
  return g;
}
const bare = (g) => { for (const n of Object.keys(g.attributes)) if (!['position', 'normal', 'color'].includes(n)) g.deleteAttribute(n); return g; };
/** 太さの変わる管。points は芯の点、radii は太さ、tones は明るさ。先は丸く閉じる */
function limb(points, radii, tones, sides = 6) {
  const pos = [];
  const col = [];
  const index = [];
  const t = new THREE.Vector3();
  const a = new THREE.Vector3();
  const b = new THREE.Vector3();
  const n = points.length;
  for (let i = 0; i < n; i++) {
    t.copy(points[Math.min(n - 1, i + 1)]).sub(points[Math.max(0, i - 1)]).normalize();
    a.set(t.y, -t.x, t.z * 0.3 + 0.1).cross(t).normalize();
    b.crossVectors(t, a);
    for (let k = 0; k < sides; k++) {
      const w = k / sides * Math.PI * 2;
      const q = points[i].clone().addScaledVector(a, Math.cos(w) * radii[i]).addScaledVector(b, Math.sin(w) * radii[i]);
      pos.push(q.x, q.y, q.z);
      col.push(...[tones[i]].flat(), ...(Array.isArray(tones[i]) ? [] : [tones[i], tones[i]]));
    }
  }
  for (let i = 0; i + 1 < n; i++) for (let k = 0; k < sides; k++) {
    const p = i * sides + k;
    const q = i * sides + (k + 1) % sides;
    index.push(p, q, p + sides, q, q + sides, p + sides);
  }
  const top = points[n - 1].clone().addScaledVector(t, radii[n - 1] * 0.8);
  pos.push(top.x, top.y, top.z);
  col.push(...[tones[n - 1]].flat(), ...(Array.isArray(tones[n - 1]) ? [] : [tones[n - 1], tones[n - 1]]));
  for (let k = 0; k < sides; k++) index.push((n - 1) * sides + k, (n - 1) * sides + (k + 1) % sides, n * sides);
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  g.setIndex(index);
  g.computeVertexNormals();
  return g;
}

/** でこぼこの岩（単位の大きさ）。detail は細かさ */
export function rockGeometry(detail = 9) {
  const g = mergeVertices(bare(new THREE.IcosahedronGeometry(1, detail)).deleteAttribute('normal'));
  const p = g.attributes.position;
  const v = new THREE.Vector3();
  const depth = [];
  for (let i = 0; i < p.count; i++) {
    v.fromBufferAttribute(p, i);
    const big = 0.22 * Math.sin(v.x * 3.1 + v.y * 1.7) * Math.cos(v.z * 2.3);
    const n = lumps(v.x * 1.5 + 2, v.y * 1.5 + 2, v.z * 1.5 + 2);
    depth.push(n);
    v.multiplyScalar(1 + big + n * 0.34 - 0.16 * Math.abs(smooth(bumps, v.x * 2.6 + 1, v.y * 2.6 + 6, v.z * 2.6 + 3) - 0.5) * 2 + 0.05);
    if (v.y < -0.3) v.y = -0.3 + (v.y + 0.3) * 0.3;     // 底は平ら（砂に埋まる）
    p.setXYZ(i, v.x, v.y, v.z);
  }
  g.computeVertexNormals();
  return shade(g, (x, y, z, i) => THREE.MathUtils.clamp(0.95 + depth[i] * 0.7, 0.45, 1.25) * THREE.MathUtils.clamp(0.62 + (y + 0.3) * 0.5, 0.5, 1));
}

/** 脳サンゴ：少しいびつな丸い塊（溝はシェーダー） */
export function brainGeometry() {
  const g = mergeVertices(bare(new THREE.SphereGeometry(1, 30, 16, 0, Math.PI * 2, 0, Math.PI * 0.62)).deleteAttribute('normal'));
  const p = g.attributes.position;
  const v = new THREE.Vector3();
  for (let i = 0; i < p.count; i++) {
    v.fromBufferAttribute(p, i);
    v.multiplyScalar(1 + 0.12 * lumps(v.x * 1.3 + 1, v.y * 1.3 + 4, v.z * 1.3));
    p.setXYZ(i, v.x, v.y - 0.3, v.z);
  }
  g.computeVertexNormals();
  return shade(g, (x, y) => THREE.MathUtils.clamp(0.5 + (y + 0.5) * 0.55, 0.4, 1.08));
}

/** 枝サンゴ（高さ約 1）。kind 0：細長い枝がまばらに立つ 1：太い指のような枝 2：こまかい枝の茂み */
export function branchGeometry(seed, kind = 0) {
  const rng = mulberry(seed);
  const K = [
    { trunks: 5, lean: 0.55, len: 0.34, r: 0.042, taper: 0.74, depth: 3, fork: [2, 2, 2], spread: 0.62, shrink: 0.8 },
    { trunks: 9, lean: 0.75, len: 0.3, r: 0.07, taper: 0.8, depth: 1, fork: [3], spread: 0.6, shrink: 0.72 },
    { trunks: 7, lean: 0.95, len: 0.24, r: 0.036, taper: 0.72, depth: 3, fork: [2, 2, 2], spread: 0.75, shrink: 0.74 },
  ][kind];
  const parts = [];
  const grow = (from, dir, len, r, depth) => {
    const bend = new THREE.Vector3(rng() - 0.5, 0.35 + rng() * 0.3, rng() - 0.5).multiplyScalar(0.55);
    const mid = from.clone().addScaledVector(dir, len * 0.5);
    const d2 = dir.clone().add(bend).normalize();
    const to = mid.clone().addScaledVector(d2, len * 0.5);
    const low = THREE.MathUtils.clamp(0.42 + from.y * 0.75, 0.4, 0.95);
    const high = THREE.MathUtils.clamp(0.42 + to.y * 0.75, 0.45, 1);
    const tip = depth === 0;
    const r2 = r * K.taper;
    parts.push(limb([from, mid, to], [r, (r + r2) * 0.5 * (kind === 1 ? 1.08 : 1), tip ? r2 * 0.8 : r2], [low, (low + high) / 2, tip ? [1.55, 1.5, 1.55] : high], kind === 1 ? 7 : 5));
    if (tip) return;
    const n = K.fork[K.depth - depth];
    const turn = rng() * 6.28;
    for (let k = 0; k < n; k++) {
      const a = turn + k / n * Math.PI * 2 + (rng() - 0.5) * 0.8;
      const d = d2.clone().add(new THREE.Vector3(Math.cos(a) * K.spread, 0.15 + rng() * 0.3, Math.sin(a) * K.spread)).normalize();
      grow(to.clone().addScaledVector(d2, -r2 * 0.4), d, len * K.shrink * (0.8 + rng() * 0.4), r2, depth - 1);
    }
  };
  for (let k = 0; k < K.trunks; k++) {
    const a = k / K.trunks * Math.PI * 2 + rng() * 0.8;
    const out = K.lean * (0.25 + 0.75 * rng());
    grow(new THREE.Vector3(Math.cos(a) * 0.07, -0.04, Math.sin(a) * 0.07), new THREE.Vector3(Math.cos(a) * out, 1, Math.sin(a) * out).normalize(), K.len * (0.8 + rng() * 0.4), K.r, K.depth);
  }
  return mergeGeometries(parts);
}

/** テーブルサンゴ：短い柄の上に、ふちの欠けた平たい板。上の面に短い枝がびっしり（直径 1） */
export function tableGeometry() {
  const rng = mulberry(88);
  const edge = (a) => 0.46 + 0.035 * Math.sin(a * 3 + 1) + 0.022 * Math.sin(a * 7) + 0.012 * Math.sin(a * 17 + 2);
  const height = (r, a) => 0.34 + r * r * 0.34 + Math.sin(a * 5) * 0.03 * r;
  const A = 40;
  const pos = [];
  const col = [];
  const index = [];
  // 下の面：柄から広がる。上の面：ふちが白っぽい
  const ring = (r, drop, tone) => { for (let k = 0; k < A; k++) { const a = k / A * Math.PI * 2; const q = r * edge(a) / 0.46; pos.push(Math.cos(a) * q, height(q, a) - drop, Math.sin(a) * q); col.push(tone, tone, tone); } };
  for (const [r, d, t] of [[0.07, 0.4, 0.35], [0.06, 0.2, 0.4], [0.12, 0.07, 0.42], [0.3, 0.035, 0.5], [0.45, 0.02, 0.75], [0.47, 0.008, 1.45], [0.44, 0, 1.25], [0.3, 0, 0.95], [0.14, 0, 0.8], [0.01, 0, 0.75]]) ring(r, d, t);
  const R = pos.length / 3 / A;
  for (let i = 0; i + 1 < R; i++) for (let k = 0; k < A; k++) { const p = i * A + k; const q = i * A + (k + 1) % A; index.push(p, p + A, q, q, p + A, q + A); }
  const plate = new THREE.BufferGeometry();
  plate.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  plate.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  plate.setIndex(index);
  plate.computeVertexNormals();
  const parts = [plate];
  for (let k = 0; k < 230; k++) {
    const a = k * 2.39996;
    const r = Math.sqrt((k + 0.5) / 230) * edge(a) * 0.97;
    const from = new THREE.Vector3(Math.cos(a) * r, height(r, a) - 0.006, Math.sin(a) * r);
    const d = new THREE.Vector3(Math.cos(a) * r * 1.6 + (rng() - 0.5) * 0.6, 1, Math.sin(a) * r * 1.6 + (rng() - 0.5) * 0.6).normalize();
    const len = 0.022 + rng() * 0.022;
    parts.push(limb([from, from.clone().addScaledVector(d, len)], [0.0085, 0.0055], [0.7, 1.35], 4));
  }
  return mergeGeometries(parts);
}

/** 筒の海綿：根元から立つ何本かの、口の厚い筒（高さ約 1）。中は暗い */
export function tubeGeometry(seed) {
  const rng = mulberry(seed);
  const parts = [];
  const n = 5 + Math.floor(rng() * 3);
  for (let k = 0; k < n; k++) {
    const a = k * 2.4 + rng();
    const h = 0.38 + rng() * 0.62;
    const r = 0.06 + rng() * 0.045;
    const S = 14;
    const profile = [[0.72, 0, 0.4], [0.95, 0.15, 0.55], [1.12, 0.45, 0.8], [1.04, 0.75, 0.95], [1.1, 0.95, 1.1], [1.06, 1.0, 1.3], [0.9, 1.01, 1.25], [0.76, 0.97, 0.8], [0.7, 0.8, 0.22], [0.5, 0.45, 0.06]];
    const lean = new THREE.Vector3(Math.cos(a), 0, Math.sin(a)).multiplyScalar(0.1 + rng() * 0.16);
    const pos = [];
    const col = [];
    const index = [];
    for (const [w, y, tone] of profile) for (let j = 0; j < S; j++) {
      const t = j / S * Math.PI * 2;
      const q = r * w * (1 + 0.07 * Math.sin(t * 3 + k) + 0.05 * Math.sin(y * 9 + t * 2 + k));
      pos.push(Math.cos(t) * q + Math.cos(a) * 0.1 + lean.x * y * (0.6 + 0.6 * y), y * h - 0.03, Math.sin(t) * q + Math.sin(a) * 0.1 + lean.z * y * (0.6 + 0.6 * y));
      col.push(tone, tone, tone);
    }
    for (let i = 0; i + 1 < profile.length; i++) for (let j = 0; j < S; j++) { const p = i * S + j; const q = i * S + (j + 1) % S; index.push(p, p + S, q, q, p + S, q + S); }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
    g.setIndex(index);
    g.computeVertexNormals();
    parts.push(g);
  }
  return mergeGeometries(parts);
}

/** ソフトコーラル：やわらかい幹から枝分かれし、先に小さなつぶが房になる（高さ約 0.5） */
export function softGeometry(seed) {
  const rng = mulberry(seed);
  const parts = [];
  const puff = mergeVertices(bare(new THREE.IcosahedronGeometry(1, 0)).deleteAttribute('normal'));
  const pale = [0.95, 0.85, 0.85];
  const branch = (from, dir, len, r, depth) => {
    const to = from.clone().addScaledVector(dir, len);
    parts.push(limb([from, from.clone().lerp(to, 0.5), to], [r, r * 0.85, r * 0.6], [pale.map((v) => v * 0.6), pale.map((v) => v * 0.9), pale], 6));
    if (depth === 0) {
      for (let k = 0; k < 6; k++) {
        const g = puff.clone();
        const s = 0.011 + rng() * 0.01;
        g.scale(s, s, s);
        const d = new THREE.Vector3().setFromSphericalCoords(1, Math.acos(1 - rng() * 1.5), rng() * 6.28);
        g.translate(to.x + d.x * 0.03, to.y + d.y * 0.03, to.z + d.z * 0.03);
        g.computeVertexNormals();
        const tone = 0.75 + rng() * 0.6;
        parts.push(shade(g, () => tone));
      }
      return;
    }
    const n = depth === 2 ? 5 : 3;
    for (let k = 0; k < n; k++) {
      const a = k / n * 6.28 + rng();
      branch(from.clone().lerp(to, 0.55 + 0.45 * rng()), new THREE.Vector3(Math.cos(a) * 0.9, 0.55 + rng() * 0.5, Math.sin(a) * 0.9).normalize(), len * (0.5 + rng() * 0.2), r * 0.5, depth - 1);
    }
  };
  branch(new THREE.Vector3(0, -0.03, 0), UP.clone(), 0.27, 0.04, 2);
  return mergeGeometries(parts);
}

/** イソギンチャク：短い胴と、先の丸い触手が何十本も（高さ約 0.5） */
export function anemoneGeometry() {
  const rng = mulberry(61);
  const body = shade(bare(new THREE.CylinderGeometry(0.17, 0.15, 0.13, 18, 1)), (x, y) => (y > 0 ? 0.35 : 0.6));
  body.translate(0, 0.05, 0);
  const parts = [body];
  const N = 90;
  for (let k = 0; k < N; k++) {
    const a = k * 2.39996;
    const r = 0.02 + Math.sqrt(k / N) * 0.145;
    const len = (0.19 + (1 - r / 0.17) * 0.12) * (0.8 + rng() * 0.4);
    const d = new THREE.Vector3(Math.cos(a) * r * 4.2 + (rng() - 0.5) * 0.3, 1, Math.sin(a) * r * 4.2 + (rng() - 0.5) * 0.3).normalize();
    const p0 = new THREE.Vector3(Math.cos(a) * r, 0.1, Math.sin(a) * r);
    const p1 = p0.clone().addScaledVector(d, len * 0.5);
    const d2 = d.clone().lerp(UP, 0.35).normalize();
    const p2 = p1.clone().addScaledVector(d2, len * 0.36);
    const p3 = p2.clone().addScaledVector(d2, len * 0.1);
    const p4 = p3.clone().addScaledVector(d2, len * 0.06);
    parts.push(limb([p0, p1, p2, p3, p4], [0.012, 0.0095, 0.0075, 0.0125, 0.009], [0.3, 0.65, 0.9, [1.35, 1.0, 1.2], [1.5, 1.05, 1.3]], 5));
  }
  return mergeGeometries(parts.map((g) => (g.index ? g : mergeVertices(g))));
}

/** ウミウチワ：枝分かれした細い枝が、網のようにつながった扇（高さ 1 の、少し反った板に貼る） */
export function fanGeometry() {
  const g = bare(new THREE.PlaneGeometry(1, 1, 6, 6));
  const uv = new THREE.PlaneGeometry(1, 1, 6, 6).attributes.uv;
  g.translate(0, 0.5, 0);
  const p = g.attributes.position;
  for (let i = 0; i < p.count; i++) p.setZ(i, 0.28 * p.getX(i) ** 2 + 0.05 * Math.sin(p.getY(i) * 4));
  g.setAttribute('uv', uv);
  g.computeVertexNormals();
  return shade(g, (x, y) => 0.5 + 0.7 * y);
}
export function fanTexture() {
  const S = 512;
  const c = document.createElement('canvas');
  c.width = c.height = S;
  const x = c.getContext('2d');
  x.strokeStyle = '#fff';
  x.lineCap = 'round';
  const rng = mulberry(77);
  const tips = [];
  const branch = (px, py, a, w, d) => {
    const len = (d === 0 ? 80 : 56) * (0.8 + rng() * 0.45);
    const b = a + (rng() - 0.5) * 0.25;
    const qx = px + Math.cos(b) * len;
    const qy = py - Math.sin(b) * len;
    if (Math.hypot((qx - S / 2) / 1.05, (qy - S)) > 485 || qx < 8 || qx > S - 8 || qy < 8) return;
    x.lineWidth = w;
    x.beginPath(); x.moveTo(px, py); x.quadraticCurveTo((px + qx) / 2 + (rng() - 0.5) * 10, (py + qy) / 2, qx, qy); x.stroke();
    tips.push([qx, qy]);
    if (d > 8) return;
    const s = 0.3 + rng() * 0.22;
    const keep = Math.max(1.9, w * 0.72);
    branch(qx, qy, b + s, keep, d + 1);
    if (d < 5 || rng() < 0.4) branch(qx, qy, b - s, keep, d + 1);
  };
  for (const a of [0.55, 1.05, 1.55, 2.05, 2.6]) branch(S / 2, S - 4, a, 13, 0);
  // 近い枝どうしを、細い枝でつないで網にする
  x.lineWidth = 1.5;
  x.beginPath();
  for (let i = 0; i < tips.length; i++) {
    let n = 0;
    for (let j = i + 1; j < tips.length && n < 2; j++) {
      const d = Math.hypot(tips[i][0] - tips[j][0], tips[i][1] - tips[j][1]);
      if (d > 14 && d < 30) { x.moveTo(...tips[i]); x.lineTo(...tips[j]); n++; }
    }
  }
  x.stroke();
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 4;
  return t;
}