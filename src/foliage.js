import * as THREE from 'three';

/**
 * 葉と草の、日陰の明るさ（ビジュアルアップデート計画書 1-1）。
 *
 * 葉と草は軽い素材（MeshLambertMaterial）で描いている。この素材には環境マップ（空の光）が当たらないので、日陰の側が
 * ほぼ黒くつぶれていた。空の光（ambient）と、葉を透けてくる日の光（through）を、時間帯ごとの色で足す。
 * 色は lighting.js の setTheme が入れる。
 */
export const foliageLight = {
  ambient: { value: new THREE.Color(0, 0, 0) },
  through: { value: new THREE.Color(0, 0, 0) },
};

/** 素材に、空の光と透ける光を足す。ほかの onBeforeCompile のあとに掛けてよい */
export function lightFoliage(material, { ambient = 1, through = 1 } = {}) {
  const before = material.onBeforeCompile;
  const key = material.customProgramCacheKey?.bind(material);
  material.onBeforeCompile = (shader, renderer) => {
    before?.call(material, shader, renderer);
    shader.uniforms.foliageAmbient = foliageLight.ambient;
    shader.uniforms.foliageThrough = foliageLight.through;
    shader.fragmentShader = shader.fragmentShader
      .replace('void main() {', 'uniform vec3 foliageAmbient;\nuniform vec3 foliageThrough;\nvoid main() {')
      .replace('#include <lights_fragment_end>', `#include <lights_fragment_end>
      reflectedLight.indirectDiffuse += diffuseColor.rgb * foliageAmbient * ${ambient.toFixed(2)};
      // 葉を透けた光は、もとの色より黄緑に寄る
      reflectedLight.indirectDiffuse += diffuseColor.rgb * vec3( 1.15, 1.2, 0.55 ) * foliageThrough * ${through.toFixed(2)};`);
  };
  material.customProgramCacheKey = () => `${key ? key() : ''}|foliageLight${ambient},${through}`;
  return material;
}
