/**
 * 車の動き（GT3・Lexus）。three.js を使わない、数だけの計算。gt3.js が 1 フレームに 1 回 step() を呼ぶ。
 *
 * 前後 2 輪にまとめた模型（いわゆる自転車モデル）を、1/240 秒ずつ進める。
 *   - タイヤの横の力は、向きと進む方向のずれ（滑り角）から決まる。7° ほどで最大になり、それより滑ると少し落ちる
 *   - 加速すると後ろ、ブレーキでは前へ荷重が移る。荷重の乗ったタイヤほど踏ん張る（ブレーキを残すと曲がりやすく、
 *     アクセルを踏むと外へふくらむ。急に離すと内を向く）
 *   - 後輪駆動。前後の力と横の力は、合わせて 1 つのタイヤの限界を分け合う
 *   - 本物の GT3 と同じく、空回りを抑える装置（TC）と、ブレーキのロックを抑える装置（ABS）が付く
 *
 * 向き：x が前、y が左。yaw は左回りが +（gt3.js の group.rotation.y と同じ）。
 */
export const CAR = {
  a: 1.6,          // 重心から前輪・後輪まで（m）。エンジンが後ろなので、重心も後ろ寄り
  b: 1.1,
  cgHeight: 0.44,
  inertia: 1950,   // 向きを変えるときの重さ（kg·m²）
  downforce: 3.0,  // CL·A
  drag: 0.9,       // Cd·A
  aeroFront: 0.38, // ダウンフォースのうち、前輪に乗るぶん
  muFront: 0.98,   // 前をわずかに弱く（限界では、回るより先に外へふくらむ）
  muRear: 1.05,
  handbrake: 0.6,
};
const STEP = 1 / 240;
const RHO = 1.2;
const G = 9.8;
/** タイヤの横の力の山（滑り角 rad）と形 */
const SHAPE = 1.4;
const PEAK_FRONT = 0.125;
const PEAK_REAR = 0.112;
const TIP = Math.tan(Math.PI / (2 * SHAPE));
const curve = (alpha, peak) => Math.sin(SHAPE * Math.atan((alpha / peak) * TIP));
const clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, v));
const smooth = (t) => { const c = clamp(t, 0, 1); return c * c * (3 - 2 * c); };

export function createCarDynamics({ mass, wheelBase, mu }) {
  const s = {
    vx: 0, vy: 0, r: 0,       // 前・左の速さ（m/s）、向きの変わる速さ（rad/s）
    ax: 0, ay: 0,             // 体に感じる前後・左右の加速度（m/s²、なめらかにしたもの）
    slipFront: 0, slipRear: 0,
    dx: 0, dy: 0, dyaw: 0,    // このフレームで動いた量（前・左・向き。はじめの向きから見て）
  };

  function reset(speed = 0) {
    s.vx = speed;
    s.vy = s.r = s.ax = s.ay = s.slipFront = s.slipRear = 0;
  }

  /** いまの速さで出せる横の加速度の限り（m/s²） */
  const latLimit = (v, grip = 1) => (grip * mu * (mass * G + 0.5 * RHO * CAR.downforce * v * v)) / mass;

  /**
   * キー・スティック・VR の手で切れる最大の角度（rad）。いっぱいに切ると、ちょうどタイヤの限界で曲がる。
   * （ハンコンは、切った角度そのまま）
   */
  const steerLimit = (v) => Math.min(0.5, (wheelBase * latLimit(v)) / Math.max(1, v * v) + 0.05);

  /**
   * 1 フレーム進める。
   * @param {number} dt
   * @param {{ delta: number, drive: number, engineBrake: number, brake: number, handbrake: number,
   *   grip: number, rolling: number, slope: number, assist: number, reverse: boolean }} c
   *   delta 前輪の角度（左が +）、drive 駆動力（N。R では負）、brake・handbrake 0〜1、grip 路面のすべりやすさ（1 = 舗装）、
   *   rolling 転がりの抵抗（N）、slope 坂（上りが +、rad）、assist 立て直しの助け（0〜1）
   */
  function step(dt, c) {
    const n = Math.max(1, Math.ceil(dt / STEP));
    const h = dt / n;
    s.dx = s.dy = s.dyaw = 0;
    for (let i = 0; i < n; i++) advance(h, c);
  }

  function advance(h, c) {
    const L = wheelBase;
    const v = Math.abs(s.vx);
    const lift = 0.5 * RHO * CAR.downforce * v * v;
    const shift = (mass * s.ax * CAR.cgHeight) / L;
    const loadF = Math.max(300, (mass * G * CAR.b) / L + lift * CAR.aeroFront - shift);
    const loadR = Math.max(300, (mass * G * CAR.a) / L + lift * (1 - CAR.aeroFront) + shift);
    // 荷重が増えるほど、増えたぶんほどには踏ん張らない
    const maxF = c.grip * mu * CAR.muFront * loadF * (1 - 0.04 * (loadF / 6400 - 1));
    const maxR = c.grip * mu * CAR.muRear * loadR * (1 - 0.04 * (loadR / 6400 - 1));

    // 滑り角
    const vs = Math.max(3, v);
    const slipF = c.delta - Math.atan2(s.vy + CAR.a * s.r, vs);
    const slipR = -Math.atan2(s.vy - CAR.b * s.r, vs);
    s.slipFront = slipF;
    s.slipRear = slipR;

    // 前後の力。横に使っているぶんを残して、その中で駆動・ブレーキをかける（TC・ABS）
    const roomF = Math.sqrt(1 - Math.min(0.75, (slipF / PEAK_FRONT) ** 2 * 0.75));
    const roomR = Math.sqrt(1 - Math.min(0.88, (slipR / PEAK_REAR) ** 2 * 0.88));
    const dir = Math.sign(s.vx);
    let fxF = -dir * c.brake * maxF * 0.97 * roomF;
    let fxR = c.drive > 0 ? Math.min(c.drive, maxR * 0.95 * roomR) : Math.max(c.drive, -maxR * 0.8);
    fxR -= dir * Math.min(maxR * 0.95 * roomR, c.brake * maxR * 0.93 * roomR + c.engineBrake);
    let sideR = 1;
    if (c.handbrake > 0.05) {
      // 後輪だけを止める。横に踏ん張れなくなって、後ろが流れる
      fxR = fxR * (1 - c.handbrake) - dir * maxR * CAR.handbrake * c.handbrake;
      sideR = 1 - 0.6 * c.handbrake;
    }
    const leftF = Math.sqrt(Math.max(0.05, 1 - (fxF / maxF) ** 2));
    const leftR = Math.sqrt(Math.max(0.05, 1 - (fxR / maxR) ** 2));
    const fyF = maxF * leftF * curve(slipF, PEAK_FRONT);
    const fyR = maxR * leftR * sideR * curve(slipR, PEAK_REAR);

    const cos = Math.cos(c.delta);
    const sin = Math.sin(c.delta);
    const resist = dir * (0.5 * RHO * CAR.drag * v * v + c.rolling);
    const forceX = fxF * cos - fyF * sin + fxR - resist - mass * G * Math.sin(c.slope);
    const forceY = fyF * cos + fxF * sin + fyR;
    // 立て直しの助け：大きく横を向いたら、進む方向へ向きを戻す
    const beta = v > 4 ? Math.atan2(s.vy, v) : 0;
    const over = Math.max(0, Math.abs(beta) - 0.1) * Math.sign(beta);
    const moment = CAR.a * (fyF * cos + fxF * sin) - CAR.b * fyR + c.assist * (over * 90000 - (over ? s.r * 2500 : 0));

    const was = s.vx;
    let vx = s.vx + (forceX / mass + s.vy * s.r) * h;
    // ブレーキや抵抗で止まったら、そこで止まる（逆へは動き出さない）
    if (was !== 0 && Math.sign(vx) !== Math.sign(was) && Math.abs(c.drive) < 1) vx = 0;
    if (was === 0 && Math.abs(c.drive) < 1) vx = 0;
    vx = c.reverse ? clamp(vx, -8, 0) : Math.max(0, vx);
    const vyDyn = s.vy + (forceY / mass - s.vx * s.r) * h;
    const rDyn = s.r + (moment / CAR.inertia) * h;
    // ごくゆっくりのときはタイヤが滑らないので、切った向きのとおりに曲がる
    const w = vx > 0 ? smooth((vx - 3) / 5) : 0;
    const rKin = (vx * Math.tan(c.delta)) / L;
    s.vx = vx;
    s.r = rKin + (rDyn - rKin) * w;
    s.vy = rKin * CAR.b + (vyDyn - rKin * CAR.b) * w;

    const k = Math.min(1, h * 14);
    s.ax += ((vx - was) / h - s.vy * s.r - s.ax) * k;
    s.ay += ((w > 0.5 ? forceY / mass : vx * s.r) - s.ay) * k;

    const cosY = Math.cos(s.dyaw);
    const sinY = Math.sin(s.dyaw);
    s.dx += (s.vx * cosY - s.vy * sinY) * h;
    s.dy += (s.vx * sinY + s.vy * cosY) * h;
    s.dyaw += s.r * h;
  }

  return { state: s, step, reset, latLimit, steerLimit };
}
