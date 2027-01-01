/**
 * 空の風（セスナ）と、小さな飛行機の手ごたえの計算。three.js を使わない。
 *
 * 風は、いつも吹いている分（西寄りから東へ、岸へ向かって少し南へ）と、強弱・上下の揺れを重ねる。地面の近くは弱い。
 */
const clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, v));
const smooth = (t) => { const c = clamp(t, 0, 1); return c * c * (3 - 2 * c); };
/** 風の向かう先（ワールド。東と南） */
export const WIND_TOWARD = { x: 0.83, z: 0.56 };

/**
 * @param {number} time 秒  @param {number} height 地面からの高さ（m）  @param {number} strength 0〜1
 * @returns {{ x: number, z: number, up: number, roll: number }} 風の速さ（m/s）と上下の流れ（m/s）、機体を傾ける強さ（-1〜1 くらい）
 */
export function windAt(time, height, strength) {
  const k = strength * (0.35 + 0.65 * smooth(height / 60));
  // 周期のそろわない波を重ねて、くり返しに感じないようにする
  const gust = 0.5 * Math.sin(time * 0.43) + 0.3 * Math.sin(time * 1.07 + 1.3) + 0.2 * Math.sin(time * 2.3 + 0.4);
  const bump = 0.6 * Math.sin(time * 0.61 + 2) + 0.4 * Math.sin(time * 1.47 + 0.7);
  const speed = 5 * (1 + 0.45 * gust) * k;
  return {
    x: WIND_TOWARD.x * speed,
    z: WIND_TOWARD.z * speed,
    up: 1.3 * bump * k * smooth(height / 25),
    roll: (0.6 * Math.sin(time * 0.83 + 0.9) + 0.4 * Math.sin(time * 1.9 + 2.2)) * k * smooth(height / 15),
  };
}

/**
 * 地面の近くの浮き：翼の幅（11m）より低く飛ぶと、翼の下の空気が逃げにくくなって沈みにくい。
 * 0 = 高い所、1 = 地面すれすれ
 */
export const groundEffect = (height) => 1 - smooth(height / 11);