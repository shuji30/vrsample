import * as THREE from 'three';
import { BIKE_TRACK, nearestOnBikeTrack } from './biketrack.js';
import { createBikeDynamics } from './bikedynamics.js';
import { dressCraft } from './craftmodel.js';
import { mergeShadows } from './merge.js';

/**
 * ポケバイ（小さなバイク）。カート（kart.js）と同じ窓口（group / body / state / steering /
 * place / update / eye / side / speed）にして、kartdrive.js の乗り降り・入力・視点をそのまま使う。
 *
 * 走りの計算は bikedynamics.js：ハンドルを入れると車体が傾き、傾いた深さで曲がる（最大 38°）。
 * 倒したまま強くブレーキをかけると外へふくらみ、サイドブレーキではお尻が流れる。エンジンの力と最高速は、ここ（BIKE）。
 * 乗っている人の目もいっしょに傾くが、VR ではリグは傾けない（酔いやすいので、目の位置だけ動く）。
 *
 * バックは歩くくらい（ブレーキを踏み続けて止まってから）。
 */
export const BIKE = {
  length: 0.92,
  wheelBase: 0.655,     // 見た目の前輪と後輪の間（曲がり方は bikedynamics.js の値）
  wheelRadius: 0.13,
  eyeHeight: 0.95,
  seatZ: -0.05,
  maxSpeed: 7.0,
  grassMaxSpeed: 2.5,
  reverseMax: 1.0,
  accel: 3.2,

  coast: 0.8,
  grassDrag: 3.5,
  /** ハンドルを入れる速さ（1/s。ハンコンはほぼ直結） */
  steerRate: 6,
};

export function createBike({ color = 0xf2a31b, name = 'bike' } = {}) {
  const group = new THREE.Group();
  group.name = name;
  // 傾け（ロール）用に 1 段はさむ。group は向き（ヨー）だけ、lean を傾ける
  const lean = new THREE.Group();
  group.add(lean);
  const body = new THREE.Group();   // 乗るときにつかめる所
  lean.add(body);

  const paint = new THREE.MeshPhysicalMaterial({ color, roughness: 0.35, metalness: 0.1, clearcoat: 0.8, clearcoatRoughness: 0.25 });
  const dark = new THREE.MeshStandardMaterial({ color: 0x23252a, roughness: 0.7, metalness: 0.3 });
  const metal = new THREE.MeshStandardMaterial({ color: 0xb8bcc2, roughness: 0.35, metalness: 0.9 });
  const rubber = new THREE.MeshStandardMaterial({ color: 0x151618, roughness: 0.9 });
  const add = (mesh, parent = body) => { mesh.castShadow = true; mesh.receiveShadow = true; parent.add(mesh); return mesh; };

  // フレーム・タンク・シート・前のカウル・テールカウル
  const frame = add(new THREE.Mesh(new THREE.BoxGeometry(0.12, 0.08, 0.5), metal));
  frame.position.set(0, 0.2, 0.24);
  const tank = add(new THREE.Mesh(new THREE.BoxGeometry(0.17, 0.11, 0.22), paint));
  tank.position.set(0, 0.4, 0.36);
  const seat = add(new THREE.Mesh(new THREE.BoxGeometry(0.18, 0.06, 0.3), dark));
  seat.position.set(0, 0.35, 0.12);
  const tail = add(new THREE.Mesh(new THREE.BoxGeometry(0.18, 0.12, 0.2), paint));
  tail.position.set(0, 0.36, -0.06);
  tail.rotation.x = -0.25;
  const cowl = add(new THREE.Mesh(new THREE.BoxGeometry(0.26, 0.26, 0.2), paint));
  cowl.position.set(0, 0.36, 0.56);
  cowl.rotation.x = -0.45;
  const screen = add(new THREE.Mesh(new THREE.BoxGeometry(0.22, 0.12, 0.02), new THREE.MeshStandardMaterial({ color: 0x9fd0ff, roughness: 0.1, metalness: 0.2, transparent: true, opacity: 0.55 })));
  screen.position.set(0, 0.52, 0.6);
  screen.rotation.x = -0.6;
  const engine = add(new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.14, 0.2), dark));
  engine.position.set(0, 0.16, 0.28);
  // ステップ（足を載せる所）
  for (const side of [-1, 1]) {
    const peg = add(new THREE.Mesh(new THREE.CylinderGeometry(0.015, 0.015, 0.12, 6), metal));
    peg.rotation.z = Math.PI / 2;
    peg.position.set(side * 0.12, 0.14, 0.16);
  }

  // ハンドル（フォークの上。steering を回すと前輪も切れる）
  const steering = new THREE.Group();
  steering.position.set(0, 0.5, 0.485);
  body.add(steering);
  const bar = add(new THREE.Mesh(new THREE.CylinderGeometry(0.014, 0.014, 0.46, 8), metal), steering);
  bar.rotation.z = Math.PI / 2;
  for (const side of [-1, 1]) {
    const grip = add(new THREE.Mesh(new THREE.CylinderGeometry(0.02, 0.02, 0.1, 8), rubber), steering);
    grip.rotation.z = Math.PI / 2;
    grip.position.x = side * 0.2;
  }
  const fork = add(new THREE.Mesh(new THREE.CylinderGeometry(0.016, 0.016, 0.42, 8), metal), steering);
  fork.position.set(0, -0.2, 0.08);
  fork.rotation.x = 0.35;

  // 車輪
  const tire = new THREE.CylinderGeometry(BIKE.wheelRadius, BIKE.wheelRadius, 0.08, 18);
  tire.rotateZ(Math.PI / 2);
  const wheels = [];
  for (const [z, front] of [[BIKE.wheelBase, true], [0, false]]) {
    const knuckle = new THREE.Group();
    knuckle.position.set(0, BIKE.wheelRadius, z);
    lean.add(knuckle);
    const w = add(new THREE.Mesh(tire, rubber), knuckle);
    const hub = add(new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.05, 0.09, 10).rotateZ(Math.PI / 2), metal), knuckle);
    wheels.push({ knuckle, wheel: w, hub, front });
  }

  // 見た目は models/bike.glb（blender/craft/build_bike.py）。読めるまで・読めないときは、上の模型のまま。
  // 前のフォークと前輪は、傾いた軸（ハンドルの根もと → 前輪の中心）のまわりに切れる。前輪の中心は動かない
  const front = new THREE.Group();
  front.position.copy(steering.position);
  lean.add(front);
  const rake = new THREE.Vector3(0, steering.position.y - BIKE.wheelRadius, steering.position.z - BIKE.wheelBase).normalize();
  dressCraft('./models/bike.glb', {
    shell: [lean],
    parts: { Body: body, Steer: steering, Fork: front, Wheel_R: wheels[1].knuckle },
    colors: { Paint: color },
    after: (part) => {
      const wheel = part('Wheel_F');
      wheel.position.sub(front.position);
      front.add(wheel);
      mergeShadows(wheel, { key: 'bike:Wheel_F' });
      wheels[0].wheel = wheels[0].hub = wheel;
      wheels[1].wheel = wheels[1].hub = wheels[1].knuckle.getObjectByName('Wheel_R');
    },
  });

  const state = {
    speed: 0, steer: 0, yaw: 0, lean: 0, onGrass: false, trackIndex: -1, u: 0, lateral: 0,
    brakeHeld: 0, hit: 0, travelYaw: 0, slip: 0, pitch: 0, roll: 0, boost: 1,
    perf: { top: 1, accel: 1, grip: 1 },
  };
  let spin = 0;
  let rearSpin = 0;
  const dyn = createBikeDynamics();

  function pose() {
    group.rotation.set(0, state.yaw, 0);
    // 内側へ傾ける。ローカル +X は左（カートと同じ。yaw が増えると +X の側へ曲がる）なので、
    // 左へ曲がる（lean > 0）ときは +Z まわりに負へ回して +X（左）を下げる
    lean.rotation.z = -state.lean;
    const angle = dyn.state.front;
    steering.rotation.y = angle;
    front.quaternion.setFromAxisAngle(rake, angle);
    // ブレーキで前が沈み、加速で少し上がる
    body.rotation.x = THREE.MathUtils.clamp(-dyn.state.ax * 0.006, -0.03, 0.045);
    for (const w of wheels) {
      if (w.front) w.knuckle.rotation.y = angle;
      w.wheel.rotation.x = w.front ? spin : rearSpin;
      w.hub.rotation.x = w.wheel.rotation.x;
    }
  }

  return {
    group,
    body,
    state,
    steering,
    kind: 'bike',
    place(x, z, yaw) {
      group.position.set(x, 0, z);
      state.yaw = yaw;
      state.travelYaw = yaw;
      state.speed = 0;
      state.steer = 0;
      state.lean = 0;
      state.slip = 0;
      dyn.reset();
      state.trackIndex = -1;
      pose();
    },
    update(dt, { throttle = 0, brake = 0, steer = 0, handbrake = 0, kind = 'keys' }, clamp = null) {
      const ds = steer - state.steer;
      state.steer += Math.sign(ds) * Math.min(Math.abs(ds), (kind === 'wheel' ? 14 : BIKE.steerRate) * dt);

      const near = nearestOnBikeTrack(group.position.x, group.position.z, state.trackIndex);
      state.trackIndex = near.index;
      state.u = near.u;
      state.lateral = near.lateral;
      state.onGrass = Math.abs(near.lateral) > BIKE_TRACK.width / 2 + BIKE_TRACK.curb;

      // エンジン：速さが上限に近いほど伸びなくなる。止まってからもブレーキを踏み続けると（0.4 秒）、歩くくらいでバック
      const top = state.onGrass ? BIKE.grassMaxSpeed : BIKE.maxSpeed;
      const v = state.speed;
      if (brake > 0.01 && v <= 0.2) state.brakeHeld += dt;
      else if (brake <= 0.01) state.brakeHeld = 0;
      const back = brake > 0.01 && v <= 0.05 && (state.brakeHeld > 0.4 || v < -0.05);
      let drive = 0;
      if (back) drive = -BIKE.accel * 0.4 * brake * Math.max(0, 1 + v / BIKE.reverseMax);
      else if (throttle > 0.01) drive = BIKE.accel * throttle * Math.max(0, 1 - v / top);
      const drag = (state.onGrass ? BIKE.grassDrag : BIKE.coast) + (v > top ? 4 : 0);
      // 踏んでいるあいだ（速さの上限まで）は、転がりの抵抗を数えない
      const pushing = back || (throttle > 0.01 && v <= top);
      dyn.state.v = v;
      dyn.step(dt, {
        steer: state.steer, drive, brake: back ? 0 : brake, handbrake, grass: state.onGrass,
        drag: pushing ? 0 : drag, creep: Math.max(throttle * 0.8, brake * 0.5),
      });
      const d = dyn.state;
      state.speed = d.v;
      state.lean = d.lean;
      state.slip = d.slide;
      // 進む向きと、車の向き（お尻が流れているぶん、内側を向く）
      const before = state.travelYaw;
      state.travelYaw += d.course;
      state.yaw = state.travelYaw + d.slide;

      const from = { x: group.position.x, z: group.position.z };
      const along = before + d.course / 2;
      let nx = from.x + Math.sin(along) * d.dist;
      let nz = from.z + Math.cos(along) * d.dist;
      state.hit = 0;
      if (clamp) {
        const c = clamp(nx, nz, from);
        const px = c.x - nx;
        const pz = c.z - nz;
        const push = Math.hypot(px, pz);
        if (push > 1e-4) {
          const facing = Math.abs(Math.sin(state.travelYaw) * px + Math.cos(state.travelYaw) * pz) / push;
          state.hit = Math.abs(state.speed) * facing;
          state.speed *= 1 - 0.75 * facing;
        }
        nx = c.x;
        nz = c.z;
      }
      group.position.x = nx;
      group.position.z = nz;
      spin += d.dist / BIKE.wheelRadius;
      // サイドブレーキで、後輪は止まる
      rearSpin += (d.dist / BIKE.wheelRadius) * (1 - Math.min(1, handbrake * 1.5));
      pose();
    },
    /** 動きの中身（検証用。bikedynamics.js） */
    dynamics: dyn.state,
    /** タイヤの鳴き（kartdrive.js） */
    squeal: () => dyn.squeal(state.onGrass),
    /**
     * ハンドルを戻そうとする力（左へが +）。速いほど重く、外へふくらむと抜けて軽くなる。
     * 傾きではなくハンドルの位置から作る（傾きは遅れてついてくるので、そこから作るとハンドルの揺れを育てる）
     */
    get steerTorque() {
      const d = dyn.state;
      const moving = THREE.MathUtils.smoothstep(Math.abs(d.v), 0.5, 4);
      return -Math.tanh(state.steer * 1.3) * (0.2 + 0.5 * moving) * (1 - 0.6 * d.wide) * (1 + THREE.MathUtils.clamp(-d.ax * 0.03, 0, 0.2));
    },
    /** 乗っている人の目の位置（ワールド）。傾くといっしょに動く */
    eye(out = new THREE.Vector3()) {
      lean.updateMatrixWorld(true);
      return lean.localToWorld(out.set(0, BIKE.eyeHeight, BIKE.seatZ + 0.1));
    },
    /** 乗り降りする所（左） */
    side(out = new THREE.Vector3()) {
      group.updateMatrixWorld(true);
      return group.localToWorld(out.set(0.9, 0, BIKE.seatZ + 0.2));
    },
    /**
     * VR：両手（バイクのローカル）でハンドルバーを握っているとき、手を結ぶ線の向きから
     * ハンドルの切れ具合（-1 右 〜 1 左）を出す。バーの近くに両手が無ければ null
     */
    steerFromHands(a, b) {
      const cx = 0;
      const cy = steering.position.y;
      const cz = steering.position.z;
      const near = (p) => Math.hypot(p.x - cx, p.y - cy, p.z - cz) < 0.4;
      if (!near(a) || !near(b)) return null;
      const [l, r] = a.x > b.x ? [a, b] : [b, a];
      // 左手が前へ出る（右手が手前へ引かれる）と右へ切る
      const angle = Math.atan2(l.z - r.z, l.x - r.x);
      return { steer: THREE.MathUtils.clamp(-angle / 0.5, -1, 1), angle: THREE.MathUtils.radToDeg(-angle) };
    },
    get speed() { return state.speed; },
  };
}
