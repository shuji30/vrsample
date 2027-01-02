import * as THREE from 'three';

/**
 * 潜っているあいだの、体の形と後ろ髪（divegame.js）。
 *
 * - measureTorso：胸の骨から見た背中と胸の形を、元の姿勢の頂点から測る（2cm の升目）。タンクのベルトと、髪を背中の外へ出すのに使う
 * - createHairGuard：長い後ろ髪は 1 本の骨で板のように動くので、体を前へ倒して顔を上げると背中へ埋まる。
 *   頂点シェーダーで、背中の面より内側へ入った毛を外へ出す。背板の下では、薄くたばねて背中に沿わせる（背板やタンクを突き抜けない）
 */
const NX = 25;
const NY = 41;
const X0 = -0.24;
const X1 = 0.24;
const Y0 = -0.46;
const Y1 = 0.34;
const isHair = (mesh) => /hair/i.test(mesh.name);

function skinsOf(vrm) {
  const list = [];
  vrm.scene.traverse((o) => { if (o.isSkinnedMesh) list.push(o); });
  return list;
}
/** 骨の、元の姿勢での位置（モデルの座標） */
function restOf(skins, bone, out = new THREE.Vector3()) {
  const owner = skins.find((m) => m.skeleton.bones.includes(bone));
  return owner ? out.setFromMatrixPosition(owner.skeleton.boneInverses[owner.skeleton.bones.indexOf(bone)].clone().invert()) : null;
}

/** @returns {{ at, neck, back(x, y), front(x, y), side(y), top(x), cells }} 胸の骨から見た、体の形。(x, y) に体が無ければ null */
export function measureTorso(vrm) {
  const H = vrm.humanoid;
  const skins = skinsOf(vrm);
  const at = restOf(skins, H.getRawBoneNode('chest') ?? H.getRawBoneNode('upperChest') ?? H.getRawBoneNode('spine'));
  if (!at) return null;
  const neck = (restOf(skins, H.getRawBoneNode('neck') ?? H.getRawBoneNode('head')) ?? at.clone().setY(at.y + 0.2)).sub(at);
  const back = new Float32Array(NX * NY).fill(NaN);
  const front = new Float32Array(NX * NY).fill(NaN);
  // 腕と頭は数えない
  const skip = new Set();
  for (const s of ['left', 'right']) for (const n of ['UpperArm', 'LowerArm', 'Hand']) H.getRawBoneNode(s + n)?.traverse((o) => skip.add(o));
  H.getRawBoneNode('head')?.traverse((o) => skip.add(o));
  const v = [new THREE.Vector3(), new THREE.Vector3(), new THREE.Vector3()];
  const p = new THREE.Vector3();
  for (const mesh of skins) {
    if (!mesh.visible || isHair(mesh) || mesh.name === 'DiveCuff') continue;
    const { position: pos, skinIndex, skinWeight } = mesh.geometry.attributes;
    const index = mesh.geometry.index;
    const count = index ? index.count : pos.count;
    const off = mesh.skeleton.bones.map((b) => skip.has(b));
    for (let i = 0; i + 2 < count; i += 3) {
      const first = index ? index.getX(i) : i;
      let arm = 0;
      for (let k = 0; k < 4; k++) if (off[skinIndex.getComponent(first, k)]) arm += skinWeight.getComponent(first, k);
      if (arm > 0.5) continue;
      for (let k = 0; k < 3; k++) v[k].fromBufferAttribute(pos, index ? index.getX(i + k) : i + k).applyMatrix4(mesh.bindMatrix).sub(at);
      if (Math.min(v[0].y, v[1].y, v[2].y) > Y1 || Math.max(v[0].y, v[1].y, v[2].y) < Y0) continue;
      const n = Math.min(12, Math.ceil(Math.max(v[0].distanceTo(v[1]), v[1].distanceTo(v[2]), v[2].distanceTo(v[0])) / 0.014));
      for (let a = 0; a <= n; a++) for (let b = 0; a + b <= n; b++) {
        p.set(0, 0, 0).addScaledVector(v[0], a / n).addScaledVector(v[1], b / n).addScaledVector(v[2], (n - a - b) / n);
        const x = Math.round((p.x - X0) / (X1 - X0) * (NX - 1));
        const y = Math.round((p.y - Y0) / (Y1 - Y0) * (NY - 1));
        if (x < 0 || x >= NX || y < 0 || y >= NY) continue;
        const c = y * NX + x;
        if (!(back[c] <= p.z)) back[c] = p.z;
        if (!(front[c] >= p.z)) front[c] = p.z;
      }
    }
  }
  const read = (map) => (x, y) => {
    const fx = THREE.MathUtils.clamp((x - X0) / (X1 - X0), 0, 1) * (NX - 1);
    const fy = THREE.MathUtils.clamp((y - Y0) / (Y1 - Y0), 0, 1) * (NY - 1);
    let sum = 0;
    let w = 0;
    for (const ix of [Math.floor(fx), Math.ceil(fx)]) for (const iy of [Math.floor(fy), Math.ceil(fy)]) {
      const z = map[iy * NX + ix];
      if (Number.isNaN(z)) continue;
      const k = (1.001 - Math.abs(fx - ix)) * (1.001 - Math.abs(fy - iy));
      sum += z * k;
      w += k;
    }
    return w > 0 ? sum / w : null;
  };
  const t = { at, neck, back: read(back), front: read(front), cells: back };
  /** 高さ y での、体の横の半分の幅 */
  t.side = (y) => { const r = Math.round((y - Y0) / (Y1 - Y0) * (NY - 1)) * NX; for (let i = NX - 1; i > NX / 2 + 1; i--) if (!Number.isNaN(back[r + i])) return X0 + i * (X1 - X0) / (NX - 1); return 0.11; };
  /** 横 x での、肩の上の高さ */
  t.top = (x) => { const c = Math.round((x - X0) / (X1 - X0) * (NX - 1)); for (let r = NY - 1; r > 0; r--) if (!Number.isNaN(back[r * NX + c])) return Y0 + r * (Y1 - Y0) / (NY - 1); return 0.15; };
  return t;
}

const GUARD_HEAD = /* glsl */`
uniform mat4 uBackTo;       // 髪の座標 → 胸の骨
uniform mat4 uBackFrom;
uniform sampler2D uBackMap;  // 背中の面の z（胸の骨から見て。体の無い所は大きい値）
uniform vec3 uBackAt;       // 胸の骨の、元の姿勢での位置
uniform vec2 uBackNeck;     // 首の骨の高さと前後（胸の骨から）
uniform float uBackOn;
`;
const GUARD = /* glsl */`
if ( uBackOn > 0.0 ) {
  vec3 rest = ( bindMatrix * vec4( position, 1.0 ) ).xyz - uBackAt;
  float behind = 1.0 - smoothstep( -0.02, 0.02, rest.z - uBackNeck.y );   // 肩の前へ垂らした毛は、そのまま
  vec3 p = ( uBackTo * vec4( transformed, 1.0 ) ).xyz;
  float low = 1.0 - smoothstep( uBackNeck.x - 0.01, uBackNeck.x + 0.07, p.y );
  float k = uBackOn * behind * low;
  if ( k > 0.0 ) {
    p.x *= 1.0 - 0.72 * k * ( 1.0 - smoothstep( uBackNeck.x - 0.06, uBackNeck.x + 0.08, p.y ) );   // 1 つに束ねたように、背骨へ寄せる（肩の上に散らさない）
    vec2 at = vec2( ( p.x - ${X0.toFixed(3)} ) / ${(X1 - X0).toFixed(3)} * ${(NX - 1).toFixed(1)} + 0.5, ( p.y - ( ${Y0.toFixed(3)} ) ) / ${(Y1 - Y0).toFixed(3)} * ${(NY - 1).toFixed(1)} + 0.5 ) / vec2( ${NX.toFixed(1)}, ${NY.toFixed(1)} );
    float base = texture2D( uBackMap, at ).r - 0.005 - 0.024 * smoothstep( uBackNeck.x - 0.17, uBackNeck.x - 0.07, p.y );
    float e = base - p.z;              // 背中の外へ出ている長さ（中なら負）
    const float T = 0.02;
    float pushed = e > T ? p.z : base - T * T / ( 2.0 * T - e );
    const float D = 0.026;
    float packed = base - D * ( 0.5 + 0.5 * e / ( abs( e ) + D ) );
    float tuck = ( 1.0 - smoothstep( 0.14, 0.19, abs( p.x ) ) ) * ( 1.0 - smoothstep( uBackNeck.x - 0.12, uBackNeck.x + 0.02, p.y ) );
    p.z = mix( p.z, mix( pushed, packed, tuck ), k * ( 1.0 - smoothstep( 0.02, 0.1, base ) ) );
    transformed = ( uBackFrom * vec4( p, 1.0 ) ).xyz;
  }
}
`;

/** 後ろ髪を背中の外へ出す。on(true) のあいだだけ働く */
export function createHairGuard(vrm, torso) {
  const chest = vrm.humanoid.getNormalizedBoneNode('chest') ?? vrm.humanoid.getNormalizedBoneNode('upperChest') ?? vrm.humanoid.getNormalizedBoneNode('spine');
  const data = new Uint16Array(NX * NY);
  for (let i = 0; i < data.length; i++) data[i] = THREE.DataUtils.toHalfFloat(Number.isNaN(torso.cells[i]) ? 0.3 : torso.cells[i]);
  const map = new THREE.DataTexture(data, NX, NY, THREE.RedFormat, THREE.HalfFloatType);
  map.magFilter = map.minFilter = THREE.LinearFilter;
  map.needsUpdate = true;
  const uniforms = {
    uBackTo: { value: new THREE.Matrix4() }, uBackFrom: { value: new THREE.Matrix4() }, uBackMap: { value: map },
    uBackAt: { value: torso.at }, uBackNeck: { value: new THREE.Vector2(torso.neck.y, torso.neck.z) }, uBackOn: { value: 0 },
  };
  const done = new Set();
  for (const mesh of skinsOf(vrm)) {
    if (!isHair(mesh)) continue;
    const draw = mesh.onBeforeRender;
    mesh.onBeforeRender = function guard(...args) {
      draw?.apply(this, args);
      if (!uniforms.uBackOn.value) return;
      // 描く直前の骨の位置で（体が動いても遅れない）
      uniforms.uBackFrom.value.copy(mesh.matrixWorld).invert().multiply(chest.matrixWorld);
      uniforms.uBackTo.value.copy(uniforms.uBackFrom.value).invert();
    };
    for (const material of [mesh.material].flat()) {
      if (done.has(material)) continue;
      done.add(material);
      const before = material.onBeforeCompile;
      material.onBeforeCompile = (shader, renderer) => {
        before?.call(material, shader, renderer);
        Object.assign(shader.uniforms, uniforms);
        shader.vertexShader = shader.vertexShader.replace('#include <common>', `#include <common>\n${GUARD_HEAD}`).replace('#include <skinning_vertex>', `#include <skinning_vertex>\n${GUARD}`);
      };
      const key = material.customProgramCacheKey?.bind(material);
      material.customProgramCacheKey = () => `${key ? key() : ''}|hairGuard`;
      material.needsUpdate = true;
    }
  }
  return { on(v) { uniforms.uBackOn.value = v ? 1 : 0; } };
}
