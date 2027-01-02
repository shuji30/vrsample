/**
 * 壁・柵をよけて歩く道を探す（A*）。こむぎ（corgi.js）が、家の中と外を行き来してブーメランを取ってくるのに使う。
 *
 * 歩けるかどうかは free(x, z) だけで決める（world.js の歩ける範囲）。升目は探すたびに、要る所だけ調べる
 * （カブリオレのように、止めてあるときだけ塞ぐ物があるので、覚えておかない）。
 */
const SQ2 = Math.SQRT2;
const STEPS = [[1, 0, 1], [-1, 0, 1], [0, 1, 1], [0, -1, 1], [1, 1, SQ2], [1, -1, SQ2], [-1, 1, SQ2], [-1, -1, SQ2]];

/** a から b まで、まっすぐ歩けるか */
export function clearLine(free, a, b, step = 0.15) {
  const d = Math.hypot(b.x - a.x, b.z - a.z);
  const n = Math.max(1, Math.ceil(d / step));
  for (let i = 1; i <= n; i++) if (!free(a.x + (b.x - a.x) * i / n, a.z + (b.z - a.z) * i / n)) return false;
  return true;
}

/** (x, z) にいちばん近い歩ける点（within m まで。無ければ null） */
export function nearestFree(free, x, z, within = 3) {
  if (free(x, z)) return { x, z };
  for (let r = 0.15; r <= within; r += 0.15) {
    const n = Math.max(8, Math.round(r * 16));
    for (let k = 0; k < n; k++) {
      const a = (k / n) * Math.PI * 2;
      const p = { x: x + Math.cos(a) * r, z: z + Math.sin(a) * r };
      if (free(p.x, p.z)) return p;
    }
  }
  return null;
}

/** (x, z) のまわりの歩ける点を、いろいろな向きに 1 つずつ（近い順）。いちばん近い点が袋小路のときの、次の候補に使う */
export function freeAround(free, x, z, within = 3) {
  if (free(x, z)) return [{ x, z }];
  const out = [];
  for (let k = 0; k < 24; k++) {
    const a = (k / 24) * Math.PI * 2;
    for (let r = 0.1; r <= within; r += 0.1) {
      const p = { x: x + Math.cos(a) * r, z: z + Math.sin(a) * r, r };
      if (free(p.x, p.z)) { out.push(p); break; }
    }
  }
  return out.sort((a, b) => a.r - b.r);
}

/**
 * from から to までの道（通る点の並び。最後は to）。着けなければ null。
 * 行き先の側から探す（行き先が袋小路なら、すぐに「着けない」と分かる）。
 * @param {(x: number, z: number) => boolean} free
 * @param {{ x: number, z: number }} from 歩ける所でなくてもよい（近くの歩ける所から始める）
 * @param {{ x: number, z: number }} to 歩ける所
 */
export function findPath(free, from, to, { cell = 0.3, limit = 14000 } = {}) {
  const begin = nearestFree(free, from.x, from.z, 4);
  if (!begin || !free(to.x, to.z)) return null;
  // 壁の余白の中にいるなら、まず歩ける所へ出る
  const lead = Math.hypot(begin.x - from.x, begin.z - from.z) > 1e-3 ? [begin] : [];
  if (clearLine(free, begin, to)) return [...lead, { x: to.x, z: to.z }];
  const start = to;
  const goal = begin;
  const known = new Map();
  const KEY = 65536;
  const at = (i, j) => ({ x: start.x + i * cell, z: start.z + j * cell });
  const open = (i, j) => {
    const k = (i + 32768) * KEY + j + 32768;
    let v = known.get(k);
    if (v === undefined) { v = free(start.x + i * cell, start.z + j * cell); known.set(k, v); }
    return v;
  };
  const gi = Math.round((goal.x - start.x) / cell);
  const gj = Math.round((goal.z - start.z) / cell);
  const guess = (i, j) => { const a = Math.abs(i - gi); const b = Math.abs(j - gj); return Math.max(a, b) + (SQ2 - 1) * Math.min(a, b); };
  // 二分ヒープ
  const heap = [];
  const push = (n) => {
    let i = heap.push(n) - 1;
    while (i > 0) { const p = (i - 1) >> 1; if (heap[p].f <= n.f) break; heap[i] = heap[p]; i = p; }
    heap[i] = n;
  };
  const pop = () => {
    const top = heap[0];
    const n = heap.pop();
    if (heap.length) {
      let i = 0;
      for (;;) {
        let c = i * 2 + 1;
        if (c >= heap.length) break;
        if (c + 1 < heap.length && heap[c + 1].f < heap[c].f) c++;
        if (heap[c].f >= n.f) break;
        heap[i] = heap[c];
        i = c;
      }
      heap[i] = n;
    }
    return top;
  };
  const best = new Map();
  const done = new Set();
  const root = { i: 0, j: 0, g: 0, f: guess(0, 0), from: null };
  push(root);
  // 角ぎりぎりの点は、となりの升へ出られないことがある。3 升先まで、まっすぐ行ける升も入口にする
  for (let i = -3; i <= 3; i++) {
    for (let j = -3; j <= 3; j++) {
      const g = Math.hypot(i, j);
      if (g < 1 || !open(i, j) || !clearLine(free, start, at(i, j))) continue;
      best.set((i + 32768) * KEY + j + 32768, g);
      push({ i, j, g, f: g + guess(i, j) * 1.05, from: root });
    }
  }
  let found = null;
  for (let count = 0; heap.length && count < limit;) {
    const n = pop();
    const k = (n.i + 32768) * KEY + n.j + 32768;
    if (done.has(k)) continue;
    done.add(k);
    count++;
    if (Math.abs(n.i - gi) <= 3 && Math.abs(n.j - gj) <= 3 && clearLine(free, at(n.i, n.j), goal)) { found = n; break; }
    for (const [di, dj, c] of STEPS) {
      const i = n.i + di;
      const j = n.j + dj;
      if (!open(i, j) || (di && dj && (!open(n.i, j) || !open(i, n.j)))) continue;   // 角は斜めに抜けない
      const kk = (i + 32768) * KEY + j + 32768;
      const g = n.g + c;
      if (done.has(kk) || g >= (best.get(kk) ?? Infinity)) continue;
      // 薄い柵を飛び越えないように、升と升のあいだも見る
      if (!free(start.x + (n.i + di / 2) * cell, start.z + (n.j + dj / 2) * cell)) continue;
      best.set(kk, g);
      push({ i, j, g, f: g + guess(i, j) * 1.05, from: n });
    }
  }
  if (!found) return null;
  const points = [goal];
  for (let n = found; n; n = n.from) points.push(at(n.i, n.j));
  // まっすぐ歩ける所は、途中の点を抜く
  const out = lead;
  for (let i = 0; i < points.length - 1;) {
    let j = points.length - 1;
    while (j > i + 1 && !clearLine(free, points[i], points[j])) j--;
    out.push(points[j]);
    i = j;
  }
  return out;
}
