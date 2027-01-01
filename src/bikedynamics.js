/**
 * ポケバイの走り。three.js を使わない、数だけの計算。bike.js が 1 フレームに 1 回 step() を呼ぶ。
 *
 *   - 曲がる：ハンドルを入れると、まず車体が傾き、傾いた深さのぶんだけ曲がる（向きの変わる速さ = g × tan(傾き) ÷ 速さ）。
 *     右から左へ切り返すときは、いったん起きてから反対へ倒れるので、少し早めに入れる。歩くくらいの速さでは、切った角度のとおりに曲がる
 *   - 踏ん張り：前後（加速・ブレーキ）と横で、タイヤの限界を分け合う。深く倒したまま強くブレーキをかけると、横の踏ん張りが
 *     足りなくなり、車体が起きて外へふくらむ。芝では限界が下がる
 *   - サイドブレーキ：後輪が止まって、お尻が外へ流れる。離すと戻る。転ばない
 *
 * 向き：x が前。yaw・傾き・ハンドルは、左が +。
 */
export const BIKE_TUNE = {
  wheelBase: 0.78,
  mu: 0.98,
  grassMu: 0.6,
  leanMax: 0.66,       // いちばん深い傾き（rad。38°）
  leanSpeed: 7.5,      // 傾く速さ（大きいほど、ひらりと倒れる）
  leanDamp: 0.85,
  steerMax: 0.5,       // ゆっくりのときの前輪の切れ角（rad）
  brakeMax: 7.2,       // ブレーキの強さ（m/s²）
  slideMax: 0.5,       // お尻の流れの上限（rad）
};
const STEP = 1 / 240;
const G = 9.8;
const clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, v));
const smooth = (t) => { const c = clamp(t, 0, 1); return c * c * (3 - 2 * c); };

export function createBikeDynamics(T = BIKE_TUNE) {
  const s = {
    v: 0,
    lean: 0, leanRate: 0,
    slide: 0,          // お尻の流れ（車の向き − 進む向き。rad）
    use: 0,            // タイヤの限界をどれだけ使っているか（1 = いっぱい）
    wide: 0,           // 曲がりきれずに、外へふくらんでいる度合い（0〜1）
    ax: 0,             // 体に感じる前後の加速度（なめらかにしたもの）
    course: 0,         // このフレームで、進む向きが変わった量（rad）
    dist: 0,           // このフレームで進んだ距離（m）
    front: 0,          // 前輪の切れ角（見た目。倒し始めに、一瞬だけ反対へ切れる）
  };
  function reset() { for (const k of Object.keys(s)) s[k] = 0; }

  /** その速さで、ハンドルをいっぱいに入れたときの傾き（rad） */
  const leanFor = (v) => Math.min(T.leanMax, Math.atan((v * v * Math.tan(T.steerMax)) / T.wheelBase / G));

  /**
   * @param {number} dt
   * @param {{ steer: number, drive: number, brake: number, drag: number, handbrake: number, grass: boolean, creep: number }} c
   *   steer -1〜1、drive 加速（m/s²。バックは負）、brake・handbrake 0〜1、drag 転がりの抵抗（m/s²）、
   *   creep 止まりかけでも向きを変えるための速さ（m/s。壁に当たって止まったときに抜け出せるように）
   */
  function step(dt, c) {
    s.course = s.dist = 0;
    const n = Math.max(1, Math.ceil(dt / STEP - 1e-6));
    const h = dt / n;
    const most = (c.grass ? T.grassMu : T.mu) * G;
    for (let i = 0; i < n; i++) {
      const v = Math.abs(s.v);
      // ブレーキ（前後の力は、タイヤの限界まで）
      const stop = Math.min(most * 0.95, T.brakeMax * c.brake + 2.6 * c.handbrake);
      let next = s.v + c.drive * h;
      const slow = (stop * (v > 0.02 ? 1 : 0) + c.drag) * h;
      next = Math.abs(next) <= slow && Math.abs(c.drive) < 0.01 ? 0 : next - Math.sign(next) * Math.min(Math.abs(next), slow);
      const ax = (next - s.v) / h;
      s.v = next;
      s.ax += (ax - s.ax) * Math.min(1, h * 14);

      // 横に残っている踏ん張り。サイドブレーキで後輪が止まっていると、さらに減る
      const side = Math.sqrt(Math.max((most * 0.3) ** 2, most ** 2 - ax * ax)) * (1 - 0.25 * c.handbrake);
      const need = G * Math.tan(Math.abs(s.lean));
      const hold = Math.atan(side / G);
      s.use = Math.hypot(need, ax) / most;

      // 傾き：乗っている人が、行きたい深さまで倒す。踏ん張れる深さより倒れていたら、起こす
      const want = c.steer * Math.min(leanFor(v), hold);
      s.leanRate += (T.leanSpeed ** 2 * (want - s.lean) - 2 * T.leanDamp * T.leanSpeed * s.leanRate) * h;
      s.lean += s.leanRate * h;

      // 曲がる：傾きのぶんだけ。足りなければ外へふくらむ
      const over = Math.max(0, need - side);
      s.wide += (Math.min(1, over / 2) - s.wide) * Math.min(1, h * 12);
      const pull = Math.sign(s.lean) * Math.min(need, side);
      const leaning = pull / Math.max(v, 0.5);
      const turning = (Math.sign(s.v || 1) * Math.max(v, c.creep) * Math.tan(c.steer * T.steerMax)) / T.wheelBase;
      const k = s.v < 0 ? 0 : smooth((v - 1) / 1.6);
      const rate = turning + (leaning - turning) * k;

      // お尻の流れ
      const out = k * (c.handbrake * 0.55 * Math.min(1, need / 3) + s.wide * 0.18) * Math.sign(s.lean || c.steer);
      s.slide += (clamp(out, -T.slideMax, T.slideMax) - s.slide) * Math.min(1, h * (Math.abs(out) > Math.abs(s.slide) ? 5 : 7));
      s.course += rate * h;
      s.dist += s.v * h;
      const roll = clamp(Math.atan((rate * T.wheelBase) / Math.max(v, 0.6)), -T.steerMax, T.steerMax);
      s.front = (1 - k) * c.steer * T.steerMax + k * (roll - s.leanRate * 0.045 - s.slide * 0.8);
    }
  }

  /** タイヤの鳴き（audio.js の createTireSound）。小さなタイヤなので、高くて小さい */
  function squeal(grass) {
    if (grass) return { front: 0, rear: 0, pitch: 1150, loud: 0.5 };
    const moving = smooth((Math.abs(s.v) - 1) / 2);
    const near = smooth((s.use - 0.82) / 0.3);
    return { front: moving * Math.max(near * 0.6, s.wide), rear: moving * Math.max(near * 0.5, smooth((Math.abs(s.slide) - 0.06) / 0.25)), pitch: 1150, loud: 0.5 };
  }
  return { state: s, step, reset, leanFor, squeal };
}