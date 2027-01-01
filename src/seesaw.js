import * as THREE from 'three';
import { playMaterials, dressPlay, footing } from './playground.js';
import { roundedBox } from './shapes.js';
import { dressCraft } from './craftmodel.js';

/**
 * シーソー。庭の左の芝生（ポケバイのコースの手前）に置く。プレイヤーは片方の席に乗り、
 * もう片方に女の子が座る（seesawgame.js）。
 *
 * カートやポケバイと同じ乗り物の窓口（group / body / state / steering / place / update /
 * eye / side / speed）にして、kartdrive.js の乗り降り・VR の目線合わせ・視点をそのまま使う。
 *   乗る：席に向けてトリガー（VR）、近くで E（PC）　降りる：左グリップ 0.5 秒、E
 *   ける：自分の側が下にあるとき、アクセル（W / ↑、RT、VR の右トリガー）
 *
 * 動き：板の角度 angle（プレイヤーの側が上がると +）。けると勢い（角速度）が付き、
 * 少しずつ弱まりながら反対の端まで行って、地面に着く（ゴトン）。女の子は、自分の側が
 * 下りると少し待ってからけり返す（kickFromGirl）。
 *
 * 高さ：支点 0.62m、支点から席まで 1.2m、端は地面の 0.12m 上まで下がる。女の子はソファと
 * 同じふつうの座り方で座るので、いちばん下で足がちょうど地面に届く高さにしてある
 * （もっと低いと足が地面にめり込み、高いと足が浮いたままになる）。
 */
export const SEESAW = {
  pivotHeight: 0.62,
  halfLength: 1.3,
  seatAt: 1.2,
  seatTop: 0.14,       // 板の上面から席の上面まで
  endClearance: 0.12,  // いちばん下がったときの、端の下面の地面からの高さ
  kick: 1.35,          // けったときの角速度（rad/s）
  damping: 0.8,
};
/** 取っ手（席の中心から支点の側へ forward、板の中心から横へ side、板の上面から height。tilt：棒を支点の側へ傾ける角度）。
 * まっすぐ立てると、女の子の側が下がったとき棒が体のほうへ倒れ、肘が後ろへ突き出して手首が 70 度折れていた */
const HANDLE = { forward: 0.1, side: 0.2, height: 0.42, grip: 0.14, tilt: 0.3 };
const MAX_ANGLE = Math.asin((SEESAW.pivotHeight - SEESAW.endClearance - 0.05) / SEESAW.halfLength);

export function createSeesaw(tex, { x = -9.6, z = -9.4, yaw = Math.PI / 2, color = 0xe8573a } = {}) {
  const group = new THREE.Group();
  group.name = 'seesaw';
  group.position.set(x, 0, z);
  // ローカルの +X が板の向き。+X の端がプレイヤー、-X の端が女の子
  group.rotation.y = yaw - Math.PI / 2;

  const play = playMaterials(tex);
  const paint = play.paint(color);
  const seatPaint = play.paint(0x2f66b8);
  const metal = play.steel;
  const add = (mesh, parent) => { mesh.castShadow = true; mesh.receiveShadow = true; parent.add(mesh); return mesh; };

  // 支点の台
  for (const side of [-1, 1]) {
    const leg = add(new THREE.Mesh(roundedBox(0.08, SEESAW.pivotHeight + 0.1, 0.08, 0.01), metal), group);
    leg.position.set(0, (SEESAW.pivotHeight + 0.1) / 2 - 0.05, side * 0.2);
    leg.rotation.x = side * 0.18;
    group.add(footing(tex, 0, side * (0.2 - 0.06), 0.11));
  }
  const axle = add(new THREE.Mesh(new THREE.CylinderGeometry(0.04, 0.04, 0.48, 12), metal), group);
  axle.rotation.x = Math.PI / 2;
  axle.position.y = SEESAW.pivotHeight;

  // 板（支点で回る）
  const beam = new THREE.Group();
  beam.position.y = SEESAW.pivotHeight;
  group.add(beam);
  const plank = add(new THREE.Mesh(roundedBox(SEESAW.halfLength * 2, 0.07, 0.22, 0.014), paint), beam);
  plank.position.y = 0.045;
  // 席と取っ手（両端）。body（乗るときにつかめる所）はプレイヤーの側の席
  const body = new THREE.Group();
  beam.add(body);
  const handles = [];
  // 取っ手は席の両脇に立つ握り棒（上の端に縦のグリップ）。以前の T 字（席の前の真ん中）は、
  // 膝をそろえて前へ出した女の子の脚に当たり、女の子の側が上がると腕が届かなかった
  // （肩から 0.63m。腕は手のひらまで 0.45m）。脇なら脚に当たらず、板のどの角度でも届く
  const gripMat = new THREE.MeshStandardMaterial({ color: 0x1a1b1d, roughness: 0.8 });
  for (const end of [1, -1]) {
    // 前（支点の側）は短く。席の中心から 0.18m 前まであると、女の子の側が下りて板が前上がりになったとき、前の角がスカートを突き抜けた
    const seat = add(new THREE.Mesh(roundedBox(0.28, 0.07, 0.3, 0.022), seatPaint), end > 0 ? body : beam);
    seat.position.set(end * (SEESAW.seatAt + 0.04), 0.08 + 0.035, 0);
    const handle = new THREE.Group();
    handle.position.set(end * (SEESAW.seatAt - HANDLE.forward), 0.08, 0);
    (end > 0 ? body : beam).add(handle);
    const rods = new THREE.Group();      // 傾けた棒とグリップ
    rods.rotation.z = end * HANDLE.tilt;
    handle.add(rods);
    for (const zs of [-1, 1]) {
      const z = zs * HANDLE.side;
      const bracket = add(new THREE.Mesh(new THREE.BoxGeometry(0.05, 0.03, HANDLE.side - 0.09), metal), handle);
      bracket.position.set(0, -0.03, zs * (0.11 + (HANDLE.side - 0.11) / 2));
      const post = add(new THREE.Mesh(new THREE.CylinderGeometry(0.018, 0.018, HANDLE.height + 0.03, 8), metal), rods);
      post.position.set(0, (HANDLE.height - 0.03) / 2, z);
      // グリップ（ゴム）は棒の上の端にかぶせる。前向きに寝かせると、前へ出した前腕と直角になり、握る手首が 114 度折れていた
      const grip = add(new THREE.Mesh(new THREE.CapsuleGeometry(0.021, HANDLE.grip, 4, 12), gripMat), rods);
      grip.position.set(0, HANDLE.height - HANDLE.grip / 2, z);
    }
    handles.push(handle);
    // 端の下のゴム（地面に着くところ）
    const bumper = add(new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.06, 0.05, 12), new THREE.MeshStandardMaterial({ color: 0x1a1b1d, roughness: 0.9 })), beam);
    bumper.position.set(end * (SEESAW.halfLength - 0.1), -0.035, 0);
  }
  dressPlay(group);
  // 見た目は models/seesaw.glb（blender/craft/build_seesaw.py）。読めるまで・読めないときは、上の模型のまま
  dressCraft('./models/seesaw.glb', { shell: [group], parts: { Body: group, Beam: beam } });

  const state = {
    angle: -MAX_ANGLE,   // はじめはプレイヤーの側が下
    omega: 0,
    // 乗り物の窓口（kartdrive.js が読む）
    speed: 0, yaw: yaw + Math.PI, travelYaw: yaw + Math.PI, steer: 0, onGrass: false, lateral: 0, u: 0,
    landed: 0,           // 端が地面に着いた（+1 プレイヤーの側、-1 女の子の側）。着いたフレームだけ
    girlDownFor: 0,
  };
  let kickHeld = false;
  let girlSeated = false;

  function pose() {
    beam.rotation.z = state.angle;
    beam.updateMatrixWorld(true);
  }
  pose();

  const tmp = new THREE.Vector3();
  return {
    group,
    body,
    state,
    steering: handles[0],
    kind: 'seesaw',
    silent: true,
    /** 地面に固定。place は何もしない（乗り物の窓口をそろえるため） */
    place() {},
    update(dt, { throttle = 0 } = {}) {
      state.landed = 0;
      const atPlayerDown = state.angle <= -MAX_ANGLE + 1e-3;
      const atGirlDown = state.angle >= MAX_ANGLE - 1e-3;
      // プレイヤーがける（アクセルを踏んだ瞬間）
      const kick = throttle > 0.5;
      if (kick && !kickHeld && atPlayerDown) state.omega = SEESAW.kick;
      kickHeld = kick;
      // 女の子がける：自分の側が下りて 0.35 秒たったら
      state.girlDownFor = atGirlDown ? state.girlDownFor + dt : 0;
      if (girlSeated && state.girlDownFor > 0.35) state.omega = -SEESAW.kick;
      // 女の子が乗っていないときは、重いプレイヤーの側へゆっくり下がる
      const bias = girlSeated ? 0 : -1.2;
      state.omega += (bias - SEESAW.damping * state.omega) * dt;
      state.angle += state.omega * dt;
      if (state.angle > MAX_ANGLE) { state.angle = MAX_ANGLE; if (state.omega > 0.05) state.landed = -1; state.omega = 0; }
      if (state.angle < -MAX_ANGLE) { state.angle = -MAX_ANGLE; if (state.omega < -0.05) state.landed = 1; state.omega = 0; }
      state.speed = state.omega;
      pose();
    },
    /** プレイヤーの目の位置（席の上に座った高さ）。向きは支点のほう */
    eye(out = new THREE.Vector3()) {
      return beam.localToWorld(out.set(SEESAW.seatAt + 0.02, 0.08 + SEESAW.seatTop + 0.72, 0));
    },
    /** 乗り降りする所（プレイヤーの席の横） */
    side(out = new THREE.Vector3()) {
      group.updateMatrixWorld(true);
      return group.localToWorld(out.set(SEESAW.seatAt + 0.1, 0, 0.75));
    },
    /** 女の子の席の上面（ワールド）と、座ったときに向く向き（yaw） */
    girlSeat(out = new THREE.Vector3()) {
      return beam.localToWorld(out.set(-SEESAW.seatAt, 0.08 + 0.07, 0));
    },
    girlYaw() { return yaw; },
    /** 女の子の取っ手の握る所（side = 1 / -1 で、板の両脇のどちらか。グリップの真ん中） */
    girlHandle(side, out = new THREE.Vector3()) {
      handles[1].updateMatrixWorld(true);
      const up = HANDLE.height - HANDLE.grip / 2;
      return handles[1].localToWorld(out.set(up * Math.sin(HANDLE.tilt), up * Math.cos(HANDLE.tilt), side * HANDLE.side));
    },
    /** 女の子の取っ手（グリップ）の向き（ワールド、上向き）。握る手の親指の側 */
    girlHandleAxis(out = new THREE.Vector3()) {
      beam.updateMatrixWorld(true);
      return out.set(Math.sin(HANDLE.tilt), Math.cos(HANDLE.tilt), 0).transformDirection(beam.matrixWorld);
    },
    /** 女の子がまたぐ板（スカートを乗せる。clothboard.js）：ワールド行列（+X が女の子の前）と、上面の高さ・幅の半分・布を上げ始める位置（席の前の縁の手前） */
    board: { matrix: beam.matrixWorld, top: 0.08, half: 0.11, from: -SEESAW.seatAt + 0.04 },
    /** 女の子の乗り降りする所 */
    girlSide(out = new THREE.Vector3()) {
      group.updateMatrixWorld(true);
      return group.localToWorld(out.set(-SEESAW.seatAt - 0.1, 0, -0.75));
    },
    set girlSeated(v) { girlSeated = Boolean(v); },
    get girlSeated() { return girlSeated; },
    get maxAngle() { return MAX_ANGLE; },
    get speed() { return state.omega; },
  };
}
