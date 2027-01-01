// できあがった VRM の三角形を減らす（軽量化の 2 段目。計画書 G7）。light_merge.py のあとに掛ける
//   node blender/common/light_simplify.mjs <元.vrm> <出力.vrm> [face=10000 hand=4500 foot=3500 body=4800 hair=25000 ...]
// 頂点は動かさず、間引くだけ（meshoptimizer。three に入っているもの）。残った頂点の位置・表情の動き・骨の重み・画像の貼り方は元のまま。
// 部分ごとに数を割り当て、部分の境目の頂点は残す。表情で動く量も「形」として数えるので、口や目のまわりは残りやすい
import fs from 'node:fs';
import { MeshoptSimplifier as S } from 'three/addons/libs/meshopt_simplifier.module.js';

/** 部分ごとの三角形の数 */
const KEEP = { face: 10000, lips: 1824, hand: 4500, foot: 3500, body: 4800, eye: 1120, parts: 2816, blend: 800, outfit: 6300, hair: 25000, root: 1100, stocking: 3500, skirt: 3500, lace: 4500, satin: 7000, shorts: 900, sleeve: 2600, shoe: 5000, chiffon: 2800, skirtlace: 4200, hairbase: 5000, knitwear: 9500 };
/** 素材の名前で見分ける部分（light_merge.py が、まとめる前の名前と三角形の数を残している）。ほかは骨と画像の場所で見分ける */
const BY_NAME = { X_Lips: 'lips', X_Stocking: 'stocking', X_GreySatin: 'skirt', X_BlouseLace: 'lace', X_Satin: 'satin', X_ShortsPurple: 'shorts', X_Lace: 'sleeve', X_MaryJaneL_M: 'shoe', X_MaryJaneR_M: 'shoe', OP_Chiffon: 'chiffon', X_SkirtLace_M: 'skirtlace', X_HairPony_M: 'hairbase', X_Outfit_M: 'knitwear', X_LipSkin: 'lips' };
/** 陰影の重み。小さいと、小鼻の横・口角や、後頭部の髪の陰影が乱れる。face-normal=1.5 のように変えられる */
const NORMAL = { face: 0.5, hair: 0.3 };
/** 肌の切り口（服の下で切ってある所）を動かさない。襟の近くで切ってある子は、間引くと襟の上に欠けが見える。skin-border=1 で使う */
let skinBorder = false;
const [src, dst, ...rest] = process.argv.slice(2);
for (const a of rest) {
  const [k, v] = a.split('=');
  if (k === 'face-normal') { NORMAL.face = Number(v); continue; }
  if (k === 'skin-border') { skinBorder = v === '1'; continue; }
  if (!(k in KEEP)) throw new Error(`知らない部分 ${k}`);
  KEEP[k] = Number(v);
}
const MORPHS = ['exp-aa', 'exp-ou', 'exp-happy', 'exp-surprised', 'exp-blink', 'exp-angry', 'exp-sad'];

/** 画像のずれの重み。小さいと、ほくろが伸びたり、髪の模様が変わったりする */
const UV = { face: 2, hair: 0.3 };
await S.ready;
S.useExperimentalFeatures = true;
const raw = fs.readFileSync(src);
const jl = raw.readUInt32LE(12);
const J = JSON.parse(raw.subarray(20, 20 + jl));
const bin = raw.subarray(28 + jl);
const TYPE = { 5123: Uint16Array, 5125: Uint32Array, 5126: Float32Array };
const NUM = { SCALAR: 1, VEC2: 2, VEC3: 3, VEC4: 4, MAT4: 16 };
function get(i) {
  const a = J.accessors[i];
  const v = J.bufferViews[a.bufferView];
  const T = TYPE[a.componentType];
  const n = a.count * NUM[a.type];
  const o = bin.byteOffset + (v.byteOffset ?? 0);
  return new T(bin.buffer.slice(o, o + n * T.BYTES_PER_ELEMENT));
}
const extra = [];
let end = bin.length;
function put(i, arr) {
  const a = J.accessors[i];
  const pad = Buffer.alloc((4 - (end % 4)) % 4);
  extra.push(pad);
  end += pad.length;
  const { target } = J.bufferViews[a.bufferView];
  J.bufferViews.push({ buffer: 0, byteOffset: end, byteLength: arr.byteLength, ...(target ? { target } : {}) });
  extra.push(Buffer.from(arr.buffer, arr.byteOffset, arr.byteLength));
  end += arr.byteLength;
  a.bufferView = J.bufferViews.length - 1;
  a.count = arr.length / NUM[a.type];
  if (!a.min) return;
  a.min = [Infinity, Infinity, Infinity];
  a.max = [-Infinity, -Infinity, -Infinity];
  arr.forEach((x, k) => { a.min[k % 3] = Math.min(a.min[k % 3], x); a.max[k % 3] = Math.max(a.max[k % 3], x); });
}
const H = J.extensions.VRMC_vrm.humanoid.humanBones;
const boneSet = (re) => new Set(Object.entries(H).filter(([k]) => re.test(k)).map(([, v]) => J.skins[0].joints.indexOf(v.node)));
const HAND = boneSet(/Hand$|Thumb|Index|Middle|Ring|Little/);
const FOOT = boneSet(/Foot$|Toes$/);
const HEAD = boneSet(/^head$|^jaw$/);
const EYES = boneSet(/Eye$/);

for (const mesh of J.meshes) {
  for (const p of mesh.primitives) {
    const mat = J.materials[p.material].name;
    const [P, N, U, JO, W] = ['POSITION', 'NORMAL', 'TEXCOORD_0', 'JOINTS_0', 'WEIGHTS_0'].map((k) => get(p.attributes[k]));
    const I = get(p.indices);
    const n = P.length / 3;
    const names = mesh.extras?.targetNames ?? [];
    const one = p.extras?.one;      // 体と顔が 1 枚の画像の子は、骨で顔を見分ける
    const D = (p.targets ? MORPHS.filter((m) => names.includes(m)) : []).map((m) => get(p.targets[names.indexOf(m)].POSITION));
    // 頂点がどの部分か
    const heavy = (v, set) => {
      let s = 0;
      for (let k = 0; k < 4; k++) if (set.has(JO[v * 4 + k])) s += W[v * 4 + k];
      return s > 0.5;
    };
    const part = (v) => {
      if (mat === 'X_Skin' && one && heavy(v, EYES)) return 'eye';
      if (mat === 'X_Skin') return (one ? heavy(v, HEAD) : U[v * 2] > 0.5) ? 'face' : heavy(v, HAND) ? 'hand' : heavy(v, FOOT) ? 'foot' : 'body';
      if (mat === 'X_Eye') return 'eye';
      if (mat === 'X_Blend') return mesh.name === 'X_Hair' ? 'root' : 'blend';
      if (mat === 'X_Outfit') return mesh.name === 'X_Body' ? 'parts' : 'outfit';
      return 'hair';
    };
    // 唇は間引かない（下の歯がのぞく）
    const named = [];
    let from = 0;
    for (const [name, k] of p.extras?.parts ?? []) {
      if (BY_NAME[name]) named.push([from, from + k, BY_NAME[name]]);
      from += k;
    }
    delete p.extras;
    const sets = {};
    for (let t = 0; t < I.length; t += 3) {
      const q = [part(I[t]), part(I[t + 1]), part(I[t + 2])];
      const k = named.find(([a, b]) => t / 3 >= a && t / 3 < b)?.[2] ?? (q[0] === q[1] || q[0] === q[2] ? q[0] : q[1]);
      (sets[k] ??= []).push(I[t], I[t + 1], I[t + 2]);
    }
    // 部分の境目（同じ位置の頂点を、別の部分も使っている所）は動かさない
    const at = new Map();
    const key = (v) => `${P[v * 3].toFixed(6)},${P[v * 3 + 1].toFixed(6)},${P[v * 3 + 2].toFixed(6)}`;
    for (const [k, idx] of Object.entries(sets)) {
      for (const v of idx) {
        const s = key(v);
        const was = at.get(s);
        if (was === undefined) at.set(s, k);
        else if (was !== k) at.set(s, '*');
      }
    }
    const lock = new Uint8Array(n);
    for (let v = 0; v < n; v++) lock[v] = at.get(key(v)) === '*' ? 1 : 0;

    const out = [];
    for (const [k, idx] of Object.entries(sets)) {
      const want = KEEP[k] * 3;
      if (idx.length <= want) {
        for (const v of idx) out.push(v);
        console.log(k, idx.length / 3, 'そのまま');
        continue;
      }
      // 部分だけの頂点に詰める（大きさの基準が、体全体ではなく部分になる）
      const old = [...new Set(idx)];
      const now = new Map(old.map((v, i) => [v, i]));
      const stride = 5 + D.length * 3;
      const pos = new Float32Array(old.length * 3);
      const att = new Float32Array(old.length * stride);
      const lk = new Uint8Array(old.length);
      const lo = [9, 9, 9];
      const hi = [-9, -9, -9];
      old.forEach((v, i) => {
        for (let c = 0; c < 3; c++) {
          pos[i * 3 + c] = P[v * 3 + c];
          lo[c] = Math.min(lo[c], P[v * 3 + c]);
          hi[c] = Math.max(hi[c], P[v * 3 + c]);
          att[i * stride + c] = N[v * 3 + c];
          D.forEach((d, m) => { att[i * stride + 5 + m * 3 + c] = d[v * 3 + c]; });
        }
        att[i * stride + 3] = U[v * 2];
        att[i * stride + 4] = U[v * 2 + 1];
        lk[i] = lock[v];
      });
      const size = Math.max(hi[0] - lo[0], hi[1] - lo[1], hi[2] - lo[2]);
      const uv = UV[k] ?? 0.05;
      const nw = NORMAL[k] ?? 0.02;
      const weights = [nw, nw, nw, uv, uv, ...D.flatMap(() => Array(3).fill(1 / size))];
      const [res, err] = S.simplifyWithAttributes(new Uint32Array(idx.map((v) => now.get(v))), pos, 3, att, stride, weights, lk, want, 1, skinBorder && mat === 'X_Skin' ? ['LockBorder'] : []);
      for (const v of res) out.push(old[v]);
      console.log(k, idx.length / 3, '->', res.length / 3, `ずれの目安 ${(err * size * 1000).toFixed(2)}mm`);
    }
    // 使わなくなった頂点を捨てる
    const left = [...new Set(out)].sort((a, b) => a - b);
    const id = new Map(left.map((v, i) => [v, i]));
    const pick = (i) => {
      const a = get(i);
      const c = NUM[J.accessors[i].type];
      const r = new a.constructor(left.length * c);
      left.forEach((v, j) => { for (let q = 0; q < c; q++) r[j * c + q] = a[v * c + q]; });
      put(i, r);
    };
    for (const i of Object.values(p.attributes)) pick(i);
    for (const t of p.targets ?? []) for (const i of Object.values(t)) pick(i);
    put(p.indices, new Uint32Array(out.map((v) => id.get(v))));
  }
}
const all = Buffer.concat([bin, ...extra, Buffer.alloc((4 - (end % 4)) % 4)]);
J.buffers = [{ byteLength: all.length }];
let j = Buffer.from(JSON.stringify(J));
j = Buffer.concat([j, Buffer.alloc((4 - (j.length % 4)) % 4, 32)]);
const head = Buffer.alloc(20);
head.write('glTF');
[2, 28 + j.length + all.length, j.length, 0x4E4F534A].forEach((x, i) => head.writeUInt32LE(x, 4 + i * 4));
const mid = Buffer.alloc(8);
mid.writeUInt32LE(all.length, 0);
mid.writeUInt32LE(0x004E4942, 4);
fs.writeFileSync(dst, Buffer.concat([head, j, mid, all]));
console.log('三角形', J.meshes.flatMap((m) => m.primitives).reduce((s, p) => s + J.accessors[p.indices].count / 3, 0));
