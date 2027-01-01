/**
 * 車どうしの当たり（GT3 のレース。gt3race.js）。three.js を使わない、数だけの計算。
 *
 * 2 台を、上から見た四角い箱として扱う。重なっていたら、
 *   - 重なりのいちばん浅い向きへ、半分ずつ押し戻す量を出す
 *   - 当たった所での速さの差から、力積（ぶつかる力）を出し、2 台の速さと、向きの変わる速さを変える。
 *     車の端に当たるほど、向きが変わる。箱の面に沿っては、こすれるぶんだけ引きずる
 *
 * 車：{ x, z, yaw, vx, vz, r, mass, inertia, halfL, halfW }（ワールド。yaw は 0 で +Z を向き、左回りが +。r は向きの変わる速さ）
 */
const BOUNCE = 0.15;     // はね返り（車体はつぶれるので小さい）
const SCRAPE = 0.25;     // こすれる力（押す力に対する割合）

const forward = (c) => [Math.sin(c.yaw), Math.cos(c.yaw)];
const left = (c) => [Math.cos(c.yaw), -Math.sin(c.yaw)];
const dot = (a, b) => a[0] * b[0] + a[1] * b[1];
/** 箱を向き n に映したときの、中心からの幅 */
const reach = (c, n) => c.halfL * Math.abs(dot(forward(c), n)) + c.halfW * Math.abs(dot(left(c), n));

/** 重なり。無ければ null。{ n：a から b への向き、depth：重なりの深さ、x, z：当たった所 } */
export function carOverlap(a, b) {
  const away = [b.x - a.x, b.z - a.z];
  let best = null;
  for (const axis of [forward(a), left(a), forward(b), left(b)]) {
    const d = dot(away, axis);
    const depth = reach(a, axis) + reach(b, axis) - Math.abs(d);
    if (depth <= 0) return null;
    if (!best || depth < best.depth - 1e-6) best = { depth, n: d < 0 ? [-axis[0], -axis[1]] : axis };
  }
  // 当たった所：相手の箱に入っている角の平均。無ければ、2 台のあいだ
  let x = 0;
  let z = 0;
  let count = 0;
  for (const [p, q] of [[a, b], [b, a]]) {
    const [f, l] = [forward(p), left(p)];
    for (const i of [-1, 1]) for (const j of [-1, 1]) {
      const c = [p.x + f[0] * p.halfL * i + l[0] * p.halfW * j, p.z + f[1] * p.halfL * i + l[1] * p.halfW * j];
      const to = [c[0] - q.x, c[1] - q.z];
      if (Math.abs(dot(to, forward(q))) <= q.halfL + 0.01 && Math.abs(dot(to, left(q))) <= q.halfW + 0.01) { x += c[0]; z += c[1]; count++; }
    }
  }
  return { ...best, x: count ? x / count : (a.x + b.x) / 2, z: count ? z / count : (a.z + b.z) / 2 };
}

/**
 * ぶつける（a・b の vx・vz・r を書きかえる）。離れていくところなら、何もしない。
 * @returns {number} 近づいていた速さ（m/s。0 = 当たっていない）
 */
export function carCrash(a, b, hit) {
  const { n } = hit;
  const arm = (c) => [hit.x - c.x, hit.z - c.z];
  // 左回りに r で回ると、中心から p の所は (p.z, -p.x) * r で動く
  const spin = (c, dir) => { const p = arm(c); return p[1] * dir[0] - p[0] * dir[1]; };
  const closing = (dir) => (a.vx - b.vx) * dir[0] + (a.vz - b.vz) * dir[1] + a.r * spin(a, dir) - b.r * spin(b, dir);
  const push = (dir, j) => {
    a.vx -= (dir[0] * j) / a.mass; a.vz -= (dir[1] * j) / a.mass; a.r -= (spin(a, dir) * j) / a.inertia;
    b.vx += (dir[0] * j) / b.mass; b.vz += (dir[1] * j) / b.mass; b.r += (spin(b, dir) * j) / b.inertia;
  };
  const ease = (dir) => 1 / a.mass + 1 / b.mass + spin(a, dir) ** 2 / a.inertia + spin(b, dir) ** 2 / b.inertia;
  const speed = closing(n);
  if (speed <= 0) return 0;
  const j = ((1 + BOUNCE) * speed) / ease(n);
  push(n, j);
  const side = [n[1], -n[0]];
  const most = SCRAPE * j;
  push(side, Math.max(-most, Math.min(most, closing(side) / ease(side))));
  return speed;
}
