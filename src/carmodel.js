import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { VERSION } from './version.js';
import { mergeShadows } from './merge.js';
import { prepare } from './shaderprep.js';

/**
 * 車の見た目を、配布されている 3D モデル（GLB）と入れ替える。gt3.js の createGT3Model がコードで組んだ模型を作り、
 * ここで GLB を読めたら中身を差し替える（運転・乗り降り・女の子の席・ミラー・メーターは GT3 と同じ作りのまま）。
 * 読めないときは、コードで組んだ模型のまま走れる。
 *
 * GLB は元のデータを Blender で軽くしたもの（ポリゴンを減らし、テクスチャを 512〜1024 の WebP に）。中は
 * Body（車体・室内）、Wheel_LF/RF/LR/RR（回る車輪。原点が車輪の中心）、Caliper_LF/RF/LR/RR（あれば。ブレーキ。
 * 前は車輪と一緒に切れる）、Steer（ハンドル。原点が輪の中心、extras の axis が回る軸）。
 * 向きはゲームと同じ（+Z が前・+X が左・左ハンドル）、原点は車の真ん中の地面。
 *
 * - gt3：Porsche GT3 RS（models/gt3.glb。元は models/porsche_gt3_rs.glb。
 *   "Porsche GT3 RS" by Black Snow https://sketchfab.com/3d-models/porsche-gt3-rs-e738eae819c34d19a31dd066c45e0f3d CC-BY-4.0）。
 *   プレイヤーの車（青）と女の子の車（ピンク）で、塗装の色だけを変える
 * - lexus：Lexus LC500 WALD スポーツライン（models/lexus.glb。元は models/lexus-lc-500-wald-sports-line-wwwvecarzcom.zip）。白のまま
 */
export const CAR_MODELS = {
  gt3: {
    url: './models/gt3.glb',
    shiftZ: 0,
    /** 塗装の材質（color で色を変える） */
    paint: (name) => name.startsWith('TwiXeR_992_carPaint'),
    head: (name) => name.startsWith('CarHead_'),
    tail: (name) => name.startsWith('CarTail_'),
    /**
     * ガラス（窓・ライトのカバー・黒いガラス）。GLB では金属度が書かれておらず（glTF の決まりで 1 ＝ 金属）粗さ 0 なので、
     * 鏡になって写り込み（環境マップ）をくっきり映し、家の中から見ると部屋の中が、どこでも丘の上の景色が窓に映った。
     * 金属でないガラス（正面からはほとんど映らず、斜めから見たときだけ空が映る）にする
     */
    glass: (name) => /glass/i.test(name),
    /** ルームミラー。glass は、この車の鏡の面の材質。その面の形をそのまま使って映す（見つからないときは x・y・z に四角い板） */
    mirror: { x: 0.004, y: 1.178, z: 0.175, w: 0.22, h: 0.05, glass: 'TwiXeR_992_headlight_1.001' },
    /** メーター（gt3.js が描く速さ・ギア）。この車のメーターの真ん中に、運転席の目のほうへ向けて */
    dash: { at: [0.346, 0.885, 0.355], w: 0.13, h: 0.065 },
    /**
     * GPS（コースの地図）とラップタイマー。コードの模型ではダッシュボードの上だったが、この車のダッシュボード（上面 0.94）に
     * 埋もれ、上に載せると前の道を隠すので、ダッシュボードの正面（真ん中の画面のあたり）に
     */
    units: { gps: [-0.24, 0.885, 0.31], timer: [-0.01, 0.875, 0.31] },
  },
  lexus: {
    url: './models/lexus.glb',
    /** 運転席の目（gt3.js の SEAT。ローカル z -0.35・高さ 1.12）が、この車の運転席の上に来るように前後へずらす */
    shiftZ: -0.1,
    paint: null,
    head: (name) => name.startsWith('LexusHead'),
    tail: (name) => name.startsWith('LexusTail') || ['taillight', 'light_glass_red', 'GlassRed'].includes(name),
    mirror: { x: 0.022, y: 1.128, z: 0.12, w: 0.22, h: 0.048, glass: 'Mirror' },
    /** ハンドルの奥のメーターの面をおおう（GLB の絵の針は動かないので） */
    dash: { at: [0.37, 0.896, 0.5], w: 0.25, h: 0.0833 },
    /** フロントガラスに映す表示（速さ・ギア・回転）。メーターの庇（z 0.42・高さ 1.0）のすぐ上に見える所 */
    hud: { at: [0.38, 1.018, 0.6], w: 0.24, h: 0.08 },
  },
};

/**
 * ルームミラーの鏡の面だけを取り出す（車のローカル）。映像が鏡の形にぴったり重なり、枠からはみ出さない。
 * @returns {{ geometry: THREE.BufferGeometry, center: THREE.Vector3, aspect: number } | null}
 */
function mirrorGlass(body, at, eyeAt) {
  const near = new THREE.Vector3(at.x, at.y, at.z);
  const tris = [];
  const total = new THREE.Vector3();
  body.updateWorldMatrix(true, true);
  body.traverse((o) => {
    if (!o.isMesh || o.material?.name !== at.glass) return;
    const { index, attributes: { position } } = o.geometry;
    const count = index ? index.count : position.count;
    for (let i = 0; i < count; i += 3) {
      const p = [0, 1, 2].map((k) => new THREE.Vector3().fromBufferAttribute(position, index ? index.getX(i + k) : i + k).applyMatrix4(o.matrixWorld));
      if (!p.every((q) => Math.abs(q.x - near.x) < 0.17 && Math.abs(q.y - near.y) < 0.06 && Math.abs(q.z - near.z) < 0.12)) continue;
      const n = p[1].clone().sub(p[0]).cross(p[2].clone().sub(p[0]));   // 長さは広さの 2 倍
      if (n.lengthSq() < 1e-14 || n.dot(eyeAt.clone().sub(p[0])) <= 0) continue;
      total.add(n);
      tris.push({ p, n: n.clone().normalize() });
    }
  });
  if (!tris.length) return null;
  const normal = total.normalize();
  const flat = tris.filter((t) => t.n.dot(normal) > 0.97);
  // 運転席から見て右が +u、上が +v
  const right = new THREE.Vector3(0, 1, 0).cross(normal).normalize();
  const up = new THREE.Vector3().crossVectors(normal, right);
  const points = flat.flatMap((t) => t.p);
  const us = points.map((p) => p.dot(right));
  const vs = points.map((p) => p.dot(up));
  const [u0, u1, v0, v1] = [Math.min(...us), Math.max(...us), Math.min(...vs), Math.max(...vs)];
  if (!(u1 - u0 > 0.05 && v1 - v0 > 0.01)) return null;
  const center = new THREE.Vector3().addScaledVector(right, (u0 + u1) / 2).addScaledVector(up, (v0 + v1) / 2).addScaledVector(normal, points[0].dot(normal) + 0.0015);
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(points.flatMap((p) => p.clone().addScaledVector(normal, 0.0015).sub(center).toArray()), 3));
  geometry.setAttribute('uv', new THREE.Float32BufferAttribute(points.flatMap((_, i) => [(us[i] - u0) / (u1 - u0), (vs[i] - v0) / (v1 - v0)]), 2));
  return { geometry, center, aspect: (u1 - u0) / (v1 - v0) };
}

const WHEELS = ['LF', 'RF', 'LR', 'RR'];   // createGT3Model の wheels の並び（+X が左）
const loads = new Map();
/** 同じ GLB は 1 回だけ読む（GT3 はプレイヤーと女の子の 2 台） */
function load(url) {
  if (!loads.has(url)) loads.set(url, new GLTFLoader().loadAsync(`${url}?v=${encodeURIComponent(VERSION)}`));
  return loads.get(url);
}

/**
 * @param {ReturnType<import('./gt3.js').createGT3Model>} model
 * @param {keyof typeof CAR_MODELS} style
 * @param {{ eyeAt: THREE.Vector3, shell: THREE.Object3D[], color?: number }} options
 *   eyeAt：運転席の目（車のローカル）、shell：コードで組んだ車体（読めたら隠す）、color：塗装の色
 */
export async function attachCarModel(model, style, { eyeAt, shell, color = null }) {
  const spec = CAR_MODELS[style];
  const gltf = await load(spec.url);
  // 2 台目からは写しを使う（形・テクスチャは共有。色を変える塗装・光らせるライトの材質は車ごとに写す）
  const src = gltf.scene.clone(true);
  const part = (name, need = true) => {
    const o = src.getObjectByName(name);
    if (!o && need) throw new Error(`${spec.url} に ${name} がありません`);
    return o;
  };
  const body = part('Body');
  const steer = part('Steer');
  const wheels = WHEELS.map((k) => part(`Wheel_${k}`));
  const calipers = WHEELS.map((k) => part(`Caliper_${k}`, false));
  const axis = steer.userData.axis;
  if (!Array.isArray(axis)) throw new Error(`${spec.url} の Steer に axis がありません`);

  const own = new Map();
  const mine = (m) => {
    if (!own.has(m)) own.set(m, m.clone());
    return own.get(m);
  };
  const headIntensity = model.headMat.emissiveIntensity;
  const tailIntensity = model.tailMat.emissiveIntensity;
  src.traverse((o) => {
    if (!o.isMesh) return;
    o.castShadow = true;
    o.receiveShadow = true;
    const m = o.material;
    if (!m) return;
    if (spec.paint?.(m.name) && color !== null) {
      o.material = mine(m);
      o.material.color.set(color);
    } else if (spec.head(m.name) && m.emissive) {
      o.material = mine(m);
      o.material.emissive.set(0xfff0c0);
      o.material.emissiveIntensity = headIntensity;
      if (!model.headMats.includes(o.material)) model.headMats.push(o.material);
    } else if (spec.tail(m.name) && m.emissive) {
      o.material = mine(m);
      o.material.emissive.set(0xff2010);
      o.material.emissiveIntensity = tailIntensity;
      if (!model.tailMats.includes(o.material)) model.tailMats.push(o.material);
    }
    if (spec.glass?.(m.name) && o.material.metalness > 0) {
      o.material = mine(m);   // ライトのカバーは上で写した材質（mine は同じ写しを返す）
      o.material.metalness = 0;
      o.material.roughness = Math.max(o.material.roughness, 0.05);
    }
  });

  await prepare(src);

  // コードで組んだ模型を隠す（ハンドルの輪とハブ・ミラーの枠も）
  for (const o of shell) o.visible = false;
  for (const o of model.steering.children) if (o !== model.dash) o.visible = false;
  model.mirrorFrame.visible = false;

  // 影は、一緒に動く部分ごとに 1 つの形で落とす（部品ごとだと、1 台で 100 回以上描く）
  for (const o of [body, steer, ...wheels, ...calipers]) if (o) mergeShadows(o, { key: `${spec.url}:${o.name}` });

  // 車体（揺れる body の下へ）
  body.position.z += spec.shiftZ;
  if (spec.mirror.glass) model.mirrorGlass = mirrorGlass(body, spec.mirror, eyeAt);
  model.body.add(body);

  // 車輪：車輪の中心へ動かし、回るのは spin、前の車輪の切れ角は hold
  model.wheels.forEach((w, i) => {
    for (const o of w.spin.children) o.visible = false;
    const c = wheels[i].position;
    w.hold.position.set(c.x, c.y, c.z + spec.shiftZ);
    wheels[i].position.set(0, 0, 0);
    w.spin.add(wheels[i]);
    if (calipers[i]) {
      calipers[i].position.set(0, 0, 0);
      w.hold.add(calipers[i]);
    }
  });

  // ハンドル：model.steering を、この車のハンドルの中心へ。ローカル +Z を回る軸（運転席の胸のほう）に合わせる
  // （gt3.js の update は rotation.z だけを書き換えるので、x・y で軸を決める）
  const s = model.steering;
  s.position.set(steer.position.x, steer.position.y, steer.position.z + spec.shiftZ);
  s.rotation.set(Math.atan2(axis[1], -axis[2]), Math.PI, 0);
  steer.position.set(0, 0, 0);
  steer.quaternion.copy(s.quaternion).invert();
  s.add(steer);

  // メーター：ハンドルの真ん中ではなく、この車のメーターの所に（ハンドルと一緒には回らない）
  const dash = model.dash;
  dash.geometry.dispose();
  dash.geometry = new THREE.PlaneGeometry(spec.dash.w, spec.dash.h);
  const at = new THREE.Vector3(...spec.dash.at);
  at.z += spec.shiftZ;
  model.body.add(dash);
  // 面（ローカル +Z）を目のほうへ。車はもう置き場所へ動いているので、ワールドの lookAt ではなく車のローカルで決める
  const faceEye = (o, p) => {
    o.position.copy(p);
    o.quaternion.setFromRotationMatrix(new THREE.Matrix4().lookAt(eyeAt, p, new THREE.Vector3(0, 1, 0)));
  };
  faceEye(dash, at);
  if (spec.hud) {
    // 明るい字だけが浮かぶ（前の道は透けて見える）
    const hud = new THREE.Mesh(new THREE.PlaneGeometry(spec.hud.w, spec.hud.h), new THREE.MeshBasicMaterial({ map: model.dashTex, transparent: true, depthWrite: false, toneMapped: false }));
    hud.name = 'car-hud';
    hud.renderOrder = 5;
    faceEye(hud, new THREE.Vector3(...spec.hud.at).setZ(spec.hud.at[2] + spec.shiftZ));
    model.body.add(hud);
    model.hud = hud;
  }
  if (spec.units) {
    faceEye(model.gps, new THREE.Vector3(...spec.units.gps));
    faceEye(model.lapTimer, new THREE.Vector3(...spec.units.timer));
  }
}
