import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';

/**
 * 動かない部品をまとめて、描画命令を減らす（ビジュアルアップデート計画書 3-1・3-2）。
 *
 * 同じ親の下で、質感が同じ（色だけ違ってもよい）部品を 1 つのメッシュにする。色の違いは頂点の色に焼く。
 * もとの部品は消さずに、描かないようにするだけ（layers を外す）。位置を調べるコードや、親を動かすコードはそのまま動く。
 *
 * まとめないもの：名前や userData の付いた部品（ほかのコードが探す・動かす印）、隠れている部品、骨やインスタンスのメッシュ、
 * 光る素材（夜に明るさを変える）、シェーダーを書き換えた素材、頂点の色を持つ素材（userData.bakedColors を付けた遊具の素材は、
 * 頂点の色に素材の色を掛けてまとめる）。あとから単独で動かす部品には、作る側で userData.mover = true を付ける。
 * まとめたあとで部品が動いていないかは check() で調べられる（検証用。window.__vrsample.world.merged.check()）
 */
const MAPS = ['map', 'normalMap', 'roughnessMap', 'metalnessMap', 'aoMap', 'bumpMap', 'alphaMap', 'lightMap', 'envMap', 'emissiveMap', 'displacementMap'];
const NOTHING = new THREE.Material().onBeforeCompile;

function materialKey(m) {
  if (Array.isArray(m) || !m.visible || m.transparent || (m.vertexColors && !m.userData.bakedColors)) return null;
  if (!(m.isMeshStandardMaterial || m.isMeshLambertMaterial) || m.isMeshPhysicalMaterial) return null;
  if (m.onBeforeCompile !== NOTHING) return null;
  if (m.emissive && m.emissive.getHex() !== 0) return null;
  const maps = MAPS.map((k) => m[k]?.uuid ?? '').join(',');
  return [m.type, m.vertexColors, m.roughness?.toFixed(2), m.metalness?.toFixed(2), m.side, m.flatShading, m.alphaTest, m.fog, m.bumpScale, m.normalScale?.x, m.normalScale?.y, m.polygonOffset && m.polygonOffsetFactor, m.depthWrite, m.envMapIntensity, maps].join('|');
}

function mergeable(o) {
  return o.isMesh && !o.isInstancedMesh && !o.isSkinnedMesh && o.visible && !o.name && !o.children.length
    && Object.keys(o.userData).length === 0 && !o.geometry.morphAttributes.position
    && Object.prototype.hasOwnProperty.call(o, 'onBeforeRender') === false && o.layers.mask === 1;
}

const merged = [];   // 検証用：{ mesh, body, relative（まとめたときの、親から見た位置）, color }
const _inv = new THREE.Matrix4();

/** 親 body の下へ、部品の並び list をまとめる */
function mergeInto(body, list, result) {
  body.updateWorldMatrix(true, false);
  _inv.copy(body.matrixWorld).invert();
  const buckets = new Map();
  for (const o of list) {
    const key = materialKey(o.material);
    if (!key) continue;
    const uv = Boolean(o.geometry.attributes.uv) && MAPS.some((k) => o.material[k]);
    const full = `${key}|${o.castShadow}|${o.receiveShadow}|${o.renderOrder}|${uv}`;
    if (!buckets.has(full)) buckets.set(full, { uv, items: [] });
    buckets.get(full).items.push(o);
  }
  for (const { uv, items } of buckets.values()) {
    if (items.length < 2) continue;
    const tinted = items.some((o) => o.material.color.getHex() !== items[0].material.color.getHex());
    const baked = items[0].material.vertexColors;
    const parts = items.map((o) => {
      o.updateWorldMatrix(true, false);
      const relative = new THREE.Matrix4().multiplyMatrices(_inv, o.matrixWorld);
      const source = o.geometry.index ? o.geometry : o.geometry.clone();
      const g = new THREE.BufferGeometry();
      const count = source.attributes.position.count;
      for (const name of uv ? ['position', 'normal', 'uv'] : ['position', 'normal']) {
        const a = source.attributes[name];
        const size = name === 'uv' ? 2 : 3;
        const array = new Float32Array(count * size);
        for (let i = 0; i < count; i++) for (let k = 0; k < size; k++) array[i * size + k] = a ? a.getComponent(i, k) : 0;
        g.setAttribute(name, new THREE.BufferAttribute(array, size));
      }
      g.setIndex(source.index ? Array.from(source.index.array) : Array.from({ length: count }, (_, i) => i));
      if (!source.attributes.normal) g.computeVertexNormals();
      if (tinted || baked) {
        const c = o.material.color;
        const own = baked ? source.attributes.color : null;
        const color = new Float32Array(count * 3);
        for (let i = 0; i < count; i++) { color[i * 3] = c.r * (own ? own.getX(i) : 1); color[i * 3 + 1] = c.g * (own ? own.getY(i) : 1); color[i * 3 + 2] = c.b * (own ? own.getZ(i) : 1); }
        g.setAttribute('color', new THREE.BufferAttribute(color, 3));
      }
      g.applyMatrix4(relative);
      if (relative.determinant() < 0) {   // 裏返した部品は、面の向きを戻す
        const ix = g.index.array;
        for (let i = 0; i < ix.length; i += 3) { const t = ix[i]; ix[i] = ix[i + 1]; ix[i + 1] = t; }
      }
      merged.push({ mesh: o, body, relative, material: o.material, color: o.material.color.getHex() });
      return g;
    });
    const geometry = mergeGeometries(parts);
    for (const g of parts) g.dispose();
    let { material } = items[0];
    if (tinted || baked) { material = material.clone(); material.vertexColors = true; material.color.setHex(0xffffff); }
    const mesh = new THREE.Mesh(geometry, material);
    mesh.name = 'merged';
    mesh.castShadow = items[0].castShadow;
    mesh.receiveShadow = items[0].receiveShadow;
    mesh.renderOrder = items[0].renderOrder;
    geometry.computeBoundingSphere();
    body.add(mesh);
    for (const o of items) o.layers.disableAll();
    result.before += items.length;
    result.after += 1;
  }
}

/**
 * root の下をまとめる。
 * deep でなければ、同じ親の部品どうしだけ（動く Group はそのまま動く）。
 * deep なら、下の Group もまたいで cell m 四方ごとにまとめる（全体が動かない物だけに使う）。skip(o) が true の枝には入らない
 */
export function mergeStatic(root, { deep = false, cell = 40, skip = () => false } = {}) {
  const result = { before: 0, after: 0 };
  if (!root) return result;
  root.updateWorldMatrix(true, true);
  const groups = new Map();
  const at = new THREE.Vector3();
  const visit = (o) => {
    if (o !== root && (skip(o) || o.userData.mover || !o.visible)) return;
    if (mergeable(o)) {
      let key = o.parent;
      if (deep) {
        if (!o.geometry.boundingSphere) o.geometry.computeBoundingSphere();
        at.copy(o.geometry.boundingSphere.center).applyMatrix4(o.matrixWorld);
        key = `${Math.floor(at.x / cell)},${Math.floor(at.z / cell)}`;
      }
      if (!groups.has(key)) groups.set(key, { body: deep ? root : o.parent, list: [] });
      groups.get(key).list.push(o);
    }
    for (const child of [...o.children]) visit(child);
  };
  visit(root);
  for (const { body, list } of groups.values()) mergeInto(body, list, result);
  return result;
}

// --- 影だけをまとめる -------------------------------------------------------
// 影の地図には色も質感も要らないので、素材が違う部品も 1 つの形にできる（止めてある GT3 だけで、影に 117 回描いていた）。
// 影の形は、もとの部品と同じ三角形をそのまま使うので変わらない。画面のほうは、もとの部品がこれまでどおり描く。
const SHADOWS_OFF = new URLSearchParams(globalThis.location?.search ?? '').get('merge') === 'off';
/** 画面には描かない描画範囲（始まりが終わりより後ろだと、three.js は描画命令を出さない） */
const HIDDEN = 1e9;
const shadowMaterials = new Map();
function shadowMaterial(side) {
  if (!shadowMaterials.has(side)) shadowMaterials.set(side, new THREE.MeshBasicMaterial({ side, colorWrite: false, depthWrite: false }));
  return shadowMaterials.get(side);
}
const shadowGeometries = new Map();   // 同じ GLB の写し（GT3 2 台・カート 2 台）は、影の形も共有する

function castsPlainShadow(o) {
  const m = o.material;
  return o.isMesh && !o.isInstancedMesh && !o.isSkinnedMesh && o.castShadow && o.layers.mask !== 0 && !o.userData.shadowProxy
    && m && !Array.isArray(m) && m.visible && !(m.alphaTest > 0) && !m.alphaToCoverage && !(m.displacementMap && m.displacementScale) && !m.wireframe
    && !o.customDepthMaterial && !o.geometry.morphAttributes.position && Boolean(o.geometry.attributes.position);
}

/**
 * root の下の部品の影を、cell m 四方ごとに 1 つにまとめる。部品どうしの位置が変わらない枝にだけ使う
 * （root ごと動くのはよい）。動く部品・隠したり出したりする部品は skip で外す。
 * key を渡すと、同じ key の 2 つめからは、作った形を使い回す
 */
export function mergeShadows(root, { cell = Infinity, skip = () => false, key = null } = {}) {
  const result = { before: 0, after: 0 };
  if (!root || SHADOWS_OFF) return result;
  root.updateWorldMatrix(true, true);
  const inverse = new THREE.Matrix4().copy(root.matrixWorld).invert();
  const at = new THREE.Vector3();
  const buckets = new Map();
  const visit = (o) => {
    if (o !== root && (!o.visible || o.userData.mover || skip(o))) return;
    if (castsPlainShadow(o)) {
      const relative = new THREE.Matrix4().multiplyMatrices(inverse, o.matrixWorld);
      if (!o.geometry.boundingSphere) o.geometry.computeBoundingSphere();
      at.copy(o.geometry.boundingSphere.center).applyMatrix4(relative);
      const side = o.material.shadowSide ?? o.material.side;
      const name = `${o.material.shadowSide === null ? '' : 's'}${side}|${Number.isFinite(cell) ? `${Math.floor(at.x / cell)},${Math.floor(at.z / cell)}` : ''}`;
      if (!buckets.has(name)) buckets.set(name, { side: o.material.side, own: o.material.shadowSide === null, items: [] });
      buckets.get(name).items.push({ o, relative });
    }
    for (const child of o.children) visit(child);
  };
  visit(root);
  for (const [name, { side, own, items }] of buckets) {
    if (!own || items.length < 2) continue;
    const id = key && `${key}|${name}|${items.length}`;
    let geometry = id ? shadowGeometries.get(id) : null;
    if (!geometry) {
      let vertices = 0;
      let corners = 0;
      for (const { o } of items) { const g = o.geometry; vertices += g.attributes.position.count; corners += g.index ? g.index.count : g.attributes.position.count; }
      const position = new Float32Array(vertices * 3);
      const index = new Uint32Array(corners);
      let v = 0;
      let n = 0;
      for (const { o, relative } of items) {
        const a = o.geometry.attributes.position;
        const ix = o.geometry.index;
        for (let i = 0; i < a.count; i++) at.fromBufferAttribute(a, i).applyMatrix4(relative).toArray(position, (v + i) * 3);
        const count = ix ? ix.count : a.count;
        const flip = relative.determinant() < 0;   // 裏返した部品は、面の向きを戻す
        for (let i = 0; i < count; i++) {
          const j = flip && i % 3 ? i + (i % 3 === 1 ? 1 : -1) : i;
          index[n + i] = v + (ix ? ix.getX(j) : j);
        }
        v += a.count;
        n += count;
      }
      geometry = new THREE.BufferGeometry();
      geometry.setAttribute('position', new THREE.BufferAttribute(position, 3));
      geometry.setIndex(new THREE.BufferAttribute(index, 1));
      geometry.computeBoundingSphere();
      geometry.setDrawRange(HIDDEN, 0);
      if (id) shadowGeometries.set(id, geometry);
    }
    const mesh = new THREE.Mesh(geometry, shadowMaterial(side));
    mesh.name = 'shadowProxy';
    mesh.userData.shadowProxy = true;
    mesh.castShadow = true;
    mesh.raycast = () => {};
    mesh.onBeforeShadow = () => geometry.setDrawRange(0, Infinity);
    mesh.onAfterShadow = () => geometry.setDrawRange(HIDDEN, 0);
    root.add(mesh);
    for (const { o, relative } of items) {
      o.castShadow = false;
      merged.push({ mesh: o, body: root, relative, shadow: true });
    }
    result.before += items.length;
    result.after += 1;
  }
  return result;
}

/**
 * 動く部分のある物の影を、同じ親の部品どうしだけまとめる（動く Group はそのまま動く）。
 * 名前や userData の付いた部品は、ほかのコードが動かすことがあるので除く（mergeStatic と同じ決まり）
 */
export function mergeShadowsByParent(root) {
  const result = { before: 0, after: 0 };
  if (!root) return result;
  const parents = [];
  const visit = (o) => {
    if (o !== root && (!o.visible || o.userData.mover)) return;
    if (o.children.length > 1) parents.push(o);
    for (const child of o.children) visit(child);
  };
  visit(root);
  for (const parent of parents) {
    const r = mergeShadows(parent, { skip: (o) => o.parent !== parent || o.children.length > 0 || (o.name && o.name !== 'merged') || Object.keys(o.userData).length > 0 });
    result.before += r.before;
    result.after += r.after;
  }
  return result;
}

/** 検証用。まとめた部品のうち、あとから動いた・隠れた・色が変わったもの（あれば、まとめてはいけなかった） */
export function checkMerged() {
  const bad = new Map();
  const now = new THREE.Matrix4();
  for (const { mesh, body, relative, material, color, shadow } of merged) {
    if (mesh.userData.replaced) continue;   // GLB と入れ替えて隠した模型（craftmodel.js）
    mesh.updateWorldMatrix(true, false);
    now.copy(body.matrixWorld).invert().multiply(mesh.matrixWorld);
    let why = '';
    if (now.elements.some((v, i) => Math.abs(v - relative.elements[i]) > 1e-3)) why = '動いた';
    for (let p = mesh; p && p !== body; p = p.parent) if (!p.visible || !p.parent) why = '隠れた';
    if (shadow) { if (mesh.castShadow) why = '影が二重'; } else if (material.color.getHex() !== color || mesh.material !== material || (material.emissive && material.emissive.getHex() !== 0)) why = '色が変わった';
    if (!why) continue;
    const path = [];
    for (let p = mesh; p; p = p.parent) if (p.name) path.unshift(p.name);
    const label = `${path.join('/')} ${mesh.geometry.type} ${shadow ? '影 ' : ''}${why}`;
    bad.set(label, (bad.get(label) ?? 0) + 1);
  }
  return { total: merged.length, bad: Object.fromEntries(bad) };
}
