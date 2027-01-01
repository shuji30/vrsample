/**
 * 船の上下と傾き（ジェットスキー・クルーザー）。three.js を使わない、数だけの計算。
 *
 * 船体の前・後ろ・左・右の 4 か所で、波の高さから浮く力を出す。深く沈んだ所ほど強く押し上げられ、水から出た所は押されない。
 * だから、速く波に乗り上げると船体が水を離れて跳び（air）、重さで落ちて着水する。
 * 進む速さや向きは、ここでは扱わない（jetski.js・cruiser.js）。
 */
export const HULLS = {
  /** 軽くて短い：波ごとに上下し、速いと跳ねる */
  jetski: { bow: 1.2, stern: 1.2, side: 0.5, draft: 0.24, damp: 5.5, turnPitch: 1.0, turnRoll: 0.55, pitchMax: 0.3, rollMax: 0.28 },
  /** 重くて長い：短い波はならして、大きなうねりにだけゆっくり乗る */
  cruiser: { bow: 5.2, stern: 4.6, side: 1.6, draft: 0.62, damp: 4.6, turnPitch: 3.6, turnRoll: 1.5, pitchMax: 0.1, rollMax: 0.1 },
};
const STEP = 1 / 240;
const G = 9.8;
const clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, v));

/** @param {typeof HULLS.jetski} H */
export function createBoatMotion(H) {
  // [前へ, 左へ]
  const points = [[H.bow, 0], [-H.stern, 0], [0, H.side], [0, -H.side]];
  const s = {
    y: 0,        // 上下（m。静かな水に浮いている高さから）
    vy: 0,
    pitch: 0,    // 前が上がると +（rad）
    roll: 0,     // 左が上がると +（rad）
    wp: 0, wr: 0,
    air: 0,      // 水を離れている時間（秒）
    landed: 0,   // このコマで着水した速さ（m/s。していなければ 0）
  };
  let last = null;

  function reset() { s.y = s.vy = s.pitch = s.roll = s.wp = s.wr = s.air = s.landed = 0; last = null; }

  /**
   * 1 フレーム進める。
   * @param {number} dt
   * @param {(ahead: number, left: number) => number} height 船体の上の点（前へ・左へ何 m）での、波の高さ
   * @param {number} [plane] 滑走の度合い（0〜1）。速いと船体が水の上へ乗り、波の形にじかに当たる（硬く突き上げられて、跳ねやすい）
   */
  function step(dt, height, plane = 0) {
    const draft = H.draft * (1 - 0.6 * plane);
    const now = points.map(([a, l]) => height(a, l));
    last ??= now;
    s.landed = 0;
    if (!(dt > 0)) return;
    const n = Math.max(1, Math.ceil(dt / STEP - 1e-6));
    const h = dt / n;
    const speed = now.map((v, i) => clamp((v - last[i]) / dt, -6, 6));
    for (let k = 1; k <= n; k++) {
      let lift = 0;
      let mp = 0;
      let mr = 0;
      let wet = false;
      for (let i = 0; i < 4; i++) {
        const [a, l] = points[i];
        const water = last[i] + ((now[i] - last[i]) * k) / n;
        const sunk = water - (s.y + a * s.pitch + l * s.roll) + draft;
        if (sunk <= 0) continue;
        wet = true;
        const f = Math.max(0, G * Math.min(sunk / draft, 3) + H.damp * (speed[i] - (s.vy + a * s.wp + l * s.wr)));
        lift += f / 4;
        mp += (f * a) / 4;
        mr += (f * l) / 4;
      }
      if (wet) { if (s.air > 0.12) s.landed = Math.max(s.landed, -s.vy); s.air = 0; } else s.air += h;
      s.vy += (lift - G) * h;
      s.wp += (mp / H.turnPitch ** 2 - 1.2 * s.wp) * h;
      s.wr += (mr / H.turnRoll ** 2 - 1.2 * s.wr) * h;
      s.y += s.vy * h;
      s.pitch += s.wp * h;
      s.roll += s.wr * h;
      if (Math.abs(s.pitch) > H.pitchMax) { s.pitch = clamp(s.pitch, -H.pitchMax, H.pitchMax); s.wp *= 0.5; }
      if (Math.abs(s.roll) > H.rollMax) { s.roll = clamp(s.roll, -H.rollMax, H.rollMax); s.wr *= 0.5; }
    }
    last = now;
  }
  return { state: s, step, reset };
}

/** 目に伝える上下：小さな動きはそのまま share の割合で、大きな動きは most（m）までに抑える */
export const softHeave = (y, share, most) => most * Math.tanh((y * share) / most);