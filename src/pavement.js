/**
 * 広い舗装（高速道路・滑走路・駐機場）の質感。絵を敷き詰めると、近くでぼけ、遠くで繰り返しが見えるので、
 * 世界座標からシェーダーで作る：骨材のつぶ（近くだけ）・手のひら大のむら・数 m の色の濃淡。
 * 細かい模様は、画素より小さくなる所で消す（ちらつき止め）。
 *
 * slab：コンクリートの目地の間隔（m）。0 なら目地なし
 */
export function pavement(material, { slab = 0, grain = 1 } = {}) {
  material.onBeforeCompile = (shader) => {
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nvarying vec2 vPave;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvPave = ( modelMatrix * vec4( position, 1.0 ) ).xz;');
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', `#include <common>
        varying vec2 vPave;
        float paveHash( vec2 p ) { vec3 q = fract( vec3( p.xyx ) * 0.1031 ); q += dot( q, q.yzx + 33.33 ); return fract( ( q.x + q.y ) * q.z ); }
        float paveNoise( vec2 p ) {
          vec2 i = floor( p ), f = fract( p ); f = f * f * ( 3.0 - 2.0 * f );
          return mix( mix( paveHash( i ), paveHash( i + vec2( 1, 0 ) ), f.x ), mix( paveHash( i + vec2( 0, 1 ) ), paveHash( i + vec2( 1, 1 ) ), f.x ), f.y );
        }`)
      .replace('#include <map_fragment>', `#include <map_fragment>
        {
          float px = max( length( dFdx( vPave ) ), length( dFdy( vPave ) ) );
          float stone = ( paveNoise( vPave * 55.0 ) + paveNoise( vPave * 95.0 + 7.0 ) - 1.0 ) * ( 1.0 - smoothstep( 0.004, 0.016, px ) );
          float palm = ( paveNoise( vPave * 5.0 ) + paveNoise( vPave * 11.0 + 3.0 ) - 1.0 ) * ( 1.0 - smoothstep( 0.05, 0.2, px ) );
          float wide = paveNoise( vPave * 0.22 ) + 0.6 * paveNoise( vPave * vec2( 0.7, 0.55 ) + 11.0 ) - 0.8;
          diffuseColor.rgb *= 1.0 + ${grain.toFixed(2)} * ( 0.62 * stone + 0.2 * palm + 0.26 * wide );
          ${slab ? `vec2 edge = abs( fract( vPave / ${slab.toFixed(2)} ) - 0.5 ) * ${slab.toFixed(2)};
          float gap = ${(slab / 2).toFixed(3)} - max( edge.x, edge.y );
          float soft = max( px, 0.004 );
          diffuseColor.rgb *= 1.0 - 0.55 * ( 1.0 - smoothstep( 0.012, 0.012 + soft, gap ) ) * min( 1.0, 0.03 / soft );
          diffuseColor.rgb *= 0.94 + 0.12 * paveHash( floor( vPave / ${slab.toFixed(2)} ) );` : ''}
        }`);
  };
  material.customProgramCacheKey = () => `pavement${slab}/${grain}`;
  return material;
}