import * as THREE from 'three';
import { lightFoliage } from './foliage.js';
import { roundedBox, postCap } from './shapes.js';
import { playMaterials, dressPlay, dressModel, footing, sandPatch } from './playground.js';
import { dressCraft } from './craftmodel.js';
import { GARAGE, F40_PARK } from './roaddata.js';
import { ROOM } from './room.js';
import { createKartCourse } from './karttrack.js';
import { createBikeCourse } from './biketrack.js';
import { createHill, PLATEAU } from './hill.js';
import { STAIRS, STAIRS_GATE_HALF } from './beach.js';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { VERSION } from './version.js';
import { prepare } from './shaderprep.js';

/**
 * 窓の外の公園。さるすべりの木と滑り台がある。
 *
 * 室内の写実性は「窓の外に本当に世界があるか」でかなり決まる。距離が出る
 * ように、テラス → 柵 → 芝生 → 木と遊具 → 遠景の生垣、と層を重ねてある。
 */

const UP = new THREE.Vector3(0, 1, 0);

// --- ジオメトリのヘルパー ------------------------------------------------

/**
 * 曲線に沿って半径の変わる筒を張る。TubeGeometry は半径が一定なので、
 * 根元が太く先が細い幹や枝はこれで作る。
 *
 * flute を渡すと断面を花びら状に波打たせて縦溝を作れる。さるすべりの幹は
 * 筋肉質にうねっているので、真円の円柱のままだと途端に「棒」に見える。
 *
 * UV はメートル単位（u = 周長、v = 曲線長）で吐くので、
 * テクスチャ側は uvInMeters で受ける。
 *
 * @param {THREE.Curve} curve
 * @param {(t:number) => number} radiusAt
 * @param {number} tubularSegments
 * @param {number} radialSegments
 * @param {{count:number, depth:number, twist?:number}} [flute]
 */
function taperedTube(curve, radiusAt, tubularSegments = 20, radialSegments = 10, flute = null) {
  const frames = curve.computeFrenetFrames(tubularSegments, false);
  const length = curve.getLength();
  const positions = [];
  const normals = [];
  const uvs = [];
  const indices = [];

  for (let i = 0; i <= tubularSegments; i++) {
    const t = i / tubularSegments;
    const point = curve.getPointAt(t);
    const N = frames.normals[i];
    const B = frames.binormals[i];
    const base = radiusAt(t);

    for (let j = 0; j <= radialSegments; j++) {
      const angle = (j / radialSegments) * Math.PI * 2;
      const sin = Math.sin(angle);
      const cos = -Math.cos(angle);

      // 断面まわりの基底。radial が外向き、tangent がその周方向の微分
      const rx = cos * N.x + sin * B.x;
      const ry = cos * N.y + sin * B.y;
      const rz = cos * N.z + sin * B.z;
      const tx = sin * N.x + cos * B.x;
      const ty = sin * N.y + cos * B.y;
      const tz = sin * N.z + cos * B.z;

      let radius = base;
      let dRadius = 0;
      if (flute) {
        const phase = flute.count * angle + (flute.twist ?? 0) * t;
        radius = base * (1 + flute.depth * Math.sin(phase));
        dRadius = base * flute.depth * flute.count * Math.cos(phase);
      }

      // 断面が波打つと法線も傾く。極座標の曲線の法線は (r, -dr/dθ)。
      // 解析的に出しておけば、継ぎ目に線が出る computeVertexNormals を避けられる。
      const nx = radius * rx - dRadius * tx;
      const ny = radius * ry - dRadius * ty;
      const nz = radius * rz - dRadius * tz;
      const inv = 1 / Math.hypot(nx, ny, nz);

      normals.push(nx * inv, ny * inv, nz * inv);
      positions.push(point.x + radius * rx, point.y + radius * ry, point.z + radius * rz);
      uvs.push((j / radialSegments) * base * Math.PI * 2, t * length);
    }
  }

  for (let i = 1; i <= tubularSegments; i++) {
    for (let j = 1; j <= radialSegments; j++) {
      const a = (radialSegments + 1) * (i - 1) + (j - 1);
      const b = (radialSegments + 1) * i + (j - 1);
      const c = (radialSegments + 1) * i + j;
      const d = (radialSegments + 1) * (i - 1) + j;
      indices.push(a, b, d, b, c, d);
    }
  }

  const geometry = new THREE.BufferGeometry();
  geometry.setIndex(indices);
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geometry.setAttribute('normal', new THREE.Float32BufferAttribute(normals, 3));
  geometry.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  return geometry;
}

/**
 * position / normal / uv だけを持つジオメトリをまとめる。
 * 幹と枝と小枝で 100 個近いジオメトリができるので、1 つに畳んでおく。
 */
function mergeParts(geometries) {
  let vertexCount = 0;
  let indexCount = 0;
  for (const g of geometries) {
    vertexCount += g.attributes.position.count;
    indexCount += g.index.count;
  }

  const position = new Float32Array(vertexCount * 3);
  const normal = new Float32Array(vertexCount * 3);
  const uv = new Float32Array(vertexCount * 2);
  const index = vertexCount > 65535 ? new Uint32Array(indexCount) : new Uint16Array(indexCount);

  let vertexOffset = 0;
  let indexOffset = 0;
  for (const g of geometries) {
    position.set(g.attributes.position.array, vertexOffset * 3);
    normal.set(g.attributes.normal.array, vertexOffset * 3);
    uv.set(g.attributes.uv.array, vertexOffset * 2);
    const source = g.index.array;
    for (let i = 0; i < source.length; i++) index[indexOffset + i] = source[i] + vertexOffset;
    vertexOffset += g.attributes.position.count;
    indexOffset += source.length;
    g.dispose();
  }

  const merged = new THREE.BufferGeometry();
  merged.setIndex(new THREE.BufferAttribute(index, 1));
  merged.setAttribute('position', new THREE.BufferAttribute(position, 3));
  merged.setAttribute('normal', new THREE.BufferAttribute(normal, 3));
  merged.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
  return merged;
}

/**
 * 2D の断面をカーブに沿って掃引する。滑り台の U 字のシュート用。
 *
 * Frenet フレームは曲率がゼロの区間で法線が飛ぶので、ワールドの上方向を
 * 基準にしたフレームを自前で作る（滑り台は真上を向かないので安定する）。
 *
 * @param {THREE.Curve} curve
 * @param {{x:number,y:number}[]} profile 右方向 x・上方向 y の断面（開いた線）
 */
function sweepProfile(curve, profile, segments = 40) {
  const positions = [];
  const uvs = [];
  const indices = [];
  const tangent = new THREE.Vector3();
  const right = new THREE.Vector3();
  const up = new THREE.Vector3();
  const point = new THREE.Vector3();
  const length = curve.getLength();

  for (let i = 0; i <= segments; i++) {
    const t = i / segments;
    curve.getPointAt(t, point);
    curve.getTangentAt(t, tangent);
    right.crossVectors(tangent, UP).normalize();
    up.crossVectors(right, tangent).normalize();

    for (let j = 0; j < profile.length; j++) {
      const p = profile[j];
      positions.push(
        point.x + right.x * p.x + up.x * p.y,
        point.y + right.y * p.x + up.y * p.y,
        point.z + right.z * p.x + up.z * p.y,
      );
      uvs.push(j / (profile.length - 1), t * length);
    }
  }

  const stride = profile.length;
  for (let i = 1; i <= segments; i++) {
    for (let j = 1; j < stride; j++) {
      const a = stride * (i - 1) + (j - 1);
      const b = stride * i + (j - 1);
      const c = stride * i + j;
      const d = stride * (i - 1) + j;
      indices.push(a, b, d, b, c, d);
    }
  }

  const geometry = new THREE.BufferGeometry();
  geometry.setIndex(indices);
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geometry.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geometry.computeVertexNormals();
  return geometry;
}

/** 決まった順で同じ形が出るようにした簡易乱数。 */
function makeRandom(seed) {
  let state = seed >>> 0;
  return () => {
    state = (Math.imul(state, 1664525) + 1013904223) >>> 0;
    return state / 4294967296;
  };
}

/**
 * 葉の板の陰影を、丸い樹冠のようにする。交差させた板は、面の向きのまま照らすと、裏を向いた板が真っ黒になり、
 * 「暗い板の束」に見える。法線を上向きへ寄せ（板の向きは 40% 残す）、どの板も空と太陽から同じように
 * 照らされるようにする。instanceColor で、上の葉を明るい黄緑・下の葉を影の色にして、明暗 2 段にする
 */
/** 葉を揺らす時刻（秒）。空の onBeforeRender が毎フレーム入れる */
const foliageTime = { value: 0 };

function roundFoliage(material) {
  material.onBeforeCompile = (shader) => {
    // 風：葉の板を、ゆっくり左右と上下に揺らす。板ごとに、置いた場所から決めた位相でずらす（そろって揺れない）。
    // 板の下（枝の側）は動かさず、上ほど大きく。影は揺らさない（影の計算は別のシェーダーなので、そのまま）
    shader.uniforms.foliageTime = foliageTime;
    shader.vertexShader = shader.vertexShader
      .replace('void main() {', 'uniform float foliageTime;\nvoid main() {')
      .replace('#include <begin_vertex>', `#include <begin_vertex>
      #ifdef USE_INSTANCING
        float foliagePhase = instanceMatrix[3].x * 0.71 + instanceMatrix[3].z * 0.93 + instanceMatrix[3].y * 1.7;
      #else
        float foliagePhase = 0.0;
      #endif
      float foliageLift = position.y + 0.5;
      transformed.x += sin( foliageTime * 1.3 + foliagePhase ) * 0.03 * foliageLift;
      transformed.y += sin( foliageTime * 1.9 + foliagePhase * 1.3 ) * 0.012 * foliageLift;`);
    shader.fragmentShader = shader.fragmentShader.replace(
      '#include <normal_fragment_begin>',
      `#include <normal_fragment_begin>
      normal = normalize( ( viewMatrix * vec4( 0.0, 1.0, 0.0, 0.0 ) ).xyz * 0.6 + normal * 0.4 );`,
    );
  };
  material.customProgramCacheKey = () => `roundFoliage:${material.type}`;
  return material.isMeshLambertMaterial ? lightFoliage(material) : material;
}

// --- 空 -------------------------------------------------------------------

/**
 * 天球。高さで 2 色を混ぜたグラデーションに、太陽（昼・夕）か月（夜）の円盤とまわりの光の輪、夜の星、
 * 夕方の地平線の上の明るい帯を、シェーダーで描く（画像は使わない）。
 * 円盤の向きは照明の太陽（夜は月）と同じ（lighting.js の setTheme が sunDir を入れる）。
 * 見かけの大きさは実物より大きい（直径で太陽 0.53° → 2.8°、夕日 4.4°、月 0.52° → 3.6°。値は themes.js の半径）。実物どおりだと VR で小さすぎて、何かわからない。
 * 星は向きを 3D の格子に分けてハッシュで置く（Points より軽く、VR の左右の目で大きさが揃う）。角度 0.1〜0.15° より
 * 細かくすると VR でちらつくので、点はそれより大きくし、またたきは弱くゆっくりにする。地平線の近くは消す。
 */
function createSky() {
  const uniforms = {
    topColor: { value: new THREE.Color(0x2a6bd4) },
    bottomColor: { value: new THREE.Color(0xbfe4ff) },
    // 地平線と、その下（霧の色にそろえて、遠くの海が霧に溶けるところと空をつなぐ）
    horizonColor: { value: new THREE.Color(0xcfe0ee) },
    // 高さで混ぜるときの指数（小さいほど上の色が下まで降りる）
    skyPow: { value: 0.55 },
    // 太陽・月の向き・色・半径（度）・縁のぼかし（度）。moon が 1 なら月（欠けと模様）
    sunDir: { value: new THREE.Vector3(0, 1, 0) },
    discColor: { value: new THREE.Color(0xffffff) },
    discRadius: { value: 0.6 },
    discGain: { value: 1 },
    cloudColor: { value: new THREE.Color(0xffffff) },
    cloudShade: { value: new THREE.Color(0xb8c4d4) },
    cloudAmount: { value: 0 },
    discSoft: { value: 0.15 },
    moon: { value: 0 },
    // まわりの光の輪（Mie 散乱ふう）と、その広がり（大きいほど狭い）
    glowColor: { value: new THREE.Color(0x000000) },
    glowPow: { value: 64 },
    // 地平線の上（2〜8°）の明るい帯（夕方）
    bandColor: { value: new THREE.Color(0x000000) },
    // 星の量（0〜1）と、またたき用の時間
    stars: { value: 0 },
    time: { value: 0 },
  };

  const material = new THREE.ShaderMaterial({
    uniforms,
    side: THREE.BackSide,
    depthWrite: false,
    vertexShader: /* glsl */ `
      varying vec3 vWorldPosition;
      void main() {
        vec4 worldPosition = modelMatrix * vec4(position, 1.0);
        vWorldPosition = worldPosition.xyz;
        gl_Position = projectionMatrix * viewMatrix * worldPosition;
      }
    `,
    fragmentShader: /* glsl */ `
      uniform vec3 topColor;
      uniform vec3 bottomColor;
      uniform vec3 horizonColor;
      uniform float skyPow;
      uniform vec3 sunDir;
      uniform vec3 discColor;
      uniform float discRadius;
      uniform float discGain;
      uniform vec3 cloudColor;
      uniform vec3 cloudShade;
      uniform float cloudAmount;
      uniform float discSoft;
      uniform float moon;
      uniform vec3 glowColor;
      uniform float glowPow;
      uniform vec3 bandColor;
      uniform float stars;
      uniform float time;
      varying vec3 vWorldPosition;
      float hash(vec3 p) { return fract(sin(dot(p, vec3(127.1, 311.7, 74.7))) * 43758.5453); }
      float hash2(vec2 p) { return fract(sin(dot(p, vec2(41.3, 289.1))) * 43758.5453); }
      float vnoise(vec2 p) {
        vec2 i = floor(p); vec2 f = fract(p);
        f = f * f * (3.0 - 2.0 * f);
        return mix(mix(hash2(i), hash2(i + vec2(1.0, 0.0)), f.x), mix(hash2(i + vec2(0.0, 1.0)), hash2(i + vec2(1.0, 1.0)), f.x), f.y);
      }
      // 雲の濃さ（0..1）。3 オクターブ。Quest でも軽いように、テクスチャは使わず、回数も少なく
      float cloudField(vec2 p) {
        // 大きなむら（雲のある所・無い所）に、中くらいと細かい形を重ねる
        // 位置を大きなむらでずらして、同じ大きさの雲が並ばないようにする
        vec2 w = p + (vec2(vnoise(p * 0.6 + 3.1), vnoise(p * 0.6 + 19.7)) - 0.5) * 1.1;
        float n = vnoise(w * 0.42 + 11.3) * 0.42 + vnoise(w * 1.05) * 0.27 + vnoise(w * 2.4 + 7.1) * 0.17 + vnoise(w * 5.3 + 3.7) * 0.09 + vnoise(w * 11.0 + 1.9) * 0.05;
        // 雲の多い方角と少ない方角
        return n + (vnoise(p * 0.17 + 5.3) - 0.5) * 0.16;
      }
      void main() {
        // 見ている所からの向き（天球はカメラについてくるが、念のため）
        vec3 dir = normalize(vWorldPosition - cameraPosition);
        float y = dir.y;
        vec3 sky = mix(bottomColor, topColor, pow(clamp(y, 0.0, 1.0), skyPow));
        // 夕方：地平線の上 2〜8° を明るく（赤一色にしない）
        // （pow は負の数を受けると NaN になる。2 乗はかけ算で。NaN が環境マップに焼き込まれると、照らされた物が黒くなる）
        float bandT = (y - 0.07) / 0.05;
        sky += bandColor * exp(-bandT * bandT);
        // 星（夜）。向きを 3D の格子に分け、1.2% のセルに 1 つ。月のまわりは消す。地平線の近くは消す
        float d = dot(dir, sunDir);
        if (stars > 0.0) {
          vec3 cell = floor(dir * 180.0);
          float h = hash(cell);
          if (h > 0.988) {
            vec3 jitter = vec3(hash(cell + 1.3), hash(cell + 2.7), hash(cell + 4.1)) - 0.5;
            vec3 c = normalize((cell + 0.5 + jitter * 0.6) / 180.0);
            float ang = acos(clamp(dot(dir, c), -1.0, 1.0));
            float size = mix(0.0014, 0.0026, hash(cell + 7.9));
            float b = mix(0.3, 1.0, hash(cell + 9.1));
            // またたきは ±15%、周期 2〜4 秒
            b *= 1.0 + 0.15 * sin(time * (1.6 + 1.5 * hash(cell + 3.3)) + h * 40.0);
            vec3 tint = mix(vec3(0.81, 0.86, 1.0), vec3(1.0, 0.91, 0.78), hash(cell + 5.5));
            sky += tint * b * (1.0 - smoothstep(size * 0.4, size, ang)) * smoothstep(0.05, 0.18, y) * stars * (1.0 - moon * smoothstep(0.97, 0.995, d));
          }
        }
        // 雲：頭の上の平らな層に、向きを投影する（地平線に近いほど遠く、細かく、薄く）。ゆっくり流れる。
        // 上の面は明るい色、厚い所の下は影の色。太陽（月）の側は少し明るく
        if (cloudAmount > 0.0 && y > 0.02) {
          vec2 cp = dir.xz / (y + 0.15) * 1.9 + vec2(time * 0.006, time * 0.002);
          float field = cloudField(cp);
          float cover = smoothstep(1.0 - cloudAmount, 1.0 - cloudAmount + 0.12, field);
          float thick = smoothstep(1.0 - cloudAmount + 0.06, 1.0 - cloudAmount + 0.3, field);
          vec3 ccol = mix(cloudColor, cloudShade, thick * 0.7);
          ccol += glowColor * pow(max(d, 0.0), 6.0) * 0.6;
          // 地平線の近くは空の色へ溶かす（遠くの雲がくっきり見えると、天井に貼った絵に見える）
          sky = mix(sky, ccol, cover * smoothstep(0.03, 0.3, y) * 0.9);
          // 高い所の薄いすじ雲
          float wisp = vnoise(vec2(cp.x * 0.35 + cp.y * 0.12, cp.y * 1.5 - cp.x * 0.3) + 31.0) * 0.65 + vnoise(vec2(cp.x * 0.9, cp.y * 4.6) + 47.0) * 0.35;
          sky = mix(sky, cloudColor, smoothstep(0.56, 0.86, wisp) * smoothstep(0.08, 0.4, y) * (1.0 - cover) * cloudAmount * 0.55);
        }
        // 太陽・月のまわりの光の輪
        sky += glowColor * pow(max(d, 0.0), glowPow);
        // 円盤
        float ang = acos(clamp(d, -1.0, 1.0));
        float r = radians(discRadius);
        float disc = 1.0 - smoothstep(r - radians(discSoft), r, ang);
        if (disc > 0.0) {
          // 昼の太陽は 1 より明るくして白く飛ばす（夕日は少し、月はそのまま。themes.js の discGain）
          vec3 col = discColor * discGain;
          if (moon > 0.5) {
            // 月：円の中の位置（-1..1）。右上から照らされた形で、左の端が少し欠ける。表面の模様（海）は暗い丸い斑を 3 つ（縞にすると木星に見える）
            vec3 side = normalize(cross(sunDir, vec3(0.0, 1.0, 0.0)));
            vec3 up = cross(side, sunDir);
            vec2 p = vec2(dot(dir, side), dot(dir, up)) / sin(r);
            float lit = smoothstep(-0.55, -0.25, p.x * 0.8 + p.y * 0.35);
            float maria = 1.0 - 0.16 * (1.0 - smoothstep(0.18, 0.34, length(p - vec2(-0.18, 0.28))))
                              - 0.13 * (1.0 - smoothstep(0.14, 0.28, length(p - vec2(0.22, 0.12))))
                              - 0.11 * (1.0 - smoothstep(0.10, 0.24, length(p - vec2(0.02, -0.30))));
            col *= mix(0.12, 1.0, lit) * maria;
          }
          sky = mix(sky, col, disc);
        }
        // 地平線の少し上までは霧の色へ寄せ、地平線より下は霧の色
        sky = mix(horizonColor, sky, smoothstep(-0.01, 0.12, y));
        gl_FragColor = vec4(sky, 1.0);
        // 海・霧と同じ色の変換（トーンマッピングと sRGB）を通す。通していなかったので、同じ色の霧と空が違う色に見え、
        // 水平線に白い帯が出ていた
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }
    `,
  });

  // 海（半径 1900m）より外。カメラについていく（どこにいても地平線が同じ高さに見える）
  const sky = new THREE.Mesh(new THREE.SphereGeometry(2600, 32, 16), material);
  sky.name = 'sky';
  sky.frustumCulled = false;
  sky.onBeforeRender = (renderer, scene, camera) => {
    foliageTime.value = performance.now() / 1000;
    // 位置は matrixWorld から読むだけにする。getWorldPosition は親から行列を計算し直すので、VR の最中の
    // 片目のカメラ（親の無い XR のカメラ）に使うと、その目の行列が「リグ抜き」（XR の部屋の中の頭の姿勢だけ）に
    // 書き換わってしまう。すると空より後に描く物（家具・景色）はリグ抜きで、前に描く物（家の壁）はリグ込みで描かれ、
    // VR で移動すると家だけが動き、家具と景色と目線は動かず、乗り物の目線・C の合わせ直し・VR の開始位置も効かなかった
    sky.position.setFromMatrixPosition(camera.matrixWorld);
    sky.updateMatrixWorld();
    // 星のまたたき
    uniforms.time.value = performance.now() / 1000;
  };
  return { sky, uniforms };
}

// --- さるすべり -----------------------------------------------------------

/**
 * さるすべり（百日紅）。
 *
 * 見分けどころは 3 つ。根元から株立ちに分かれて外へ開く壺形の樹形、猿も滑ると
 * いうつるつるのまだらな樹皮、そして枝先に**直立して付く円錐形の紅い花穂**。
 *
 * 作り方で一番効くのは枝の階層を 3 段（幹 → 枝 → 小枝）にすること。太い枝から
 * いきなり大きな葉の板が生えていると、その「中間が抜けている」感じが
 * 一目で CG に見える原因になる。葉は小枝に沿って小さく多数、花穂は小枝の先端に
 * 立てて置く。
 */
function createCrapeMyrtle(tex, { height = 5.0, trunks = 4, seed = 7 } = {}) {
  const group = new THREE.Group();
  const rand = makeRandom(seed);

  const barkMaterial = tex.material('bark', {
    uvInMeters: true,
    roughness: 1,
    normalScale: new THREE.Vector2(0.35, 0.35),
  });

  const leafMaterial = roundFoliage(new THREE.MeshStandardMaterial({
    map: tex.foliage,
    alphaTest: 0.3,
    side: THREE.DoubleSide,
    roughness: 0.72,   // 葉の表面は意外とつやがある
    metalness: 0,
  }));

  const blossomMaterial = new THREE.MeshStandardMaterial({
    map: tex.blossom,
    alphaTest: 0.3,
    side: THREE.DoubleSide,
    roughness: 0.88,
    metalness: 0,
  });

  const wood = [];
  const leafSites = [];
  const blossomSites = [];

  const scale = height / 5.0;

  for (let i = 0; i < trunks; i++) {
    // 壺形。根元でわずかに散らし、上に行くほど外へ開く
    const angle = (i / trunks) * Math.PI * 2 + rand() * 0.5;
    const lean = (0.55 + rand() * 0.35) * scale;
    const top = height * (0.44 + rand() * 0.12);
    const baseR = (0.070 + rand() * 0.028) * scale;
    const dir = new THREE.Vector2(Math.cos(angle), Math.sin(angle));

    const trunkCurve = new THREE.CatmullRomCurve3([
      new THREE.Vector3(dir.x * 0.05, 0, dir.y * 0.05),
      new THREE.Vector3(dir.x * lean * 0.34, top * 0.32, dir.y * lean * 0.34),
      // 途中で身をよじらせる。まっすぐな幹は途端に棒に見える
      new THREE.Vector3(
        dir.x * lean * 0.70 + (rand() - 0.5) * 0.16,
        top * 0.66,
        dir.y * lean * 0.70 + (rand() - 0.5) * 0.16,
      ),
      new THREE.Vector3(dir.x * lean, top, dir.y * lean),
    ]);

    wood.push(taperedTube(
      trunkCurve,
      (t) => baseR * (1 - t * 0.55),
      18, 10,
      { count: 5, depth: 0.085, twist: 0.9 },   // 縦溝
    ));

    const branches = 3 + ((rand() * 2) | 0);
    for (let b = 0; b < branches; b++) {
      const from = trunkCurve.getPointAt(0.58 + b * 0.14);
      const bAngle = angle + (rand() - 0.5) * 1.8;
      // 実物の樹冠は高さより幅がある。上へ伸ばすより外へ張らせる
      const reach = (0.85 + rand() * 0.75) * scale;
      const rise = (height - from.y) * (0.24 + rand() * 0.26);
      const tip = new THREE.Vector3(
        from.x + Math.cos(bAngle) * reach,
        from.y + rise,
        from.z + Math.sin(bAngle) * reach,
      );
      const branchCurve = new THREE.CatmullRomCurve3([
        from,
        new THREE.Vector3(
          (from.x + tip.x) / 2 + (rand() - 0.5) * 0.18,
          // 中間を持ち上げて弓なりにする。花の重みで先が少し垂れる形
          (from.y + tip.y) / 2 + rise * 0.42,
          (from.z + tip.z) / 2 + (rand() - 0.5) * 0.18,
        ),
        tip,
      ]);
      const branchR = baseR * 0.44;
      wood.push(taperedTube(branchCurve, (t) => branchR * (1 - t * 0.82), 10, 7));

      // 枝先そのものにも葉を回す
      leafSites.push({
        x: tip.x, y: tip.y, z: tip.z,
        size: (0.32 + rand() * 0.16) * scale,
        ry: rand() * Math.PI * 2,
        tilt: (rand() - 0.5) * 1.1,
        roll: (rand() - 0.5) * 1.3,
        shade: 0.82 + rand() * 0.26,
        warm: 0.82 + rand() * 0.30,
      });

      // 小枝。ここを省くと枝と葉の間に何も無い「CG の木」になる
      const twigs = 7 + ((rand() * 3) | 0);
      for (let w = 0; w < twigs; w++) {
        const at = 0.34 + (w / twigs) * 0.64;
        const origin = branchCurve.getPointAt(at);
        const tAngle = bAngle + (rand() - 0.5) * 2.6;
        const length = (0.26 + rand() * 0.34) * scale;
        // 斜め上へ。真上を向かせると樹冠が箒のように立ってしまう
        const lift = 0.15 + rand() * 0.55;
        const twigTip = new THREE.Vector3(
          origin.x + Math.cos(tAngle) * length * Math.sqrt(1 - lift * lift),
          origin.y + length * lift,
          origin.z + Math.sin(tAngle) * length * Math.sqrt(1 - lift * lift),
        );
        const twigCurve = new THREE.CatmullRomCurve3([
          origin,
          new THREE.Vector3(
            (origin.x + twigTip.x) / 2,
            (origin.y + twigTip.y) / 2 + length * 0.09,
            (origin.z + twigTip.z) / 2,
          ),
          twigTip,
        ]);
        const twigR = branchR * 0.38;
        wood.push(taperedTube(twigCurve, (t) => twigR * (1 - t * 0.6), 5, 5));

        // 葉の房を小枝に沿って
        const clusters = 4 + ((rand() * 2) | 0);
        for (let k = 0; k < clusters; k++) {
          // 先端まで葉を回す。ここを空けると枯れ枝が樹冠から突き出して見える
          const p = twigCurve.getPointAt(0.30 + (k / (clusters - 1)) * 0.70);
          leafSites.push({
            x: p.x + (rand() - 0.5) * 0.12 * scale,
            y: p.y + (rand() - 0.5) * 0.10 * scale,
            z: p.z + (rand() - 0.5) * 0.12 * scale,
            size: (0.30 + rand() * 0.20) * scale,
            ry: rand() * Math.PI * 2,
            tilt: (rand() - 0.5) * 1.1,
            roll: (rand() - 0.5) * 1.3,
            shade: 0.82 + rand() * 0.26,
            warm: 0.82 + rand() * 0.30,
          });
        }

        // 花穂は枝先に直立。これが無いとただの雑木になる
        if (rand() < 0.72) {
          blossomSites.push({
            x: twigTip.x + (rand() - 0.5) * 0.06,
            y: twigTip.y,
            z: twigTip.z + (rand() - 0.5) * 0.06,
            size: (0.17 + rand() * 0.10) * scale,
            ry: rand() * Math.PI * 2,
            tone: 0.78 + rand() * 0.34,
          });
        }
      }
    }
  }

  const trunkMesh = new THREE.Mesh(mergeParts(wood), barkMaterial);
  trunkMesh.castShadow = true;
  trunkMesh.receiveShadow = true;
  group.add(trunkMesh);

  const matrix = new THREE.Matrix4();
  const quaternion = new THREE.Quaternion();
  const euler = new THREE.Euler();
  const position = new THREE.Vector3();
  const size = new THREE.Vector3();
  const plane = new THREE.PlaneGeometry(1, 1);

  // 葉。1 か所につき 90 度ずらした 2 枚を交差させる。VR ではビルボードだと
  // 両目の視差で「紙」だと分かってしまうので、向きは固定する。
  const tint = new THREE.Color();
  const leafMesh = new THREE.InstancedMesh(plane, leafMaterial, leafSites.length * 2);
  leafSites.forEach((site, i) => {
    for (let k = 0; k < 2; k++) {
      position.set(site.x, site.y, site.z);
      euler.set(site.tilt, site.ry + k * Math.PI / 2, site.roll);
      quaternion.setFromEuler(euler);
      size.set(site.size, site.size, 1);
      leafMesh.setMatrixAt(i * 2 + k, matrix.compose(position, quaternion, size));
      // 同じテクスチャを何百枚も貼るので、明るさと色味を 1 枚ずつずらす。
      // これが無いと樹冠がべったり一色に見える。
      leafMesh.setColorAt(i * 2 + k, tint.setRGB(site.warm, site.shade, site.shade * 0.92));
    }
  });
  leafMesh.instanceMatrix.needsUpdate = true;
  if (leafMesh.instanceColor) leafMesh.instanceColor.needsUpdate = true;
  leafMesh.castShadow = true;
  group.add(leafMesh);

  // 花穂。カードの下端が枝先に来るよう半分ぶん持ち上げる
  const blossomMesh = new THREE.InstancedMesh(plane, blossomMaterial, blossomSites.length * 2);
  blossomSites.forEach((site, i) => {
    for (let k = 0; k < 2; k++) {
      position.set(site.x, site.y + site.size * 0.45, site.z);
      quaternion.setFromAxisAngle(UP, site.ry + k * Math.PI / 2);
      size.set(site.size * 0.62, site.size, 1);
      blossomMesh.setMatrixAt(i * 2 + k, matrix.compose(position, quaternion, size));
      // 咲きはじめと盛りが混ざるので、穂ごとに濃さを変える
      blossomMesh.setColorAt(i * 2 + k, tint.setRGB(site.tone, site.tone * 0.93, site.tone * 0.96));
    }
  });
  blossomMesh.instanceMatrix.needsUpdate = true;
  if (blossomMesh.instanceColor) blossomMesh.instanceColor.needsUpdate = true;
  blossomMesh.castShadow = true;
  group.add(blossomMesh);

  return group;
}

// --- 滑り台 ---------------------------------------------------------------

/** 滑り台。ステップ・踊り場・手すり・U 字のシュート。 */
function createSlide(tex) {
  const group = new THREE.Group();
  const play = playMaterials(tex);

  const chuteMaterial = play.paint(0x2f74b8).clone();
  chuteMaterial.side = THREE.DoubleSide;
  const frameMaterial = play.paint(0xc4402c);
  const railMaterial = play.paint(0xdca52a);
  const deckMaterial = play.paint(0x3f8455);

  const DECK_Y = 1.45;
  const HALF = 0.46;

  const post = new THREE.CylinderGeometry(0.038, 0.038, DECK_Y, 10);
  for (const [x, z] of [[-HALF, -HALF], [HALF, -HALF], [-HALF, 0.34], [HALF, 0.34]]) {
    const mesh = new THREE.Mesh(post, frameMaterial);
    mesh.position.set(x, DECK_Y / 2, z - 0.4);
    mesh.castShadow = true;
    group.add(mesh, footing(tex, x, z - 0.4));
  }

  const deck = new THREE.Mesh(roundedBox(HALF * 2 + 0.08, 0.05, 0.88, 0.012), deckMaterial);
  deck.position.set(0, DECK_Y, -0.43);
  deck.castShadow = true;
  deck.receiveShadow = true;
  group.add(deck);

  // 手すり（踊り場の左右）
  const railGeometry = new THREE.CylinderGeometry(0.022, 0.022, 0.88, 8);
  for (const x of [-HALF, HALF]) {
    for (const y of [DECK_Y + 0.38, DECK_Y + 0.68]) {
      const rail = new THREE.Mesh(railGeometry, railMaterial);
      rail.rotation.x = Math.PI / 2;
      rail.position.set(x, y, -0.43);
      rail.castShadow = true;
      group.add(rail);
    }
    // 前後の柱（以前は後ろだけで、手すりの前の端が宙に浮いていた）
    for (const z of [-0.86, 0]) {
      const upright = new THREE.Mesh(new THREE.CylinderGeometry(0.024, 0.024, 0.72, 8), railMaterial);
      upright.position.set(x, DECK_Y + 0.36, z);
      upright.castShadow = true;
      group.add(upright);
    }
  }

  // 滑り出しのフープ
  const hoop = new THREE.Mesh(new THREE.TorusGeometry(0.42, 0.022, 8, 20, Math.PI), railMaterial);
  hoop.position.set(0, DECK_Y + 0.02, -0.02);
  hoop.castShadow = true;
  group.add(hoop);

  // はしご
  const ladderRail = new THREE.CylinderGeometry(0.026, 0.026, 1.85, 8);
  for (const x of [-0.34, 0.34]) {
    const rail = new THREE.Mesh(ladderRail, railMaterial);
    rail.position.set(x, 0.86, -1.18);
    rail.rotation.x = -0.34;
    rail.castShadow = true;
    group.add(rail);
  }
  const rung = new THREE.CylinderGeometry(0.019, 0.019, 0.68, 8);
  for (let i = 0; i < 5; i++) {
    const t = (i + 1) / 6;
    const mesh = new THREE.Mesh(rung, frameMaterial);
    mesh.rotation.z = Math.PI / 2;
    mesh.position.set(0, DECK_Y * t + 0.06, -1.5 + t * 0.52);
    mesh.castShadow = true;
    group.add(mesh);
  }

  // シュート。U 字の断面をカーブに沿って掃引する
  const chuteCurve = new THREE.CatmullRomCurve3([
    new THREE.Vector3(0, DECK_Y - 0.03, -0.02),
    new THREE.Vector3(0, DECK_Y - 0.28, 0.52),
    new THREE.Vector3(0, DECK_Y - 0.78, 1.28),
    new THREE.Vector3(0, 0.30, 2.05),
    new THREE.Vector3(0, 0.17, 2.55),
    new THREE.Vector3(0, 0.22, 2.92),
  ]);

  const profile = [];
  const W = 0.30;
  profile.push({ x: -W, y: 0.20 });
  profile.push({ x: -W, y: 0.10 });
  for (let i = 0; i <= 8; i++) {
    const a = Math.PI - (i / 8) * Math.PI;
    profile.push({ x: Math.cos(a) * (W - 0.02), y: 0.10 - Math.sin(a) * 0.07 });
  }
  profile.push({ x: W, y: 0.10 });
  profile.push({ x: W, y: 0.20 });

  const chuteGeometry = sweepProfile(chuteCurve, profile, 44);
  {
    // UV を実寸に。擦り傷（絵の u の向き）が滑る向きにそろうよう、u を長さにする
    const uv = chuteGeometry.attributes.uv;
    for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getY(i), uv.getX(i) * 0.95);
    chuteGeometry.userData.metric = true;
  }
  const chute = new THREE.Mesh(chuteGeometry, chuteMaterial);
  chute.castShadow = true;
  chute.receiveShadow = true;
  group.add(chute);

  // シュートの支柱
  for (const t of [0.55, 0.85]) {
    const at = chuteCurve.getPointAt(t);
    const leg = new THREE.Mesh(new THREE.CylinderGeometry(0.03, 0.03, at.y, 8), frameMaterial);
    leg.position.set(0, at.y / 2, at.z);
    leg.castShadow = true;
    group.add(leg);
  }

  // シュートの両ふちの丸い縁（板の切り口が紙のように薄く見えていた）
  for (const side of [-1, 1]) {
    const edge = [];
    const tangent = new THREE.Vector3();
    for (let i = 0; i <= 14; i++) {
      const at = chuteCurve.getPointAt(i / 14);
      chuteCurve.getTangentAt(i / 14, tangent);
      const right = new THREE.Vector3().crossVectors(tangent, UP).normalize();
      const up = new THREE.Vector3().crossVectors(right, tangent).normalize();
      edge.push(at.addScaledVector(right, side * W).addScaledVector(up, 0.2));
    }
    const curve = new THREE.CatmullRomCurve3(edge);
    const g = new THREE.TubeGeometry(curve, 44, 0.014, 7, false);
    const uv = g.attributes.uv;
    const length = curve.getLength();
    for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) * length, uv.getY(i) * 0.09);
    g.userData.metric = true;
    const lip = new THREE.Mesh(g, play.paint(0x2f74b8));
    lip.castShadow = true;
    group.add(lip);
  }

  dressPlay(group);
  // 見た目を models/slide.glb（blender/craft/build_slide.py）に入れ替える。読めないときは、上の簡単な形のまま。
  // mover：公園のほかの物とまとめると、入れ替えたときに隠せない（merge.js）
  group.userData.mover = true;
  dressCraft('./models/slide.glb', {
    shell: [group],
    parts: { Body: group },
    make(part) {
      dressModel(tex, part('Body'), { PaintRed: 0xc4402c, PaintBlue: 0x2f74b8, PaintYellow: 0xdca52a, PaintGreen: 0x3f8455, Steel: 'steel', Concrete: 'concrete' });
      return null;
    },
  });
  return group;
}

// --- 小物 -----------------------------------------------------------------

/** 公園のベンチ。人のサイズの手がかりになるので、距離感がぐっと出る。 */
function createBench(tex) {
  const group = new THREE.Group();
  const slatMaterial = playMaterials(tex).timber;
  const ironMaterial = playMaterials(tex).paint(0x33383b);

  const slat = roundedBox(1.6, 0.035, 0.085, 0.01);
  for (let i = 0; i < 3; i++) {
    const mesh = new THREE.Mesh(slat, slatMaterial);
    mesh.position.set(0, 0.44, -0.11 + i * 0.105);
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    group.add(mesh);
  }
  for (let i = 0; i < 3; i++) {
    const mesh = new THREE.Mesh(slat, slatMaterial);
    mesh.position.set(0, 0.60 + i * 0.105, 0.20);
    mesh.rotation.x = -0.18;
    mesh.castShadow = true;
    group.add(mesh);
  }
  for (const x of [-0.68, 0.68]) {
    const leg = new THREE.Mesh(roundedBox(0.05, 0.44, 0.34, 0.015), ironMaterial);
    leg.position.set(x, 0.22, 0.02);
    leg.castShadow = true;
    group.add(leg);
    const back = new THREE.Mesh(roundedBox(0.05, 0.46, 0.05, 0.012), ironMaterial);
    back.position.set(x, 0.66, 0.22);
    back.rotation.x = -0.18;
    back.castShadow = true;
    group.add(back);
  }
  return dressPlay(group);
}

/**
 * 横桟の低い柵。テラスと芝生の境目に置いて奥行きの層を作る。
 * gap を渡すと中央をその幅だけ空ける（掃き出し窓から庭へ出る通り道）。
 */
function createFence(tex, length, { gap = 0, seed = 3 } = {}) {
  const group = new THREE.Group();
  const material = playMaterials(tex).whitewood;
  const rand = makeRandom(seed);
  const half = gap / 2;

  const post = (x) => {
    const mesh = new THREE.Mesh(roundedBox(0.075, 0.80, 0.075, 0.012), material);
    mesh.position.set(x, 0.40, (rand() - 0.5) * 0.02);
    mesh.rotation.y = (rand() - 0.5) * 0.05;
    mesh.castShadow = true;
    group.add(mesh);
    const cap = new THREE.Mesh(postCap(0.075), material);
    cap.position.set(0, 0.40, 0);
    mesh.add(cap);
  };

  // 通り道の左右に分けて桟を張る
  const spans = gap > 0
    ? [[-length / 2, -half], [half, length / 2]]
    : [[-length / 2, length / 2]];

  for (const [from, to] of spans) {
    const span = to - from;
    if (span <= 0.01) continue;
    const count = Math.max(1, Math.round(span / 1.5));
    for (let i = 0; i <= count; i++) post(from + (span * i) / count);
    for (const y of [0.34, 0.66]) {
      const rail = new THREE.Mesh(roundedBox(span, 0.075, 0.035, 0.01), material);
      rail.position.set(from + span / 2, y, 0);
      rail.castShadow = true;
      group.add(rail);
    }
  }

  return dressPlay(group);
}

/**
 * 遠景の生垣と木立。
 *
 * 細部は要らないので葉テクスチャの板を並べるだけだが、枚数が多いので
 * InstancedMesh にまとめる。ドローコールは Pimax のような高解像度ヘッドセット
 * ではフィルレートほど支配的ではないものの、数百単位で積むと効いてくる。
 *
 * 部屋の 2 面（正面と左）に窓があるので、遠景も 3 辺に回しておかないと
 * 左の窓から「芝生と空だけ」の何もない地平線が見えてしまう。
 */
function createBackdrop(tex, seed = 11) {
  const group = new THREE.Group();
  const rand = makeRandom(seed);

  // 照り返しのない素材（Lambert）にする。Standard だと、太陽の方向を見たとき、浅い角度の板が白く照り返して
  // 葉が白い紙に見える（粗さ 0.9 でも、浅い角度ではフレネルで強く返る）。遠景なので軽いほうがよい
  const leafMaterial = roundFoliage(new THREE.MeshLambertMaterial({
    map: tex.foliageDark,
    alphaTest: 0.35,
    side: THREE.DoubleSide,
  }));
  const trunkMaterial = new THREE.MeshStandardMaterial({ color: 0x6b5a48, roughness: 0.95 });

  const leaves = [];
  const trunks = [];
  // 木と生け垣を置いた所（nature.js が Blender の木に入れ替えるときに使う）
  const spots = { trees: [], hedges: [], old: [] };
  // ガレージから東へ出る取り付け道路（roaddata.js、z 3.4）の上とそのまわり（中心から 9m）には植えない（道の入口をふさがない）。
  // 乱数は置かない所でも同じだけ引く（ほかの木の位置が変わらないように）
  const onRoad = (x, z) => x > GARAGE.maxX - 1 && x < 40 && Math.abs(z - F40_PARK.z) < 9;

  /** ふさふさにするために足す板の、位置と向きを決める乱数（元の rand とは別） */
  const fluff = makeRandom(seed * 7 + 3);

  /** 生垣を 1 辺ぶん並べる。dir は辺に沿った向き。 */
  function hedgeRow(from, to, count) {
    for (let i = 0; i < count; i++) {
      const t = i / (count - 1);
      const size = 1.6 + rand() * 0.9;
      const leaf = {
        x: from.x + (to.x - from.x) * t + (rand() - 0.5) * 1.0,
        y: 0.75 + rand() * 0.25,
        z: from.z + (to.z - from.z) * t + (rand() - 0.5) * 1.0,
        sx: size, sy: size * 0.8, ry: rand() * Math.PI,
      };
      if (!onRoad(leaf.x, leaf.z) && !atStairs(leaf.x, leaf.z, size)) {
        leaves.push(leaf);
        spots.hedges.push({ x: leaf.x, z: leaf.z, size, along: from.x === to.x ? Math.PI / 2 : 0 });
        // こんもりさせる：まわりに、向きと傾きの違う小さめの板を足す（1 枚の板だと、横から見ると線になる）。
        // 足す分は別の乱数で決める（元の乱数の並びを変えると、ほかの木の位置が変わってしまう）
        for (let k = 0; k < 4; k++) {
          const s2 = size * (0.55 + fluff() * 0.3);
          leaves.push({
            x: leaf.x + (fluff() - 0.5) * 0.9, y: 0.45 + fluff() * 0.75, z: leaf.z + (fluff() - 0.5) * 0.9,
            sx: s2, sy: s2 * 0.85, ry: fluff() * Math.PI, rx: (fluff() - 0.5) * 0.9, rz: (fluff() - 0.5) * 0.5,
          });
        }
      }
    }
  }
  /** 浜辺へ降りる階段の前（北の生け垣を横切る所）。しげみで道がふさがれていたので空ける（rand の並びは変えない） */
  const atStairs = (x, z, size) => Math.abs(x - STAIRS.x) < STAIRS_GATE_HALF + 1.2 + size / 2 && z < -32.5 && z > -40.5;

  /** 木立を 1 辺ぶん並べる。 */
  function treeRow(from, to, count) {
    for (let i = 0; i < count; i++) {
      const t = i / (count - 1);
      const x = from.x + (to.x - from.x) * t + (rand() - 0.5) * 2.2;
      const z = from.z + (to.z - from.z) * t + (rand() - 0.5) * 2.2;
      const h = 5 + rand() * 3.5;
      const skip = onRoad(x, z);
      if (!skip) spots.trees.push({ x, z, h });
      if (!skip) trunks.push({ x, y: h * 0.275, z, sy: h * 0.55 });
      for (let k = 0; k < 3; k++) {
        const size = h * (0.5 + rand() * 0.2);
        const leaf = {
          x: x + (rand() - 0.5) * 0.9,
          y: h * 0.68 + (rand() - 0.5) * 0.6,
          z: z + (rand() - 0.5) * 0.9,
          sx: size, sy: size, ry: rand() * Math.PI,
        };
        // 大きな板 3 枚は、樹冠の芯として少し小さくして残す
        leaf.sx *= 0.8;
        leaf.sy *= 0.8;
        if (!skip) leaves.push(leaf);
      }
      if (skip) continue;
      // 樹冠：だ円体の中に、向きと傾きのばらばらな小さな板を 26 枚。外側ほど小さく。
      // 大きな板 3 枚だけだと、見る向きによって板の形がそのまま見え、葉の量も足りない
      for (let k = 0; k < 26; k++) {
        const a = fluff() * Math.PI * 2;
        const up = fluff() * 2 - 1;
        const rr = Math.cbrt(fluff());
        const flat = Math.sqrt(1 - up * up);
        const size = h * (0.3 - rr * 0.1) * (0.85 + fluff() * 0.4);
        leaves.push({
          x: x + Math.cos(a) * flat * rr * h * 0.27,
          y: h * 0.7 + up * rr * h * 0.21,
          z: z + Math.sin(a) * flat * rr * h * 0.27,
          sx: size, sy: size, ry: fluff() * Math.PI, rx: (fluff() - 0.5) * 1.3, rz: (fluff() - 0.5) * 0.7,
        });
      }
    }
  }

  // 奥の生け垣と木立は、テニスコートの向こうまで下げてある（以前は z = -17.5 / -22）
  // 右側（+X）はカートコースのぶん広げて、生け垣と木を奥へ下げる
  // 左側（-X）は池（pond.js）のぶん広げて、生け垣と木を外へ下げる（以前は x = -17.5 / -20.5）
  hedgeRow({ x: -34, z: -34.5 }, { x: 31, z: -34.5 }, 62);
  hedgeRow({ x: -32.5, z: -36 }, { x: -32.5, z: 6 }, 40);
  hedgeRow({ x: 28.5, z: -36 }, { x: 28.5, z: 6 }, 40);

  // 奥（北）は、丘の縁から海が見えるように木の列をやめ、両端にだけ木を残す（眺めの額縁）
  treeRow({ x: -34.5, z: -38.5 }, { x: -24, z: -38.5 }, 5);
  treeRow({ x: 21, z: -38.5 }, { x: 31, z: -38.5 }, 5);
  treeRow({ x: -34.5, z: -36 }, { x: -34.5, z: 6 }, 17);
  treeRow({ x: 31.5, z: -36 }, { x: 31.5, z: 6 }, 17);

  const matrix = new THREE.Matrix4();
  const quaternion = new THREE.Quaternion();
  const position = new THREE.Vector3();
  const scale = new THREE.Vector3();

  const backdropTint = new THREE.Color();
  const leafEuler = new THREE.Euler();
  const leafMesh = new THREE.InstancedMesh(new THREE.PlaneGeometry(1, 1), leafMaterial, leaves.length);
  leaves.forEach((leaf, i) => {
    position.set(leaf.x, leaf.y, leaf.z);
    quaternion.setFromEuler(leafEuler.set(leaf.rx ?? 0, leaf.ry, leaf.rz ?? 0, 'YXZ'));
    scale.set(leaf.sx, leaf.sy, 1);
    leafMesh.setMatrixAt(i, matrix.compose(position, quaternion, scale));
    // 明暗 2 段：高い板は日の当たる明るい黄緑、低い板は影の色（青みの暗い緑）。1 枚ずつ少しずらす。
    // 法線を上へ寄せたので、どの板も太陽（強さ 4.2）をまともに受ける。色を 1 に近づけると白く飛ぶ
    const lift = THREE.MathUtils.clamp((leaf.y - 1.2) / 5, 0, 1);
    const vary = 0.9 + ((i * 29) % 13) / 12 * 0.2;
    leafMesh.setColorAt(i, backdropTint.setRGB((0.42 + lift * 0.3) * vary, (0.5 + lift * 0.22) * vary, (0.5 + lift * 0.04) * vary));
  });
  leafMesh.instanceMatrix.needsUpdate = true;
  if (leafMesh.instanceColor) leafMesh.instanceColor.needsUpdate = true;
  group.add(leafMesh);

  const trunkMesh = new THREE.InstancedMesh(
    new THREE.CylinderGeometry(0.11, 0.18, 1, 6),
    trunkMaterial,
    trunks.length,
  );
  trunks.forEach((trunk, i) => {
    position.set(trunk.x, trunk.y, trunk.z);
    quaternion.identity();
    scale.set(1, trunk.sy, 1);
    trunkMesh.setMatrixAt(i, matrix.compose(position, quaternion, scale));
  });
  trunkMesh.instanceMatrix.needsUpdate = true;
  group.add(trunkMesh);
  spots.old.push(leafMesh, trunkMesh);

  return { group, spots };
}

// --- 組み立て -------------------------------------------------------------

/**
 * 公園をまるごと作ってシーンに足す。
 *
 * @param {THREE.Scene} scene
 * @param {ReturnType<import('./textures.js').createTextures>} tex
 */
/**
 * 庭の配置。女の子がキャッチボールで走りまわるときに避けるものと、柵の位置。
 * createPark の中の配置もこれを使うので、見た目と当たりがずれない。
 */
export const PARK = {
  fence: { z: ROOM.minZ - ROOM.wall - 2.2, length: 13, gap: 2.2, gapX: 0 },
  /**
   * テニスコート。子ども用のミニテニス（ITF の「レッド」コート相当）で、
   * 長さ 12.8m・幅 6.0m・ネット 0.8m。長い辺を奥行き（z）に向け、窓から見て
   * ネットが横切るように置く。手前（家の側）のエンドから歩いて入れる。
   * 大人のコート（23.8m × 11m）は庭に入らず、女の子の体格にも大きすぎる
   */
  court: {
    x: 0, z: -22.2, length: 12.8, width: 6.0,
    runoffEnd: 2.0, runoffSide: 1.5,
    net: 0.80, netPost: 0.86,
    serviceFromNet: 3.45,
    /**
     * 手前（家の側）の背面の防球ネット。打ち損じた球が庭まで転がっていかないように、
     * ベースラインの後ろの外まわりの端に張る。右端の 1.4m は開けて、庭からの入口にする
     */
    backstop: { height: 3.0, gap: 1.4 },
  },
  bench: { x: -2.4, z: -6.8, yaw: 0.35 },
  tree: { x: -1.6, z: -9.2 },
  smallTree: { x: -6.4, z: -12.6 },
  slide: { x: 2.35, z: -9.4, yaw: -0.52 },
  sand: { x: 1.95, z: -7.5, r: 2.3 },
  /**
   * 歩くときに避ける円。tall は「ボールの通り道も塞ぐ」もの（木の幹と
   * 滑り台）。ベンチは低いので、ボールはその上を越えていける。
   */
  obstacles: [
    // ベンチ（長さ 1.6m）。円で囲うと大きすぎて、下へ転がった球を拾えなかった
    { x: -3.08, z: -6.55, x2: -1.72, z2: -7.05, r: 0.35, tall: false },
    { x: -1.6, z: -9.2, r: 0.5, tall: true },     // さるすべり（株立ちの幹の広がり）
    { x: -6.4, z: -12.6, r: 0.6, tall: true },    // 小さいさるすべり
    // 滑り台は、階段の足元からシュートの端までを結ぶカプセル（線分 + 半径）。
    // 以前は中心 (2.1, -9.35) の円で囲っていたが、実物は 4.4m あり、シュートの
    // 下のほうが円の外へ出ていた。女の子がシュートの端と柵のあいだにはまって、
    // ボールを持ったまま動けなくなった
    // 階段と踊り場は幅があり、シュートは幅 60cm と細いので、2 本に分ける
    { x: 3.10, z: -10.70, x2: 2.30, z2: -9.30, r: 0.55, tall: true },   // 階段・踊り場
    { x: 2.30, z: -9.30, x2: 0.90, z2: -6.87, r: 0.35, tall: true },    // シュート
  ],
};


/**
 * テニスコート。表面（内側は青、外まわりは緑のハードコート）・白線・ネット・
 * 柵をまとめて作る。原点はコートの中心（ネットの真下）。
 */
function createTennisCourt(tex) {
  const c = PARK.court;
  const group = new THREE.Group();
  const halfL = c.length / 2;
  const halfW = c.width / 2;
  const outerL = c.length + c.runoffEnd * 2;
  const outerW = c.width + c.runoffSide * 2;

  // --- 表面 -----------------------------------------------------------------
  // ハードコートの細かいざらつきは、塗り壁のテクスチャを弱く流用する
  const surround = new THREE.Mesh(
    new THREE.BoxGeometry(outerW, 0.03, outerL),
    tex.material('plaster', { sizeX: outerW, sizeY: outerL, color: 0x3d7a55, roughness: 0.82, normalScale: new THREE.Vector2(0.15, 0.15) }),
  );
  surround.position.y = 0.0;
  surround.receiveShadow = true;
  group.add(surround);

  const inner = new THREE.Mesh(
    new THREE.PlaneGeometry(c.width, c.length),
    tex.material('plaster', { sizeX: c.width, sizeY: c.length, color: 0x3a6f95, roughness: 0.8, normalScale: new THREE.Vector2(0.15, 0.15) }),
  );
  inner.rotation.x = -Math.PI / 2;
  inner.position.y = 0.0155;
  inner.receiveShadow = true;
  group.add(inner);

  // --- 白線 -----------------------------------------------------------------
  // 幅 5cm。コートの外側の線（ベースライン・サイドライン）は線の外端がコートの端
  const lineMaterial = new THREE.MeshStandardMaterial({ color: 0xf4f4ef, roughness: 0.6 });
  const W = 0.05;
  const lines = [];
  const line = (x, z, sx, sz) => lines.push({ x, z, sx, sz });
  line(0, halfL - W / 2, c.width, W);                 // ベースライン（手前）
  line(0, -halfL + W / 2, c.width, W);                // ベースライン（奥）
  line(halfW - W / 2, 0, W, c.length);                // サイドライン
  line(-halfW + W / 2, 0, W, c.length);
  line(0, c.serviceFromNet, c.width - W * 2, W);      // サービスライン
  line(0, -c.serviceFromNet, c.width - W * 2, W);
  line(0, 0, W, c.serviceFromNet * 2);                // センターサービスライン
  line(0, halfL - 0.1 - W, W, 0.2);                   // センターマーク
  line(0, -halfL + 0.1 + W, W, 0.2);
  for (const l of lines) {
    const mesh = new THREE.Mesh(new THREE.PlaneGeometry(l.sx, l.sz), lineMaterial);
    mesh.rotation.x = -Math.PI / 2;
    mesh.position.set(l.x, 0.0175, l.z);
    mesh.receiveShadow = true;
    group.add(mesh);
  }

  // --- ネット ---------------------------------------------------------------
  const postMaterial = new THREE.MeshStandardMaterial({ color: 0x2c3a33, roughness: 0.5, metalness: 0.6 });
  const postX = halfW + 0.3;
  for (const x of [-postX, postX]) {
    const post = new THREE.Mesh(new THREE.CylinderGeometry(0.035, 0.035, c.netPost + 0.04, 12), postMaterial);
    post.position.set(x, (c.netPost + 0.04) / 2, 0);
    post.castShadow = true;
    group.add(post);
  }

  // 網目はテクスチャで描いて透かす（1 目 4.5cm）
  const netCanvas = document.createElement('canvas');
  netCanvas.width = 64;
  netCanvas.height = 64;
  const nctx = netCanvas.getContext('2d');
  nctx.clearRect(0, 0, 64, 64);
  nctx.strokeStyle = 'rgba(20, 24, 22, 1)';
  nctx.lineWidth = 6;
  nctx.strokeRect(0, 0, 64, 64);
  const netTexture = new THREE.CanvasTexture(netCanvas);
  netTexture.wrapS = THREE.RepeatWrapping;
  netTexture.wrapT = THREE.RepeatWrapping;
  netTexture.repeat.set((postX * 2) / 0.045, c.net / 0.045);
  netTexture.anisotropy = 4;
  const netMaterial = new THREE.MeshStandardMaterial({
    map: netTexture, alphaTest: 0.35, transparent: false, side: THREE.DoubleSide, roughness: 0.9,
  });
  // 上端は中央でわずかにたわむ（ポスト 0.86m → 中央 0.80m）
  const netGeometry = new THREE.PlaneGeometry(postX * 2, 1, 24, 1);
  const pos = netGeometry.attributes.position;
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i);
    const top = c.net + (c.netPost - c.net) * (x / postX) ** 2;
    const bottom = 0.05;
    pos.setY(i, pos.getY(i) > 0 ? top : bottom);
  }
  netGeometry.computeVertexNormals();
  const net = new THREE.Mesh(netGeometry, netMaterial);
  net.castShadow = true;
  group.add(net);

  // 白いテープ（上端）とセンターストラップ
  const tapeMaterial = new THREE.MeshStandardMaterial({ color: 0xf7f7f2, roughness: 0.55 });
  const tapePoints = [];
  for (let i = 0; i <= 24; i++) {
    const x = -postX + (i / 24) * postX * 2;
    tapePoints.push(new THREE.Vector3(x, c.net + (c.netPost - c.net) * (x / postX) ** 2, 0));
  }
  const tape = new THREE.Mesh(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(tapePoints), 48, 0.022, 6), tapeMaterial);
  tape.castShadow = true;
  group.add(tape);
  const strap = new THREE.Mesh(new THREE.BoxGeometry(0.05, c.net - 0.05, 0.012), tapeMaterial);
  strap.position.set(0, (c.net + 0.05) / 2, 0);
  group.add(strap);

  // --- 柵 -------------------------------------------------------------------
  // 奥のエンドは高いバックフェンス、左右は低い柵。手前（家の側）は開けて、
  // 庭から歩いて入れるようにする。柵の位置は歩ける範囲・ボールの跳ね返る
  // 範囲（world.js）の境目とそろえてある
  const meshCanvas = document.createElement('canvas');
  meshCanvas.width = 64;
  meshCanvas.height = 64;
  const mctx = meshCanvas.getContext('2d');
  mctx.strokeStyle = 'rgba(60, 70, 66, 1)';
  mctx.lineWidth = 4;
  mctx.beginPath();
  mctx.moveTo(0, 32); mctx.lineTo(32, 0); mctx.lineTo(64, 32); mctx.lineTo(32, 64); mctx.closePath();
  mctx.stroke();
  const fencePostMaterial = new THREE.MeshStandardMaterial({ color: 0x3b4640, roughness: 0.5, metalness: 0.7 });
  const fence = (x1, z1, x2, z2, height) => {
    const length = Math.hypot(x2 - x1, z2 - z1);
    const texture = new THREE.CanvasTexture(meshCanvas);
    texture.wrapS = THREE.RepeatWrapping;
    texture.wrapT = THREE.RepeatWrapping;
    texture.repeat.set(length / 0.06, height / 0.06);
    const panel = new THREE.Mesh(
      new THREE.PlaneGeometry(length, height),
      new THREE.MeshStandardMaterial({ map: texture, alphaTest: 0.4, side: THREE.DoubleSide, roughness: 0.7, metalness: 0.4 }),
    );
    panel.position.set((x1 + x2) / 2, height / 2, (z1 + z2) / 2);
    panel.rotation.y = Math.atan2(-(z2 - z1), x2 - x1);
    group.add(panel);
    const posts = Math.max(2, Math.round(length / 2.5) + 1);
    for (let i = 0; i < posts; i++) {
      const t = i / (posts - 1);
      const post = new THREE.Mesh(new THREE.CylinderGeometry(0.03, 0.03, height + 0.05, 8), fencePostMaterial);
      post.position.set(x1 + (x2 - x1) * t, (height + 0.05) / 2, z1 + (z2 - z1) * t);
      post.castShadow = true;
      group.add(post);
    }
    const rail = new THREE.Mesh(new THREE.CylinderGeometry(0.02, 0.02, length, 8), fencePostMaterial);
    rail.position.set((x1 + x2) / 2, height, (z1 + z2) / 2);
    rail.rotation.z = Math.PI / 2;
    rail.rotation.y = Math.atan2(-(z2 - z1), x2 - x1);
    group.add(rail);
  };
  const ow = outerW / 2;
  const ol = outerL / 2;
  fence(-ow, -ol, ow, -ol, 2.6);        // 奥のバックフェンス
  fence(-ow, -ol, -ow, ol, 1.0);        // 左の柵
  fence(ow, -ol, ow, ol, 1.0);          // 右の柵

  // --- 手前の防球ネット -------------------------------------------------------
  // 金網ではなく、柔らかい網（5cm 角の黒っぽい緑）を支柱のあいだに張る。
  // 右端は入口として開けておき、入口の脇の支柱は少し太くする
  const b = c.backstop;
  const backCanvas = document.createElement('canvas');
  backCanvas.width = 64;
  backCanvas.height = 64;
  const bctx = backCanvas.getContext('2d');
  // 網目のすき間も薄く塗っておく。線だけを alphaTest で抜くと、遠くで網目が
  // 点々のモアレになった。半透明にして、遠くでは薄い幕に見えるようにする
  bctx.fillStyle = 'rgba(28, 46, 36, 0.18)';
  bctx.fillRect(0, 0, 64, 64);
  bctx.strokeStyle = 'rgba(24, 40, 31, 0.95)';
  bctx.lineWidth = 6;
  bctx.strokeRect(0, 0, 64, 64);
  const backLength = ow * 2 - b.gap;
  const backTexture = new THREE.CanvasTexture(backCanvas);
  backTexture.wrapS = THREE.RepeatWrapping;
  backTexture.wrapT = THREE.RepeatWrapping;
  backTexture.repeat.set(backLength / 0.05, b.height / 0.05);
  const backNet = new THREE.Mesh(
    new THREE.PlaneGeometry(backLength, b.height),
    new THREE.MeshStandardMaterial({
      map: backTexture, transparent: true, depthWrite: false, side: THREE.DoubleSide, roughness: 0.9,
    }),
  );
  backNet.position.set(-ow + backLength / 2, b.height / 2, ol);
  backNet.renderOrder = 2;
  group.add(backNet);
  const poleMaterial = new THREE.MeshStandardMaterial({ color: 0x2c3a33, roughness: 0.6, metalness: 0.5 });
  const poles = Math.round(backLength / 2.4) + 1;
  for (let i = 0; i < poles; i++) {
    const x = -ow + (i / (poles - 1)) * backLength;
    const r = i === poles - 1 ? 0.045 : 0.035;
    const pole = new THREE.Mesh(new THREE.CylinderGeometry(r, r, b.height + 0.1, 10), poleMaterial);
    pole.position.set(x, (b.height + 0.1) / 2, ol);
    pole.castShadow = true;
    group.add(pole);
  }
  // 上と下のロープ
  for (const y of [b.height, 0.04]) {
    const rope = new THREE.Mesh(new THREE.CylinderGeometry(0.012, 0.012, backLength, 6), poleMaterial);
    rope.position.set(-ow + backLength / 2, y, ol);
    rope.rotation.z = Math.PI / 2;
    group.add(rope);
  }

  return group;
}

/**
 * 手前の防球ネットの位置（ワールド）。z の線上、minX〜maxX に張ってあり、
 * maxX から右の柵（gapMaxX）までが入口
 */
export const COURT_BACKSTOP = (() => {
  const c = PARK.court;
  const halfW = c.width / 2 + c.runoffSide;
  return {
    z: c.z + c.length / 2 + c.runoffEnd,
    minX: c.x - halfW,
    maxX: c.x + halfW - c.backstop.gap,
    gapMaxX: c.x + halfW,
    height: c.backstop.height,
  };
})();

export function createPark(scene, tex) {
  const group = new THREE.Group();
  group.name = 'park';
  scene.add(group);

  const { sky, uniforms: skyUniforms } = createSky();
  scene.add(sky);

  // 丘のまわりの地形と海、丘の北の縁の柵（崖の上。ここから海が見える）
  const hill = createHill(tex);
  group.add(hill.group);
  {
    const fenceMat = playMaterials(tex).whitewood;
    const cliffFence = new THREE.Group();
    group.add(cliffFence);
    const z = PLATEAU.minZ + 0.4;
    // 崖の階段の入口（beach.js の門）のところは柵を切る。門の柱が切れ目の両端になる
    // （以前は横木が門の前を横切っていて、通れないように見えた）
    const gapMin = STAIRS.x - STAIRS_GATE_HALF;
    const gapMax = STAIRS.x + STAIRS_GATE_HALF;
    const n = 36;
    for (let i = 0; i <= n; i++) {
      const x = PLATEAU.minX + ((PLATEAU.maxX - PLATEAU.minX) * i) / n;
      if (x > gapMin - 0.6 && x < gapMax + 0.6) continue;
      const post = new THREE.Mesh(roundedBox(0.1, 1.1, 0.1, 0.014), fenceMat);
      post.position.set(x, 0.55, z);
      post.castShadow = true;
      cliffFence.add(post);
      const cap = new THREE.Mesh(postCap(0.1), fenceMat);
      cap.position.set(x, 1.1, z);
      cliffFence.add(cap);
    }
    for (const [x0, x1] of [[PLATEAU.minX, gapMin], [gapMax, PLATEAU.maxX]]) {
      for (const y of [0.5, 1.0]) {
        const rail = new THREE.Mesh(roundedBox(x1 - x0, 0.08, 0.05, 0.012), fenceMat);
        rail.position.set((x0 + x1) / 2, y, z);
        rail.castShadow = true;
        cliffFence.add(rail);
      }
    }
    dressPlay(cliffFence);
  }

  // --- 地面 ---------------------------------------------------------------
  // 丘の上の平らな所（hill.js の PLATEAU）。まわりは丘の地形が下っていく
  const lawn = new THREE.Mesh(
    new THREE.PlaneGeometry(PLATEAU.maxX - PLATEAU.minX, PLATEAU.maxZ - PLATEAU.minZ),
    tex.material('grass', { sizeX: PLATEAU.maxX - PLATEAU.minX, sizeY: PLATEAU.maxZ - PLATEAU.minZ, normalScale: new THREE.Vector2(0.22, 0.22) }),
  );
  lawn.rotation.x = -Math.PI / 2;
  lawn.position.set((PLATEAU.minX + PLATEAU.maxX) / 2, -0.005, (PLATEAU.minZ + PLATEAU.maxZ) / 2);
  lawn.receiveShadow = true;
  group.add(lawn);

  // 窓の外すぐのウッドデッキ。室内の床と芝生をつなぐ層（以前は塗り壁のテクスチャの灰色の板で、
  // コンクリートの土間に見えた。売り物の水準 A4）。板は床と同じテクスチャ（12.5cm 幅・1m 長さの板が
  // 継ぎ目をずらして並ぶ）を、雨ざらしの木の色にして使う。板は壁と平行（x 方向）に走る
  const terrace = new THREE.Mesh(
    new THREE.BoxGeometry(11, 0.12, 2.0),
    tex.material('oakFloor', {
      sizeX: 11, sizeY: 2,
      color: 0xd8d6d4, roughness: 0.9,
      normalScale: new THREE.Vector2(0.9, 0.9),
    }),
  );
  terrace.position.set(0, -0.06, ROOM.minZ - ROOM.wall - 1.0);
  terrace.receiveShadow = true;
  group.add(terrace);

  // 掃き出し窓の正面を 2.2m 空けて、庭へ出る通り道にする
  const fence = createFence(tex, PARK.fence.length, { gap: PARK.fence.gap });
  fence.position.set(PARK.fence.gapX, 0, PARK.fence.z);
  group.add(fence);

  // --- さるすべり ---------------------------------------------------------
  // 樹高と位置は窓の画角から逆算している。開始位置（目の高さ 1.6m）から
  // 窓の上枠ごしに見える高さは距離 d に対しておよそ 1.6 + 0.16d なので、
  // 5m の木だと花の付く上半分が枠で切れてしまう。実物としても 4m 前後は
  // ありふれた大きさなので、そちらに合わせた。
  const tree = createCrapeMyrtle(tex, { height: 4.0, trunks: 4, seed: 19 });
  tree.position.set(PARK.tree.x, 0, PARK.tree.z);
  group.add(tree);

  const smallTree = createCrapeMyrtle(tex, { height: 3.2, trunks: 3, seed: 91 });
  smallTree.position.set(PARK.smallTree.x, 0, PARK.smallTree.z);
  smallTree.rotation.y = 1.1;
  // Blender の木と入れ替わるので、部品をまとめない（merge.js）
  tree.userData.mover = smallTree.userData.mover = true;
  group.add(smallTree);

  // Blender で作ったさるすべり（models/sarusuberi.glb。作り方は blender/sarusuberi/）が読めたら、上の 2 本と入れ替える。
  // 樹皮・葉・花穂の絵（テクスチャ）は中に入っている。読めなければ、コードで作った木のまま
  new GLTFLoader().loadAsync(`./models/sarusuberi.glb?v=${encodeURIComponent(VERSION)}`).then(async (gltf) => {
    const model = gltf.scene;
    model.traverse((o) => {
      if (!o.isMesh) return;
      o.castShadow = true;
      o.receiveShadow = o.name === 'SaruBark';
      // 葉と花の板は、つやのない材質に替える。見上げると、浅い角度の照り返しで葉が白く光ってしまった
      if (o.name !== 'SaruBark') {
        const m = o.material;
        o.material = lightFoliage(new THREE.MeshLambertMaterial({ map: m.map, color: o.name === 'SaruLeaves' ? 0xc4b0b8 : 0xffffff, alphaTest: m.alphaTest || 0.5, side: THREE.DoubleSide }), { ambient: 0.7, through: o.name === 'SaruLeaves' ? 0.35 : 0.7 });   // 葉は、蛍光の黄緑にならないよう、くすませて透ける光も弱く
        m.dispose();
      }
    });
    await prepare(model);
    const modelHeight = new THREE.Box3().setFromObject(model).max.y;      // 元の高さ（約 4m）。作り直すと少し変わるので、測って合わせる
    for (const [old, height] of [[tree, 4.0], [smallTree, 3.2]]) {
      const fresh = old === tree ? model : model.clone();
      fresh.name = 'sarusuberi';
      fresh.position.copy(old.position);
      fresh.rotation.y = old.rotation.y;
      fresh.scale.setScalar(height / modelHeight);
      group.add(fresh);
      group.remove(old);
      old.traverse((o) => { if (o.isMesh) o.geometry.dispose(); });
    }
  }).catch((err) => console.warn('[park] models/sarusuberi.glb を読めませんでした。コードで作った木のままにします', err));

  // --- 滑り台 -------------------------------------------------------------
  const slide = createSlide(tex);
  slide.position.set(PARK.slide.x, 0, PARK.slide.z);
  slide.rotation.y = PARK.slide.yaw;
  group.add(slide);

  // 滑り降りた先の砂場
  const sand = sandPatch(tex, PARK.sand.r);
  sand.rotation.x = -Math.PI / 2;
  sand.position.set(PARK.sand.x, 0.012, PARK.sand.z);
  group.add(sand);

  // --- 小物 ---------------------------------------------------------------
  // 通り道の飛び石。歩ける場所が見た目で分かるようにする
  const stone = roundedBox(0.52, 0.04, 0.38, 0.014);
  const stoneMaterial = playMaterials(tex).concrete;
  const stones = new THREE.Group();
  group.add(stones);
  for (let i = 0; i < 5; i++) {
    const slab = new THREE.Mesh(stone, stoneMaterial);
    slab.position.set((i % 2 ? 0.16 : -0.16), 0.02, ROOM.minZ - ROOM.wall - 2.6 - i * 0.62);
    slab.rotation.y = (i % 2 ? 0.05 : -0.04);
    slab.receiveShadow = true;
    stones.add(slab);
  }
  dressPlay(stones);

  // ベンチは柵の切れ目の正面から外して置く。以前は切れ目のすぐ先にあり、
  // 庭へ出る通り道をふさいでいた
  const bench = createBench(tex);
  bench.position.set(PARK.bench.x, 0, PARK.bench.z);
  bench.rotation.y = PARK.bench.yaw;
  group.add(bench);

  const backdrop = createBackdrop(tex);
  group.add(backdrop.group);

  // --- テニスコート ---------------------------------------------------------
  const court = createTennisCourt(tex);
  court.position.set(PARK.court.x, 0, PARK.court.z);
  group.add(court);

  // --- カートコース（庭の右、テニスコートの横） -----------------------------
  group.add(createKartCourse({ grass: lawn.material }));
  group.add(createBikeCourse());

  return { group, sky, skyUniforms, hill, lawnMaterial: lawn.material, slopeMaterial: hill.groundMaterial, backdrop: backdrop.spots };
}
