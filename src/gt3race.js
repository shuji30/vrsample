import * as THREE from 'three';
import { CIRCUIT, CIRCUIT_LENGTH, circuitBank, circuitCurvature, circuitElevation, circuitFrame, circuitHalf, circuitSurface } from './circuit.js';
import { CARS, carPerformance } from './cardynamics.js';
import { carCrash, carOverlap } from './carcrash.js';
import { createGT3Model, GT3, GT3_SEAT } from './gt3.js';
import { girlPersonality } from './girlpersonality.js';

/**
 * GT3 のレース（女の子の車と、流れ）。
 *
 * 女の子もピンクの GT3 で走る。車はコースの上を「曲がれる速さ」で走らせる：
 *   1m ごとの曲がり具合から、ダウンフォース込みで曲がれる速さを出し、手前からのブレーキと加速で詰めた
 *   速さの表を前もって作る。車の性能はプレイヤーの GT3 と同じ（speedTable）。走るときは、その表に向けて加減速する。
 *   走る線は、先のカーブの内側へ少し寄せる。前にプレイヤーがいたら、横へよけて抜く（よけられなければ待つ）。
 *
 * 流れ：グリッド（2.5 秒）→ 赤いランプが 5 つ点いて消えたらスタート → 3 周 → 結果。
 * そのあとは流して走る。プレイヤーがグリッドに止まって 2 秒待つと、もう一回。
 *
 * 女の子は運転席に座り、両手でハンドルを握る（屋根のある車なので、スカートは見えない）。
 */

const SEAT_TOP = 0.42;

/**
 * 女の子の車の速さ。**プレイヤーの車と同じ性能**（cardynamics.js の carPerformance が、CARS.gt3 を走らせて測った
 * 加速・ブレーキ・曲がる力）で、その限界の何割まで使うかだけが、子によって違う（girlpersonality.js の gt3）。
 * 限界まで使うと 1 周 70 秒ほど。
 * 追い上げるときも、この限界は超えない
 */
const FULL = { corner: 1, brake: 1, accel: 1 };
let perf = null;
const performanceOf = () => (perf ??= carPerformance(CARS.gt3));
const G = 9.8;
/** 坂で増える加速（下りが +、m/s²） */
const slopePull = (s) => (-G * (circuitElevation(s + 2) - circuitElevation(s - 2))) / 4;

/** 1m ごとの、女の子が出せる速さの表（style は性格の gt3。省くと、車の限界まで） */
export function speedTable(style = FULL) {
  const car = performanceOf();
  const n = Math.round(CIRCUIT_LENGTH);
  const v = new Float32Array(n);
  const bend = new Float32Array(n);
  const pull = new Float32Array(n);
  const lean = new Float32Array(n);   // 路面の横の傾きが、コーナーの内側へ引く力（m/s²。外へなら -）
  for (let i = 0; i < n; i++) {
    const k = circuitCurvature(i, 8);
    bend[i] = Math.abs(k);
    lean[i] = -Math.sign(k) * G * circuitBank(i);
    pull[i] = slopePull(i);
    // 曲がれる速さ：速いほどダウンフォースで踏ん張るので、上から下げて探す
    let w = car.top;
    while (w > 3 && w * w * bend[i] - lean[i] > car.corner(w) * style.corner) w -= 0.1;
    v[i] = w;
  }
  // 曲がっているあいだは、タイヤの残りの力でしか加減速できない
  const spare = (w, i) => Math.sqrt(Math.max(0, 1 - (Math.max(0, w * w * bend[i] - lean[i]) / car.corner(w)) ** 2));
  // 手前からブレーキ（うしろ向きに 2 周ぶん回して、つなぎ目もなめらかに）
  for (let pass = 0; pass < 2; pass++) {
    for (let i = n - 1; i >= 0; i--) {
      const w = v[(i + 1) % n];
      v[i] = Math.min(v[i], Math.sqrt(w * w + 2 * Math.max(0.5, car.brake(w) * style.brake * spare(w, i) - pull[i])));
    }
  }
  // 加速の限界（前向きに）
  for (let pass = 0; pass < 2; pass++) {
    for (let i = 0; i < n; i++) {
      const w = v[(i - 1 + n) % n];
      v[i] = Math.min(v[i], Math.sqrt(Math.max(9, w * w + 2 * (car.accel(w) * style.accel * spare(w, i) + pull[i]))));
    }
  }
  return v;
}
export function createGT3Race({ scene, character, playerCar, circuit, voice = null, style = girlPersonality().gt3 }) {
  const car = performanceOf();
  const table = speedTable(style);
  const limit = speedTable();   // 車の限界（追い上げるときに、ここへ近づける）
  const her = createGT3Model({ color: 0xf06aa8, accent: 0xffffff, number: '23' });
  her.root.name = 'gt3Her';
  scene.add(her.root);
  her.root.visible = false;
  const body = character.body;
  const driver = { get state() { return `gt3:${state}`; } };

  let state = 'off';      // off / grid / lights / race / done / free
  let timer = 0;
  let lightsHold = 0;
  let herS = 0;
  let herV = 0;
  let herLat = 0;
  // 当たって乱れたぶん：横へ流れる速さ（左が +、m/s）、道からの向きのずれ（左が +、rad）と、その変わる速さ
  let herSide = 0;
  let herTwist = 0;
  let herTwistV = 0;
  let herLap = 0;
  let herFinish = null;
  let playerLap = 0;
  let playerFinish = null;
  let playerPrevS = 0;
  let herPrevS = 0;
  let playerProgress = 0;
  let herProgress = 0;
  let clock = 0;
  let lapStart = 0;
  let bestLap = null;
  let lastLap = null;
  let lastPos = 0;
  let stillFor = 0;
  let lastLapSaid = false;
  // エンジン音のための、仮のギアとアクセル（女の子の車は速さの表で走らせていて、ギアを持たない）
  let herGear = 1;
  let herThrottle = 0;
  const f = { p: new THREE.Vector3(), t: new THREE.Vector3(), n: new THREE.Vector3() };
  const seat = new THREE.Vector3();
  const lh = new THREE.Vector3();
  const rh = new THREE.Vector3();
  const axis = new THREE.Vector3();
  const gaze = new THREE.Object3D();
  gaze.userData = { held: false, velocity: new THREE.Vector3() };

  // 画面の右上の表示（PC）
  // 文字の下に、コースの地図（自分 青・女の子 ピンク）
  const hud = document.createElement('div');
  hud.style.cssText = 'position:fixed;top:12px;right:12px;padding:8px 12px;background:rgba(10,14,24,.72);color:#fff;font:600 15px/1.5 sans-serif;border-radius:8px;display:none;z-index:5';
  const hudText = document.createElement('div');
  hudText.style.whiteSpace = 'pre';
  const hudMap = document.createElement('canvas');
  hudMap.width = 240;
  hudMap.height = 170;
  hudMap.style.cssText = 'display:block;margin:6px auto 0;width:240px;height:170px';
  hud.append(hudText, hudMap);
  document.body.appendChild(hud);
  let hudMapIn = 0;

  const wrapD = (d) => ((d + CIRCUIT_LENGTH / 2) % CIRCUIT_LENGTH + CIRCUIT_LENGTH) % CIRCUIT_LENGTH - CIRCUIT_LENGTH / 2;
  const fmt = (t) => (t === null ? '--' : `${Math.floor(t / 60)}:${(t % 60).toFixed(1).padStart(4, '0')}`);

  /** 枠の線に鼻先を合わせて並ぶ（circuit.js の枠。女の子が左の先頭、プレイヤーは右の 1 枠後ろ） */
  function gridSlots() {
    const nose = CIRCUIT.startAt - CIRCUIT.grid - 2.7;
    return { her: { s: nose, lat: 3 }, player: { s: nose - CIRCUIT.slot, lat: -3 } };
  }

  function placeHer(s, lat) {
    herS = s;
    herLat = lat;
    herV = herSide = herTwist = herTwistV = herThrottle = 0;
    herGear = 1;
    herPrevS = s;
    poseHer(0);
  }

  function poseHer(steer) {
    circuitFrame(herS, f);
    her.root.position.copy(f.p).addScaledVector(f.n, herLat).setY(CIRCUIT.origin.y + circuitSurface(herS, herLat));
    const yaw = Math.atan2(f.t.x, f.t.z);
    // お尻を流して走る子は、先の道の向きへ鼻先を向ける（速いほど。最大 12°）
    let slide = 0;
    if (style.drift && herV > 12) {
      circuitFrame(herS + 12, f);
      const turn = Math.atan2(f.t.x, f.t.z) - yaw;
      slide = THREE.MathUtils.clamp(Math.atan2(Math.sin(turn), Math.cos(turn)) * style.drift * Math.min(1, (herV - 12) / 12), -0.21, 0.21);
    }
    // 路面の坂と横の傾きに合わせて、車も傾ける
    const pitch = -Math.atan((circuitElevation(herS + 1.3) - circuitElevation(herS - 1.3)) / 2.6);
    her.root.rotation.set(pitch, yaw + slide + herTwist, Math.atan(circuitBank(herS, herLat)), 'YXZ');
    for (const w of her.wheels) {
      w.spin.rotation.x += 0;
      if (w.front) w.hold.rotation.y = steer * 0.4;
    }
    her.steering.rotation.z = steer * 1.2;
    her.root.updateMatrixWorld(true);
  }

  /** 始める（プレイヤーが GT3 に乗った）。女の子を運転席へ */
  function start() {
    const slots = gridSlots();
    playerCar.placeOnCircuit(slots.player.s, slots.player.lat);
    placeHer(slots.her.s, slots.her.lat);
    her.root.visible = true;
    body.drive(driver);
    body.setAttend(false);
    body.reach(null);
    body.setThrowPose(null);
    body.setCrouch(0);
    body.setBend(0);
    body.setSeat(1, 'kart');
    sitInCar();
    newRace();
    voice?.say('gt3Invite');
  }

  function newRace() {
    state = 'grid';
    timer = 0;
    herLap = 0;
    playerLap = 0;
    herFinish = null;
    playerFinish = null;
    herProgress = 0;
    playerProgress = 0;
    playerPrevS = playerCar.state.s;
    herPrevS = herS;
    lastLapSaid = false;
    circuit.setLights(0);
    playerCar.locked = true;
  }

  function stop() {
    if (state === 'off') return;
    state = 'off';
    her.root.visible = false;
    circuit.setLights(0);
    playerCar.locked = false;
    hud.style.display = 'none';
    body.reachHands(null);
    body.setGrip(0);
    body.setSeat(0, 'kart');
  }

  function sitInCar() {
    her.root.updateMatrixWorld(true);
    her.root.localToWorld(seat.set(GT3_SEAT.x, body.seatRootY(SEAT_TOP), GT3_SEAT.z));
    body.position.copy(seat);
    body.setYaw(her.root.rotation.y);
    body.setSeat(1, 'kart');
    her.steering.updateMatrixWorld(true);
    // ハンドルのローカル +X は車の右（gt3.js）。左手は -X の縁
    her.steering.localToWorld(lh.set(-0.16, 0, 0));
    her.steering.localToWorld(rh.set(0.16, 0, 0));
    axis.set(0, 1, 0).transformDirection(her.steering.matrixWorld);
    body.reachHands({ left: { target: lh, amount: 1, grip: axis, hang: true, thick: 0.022, rim: 0.16 }, right: { target: rh, amount: 1, grip: axis, hang: true, thick: 0.022, rim: 0.16 } });
    body.setGrip(1);
    // 前（と、ときどき横のプレイヤー）を見る
    gaze.position.copy(her.root.position).add(new THREE.Vector3(Math.sin(her.root.rotation.y) * 20, 1.1, Math.cos(her.root.rotation.y) * 20));
    character.watch(gaze);
  }

  /** そのギアでの回転数（プレイヤーの GT3 と同じギア比） */
  const herRpm = (gear) => (herV / GT3.wheelRadius) * CARS.gt3.ratios[gear - 1] * CARS.gt3.finalDrive * (60 / (Math.PI * 2));
  /** 回しきる手前で上げ、下のギアでも余裕があれば下げる */
  function shiftHer() {
    while (herGear < CARS.gt3.ratios.length && herRpm(herGear) > CARS.gt3.redline * 0.93) herGear++;
    while (herGear > 1 && herRpm(herGear - 1) < CARS.gt3.redline * 0.76) herGear--;
  }

  /** 女の子の車を 1 フレーム進める */
  function driveHer(dt, go) {
    const ps = playerCar.state.s;
    const pl = playerCar.state.lateral;
    // 大きく離したときだけ少し待ち、離されたら、車の限界へ近づけて追う（限界は超えない）
    const lead = herProgress - playerProgress;
    const at = Math.floor(herS) % table.length;
    const push = lead < -60 ? Math.min(1, 0.5 * style.chase) : 0;
    let want = go ? (table[at] + (limit[at] - table[at]) * push) * (lead > 150 ? 1 - 0.05 * style.wait : 1) : 0;
    // 走る線：先のカーブの内側へ
    const k = circuitCurvature(herS + 25, 12);
    let lineLat = THREE.MathUtils.clamp(k * 260, -4, 4);
    // 前のプレイヤー
    const ahead = wrapD(ps - herS);
    if (go && ahead > 0 && ahead < 14 * style.pass && Math.abs(pl - herLat) < 2.6) {
      const other = pl > 0 ? pl - 3.4 : pl + 3.4;
      if (Math.abs(other) < circuitHalf(herS) - 0.8) lineLat = other;
      else want = Math.min(want, Math.max(0, playerCar.state.speed - 0.5));
    }
    // 当たって乱れているあいだは、立て直しが先（寄せるのも踏むのも控える）
    const calm = Math.max(0, 1 - Math.abs(herTwist) * 5 - Math.abs(herSide) * 0.5);
    herLat += THREE.MathUtils.clamp(lineLat - herLat, -2.2 * style.pass * dt, 2.2 * style.pass * dt) * calm;
    const pull = slopePull(herS);
    const acc = Math.max(0, car.accel(herV) * (style.accel + (1 - style.accel) * push) + pull);
    const dv = THREE.MathUtils.clamp(want - herV, -Math.max(1, car.brake(herV) - pull) * dt, acc * calm * dt);
    herV += dv;
    // 速さを保つだけなら軽く踏み、出せる加速いっぱいなら全開。ブレーキのあいだは離す
    herThrottle = !go || dv < -0.5 * dt ? 0 : THREE.MathUtils.clamp(0.25 + (0.75 * dv) / Math.max(1e-4, acc * dt), 0, 1);
    shiftHer();
    recover(dt);
    herS = (herS + herV * dt) % CIRCUIT_LENGTH;
    poseHer(THREE.MathUtils.clamp(-k * 18 - herTwist * 2, -1, 1));
    for (const w of her.wheels) w.spin.rotation.x += (herV / GT3.wheelRadius) * dt;
  }

  /**
   * 女の子の車とプレイヤーの車の当たり（carcrash.js）。重なったら半分ずつ押し戻し、ぶつかった力で 2 台の速さと向きを変える。
   * 斜めや端に当たると、車の向きも変わる。プレイヤーの車は、そのままタイヤの計算で滑る（立て直しは運転しだい）。
   * 女の子の車は道に沿って走らせているので、道からのずれ（横の速さ herSide・向き herTwist）として持ち、少しずつ立て直す（recover）
   */
  const BOX = { halfL: 2.3, halfW: 1, mass: CARS.gt3.mass, inertia: CARS.gt3.inertia };
  const edge = () => circuitHalf(herS) - 1.1;
  let bumpSaidAt = -99;
  function collide() {
    const hp = her.root.position;
    const pp = playerCar.group.position;
    if (Math.abs(pp.y - hp.y) > 2 || Math.hypot(pp.x - hp.x, pp.z - hp.z) > 6) return false;
    circuitFrame(herS, f);
    const { t, n } = f;
    const d = playerCar.dynamics;
    const sin = Math.sin(playerCar.state.yaw);
    const cos = Math.cos(playerCar.state.yaw);
    const mine = { ...BOX, x: pp.x, z: pp.z, yaw: playerCar.state.yaw, vx: sin * playerCar.state.speed + cos * d.vy, vz: cos * playerCar.state.speed - sin * d.vy, r: d.r };
    const hers = { ...BOX, x: hp.x, z: hp.z, yaw: her.root.rotation.y, vx: t.x * herV + n.x * herSide, vz: t.z * herV + n.z * herSide, r: herTwistV };
    const hit = carOverlap(hers, mine);
    if (!hit) return false;
    // 押し戻す。女の子の車が道の端で止まったら、残りはプレイヤーの車が下がる
    const half = hit.depth / 2;
    const wantLat = herLat - (hit.n[0] * n.x + hit.n[1] * n.z) * half;
    const lat = THREE.MathUtils.clamp(wantLat, -edge(), edge());
    herS = (herS - (hit.n[0] * t.x + hit.n[1] * t.z) * half + CIRCUIT_LENGTH) % CIRCUIT_LENGTH;
    herLat = lat;
    const mineMove = half + Math.abs(wantLat - lat);
    pp.x += hit.n[0] * mineMove;
    pp.z += hit.n[1] * mineMove;
    const shock = carCrash(hers, mine, hit);
    if (shock > 0) {
      playerCar.takeHit(mine, shock);
      herV = Math.max(0, hers.vx * t.x + hers.vz * t.z);
      herSide = THREE.MathUtils.clamp(hers.vx * n.x + hers.vz * n.z, -6, 6);
      herTwistV = THREE.MathUtils.clamp(hers.r, -1.6, 1.6);
    }
    poseHer(0);
    if (shock > 2.5 && clock - bumpSaidAt > 5) {
      bumpSaidAt = clock;
      voice?.say('gt3Bump');
    }
    return true;
  }
  /** 当たったあとの立て直し：流れた横の速さはタイヤで止まり、向きは 1 秒ほどで道に戻る。横を向いているあいだは、タイヤがこすれて遅くなる */
  function recover(dt) {
    herTwistV += (-16 * herTwist - 6 * herTwistV) * dt;
    herTwist = THREE.MathUtils.clamp(herTwist + herTwistV * dt, -0.7, 0.7);
    herLat += herSide * dt;
    if (Math.abs(herLat) > edge()) { herLat = Math.sign(herLat) * edge(); herSide = 0; }
    herSide *= Math.exp(-dt / 0.3);
    herV = Math.max(0, herV - Math.abs(Math.sin(herTwist)) * 12 * Math.min(1, herV / 5) * dt);
  }
  function progress(prevS, s) { return wrapD(s - prevS); }
  function crossedStart(prevS, s) {
    const a = wrapD(prevS - CIRCUIT.startAt);
    const b = wrapD(s - CIRCUIT.startAt);
    return a < 0 && b >= 0 && b - a < 50;
  }

  /** グリッド（枠のあるあたり。信号が見える所）に止まっている秒数 */
  function onGrid(dt) {
    const d = wrapD(playerCar.state.s - CIRCUIT.startAt);
    stillFor = d < 6 - CIRCUIT.grid && d > -CIRCUIT.grid - 8 * CIRCUIT.slot && Math.abs(playerCar.state.speed) < 1 ? stillFor + dt : 0;
    return stillFor;
  }
  function restart() {
    stillFor = 0;
    const slots = gridSlots();
    placeHer(slots.her.s, slots.her.lat);
    newRace();
    voice?.say('gt3Again');
  }

  function update(dt) {
    if (state === 'off') return;
    clock += dt;
    timer += dt;
    const go = state === 'race' || state === 'done' || state === 'free';
    driveHer(dt, go);
    collide();
    sitInCar();
    const ps = playerCar.state.s;
    playerProgress += progress(playerPrevS, ps);
    herProgress += progress(herPrevS, herS);
    const playerCrossed = crossedStart(playerPrevS, ps);
    const herCrossed = crossedStart(herPrevS, herS);
    playerPrevS = ps;
    herPrevS = herS;

    switch (state) {
      case 'grid':
        if (timer > 2.5) { state = 'lights'; timer = 0; lightsHold = 0.6 + Math.random() * 0.8; voice?.say('gt3Grid'); }
        break;
      case 'lights': {
        const n = Math.min(5, Math.floor(timer / 0.8) + 1);
        circuit.setLights(n);
        if (timer > 4 + lightsHold) {
          circuit.setLights(0);
          state = 'race';
          timer = 0;
          lapStart = clock;
          playerCar.locked = false;
          voice?.say('gt3Go');
        }
        break;
      }
      case 'race': {
        // 途中でやめてグリッドに戻り、3 秒止まっていても、やり直す（前は 3 周走り切らないと
        // 「もう一回」にならず、グリッドに並んでもレースが始まらなかった）
        if (timer > 8 && onGrid(dt) > 3) { restart(); break; }
        // 周は走った道のりで確かめる（並ぶ所が線より手前なので、ゆっくり出ると、スタートで線を越えたのを 1 周と数えた）
        if (playerCrossed && playerProgress > CIRCUIT_LENGTH * (playerLap + 0.5)) {
          playerLap++;
          lastLap = clock - lapStart;
          if (playerLap > 0 && (bestLap === null || lastLap < bestLap)) bestLap = lastLap;
          lapStart = clock;
          if (playerLap >= CIRCUIT.laps && playerFinish === null) playerFinish = clock;
          if (playerLap === CIRCUIT.laps - 1 && !lastLapSaid) { voice?.say('gt3LastLap'); lastLapSaid = true; }
        }
        if (herCrossed && herProgress > CIRCUIT_LENGTH * (herLap + 0.5)) {
          herLap++;
          if (herLap >= CIRCUIT.laps && herFinish === null) herFinish = clock;
        }
        // 抜いた・抜かれた
        const pos = herProgress > playerProgress ? 2 : 1;
        if (lastPos && pos !== lastPos) voice?.say(pos === 2 ? 'gt3Pass' : 'gt3Overtaken', { chance: 0.8 });
        lastPos = pos;
        if (playerFinish !== null && (herFinish !== null || clock - playerFinish > 12)) {
          const won = herFinish === null || playerFinish < herFinish;
          voice?.say(won ? 'gt3Lose' : 'gt3Win');
          state = 'done';
          timer = 0;
        }
        break;
      }
      case 'done':
        if (timer > 6) state = 'free';
        break;
      case 'free': {
        // グリッドに止まって 2 秒で、もう一回
        if (onGrid(dt) > 2) restart();
        break;
      }
      default:
        break;
    }
    // 表示
    const pos = herProgress > playerProgress ? 2 : 1;
    const lapText = state === 'grid' || state === 'lights' ? 'スタート前' : state === 'race' ? `周 ${Math.min(CIRCUIT.laps, playerLap + 1)}/${CIRCUIT.laps}` : 'ゴール';
    playerCar.setHud(lapText, state === 'race' ? `${pos}位` : '');
    playerCar.setLapTimes({ current: state === 'race' ? clock - lapStart : null, last: lastLap, best: bestLap });
    hud.style.display = '';
    // 地図（車内の画面と PC の右上）。女の子の車はコースにいるあいだだけ
    playerCar.setMapCars(her.root.visible ? [{ s: herS, color: '#ff6ab0' }] : []);
    hudMapIn -= dt;
    if (hudMapIn < 0) {
      hudMapIn = 0.1;
      const c = hudMap.getContext('2d');
      c.clearRect(0, 0, hudMap.width, hudMap.height);
      playerCar.circuitMap.draw(c, 0, 0, hudMap.width, hudMap.height, [
        ...(her.root.visible ? [{ s: herS, color: '#ff6ab0' }] : []),
        { s: playerCar.state.s, color: '#3a8aff', me: true },
      ]);
    }
    hudText.textContent = `GTレース　${lapText}　${state === 'race' ? `${pos}位` : ''}\n`
      + `いまの周 ${state === 'race' ? fmt(clock - lapStart) : '--'}　前の周 ${fmt(lastLap)}　ベスト ${fmt(bestLap)}\n`
      + `${playerCar.state.reverse ? 'R' : playerCar.state.gear} 速　${Math.round(Math.abs(playerCar.state.speed) * 3.6)} km/h　${playerCar.state.auto ? 'AT（Q で MT）' : 'MT（Q で AT）'}`
      + (state === 'free' ? '\nグリッドに止まって 2 秒待つと、もう一回' : '')
      + (state === 'race' && stillFor > 0.5 ? '\nグリッドに止まっていると、やり直します…' : '');
  }

  return {
    start,
    stop,
    update,
    get state() { return state; },
    get active() { return state !== 'off'; },
    get locked() { return state === 'grid' || state === 'lights'; },
    get herCar() { return her; },
    get herS() { return herS; },
    get herSpeed() { return herV; },
    /** エンジン音のための回転とアクセル（0〜1）。走り出しは、半クラッチのぶん回転を上げる（gt3.js と同じ） */
    get herEngine() {
      const { idle, redline } = CARS.gt3;
      const launch = herGear === 1 ? idle + herThrottle * 3800 * Math.max(0, 1 - herV / 12) : idle;
      return { rpm: THREE.MathUtils.clamp((Math.max(herRpm(herGear), launch) - idle) / (redline - idle), 0, 1), throttle: herThrottle, gear: herGear };
    },
    /** 当たって乱れたぶん（検証用） */
    get herUpset() { return { lat: herLat, side: herSide, twist: herTwist }; },
    get laps() { return { player: playerLap, her: herLap }; },
    get position() { return herProgress > playerProgress ? 2 : 1; },
    /** 検証用 */
    get table() { return table; },
    debugSkipLights() { if (state === 'grid' || state === 'lights') { timer = 99; state = 'lights'; lightsHold = 0; } },
  };
}
