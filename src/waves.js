/**
 * 海の波。見た目の海（hill.js）・引き波（cruiser.js）と、船の動き（boatdynamics.js）が、同じ式と同じ時刻を使う。
 *
 * 向き・長さ・速さの違う正弦波を足した高さ（m）。岸に近い浅い所ほど小さく、水深 0.6m より浅い所では 0（砂浜には、別の寄せ波がある）。
 * 見た目の海は、見ている所（waveUniforms.waveEye）のまわりだけ波打たせ、遠くは平らにする（網目が粗くなるので）。
 * 波長の 3.5 倍から 7 倍の距離で消す。計算のほう（waveHeight）は、どこでも同じ高さを返す。
 */
const WAVES = [
  // 長さ（m）、高さの半分（m）、進む向き（0 = 岸（+Z）へ。+ は東寄り）、ずれ
  { length: 26, height: 0.12, toward: 0.15, phase: 0 },
  { length: 15, height: 0.085, toward: -0.4, phase: 1.7 },
  { length: 9.5, height: 0.045, toward: 0.75, phase: 4.1 },
  { length: 6, height: 0.018, toward: -0.95, phase: 2.6 },
].map((w) => {
  const k = (2 * Math.PI) / w.length;
  // 進む速さは、深い水の波の速さ（長い波ほど速い）
  return { ...w, kx: k * Math.sin(w.toward), kz: k * Math.cos(w.toward), omega: Math.sqrt(9.8 * k) };
});

/** いちばん高い波（全部の山が重なったとき。m） */
export const WAVE_MAX = WAVES.reduce((a, w) => a + w.height, 0);

/** 影つけ（シェーダー）へ渡す値。時刻・水深の地図とその範囲（hill.js が入れる）・見ている所 */
export const waveUniforms = {
  seaTime: { value: 0 },
  seaDepth: { value: null },
  seaDepthBounds: { value: null },
  waveEye: { value: { x: 0, y: 0 } },
};

const smooth = (t) => { const c = Math.min(1, Math.max(0, t)); return c * c * (3 - 2 * c); };

/** 水深（m）による波の大きさ（0〜1） */
export const waveCalm = (depth) => smooth((depth - 0.6) / 3.4);

/** 波の高さ（m。海面 SEA_LEVEL から）。calm は waveCalm(その場所の水深) */
export function waveHeight(x, z, calm = 1, time = waveUniforms.seaTime.value) {
  if (calm <= 0) return 0;
  let h = 0;
  for (const w of WAVES) h += w.height * Math.sin(w.kx * x + w.kz * z - w.omega * time + w.phase);
  return h * calm;
}

const f = (v) => v.toFixed(5);
/** 頂点シェーダーの関数：vec3( 高さ, x の傾き, z の傾き ) = seaWaveAt( ワールドの xz ) */
const WAVE_GLSL = `
uniform float seaTime;
uniform vec2 waveEye;
uniform sampler2D seaDepth;
uniform vec4 seaDepthBounds;
vec3 seaWaveAt( vec2 p ) {
  vec2 rel = ( p - seaDepthBounds.xy ) / ( seaDepthBounds.zw - seaDepthBounds.xy );
  float depth = 9.0;
  if ( all( greaterThan( rel, vec2( 0.0 ) ) ) && all( lessThan( rel, vec2( 1.0 ) ) ) ) depth = texture2D( seaDepth, rel ).r * 9.0;
  float calm = smoothstep( 0.6, 4.0, depth );
  float far = distance( p, waveEye );
  vec3 sum = vec3( 0.0 );
  float a;
  float s;
${WAVES.map((w) => `  a = ${f(w.kx)} * p.x + ${f(w.kz)} * p.y - ${f(w.omega)} * seaTime + ${f(w.phase)};
  s = ${f(w.height)} * ( 1.0 - smoothstep( ${f(w.length * 3.5)}, ${f(w.length * 7)}, far ) );
  sum += s * vec3( sin( a ), cos( a ) * ${f(w.kx)}, cos( a ) * ${f(w.kz)} );`).join('\n')}
  return sum * calm;
}
`;

/** 海の材質の頂点シェーダーへ、波を足す（網目は world の X・Z と同じ向きで、回さないこと） */
export function waveVertex(shader) {
  Object.assign(shader.uniforms, waveUniforms);
  shader.vertexShader = WAVE_GLSL + shader.vertexShader
    .replace('void main() {', 'void main() {\n  vec2 seaAt = ( modelMatrix * vec4( position, 1.0 ) ).xz;\n  vec3 seaWaved = seaWaveAt( seaAt );')
    .replace('#include <beginnormal_vertex>', '#include <beginnormal_vertex>\n  objectNormal = normalize( vec3( - seaWaved.y, 1.0, - seaWaved.z ) );')
    .replace('#include <begin_vertex>', '#include <begin_vertex>\n  transformed.y += seaWaved.x;');
}

/** 海面に浮かぶ平らな物（引き波・水しぶきの輪）の材質を、波に沿って上下させる */
export function floatOnWaves(material) {
  material.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, waveUniforms);
    shader.vertexShader = WAVE_GLSL + shader.vertexShader.replace('#include <project_vertex>', `
  vec4 mvPosition = modelMatrix * vec4( transformed, 1.0 );
  mvPosition.y += seaWaveAt( mvPosition.xz ).x;
  mvPosition = viewMatrix * mvPosition;
  gl_Position = projectionMatrix * mvPosition;`);
  };
  material.customProgramCacheKey = () => 'floatOnWaves';
  return material;
}