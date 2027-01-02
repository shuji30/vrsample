import * as THREE from 'three';
import { SEA_LEVEL } from './hill.js';
import { createFishBody, createFishMaterial } from './fishbody.js';

/**
 * サンゴ礁の熱帯魚（reef.js の根のまわり）。種類ごとに 1 つの形（fishbody.js。目・えら・ひれ・うろこ）を、インスタンスで何匹も描く。
 *
 *   クマノミ（オレンジに白い帯 3 本）……イソギンチャクのすぐ上で、2〜3 匹ずつ
 *   デバスズメダイ（青緑の小さな魚）……根の上の群れ
 *   ナンヨウハギ（青に黒い模様、黄色い尾）・キイロハギ（まっ黄色、円い体）・
 *   チョウチョウウオ（白と黄に黒い目の帯）・ツノダシ（白と黒の帯、長い背びれ）……根から根へゆっくり
 *   ブダイ（青緑にピンク、大きい）……礁の中を大きく回る
 *   キンギョハナダイ（橙と桃色）・ルリスズメダイ（濃い青）……根の上の群れ
 *   フレームエンゼル（赤に黒いすじ）・ルリヤッコ（紫と橙）・タテジマキンチャクダイ（青と黄の縞）・ロイヤルドティーバック（赤紫と黄）・
 *   ホンソメワケベラ（水色に黒いすじ）・ヤマブキベラ（緑・青・桃色）・モンガラカワハギ（黒に白い玉、黄色い口）・
 *   ミナミハコフグ（黄色に黒い点、四角い体）・ハタタテハゼ（白から赤）・アカマツカサ（赤、大きな目）・ユカタハタ（朱色に水色の点）……根のまわり
 * 泳ぎ方：それぞれの「家」（イソギンチャク・根）のまわりの行き先へ向かい、着いたら次の行き先へ。
 * 小さい魚は群れ（shoals）で、そろって同じ向きへ泳ぐ。根のまわりを回って、ときどき隣の根へ移る群れと、
 * バブルリングのまわりを輪になって回り、くぐるたびに先の輪へついてくる群れがある（輪の中はあけておく）。
 * ダイバー（プレイヤー・女の子）が近づくと、体をひねって矢のように逃げる（秒速 2.5〜3.5m）。
 * 急に近づくほど遠くから気づき、群れでは近くの仲間へ次々に伝わる。クマノミはイソギンチャクへ飛び込む。
 * 海の底・根の上・水面より出ない。体はシェーダーでくねらせる（速いほど速く・大きく）
 */
// 見えやすいように、本物より 1.6 倍大きく（10cm の魚は、2m 先では点にしか見えない）
const FISH_SCALE = 1.6;
const SPECIES = [
  { key: 'clown', count: 18, len: 0.11, height: 0.42, width: 0.35, speed: 0.35, home: 'anemone', roam: 0.45, color: clownColor, tail: 'round', scales: 22, finColor: 0xff7a20, finEdge: 0x121212, iris: 0xff8a30, blunt: 2.4, dorsal: [0.24, 0.92, 0.2], anal: [0.6, 0.92, 0.2], tailSpread: 0.75, stalk: 0.36 },
  { key: 'chromis', shoals: [{ n: 30 }, { n: 30 }, { n: 30, ring: 1 }], len: 0.08, height: 0.4, width: 0.28, speed: 0.6, home: 'school', roam: 2.2, color: (u, v) => mix(0x6fe0d8, 0x3a9bd8, v * 0.5 + 0.5), tail: 'fork', scales: 18, finColor: 0x7fd6dc, iris: 0xd8f0ee, eyeSize: 1.2, dorsal: [0.28, 0.9, 0.2], stalk: 0.24, rings: 16, seg: 10 },
  { key: 'bluetang', count: 14, len: 0.26, height: 0.55, width: 0.2, speed: 0.55, home: 'head', roam: 4, color: blueTangColor, tail: 'fork', scales: 40, finColor: 0x2446cc, finEdge: 0x0c1020, iris: 0xe8e2c8, eyeAt: [0.12, 0.42], eyeSize: 0.75, blunt: 2.6, dorsal: [0.2, 0.95, 0.13], anal: [0.42, 0.95, 0.12], stalk: 0.2 },
  { key: 'yellowtang', count: 18, len: 0.2, height: 0.78, width: 0.18, speed: 0.45, home: 'head', roam: 3, color: () => 0xffd21a, tail: 'fork', scales: 44, finColor: 0xffc814, iris: 0xfff0b0, eyeAt: [0.17, 0.45], eyeSize: 0.6, snout: 0.12, peak: 0.45, blunt: 1.6, dorsal: [0.22, 0.95, 0.22], anal: [0.42, 0.95, 0.2], stalk: 0.14, tailSpread: 0.55 },
  { key: 'butterfly', count: 12, len: 0.16, height: 0.8, width: 0.16, speed: 0.4, home: 'head', roam: 3, color: butterflyColor, tail: 'round', scales: 24, finColor: 0xffd030, finEdge: 0x2a2416, iris: 0x2a2416, eyeAt: [0.16, 0.3], eyeSize: 0.62, snout: 0.08, peak: 0.48, blunt: 1.5, dorsal: [0.25, 0.96, 0.17], anal: [0.5, 0.96, 0.16], stalk: 0.14, tailSpread: 0.42 },
  { key: 'idol', count: 8, len: 0.2, height: 0.85, width: 0.16, speed: 0.45, home: 'head', roam: 4, color: idolColor, tail: 'fork', crest: true, scales: 46, finColor: 0xf4efd8, finEdge: 0x17171a, iris: 0x6a4a20, eyeAt: [0.18, 0.42], eyeSize: 0.55, snout: 0.07, peak: 0.48, blunt: 1.4, dorsal: [0.3, 0.95, 0.12], anal: [0.5, 0.95, 0.2], stalk: 0.13, tailSpread: 0.4 },
  { key: 'parrot', count: 5, len: 0.55, height: 0.42, width: 0.28, speed: 0.8, home: 'reef', roam: 14, color: parrotColor, tail: 'fork', scales: 13, finColor: 0x2f9ad0, finEdge: 0xf07ab8, iris: 0xf0a050, eyeAt: [0.15, 0.5], eyeSize: 0.62, snout: 0.3, blunt: 2.6, dorsal: [0.24, 0.9, 0.14], anal: [0.6, 0.9, 0.13], stalk: 0.36, tailSpread: 0.8 },
  // 色とりどりの仲間。小さい種類は、絵（paint）と形（rings・seg）を軽くし、群れ（shoals）で泳がせる
  { key: 'anthias', shoals: [{ n: 30 }, { n: 47, ring: 0 }, { n: 40, ring: 2 }], len: 0.11, height: 0.38, width: 0.26, speed: 0.6, home: 'school', roam: 2, color: anthiasColor, tail: 'fork', scales: 20, finColor: 0xff6fa8, finEdge: 0xb848e0, iris: 0xb070ff, dorsal: [0.24, 0.92, 0.24], stalk: 0.28, paint: 256, rings: 12, seg: 8 },
  { key: 'bluedamsel', shoals: [{ n: 30 }, { n: 43, ring: 1 }], len: 0.08, height: 0.42, width: 0.28, speed: 0.55, home: 'school', roam: 1.8, color: (u, v) => mix(0x0a50ff, 0x1028d0, v * 0.5 + 0.5), tail: 'fork', scales: 18, finColor: 0x1a60ff, finEdge: 0x081060, iris: 0x60c0ff, dorsal: [0.26, 0.92, 0.2], stalk: 0.28, paint: 256, rings: 12, seg: 8 },
  { key: 'lemon', shoals: [{ n: 28 }, { n: 43, ring: 0 }, { n: 32, ring: 2 }], len: 0.08, height: 0.46, width: 0.28, speed: 0.55, home: 'school', roam: 1.8, color: (u, v) => mix(0xfff04a, 0xffc400, v * 0.5 + 0.5), tail: 'fork', scales: 18, finColor: 0xffe02a, iris: 0x3a3020, dorsal: [0.26, 0.92, 0.2], stalk: 0.26, paint: 256, rings: 12, seg: 8 },
  { key: 'flameangel', shoals: [{ n: 10 }, { n: 22, ring: 1 }], len: 0.12, height: 0.6, width: 0.22, speed: 0.4, home: 'school', roam: 2.2, color: flameColor, tail: 'round', scales: 26, finColor: 0xff3a10, finEdge: 0x3030d0, iris: 0xff9a40, eyeAt: [0.15, 0.32], eyeSize: 0.8, blunt: 2.2, dorsal: [0.24, 0.96, 0.22], anal: [0.5, 0.96, 0.2], stalk: 0.26, tailSpread: 0.6, paint: 256, rings: 20, seg: 12 },
  { key: 'duskyangel', shoals: [{ n: 12 }], len: 0.12, height: 0.6, width: 0.22, speed: 0.4, home: 'school', roam: 2.2, color: duskyAngelColor, tail: 'round', scales: 26, finColor: 0x5a28e0, finEdge: 0x30b0ff, iris: 0xffa040, eyeAt: [0.15, 0.32], eyeSize: 0.8, blunt: 2.2, dorsal: [0.24, 0.96, 0.22], anal: [0.5, 0.96, 0.2], stalk: 0.26, tailSpread: 0.6, paint: 256, rings: 20, seg: 12 },
  { key: 'emperor', count: 5, len: 0.32, height: 0.64, width: 0.22, speed: 0.45, home: 'head', roam: 4, color: emperorColor, tail: 'round', scales: 46, finColor: 0xffb81a, finEdge: 0x2a60e0, iris: 0x20242c, eyeAt: [0.15, 0.36], eyeSize: 0.6, snout: 0.2, blunt: 2.1, dorsal: [0.22, 0.96, 0.15], anal: [0.46, 0.96, 0.14], stalk: 0.24, tailSpread: 0.55 },
  { key: 'dottyback', shoals: [{ n: 12 }, { n: 29, ring: 2 }], len: 0.09, height: 0.36, width: 0.3, speed: 0.4, home: 'school', roam: 1.8, color: (u, v) => mix(0xc020d8, 0xffd400, (u - 0.5 - v * 0.05) * 14), tail: 'round', scales: 22, finColor: 0xffc81a, iris: 0xff80ff, dorsal: [0.24, 0.94, 0.2], stalk: 0.4, tailSpread: 0.8, paint: 256, rings: 18, seg: 10 },
  { key: 'cleaner', shoals: [{ n: 14 }], len: 0.11, height: 0.24, width: 0.55, speed: 0.5, home: 'school', roam: 2, color: cleanerColor, tail: 'round', scales: 24, finColor: 0x48b8ff, finEdge: 0x101830, iris: 0xe0f4ff, eyeAt: [0.12, 0.2], dorsal: [0.26, 0.94, 0.22], stalk: 0.5, tailSpread: 0.9, paint: 256, rings: 18, seg: 10 },
  { key: 'wrasse', count: 10, len: 0.2, height: 0.3, width: 0.45, speed: 0.8, home: 'head', roam: 4, color: wrasseColor, tail: 'fork', scales: 18, finColor: 0x20a0f0, finEdge: 0xffe040, iris: 0xffb050, eyeAt: [0.13, 0.35], eyeSize: 0.8, dorsal: [0.24, 0.94, 0.2], anal: [0.5, 0.94, 0.18], stalk: 0.42, tailSpread: 0.9, rings: 22, seg: 12 },
  { key: 'trigger', count: 4, len: 0.32, height: 0.56, width: 0.3, speed: 0.4, home: 'head', roam: 4, color: triggerColor, tail: 'round', scales: 34, finColor: 0xffe070, finEdge: 0xff9a20, iris: 0xd8b060, eyeAt: [0.25, 0.55], eyeSize: 0.5, snout: 0.18, peak: 0.48, blunt: 1.5, dorsal: [0.55, 0.95, 0.24], anal: [0.58, 0.95, 0.22], stalk: 0.2, tailSpread: 0.45 },
  { key: 'boxfish', shoals: [{ n: 7 }], len: 0.13, height: 0.58, width: 0.85, speed: 0.22, home: 'school', roam: 1.6, color: boxfishColor, tail: 'round', scales: 12, finColor: 0xffd840, iris: 0xfff0c0, eyeAt: [0.17, 0.42], eyeSize: 0.9, snout: 0.3, blunt: 3, dorsal: [0.7, 0.92, 0.2], anal: [0.72, 0.92, 0.18], stalk: 0.22, tailSpread: 0.4, paint: 256, rings: 20, seg: 12 },
  { key: 'firegoby', shoals: [{ n: 14 }], len: 0.1, height: 0.24, width: 0.6, speed: 0.3, home: 'school', roam: 1.5, color: (u) => (u < 0.2 ? 0xffe860 : mix(0xfff4e0, 0xf01818, (u - 0.38) * 2.4)), tail: 'round', crest: true, scales: 20, finColor: 0xff5030, finEdge: 0x801020, iris: 0xd0e8ff, dorsal: [0.24, 0.95, 0.3], stalk: 0.5, tailSpread: 0.9, paint: 256, rings: 18, seg: 10 },
  { key: 'soldier', shoals: [{ n: 14 }], len: 0.18, height: 0.46, width: 0.38, speed: 0.35, home: 'school', roam: 2, color: (u, v) => mix(0xff7a68, 0xe01420, v * 0.5 + 0.5), tail: 'fork', scales: 12, finColor: 0xff3a30, finEdge: 0xffe8e0, iris: 0xff5a40, eyeAt: [0.15, 0.32], eyeSize: 1.5, blunt: 2.4, dorsal: [0.24, 0.92, 0.22], stalk: 0.22, paint: 256, rings: 20, seg: 12 },
  { key: 'coralgrouper', count: 4, len: 0.38, height: 0.38, width: 0.45, speed: 0.4, home: 'head', roam: 3, color: grouperColor, tail: 'round', scales: 40, finColor: 0xe03a18, finEdge: 0x2a50c0, iris: 0xffa030, eyeAt: [0.15, 0.5], eyeSize: 0.7, blunt: 2, dorsal: [0.26, 0.94, 0.2], stalk: 0.36, tailSpread: 0.85 },
];

function mix(a, b, k) {
  const ca = new THREE.Color(a);
  const cb = new THREE.Color(b);
  return ca.lerp(cb, THREE.MathUtils.clamp(k, 0, 1)).getHex();
}
/** 模様：u は前（0 = 口）→ 後ろ（1 = 尾の付け根）、v は腹（-1）→ 背（1） */
function clownColor(u) {
  const bands = [0.18, 0.5, 0.86];
  for (const b of bands) {
    const d = Math.abs(u - b);
    if (d < 0.05) return 0xffffff;
    if (d < 0.065) return 0x111111;
  }
  return 0xff6a10;
}
function blueTangColor(u, v) {
  if (u > 0.92) return 0xffd21a;
  // 背の黒い「パレット」模様
  if (v > 0.05 && u > 0.2 && u < 0.85 && Math.abs(v - 0.45 + (u - 0.5) * 0.4) < 0.18) return 0x10142a;
  return 0x2a4fe0;
}
function butterflyColor(u, v) {
  if (Math.abs(u - 0.17) < 0.045) return 0x111111;      // 目を通る黒い帯
  return v > -0.1 && u > 0.35 ? 0xffd84a : 0xf4f2ea;
}
function idolColor(u) {
  if (Math.abs(u - 0.2) < 0.08 || Math.abs(u - 0.62) < 0.1) return 0x111111;
  if (u > 0.8) return 0xf6d14a;
  return 0xf8f6ee;
}
function parrotColor(u, v) {
  const k = Math.sin(u * 22 + v * 3) * 0.5 + 0.5;
  return mix(mix(0x2fc4a8, 0x3d8ae0, v * 0.5 + 0.5), 0xf07ab8, k * 0.25 + (u > 0.9 ? 0.6 : 0));
}
/** 点の模様：横 nx・縦 ny の升目に、1 段ごとに半分ずらして置いた玉。中なら真 */
function spots(u, v, nx, ny, size) {
  const row = Math.floor((v * 0.5 + 0.5) * ny);
  const du = u * nx + (row % 2) * 0.5;
  return Math.hypot((du - Math.floor(du) - 0.5), (v * 0.5 + 0.5) * ny - row - 0.5) < size;
}
function anthiasColor(u, v) {
  if (Math.abs(v - 0.1 + (u - 0.15) * 0.9) < 0.09 && u > 0.12 && u < 0.3) return 0xc040f0;   // 目の下の紫のすじ
  return mix(0xff9ac0, 0xff7a18, v * 0.6 + 0.5);
}
function flameColor(u, v) {
  const bar = [0.3, 0.46, 0.6, 0.74].some((b) => Math.abs(u - b) < 0.02 * (1.2 - Math.abs(v)));
  return bar ? 0x180808 : mix(0xff2408, 0xff8a10, 1 - Math.abs(u - 0.5) * 2.6);
}
function duskyAngelColor(u, v) {
  const line = Math.sin(u * 60 + Math.sin(v * 7) * 1.2) > 0.55;
  const warm = THREE.MathUtils.clamp(1.25 - Math.hypot((u - 0.52) / 0.3, (v + 0.15) / 0.75), 0, 1);
  return line ? 0x3a18c0 : mix(0x5a24e8, 0xff8a20, warm * 2);
}
function emperorColor(u, v) {
  if (u > 0.93) return 0xffc81a;
  if (u < 0.09) return 0xf0f4f8;                                       // 白い口もと
  const mask = u - 0.155 - v * 0.03;
  if (Math.abs(mask) < 0.035) return 0x0c1230;                        // 目を通る帯
  if (Math.abs(mask) < 0.05) return 0x40a0ff;
  if (u < 0.3) return v < 0.25 && u > 0.22 ? 0x0c1230 : 0xffd040;
  return Math.sin((v - (u - 0.3) * 0.55) * 24) > -0.1 ? 0xffc81a : 0x1a48d8;   // 後ろ上がりの縞
}
function cleanerColor(u, v) {
  if (Math.abs(v - 0.12) < 0.14 + u * 0.42) return 0x0a0e1c;          // 後ろほど太い黒いすじ
  return mix(0xfff2b0, 0x30a8ff, u * 2.2);
}
function wrasseColor(u, v) {
  if (u < 0.26) return Math.sin((v + u * 2.5) * 12) > 0.1 ? 0xff5a9a : 0x30d070;   // 顔は緑に桃色のすじ
  if (u < 0.34) return 0xffe030;
  return mix(mix(0x20d8a0, 0x28b840, v * 0.5 + 0.5), 0x2070ff, (u - 0.5) * 1.8);
}
function triggerColor(u, v) {
  if (u < 0.075) return 0xff9a10;
  if (u < 0.1) return 0xffffff;
  if (u > 0.93) return 0xffe070;
  if (v > 0.45 && u > 0.34 && u < 0.72) return spots(u, v, 26, 20, 0.3) ? 0x201808 : 0xf0c840;   // 背の黄色い斑
  if (v < -0.05 && u > 0.14) return spots(u, v, 7, 7.5, 0.36) ? 0xffffff : 0x101014;               // 腹の白い玉
  return 0x14141a;
}
function boxfishColor(u, v) {
  return spots(u, v, 8, 8, 0.24) ? 0x181408 : 0xffd400;
}
function grouperColor(u, v) {
  return spots(u, v, 24, 15, 0.24) ? 0x50c8ff : mix(0xff6a28, 0xd82010, v * 0.5 + 0.5);
}

/**
 * @param {{ reef: ReturnType<import('./reef.js').createReef> }} options
 */
export function createReefFish({ reef }) {
  const group = new THREE.Group();
  group.name = 'reefFish';
  group.visible = false;
  const rand = (a, b) => a + Math.random() * (b - a);
  const heads = reef.heads;
  const schools = [];
  const m = new THREE.Matrix4();
  const q = new THREE.Quaternion();
  const e = new THREE.Euler();
  const one = new THREE.Vector3(1, 1, 1);
  const _p = new THREE.Vector3();

  // 群れ：真ん中（at）のまわりの円（e1・e2 の面、半径 radius）を、そろって回る
  const shoals = [];
  let headTurn = 0;
  function createShoal(sp, { n, ring = null }) {
    const s = {
      sp, n, ring, at: new THREE.Vector3(), goal: new THREE.Vector3(), e1: new THREE.Vector3(1, 0, 0), e2: new THREE.Vector3(0, 0, 1), axis: new THREE.Vector3(0, 1, 0),
      turn: rand(0, Math.PI * 2), spin: Math.random() < 0.5 ? -1 : 1, radius: 1.8, open: 0, stay: rand(15, 40), head: null, placed: false,
    };
    if (ring === null) { s.head = heads[(headTurn * 4) % heads.length]; headTurn += 1; aimShoal(s, null); s.at.copy(s.goal); }   // 群れどうしが同じ根に重ならないように
    shoals.push(s);
    return s;
  }
  /** 群れの行き先と、回る面 */
  function aimShoal(s, rings) {
    const r = s.ring === null ? null : rings?.course[Math.min(rings.course.length - 1, rings.next + s.ring)];
    if (r) {
      // 輪のまわり：輪と同じ面で、輪の外側を回る
      s.goal.set(r.x, r.y, r.z);
      s.e1.set(Math.cos(r.yaw), 0, -Math.sin(r.yaw));
      s.e2.set(0, 1, 0);
      s.axis.set(Math.sin(r.yaw), 0, Math.cos(r.yaw));
      s.radius = 1.55;
      return true;
    }
    if (!s.head) s.head = heads[(s.ring * 5 + 2) % heads.length];
    const h = s.head;
    s.goal.set(h.x, h.y + h.size * 0.85 + 0.9, h.z);
    s.e1.set(1, 0, 0);
    s.e2.set(0, 0, 1);
    s.axis.set(0, 1, 0);
    s.radius = h.size * 0.45 + 0.8;
    return false;
  }
  /** 群れの中の f の居場所 */
  function slotAt(s, f, out) {
    const t = s.turn - s.spin * f.lag / s.radius;
    const wob = Math.sin(f.phase0 + clock * f.wobble) * 0.1;
    const r = s.radius + f.out + s.open + wob;
    return out.copy(s.at).addScaledVector(s.e1, Math.cos(t) * r).addScaledVector(s.e2, Math.sin(t) * r).addScaledVector(s.axis, f.side + wob);
  }
  function updateShoals(dt, divers, rings) {
    clock += dt;
    for (const s of shoals) {
      const onRing = aimShoal(s, rings);
      if (!onRing && (s.stay -= dt) <= 0) {
        // ときどき、近くの根へ引っ越す
        s.stay = rand(20, 45);
        const near = heads.filter((h) => h !== s.head && Math.hypot(h.x - s.head.x, h.z - s.head.z) < 14);
        if (near.length) s.head = near[Math.floor(Math.random() * near.length)];
      }
      _p.subVectors(s.goal, s.at);
      const d = _p.length();
      // はじめて輪へ付くとき・見えないほど遠くへ離れたときは、その場に現れる
      const jump = onRing && (!s.placed || d > 20);
      if (jump) { s.at.copy(s.goal); s.placed = true; } else if (d > 1e-3) s.at.addScaledVector(_p, Math.min(1, Math.min(d * 1.2, onRing ? 2.6 : 0.5) * dt / d));
      s.turn = (s.turn + s.spin * (s.sp.speed * 1.1 / s.radius) * dt) % (Math.PI * 2);
      // ダイバーが来ると、輪の群れはふわっと外へ広がって道をあける
      let near = Infinity;
      for (const dv of divers) near = Math.min(near, dv.distanceTo(s.at));
      s.open += ((onRing && near < 3 ? (3 - near) * 0.45 : 0) - s.open) * Math.min(1, dt * 3);
      if (jump) for (const f of s.fish) { slotAt(s, f, f.pos); f.vel.set(0, 0, 0); f.flee = 0; }
    }
  }
  let clock = 0;

  for (const sp of SPECIES) {
    const groups = sp.shoals?.map((o) => createShoal(sp, o));
    const count = groups ? groups.reduce((a, s) => a + s.n, 0) : sp.count;
    const members = groups?.flatMap((s) => { s.fish = []; return Array(s.n).fill(s); });
    const { geometry, map } = createFishBody(sp);
    const swim = new THREE.InstancedBufferAttribute(new Float32Array(count * 2), 2);
    swim.setUsage(THREE.DynamicDrawUsage);
    geometry.setAttribute('aSwim', swim);
    const mesh = new THREE.InstancedMesh(geometry, createFishMaterial(map, sp.len), count);
    mesh.frustumCulled = false;
    mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    group.add(mesh);
    const fish = [];
    for (let i = 0; i < count; i++) {
      let home;
      if (sp.home === 'anemone') home = reef.anemones[i % reef.anemones.length].clone();
      else if (members) home = members[i].at;
      else if (sp.home === 'head') { const h = heads[Math.floor(Math.random() * heads.length)]; home = new THREE.Vector3(h.x, h.y + h.size * 0.7, h.z); }
      else home = new THREE.Vector3(reef.heads[0].x, reef.heads[0].y + 2, reef.heads[0].z);
      const f = {
        home, pos: home.clone().add(new THREE.Vector3(rand(-1, 1), rand(-0.3, 0.3), rand(-1, 1)).multiplyScalar(sp.roam * 0.5)),
        vel: new THREE.Vector3(rand(-1, 1), 0, rand(-1, 1)).multiplyScalar(sp.speed * 0.3),
        target: new THREE.Vector3(), next: 0, yaw: rand(0, 6), pitch: 0, scale: rand(0.85, 1.2) * FISH_SCALE,
        phase: rand(0, 6), amp: 0.4, roll: 0,
        flee: 0, alarm: 0, burst: 0, dir: new THREE.Vector3(),   // 逃げている残り時間・気づくまでの時間・逃げる速さ・向き
      };
      if (members) {
        // 群れの中の居場所：前後（lag）・輪の外側（out）・横（side）。数が多いほど長い帯になる
        const s = members[i];
        const long = Math.min(s.radius * 4.5, 0.9 + s.n * 0.13);
        Object.assign(f, { shoal: s, lag: rand(-0.5, 0.5) * long, out: rand(0, 0.75), side: rand(-0.55, 0.55), phase0: rand(0, 6), wobble: rand(0.5, 1.1) });
        s.fish.push(f);
        slotAt(s, f, f.pos);
      }
      fish.push(f);
    }
    schools.push({ sp, mesh, fish, swim });
  }

  function pickTarget(sp, f) {
    if (sp.home === 'reef') {
      // ブダイ：礁の中のどこかの根の上へ
      const h = heads[Math.floor(Math.random() * heads.length)];
      f.target.set(h.x + rand(-2, 2), h.y + h.size * 0.8 + rand(0.2, 1.2), h.z + rand(-2, 2));
    } else if (sp.home === 'head' && Math.random() < 0.25) {
      // 根から根へ引っ越し
      const h = heads[Math.floor(Math.random() * heads.length)];
      f.home.set(h.x, h.y + h.size * 0.7, h.z);
      f.target.copy(f.home);
    } else {
      f.target.copy(f.home).add(new THREE.Vector3(rand(-1, 1), rand(-0.4, 0.5), rand(-1, 1)).multiplyScalar(sp.roam));
    }
    f.next = sp.home === 'anemone' ? rand(0.8, 2) : rand(2.5, 6);
  }

  /** 逃げ出す。away はダイバーから離れる向き */
  function startle(sp, f, away) {
    f.alarm = 0;
    if (sp.home === 'anemone') {
      // クマノミは、イソギンチャクの中へ飛び込んで、少し隠れている
      f.target.copy(f.home).add(_side.set(rand(-0.08, 0.08), -0.12, rand(-0.08, 0.08)));
      f.dir.subVectors(f.target, f.pos);
      const d = f.dir.length();
      f.dir.divideScalar(Math.max(d, 1e-3));
      f.burst = 1.9;
      f.flee = Math.min(0.5, d / 1.9);
      f.next = rand(2, 3.5);
      return;
    }
    // まっすぐ離れるのではなく、左右どちらかへ体をひねって
    const turn = rand(0.25, 0.8) * (Math.random() < 0.5 ? -1 : 1);
    f.dir.set(away.x * Math.cos(turn) + away.z * Math.sin(turn), away.y * 0.5 + rand(-0.12, 0.2), away.z * Math.cos(turn) - away.x * Math.sin(turn)).normalize();
    f.burst = 2.3 + sp.speed + rand(0, 0.7);
    f.flee = rand(0.45, 0.85);
    f.target.copy(f.pos).addScaledVector(f.dir, f.burst * f.flee + 0.8);
    f.next = rand(1.6, 3.2);
  }
  const _away = new THREE.Vector3();
  const _side = new THREE.Vector3();
  const seen = [];   // ダイバーの、ひとつ前のコマの位置と速さ

  /**
   * @param {number} dt
   * @param {THREE.Vector3[]} divers 逃げる相手（プレイヤーの目・女の子）
   * @param {{ course: { x, y, z, yaw }[], next: number } | null} rings バブルリング（まわりを群れが泳ぐ）
   */
  function update(dt, divers = [], rings = null) {
    if (!group.visible) return;
    dt = Math.min(dt, 0.05);
    divers.forEach((dv, i) => {
      const s = (seen[i] ??= { at: dv.clone(), v: new THREE.Vector3() });
      _p.subVectors(dv, s.at).divideScalar(Math.max(dt, 1e-3));
      if (_p.lengthSq() < 100) s.v.lerp(_p, Math.min(1, dt * 8));   // 乗り降りで飛んだときは数えない
      s.at.copy(dv);
    });
    updateShoals(dt, divers, rings);
    for (const { sp, mesh, fish, swim } of schools) {
      for (let i = 0; i < fish.length; i++) {
        const f = fish[i];
        const s = f.shoal;
        let want;
        let top = sp.speed * 2.2;
        if (s) {
          // 群れ：自分の居場所へ。居場所が動く速さに合わせるので、そろって同じ向きを向く
          slotAt(s, f, f.target);
          const t = s.turn - s.spin * f.lag / s.radius;
          want = _p.subVectors(f.target, f.pos).multiplyScalar(1.3)
            .addScaledVector(s.e1, -Math.sin(t) * s.spin * sp.speed * 1.1).addScaledVector(s.e2, Math.cos(t) * s.spin * sp.speed * 1.1);
          top = 3.2;
          if (want.length() > top) want.setLength(top);
        } else {
          f.next -= dt;
          if (f.next <= 0 || f.pos.distanceToSquared(f.target) < 0.04) pickTarget(sp, f);
          // 行き先へ
          _p.subVectors(f.target, f.pos);
          const d = _p.length();
          want = _p.multiplyScalar(Math.min(1, d) * sp.speed / Math.max(d, 1e-3));
        }
        // 群れ：近すぎる仲間から離れる（同じ種類だけ、近い何匹か）
        if (sp.home === 'school' || sp.home === 'head') {
          for (let k = Math.max(0, i - 6); k < Math.min(fish.length, i + 6); k++) {
            if (k === i) continue;
            const o = fish[k];
            const dx = f.pos.x - o.pos.x;
            const dy = f.pos.y - o.pos.y;
            const dz = f.pos.z - o.pos.z;
            const dd = dx * dx + dy * dy + dz * dz;
            const min = sp.len * (s ? 2 : 3);
            if (dd < min * min && dd > 1e-6) { const g = (min - Math.sqrt(dd)) / min * sp.speed * 2; want.x += dx * g; want.y += dy * g; want.z += dz * g; }
          }
        }
        // ダイバーに気づく。近づき方が急なほど、遠くから
        for (let n = 0; n < divers.length; n++) {
          _away.subVectors(f.pos, divers[n]);
          const dist = Math.max(_away.length(), 1e-3);
          _away.divideScalar(dist);
          const rush = Math.max(0, seen[n].v.dot(_away));
          const R = (sp.home === 'anemone' ? 0.8 : 1.6) + Math.min(1.3, rush * 0.9);
          if (dist < R) {
            if (f.flee <= 0 && (sp.home !== 'anemone' || f.pos.distanceToSquared(f.home) > 0.04)) {
              startle(sp, f, _away);
              // 群れの仲間へ、次々に伝わる
              if (sp.home !== 'anemone') {
                for (let k = Math.max(0, i - 12); k < Math.min(fish.length, i + 12); k++) {
                  const o = fish[k];
                  if (o.flee <= 0 && o.alarm <= 0 && o.pos.distanceToSquared(f.pos) < 1.4) o.alarm = rand(0.03, 0.16);
                }
              }
            }
          } else if (dist < R * 1.5 && sp.home !== 'anemone') {
            want.addScaledVector(_away, sp.speed * 0.9 * (1.5 - dist / R));   // 遠巻きに、少しずつ離れる
          }
          if (f.alarm > 0 && n === 0) { f.alarm -= dt; if (f.alarm <= 0) startle(sp, f, _away); }
        }
        const max = Math.max(top, f.vel.length() * Math.exp(-dt * 2.2));   // 逃げたあとは、すべるように遅くなる
        if (f.flee > 0) {
          f.flee -= dt;
          f.vel.lerp(_p.copy(f.dir).multiplyScalar(f.burst), Math.min(1, dt * 15));
        } else {
          f.vel.lerp(want, Math.min(1, dt * 2.5));
          if (f.vel.length() > max) f.vel.setLength(max);
        }
        const sp2 = f.vel.length();
        f.pos.addScaledVector(f.vel, dt);
        // 海の底・根の上・水面より出ない
        const floor = reef.floorAt(f.pos.x, f.pos.z) + sp.len * 1.2;
        if (f.pos.y < floor) { f.pos.y = floor; f.vel.y = Math.abs(f.vel.y) * 0.5; }
        if (f.pos.y > SEA_LEVEL - 0.6) { f.pos.y = SEA_LEVEL - 0.6; f.vel.y = -Math.abs(f.vel.y); }
        // 向き：進む向きへ（ゆっくり回る）
        if (sp2 > 0.02) {
          const yw = Math.atan2(f.vel.x, f.vel.z);
          let dy = yw - f.yaw;
          dy = Math.atan2(Math.sin(dy), Math.cos(dy));
          f.yaw += dy * Math.min(1, dt * (f.flee > 0 ? 20 : 6));
          f.roll += (THREE.MathUtils.clamp(-dy * 0.6, -0.6, 0.6) - f.roll) * Math.min(1, dt * 6);   // 曲がるほうへ体を傾ける
          const pw = -Math.atan2(f.vel.y, Math.hypot(f.vel.x, f.vel.z)) * 0.6;
          f.pitch += (pw - f.pitch) * Math.min(1, dt * 4);
        }
        // 尾を振る速さと大きさは、泳ぐ速さから（体の長さあたり）
        f.phase = (f.phase + dt * Math.min(55, 5 + (sp2 / (sp.len * f.scale)) * 3.2)) % (Math.PI * 2);
        f.amp += (Math.min(1.25, 0.35 + sp2 * 0.45) - f.amp) * Math.min(1, dt * 10);
        swim.setXY(i, f.phase, f.amp);
        e.set(f.pitch, f.yaw, f.roll, 'YXZ');
        q.setFromEuler(e);
        m.compose(f.pos, q, one.set(f.scale, f.scale, f.scale));
        mesh.setMatrixAt(i, m);
      }
      mesh.instanceMatrix.needsUpdate = true;
      swim.needsUpdate = true;
    }
  }

  return {
    group,
    update,
    get count() { return schools.reduce((a, s) => a + s.fish.length, 0); },
    /** (x, y, z) にいちばん近い魚の位置（女の子が指さす・見る） */
    nearest(p, out = new THREE.Vector3()) {
      let bd = Infinity;
      for (const { fish } of schools) for (const f of fish) { const d = f.pos.distanceToSquared(p); if (d < bd) { bd = d; out.copy(f.pos); } }
      return Math.sqrt(bd);
    },
    schools,
  };
}
