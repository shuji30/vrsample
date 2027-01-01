import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { KART_TRACK, TRACK_LENGTH, groundHeight, nearestOnTrack, trackPoint, trackTangent } from './karttrack.js';
import { VERSION } from './version.js';
import { mergeShadows } from './merge.js';
import { prepare } from './shaderprep.js';
import { CARS, createCarDynamics, tireSqueal } from './cardynamics.js';

/**
 * カートの見た目の GLB（models/kart.glb。"Modular Go-kart" by Jungle Jim
 * https://sketchfab.com/3d-models/modular-go-kart-35ed6acb8016410d9b2a32d41ef2ca54 CC-BY-4.0。
 * blender/cars/build_kart.py で組み直したもの）。2 台で 1 回だけ読む。
 * 中は Body・Wheel_LF/RF/LR/RR（原点が車輪の中心）・Steer（原点がハンドルの輪の中心。extras の axis が運転席のほう）。
 * 向きと原点はこのファイルのカートと同じ（前が +Z、左が +X、後輪の車軸の真ん中の地面）。塗装の材質は KartPaint_*
 */
let kartModel = null;
/** GLB のハンドルを、柱の向きに沿って運転席へ引き寄せる長さ（m） */
const STEER_PULL = 0.2;
/** ハンドルの柱を、もとの輪の位置からさらに前へ伸ばす長さ（m）。先がカウルの中に入る */
const COLUMN_INTO = 0.11;
/** 当たりの箱：車体（models/kart.glb）は、後輪の車軸から後ろへ 0.26m・前へ 1.55m、幅 1.28m。BOX_AT は車軸から箱の中心まで */
const BOX_AT = 0.645;
const CRASH_BOX = { halfL: 0.9, halfW: 0.62, mass: CARS.kart.mass, inertia: CARS.kart.inertia };
function loadKartModel() {
  return (kartModel ??= new GLTFLoader().loadAsync(`./models/kart.glb?v=${encodeURIComponent(VERSION)}`));
}

/** 坂で受ける重力の加速度（m/s²）。本当の重力（9.8）そのままだと、小さい坂でも止まりそうになる */
const SLOPE_GRAVITY = 5.5;

/**
 * カート（子ども用のゴーカート）。見た目と、走りの物理。
 *
 * 物理は cardynamics.js（GT3・カブリオレと同じ 4 輪の計算に、CARS.kart の数値）。左右の後輪が 1 本の軸でつながり、
 * ブレーキは後輪が強めなので、曲がりながら強く踏むとお尻が出る。
 * エンジンの力と最高速の決まりは、ここ（KART）。芝生へ出ると転がり抵抗が大きく、最高速も落ちる。
 *
 * カートのローカル座標は、前が +Z、左が +X、上が +Y。原点は後輪の車軸の真ん中の地面。
 */
export const KART = {
  length: 1.6,
  width: 1.1,
  /** 前後の車軸のあいだ（m） */
  wheelBase: 1.05,
  wheelRadius: 0.14,
  /** 座った目の高さ（m）と、座席の位置（ローカル z） */
  eyeHeight: 0.85,
  seatZ: 0.25,
  /** アスファルトでの最高速（m/s、時速 29km） */
  maxSpeed: 8.0,
  grassMaxSpeed: 3.5,
  reverseMax: 2.0,
  accel: 3.6,
  /** ブレーキで落とせる速さのめやす（m/s²。女の子の運転が、手前からの減速に使う） */
  brake: 5,
  /** アクセルを離したときの減速（m/s²）。芝生はもっと効く */
  coast: 0.7,
  grassDrag: 3.0,
  /** ハンドルの戻り・切る速さ（1/s。ハンコンはそのまま） */
  steerRate: 4.5,
};

function checkerDecal(color) {
  const canvas = document.createElement('canvas');
  canvas.width = 128;
  canvas.height = 64;
  const ctx = canvas.getContext('2d');
  ctx.fillStyle = color;
  ctx.fillRect(0, 0, 128, 64);
  ctx.fillStyle = 'rgba(255,255,255,0.9)';
  ctx.font = 'bold 44px sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  return { canvas, ctx };
}

/**
 * カートを 1 台作る。
 * @param {{ color?: number, number?: string, name?: string }} options
 */
export function createKart({ color = 0x2b6fd6, number = '1', name = 'kart', perf = null } = {}) {
  const group = new THREE.Group();
  group.name = name;
  const body = new THREE.Group();   // ハンドルと車輪以外（乗るときにつかめる所）
  group.add(body);

  const paint = new THREE.MeshPhysicalMaterial({ color, roughness: 0.35, metalness: 0.1, clearcoat: 0.8, clearcoatRoughness: 0.25 });
  const dark = new THREE.MeshStandardMaterial({ color: 0x24262b, roughness: 0.7, metalness: 0.3 });
  const metal = new THREE.MeshStandardMaterial({ color: 0xb8bcc2, roughness: 0.35, metalness: 0.9 });
  const rubber = new THREE.MeshStandardMaterial({ color: 0x16171a, roughness: 0.9 });
  const add = (mesh, parent = body) => { mesh.castShadow = true; mesh.receiveShadow = true; parent.add(mesh); return mesh; };

  // 車台（パイプフレームの上の床板）
  const floor = add(new THREE.Mesh(new THREE.BoxGeometry(0.72, 0.04, 1.35), dark));
  floor.position.set(0, 0.1, 0.5);
  // フロントのカウル（色つき）と、サイドポッド、リアバンパー
  const nose = add(new THREE.Mesh(new THREE.BoxGeometry(0.62, 0.16, 0.42), paint));
  nose.position.set(0, 0.2, 1.12);
  nose.rotation.x = -0.18;
  for (const side of [-1, 1]) {
    const pod = add(new THREE.Mesh(new THREE.BoxGeometry(0.2, 0.14, 0.62), paint));
    pod.position.set(side * 0.44, 0.17, 0.42);
  }
  const bumper = add(new THREE.Mesh(new THREE.CylinderGeometry(0.03, 0.03, 0.95, 10), metal));
  bumper.rotation.z = Math.PI / 2;
  bumper.position.set(0, 0.16, -0.2);
  // ゼッケン
  const { canvas, ctx } = checkerDecal(`#${new THREE.Color(color).getHexString()}`);
  ctx.fillText(number, 64, 34);
  const decal = new THREE.CanvasTexture(canvas);
  decal.colorSpace = THREE.SRGBColorSpace;
  const plate = add(new THREE.Mesh(new THREE.PlaneGeometry(0.34, 0.17), new THREE.MeshStandardMaterial({ map: decal, roughness: 0.5 })));
  plate.position.set(0, 0.29, 1.3);
  plate.rotation.x = -0.35;
  // 座席（背もたれつき）とエンジン
  const seat = add(new THREE.Mesh(new THREE.BoxGeometry(0.42, 0.08, 0.4), dark));
  seat.position.set(0, 0.16, KART.seatZ);
  const back = add(new THREE.Mesh(new THREE.BoxGeometry(0.42, 0.42, 0.06), dark));
  back.position.set(0, 0.36, KART.seatZ - 0.22);
  back.rotation.x = -0.25;
  const engine = add(new THREE.Mesh(new THREE.BoxGeometry(0.26, 0.22, 0.26), metal));
  engine.position.set(0.3, 0.22, -0.02);

  // 脚を覆うダッシュボード（カウル）。脚はこの下へ入れる。女の子のスカートは短く、
  // 脚を前へ伸ばして座ると腿のつけ根が前を向いてしまうので、正面からの目線をここで
  // さえぎる（後ろの縁が高く、座席に近いほど、上からの目線までさえぎれる）
  const dash = add(new THREE.Mesh(new THREE.BoxGeometry(0.5, 0.2, 0.56), paint));
  dash.position.set(0, 0.4, 0.58);
  const dashTop = add(new THREE.Mesh(new THREE.BoxGeometry(0.46, 0.02, 0.5), dark));
  dashTop.position.set(0, 0.505, 0.6);
  // ハンドル（ダッシュボードから伸びるコラムの先に、丸いハンドル）
  const column = add(new THREE.Mesh(new THREE.CylinderGeometry(0.018, 0.018, 0.26, 8), metal));
  column.position.set(0, 0.56, 0.64);
  column.rotation.x = -0.61;
  const wheelPivot = new THREE.Group();
  wheelPivot.position.set(0, 0.65, 0.57);
  wheelPivot.rotation.x = -0.62;    // ハンドルの面を運転する人へ傾ける
  body.add(wheelPivot);
  const steering = new THREE.Group();
  wheelPivot.add(steering);
  add(new THREE.Mesh(new THREE.TorusGeometry(0.15, 0.018, 8, 28), rubber), steering);
  const spoke = add(new THREE.Mesh(new THREE.BoxGeometry(0.29, 0.03, 0.012), metal), steering);
  spoke.position.y = -0.02;

  // 車輪（前 2 つは切れる）
  const wheels = [];
  const tire = new THREE.CylinderGeometry(KART.wheelRadius, KART.wheelRadius, 0.14, 18);
  tire.rotateZ(Math.PI / 2);
  for (const [z, front] of [[KART.wheelBase, true], [0, false]]) {
    for (const side of [-1, 1]) {
      const knuckle = new THREE.Group();
      knuckle.position.set(side * (KART.width / 2 - 0.07), KART.wheelRadius, z);
      group.add(knuckle);
      const w = add(new THREE.Mesh(tire, rubber), knuckle);
      const hub = add(new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.06, 0.145, 12).rotateZ(Math.PI / 2), metal), knuckle);
      hub.position.x = 0;
      wheels.push({ knuckle, wheel: w, hub, front });
    }
  }

  // 見た目を GLB に差し替える（読めたら、上で組んだ模型を隠す。読めないときは模型のまま走れる）
  const shell = [];
  body.traverse((o) => { if (o.isMesh) shell.push(o); });
  for (const w of wheels) shell.push(w.wheel, w.hub);
  loadKartModel().then(async (gltf) => {
    const src = gltf.scene.clone(true);
    const part = (name) => {
      const o = src.getObjectByName(name);
      if (!o) throw new Error(`models/kart.glb に ${name} がありません`);
      return o;
    };
    const model = { body: part('Body'), steer: part('Steer'), wheels: { LF: part('Wheel_LF'), RF: part('Wheel_RF'), LR: part('Wheel_LR'), RR: part('Wheel_RR') } };
    const axis = model.steer.userData.axis;
    if (!Array.isArray(axis)) throw new Error('models/kart.glb の Steer に axis がありません');
    // 塗装はカートごとの色に（材質を写して色を掛ける。テクスチャの赤い所は灰色に抜いてある）
    const own = new Map();
    src.traverse((o) => {
      if (!o.isMesh) return;
      o.castShadow = true;
      o.receiveShadow = true;
      if (o.material?.name?.startsWith('KartPaint_')) {
        if (!own.has(o.material)) { const m = o.material.clone(); m.color.set(color); own.set(o.material, m); }
        o.material = own.get(o.material);
      }
    });
    await prepare(src);
    for (const o of shell) o.visible = false;
    // 影は、一緒に動く部分ごとに 1 つの形で落とす（merge.js）
    for (const o of [model.body, model.steer, ...Object.values(model.wheels)]) mergeShadows(o, { key: `kart:${o.name}` });
    body.add(model.body);
    // 車輪：上の wheels の並び（前の右・前の左・後ろの右・後ろの左。+X が左）。車輪の中心へ動かし、回すのはこの車輪。
    // 半径が模型（KART.wheelRadius）と違うので、回る速さを半径で直す
    ['RF', 'LF', 'RR', 'LR'].forEach((k, i) => {
      const m = model.wheels[k];
      const w = wheels[i];
      w.knuckle.position.copy(m.position);
      m.position.set(0, 0, 0);
      w.knuckle.add(m);
      w.wheel = m;
      w.hub = m;
      w.spinScale = KART.wheelRadius / Math.max(0.05, w.knuckle.position.y);
    });
    // ハンドル：回る軸（ローカル +Z）を運転席と反対の向き（模型と同じ）に、ローカル +X を左に合わせる
    const zAxis = new THREE.Vector3(-axis[0], -axis[1], -axis[2]).normalize();
    const xAxis = new THREE.Vector3(1, 0, 0).addScaledVector(zAxis, -zAxis.x).normalize();
    const yAxis = new THREE.Vector3().crossVectors(zAxis, xAxis);
    // この GLB のハンドルは、コードの模型（z 0.57・高さ 0.65）より 25cm ほど前で低く、座った女の子の手が届かず宙に浮いた。
    // 柱の向きに沿って STEER_PULL だけ運転席へ引き寄せ、引き寄せたぶんの柱を足す。
    // 柱は、前のカウルの中（COLUMN_INTO）まで伸ばす（引き寄せたぶんだけだと、先が宙に浮いて車体につながっていなかった）
    const from = model.steer.position.clone();
    model.steer.position.addScaledVector(zAxis, -STEER_PULL);
    const column = new THREE.Mesh(new THREE.CylinderGeometry(0.016, 0.016, STEER_PULL + COLUMN_INTO, 10), metal);
    column.position.copy(from.addScaledVector(zAxis, COLUMN_INTO)).add(model.steer.position).multiplyScalar(0.5);
    column.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), zAxis);
    column.castShadow = true;
    body.add(column);
    wheelPivot.position.copy(model.steer.position);
    wheelPivot.quaternion.setFromRotationMatrix(new THREE.Matrix4().makeBasis(xAxis, yAxis, zAxis));
    model.steer.position.set(0, 0, 0);
    model.steer.quaternion.copy(wheelPivot.quaternion).invert();
    steering.add(model.steer);
    pose();
  }).catch((error) => console.warn('[vrsample] カートのモデルを読めませんでした（模型のまま）', error));

  const state = {
    speed: 0,        // 前向きの速さ（m/s、バックは負）
    steer: 0,        // ハンドルの位置 -1（右）〜 1（左）
    yaw: 0,          // 進む向き（ワールド、+Z が 0）
    onGrass: false,
    trackIndex: -1,  // コースのいちばん近い点（探すときのあたり）
    u: 0,            // コースの上の位置（0..1）
    lateral: 0,      // 中心線からのずれ（m）
    brakeHeld: 0,    // 止まってからブレーキを踏み続けている時間（バックに入るまで）
    hit: 0,
    travelYaw: 0,    // 進んでいる向き（滑ると、車の向き yaw とずれる）
    slip: 0,         // 車の向きと進む向きのずれ（ラジアン）
    sliding: false,  // 大きく滑っているあいだ
    backing: false,  // バックしている
    onCurb: false,   // 縁石に乗っている車輪がある
    curb: 0,         // 縁石に乗っている側（1 = 左、-1 = 右）
    pitch: 0,        // 前が上がっている角度（坂。ラジアン）
    roll: 0,         // 右（ローカル +X）が上がっている角度
    boost: 1,        // 最高速の倍率（レースの追い上げで女の子のカートだけ上げる）
    // カートの性能の倍率（最高速・加速・曲がるときのグリップ）。女の子のカートは速めにしてある
    perf: { top: 1, accel: 1, grip: 1, ...perf },
  };
  const dyn = createCarDynamics(CARS.kart);
  /** 車輪ごとの、路面のすべりやすさと転がりの抵抗（N） */
  const surface = { grip: [1, 1, 1, 1], rolling: [0, 0, 0, 0], grass: [false, false, false, false] };
  /** 上の wheels の並び（前の右・前の左・後ろの右・後ろの左）に当たる、cardynamics.js の車輪 */
  const WHEEL_OF = [1, 0, 3, 2];
  const spins = [0, 0, 0, 0];
  let angle = 0;           // 前輪の切れ角（rad）
  let hit = null;          // ほかのカートに当たった衝撃（readHit）
  const tangent = new THREE.Vector3();

  /** 見た目を state に合わせる */
  function pose() {
    // 地面の起伏に合わせて、後輪の車軸（原点）の高さに置き、前後・左右に傾ける
    const x = group.position.x;
    const z = group.position.z;
    const fx = Math.sin(state.yaw);
    const fz = Math.cos(state.yaw);
    const rear = groundHeight(x, z);
    const front = groundHeight(x + fx * KART.wheelBase, z + fz * KART.wheelBase);
    const half = KART.width / 2;
    const cx = x + fx * KART.wheelBase * 0.5;
    const cz = z + fz * KART.wheelBase * 0.5;
    // ローカル +X のワールドの向きは (cos yaw, -sin yaw)
    const plusX = groundHeight(cx + fz * half, cz - fx * half);
    const minusX = groundHeight(cx - fz * half, cz + fx * half);
    state.pitch = Math.atan2(front - rear, KART.wheelBase);
    state.roll = Math.atan2(plusX - minusX, KART.width);
    group.position.y = rear;
    group.rotation.set(-state.pitch, state.yaw, state.roll, 'YXZ');
    wheels.forEach((w, i) => {
      if (w.front) w.knuckle.rotation.y = angle;
      w.wheel.rotation.x = spins[i] * (w.spinScale ?? 1);
      w.hub.rotation.x = spins[i] * (w.spinScale ?? 1);
    });
    steering.rotation.z = -state.steer * 1.6;   // ハンドルは前輪の 3 倍ほど回す
  }

  /** その速さで、キーやスティックをいっぱいに切ったときの切れ角（rad）。タイヤの限界に合わせて、速いほど小さい */
  const steerLimit = (v = Math.abs(state.speed)) => {
    const [slow, fast] = CARS.kart.steer.cap;
    return Math.min(dyn.steerLimit(v, state.perf.grip), THREE.MathUtils.lerp(slow, fast, THREE.MathUtils.smoothstep(v, 2.5, 5)));
  };
  /** ハンコンの切れ角。限界を少し越えるところまで切れる（速さに関係なくいっぱいまで切れると、半分切っただけで回ってしまう） */
  const wheelLimit = (v) => steerLimit(v) * CARS.kart.steer.wheel;
  /** 自動運転の切れ角。狙った線に要る角度だけを切るので、上限にはゆとりを持たせる（足りないと、ヘアピンで外へふくらむ） */
  const aiLimit = (v = Math.abs(state.speed)) => Math.min(0.5, dyn.steerLimit(v, state.perf.grip) + CARS.kart.tire.peakFront * 0.3);

  return {
    group,
    body,
    state,
    steering,
    steerLimit,
    aiLimit,
    /** その速さで曲がれる、横の加速度の限り（m/s²） */
    cornerLimit: (v) => dyn.latLimit(v, state.perf.grip),
    /** 動きの中身（検証用。cardynamics.js） */
    dynamics: dyn.state,
    /** タイヤがハンドルを回そうとする力（左へが +）。ハンコンの FFB に使う */
    get steerTorque() { return dyn.state.steerTorque; },
    /** タイヤの鳴き（{ front, rear, pitch, loud }。cardynamics.js の tireSqueal） */
    squeal: () => tireSqueal(CARS.kart, dyn.state, surface.grass),
    /** 置く（位置と向き） */
    place(x, z, yaw) {
      group.position.set(x, 0, z);
      state.yaw = yaw;
      state.travelYaw = yaw;
      state.slip = 0;
      state.sliding = false;
      state.speed = 0;
      state.steer = 0;
      state.trackIndex = -1;
      state.brakeHeld = 0;
      angle = 0;
      dyn.reset(0);
      pose();
    },
    /**
     * 1 フレームぶん走らせる。
     * @param {number} dt
     * @param {{ throttle: number, brake: number, steer: number, handbrake?: number }} input
     *   throttle / brake / handbrake は 0..1、steer は -1（右）〜 1（左）。
     *   handbrake は後輪だけのブレーキ：減速し、後輪が滑ってお尻が流れる（ハンドルを切ると回り込む）
     * @param {(x: number, z: number, from: {x: number, z: number}) => {x: number, z: number}} [clamp]
     *   走れる範囲に収める関数（壁に当たると止まる）
     */
    update(dt, { throttle = 0, brake = 0, steer = 0, handbrake = 0, kind = 'keys' }, clamp = null) {
      const wheel = kind === 'wheel';
      // ハンドルは一定の速さで追いかける（キーボードでもガクッと切れない）。ハンコンは直結
      const ds = steer - state.steer;
      state.steer += wheel ? ds : Math.sign(ds) * Math.min(Math.abs(ds), KART.steerRate * dt);

      // 路面：中心線からのずれが路面と縁石の外なら芝生。すべりやすさと抵抗は、車輪ごとに見る
      const near = nearestOnTrack(group.position.x, group.position.z, state.trackIndex);
      state.trackIndex = near.index;
      state.u = near.u;
      state.lateral = near.lateral;
      const edge = KART_TRACK.width / 2;
      state.onGrass = Math.abs(near.lateral) > edge + KART_TRACK.curb;
      trackTangent(near.u, tangent);
      const sinY = Math.sin(state.yaw);
      const cosY = Math.cos(state.yaw);
      let left = 0;
      let right = 0;
      const mass = CARS.kart.mass;
      dyn.state.wheels.forEach((w, i) => {
        // 原点は後輪の車軸。中心線から右が +
        const f = w.x + CARS.kart.b;
        const out = Math.abs(near.lateral + (sinY * f + cosY * w.y) * -tangent.z + (cosY * f - sinY * w.y) * tangent.x);
        const grass = out > edge + KART_TRACK.curb;
        const curb = !grass && out > edge;
        surface.grass[i] = grass;
        surface.grip[i] = (grass ? 0.6 : curb ? 0.92 : 1) * state.perf.grip;
        surface.rolling[i] = ((grass ? KART.grassDrag : KART.coast * 0.5) * mass) / 4;
        if (curb) { if (w.y > 0) left++; else right++; }
      });
      state.onCurb = left + right > 0;
      state.curb = Math.sign(left - right);

      // エンジン：速さが上限に近いほど伸びなくなる。踏んでいるあいだは、転がりの抵抗のぶんも出す
      const top = state.onGrass ? KART.grassMaxSpeed : KART.maxSpeed * state.perf.top * state.boost;
      if (Math.abs(state.speed - dyn.state.vx) > 1e-6) dyn.state.vx = state.speed;   // ほかのカートに当たって変わった
      let v = dyn.state.vx;
      const turning = surface.rolling[0] + surface.rolling[1] + surface.rolling[2] + surface.rolling[3];
      let drive = throttle > 0.01 ? throttle * (mass * KART.accel * state.perf.accel * Math.max(0, 1 - v / top) + (v < top ? turning : 0)) : 0;
      // ブレーキ：走っていれば止まる。止まってからも踏み続けると（0.4 秒）バックする。
      // 止まった瞬間にバックへ移ると、止まりたいだけのときにも下がってしまう
      if (brake > 0.01 && Math.abs(v) <= 0.2) state.brakeHeld += dt;
      else if (brake <= 0.01) state.brakeHeld = 0;
      const back = brake > 0.01 && v <= 0.05 && (state.brakeHeld > 0.4 || (state.backing && v < -0.05));
      state.backing = back || (state.backing && v < -0.05 && throttle < 0.01);
      if (back) drive = -brake * (mass * KART.accel * 0.6 * Math.max(0, 1 + v / KART.reverseMax) + turning);
      // 坂：上りで遅く、下りで速くなる。止まっていて、踏んでいないあいだは、ずり落ちない
      const slope = Math.asin((SLOPE_GRAVITY / 9.8) * Math.sin(state.pitch));
      const holding = Math.abs(v) < 0.3 && throttle < 0.01 && (brake > 0.01 || handbrake > 0.01 || Math.abs(v) < 0.05);

      const going = Math.hypot(dyn.state.vx, dyn.state.vy);
      const beta = going > 2.5 && !state.backing ? THREE.MathUtils.clamp(Math.atan2(dyn.state.vy, dyn.state.vx), -0.8, 0.8) : 0;
      // 切り始めをよく効かせる（自動運転は、欲しい角度をそのまま渡してくるので曲げない）
      const bend = kind === 'ai' ? state.steer : Math.sign(state.steer) * Math.abs(state.steer) ** CARS.kart.steer.curve;
      angle = bend * (kind === 'ai' ? aiLimit : wheel ? wheelLimit : steerLimit)(Math.abs(v));
      // 後ろが流れたら、流れた向きへ少し当てる（キー・スティック・VR の手では間に合わないので）。
      // ハンドブレーキで流しているときは、じゃまをしない
      const help = 1 - Math.min(1, handbrake * 2);
      angle += Math.max(0, Math.abs(beta) - 0.12) * Math.sign(beta) * (wheel ? 0.25 : 0.7) * help;
      angle = THREE.MathUtils.clamp(angle, -0.55, 0.55);
      dyn.step(dt, {
        delta: angle, drive, brake: back ? 0 : brake, handbrake,
        engineBrake: throttle < 0.01 && !back ? mass * KART.coast * 0.5 : 0,
        grip: surface.grip, rolling: surface.rolling, slope: holding ? 0 : slope,
        assist: 0.05 + (wheel ? CARS.kart.assistWheel : CARS.kart.assist) * help, reverse: state.backing,
        // カートに電子制御は無い。キーやトリガーは踏みかげんを変えにくいので、ロックしきる前に少しゆるめる
        tc: 0, abs: wheel ? 0.5 : 0.7,
      });
      // 止まりかけでもアクセルを踏んでいれば、少しは向きを変えられる（壁に正面から当たって
      // 止まると、止まったままではハンドルを切っても向きが変わらず、抜け出せなかった）
      const stuck = Math.max(0, Math.max(throttle * 0.9, brake * 0.6) - going);
      const pivot = (stuck * Math.tan(angle) * (state.backing ? -1 : 1) * dt) / KART.wheelBase;

      // 動いた量は重心のもの。原点（後輪の車軸）に直す
      const { dx, dy, dyaw } = dyn.state;
      const b = CARS.kart.b;
      const ox = dx - b * (Math.cos(dyaw) - 1);
      const oy = dy - b * Math.sin(dyaw);
      const from = { x: group.position.x, z: group.position.z };
      let nx = from.x + sinY * ox + cosY * oy;
      let nz = from.z + cosY * ox - sinY * oy;
      state.yaw += dyaw + pivot;
      v = dyn.state.vx;
      state.hit = 0;
      if (clamp) {
        const c = clamp(nx, nz, from);
        // 壁に当たった：壁へ向かう速さを失う。斜めに当たれば、壁に沿って滑る（こすったぶんだけ遅くなる）
        const px = c.x - nx;
        const pz = c.z - nz;
        const push = Math.hypot(px, pz);
        if (push > 1e-4) {
          const sy = Math.sin(state.yaw);
          const cy = Math.cos(state.yaw);
          let wx = sy * v + cy * dyn.state.vy;
          let wz = cy * v - sy * dyn.state.vy;
          const into = -(wx * px + wz * pz) / push;
          if (into > 0) {
            state.hit = into;
            wx += (px / push) * into;
            wz += (pz / push) * into;
            const rub = Math.max(0.5, 1 - into * 0.06);
            v = (wx * sy + wz * cy) * rub;
            dyn.state.vy = (wx * cy - wz * sy) * rub;
            dyn.state.r *= 0.5;
          }
        }
        nx = c.x;
        nz = c.z;
      }
      state.speed = dyn.state.vx = v;
      // 進む向き（滑っていると、車の向きとずれる）。追いかける視点はこちらを向く
      const slip = !state.backing && Math.hypot(v, dyn.state.vy) > 1.5 ? -Math.atan2(dyn.state.vy, v) : 0;
      state.slip = slip;
      state.sliding = Math.abs(slip) > 0.2;
      state.travelYaw = state.yaw - slip;
      group.position.x = nx;
      group.position.z = nz;
      WHEEL_OF.forEach((k, i) => { spins[i] += dyn.state.wheels[k].omega * dt; });
      pose();
    },
    /** 座った目の位置（ワールド） */
    eye(out = new THREE.Vector3()) {
      return group.localToWorld(out.set(0, KART.eyeHeight, KART.seatZ));
    },
    /** 乗り降りするときに立つ所（左の横、ワールド） */
    side(out = new THREE.Vector3()) {
      return group.localToWorld(out.set(1.1, 0, KART.seatZ));
    },
    get speed() { return state.speed; },
    /** 当たりの箱（carcrash.js）。中心は、原点（後輪の車軸）から前へ BOX_AT。向きの変わる速さのぶん、中心の速さは重心と少し違う */
    crashBody() {
      const sin = Math.sin(state.yaw);
      const cos = Math.cos(state.yaw);
      const vy = dyn.state.vy + dyn.state.r * (BOX_AT - CARS.kart.b);
      return { ...CRASH_BOX, x: group.position.x + sin * BOX_AT, z: group.position.z + cos * BOX_AT, yaw: state.yaw,
        vx: sin * state.speed + cos * vy, vz: cos * state.speed - sin * vy, r: dyn.state.r };
    },
    /** ほかのカートに当たった：箱の中心の速さ vx・vz（ワールド）と、向きの変わる速さ r を入れ直す。shock は近づいていた速さ（m/s） */
    takeHit({ vx, vz, r }, shock) {
      const sin = Math.sin(state.yaw);
      const cos = Math.cos(state.yaw);
      const turned = r - dyn.state.r;
      const v = vx * sin + vz * cos;
      state.speed = dyn.state.vx = state.backing ? v : Math.max(0, v);
      dyn.state.r = THREE.MathUtils.clamp(r, -2.5, 2.5);   // 一度に回りきらないように
      dyn.state.vy = vx * cos - vz * sin - dyn.state.r * (BOX_AT - CARS.kart.b);
      // 遅い乗り物なので、衝撃は強めに伝える（kartdrive.js は車の速さに合わせてある）
      if (shock * 2 > (hit?.shock ?? 0)) hit = { shock: shock * 2, side: Math.sign(turned) || 1 };
    },
    /** 前に読んでからあとに受けた衝撃（無ければ null）。kartdrive.js が、ハンドルとパッドの振れに使う */
    readHit() { const h = hit; hit = null; return h; },
  };
}

/** スタートの枠 slot（0 = 前、1 = 後ろ）の位置と向き */
export function gridSlot(slot) {
  const back = slot === 0 ? 2.2 : 3.8;
  const side = slot === 0 ? -0.8 : 0.8;
  const u = KART_TRACK.startAt - back / TRACK_LENGTH;
  const p = trackPoint(u);
  const t = trackTangent(u);
  // 枠の線（前端）より少し後ろに、後輪の車軸を置く
  return {
    x: p.x - t.z * side - t.x * (KART.wheelBase * 0.6),
    z: p.z + t.x * side - t.z * (KART.wheelBase * 0.6),
    yaw: Math.atan2(t.x, t.z),
  };
}
