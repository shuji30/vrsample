import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { VERSION } from './version.js';
import { mergeShadows } from './merge.js';
import { prepare } from './shaderprep.js';

/**
 * 乗り物・遊具の見た目を、Blender で作った GLB と入れ替える（ジェットスキー・セスナ・ポケバイ・カート・観覧車・
 * メリーゴーランド・シーソー。作り方は blender/craft/）。
 *
 * それぞれのファイルが、まずコードで組んだ模型を作る。ここで GLB を読めたら、その模型のメッシュを隠して、同じ Group の下へ
 * GLB の部品を入れる。動かす Group・座る所・握る所・当たりの箱はそのままなので、遊びの作りは変わらない。
 * 読めないときは、コードで組んだ模型のまま遊べる。
 */
const loads = new Map();
/** 同じ GLB は 1 回だけ読む（カートは 2 台） */
function load(url) {
  if (!loads.has(url)) loads.set(url, new GLTFLoader().loadAsync(`${url}?v=${encodeURIComponent(VERSION)}`));
  return loads.get(url);
}

/** ?safe は映り込みを作らないので、金属が真っ黒に見える。金属らしさを弱めて、色を見せる */
const NO_ENV = new URLSearchParams(globalThis.location?.search ?? '').has('safe');
const inside = (o, roots) => { for (let p = o; p; p = p.parent) if (roots.includes(p)) return true; return false; };

/**
 * GLB の部品 o を count 個、材質ごとに 1 回で描く（InstancedMesh）。置き場所は place(i, 行列) で入れて、commit() で送る。
 * @param {THREE.Object3D} o 部品（並べる物の中へ移すので、もとの場面からは外れる）
 * @param {number} count
 * @param {{ key: string, sphere: THREE.Sphere, tints?: Record<string, number[]> }} options
 *   key：影の形を使い回す名前。sphere：全部が入る球（親から見た位置。見えていないときに描かないため）。tints：材質の名前 → 1 つずつの色
 */
export function instances(o, count, { key, sphere, tints = {} }) {
  const group = new THREE.Group();
  const at = new THREE.InstancedBufferAttribute(new Float32Array(count * 16), 16);
  at.setUsage(THREE.DynamicDrawUsage);
  o.removeFromParent();
  o.position.set(0, 0, 0);
  mergeShadows(o, { key });
  const tint = new THREE.Color();
  o.traverse((m) => {
    if (!m.isMesh) return;
    const all = new THREE.InstancedMesh(m.geometry, m.material, count);
    all.name = `${o.name}:${m.material.name || m.name}`;
    all.instanceMatrix = at;
    all.boundingSphere = sphere;
    all.castShadow = m.castShadow;
    all.receiveShadow = m.receiveShadow;
    all.raycast = () => {};
    if (m.userData.shadowProxy) { all.userData.shadowProxy = true; all.onBeforeShadow = m.onBeforeShadow; all.onAfterShadow = m.onAfterShadow; }
    const colors = tints[m.material.name];
    if (colors) for (let i = 0; i < count; i++) all.setColorAt(i, tint.setHex(colors[i % colors.length]));
    group.add(all);
  });
  return { group, place(i, matrix) { matrix.toArray(at.array, i * 16); }, commit() { at.needsUpdate = true; } };
}

/**
 * @param {string} url
 * @param {object} options
 * @param {THREE.Object3D[]} options.shell コードで組んだ模型（この下のメッシュを隠す）
 * @param {THREE.Object3D[]} [options.keep] shell の下でも隠さない物（計器の画面・女の子の席の台など）
 * @param {Record<string, THREE.Object3D>} [options.parts] GLB の部品の名前 → 入れる Group（部品の原点が Group の原点）
 * @param {Record<string, number>} [options.colors] 材質の名前 → 色（この 1 台だけの色にする）
 * @param {boolean} [options.shadow] 影を落とすか
 * @param {(part: (name: string) => THREE.Object3D) => THREE.Object3D} [options.make] 部品から作る物（同じ形をたくさん並べるときなど）。見せる前に用意が済むよう、ここで作って返し、after で場面に入れる
 * @param {(part: (name: string) => THREE.Object3D, root: THREE.Object3D, made: THREE.Object3D) => void} [options.after] parts に無い部品の付け方など
 * @returns {Promise<boolean>} 入れ替えたか
 */
export async function dressCraft(url, { shell, keep = [], parts = {}, colors = null, shadow = true, make = null, after = null }) {
  try {
    const gltf = await load(url);
    const src = gltf.scene.clone(true);
    const part = (name) => {
      const o = src.getObjectByName(name);
      if (!o) throw new Error(`${url} に ${name} がありません`);
      return o;
    };
    const pieces = Object.entries(parts).map(([name, to]) => [part(name), to]);
    const own = new Map();
    src.traverse((o) => {
      if (!o.isMesh) return;
      const glass = o.material.transparent;
      o.castShadow = shadow && !glass;
      o.receiveShadow = !glass;
      o.raycast = () => {};         // つかめる所は、もとの模型（見えなくても当たる）のまま
      if (NO_ENV && o.material.metalness > 0.2) o.material.metalness = 0.2;
      const color = colors?.[o.material.name];
      if (color === undefined) return;
      if (!own.has(o.material)) { const m = o.material.clone(); m.color.set(color); own.set(o.material, m); }
      o.material = own.get(o.material);
    });
    const made = make?.(part);
    if (made) await prepare(made);
    await prepare(src);
    for (const root of shell) {
      root.traverse((o) => {
        if (!o.isMesh || inside(o, keep)) return;
        o.visible = false;
        o.userData.replaced = true;   // merge.js の check() は、これを数えない
      });
    }
    for (const [o, to] of pieces) {
      if (shadow) mergeShadows(o, { key: `${url}:${o.name}` });
      o.position.set(0, 0, 0);
      to.add(o);
    }
    after?.(part, src, made);
    return true;
  } catch (error) {
    console.warn(`[vrsample] ${url} を読めませんでした（コードで組んだ模型のまま）`, error);
    return false;
  }
}
