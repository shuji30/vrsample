import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { pavement } from './pavement.js';
import { SEA_LEVEL } from './hill.js';

/**
 * 高速道路・取り付け道路・ループ橋の、本物らしい見た目の部品（road.js が使う）。見た目だけで、走れる所や当たりには関わらない。
 *
 * 路面の線・わだち・補修の跡と、コンクリートの汚れは、絵ではなくシェーダーで描く（近くでぼけず、遠くでちらつかない）。
 * 道に沿う形（壁・手すり・床版・桁）は、断面を中心線に沿って伸ばして作る（sweep）。同じ形の小物は InstancedMesh にまとめる
 */

const NOISE = `
  float hwHash( vec2 p ) { vec3 q = fract( vec3( p.xyx ) * 0.1031 ); q += dot( q, q.yzx + 33.33 ); return fract( ( q.x + q.y ) * q.z ); }
  float hwNoise( vec2 p ) {
    vec2 i = floor( p ), f = fract( p ); f = f * f * ( 3.0 - 2.0 * f );
    return mix( mix( hwHash( i ), hwHash( i + vec2( 1, 0 ) ), f.x ), mix( hwHash( i + vec2( 0, 1 ) ), hwHash( i + vec2( 1, 1 ) ), f.x ), f.y );
  }
  // 幅 w の線の濃さ。画素より細くなったら、そのぶん薄く（ちらつき止め）
  float hwLine( float d, float w, float px ) { return clamp( ( w * 0.5 - abs( d ) ) / px + 0.5, 0.0, 1.0 ) * min( 1.0, w / px ); }`;
const f1 = (v) => Number(v).toFixed(4);

/**
 * 路面。uv は m（x = 中心からの横、y = 道のり）
 * @param {{ edge: number, lanes?: number[], center?: 'double'|'dash'|null, dash?: number, wheels: number[], joint?: number }} o
 *   edge 外側の白線の位置、lanes 車線の境の破線の位置、dash 破線の 1 回の長さ、wheels 車線の真ん中の位置、joint 橋の継ぎ目の間隔（0 = なし）
 */
export function roadSurface({ edge, lanes = [], center = null, dash = 20, wheels, joint = 0 }) {
  const m = pavement(new THREE.MeshStandardMaterial({ color: 0x565047, roughness: 0.92, polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -4 }));
  const base = m.onBeforeCompile;
  const dashes = [...lanes, ...(center === 'dash' ? [0] : [])];
  m.onBeforeCompile = (shader) => {
    base(shader);
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nvarying vec2 vRoad;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvRoad = uv;');
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', `#include <common>\nvarying vec2 vRoad;\nfloat hwPaint;${NOISE}`)
      .replace('#include <color_fragment>', `#include <color_fragment>
        {
          float x = vRoad.x, s = vRoad.y;
          float px = max( fwidth( x ), 0.002 ), ps = max( fwidth( s ), 0.002 );
          // わだち（車輪の通り道は黒くなめらか、車線の真ん中は油で少し濃い）
          float worn = 0.0;
          ${wheels.map((w) => `worn += exp( -pow( ( abs( x - ${f1(w)} ) - 0.82 ) / 0.3, 2.0 ) ) + 0.5 * exp( -pow( ( x - ${f1(w)} ) / 0.22, 2.0 ) );`).join('\n          ')}
          diffuseColor.rgb *= 1.0 - 0.26 * worn * ( 0.7 + 0.6 * hwNoise( vec2( x * 1.5, s * 0.06 ) ) );
          // 補修で貼りかえた四角
          vec2 cell = vec2( floor( x / 3.3 ), floor( s / 31.0 ) );
          float pick = hwHash( cell + 4.7 );
          float at = s - cell.y * 31.0 - 4.0 - 10.0 * hwHash( cell + 9.1 );
          float len = 3.0 + 9.0 * hwHash( cell + 2.3 );
          float patchIn = step( pick, 0.24 ) * smoothstep( 0.0, ps, at ) * smoothstep( 0.0, ps, len - at );
          diffuseColor.rgb *= 1.0 - patchIn * ( 0.2 - 0.34 * hwHash( cell + 1.9 ) );
          // ひびをふさいだ黒い筋
          float crack = x - ( floor( x / 3.3 ) + 0.5 ) * 3.3 - 1.9 * ( hwNoise( vec2( s * 0.33, cell.x * 7.0 ) ) - 0.5 ) - 0.25 * ( hwNoise( vec2( s * 2.1, 3.0 ) ) - 0.5 );
          diffuseColor.rgb *= 1.0 - 0.5 * hwLine( crack, 0.035, px ) * smoothstep( 0.68, 0.76, hwNoise( vec2( s * 0.045, cell.x * 3.0 + 20.0 ) ) );
          // 路肩：砂ぼこりと、壁ぎわの黒ずみ
          float out1 = abs( x ) - ${f1(edge)};
          diffuseColor.rgb = mix( diffuseColor.rgb, vec3( 0.13, 0.122, 0.105 ), 0.42 * smoothstep( 0.05, 0.4, out1 ) * ( 0.45 + 0.9 * hwNoise( vec2( x * 4.0, s * 0.5 ) ) ) );
          ${joint ? `// 橋の継ぎ目：鋼のくしの歯と、両わきの打ちかえたコンクリート
          float j = ( fract( s / ${f1(joint)} + 0.5 ) - 0.5 ) * ${f1(joint)};
          diffuseColor.rgb = mix( diffuseColor.rgb, vec3( 0.15, 0.145, 0.135 ) * ( 0.85 + 0.3 * hwNoise( vRoad * 9.0 ) ), hwLine( j, 0.95, ps ) );
          float tooth = ( abs( fract( x * 7.0 ) - 0.5 ) - 0.25 ) * 0.16;
          float steel = hwLine( j, 0.34, ps );
          diffuseColor.rgb = mix( diffuseColor.rgb, vec3( 0.12, 0.122, 0.125 ), steel );
          diffuseColor.rgb = mix( diffuseColor.rgb, vec3( 0.012 ), steel * hwLine( j - tooth, 0.03, ps ) );` : 'float steel = 0.0;'}
          // 白線・黄線。はげ・タイヤの黒ずみ
          float white = hwLine( abs( x ) - ${f1(edge)}, 0.2, px );
          float on = smoothstep( -ps * 0.5, ps * 0.5, 4.0 - abs( mod( s, ${f1(dash)} ) - 4.5 ) );
          ${dashes.map((d) => `white = max( white, on * hwLine( x - ${f1(d)}, 0.15, px ) );`).join('\n          ')}
          float yellow = ${center === 'double' ? 'hwLine( abs( x ) - 0.17, 0.15, px )' : '0.0'};
          float chip = hwNoise( vRoad * vec2( 26.0, 19.0 ) ) * 0.6 + hwNoise( vRoad * vec2( 7.0, 2.3 ) + 5.0 ) * 0.55;
          float keep = mix( 1.0 - 0.75 * smoothstep( 0.68, 0.9, chip ), 0.93, smoothstep( 0.01, 0.06, px ) ) * ( 1.0 - steel );
          float grime = 0.82 + 0.18 * hwNoise( vec2( x * 3.0, s * 0.2 ) );
          diffuseColor.rgb = mix( diffuseColor.rgb, vec3( 0.72, 0.72, 0.69 ) * grime, white * keep );
          diffuseColor.rgb = mix( diffuseColor.rgb, vec3( 0.68, 0.43, 0.07 ) * grime, yellow * keep );
          hwPaint = max( white, yellow ) * keep * 0.3 + 0.1 * min( worn, 1.0 ) + 0.35 * steel;
        }`)
      .replace('#include <roughnessmap_fragment>', '#include <roughnessmap_fragment>\nroughnessFactor -= hwPaint;');
  };
  const key = `road${[edge, dash, joint, center, ...lanes, '/', ...wheels].join(',')}`;
  m.customProgramCacheKey = () => key;
  return m;
}

/**
 * 風雨にさらされたコンクリート。along：uv が m（x = 道のり、y = 高さ）の、道に沿う物。along でなければ世界座標から（橋脚。水ぎわは黒ずむ）
 */
export function oldConcrete({ color = 0xb3b0a7, along = true } = {}) {
  const m = new THREE.MeshStandardMaterial({ color, roughness: 0.93 });
  m.onBeforeCompile = (shader) => {
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nvarying vec2 vWear;')
      .replace('#include <begin_vertex>', `#include <begin_vertex>\n${along ? 'vWear = uv;' : `{ vec4 w = modelMatrix * vec4( position, 1.0 ); vWear = vec2( w.x + w.z, w.y - ${f1(SEA_LEVEL)} ); }`}`);
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', `#include <common>\nvarying vec2 vWear;${NOISE}`)
      .replace('#include <color_fragment>', `#include <color_fragment>
        {
          float u = vWear.x, h = vWear.y;
          float px = max( max( fwidth( u ), fwidth( h ) ), 0.002 );
          float fine = 1.0 - smoothstep( 0.02, 0.12, px );
          float mid = 1.0 - smoothstep( 0.15, 0.7, px );
          diffuseColor.rgb *= 0.9 + 0.2 * hwNoise( vec2( u * 0.13, h * 0.7 ) ) + 0.1 * ( hwNoise( vWear * vec2( 31.0, 37.0 ) ) - 0.5 ) * fine;
          // 雨だれ
          float drip = smoothstep( 0.5, 0.95, hwNoise( vec2( u * 5.0, h * 0.35 ) ) ) * ( 0.35 + 0.65 * hwNoise( vec2( u * 0.6, 3.0 ) ) );
          diffuseColor.rgb *= 1.0 - 0.3 * drip * mid;
          ${along ? `// 型枠の継ぎ目（10m ごと）・足もとの泥はね・タイヤのこすれ
          float gap = ( fract( u / 10.0 + 0.5 ) - 0.5 ) * 10.0;
          diffuseColor.rgb *= 1.0 - 0.7 * hwLine( gap, 0.03, max( fwidth( u ), 0.002 ) );
          diffuseColor.rgb *= 1.0 - 0.1 * step( 0.5, hwHash( vec2( floor( u / 10.0 + 0.5 ), 1.0 ) ) );
          if ( h > 0.0 ) {
            diffuseColor.rgb = mix( diffuseColor.rgb, vec3( 0.11, 0.1, 0.085 ), 0.55 * smoothstep( 0.34, 0.0, h + 0.14 * hwNoise( vec2( u * 2.0, 1.0 ) ) ) );
            float scuff = smoothstep( 0.7, 0.8, hwNoise( vec2( u * 0.22, floor( h * 17.0 ) * 3.1 ) ) ) * smoothstep( 0.1, 0.2, h ) * smoothstep( 0.62, 0.45, h );
            diffuseColor.rgb *= 1.0 - 0.45 * scuff * ( 0.4 + 0.6 * hwNoise( vec2( u * 3.0, h * 60.0 ) ) );
          }` : `float wet = h + 0.5 * ( hwNoise( vec2( u * 1.7, 4.0 ) ) - 0.5 );
          diffuseColor.rgb = mix( diffuseColor.rgb, vec3( 0.3, 0.3, 0.26 ), 0.5 * smoothstep( 3.2, 1.2, wet ) );
          diffuseColor.rgb = mix( diffuseColor.rgb, vec3( 0.045, 0.055, 0.035 ), 0.85 * smoothstep( 1.35, 0.9, wet ) );
          diffuseColor.rgb *= 1.0 - 0.2 * hwLine( ( fract( h / 3.0 ) - 0.5 ) * 3.0, 0.03, max( fwidth( h ), 0.002 ) );`}
        }`);
  };
  m.customProgramCacheKey = () => `oldConcrete${along ? 1 : 0}`;
  return m;
}

/**
 * 断面 profile（[[横, 高さ], …]。横は路面の端（half）から外へ、half が 0 なら中心から左へ）を、道に沿って伸ばす。
 * 並びは、進む向きに見て、表が外を向く順（内側の面を上へ → 上 → 外側の面を下へ → 下）。keep(i, side) が偽の所は作らず、切り口にふたをする
 */
export function sweep(pts, tans, { half = () => 0, closed = false, sides = [1], profile, keep = null, step = 2, cap = false, material, name = '', shadow = true }) {
  const pos = [];
  const nor = [];
  const uv = [];
  const idx = [];
  const n = pts.length;
  const last = closed ? n : n - 1;
  const at = (k, side, [off, y]) => {
    const i = k % n;
    const h = (half(i) + off) * side;
    pos.push(pts[i].x + tans[i].z * h, pts[i].y + y, pts[i].z - tans[i].x * h);
    uv.push(k, y);
  };
  for (const side of sides) {
    const on = (i) => i >= 0 && i < last && (!keep || (keep(i % n, side) && keep(Math.min(i + step, last) % n, side)));
    for (let i = 0; i < last; i += step) {
      if (!on(i)) continue;
      const j = Math.min(i + step, last);
      for (let k = 0; k + 1 < profile.length; k++) {
        if (profile[k + 1].cut) continue;
        const [oa, ya] = profile[k];
        const [ob, yb] = profile[k + 1];
        const len = Math.hypot(ob - oa, yb - ya) || 1;
        const b = pos.length / 3;
        at(i, side, profile[k]); at(j, side, profile[k]); at(j, side, profile[k + 1]); at(i, side, profile[k + 1]);
        for (const q of [i, j, j, i]) {
          const t = tans[q % n];
          const s = (-(yb - ya) / len) * side;
          nor.push(t.z * s, (ob - oa) / len, -t.x * s);
        }
        if (side > 0) idx.push(b, b + 1, b + 2, b, b + 2, b + 3);
        else idx.push(b, b + 2, b + 1, b, b + 3, b + 2);
      }
      if (!cap) continue;
      for (const [k, edge, dir] of [[i, !on(i - step) && !(closed && i === 0), -1], [j, !on(j) && !(closed && j === last), 1]]) {
        if (!edge) continue;
        const b = pos.length / 3;
        const t = tans[k % n];
        for (const p of profile) { at(k, side, p); nor.push(t.x * dir, 0, t.z * dir); }
        for (let q = 1; q + 1 < profile.length; q++) {
          if (dir * side < 0) idx.push(b, b + q, b + q + 1);
          else idx.push(b, b + q + 1, b + q);
        }
      }
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  g.setIndex(idx);
  const mesh = new THREE.Mesh(g, material);
  mesh.name = name;
  mesh.castShadow = shadow;
  mesh.receiveShadow = true;
  return mesh;
}

/** 壁の断面（車が当たっても乗り上げない、足もとが斜めの形）。down は外側の下の端 */
export const wallProfile = (down) => [[0, 0], [0.03, 0.09], [0.17, 0.36], [0.22, 0.92], [0.25, 0.95], [0.39, 0.95], [0.42, 0.92], [0.42, down]];
/** 壁の上の手すり（鋼の管） */
export const RAIL = [[0.28, 1.27], [0.3, 1.31], [0.34, 1.31], [0.36, 1.27], [0.34, 1.23], [0.3, 1.23], [0.28, 1.27]];
/** 床版の下の面（half = 0。左の端 → 右の端）。half は路面の半幅 */
export const slabProfile = (half, edge = -0.42) => [[half + 0.42, edge], [half - 0.6, edge - 0.14], [-half + 0.6, edge - 0.14], [-half - 0.42, edge]];
/** 鋼の桁（I 形）の断面を、横 x に 1 本 */
export function girderProfile(x, top, bottom) {
  const w = 0.07;
  const f = 0.27;
  return [[x + w, top], [x + w, bottom + 0.08], [x + f, bottom + 0.08], [x + f, bottom], [x - f, bottom], [x - f, bottom + 0.08], [x - w, bottom + 0.08], [x - w, top]];
}

const _m = new THREE.Matrix4();
const _q = new THREE.Quaternion();
const _v = new THREE.Vector3();
const _s = new THREE.Vector3(1, 1, 1);
const UP = new THREE.Vector3(0, 1, 0);
/** 同じ形を並べる。list：[x, y, z, 向き] */
export function repeat(name, geometry, material, list, shadow = false) {
  const mesh = new THREE.InstancedMesh(geometry, material, Math.max(1, list.length));
  mesh.count = list.length;
  mesh.name = name;
  mesh.castShadow = shadow;
  mesh.receiveShadow = shadow;
  list.forEach(([x, y, z, turn], i) => mesh.setMatrixAt(i, _m.compose(_v.set(x, y, z), _q.setFromAxisAngle(UP, turn), _s)));
  mesh.computeBoundingSphere();
  return mesh;
}
/** 道の進む向き t に向けた板などの向き。dir が 1 なら、道のりの増える向きに走る車から見える（表の +Z が手前を向く） */
export const facing = (t, dir = 1) => Math.atan2(-t.x * dir, -t.z * dir);

function part(geometry, x, y, z, rx = 0, ry = 0, rz = 0) {
  geometry.applyMatrix4(new THREE.Matrix4().compose(new THREE.Vector3(x, y, z), new THREE.Quaternion().setFromEuler(new THREE.Euler(rx, ry, rz)), new THREE.Vector3(1, 1, 1)));
  const g = geometry.index ? geometry.toNonIndexed() : geometry;
  for (const k of Object.keys(g.attributes)) if (!['position', 'normal', 'uv'].includes(k)) g.deleteAttribute(k);
  return g;
}

/** 街灯の柱・腕・灯具の箱（1 つの形。根もとが原点、腕は +Z へ reach）と、光る面 */
export function lampGeometry(height, reach) {
  const arm = new THREE.CatmullRomCurve3([new THREE.Vector3(0, height - 1.5, 0), new THREE.Vector3(0, height - 0.7, 0.16), new THREE.Vector3(0, height - 0.2, 0.9), new THREE.Vector3(0, height, reach - 0.35)]);
  const body = mergeGeometries([
    part(new THREE.CylinderGeometry(0.065, 0.13, height - 1.4, 12), 0, (height - 1.4) / 2, 0),
    part(new THREE.CylinderGeometry(0.2, 0.2, 0.04, 12), 0, 0.02, 0),
    part(new THREE.BoxGeometry(0.16, 0.42, 0.1), 0, 0.95, -0.1),                // 点検のふた
    part(new THREE.BoxGeometry(0.44, 0.34, 0.8), 0, -0.17, 0.26),              // 壁の外へ張り出した受け
    part(new THREE.TubeGeometry(arm, 14, 0.048, 8), 0, 0, 0),
    part(new THREE.CylinderGeometry(0.19, 0.13, 0.95, 4, 1).rotateY(Math.PI / 4).rotateX(Math.PI / 2).scale(1.25, 0.4, 1), 0, height + 0.01, reach),
  ]);
  const lens = part(new THREE.BoxGeometry(0.26, 0.02, 0.66), 0, height - 0.055, reach + 0.02);
  return { body, lens };
}

/** 橋脚の頭（横梁）：両端が斜めに細くなる。width は横、原点は上の面の真ん中 */
export function pierCap(width, height, depth) {
  const w = width / 2;
  const s = new THREE.Shape([[-w, 0], [w, 0], [w, -height * 0.45], [w * 0.62, -height], [-w * 0.62, -height], [-w, -height * 0.45]].map(([x, y]) => new THREE.Vector2(x, y)));
  return new THREE.ExtrudeGeometry(s, { depth, bevelEnabled: true, bevelThickness: 0.05, bevelSize: 0.05, bevelSegments: 1 }).translate(0, -0.05, -depth / 2);
}

// --- 標識 -----------------------------------------------------------------------------
function canvasTexture(w, h, draw) {
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  draw(c.getContext('2d'));
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 8;
  return t;
}
const FONT = '"Yu Gothic UI","Hiragino Kaku Gothic ProN","Noto Sans JP",Meiryo,sans-serif';
function arrow(x, cx, cy, size, angle) {
  x.save();
  x.translate(cx, cy);
  x.rotate(angle);
  x.beginPath();
  for (const [a, b] of [[0, -1], [0.62, -0.3], [0.24, -0.3], [0.24, 1], [-0.24, 1], [-0.24, -0.3], [-0.62, -0.3]]) x.lineTo(a * size, b * size);
  x.closePath();
  x.fill();
  x.restore();
}
/**
 * 案内標識（緑の板）の絵。title 大きい字、roman その下の小さいローマ字、note いちばん下の帯の字、
 * turn 矢印の向き（rad。0 = 上、負 = 左。null なら矢印なし）、exit 左上の黄色い番号
 */
export function guideSign({ title, roman = '', note = '', turn = null, exit = '' }) {
  return canvasTexture(1024, 512, (x) => {
    x.fillStyle = '#d9dcd9';
    x.fillRect(0, 0, 1024, 512);
    x.fillStyle = '#0d6b3d';
    x.beginPath(); x.roundRect(6, 6, 1012, 500, 30); x.fill();
    x.strokeStyle = '#f4f6f3';
    x.lineWidth = 9;
    x.beginPath(); x.roundRect(22, 22, 980, 468, 22); x.stroke();
    x.fillStyle = '#f4f6f3';
    x.textBaseline = 'middle';
    x.textAlign = 'center';
    const left = turn === null ? 512 : 590;
    const room = turn === null ? 900 : 720;
    x.font = `bold 136px ${FONT}`;
    x.fillText(title, left, note ? 170 : 215, room);
    x.font = `600 62px Arial, sans-serif`;
    x.fillText(roman, left, note ? 280 : 345, room);
    if (note) {
      x.fillRect(22, 342, 980, 6);
      x.font = `bold 84px ${FONT}`;
      x.fillText(note, 512, 418, 900);
    }
    if (turn !== null) arrow(x, 130, note ? 205 : 275, 105, turn);
    if (exit) {
      x.fillStyle = '#f2c11d';
      x.beginPath(); x.roundRect(48, 44, 104, 72, 12); x.fill();
      x.fillStyle = '#143a26';
      x.font = 'bold 58px Arial, sans-serif';
      x.fillText(exit, 100, 82);
    }
  });
}
/** 電光の情報板 */
export function messageSign(lines) {
  return canvasTexture(1024, 384, (x) => {
    x.fillStyle = '#0a0b0c';
    x.fillRect(0, 0, 1024, 384);
    x.textAlign = 'center';
    x.textBaseline = 'middle';
    x.font = `bold 128px ${FONT}`;
    lines.forEach(([text, color], i) => { x.fillStyle = color; x.fillText(text, 512, 110 + i * 168, 960); });
    // 発光ダイオードの粒
    x.fillStyle = '#0a0b0c';
    for (let i = 0; i < 1024; i += 8) x.fillRect(i, 0, 2.5, 384);
    for (let i = 0; i < 384; i += 8) x.fillRect(0, i, 1024, 2.5);
  });
}
export const speedSign = (kmh) => canvasTexture(256, 256, (x) => {
  x.fillStyle = '#c8202a';
  x.beginPath(); x.arc(128, 128, 126, 0, 7); x.fill();
  x.fillStyle = '#f5f5f2';
  x.beginPath(); x.arc(128, 128, 96, 0, 7); x.fill();
  x.fillStyle = '#1d3f8f';
  x.font = 'bold 128px Arial, sans-serif';
  x.textAlign = 'center';
  x.textBaseline = 'middle';
  x.fillText(String(kmh), 128, 136);
});
/** 曲がりの矢印の板（黄色地に黒。右向き） */
export const chevronSign = () => canvasTexture(256, 256, (x) => {
  x.fillStyle = '#e9b416';
  x.fillRect(0, 0, 256, 256);
  x.fillStyle = '#15130e';
  for (const o of [14, 128]) {
    x.beginPath();
    for (const [a, b] of [[0, 20], [44, 20], [104, 128], [44, 236], [0, 236], [60, 128]]) x.lineTo(a + o, b);
    x.closePath();
    x.fill();
  }
});

/**
 * 門型の標識柱。原点は路面の中心、表は +Z。span 柱の位置、h 梁の高さ
 * @param {{ texture: THREE.Texture, x: number, y?: number, w: number, h: number }[]} boards
 */
export function signGantry({ span, h, boards, steel, back }) {
  const g = new THREE.Group();
  const parts = [];
  const bar = (ax, ay, az, bx, by, bz, r) => {
    const a = new THREE.Vector3(ax, ay, az);
    const d = new THREE.Vector3(bx, by, bz).sub(a);
    const geo = new THREE.CylinderGeometry(r, r, d.length(), 8);
    geo.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(UP, d.clone().normalize()));
    parts.push(part(geo, ax + d.x / 2, ay + d.y / 2, az + d.z / 2));
  };
  for (const s of [-1, 1]) {
    parts.push(part(new THREE.CylinderGeometry(0.14, 0.18, h + 0.5, 14), s * span, (h + 0.5) / 2, 0));
    parts.push(part(new THREE.CylinderGeometry(0.34, 0.34, 0.06, 14), s * span, 0.03, 0));
    parts.push(part(new THREE.BoxGeometry(0.62, 0.34, 0.7), s * (span - 0.1), -0.17, 0));   // 壁の外へ張り出した受け
  }
  // 上下 2 本の管と、斜めの筋かい
  const lo = h - 0.35;
  const hi = h + 0.35;
  bar(-span, lo, 0, span, lo, 0, 0.07);
  bar(-span, hi, 0, span, hi, 0, 0.07);
  const n = Math.max(4, Math.round((span * 2) / 1.1));
  for (let i = 0; i < n; i++) {
    const a = -span + (2 * span * i) / n;
    const b = -span + (2 * span * (i + 1)) / n;
    bar(a, i % 2 ? hi : lo, 0, b, i % 2 ? lo : hi, 0, 0.035);
  }
  for (const b of boards) {
    const y = b.y ?? h;
    const face = new THREE.Mesh(new THREE.PlaneGeometry(b.w, b.h), new THREE.MeshBasicMaterial({ map: b.texture, color: b.lit ?? 0xd8d8d8 }));
    face.position.set(b.x, y, 0.2);
    g.add(face);
    const plate = new THREE.Mesh(new THREE.BoxGeometry(b.w + (b.frame ?? 0.02), b.h + (b.frame ?? 0.02), 0.05), back);
    plate.position.set(b.x, y, 0.17);
    plate.castShadow = true;
    g.add(plate);
    for (const k of [-0.36, 0, 0.36]) parts.push(part(new THREE.BoxGeometry(0.07, b.h * 0.94, 0.07), b.x + k * b.w, y, 0.11));
  }
  const frame = new THREE.Mesh(mergeGeometries(parts), steel);
  frame.castShadow = true;
  g.add(frame);
  return g;
}