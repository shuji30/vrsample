import * as THREE from 'three';

/**
 * シェーダーとテクスチャを、描く前に裏で用意する（描くときに画面を止めないため）。
 *
 * three.js は、初めて描く素材のシェーダーをその場で作り、できるまで待つ（1 つ 100〜200 ミリ秒）。車・馬・木のように
 * あとから読み込んだ物を、そのまま場面に入れると、入れたコマで数秒固まる。先に少しずつ頼んでおき（WebGL が裏で作る）、
 * できてから場面に入れる。
 */
const PENDING = 3;       // 作っている途中のシェーダーが、これより多いあいだは次を頼まない（描くのに要る物まで待たされるため）
const LIMIT = 20000;     // 用意にこれより長くかかったら、あきらめて場面に入れる（ミリ秒。描くときに作られるだけ）

let bound = null;        // { renderer, scene, camera }

/** 使う前に 1 回呼ぶ。呼ばなければ prepare は何もしない（カメラの無い検証用の画面） */
export function bindShaderPrep(renderer, scene, camera) { bound = { renderer, scene, camera }; }

/** シェーダーが別になる組み合わせごとに、メッシュを 1 つずつ */
export function distinctMeshes(meshes) {
  const found = new Map();
  for (const o of meshes) {
    if (!o.material || o.userData.shadowProxy) continue;
    for (const m of [].concat(o.material)) {
      const key = `${m.uuid}|${o.isSkinnedMesh}|${o.isInstancedMesh}|${Boolean(o.instanceColor)}|${o.receiveShadow}|${Object.keys(o.geometry?.attributes ?? {})}|${Object.keys(o.geometry?.morphAttributes ?? {})}`;
      if (!found.has(key)) found.set(key, o);
    }
  }
  return [...found.values()];
}

/** renderer.compile に、子をたどらずに 1 つだけ渡すための形 */
export const only = (object) => ({ traverse: (visit) => visit(object), traverseVisible: () => {} });

export const unready = (renderer) => renderer.info.programs.reduce((n, p) => n + (p.isReady() ? 0 : 1), 0);

const pause = () => new Promise((resolve) => { setTimeout(resolve, 8); });

async function run(meshes, pending, onProgress, held = null) {
  const { renderer, scene, camera } = bound;
  let until = performance.now() + LIMIT;
  const settle = async (n) => { while (unready(renderer) > n && performance.now() < until) await pause(); };
  const list = distinctMeshes(meshes);
  const textures = new Set();
  let done = 0;
  let slice = performance.now();
  /** 続けて 8 ミリ秒を超えたら、描くほうへ順番をゆずる */
  const breathe = async () => { if (performance.now() - slice > 8) { await pause(); slice = performance.now(); } };
  /** 待ってほしいあいだ（held）は、次を頼まない */
  const hold = async () => { while (held?.()) { await new Promise((resolve) => { setTimeout(resolve, 500); }); until = performance.now() + LIMIT; } };
  for (const o of list) {
    if (held) await hold();
    if (performance.now() > until) return;
    renderer.compile(only(o), camera, scene);
    for (const m of [].concat(o.material)) for (const v of Object.values(m)) if (v?.isTexture && !v.isRenderTargetTexture && v.image) textures.add(v);
    await settle(pending);
    await breathe();
    onProgress?.(++done / list.length);
  }
  for (const t of textures) { if (held) await hold(); renderer.initTexture(t); await breathe(); }
  await settle(0);
}

/** これから場面に入れる物の用意をする。失敗しても例外は出さない（描くときに作られる）。held() が true のあいだは休む */
export async function prepare(root, held = null) {
  if (!bound) return;
  const meshes = [];
  root.traverse((o) => { if (o.isMesh || o.isPoints || o.isLine || o.isSprite) meshes.push(o); });
  try { await run(meshes, PENDING, null, held); } catch (error) { console.warn('[vrsample] シェーダーの用意', error); }
}

/** いまカメラに見えている物の用意をする。最初のコマを描く前に（画面はまだ動いていないので、まとめて頼む） */
export async function prepareView(onProgress) {
  if (!bound) return;
  const { scene, camera } = bound;
  scene.updateMatrixWorld();
  camera.updateMatrixWorld();
  const frustum = new THREE.Frustum().setFromProjectionMatrix(new THREE.Matrix4().multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse));
  const meshes = [];
  scene.traverseVisible((o) => {
    if (!(o.isMesh || o.isPoints || o.isLine || o.isSprite) || !o.layers.test(camera.layers)) return;
    if (!o.frustumCulled || o.isSprite || frustum.intersectsObject(o)) meshes.push(o);
  });
  try { await run(meshes, 24, onProgress); } catch (error) { console.warn('[vrsample] シェーダーの用意', error); }
}