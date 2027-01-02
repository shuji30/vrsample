import * as THREE from 'three';
import { SEA_LEVEL } from './hill.js';
import { DIVE_STAND } from './diving.js';
import { measureTorso, createHairGuard } from './divebody.js';
import { createDiveGear } from './divegear.js';
import { createDiveSuit, loadDiveSuit } from './divesuit.js';

/**
 * スキューバダイビングの女の子：プレイヤーが潜ると、いっしょに潜る（画面が暗くなるあいだに、道具をつけて水の中へ）。
 *
 * - 道具（divegear.js）：タンクと背中の装備、マスク、レギュレーター、フィン。潜っているあいだだけ付ける。服はウェットスーツに着替える（divesuit.js）。後ろ髪は背中の外へ出す（divebody.js）
 * - 泳ぐ：うつ伏せのばた足（character.setSwim）。プレイヤーの右前（前 1.8m・右 1.4m・少し下）へ寄る。
 *   ときどき（10〜16 秒ごと）近くの根（サンゴの山）へ泳いでいって、しばらく眺めてから戻る
 * - 見る：ふだんはプレイヤー、根へ行ったらサンゴ、近くに魚がいれば魚
 * - 泡：3.5〜4.5 秒ごとに口から
 * - 声：水の中では「（ぶくぶく）…」とつぶやく（クマノミのイソギンチャクの近くでは 1 回だけ「クマノミだ！」）
 * - 上がる：プレイヤーが浜へ戻ると、道具を外して受付の前（浜）に立つ
 */
export function createDiveGame({ character, diving, reef, fish = null, voice = null, playerHead = null }) {
  const body = character.body;
  let state = 'off';           // off / dive
  let playerRiding = false;
  let onFinish = null;
  const driver = { get state() { return `dive:${state}`; } };
  const tmp = new THREE.Vector3();
  const target = new THREE.Vector3();
  const swimPos = new THREE.Vector3();    // 腰の位置
  const vel = new THREE.Vector3();
  const gaze = new THREE.Object3D();
  const head = new THREE.Vector3();
  let phase = 0;
  let bubbleIn = 2;
  let visitIn = 12;
  let visit = null;           // 見に行く根 { x, y, z, until }
  let talkIn = 8;
  let saidClown = false;
  let gear = null;
  let night = false;          // 夜：マスクにヘッドライト
  const lamp = { pos: new THREE.Vector3(), dir: new THREE.Vector3() };

  // --- 道具 ------------------------------------------------------------------------
  /**
   * 頭と髪の外側の形。頭の骨から高さ y の水平な切り口で、向きごとの半径を返す関数を作る（元の姿勢の頂点から測る）。
   * ポニーテールや広がった髪は、OUTER で切る（ベルトはその内側を通る）
   */
  function headOutline(y) {
    const N = 36;
    const OUTER = 0.112;
    const reach = new Array(N).fill(0);
    const rawHead = character.vrm.humanoid.getRawBoneNode('head');
    const skins = [];
    character.vrm.scene.traverse((o) => { if (o.isSkinnedMesh && o.visible) skins.push(o); });
    const owner = skins.find((m) => m.skeleton.bones.includes(rawHead));
    if (owner) {
      const at = new THREE.Vector3().setFromMatrixPosition(owner.skeleton.boneInverses[owner.skeleton.bones.indexOf(rawHead)].clone().invert());
      const v = [new THREE.Vector3(), new THREE.Vector3(), new THREE.Vector3()];
      const cut = [new THREE.Vector3(), new THREE.Vector3()];
      const p = new THREE.Vector3();
      for (const mesh of skins) {
        const pos = mesh.geometry.attributes.position;
        const index = mesh.geometry.index;
        const count = index ? index.count : pos.count;
        for (let i = 0; i + 2 < count; i += 3) {
          for (let k = 0; k < 3; k++) v[k].fromBufferAttribute(pos, index ? index.getX(i + k) : i + k).applyMatrix4(mesh.bindMatrix).sub(at);
          let n = 0;
          for (let k = 0; k < 3 && n < 2; k++) {
            const a = v[k];
            const b = v[(k + 1) % 3];
            if ((a.y < y) !== (b.y < y)) cut[n++].lerpVectors(a, b, (y - a.y) / (b.y - a.y));
          }
          if (n < 2) continue;
          for (let s = 0; s <= 4; s++) {
            p.lerpVectors(cut[0], cut[1], s / 4);
            const r = Math.hypot(p.x, p.z);
            if (r > 0.3) continue;       // 腕など
            const slot = Math.round(((Math.atan2(p.x, p.z) / (Math.PI * 2) + 1) % 1) * N) % N;
            reach[slot] = Math.max(reach[slot], Math.min(OUTER, r));
          }
        }
      }
    }
    // 測れなかった向きは、となりの値で埋める（後頭部まで 4.5cm しかない子もいるので、小さい値は捨てない）
    for (let pass = 0; pass < N && reach.includes(0) && reach.some(Boolean); pass++) for (let i = 0; i < N; i++) reach[i] ||= Math.max(reach[(i + N - 1) % N], reach[(i + 1) % N]);
    for (let i = 0; i < N; i++) reach[i] ||= 0.095;
    // ベルトは張っているので、細いへこみには沿わない（両どなりの平均より内へは入らない）
    const taut = reach.map((r, i) => Math.max(r, (reach[(i + N - 1) % N] + reach[(i + 1) % N]) / 2));
    return (angle) => {
      const f = ((angle / (Math.PI * 2) + 1) % 1) * N;
      const i = Math.floor(f);
      return THREE.MathUtils.lerp(taut[i % N], taut[(i + 1) % N], f - i);
    };
  }
  loadDiveSuit();
  let worn = null;      // 測った体の形と髪（モデルが変わったら測り直す）
  function makeGear() {
    const vrm = character.vrm;
    if (!vrm?.humanoid) return null;
    if (worn?.vrm !== vrm || !worn.suit.ready) {
      const suit = createDiveSuit(vrm);
      suit.on(true);      // 体の形は、スーツで測る
      const torso = measureTorso(vrm);
      worn = { vrm, torso, suit, hair: torso && createHairGuard(vrm, torso) };
    }
    if (!worn.torso) return null;
    worn.suit.on(true);
    worn.hair.on(true);
    return createDiveGear({ vrm, torso: worn.torso, headOutline });
  }
  function removeGear() {
    gear?.remove();
    gear = null;
    worn?.hair?.on(false);
    worn?.suit.on(false);
  }

  /** プレイヤーの右前（水の中の、女の子の腰の行き先） */
  function besidePlayer(out) {
    const p = diving.position;
    const y = diving.state.yaw;
    const fx = Math.sin(y);
    const fz = Math.cos(y);
    return out.set(p.x + fx * 1.8 - fz * 1.4, p.y - 0.35, p.z + fz * 1.8 + fx * 1.4);
  }

  function start() {
    if (state !== 'off') return;
    state = 'dive';
    body.drive(driver);
    body.setAttend(false);
    body.reach(null);
    body.reachHands(null);
    body.setThrowPose(null);
    body.setCrouch(0);
    body.setBend(0);
    body.setSeat(0, 'upright');
    body.setGrip(0);
    body.setFootFloor(null);
    removeGear();
    gear = makeGear();
    gear?.setLamp(night);
    besidePlayer(swimPos);
    vel.set(0, 0, 0);
    phase = 0;
    visit = null;
    visitIn = 12;
    talkIn = 6;
    saidClown = false;
    body.setSwim(true, 0, 0.6);
    body.position.set(swimPos.x, swimPos.y - body.hipsHeight, swimPos.z);
    voice?.say('diveStart');
    body.smile(2.5, 1);
  }

  function finish() {
    if (state === 'off') return;
    state = 'off';
    removeGear();
    body.setSwim(false);
    body.setAttend(true);
    // 受付の前（浜）に立つ
    body.position.set(DIVE_STAND.x + 1.1, 0, DIVE_STAND.z + 1.8);
    body.position.y = diving.side(tmp).y;
    voice?.say('diveEnd');
    body.smile(2.5, 1);
    onFinish?.();
  }

  function update(dt) {
    if (!body.loaded) return;
    if (state === 'off') return;
    if (!playerRiding) { finish(); return; }
    dt = Math.min(dt, 0.05);
    // 行き先：ふだんはプレイヤーの右前。ときどき近くの根へ見に行く
    visitIn -= dt;
    if (!visit && visitIn <= 0) {
      const p = diving.position;
      const near = reef.heads.filter((h) => Math.hypot(h.x - p.x, h.z - p.z) < 12);
      const h = near[Math.floor(Math.random() * near.length)];
      if (h) visit = { x: h.x + (Math.random() - 0.5) * 1.5, y: h.y + h.size * 0.75 + 0.9, z: h.z + (Math.random() - 0.5) * 1.5, until: 7 + Math.random() * 4 };
      visitIn = 10 + Math.random() * 6;
    }
    if (visit) {
      target.set(visit.x, visit.y, visit.z);
      visit.until -= dt;
      // プレイヤーから離れすぎたら戻る
      if (visit.until <= 0 || target.distanceTo(diving.position) > 9) visit = null;
    }
    if (!visit) besidePlayer(target);
    // 泳ぐ：行き先へ（近いほどゆっくり）
    tmp.subVectors(target, swimPos);
    const d = tmp.length();
    const want = tmp.multiplyScalar(Math.min(1.9, d * 0.9) / Math.max(d, 1e-3));
    vel.lerp(want, Math.min(1, dt * 1.6));
    swimPos.addScaledVector(vel, dt);
    const floor = reef.floorAt(swimPos.x, swimPos.z) + 0.45;
    if (swimPos.y < floor) swimPos.y = floor;
    if (swimPos.y > SEA_LEVEL - 0.45) swimPos.y = SEA_LEVEL - 0.45;
    body.position.set(swimPos.x, swimPos.y - body.hipsHeight, swimPos.z);
    // 向き：進んでいれば進む向き、止まっていればプレイヤーの向き
    const sp = Math.hypot(vel.x, vel.z);
    const yaw = sp > 0.25 ? Math.atan2(vel.x, vel.z) : diving.state.yaw;
    body.turnTowards(yaw, dt * 2);
    // ばた足：速いほど速く大きく
    phase += dt * (2.2 + sp * 3.5);
    body.setSwim(true, phase, 0.35 + Math.min(1, sp / 1.2) * 0.65);
    // 見る
    head.set(swimPos.x + Math.sin(yaw) * 0.45, swimPos.y + 0.42, swimPos.z + Math.cos(yaw) * 0.45);
    if (visit) gaze.position.set(visit.x, visit.y - 0.6, visit.z);
    else if (fish && fish.nearest(head, tmp) < 2.5) gaze.position.copy(tmp);
    else if (playerHead) playerHead(gaze.position);
    character.watch(gaze);
    gear?.update();
    // 泡
    bubbleIn -= dt;
    if (bubbleIn <= 0) { bubbleIn = 3.5 + Math.random(); diving.blow(head, 10); }
    // 声
    talkIn -= dt;
    if (!saidClown && reef.anemones.some((a) => a.distanceTo(swimPos) < 2.5)) { saidClown = true; voice?.say('diveClown'); talkIn = Math.max(talkIn, 10); body.smile(2.5, 1); }
    else if (talkIn <= 0) { talkIn = 18 + Math.random() * 12; voice?.say('diveFun', { chance: 0.85 }); body.smile(2, 0.8); }
  }

  return {
    start,
    update,
    finish,
    set onFinish(fn) { onFinish = fn; },
    set playerRiding(v) { playerRiding = Boolean(v); },
    get wanted() { return playerRiding; },
    get active() { return state !== 'off'; },
    get state() { return state; },
    /** 夜の海（マスクにヘッドライトを付ける） */
    set night(v) { night = Boolean(v); gear?.setLamp(night); },
    /** ヘッドライトの位置と向き（{ pos, dir }。付けていなければ null） */
    get lamp() { return state !== 'off' && gear?.lampPose(lamp.pos, lamp.dir) ? lamp : null; },
    /** 女の子の腰の位置（魚が逃げる相手） */
    get position() { return swimPos; },
  };
}
