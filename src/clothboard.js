import * as THREE from 'three';

/**
 * またいで座った細い板（シーソー）の上に、スカートの布を乗せる。
 * 布は腰と腿の骨だけで動くので、裾の広いスカートでは、前上がりになった板が布の前を突き抜けて見えた。
 * 骨で曲げると板の幅だけを持ち上げられないので、描くときに頂点シェーダーで、板の上面より下へ入った布を上面まで上げ、
 * 余った丈は板に沿って前へ逃がす。板の両脇は、そのまま垂れた布へなだらかにつなぐ。
 *
 * 使っていないとき（amount 0）は何もしない。影は元の形のまま（布の影は板の陰に落ちるので、ずれは見えない）
 */
const CLOTH = /outfit|lace|cloth|skirt|dress/i;
const BONES = /hips|upperleg|upper_leg|skirt|^hem(front$|back$|sway_)/i;

export function createClothBoard(model) {
  const uniforms = {
    boardMatrix: { value: new THREE.Matrix4() },     // 板から見た座標 → ワールド（+X 前、+Y 上、Z 横）
    boardInverse: { value: new THREE.Matrix4() },
    boardShape: { value: new THREE.Vector4() },      // 上面の高さ、幅の半分、布を上げ始める前後の位置（ここから 8cm で上げきる）、度合い
  };
  const done = new Set();
  model.traverse((mesh) => {
    if (!mesh.isSkinnedMesh) return;
    const materials = [mesh.material].flat().filter((m) => CLOTH.test(m.name));
    if (materials.length === 0) return;
    const { skinIndex, skinWeight } = mesh.geometry.attributes;
    if (!mesh.geometry.attributes.clothOn) {
      const cloth = mesh.skeleton.bones.map((b) => BONES.test(b?.name ?? ''));
      const on = new Uint8Array(skinIndex.count);
      for (let i = 0; i < on.length; i++) {
        let w = 0;
        for (let k = 0; k < 4; k++) if (cloth[skinIndex.getComponent(i, k)]) w += skinWeight.getComponent(i, k);
        on[i] = Math.round(THREE.MathUtils.smoothstep(w, 0.3, 0.7) * 255);
      }
      mesh.geometry.setAttribute('clothOn', new THREE.BufferAttribute(on, 1, true));
    }
    for (const material of materials) {
      if (done.has(material)) continue;
      done.add(material);
      patch(material, uniforms);
    }
  });
  return {
    /** matrix: 板のワールド行列（+X が女の子の前）。shape: { top, half, from }。amount 0 で布を元へ戻す */
    set(matrix, shape, amount) {
      uniforms.boardShape.value.w = amount;
      if (amount <= 0) return;
      uniforms.boardMatrix.value.copy(matrix);
      uniforms.boardInverse.value.copy(matrix).invert();
      uniforms.boardShape.value.set(shape.top, shape.half, shape.from, amount);
    },
  };
}

function patch(material, uniforms) {
  const before = material.onBeforeCompile;
  const key = material.customProgramCacheKey?.bind(material);
  material.onBeforeCompile = (shader, renderer) => {
    before?.call(material, shader, renderer);
    Object.assign(shader.uniforms, uniforms);
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', `#include <common>
attribute float clothOn;
uniform mat4 boardMatrix;
uniform mat4 boardInverse;
uniform vec4 boardShape;`)
      .replace('#include <skinning_vertex>', `#include <skinning_vertex>
if (boardShape.w > 0.0 && clothOn > 0.0) {
  vec3 q = (boardInverse * modelMatrix * vec4(transformed, 1.0)).xyz;
  float side = max(0.0, abs(q.z) - boardShape.y - 0.012);
  float ground = boardShape.x + 0.008 - side * 2.2 - side * side * 12.0;
  float need = (ground - q.y) * clothOn * boardShape.w * smoothstep(boardShape.z, boardShape.z + 0.08, q.x);
  if (need > 0.0) {
    q.y += need;
    q.x += need * 0.45 * (1.0 - smoothstep(0.0, 0.08, side));
    transformed = (inverse(modelMatrix) * boardMatrix * vec4(q, 1.0)).xyz;
    #ifndef FLAT_SHADED
      vNormal = normalize(mix(vNormal, normalize((viewMatrix * vec4(boardMatrix[1].xyz, 0.0)).xyz), smoothstep(0.0, 0.06, need) * 0.7));
    #endif
  }
}`);
  };
  material.customProgramCacheKey = () => `${key ? key() : ''}|clothBoard`;
  material.needsUpdate = true;
}
