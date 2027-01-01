import * as THREE from 'three';
import { ROOM } from './room.js';
import { gardenPath } from './catchball.js';
import { CAROUSEL } from './carousel.js';
import { FERRIS } from './ferriswheel.js';

/**
 * 観覧車（女の子の側）。プレイヤーがゴンドラに乗ると、女の子は遊びをやめて乗り場まで歩いてきて、
 * 同じゴンドラの向かい（北のベンチの、戸に近い東）に、プレイヤーのほうを向いて座る。
 * 上がるにつれて話しかけ、上のほうでは横の窓（東）から外を眺める（海はうしろなので、首だけでは見られない）。1 周して乗り場へ戻ったら、プレイヤーが降りるのを待って降り、
 * キャッチボールへ戻る。途中で降りたときは、world.js が暗くしているあいだに乗り場へ降ろす。
 *
 * 歩く道：庭の左の端（x -6）から、メリーゴーランドの南（円の外、z -5.2）を西へ行き、
 * 観覧車の東の脚のあいだを抜けて乗り場へ。
 */

const OUTSIDE_Z = ROOM.minZ - ROOM.wall - 0.25;
const WALK = 1.25;
const GET_IN = 1.1;
const GARDEN_EDGE = new THREE.Vector2(-6.2, -4.8);
const ROUTE = [
  new THREE.Vector2(-9.0, -5.2),
  new THREE.Vector2(CAROUSEL.x - 2, -5.2),
  new THREE.Vector2(CAROUSEL.x - 5.6, -4.6),
  new THREE.Vector2(FERRIS.x + 4.6, FERRIS.z - 2.2),
  new THREE.Vector2(FERRIS.x + 3.0, FERRIS.z - 0.4),
];

export function createFerrisGame({ character, ferris, voice = null, camera = null }) {
  const body = character.body;
  let state = 'off';
  let path = [];
  let playerRiding = false;
  let unwanted = 0;
  let timer = 0;
  let onFinish = null;
  let said = {};
  let chatted = new Set();      // この 1 周で、もう言った雑談（同じことを二度言わない）
  let chatIn = 14;
  const driver = { get state() { return `ferris:${state}`; } };
  const seat = new THREE.Vector3();
  const from = new THREE.Vector3();
  const board = new THREE.Vector3();
  const left = new THREE.Vector3();
  const right = new THREE.Vector3();
  const gaze = new THREE.Object3D();
  gaze.userData = { held: false, velocity: new THREE.Vector3() };

  function start() {
    if (state !== 'off') return;
    state = 'waitStand';
    unwanted = 0;
    said = {};
    chatted = new Set();
    askIn = 35;
    ferris.girlComing = true;
  }

  function beginWalk() {
    body.drive(driver);
    body.setAttend(true);
    body.reach(null);
    body.reachHands(null);
    body.setThrowPose(null);
    body.setCrouch(0);
    body.setBend(0);
    ferris.girlBoard(board);
    const here = new THREE.Vector2(body.position.x, body.position.z);
    let lead = [];
    let route = ROUTE;
    if (here.y > OUTSIDE_Z && here.x > ROOM.minX - 0.5) {
      const exit = body.exitRoute();
      lead = exit.concat(gardenPath(exit[exit.length - 1], GARDEN_EDGE));
    } else if (here.x > -6.5) {
      lead = gardenPath(here, GARDEN_EDGE);
    } else {
      // もう庭の外（公園・池のほう）にいる：いまの所より西の点からたどる
      route = ROUTE.filter((p) => p.x < here.x - 0.5);
    }
    path = [...lead, ...route, new THREE.Vector2(board.x, board.z)];
    voice?.say('ferrisInvite');
    body.approach(path);
    state = 'toBoard';
  }

  let lookFor = 6;        // 窓の外を見ている残り時間（負なら、向かいを見ている）
  let glanced = false;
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
    ferris.girlSeat(out);
    out.y = body.seatRootY(out.y);
    return out;
  }
  /**
   * 乗っているあいだの姿勢。ゆっくり行き来する。
   *   lap    ：手を膝の上にそろえる
   *   seat   ：両手で、腰の横のシートの前の縁を軽く握る（edge：手を下へ傾ける量、back：手首を縁より奥へ置く長さ）。背すじは伸ばしたまま（straight：届かないぶんは、かがまずに、肩を少し落として手のひらの付け根を浮かせる）
   *   window ：体を戸のほうへ向け、上半身をひねって、背中の窓から海を眺める。向かいのプレイヤーからは、後頭部とうなじが見える
   *   ask    ：腰ごと前へ寄って、両手を腿に置き、顔を見つめながら「どうしたの？」
   *   what   ：両手を腿に置いて少し寄り、首をかしげて「なあに？」。どちらも深くかがませない：手をシートや膝へ伸ばすと、背中が丸まり肩が落ちて、首が長く突き出して見えた
   * 点は座面の上の、座っている所から。f は前、l は左（どちらも体の向きから見て）、x・z はゴンドラから見た向き
   */
  const POSES = {
    lap: { yaw: 0, hold: [7, 4], left: { f: 0.24, l: 0.075, y: 0.13, ahead: 1, in: 0.25 }, right: { f: 0.25, l: -0.075, y: 0.13, ahead: 1, in: 0.25 } },
    seat: { yaw: 0, straight: true, sink: 0.036, hold: [9, 6], left: { edge: 0.85, back: 0.025, l: 0.19, in: -0.15, aside: 0.2 }, right: { edge: 0.85, back: 0.025, l: -0.19, in: -0.15, aside: 0.2 } },
    // 左手は窓の下の手すり（ferriswheel.js の rail）に、右手は腿の上に。上腕を下ろし、前腕を手すりに沿わせる：
    // 肘は後ろの下（pole）。体をひねっているので、決まりの向き（体の横）では前へ曲がってしまう
    window: { yaw: 0.7, twist: 0.65, look: { yaw: 0.8, pitch: -0.1 }, hold: [11, 6], left: { x: 0.3, z: -0.25, y: 0.215, dir: [0.85, -0.36, -0.38], pole: [-0.7, -1, 0.2] }, right: { f: 0.25, l: -0.05, y: 0.13, ahead: 1, in: 0 } },
    // slide：腰ごと前へずれる長さ（m）
    ask: { yaw: -0.4, lean: 0.2, slide: 0.08, say: 'ferrisAsk', hold: [4.5, 1.5], left: { f: 0.27, l: 0.08, y: 0.13, ahead: 1, in: 0.15 }, right: { f: 0.27, l: -0.08, y: 0.13, ahead: 1, in: 0.15 } },
    what: { yaw: -0.25, lean: 0.13, tilt: -0.2, slide: 0.05, say: 'ferrisWhat', hold: [4, 1.5], left: { f: 0.25, l: 0.075, y: 0.13, ahead: 1, in: 0.25 }, right: { f: 0.26, l: -0.075, y: 0.13, ahead: 1, in: 0.25 } },
  };
  /** シートの前の縁までの、座っている所からの距離（m。ferriswheel.js の bench） */
  const SEAT_EDGE = 0.13;
  const edges = { left: { x: 0, z: 0, nx: 0, nz: 1, pitch: 0 }, right: { x: 0, z: 0, nx: 0, nz: 1, pitch: 0 } };
  const MOVE = 1.9;             // 次の姿勢へ移る秒数
  /** かがんだときも、顔と顔のあいだをこれだけは空ける（m）。プレイヤーが身を乗り出していたら、そのぶん浅くかがむ */
  const ASK_GAP = 0.6;
  let pose = 'lap';
  let poseFrom = 'lap';
  let poseMix = 1;
  let poseLeft = 5;
  let near = 1;                 // 近寄ってよい度合い（プレイヤーが身を乗り出していれば小さい）
  let askIn = 25;               // 次に「どうしたの？」をしてよくなるまで
  let asked = false;
  const eye = new THREE.Vector3();
  const fingers = { left: new THREE.Vector3(), right: new THREE.Vector3() };
  const point = new THREE.Vector3();
  const aim = new THREE.Vector3();
  const pole = new THREE.Vector3();
  const pole2 = new THREE.Vector3();
  const smooth = (k) => k * k * (3 - 2 * k);

  function setPose(next) {
    if (next === pose) return;
    poseFrom = pose;
    pose = next;
    poseMix = 0;
    poseLeft = MOVE + POSES[next].hold[0] + Math.random() * POSES[next].hold[1];
    if (POSES[next].say) { asked = false; said[next] = true; askIn = 60 + Math.random() * 20; }
  }
  /** 「どうしたの？」「なあに？」は、1 周にそれぞれ 1 回まで（何度も聞かれると、しつこい）。両方言ったら null */
  const askPose = () => {
    const left = ['ask', 'what'].filter((p) => !said[p]);
    return left.length && askIn <= 0 && !voice?.busy ? left[Math.floor(Math.random() * left.length)] : null;
  };
  function nextPose() {
    if (pose === 'window') return askPose() ?? (Math.random() < 0.6 ? 'seat' : 'lap');
    if (POSES[pose].say) return 'seat';
    // 膝・シートのあとは、たいてい窓の外を見る
    if (Math.random() < 0.65) return 'window';
    return pose === 'lap' ? 'seat' : askPose() ?? 'lap';
  }
  /** 姿勢 p の、片手の置き場所と指の向き */
  function handOf(p, side, yaw, out, dir) {
    const h = POSES[p][side];
    const fx = Math.sin(yaw);
    const fz = Math.cos(yaw);
    if (h.dir) {
      out.set(seat.x + h.x, seat.y + h.y, seat.z + h.z);
      dir.set(...h.dir).normalize();
      return;
    }
    // シートの縁を握る手：手のひらを縁に乗せ、指は縁の前へ下ろす。体が斜めを向いていても、縁に沿って左右へ開く
    if (h.edge) {
      const w = ferris.girlYaw();
      const nx = Math.sin(w);
      const nz = Math.cos(w);
      const aside = h.in * (side === 'left' ? -1 : 1);
      dir.set(nx + nz * aside, 0, nz - nx * aside).normalize();
      const along = SEAT_EDGE - h.back + 0.07 / Math.hypot(1, h.edge);
      out.set(seat.x + nx * along + nz * h.l, seat.y, seat.z + nz * along - nx * h.l);
      return;
    }
    // スカートの布が無い子は、腰のポーチや腿の付け根を避けて、少し膝のほうへ置く
    const f = h.f + (POSES[p].slide ?? 0) * near + (h.ahead && !body.wearsSkirt ? 0.03 : 0);
    out.set(seat.x + fx * f + fz * h.l, seat.y + h.y, seat.z + fz * f - fx * h.l);
    const inward = h.in * (side === 'left' ? -1 : 1);
    dir.set(fx + fz * inward, 0, fz - fx * inward).normalize();
  }
  /** 左の肘を向ける先。決めていない姿勢では、体の外・下・少し後ろ（character.js の決まりと同じ） */
  function poleOf(h, yaw, out) {
    if (h.pole) return out.set(...h.pole);
    return out.set(Math.cos(yaw) * 0.55 - Math.sin(yaw) * 0.25, -1, -Math.sin(yaw) * 0.55 - Math.cos(yaw) * 0.25);
  }
  function applyPose(dt) {
    poseMix = Math.min(1, poseMix + dt / MOVE);
    const k = smooth(poseMix);
    const A = POSES[poseFrom];
    const B = POSES[pose];
    const mix = (a = 0, b = 0) => a + (b - a) * k;
    const yaw = ferris.girlYaw() + mix(A.yaw, B.yaw);
    body.setYaw(yaw);
    // 前かがみは、プレイヤーとの間を見て加減する（VR では、相手の頭が動く）
    near = 1;
    if (camera) {
      camera.getWorldPosition(eye);
      const d = Math.hypot(eye.x - seat.x, eye.z - seat.z) - 0.08;      // 背すじを伸ばしたときの、顔と顔の間（顔は腰の少し前）
      near = THREE.MathUtils.clamp((d - ASK_GAP) / 0.25, 0, 1);
    }
    const leanOf = (p) => (p.lean ?? 0) * (p.lean > 0 ? near : 1);
    body.setTorso({ twist: mix(A.twist, B.twist), lean: mix(leanOf(A), leanOf(B)), side: mix(A.side, B.side), tilt: mix(A.tilt, B.tilt), reach: k > 0.9 && (B.straight ? 'shoulders' : !B.say), look: B.look && k > 0.15 ? B.look : null });
    ferris.girlSeat(seat);
    const slide = mix(A.slide, B.slide) * near;
    body.position.x += Math.sin(yaw) * slide;
    body.position.z += Math.cos(yaw) * slide;
    // 手をついて体を支えるときは、クッションが沈むぶん腰を下げる
    body.position.y -= mix(A.sink, B.sink);
    const spec = {};
    for (const [side, out] of [['left', left], ['right', right]]) {
      handOf(poseFrom, side, yaw, point, aim);
      handOf(pose, side, yaw, out, fingers[side]);
      out.lerpVectors(point, out, k);
      fingers[side].lerpVectors(aim, fingers[side], k).normalize();
      if (poseMix < 1) out.y += Math.sin(Math.PI * k) * 0.06;            // 腿や腰をまたぐので、少し持ち上げて動かす
      spec[side] = { target: out, amount: 1, lap: true, flat: fingers[side], ahead: mix(A[side].ahead, B[side].ahead), aside: B[side].aside ?? 0 };
      if (B[side].edge) {
        const w = ferris.girlYaw();
        const e = edges[side];
        e.nx = Math.sin(w);
        e.nz = Math.cos(w);
        e.x = seat.x + e.nx * SEAT_EDGE;
        e.z = seat.z + e.nz * SEAT_EDGE;
        e.pitch = B[side].edge;
        spec[side].edge = e;
      }
      if (A[side].pole || B[side].pole) spec[side].pole = poleOf(A[side], yaw, pole).lerp(poleOf(B[side], yaw, pole2), k);
    }
    body.reachHands(spec);
    body.setGrip(0);
  }
  // 窓から入る風：ふだんはそよぎ、ときどき 1〜2 秒の突風で前髪がめくれて眉が見える。
  // 突風までの残りは、こちらを向いているあいだだけ数える（海を眺めているときは、めくれても見えない）
  let gustIn = 5;
  let gustLeft = 0;
  let gustPower = 1;
  function applyWind(dt) {
    const up = ferris.phase === 'riding' ? THREE.MathUtils.clamp((ferris.height - 1.5) / 4, 0, 1) : 0;    // 乗り場では吹かない
    if (gustLeft > 0) {
      gustLeft -= dt;
      if (gustLeft <= 0) gustIn = 7 + Math.random() * 8;
    } else if (up >= 1 && pose !== 'window' && poseMix >= 1) {
      gustIn -= dt;
      if (gustIn < 1.6 && body.hairWind) lookFor = Math.min(lookFor, 0);      // 吹く少し前に、こちらを見る（めくれた前髪の下の眉が見えるように）
      if (gustIn <= 0) { gustLeft = 1 + Math.random() * 0.8; gustPower = 0.85 + Math.random() * 0.15; }
    }
    // 風は東の窓から西へ抜ける。女の子の顔から見た向きに直す
    body.setHairWind({ gust: gustLeft > 0 ? gustPower * up : 0, breeze: 0.4 + 0.6 * up, dir: -Math.cos(body.yaw ?? ferris.girlYaw()) });
  }
  function sayOnce(key, when) {
    // 前の台詞の途中なら、言い終わるのを待ってから言う（said を付けないので、次のフレームでまた試す）
    if (!when || said[key] || voice?.busy) return;
    said[key] = true;
    voice?.say(key);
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
        // 戸をくぐって、北のベンチの東に、プレイヤーのほうを向いて座る
        timer += dt;
        const k = Math.min(1, timer / GET_IN);
        const e = k * k * (3 - 2 * k);
        seatPoint(seat);
        body.position.lerpVectors(from, seat, e);
        body.turnTowards(k < 0.4 ? Math.PI * 1.5 : ferris.girlYaw(), dt);
        body.setSeat(e, 'upright', { skirt: true });
        body.setFootFloor(ferris.girlFloorY());
        if (k > 0.6) applyPose(dt);
        if (k >= 1) { state = 'ride'; ferris.girlSeated = true; }
        break;
      }
      case 'ride': {
        seatPoint(seat);
        body.position.copy(seat);
        body.setSeat(1, 'upright', { skirt: true });
        body.setFootFloor(ferris.girlFloorY());
        // 回っているあいだ、姿勢を変えていく。乗り場では、手を膝に戻して前を向く
        askIn -= dt;
        poseLeft -= dt;
        if (ferris.phase !== 'riding') { if (poseMix >= 1) setPose('lap'); } else if (poseLeft < 0 && poseMix >= 1) setPose(nextPose());
        applyPose(dt);
        applyWind(dt);
        if (POSES[pose].say && !asked && poseMix > 0.75 && !voice?.busy) { asked = true; voice?.say(POSES[pose].say); }
        const p = ferris.progress;
        // 乗っているあいだはほとんど窓の外を見て、ときどき（20 秒ほどに 1 回）向かいのプレイヤーと目を合わせる
        lookFor -= dt;
        // 海を眺め終わったら、こちらを見る
        if (pose !== 'window' && poseFrom === 'window' && poseMix < 0.5) lookFor = Math.min(lookFor, 0);
        if (lookFor < -4.5) lookFor = 15 + Math.random() * 10;
        const outside = lookFor > 0;
        if (!outside && !glanced) body.glance();
        glanced = !outside;
        if (outside) {
          ferris.girlSeat(gaze.position);
          gaze.position.x += 20;
          gaze.position.y -= 2 + ferris.height * 0.5;
          gaze.position.z -= 4;
        } else {
          ferris.eye(gaze.position);
        }
        character.watch(gaze);
        // 「どうしたの？」のあいだは、顔を見つめる
        const gazing = Boolean(POSES[pose].say) && poseMix > 0.2;
        body.setAttend(gazing, { steady: gazing });
        sayOnce('ferrisReady', ferris.phase !== 'arrived');
        if (ferris.phase === 'riding') {
          sayOnce('ferrisUp', p > 0.08);
          sayOnce('ferrisSea', p > 0.3);
          sayOnce('ferrisTop', p > 0.47);
          sayOnce('ferrisDown', p > 0.75);
          chatIn -= dt;
          if (chatIn < 0 && !voice?.busy && p > 0.12 && p < 0.9) { voice?.say('ferrisFun', { chance: 0.6, skip: chatted }); chatIn = 22 + Math.random() * 10; }
        }
        if (ferris.phase === 'arrived') sayOnce('ferrisEnd', true);
        // プレイヤーが降りたら（乗り場に着いていれば）降りる
        if (!playerRiding) { body.setHairWind(); body.setTorso(); state = 'getOut'; timer = 0; from.copy(body.position); ferris.girlBoard(board); }
        break;
      }
      case 'getOut': {
        sayOnce('ferrisEnd', true);          // 着いてすぐ降りたときも、別れぎわのひとことを言う
        timer += dt;
        const k = Math.min(1, timer / GET_IN);
        const e = k * k * (3 - 2 * k);
        body.position.lerpVectors(from, board, e);
        body.setSeat(1 - e, 'upright', { skirt: true });
        if (k > 0.3) { body.reachHands(null); body.setGrip(0); }
        if (k >= 1) { body.setSeat(0, 'upright'); body.position.y = board.y; finish(); }
        break;
      }
      default:
        break;
    }
  }

  /** 途中で降りた（world.js が暗くしているあいだ）：すぐ乗り場に立たせる */
  function dropAtStation() {
    if (state === 'off') return;
    ferris.girlBoard(board);
    // 降りたプレイヤー（side()：乗り場の東、z +0.4）とは 1.6m ほど離して、そちらを向かせる
    body.position.set(board.x + 0.6, board.y, board.z - 1.2);
    body.setYaw(0);
    body.setSeat(0, 'upright');
    finish();
  }

  function stop() {
    if (state === 'ride' || state === 'getIn' || state === 'getOut') return;
    finish();
  }

  function finish() {
    body.setTorso();
    body.setHairWind();
    gustIn = 5;
    gustLeft = 0;
    pose = poseFrom = 'lap';
    poseMix = 1;
    poseLeft = 5;
    askIn = 25;
    body.reachHands(null);
    body.setGrip(0);
    body.setFootFloor(null);
    body.setAttend(true);
    ferris.girlSeated = false;
    ferris.girlComing = false;
    state = 'off';
    path = [];
    onFinish?.();
  }

  return {
    update,
    /** 検証用：姿勢を選ぶ（lap / seat / window / ask / what） */
    setPose,
    /** 検証用：すぐに突風を吹かせる（秒） */
    blow(seconds = 1.4) { lookFor = 0; gustLeft = seconds; gustPower = 1; },
    get pose() { return pose; },
    start,
    stop,
    dropAtStation,
    set onFinish(fn) { onFinish = fn; },
    set playerRiding(v) { playerRiding = Boolean(v); },
    get wanted() { return playerRiding; },
    get active() { return state !== 'off'; },
    get state() { return state; },
  };
}
