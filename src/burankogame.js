import * as THREE from 'three';
import { ROOM } from './room.js';
import { gardenPath } from './catchball.js';

/**
 * ブランコ（女の子の側）。プレイヤーがブランコの席に乗ると、女の子は遊びをやめて隣の席まで
 * 歩いてきて座り、両手で鎖を握る。自分のブランコをこいで、揺れの大きさと向きをプレイヤーに
 * そろえる（buranko.js の girlPump）。そろうと「そろったね！」、高くなると「たかーい！」。
 * プレイヤーが降りてしばらくすると、女の子も降りてキャッチボールへ戻る。
 *
 * こぎ方：プレイヤーの揺れの大きさより小さければこぐ。向きがずれていれば、プレイヤーと同じ
 * 向きに振れているあいだだけこいで、ずれを少しずつ詰める。
 *
 * 座り方はシーソーと同じふつうの座り方（膝をそろえて足を下ろす）。足を前へ伸ばしてこぐ
 * 動きは入れない（前から見ると中が見えてしまうため）。
 */

const OUTSIDE_Z = ROOM.minZ - ROOM.wall - 0.25;
const WALK = 1.1;
const GET_IN = 0.7;
/**
 * 上半身の傾き：止まっているとき・鎖の傾きにつく割合（後ろへ振れたとき back、前へ振れたとき front）・
 * 体がついてくる速さ（applyTorso の 2.4/秒）。front が小さいと、鎖が背中側へ回って手首が折れる
 */
const LEAN = { rest: -0.17, back: 0.6, front: 0.95, rate: 2.4 };
/** 座面から腰の中心までの高さ */
const HIP_ABOVE = 0.1;
/** 鎖より後ろに座る量（m）。鎖が肩に近すぎると、ひじを曲げきれず、手首が折れる */
const SIT_BACK = 0.16;
/** 鎖の持ち方。up：肩からの高さ、in・ahead：指の付け根の向き（体の内側・前）、lean：鎖を手のひらに斜めに通す量、elbow・back：ひじを外・後ろへ出す割合 */
export const HOLD = { up: -0.1, in: -0.17, ahead: 0.98, lean: 0, elbow: 0.28, back: 0.72 };
const VIA = new THREE.Vector2(-5.6, -9.6);

export function createBurankoGame({ character, buranko, voice = null }) {
  const body = character.body;
  let state = 'off';
  let path = [];
  let playerRiding = false;
  let unwanted = 0;
  let timer = 0;
  let onFinish = null;
  const driver = { get state() { return `buranko:${state}`; } };
  const seat = new THREE.Vector3();
  const from = new THREE.Vector3();
  const side = new THREE.Vector3();
  const left = new THREE.Vector3();
  const right = new THREE.Vector3();
  const gripAxis = new THREE.Vector3();
  const aim = { la: new THREE.Vector3(), le: new THREE.Vector3(), ra: new THREE.Vector3(), re: new THREE.Vector3() };
  let gripUp = null;
  const gaze = new THREE.Object3D();
  gaze.userData = { held: false, velocity: new THREE.Vector3() };

  function start() {
    if (state !== 'off') return;
    state = 'waitStand';
    unwanted = 0;
  }

  function beginWalk() {
    body.drive(driver);
    body.setAttend(true);
    body.reach(null);
    body.reachHands(null);
    body.setThrowPose(null);
    body.setCrouch(0);
    body.setBend(0);
    buranko.girlSide(side);
    const target = new THREE.Vector2(side.x, side.z);
    const here = new THREE.Vector2(body.position.x, body.position.z);
    if (here.y > OUTSIDE_Z) {
      const exit = body.exitRoute();
      path = exit.concat(gardenPath(exit[exit.length - 1], VIA), [target]);
    } else {
      // 中継点より奥（遊具の側）にいれば、まっすぐ。中継点まで戻ると、遠回りになる
      path = here.x > VIA.x ? gardenPath(here, VIA).concat([target]) : [target];
    }
    voice?.say('burankoInvite');
    body.approach(path);
    state = 'toSeat';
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

  /**
   * 席の上に腰を下ろす位置。ふつうの座り方は腰が座る点より前に出るので、0.1m 後ろへ
   * ずらして、鎖が体の両脇を通るようにする（そのままだと鎖が背中の後ろにあって握れない）
   */
  function seatPoint(out) {
    buranko.girlSeat(out);
    const yaw = buranko.girlYaw();
    out.x -= Math.sin(yaw) * SIT_BACK;
    out.z -= Math.cos(yaw) * SIT_BACK;
    // 腰は座面の真上ではなく、鎖の向きに上がった所にある。まっすぐ上のままだと、前へ振れたときに鎖が体の後ろへ回った
    const up = buranko.girlChainAxis(gripAxis);
    out.addScaledVector(up, HIP_ABOVE);
    out.y = body.seatRootY(out.y - HIP_ABOVE);
    return out;
  }
  /**
   * 両脇の鎖を握る（amount：0 で手を下ろしたまま、1 で握る）。どちらが左手かは体の向きから。
   * ひじは体の横・腰の上に下ろし、手首がまっすぐになる胸の高さで握る。握る高さ（gripUp）は肩の高さから決め、こいでいるあいだは動かさない
   */
  const turn = (out, x, y, z) => out.set(Math.cos(body.yaw) * x + Math.sin(body.yaw) * z, y, -Math.sin(body.yaw) * x + Math.cos(body.yaw) * z);
  function holdChains(amount = 1) {
    const level = buranko.girlChain(1, left, 0);
    const up = body.shoulder('left', right).sub(level).dot(buranko.girlChainAxis(gripAxis)) + HOLD.up;
    gripUp = gripUp === null || amount < 1 ? up : gripUp + (up - gripUp) * 0.005;
    buranko.girlChain(1, left, gripUp);
    buranko.girlChain(-1, right, gripUp);
    const lx = Math.cos(body.yaw);
    const lz = -Math.sin(body.yaw);
    const leftness = (p) => (p.x - body.position.x) * lx + (p.z - body.position.z) * lz;
    if (leftness(left) < leftness(right)) { const t = left.clone(); left.copy(right); right.copy(t); }
    // 拳の穴を鎖に通す（親指は上）
    const axis = buranko.girlChainAxis(gripAxis);
    body.reachHands({
      left: { target: left, amount, grip: axis, thick: 0.0125, lean: HOLD.lean, along: turn(aim.la, -HOLD.in, 0, HOLD.ahead), pole: turn(aim.le, HOLD.elbow, -1, -HOLD.back) },
      right: { target: right, amount, grip: axis, thick: 0.0125, lean: HOLD.lean, along: turn(aim.ra, HOLD.in, 0, HOLD.ahead), pole: turn(aim.re, -HOLD.elbow, -1, -HOLD.back) },
     });
    body.setGrip(amount);
  }

  /**
   * 上半身を鎖の傾きにそわせる（前へ振れたら後ろへ、後ろへ振れたら前へ）。まっすぐのままだと、前へ振れたときに
   * 鎖が背中の後ろへ回り、手が後ろへ引かれていた。体は遅れてついてくる（character.js の applyTorso）ので、その分だけ先を渡す
   */
  function leanWithChain() {
    const { angle, omega } = buranko.girl;
    const ahead = angle + omega / LEAN.rate;
    body.setTorso({ lean: LEAN.rest + ahead * (ahead > 0 ? LEAN.back : LEAN.front) });
  }

  /** プレイヤーに揺れをそろえるように、こぐ力を決める */
  function pumpToMatch() {
    const p = buranko.player;
    const g = buranko.girl;
    const want = p.amplitude;
    let pump = THREE.MathUtils.clamp((want - g.amplitude) * 3, 0, 1);
    // 向きのずれ（同じ向きに振れていなければ、こがずに揺れが落ちるのを待つ）
    const sameDirection = Math.sign(p.omega) === Math.sign(g.omega) || Math.abs(g.omega) < 0.2;
    if (!sameDirection) pump = 0;
    buranko.girlPump = pump;
    // プレイヤーが止めたら、女の子も足でブレーキ
    buranko.girlBrake = want < g.amplitude - 0.12 ? 0.8 : 0;
    return { want, diff: Math.abs(p.angle - g.angle) };
  }

  let syncFor = 0;
  let wasHigh = false;
  let cheerIn = 5;
  function update(dt) {
    if (!body.loaded) return;
    unwanted = playerRiding ? 0 : unwanted + dt;
    if (state !== 'off' && unwanted > 4) stop();
    switch (state) {
      case 'off':
        return;
      case 'waitStand':
        if (!body.free && !body.driven) { body.requestStand(); break; }
        beginWalk();
        break;
      case 'toSeat':
        if (followPath(dt)) { state = 'getIn'; timer = 0; from.copy(body.position); }
        break;
      case 'getIn': {
        timer += dt;
        const k = Math.min(1, timer / GET_IN);
        const e = k * k * (3 - 2 * k);
        seatPoint(seat);
        body.position.lerpVectors(from, seat, e);
        body.turnTowards(buranko.girlYaw(), dt);
        if (k > 0.5) body.setYaw(buranko.girlYaw());
        body.setSeat(e, 'upright');
        body.setFootFloor(0);
        holdChains(e);      // 手は少しずつ伸ばす（途中から 1 にすると、1 コマで 50cm 飛んだ）
        if (k >= 1) { state = 'ride'; buranko.girlSeated = true; voice?.say('burankoReady'); }
        break;
      }
      case 'ride': {
        const { want, diff } = pumpToMatch();
        seatPoint(seat);
        body.position.copy(seat);
        body.setYaw(buranko.girlYaw());
        body.setSeat(1, 'upright');
        holdChains();
        leanWithChain();
        // 隣のプレイヤーを見る
        buranko.eye(gaze.position);
        character.watch(gaze);
        body.setAttend(false);
        // そろった・高い・こいでと言う
        syncFor = want > 0.35 && diff < 0.2 ? syncFor + dt : 0;
        if (syncFor > 2.5) { voice?.say('burankoSync'); syncFor = -6; }
        const high = buranko.girl.amplitude > 0.75;
        if (high && !wasHigh) voice?.say('burankoHigh', { chance: 0.6 });
        wasHigh = high;
        cheerIn -= dt;
        if (want < 0.1 && cheerIn < 0) { voice?.say('burankoPump'); cheerIn = 10; }
        break;
      }
      case 'getOut': {
        // 揺れが収まってから降りる
        if (buranko.girl.amplitude > 0.08) { seatPoint(seat); body.position.copy(seat); holdChains(); leanWithChain(); buranko.girlPump = 0; buranko.girlBrake = 1; from.copy(body.position); break; }
        buranko.girlSeated = false;
        body.setTorso();
        timer += dt;
        const k = Math.min(1, timer / GET_IN);
        const e = k * k * (3 - 2 * k);
        buranko.girlSide(side);
        side.y = 0;
        body.position.lerpVectors(from, side, e);
        body.setSeat(1 - e, 'upright');
        holdChains(1 - e);
        if (k >= 1) { body.setSeat(0, 'upright'); body.position.y = 0; finish(); }
        break;
      }
      default:
        break;
    }
  }

  function stop() {
    if (state === 'ride' || state === 'getIn') {
      buranko.girlBrake = 1;
      state = 'getOut';
      timer = 0;
      from.copy(body.position);
      return;
    }
    if (state !== 'getOut') finish();
  }

  function finish() {
    body.setTorso();
    body.reachHands(null);
    body.setGrip(0);
    body.setFootFloor(null);
    body.setAttend(true);
    buranko.girlSeated = false;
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
