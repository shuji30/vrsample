import * as THREE from 'three';

/**
 * 風になびく髪。前髪（材質 FringeHair）は生え際を支点に、毛先ほど大きく巻き上がって、下の眉が見える。
 * 横の髪（LongHair・InnerHair）は、毛先ほど大きく風下へなびく。
 *
 * 揺れ骨（VRMC_springBone）は使わない。前髪は 1 本の骨にまとまっていて、毛束ごとに動かせないため。
 * 頂点シェーダーで、骨の変形の前（モデルの立ち姿勢の座標。Y が上、+Z が顔の前、m）に動かす。
 * 影も同じだけ動かす（動かさないと、めくれた額に前髪の影だけが残る）。
 * この名前の材質を持たないモデルでは、何もしない。
 */

const ROOT_Y = 1.662;        // 前髪の支点の高さ（生え際。ここより上は頭に付いたまま）
const REACH = 0.08;          // 支点から毛先まで（m）
const CURL = 2.0;            // いちばん強い突風での、毛先の向きの変わり方（rad）
const LOCK_TOP = 1.60;       // 横の髪が動きはじめる高さ
const LOCK_LEN = 0.42;
const LOCK_SWAY = 0.035;     // 横の髪の毛先が、いちばん強い突風で動く長さ（m）

const HEAD = /* glsl */`
uniform vec4 uHairWind;   // x: めくれ具合 0..1、y: そよぎの時刻、z: 風下の向き（顔から見た左 +X）、w: そよぎの強さ
`;
/** 前髪：曲がり具合が根元から一定に増えていく弧にする。角度を返し、p を動かす */
const FRINGE = /* glsl */`attribute vec2 aStrand;   // 毛束ごとの、めくれやすさと横への流れやすさ（-1..1）
float hairFringe( inout vec3 p ) {
  float s = clamp( ${ROOT_Y.toFixed(3)} - p.y, 0.0, ${REACH.toFixed(3)} );
  if ( s <= 0.0 ) return 0.0;
  // 毛束ごとに少しずらす（となりどうしは近い値にして、交差させない）
  float wave = sin( p.x * 95.0 + uHairWind.y * 7.0 ) * 0.6 + sin( p.x * 41.0 - uHairWind.y * 4.3 ) * 0.4;
  float a = ${CURL.toFixed(2)} * uHairWind.x * ( 1.0 + 0.10 * wave + 0.13 * aStrand.x ) + 0.16 * uHairWind.w * ( 1.0 + wave );
  float k = max( a, 1e-4 ) / ${REACH.toFixed(3)};
  float th = k * s;
  float ahead = ( 1.0 - cos( th ) ) / k;
  p.y += s - sin( th ) / k;
  // 額に沿って風下へ流れる。額は横へ行くほど奥まるので、そのぶん下げて付かず離れずにする
  float x0 = min( abs( p.x ), 0.09 );
  // 風下の端の毛束は、横の髪に当たるので、あまり外へ出さない
  p.x += uHairWind.z * ahead * ( 0.95 + 0.14 * aStrand.y ) * mix( 1.0, 0.3, smoothstep( -0.03, 0.07, p.x * uHairWind.z ) );
  float x1 = min( abs( p.x ), 0.09 );
  p.z += ahead * ( 0.30 + 0.08 * aStrand.x ) - 8.0 * ( x1 * x1 - x0 * x0 );
  return th;
}
`;
const LOCKS = /* glsl */`
void hairLocks( inout vec3 p ) {
  float t = clamp( ( ${LOCK_TOP.toFixed(2)} - p.y ) / ${LOCK_LEN.toFixed(2)}, 0.0, 1.0 );
  t = t * t * ( 3.0 - 2.0 * t );
  float wave = sin( uHairWind.y * 5.0 + p.y * 14.0 + p.x * 9.0 );
  float d = ${LOCK_SWAY.toFixed(3)} * t * ( uHairWind.x * ( 0.85 + 0.25 * wave ) + uHairWind.w * 0.22 * wave );
  // 風上の側の髪は、顔と首へ入らないよう、横へはほとんど動かさない
  float lee = smoothstep( -0.05, 0.05, p.x * uHairWind.z );
  p.x += uHairWind.z * d * mix( 0.12, 1.0, lee );
  p.z += abs( d ) * 0.45 * smoothstep( 0.0, 0.08, p.z );
  p.y += abs( d ) * 0.25;
}
`;

function bend(material, uniform, fringe) {
  const before = material.onBeforeCompile;
  material.onBeforeCompile = (shader, renderer) => {
    before?.call(material, shader, renderer);
    shader.uniforms.uHairWind = uniform;
    let v = shader.vertexShader
      .replace('#include <common>', `#include <common>\n${HEAD}${fringe ? FRINGE : LOCKS}`)
      .replace('#include <morphtarget_vertex>', `#include <morphtarget_vertex>\n${fringe ? 'hairFringe( transformed );' : 'hairLocks( transformed );'}`);
    // 面の向きも少し回す（全部回すと、裏返った毛先が空の色に光って灰色に見える）
    if (fringe) {
      v = v.replace('#include <morphnormal_vertex>', `#include <morphnormal_vertex>
      { vec3 hp = position; float th = hairFringe( hp ) * 0.2; float c = cos( th ); float n = sin( th );
        objectNormal.yz = vec2( objectNormal.y * c + objectNormal.z * n, objectNormal.z * c - objectNormal.y * n ); }`);
    }
    shader.vertexShader = v;
    // めくれて見える裏側は暗くする（空の光で灰色に見えるのを防ぐ）
    if (fringe) shader.fragmentShader = shader.fragmentShader.replace('#include <opaque_fragment>', '#include <opaque_fragment>\nif ( ! gl_FrontFacing ) gl_FragColor.rgb *= 0.4;');
  };
  const key = material.customProgramCacheKey?.bind(material);
  material.customProgramCacheKey = () => `${key ? key() : ''}|hairWind${fringe ? 'F' : 'L'}`;
  material.needsUpdate = true;
}

/** つながった面（毛束）ごとに、決まった乱数を 2 つ持たせる。1 枚の板のように持ち上がるのを防ぐ */
function markStrands(geometry) {
  if (geometry.getAttribute('aStrand')) return;
  const count = geometry.getAttribute('position').count;
  const root = Int32Array.from({ length: count }, (_, i) => i);
  const find = (i) => { while (root[i] !== i) { root[i] = root[root[i]]; i = root[i]; } return i; };
  const index = geometry.index;
  const total = index ? index.count : count;
  const at = (i) => (index ? index.getX(i) : i);
  for (let i = 0; i + 2 < total; i += 3) {
    const a = find(at(i));
    root[find(at(i + 1))] = a;
    root[find(at(i + 2))] = a;
  }
  const rand = (n) => { const x = Math.sin(n * 127.1 + 11.7) * 43758.5453; return (x - Math.floor(x)) * 2 - 1; };
  const out = new Float32Array(count * 2);
  for (let i = 0; i < count; i++) { const k = find(i); out[i * 2] = rand(k); out[i * 2 + 1] = rand(k + 0.37); }
  geometry.setAttribute('aStrand', new THREE.BufferAttribute(out, 2));
}

/** 読み込んだモデルに風を付ける。前髪の材質が無ければ null */
export function createHairWind(root) {
  const uniform = { value: new THREE.Vector4(0, 0, -1, 0) };
  const done = new Set();
  let fringeFound = false;
  root.traverse((o) => {
    if (!o.isMesh || Array.isArray(o.material)) return;
    const fringe = /^FringeHair/.test(o.material.name);
    if (!fringe && !/^(LongHair|InnerHair)/.test(o.material.name)) return;
    fringeFound ||= fringe;
    if (fringe) markStrands(o.geometry);
    if (!done.has(o.material)) { done.add(o.material); bend(o.material, uniform, fringe); }
    const depth = new THREE.MeshDepthMaterial();
    bend(depth, uniform, fringe);
    o.customDepthMaterial = depth;
  });
  if (!fringeFound) return null;

  let want = 0;       // 風の強さ（0..1）
  let calm = 0;       // そよぎの強さ
  let side = -1;
  let lift = 0;
  let speed = 0;
  return {
    /** gust：突風 0..1、breeze：そよぎ 0..1、dir：風下の向き（顔から見て左が +1、右が -1） */
    set({ gust = 0, breeze = 0, dir = -1 } = {}) { want = gust; calm = breeze; side = dir; },
    update(dt) {
      const step = Math.min(dt, 0.05);
      // 髪の重み：すぐには上がらず、下りるときに少しだけ行き過ぎて収まる
      speed += ((want - lift) * 70 - speed * 11) * step;
      lift = THREE.MathUtils.clamp(lift + speed * step, 0, 1.1);
      if (want === 0 && lift < 1e-3 && Math.abs(speed) < 1e-3) { lift = 0; speed = 0; }
      const v = uniform.value;
      v.x = lift;
      v.y = (v.y + step) % 628.3185;
      v.z += (side - v.z) * Math.min(1, step * 3);
      v.w += (calm - v.w) * Math.min(1, step * 2);
    },
    /** 検証用 */
    get lift() { return lift; },
  };
}