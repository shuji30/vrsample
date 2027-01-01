import * as THREE from 'three';
import { ROOM } from './room.js';
import { gardenPath } from './catchball.js';
import { BIKE_TRACK } from './biketrack.js';
import { createLapTimer } from './laptimer.js';

/**
 * ポケバイ（女の子の側）。プレイヤーがポケバイに乗ると、女の子は遊びをやめてコースの横
 * （スタートの近くの芝生）まで歩いてきて、見守って応援する。周回ごとにラップタイムを
 * 計って教えてくれ、ベストが出ると喜ぶ。ゴールの旗の横の電光掲示板（laptimer.js）にも出す（VR でも見える）。
 * プレイヤーが降りてしばらくすると、キャッチボールへ戻る。
 *
 * 女の子はポケバイには乗らない。またがる姿勢は、短いスカートだとどうしても中が見えて
 * しまうため（カートは脚をダッシュボードの下へ入れて隠したが、バイクには隠す所がない）。
 */

const OUTSIDE_Z = ROOM.minZ - ROOM.wall - 0.25;
const WALK = 1.1;
/** 見守る場所（スタートの線の右の芝生）と、手前の遊び場から来るときの中継点 */
const SPOT = new THREE.Vector2(-6.2, -18.2);
const VIA = new THREE.Vector2(-5.6, -12.2);

const wrapDiff = (d) => d - Math.round(d);

export function createBikeGame({ character, bike, voice = null, scene = null }) {
  const body = character.body;
  let state = 'off';
  let path = [];
  let playerRiding = false;
  let unwanted = 0;
  let onFinish = null;
  const driver = { get state() { return `bike:${state}`; } };

  // --- 周回とラップ -----------------------------------------------------------
  let progress = 0;
  let prevU = 0;
  let lapStart = 0;
  let clock = 0;
  let laps = 0;
  let lastLap = null;
  let bestLap = null;
  let counting = false;

  function resetLaps() {
    prevU = bike.state.u;
    progress = wrapDiff(bike.state.u - BIKE_TRACK.startAt);
    laps = 0;
    counting = false;
    timer?.reset();
  }

  function trackLaps(dt) {
    clock += dt;
    const u = bike.state.u;
    progress += wrapDiff(u - prevU);
    prevU = u;
    const lap = Math.floor(progress);
    if (lap > laps) {
      laps = lap;
      if (counting) {
        lastLap = clock - lapStart;
        const best = bestLap === null || lastLap < bestLap;
        if (best) bestLap = lastLap;
        timer?.finishLap(lastLap, best);
        const n = lastLap.toFixed(1);
        // 声では秒を整数に丸める（VOICEVOX の声を前もって作っておける数にする。吹き出しは 1 桁まで）
        if (state === 'watch') voice?.say(best && laps > 1 ? 'bikeBest' : 'bikeLap', { n, spoken: Math.round(lastLap) });
      }
      // スタートの線を越えたところから計りはじめる
      counting = true;
      lapStart = clock;
    }
  }

  // --- タイムの電光掲示板と、PC の画面の隅の表示 -----------------------------------
  const timer = typeof document !== 'undefined' && scene ? createLapTimer() : null;
  if (timer) {
    // ゴールの市松の旗（biketrack.js。x -6.2・z -20.4）のすぐ右。表を、ストレートを走ってくる側へ向ける
    timer.group.position.set(-5.1, 0, -20.7);
    timer.group.rotation.y = -0.42;
    scene.add(timer.group);
  }
  const hud = timer ? document.createElement('div') : null;
  if (hud) {
    hud.id = 'bike-hud';
    hud.style.cssText = 'position:fixed;right:16px;top:14px;padding:6px;border-radius:10px;background:#15181d;'
      + 'box-shadow:0 2px 10px rgba(0,0,0,0.4);pointer-events:none;z-index:15;display:none';
    timer.canvas.style.cssText = 'display:block;width:min(170px,28vw);height:auto;border-radius:5px';
    hud.appendChild(timer.canvas);
    document.body.appendChild(hud);
  }
  const times = () => ({ now: counting ? clock - lapStart : null, last: lastLap, best: bestLap, lap: counting ? laps : 0 });

  // --- 女の子 -------------------------------------------------------------------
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
    const here = new THREE.Vector2(body.position.x, body.position.z);
    if (here.y > OUTSIDE_Z) {
      const exit = body.exitRoute();
      path = exit.concat(gardenPath(exit[exit.length - 1], VIA), [SPOT.clone()]);
    } else {
      path = gardenPath(here, VIA).concat([SPOT.clone()]);
    }
    voice?.say('bikeInvite');
    body.approach(path);
    state = 'toSpot';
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

  let cheerIn = 6;
  function update(dt) {
    trackLaps(dt);
    if (hud) {
      hud.style.display = playerRiding ? '' : 'none';
    }
    if (playerRiding) timer?.update(dt, times());
    if (!body.loaded) return;
    unwanted = playerRiding ? 0 : unwanted + dt;
    if (state !== 'off' && unwanted > 4) { finish(); return; }
    switch (state) {
      case 'off':
        return;
      case 'waitStand':
        if (!body.free && !body.driven) { body.requestStand(); break; }
        beginWalk();
        break;
      case 'toSpot':
        if (followPath(dt)) state = 'watch';
        break;
      case 'watch': {
        // バイクのほうを向いて、目で追う。ときどき応援する
        const p = bike.group.position;
        body.turnTowards(Math.atan2(p.x - body.position.x, p.z - body.position.z), dt);
        body.stand(dt);
        character.watch(bike.group);
        cheerIn -= dt;
        if (cheerIn < 0) { voice?.say('bikeCheer', { chance: 0.6 }); cheerIn = 9 + Math.random() * 8; }
        break;
      }
      default:
        break;
    }
  }

  function finish() {
    body.setAttend(true);
    state = 'off';
    path = [];
    onFinish?.();
  }

  return {
    update,
    start,
    stop: finish,
    set onFinish(fn) { onFinish = fn; },
    set playerRiding(v) {
      const was = playerRiding;
      playerRiding = Boolean(v);
      if (playerRiding && !was) resetLaps();
    },
    get wanted() { return playerRiding; },
    get active() { return state !== 'off'; },
    get state() { return state; },
    get laps() { return { laps, lastLap, bestLap }; },
  };
}
