import * as THREE from 'three';
import { ROOM } from './room.js';
import { gardenPath } from './catchball.js';
import { CAROUSEL } from './carousel.js';

/**
 * メリーゴーランド（女の子の側）。プレイヤーが木馬に乗ると、女の子は遊びをやめて歩いてきて、
 * すぐ前の木馬に横乗りして、棒を左の肩・前腕・手で挟み、右手も添えて、振り返ってプレイヤーを見つめる。回りはじめると喜び、ときどき話しかける。
 * プレイヤーが降りると、止まるのを待ってから降りて、キャッチボールへ戻る。
 *
 * 歩く道：庭の左の端（x -6）から、メリーゴーランドのまわり（半径 4.2m の円）を回って、
 * 前の木馬の外側の乗り込む所へ。回転台を突っ切らないように、円に沿った点を足す。
 */

const OUTSIDE_Z = ROOM.minZ - ROOM.wall - 0.25;
const WALK = 1.2;
const GET_IN = 1.4;
const HOP = 0.35;        // 鞍へ上がるときに、いちど上へ持ち上がる高さ（m）
/** 鞍の上で振り返る姿勢（ラジアン。twist は + で左、side は + で左へ傾く、tilt は首をかしげる） */
export const LOOK = { twist: -0.2, side: 0, tilt: 0.05 };
/** 棒を持つ両手。up：左肩からの高さ、along：指の付け根の向き、lean：棒を手のひらに斜めに通す量、elbow：ひじを逃がす向き（体から見て、左・上・前が +） */
export const HUG = {
  left: { up: 0.014, along: [-0.34, 0, 0.94], lean: 0.42, elbow: [0.04, -0.23, 0] },
  right: { up: -0.2, along: [0.98, 0, -0.1], lean: 0, elbow: [-0.5, -0.7, 0.2] },
};
const POLE_THICK = 0.025;
/** 庭からメリーゴーランドへ出る所（庭の左の端） */
const GARDEN_EDGE = new THREE.Vector2(-6.2, -4.8);
const RING = CAROUSEL.radius + 1.0;

export function createCarouselGame({ character, carousel, voice = null }) {
  const body = character.body;
  let state = 'off';
  let path = [];
  let playerRiding = false;
  let unwanted = 0;
  let timer = 0;
  let onFinish = null;
  let wasRunning = false;
  let chatIn = 10;
  const driver = { get state() { return `carousel:${state}`; } };
  const seat = new THREE.Vector3();
  const from = new THREE.Vector3();
  const board = new THREE.Vector3();
  const left = new THREE.Vector3();
  const right = new THREE.Vector3();
  const aim = { leftElbow: new THREE.Vector3(), leftAlong: new THREE.Vector3(), rightElbow: new THREE.Vector3(), rightAlong: new THREE.Vector3() };
  let shoulderUp = null;      // 鞍から左肩までの高さ（子によって違う）
  const UP = new THREE.Vector3(0, 1, 0);

  function start() {
    if (state !== 'off') return;
    state = 'waitStand';
    unwanted = 0;
    carousel.girlComing = true;
  }

  /** 円のまわりを、角度 a0 から a1 へ回る点（近いほうの向きで 30° ごと） */
  function arc(a0, a1) {
    let d = Math.atan2(Math.sin(a1 - a0), Math.cos(a1 - a0));
    const n = Math.max(1, Math.ceil(Math.abs(d) / (Math.PI / 6)));
    const out = [];
    for (let i = 1; i <= n; i++) {
      const a = a0 + (d * i) / n;
      out.push(new THREE.Vector2(CAROUSEL.x + Math.cos(a) * RING, CAROUSEL.z + Math.sin(a) * RING));
    }
    return out;
  }
  const angleOf = (x, z) => Math.atan2(z - CAROUSEL.z, x - CAROUSEL.x);

  function beginWalk() {
    body.drive(driver);
    body.setAttend(true);
    body.reach(null);
    body.reachHands(null);
    body.setThrowPose(null);
    body.setCrouch(0);
    body.setBend(0);
    carousel.girlBoard(board);
    const target = new THREE.Vector2(board.x, board.z);
    const here = new THREE.Vector2(body.position.x, body.position.z);
    let lead = [];
    const nearRing = Math.hypot(here.x - CAROUSEL.x, here.y - CAROUSEL.z) < RING + 2;
    if (here.y > OUTSIDE_Z && here.x > ROOM.minX - 0.5) {
      const exit = body.exitRoute();
      lead = exit.concat(gardenPath(exit[exit.length - 1], GARDEN_EDGE));
    } else if (!nearRing) {
      lead = gardenPath(here, GARDEN_EDGE);
    }
    const startPoint = lead.length ? lead[lead.length - 1] : here;
    const a0 = angleOf(startPoint.x, startPoint.y);
    const a1 = angleOf(board.x, board.z);
    const ringStart = new THREE.Vector2(CAROUSEL.x + Math.cos(a0) * RING, CAROUSEL.z + Math.sin(a0) * RING);
    path = [...lead, ringStart, ...arc(a0, a1), target];
    voice?.say('carouselInvite');
    body.approach(path);
    state = 'toBoard';
  }

  let pathBest = Infinity;
  let pathStuck = 0;
  function followPath(dt) {
    if (path.length === 0) { body.stand(dt); return true; }
    const d = Math.hypot(path[0].x - body.position.x, path[0].y - body.position.z);
    if (d < pathBest - 0.02) { pathBest = d; pathStuck = 0; } else pathStuck += dt;
    if (body.stepTowards(path[0], dt, WALK) || pathStuck > 0.8) {
      path.shift();
      pathBest = Infinity;
      pathStuck = 0;
    }
    return path.length === 0;
  }

  function seatPoint(out) {
    carousel.girlSeat(out);
    out.y = body.seatRootY(out.y);
    return out;
  }
  /**
   * 棒を左腕で抱える：ひじを体の横につけて深く曲げ、前腕を棒に沿わせて、肩の高さで握る（肩・前腕・手で挟む）。
   * 右手は、体の前から、その下を握る。向きはどれも体から見たもの（HUG。外は左が +）
   */
  const turn = (out, [x, y, z]) => out.set(Math.cos(body.yaw) * x + Math.sin(body.yaw) * z, y, -Math.sin(body.yaw) * x + Math.cos(body.yaw) * z);
  function holdPole(dt, amount = 1) {
    carousel.girlPole(left);
    const up = body.shoulder('left', right).y - left.y;
    shoulderUp = shoulderUp === null || amount < 1 ? up : shoulderUp + (up - shoulderUp) * Math.min(1, dt * 2);
    right.copy(left);
    left.y += shoulderUp + HUG.left.up;
    right.y += shoulderUp + HUG.right.up;
    body.reachHands({
      left: { target: left, amount, grip: UP, thick: POLE_THICK, along: turn(aim.leftAlong, HUG.left.along), lean: HUG.left.lean, pole: turn(aim.leftElbow, HUG.left.elbow) },
      right: { target: right, amount, grip: UP, thick: POLE_THICK, along: turn(aim.rightAlong, HUG.right.along), lean: HUG.right.lean, pole: turn(aim.rightElbow, HUG.right.elbow) },
    });
    body.setGrip(1, 'left');
    body.setGrip(1, 'right');
  }
  /** 横乗り。上半身をプレイヤーのほうへひねり、見つめ続ける */
  function sit(amount) {
    body.setSeat(amount, 'upright', { skirt: true });
    body.setFootFloor(null);
  }

  function update(dt) {
    if (!body.loaded) return;
    unwanted = playerRiding ? 0 : unwanted + dt;
    if (state !== 'off' && unwanted > 4 && state !== 'ride' && state !== 'getIn' && state !== 'getOut') { stop(); return; }
    switch (state) {
      case 'off':
        return;
      case 'waitStand':
        if (!body.free && !body.driven) { body.requestStand(); break; }
        beginWalk();
        break;
      case 'toBoard':
        if (followPath(dt)) { state = 'getIn'; timer = 0; from.copy(body.position); }
        break;
      case 'getIn': {
        // 台に上がって、鞍へ横に腰かける
        timer += dt;
        const k = Math.min(1, timer / GET_IN);
        const e = k * k * (3 - 2 * k);
        seatPoint(seat);
        body.position.lerpVectors(from, seat, e);
        body.position.y += Math.sin(Math.PI * k) * HOP;
        body.turnTowards(carousel.girlYaw(), dt);
        if (k > 0.5) body.setYaw(carousel.girlYaw());
        sit(e);
        if (k > 0.5) holdPole(dt, (k - 0.5) * 2);
        if (k >= 1) { state = 'ride'; carousel.girlSeated = true; voice?.say('carouselReady'); }
        break;
      }
      case 'ride': {
        seatPoint(seat);
        body.position.copy(seat);
        body.setYaw(carousel.girlYaw());
        sit(1);
        holdPole(dt);
        // すぐ後ろの木馬に乗っているプレイヤーを、振り返って見つめる
        character.watch(null);
        body.setTorso({ twist: LOOK.twist, side: LOOK.side, tilt: LOOK.tilt });
        body.setAttend(playerRiding, { steady: playerRiding });
        if (carousel.running && !wasRunning) voice?.say('carouselStart');
        wasRunning = carousel.running;
        chatIn -= dt;
        if (carousel.running && chatIn < 0) { voice?.say('carouselFun', { chance: 0.7 }); chatIn = 12 + Math.random() * 8; }
        // プレイヤーが降りたら、止まるのを待って降りる
        if (!playerRiding && carousel.state.omega < 0.01) { state = 'getOut'; timer = 0; from.copy(body.position); carousel.girlBoard(board); }
        break;
      }
      case 'getOut': {
        timer += dt;
        const k = Math.min(1, timer / GET_IN);
        const e = k * k * (3 - 2 * k);
        body.position.lerpVectors(from, board.setY(0), e);
        body.position.y += Math.sin(Math.PI * k) * HOP * 0.6;
        body.setTorso();
        sit(1 - e);
        if (k > 0.3) { body.reachHands(null); body.setGrip(0); }
        if (k >= 1) { body.setSeat(0, 'upright'); body.position.y = 0; finish(); }
        break;
      }
      default:
        break;
    }
  }

  function stop() {
    if (state === 'ride' || state === 'getIn' || state === 'getOut') return;   // 止まってから降りる（update が進める）
    finish();
  }

  function finish() {
    body.reachHands(null);
    body.setGrip(0);
    body.setTorso();
    body.setFootFloor(null);
    body.setAttend(true);
    carousel.girlSeated = false;
    carousel.girlComing = false;
    state = 'off';
    path = [];
    onFinish?.();
  }

  return {
    update,
    start,
    stop,
    set onFinish(fn) { onFinish = fn; },
    set playerRiding(v) { playerRiding = Boolean(v); },
    get wanted() { return playerRiding; },
    get active() { return state !== 'off'; },
    get state() { return state; },
  };
}
