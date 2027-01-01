// 中心線をなめらかにする（vrsample の点の並びから）。点は平均間隔 1m、長さはちょうど整数 m
// 同じコーナーの中で「きつい→ゆるい→きつい」と波打つ細かい成分だけを、波長で切って除く
export function smoothLine(points, cut, soft = null) {   // points: 等間隔に近い [x, z]（閉じた線）
  let P = points;
  const even = (Q) => { const n = Q.length; const d = [0]; for (let i = 0; i < n; i++) { const a = Q[i], b = Q[(i + 1) % n]; d.push(d[i] + Math.hypot(b[0] - a[0], b[1] - a[1])); } const L = d[n]; const N = Math.round(L); const out = []; let j = 0;
    for (let i = 0; i < N; i++) { const t = (i * L) / N; while (d[j + 1] < t) j++; const u = (t - d[j]) / (d[j + 1] - d[j]); const p = [-1, 0, 1, 2].map((k) => Q[(j + k + n) % n]); out.push([0, 1].map((c) => 0.5 * (2 * p[1][c] + (p[2][c] - p[0][c]) * u + (2 * p[0][c] - 5 * p[1][c] + 4 * p[2][c] - p[3][c]) * u * u + (3 * p[1][c] - p[0][c] - 3 * p[2][c] + p[3][c]) * u ** 3))); } return { P: out, L }; };
  let L = 0;
  for (let round = 0; round < 3; round++) {
    ({ P, L } = even(P)); const N = P.length; const K = Math.min(N >> 1, Math.ceil((L / cut) * 2.2)); const out = P.map(() => [0, 0]);
    for (const c of [0, 1]) for (let k = 0; k <= K; k++) { let a = 0, b = 0; for (let i = 0; i < N; i++) { const w = (2 * Math.PI * k * i) / N; a += P[i][c] * Math.cos(w); b += P[i][c] * Math.sin(w); } const g = (round ? 1 : 1 / (1 + (k * cut / L) ** 6)) * (k ? 2 : 1) / N; for (let i = 0; i < N; i++) { const w = (2 * Math.PI * k * i) / N; out[i][c] += g * (a * Math.cos(w) + b * Math.sin(w)); } }
    P = out;
  }
  if (soft) {   // 橋への上り：左→右の切り返しを、さらにゆるやかにする（soft：頂上までの距離 from〜to、幅 r）
    ({ P, L } = even(P)); const n = P.length; let Q = P; for (let k = 0; k < 3; k++) Q = Q.map((_, i) => { let x = 0, z = 0; for (let j = -soft.r; j <= soft.r; j++) { const q = Q[(i + j + n) % n]; x += q[0]; z += q[1]; } return [x / (2 * soft.r + 1), z / (2 * soft.r + 1)]; });
    const ease = (t) => { const c = Math.min(1, Math.max(0, t)); return c * c * c * (10 - 15 * c + 6 * c * c); };
    P = P.map((p, i) => { const d = i > n / 2 ? i - n : i; const m = ease((d - soft.from) / soft.ease) * (1 - ease((d - soft.to) / soft.ease)); return [0, 1].map((c) => p[c] + (Q[i][c] - p[c]) * m); });
  }
  ({ P, L } = even(P)); const N = P.length; const scale = N / L;   // 1m ごとの目盛りと長さを、ぴったり合わせる
  return P.map(([x, z]) => [x * scale, z * scale]);
}
export const tangent = (P, i) => { const n = P.length; const q = (k) => P[(i + k + n) % n]; const d = [0, 1].map((c) => (8 * (q(1)[c] - q(-1)[c]) - (q(2)[c] - q(-2)[c])) / 12); const l = Math.hypot(...d); return [d[0] / l, d[1] / l]; };
