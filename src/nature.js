import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { VERSION } from './version.js';
import { lightFoliage } from './foliage.js';
import { prepare } from './shaderprep.js';
import { dressIsland, islandMaterial } from './seascape.js';

/**
 * Blender で作った自然（models/nature.glb。作り方は blender/nature/）を、コードで作った木・生け垣・島と入れ替える。
 * 計画書 1-5（遠くの影）・2-4（広葉樹と生け垣）・2-5（遠くの木）・2-6（花と低木）・4-2（島）・4-4（転石）。
 *
 * 読めなければ何もしない（コードの木のまま動く）。同じ形は InstancedMesh にまとめ、庭の木は区画ごとに分けて、見えない所を描かない。
 */
const windTime = { value: 0 };

/** 葉の素材。板の裏も表と同じ丸い法線で照らし、風で揺らす */
function leafMaterial(map, wind, { petals = false } = {}) {
  const material = new THREE.MeshLambertMaterial({ map, color: new THREE.Color().setScalar(petals ? 1 : 1.4), alphaTest: 0.38, side: THREE.DoubleSide, vertexColors: true });
  material.onBeforeCompile = (shader) => {
    shader.uniforms.windTime = windTime;
    shader.vertexShader = shader.vertexShader
      .replace('void main() {', 'uniform float windTime;\nvoid main() {')
      .replace('#include <begin_vertex>', `#include <begin_vertex>
      #ifdef USE_INSTANCING
        float windPhase = instanceMatrix[3].x * 0.71 + instanceMatrix[3].z * 0.93;
      #else
        float windPhase = 0.0;
      #endif
      float windLift = max( position.y, 0.0 ) * ${wind.toFixed(4)};
      transformed.x += ( sin( windTime * 1.1 + windPhase ) + 0.5 * sin( windTime * 2.7 + windPhase * 2.0 + position.z * 2.0 ) ) * windLift;
      transformed.z += sin( windTime * 1.6 + windPhase * 1.4 + position.x * 1.7 ) * windLift * 0.7;`);
    // 花：個体の色は花びら（白い所）にだけ掛け、葉には掛けない
    if (petals) shader.fragmentShader = shader.fragmentShader.replace('#include <color_fragment>', 'float petal = smoothstep( 0.25, 0.5, min( diffuseColor.r, diffuseColor.b ) );\ndiffuseColor.rgb *= mix( vec3( vColor.g ), vColor.rgb, petal );');
    // 板の裏を向いた面で法線を裏返さない（裏返すと、裏の板だけ真っ黒になる）
    shader.fragmentShader = shader.fragmentShader.replace('#include <normal_fragment_begin>', 'vec3 normal = normalize( vNormal );\nvec3 nonPerturbedNormal = normal;');
  };
  material.customProgramCacheKey = () => `natureLeaf${wind}${petals}`;
  return lightFoliage(material, { ambient: 0.6, through: 0.2 });
}

/** 丸くぼけた影の絵 */
function shadowMap() {
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = 64;
  const ctx = canvas.getContext('2d');
  const g = ctx.createRadialGradient(32, 32, 2, 32, 32, 32);
  g.addColorStop(0, 'rgba(0,0,0,1)');
  g.addColorStop(0.45, 'rgba(0,0,0,0.75)');
  g.addColorStop(1, 'rgba(0,0,0,0)');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, 64, 64);
  return new THREE.CanvasTexture(canvas);
}

const _m = new THREE.Matrix4();
const _p = new THREE.Vector3();
const _q = new THREE.Quaternion();
const _s = new THREE.Vector3();
const _e = new THREE.Euler();
const _c = new THREE.Color();

/**
 * @param {THREE.Object3D} parent
 * @param {object} options
 * @param {{ trees: {x:number,z:number,h:number}[], hedges: {x:number,z:number,size:number}[], old: THREE.Object3D[] }} options.backdrop 庭の木と生け垣（park.js）
 * @param {{ spots: number[][], broad: boolean[], old: THREE.Object3D[], islands: {mesh:THREE.Mesh,x:number,z:number,r:number,h:number}[] }} options.far 丘の木と島（hill.js）
 * @param {[number,number,number,number,boolean][]} [options.groves] サーキットのまわりの木立（trackside.js）
 * @param {(x:number,z:number)=>number} options.height 地形の高さ
 * @param {{ flowers:number[][], shrubs:number[][], rocks:number[][] }} options.plants 置く所。[x, z, 大きさ]
 */
export async function plantNature(parent, { backdrop, far, groves = [], height, plants, quality = 1 }) {
  const gltf = await new GLTFLoader().loadAsync(`./models/nature.glb?v=${encodeURIComponent(VERSION)}`);
  const parts = {};
  gltf.scene.updateMatrixWorld(true);
  gltf.scene.traverse((o) => { if (o.isMesh) { o.geometry.applyMatrix4(o.matrixWorld); parts[o.name] = o; } });
  const need = ['BroadA', 'BroadB', 'RoundFar', 'ConiferA', 'ConiferB', 'ConiferC'].flatMap((n) => [`${n}_leaf`, `${n}_bark`])
    .concat(['Hedge_leaf', 'Shrub_leaf', 'Flower_leaf', 'Rock1', 'Rock2', 'Rock3', 'Rock4', 'Rock5', 'Island1', 'Island2', 'Island3']);
  for (const n of need) if (!parts[n]) throw new Error(`nature.glb に ${n} がありません`);

  const { map } = parts.BroadA_leaf.material;
  map.anisotropy = 4;
  const treeLeaf = leafMaterial(map, 0.006);
  const lowLeaf = leafMaterial(map, 0.02);
  const bark = new THREE.MeshLambertMaterial({ color: 0x9ea2a4, vertexColors: true });
  const petals = leafMaterial(map, 0.02, { petals: true });
  const stone = new THREE.MeshStandardMaterial({ color: 0xcfc6b8, vertexColors: true, roughness: 0.95 });
  for (const o of Object.values(parts)) o.material.dispose();

  const group = new THREE.Group();
  group.name = 'nature';
  /** items：[x, y, z, 横の倍率, 縦の倍率, 向き, 傾き, 色（[r,g,b] か null）] */
  function scatter(name, material, items, { cast = false, receive = false } = {}) {
    if (!items.length) return null;
    const mesh = new THREE.InstancedMesh(parts[name].geometry, material, items.length);
    mesh.name = `nature:${name}`;
    mesh.castShadow = cast;
    mesh.receiveShadow = receive;
    items.forEach(([x, y, z, wide, tall, turn, tilt = 0, color = null], i) => {
      mesh.setMatrixAt(i, _m.compose(_p.set(x, y, z), _q.setFromEuler(_e.set(tilt, turn, tilt * 0.6, 'YXZ')), _s.set(wide, tall, wide)));
      if (color) mesh.setColorAt(i, _c.setRGB(...color));
    });
    mesh.computeBoundingSphere();
    // 風で揺れるぶんと、影の判定の余裕
    mesh.boundingSphere.radius += 0.5;
    group.add(mesh);
    return mesh;
  }
  const vary = (i, k = 37) => ((i * k) % 11) / 10;
  /** 1 本ごとの色味のずれ（黄みと明るさ） */
  const tint = (i) => { const b = 0.88 + vary(i) * 0.24; return [b * (0.94 + vary(i, 53) * 0.14), b, b * (0.9 + vary(i, 29) * 0.12)]; };

  // --- 庭のまわりの木立と生け垣：区画（22m 四方）ごと ------------------------------------------
  const CELL = 22;
  const cells = new Map();
  const cellOf = (x, z) => {
    const key = `${Math.floor(x / CELL)},${Math.floor(z / CELL)}`;
    if (!cells.has(key)) cells.set(key, { BroadA: [], BroadB: [], hedge: [] });
    return cells.get(key);
  };
  const HEIGHT = { BroadA: 6.6, BroadB: 7.4, RoundFar: 6.0, ConiferA: 8.0, ConiferB: 9.0, ConiferC: 6.5 };
  backdrop.trees.forEach(({ x, z, h }, i) => {
    const kind = i % 3 === 1 ? 'BroadB' : 'BroadA';
    const k = h / HEIGHT[kind];
    cellOf(x, z)[kind].push([x, 0, z, k * (0.95 + vary(i) * 0.25), k, i * 2.4, 0, tint(i)]);
  });
  backdrop.hedges.forEach(({ x, z, size, along }, i) => {
    cellOf(x, z).hedge.push([x, -0.04, z, size * 0.62, size * (0.52 + vary(i) * 0.1), along + (i % 2 ? Math.PI : 0) + (vary(i, 29) - 0.5) * 0.5, 0, tint(i)]);
  });
  const cast = quality >= 1;
  for (const cell of cells.values()) {
    for (const kind of ['BroadA', 'BroadB']) {
      scatter(`${kind}_leaf`, treeLeaf, cell[kind], { cast });
      scatter(`${kind}_bark`, bark, cell[kind], { cast, receive: true });
    }
    scatter('Hedge_leaf', lowLeaf, cell.hedge, { cast });
  }

  // --- 丘の遠くの木 -----------------------------------------------------------------------
  const wild = { RoundFar: [], ConiferA: [], ConiferB: [], ConiferC: [] };
  far.spots.forEach(([x, y, z, h], i) => {
    const kind = far.broad[i] ? 'RoundFar' : ['ConiferA', 'ConiferB', 'ConiferC'][(i * 7) % 3];
    const k = h / HEIGHT[kind];
    wild[kind].push([x, y - 0.1, z, k * (0.9 + vary(i, 41) * 0.3), k, i * 2.4, (vary(i, 17) - 0.5) * 0.07, tint(i)]);
  });
  for (const [kind, items] of Object.entries(wild)) {
    scatter(`${kind}_leaf`, treeLeaf, items);
    scatter(`${kind}_bark`, bark, items);
  }

  // --- サーキットのまわりの木立：大きな区画ごと ------------------------------------------------
  const stands = new Map();
  groves.forEach(([x, y, z, h, broad], i) => {
    const kind = broad ? 'RoundFar' : ['ConiferA', 'ConiferB', 'ConiferC'][(i * 7) % 3];
    const key = `${kind},${Math.floor(x / 220)}`;
    if (!stands.has(key)) stands.set(key, { kind, items: [] });
    const k = h / HEIGHT[kind];
    stands.get(key).items.push([x, y - 0.1, z, k * (0.9 + vary(i, 41) * 0.3), k, i * 2.4, (vary(i, 17) - 0.5) * 0.07, tint(i)]);
  });
  for (const { kind, items } of stands.values()) {
    scatter(`${kind}_leaf`, treeLeaf, items);
    scatter(`${kind}_bark`, bark, items);
  }

  // --- 花・低木・岩 -------------------------------------------------------------------------
  const PETALS = [[1, 0.34, 0.5], [1, 0.74, 0.16], [0.95, 0.95, 0.95], [0.5, 0.36, 0.95]];
  scatter('Flower_leaf', petals, plants.flowers.map(([x, z, s], i) => [x, height(x, z) - 0.02, z, s, s * (0.85 + vary(i) * 0.4), i * 2.4, 0, PETALS[Math.floor(i / 4) % 4]]), { receive: true });
  scatter('Shrub_leaf', lowLeaf, plants.shrubs.map(([x, z, s], i) => [x, height(x, z) - 0.05, z, s, s * (0.85 + vary(i) * 0.3), i * 2.4, 0, tint(i)]), { cast, receive: true });
  for (let k = 0; k < 5; k++) {
    const items = plants.rocks.map((r, i) => [r, i]).filter(([, i]) => i % 5 === k)
      .map(([[x, z, s], i]) => [x, height(x, z) - s * 0.12, z, s, s * (0.8 + vary(i) * 0.4), i * 2.4, (vary(i, 53) - 0.5) * 0.5, null]);
    scatter(`Rock${k + 1}`, stone, items, { cast, receive: true });
  }

  // --- 島 --------------------------------------------------------------------------------
  const land = islandMaterial(far.seaLevel);
  far.islands.forEach(({ mesh, x, z, r, h }, i) => {
    const island = new THREE.Mesh(parts[`Island${(i % 3) + 1}`].geometry, land);
    island.name = 'island';
    island.position.set(x, mesh.position.y - h / 2 + 3, z);
    // 横に長い島にする。高さはこれまでと同じくらい
    island.scale.set(r * 1.7, h * 2.0, r * 1.15);
    island.rotation.y = i * 0.7;
    island.updateMatrixWorld(true);
    group.add(island);
    // 森・岸の岩（seascape.js）。西の島の、船の道の側の海には、鳥居を立てる
    const k = quality >= 1 ? 1 : 0.5;
    const dress = dressIsland(island, { seaLevel: far.seaLevel, seed: 311 + i * 97, crowns: Math.round([1400, 2200, 700][i % 3] * k), rocks: Math.round([110, 130, 70][i % 3] * k), torii: i === 0 ? 0.25 : null });
    group.add(dress.group);
    for (const kind of ['RoundFar', 'ConiferA']) {
      const items = dress.trees.filter((_, n) => (n % 3 === 0) === (kind === 'ConiferA')).map(([tx, ty, tz], n) => { const t = 0.75 + vary(n) * 0.5; return [tx, ty - 0.2, tz, t, t, n * 2.4, 0, tint(n)]; });
      scatter(`${kind}_leaf`, treeLeaf, items);
      scatter(`${kind}_bark`, bark, items);
    }
  });

  // --- 遠くの木の足もとの影（影の地図は、いる所のまわり 22m しか届かない） ------------------------------
  const shade = new THREE.MeshBasicMaterial({ map: shadowMap(), color: 0x000000, transparent: true, opacity: 0.4, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -4, polygonOffsetUnits: -8 });
  const grounded = [...far.spots.map(([x, , z, h], i) => [x, z, h * (far.broad[i] ? 0.40 : 0.34)]), ...backdrop.trees.map(({ x, z, h }) => [x, z, h * 0.36]), ...groves.map(([x, , z, h, broad]) => [x, z, h * (broad ? 0.4 : 0.34)])];
  const pads = new THREE.InstancedMesh(new THREE.PlaneGeometry(2, 2).rotateX(-Math.PI / 2), shade, grounded.length);
  pads.name = 'treeShade';
  const normal = new THREE.Vector3();
  const up = new THREE.Vector3(0, 1, 0);
  grounded.forEach(([x, z, r], i) => {
    const d = r * 0.6;
    normal.set(height(x - d, z) - height(x + d, z), 2 * d, height(x, z - d) - height(x, z + d)).normalize();
    pads.setMatrixAt(i, _m.compose(_p.set(x, height(x, z), z).addScaledVector(normal, 0.05), _q.setFromUnitVectors(up, normal), _s.set(r, 1, r)));
  });
  pads.computeBoundingSphere();
  pads.renderOrder = 1;
  group.add(pads);

  await prepare(group);
  parent.add(group);
  for (const o of [...backdrop.old, ...far.old, ...far.islands.map((i) => i.mesh)]) {
    o.parent?.remove(o);
    o.geometry.dispose();
  }
  return {
    group,
    update(dt) { windTime.value += dt; },
    /** 時間帯ごとの、足もとの影の濃さ */
    setTheme(key) { shade.opacity = { day: 0.42, sunset: 0.3, night: 0.22 }[key] ?? 0.4; },
  };
}

/**
 * 花・低木・岩を置く所を決める。isLawn は芝の上か（道・コース・遊具の上には置かない）
 */
export function natureSpots({ isLawn, height, seaLevel, fence, tree, smallTree, pond, plateau, beach, stairsX, avoid = () => false }) {
  let seed = 4021;
  const rand = () => { seed = (seed * 16807) % 2147483647; return seed / 2147483647; };
  const flowers = [];
  const shrubs = [];
  const rocks = [];
  const flower = (x, z, s) => { if (isLawn(x, z)) flowers.push([x, z, s]); };
  // 家の前の柵の外側に沿った花壇（真ん中の通り道は空ける）
  for (const side of [-1, 1]) for (let x = fence.gap / 2 + 0.5; x < fence.length / 2; x += 0.24) flower(side * x, fence.z - 0.32 - rand() * 0.35, 0.75 + rand() * 0.4);
  // さるすべりの根もと、池のまわり
  for (const [t, n, r] of [[tree, 16, 1.15], [smallTree, 14, 1.0]]) for (let i = 0; i < n; i++) { const a = (i / n) * Math.PI * 2; flower(t.x + Math.cos(a) * (r + rand() * 0.5), t.z + Math.sin(a) * (r + rand() * 0.5), 0.6 + rand() * 0.35); }
  for (let i = 0; i < 60; i++) {
    const a = rand() * Math.PI * 2;
    const k = 1.18 + rand() * 0.14;
    if (Math.sin(a * 3) > 0.2) flower(pond.cx + Math.cos(a) * pond.rx * k, pond.cz + Math.sin(a) * pond.rz * k, 0.6 + rand() * 0.45);
  }
  // 低木：庭の外の斜面。庭に近いほど多い
  for (let n = 0; shrubs.length < 90 && n < 1500; n++) {
    const a = rand() * Math.PI * 2;
    const x = Math.cos(a) * (36 + rand() * 45);
    const z = -13 + Math.sin(a) * (30 + rand() * 45);
    if (x > plateau.minX - 1.5 && x < plateau.maxX + 1.5 && z > plateau.minZ - 1.5 && z < plateau.maxZ + 1.5) continue;
    if (avoid(x, z) || height(x, z) < seaLevel + 4) continue;
    if (Math.abs(x - stairsX) < 4 && z < plateau.minZ + 3) continue;
    shrubs.push([x, z, 0.8 + rand() * 1.1]);
  }
  // 転石：崖のすそ（浜の遊ぶ所と階段を避ける）と、崖の途中
  for (let n = 0; rocks.length < 95 && n < 900; n++) {
    const foot = n % 3 !== 0;
    const x = beach.minX - 12 + rand() * (beach.maxX - beach.minX + 24);
    const z = foot ? beach.backZ + 0.8 + rand() * 4.5 : beach.backZ + 5 + rand() * 18;
    if (Math.abs(x - stairsX) < 4.5 || avoid(x, z)) continue;
    const s = foot ? 0.25 + rand() ** 2.5 * 1.5 : 0.4 + rand() ** 2 * 1.3;
    rocks.push([x, z, s]);
  }
  // 斜面のところどころに大きな岩
  for (let n = 0; rocks.length < 120 && n < 600; n++) {
    const a = rand() * Math.PI * 2;
    const x = Math.cos(a) * (45 + rand() * 70);
    const z = -13 + Math.sin(a) * (40 + rand() * 60);
    if (z < plateau.minZ - 4 && Math.abs(x) < 60) continue;
    if (avoid(x, z) || height(x, z) < seaLevel + 1.5) continue;
    rocks.push([x, z, 0.6 + rand() * 1.1]);
  }
  return { flowers, shrubs, rocks };
}
