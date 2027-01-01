/**
 * ビリヤードの球の動き（three に頼らない。画面なしで測れる：scripts/billiards.mjs）。
 *
 * 座標は台のローカル：x は長い向き、z は短い向き、y は上。速さ v（m/s）と、回転 w（rad/s）を別々に持つ。
 * - 突いた球は、はじめ羅紗の上を滑る。羅紗との摩擦で回り出し、回転と速さが合うと転がる
 * - 手球の上を突くと前へ回りながら進み、的球に当てたあとも進む（押し球）。下を突くと逆に回り、当てたあと戻る（引き球）。
 *   真ん中を近くから強く突くと、当てた所で止まる
 * - 左右を突くと横に回り（ひねり）、クッションではね返る向きが変わる
 *
 * 助け：球どうしの摩擦（ひねりで的球の向きがずれる）・ひねりで手球が曲がる動きは入れない。狙いの線のとおりに進み、当たる。
 */
export const BALL = {
  R: 0.028575,
  slide: 0.2,          // 滑っているときの、羅紗の摩擦係数
  roll: 0.14,          // 転がり抵抗（m/s²）
  drag: 0.1,           // 速さに比例する減速（/s）
  spinDown: 9,         // ひねりが弱まる速さ（rad/s²）
  bounce: 0.95,        // 球どうしのはね返り
  cushion: 0.75,       // クッションのはね返り
  along: 0.92,         // クッションに沿う速さの残り
  carry: 0.5,          // クッションのあとに残る、押し・引きの回転の割合
  side: 0.25,          // ひねりが、クッションに沿う速さに変わる割合
  strike: 1.3,         // 突く強さ → 出だしの速さ（滑って失うぶんを足して、進む距離を保つ）
  most: 0.5,           // 突ける所の限り（半径に対する割合。これより外は、本物ではキューが滑る）
};
const G = 9.8;
const { R } = BALL;

export const still = () => ({ vx: 0, vz: 0, wx: 0, wy: 0, wz: 0 });
/** 羅紗に触れている点の滑る速さ（0 なら転がっている） */
export const slipOf = (b) => Math.hypot(b.vx + b.wz * R, b.vz - b.wx * R);
export const isMoving = (b) => b.vx !== 0 || b.vz !== 0 || b.wx !== 0 || b.wz !== 0;

/**
 * 突く。(dx, dz) は向き（長さ 1）、side は右・up は上（手球の半径に対する割合。中心が 0）
 */
export function strike(b, dx, dz, speed, side = 0, up = 0) {
  const off = Math.hypot(side, up);
  const k = off > BALL.most ? BALL.most / off : 1;
  const v = speed * BALL.strike;
  const w = (2.5 * v) / R;
  b.vx = dx * v;
  b.vz = dz * v;
  b.wx = w * up * k * dz;
  b.wz = -w * up * k * dx;
  b.wy = w * side * k;
}

/** h 秒ぶん、滑り・転がりで速さと回転を変えて、進める */
export function roll(b, h) {
  const ux = b.vx + b.wz * R;
  const uz = b.vz - b.wx * R;
  const u = Math.hypot(ux, uz);
  const ox = b.vx;
  const oz = b.vz;
  // 滑りは、球の重さと形から 3.5 × 摩擦 で減る
  const lose = 3.5 * BALL.slide * G * h;
  if (u > lose) {
    const k = (BALL.slide * G * h) / u;
    b.vx -= ux * k;
    b.vz -= uz * k;
    b.wx += (2.5 * uz * k) / R;
    b.wz -= (2.5 * ux * k) / R;
  } else {
    b.vx -= (ux * 2) / 7;
    b.vz -= (uz * 2) / 7;
    const v = Math.hypot(b.vx, b.vz);
    const nv = v - (BALL.roll + BALL.drag * v) * h;
    if (nv < 0.004) Object.assign(b, still());
    else {
      b.vx *= nv / v;
      b.vz *= nv / v;
      b.wx = b.vz / R;
      b.wz = -b.vx / R;
    }
  }
  b.wy = Math.sign(b.wy) * Math.max(0, Math.abs(b.wy) - BALL.spinDown * h);
  b.x += ((ox + b.vx) / 2) * h;
  b.z += ((oz + b.vz) / 2) * h;
}

/** 球どうし。当たったら、近づく速さ（m/s）を返す（当たらなければ 0） */
export function collide(a, b) {
  const dx = b.x - a.x;
  const dz = b.z - a.z;
  const dd = dx * dx + dz * dz;
  if (dd >= 4 * R * R || dd < 1e-12) return 0;
  const d = Math.sqrt(dd);
  const nx = dx / d;
  const nz = dz / d;
  // 重なりを半分ずつ戻す
  const push = R - d / 2;
  a.x -= nx * push; a.z -= nz * push;
  b.x += nx * push; b.z += nz * push;
  const rel = (a.vx - b.vx) * nx + (a.vz - b.vz) * nz;
  if (rel <= 0) return 0;
  const j = (rel * (1 + BALL.bounce)) / 2;
  a.vx -= j * nx; a.vz -= j * nz;
  b.vx += j * nx; b.vz += j * nz;
  return rel;
}

/** クッションではね返る。(nx, nz) は台の内への向き。ぶつかった速さを返す（離れていくところなら 0） */
export function rebound(b, nx, nz) {
  const into = -(b.vx * nx + b.vz * nz);
  if (into <= 0) return 0;
  // はね返る前の、押し・引きの回転（転がりより余分なぶん）
  const ux = b.vx + b.wz * R;
  const uz = b.vz - b.wx * R;
  const along = (b.vx * -nz + b.vz * nx) * BALL.along;
  // ひねり：クッションに触れている所の回る速さが、沿う速さに変わる
  const limit = BALL.side * (1 + BALL.cushion) * into;
  const kick = Math.max(-limit, Math.min(limit, -b.wy * R * BALL.side));
  b.wy += (kick * 2.5) / R;
  const t = along + kick;
  b.vx = nx * into * BALL.cushion - nz * t;
  b.vz = nz * into * BALL.cushion + nx * t;
  b.wz = (ux * BALL.carry - b.vx) / R;
  b.wx = (b.vz - uz * BALL.carry) / R;
  return into;
}
