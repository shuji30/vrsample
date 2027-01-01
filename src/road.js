import * as THREE from 'three';
import {
  RAIL, chevronSign, facing, girderProfile, guideSign, lampGeometry, messageSign, oldConcrete, pierCap, repeat, roadSurface, signGantry, slabProfile, speedSign, sweep, wallProfile,
} from './highway.js';
import { SEA_LEVEL, hillHeight } from './hill.js';
import { routeCurve } from './cruiser.js';
import {
  HWY_Y, HWY_HALF, ACCESS_HALF, GARAGE, F40_PARK, ROAD_SAMPLES, ACCESS_LENGTH, LOOP_LENGTH,
  accessNearest, loopNearest, rampNearest, roadFrame, accessHalf, RAMP_HALF, RAMP_GRADE_X,
} from './roaddata.js';

/**
 * 高速道路・取り付け道路・ガレージの見た目（部品は highway.js）と、車（gt3.js の createGT3 に track として渡す）の走れる所。
 *
 * 走れる所は、3 本の道（取り付け道路・高速道路・ループ橋）の路面を合わせたもの。車がいちばん「中に入っている」道を選んで、
 * その道の縁の壁（路面の端から 1m 内）で止める。合流の所では 2 本の路面が重なっているので、行き来できる。
 * ループ橋は高速道路の上をまたぐので、上から見ると重なる所がある。車の高さから 2.5m 以上離れた道は選ばない。
 * s は、取り付け道路なら 0〜、高速道路なら LOOP_OFS、ループ橋なら RAMP_OFS を足した値（gt3.js の state.s にそのまま入る）。
 *
 * 高架の橋脚は、クルーザーの航路（cruiser.js）から 14m 以内には立てない。ジェットスキーは橋脚にぶつかる（pierBlocked）。
 */
export const LOOP_OFS = 10000;
/** ループ橋の s に足す値 */
export const RAMP_OFS = 20000;
const { accessPts, accessTan, loopPts, loopTan, NA, NL, rampPts, rampTan, NR } = ROAD_SAMPLES;

/** 中心線の点から、半幅 half の帯（路面）を作る。closed は輪。skip(i) が真の点は作らない */
function ribbon(pts, tans, halfAt, closed, mat, lift = 0.02) {
  const pos = [];
  const uv = [];
  const idx = [];
  const n = pts.length;
  for (let i = 0; i < n; i++) {
    const p = pts[i];
    const t = tans[i];
    const h = halfAt(i);
    const nx = t.z;
    const nz = -t.x;
    pos.push(p.x + nx * h, p.y + lift, p.z + nz * h, p.x - nx * h, p.y + lift, p.z - nz * h);
    uv.push(h, i, -h, i);
  }
  // 輪は、終わりに始めの点をもう一度置く（道のりの模様が、つなぎ目で縮まないように）
  if (closed) { pos.push(...pos.slice(0, 6)); uv.push(uv[0], n, uv[2], n); }
  const segs = closed ? n : n - 1;
  for (let i = 0; i < segs; i++) {
    const a = i * 2;
    const b = (i + 1) * 2;
    // 上から見て左回り（表が上）になる向きに
    idx.push(a, a + 1, b, a + 1, b + 1, b);
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  geo.setIndex(idx);
  geo.computeVertexNormals();
  const m = new THREE.Mesh(geo, mat);
  m.receiveShadow = true;
  return m;
}

/** ガレージ（床・北と南の壁・西の壁の北寄り・屋根・東の上のシャッターの箱・天井の灯） */
function makeGarage() {
  const g = new THREE.Group();
  const G = GARAGE;
  const wall = new THREE.MeshStandardMaterial({ color: 0xe6e1d6, roughness: 0.85 });
  const trim = new THREE.MeshStandardMaterial({ color: 0x6c6f75, roughness: 0.6, metalness: 0.3 });
  const floor = new THREE.MeshStandardMaterial({ color: 0x9a9a98, roughness: 0.9 });
  const shade = (m) => { m.castShadow = true; m.receiveShadow = true; return m; };
  const box = (w, h, d, mat, x, y, z) => { const m = shade(new THREE.Mesh(new THREE.BoxGeometry(w, h, d), mat)); m.position.set(x, y, z); g.add(m); return m; };
  const cx = (G.minX + G.maxX) / 2;
  const cz = (G.minZ + G.maxZ) / 2;
  const W = G.maxX - G.minX;
  const D = G.maxZ - G.minZ;
  box(W, 0.04, D, floor, cx, 0.02, cz);
  box(W, G.height, 0.14, wall, cx, G.height / 2, G.minZ - 0.07);
  box(W, G.height, 0.14, wall, cx, G.height / 2, G.maxZ + 0.07);
  box(0.14, G.height, G.westWallTo - G.minZ, wall, G.minX - 0.07, G.height / 2, (G.minZ + G.westWallTo) / 2);
  box(0.14, 0.5, G.maxZ - G.westWallTo, wall, G.minX - 0.07, G.height - 0.25, (G.maxZ + G.westWallTo) / 2);
  box(W + 0.4, 0.14, D + 0.5, wall, cx, G.height + 0.07, cz);
  // 東の出入り口の上：巻き上げたシャッターの箱
  box(0.4, 0.4, D, trim, G.maxX - 0.2, G.height - 0.2, cz);
  const lamp = new THREE.Mesh(new THREE.BoxGeometry(1.2, 0.05, 0.12), new THREE.MeshStandardMaterial({ color: 0xffffff, emissive: 0xfff4dc, emissiveIntensity: 1.2 }));
  lamp.position.set(cx, G.height - 0.05, cz);
  g.add(lamp);
  // 奥の棚と積んだタイヤ（飾り）は置かない。ガレージへ戻ってくるときの正面で、黒い壁のように見えてじゃまだった
  return g;
}

export function createRoad() {
  const group = new THREE.Group();
  group.name = 'road';
  const accessMat = roadSurface({ edge: 3.2, center: 'dash', wheels: [-1.6, 1.6] });
  // 高速道路：真ん中に黄色の 2 本線（上り・下り）、片側 2 車線。破線は 20m ごと（輪の長さにちょうど合わせる）。橋の継ぎ目は橋脚の上
  const hwyMat = roadSurface({ edge: 6.3, lanes: [-3.25, 3.25], center: 'double', dash: NL / Math.round(NL / 20), wheels: [-4.8, -1.75, 1.75, 4.8], joint: 36 });
  const rampMat = roadSurface({ edge: 3.4, wheels: [0], joint: 36 });
  const halfA = (i) => accessHalf(i);
  group.add(ribbon(accessPts, accessTan, halfA, false, accessMat, 0.03));
  group.add(ribbon(loopPts, loopTan, () => HWY_HALF, true, hwyMat, 0.02));
  // ループ橋（1 車線。白線は取り付け道路と同じ模様）。高速道路と重なる分かれ目では、高速道路より少し上に
  group.add(ribbon(rampPts, rampTan, () => RAMP_HALF, false, rampMat, 0.035));
  // 高架：床版の下の面と、鋼の桁（高速道路は 4 本、ループ橋は 2 本）
  const concrete = oldConcrete();
  const girderMat = new THREE.MeshStandardMaterial({ color: 0x8fa3a3, roughness: 0.55, metalness: 0.25 });
  const SLAB = 0.56;     // 床版の下の面まで
  const deck = (pts, tans, half, closed, keep, xs, bottom, name) => {
    group.add(sweep(pts, tans, { closed, keep, profile: slabProfile(half), material: concrete, name: `${name}:slab` }));
    for (const x of xs) group.add(sweep(pts, tans, { closed, keep, step: 4, profile: girderProfile(x, -SLAB, bottom), material: girderMat, name: `${name}:girder` }));
  };
  const LOOP_DECK = 1.75;
  const RAMP_DECK = 1.5;
  deck(loopPts, loopTan, HWY_HALF, true, null, [5.1, 1.7, -1.7, -5.1], -LOOP_DECK + 0.06, 'highway');
  // ループ橋は橋のところだけ（丘の側の地面すれすれの所と、高速道路の路面に重なる分かれ目は作らない）
  deck(rampPts, rampTan, RAMP_HALF, false, (k) => rampPts[k].x > RAMP_GRADE_X && rampPts[k].y > HWY_Y + 0.6, [2.3, -2.3], -RAMP_DECK + 0.06, 'ramp');
  // 壁。合流の所では、もう一方の道の路面の中に入る部分を作らない
  // y を渡すと、その高さから 2m 以内の路面だけを見る（ループ橋と、その下の高速道路を取り違えない）
  const insideLoop = (x, z, y = null) => (y === null || Math.abs(y - HWY_Y) < 2) && Math.abs(loopNearest(x, z).lateral) < HWY_HALF - 0.2;
  const insideAccess = (x, z, y = null) => { const a = accessNearest(x, z); return a.along > 0 && a.along < NA && Math.abs(a.lateral) < accessHalf(a.s) - 0.2 && (y === null || Math.abs(y - a.y) < 2); };
  const insideRamp = (x, z, y = null, margin = 0.2) => { const r = rampNearest(x, z); return r.along > 0 && r.along < NR && Math.abs(r.lateral) < RAMP_HALF - margin && (y === null || Math.abs(y - r.y) < 2); };
  const edge = (pts, tans, halfAt, i, side) => { const p = pts[i]; const t = tans[i]; const h = halfAt(i) + 0.2; return [p.x + t.z * h * side, p.z - t.x * h * side]; };
  const accessKeep = (i, side) => {
    const p = accessPts[i];
    if (p.x < GARAGE.maxX + 0.2) return false;              // ガレージの中は壁がある
    const [x, z] = edge(accessPts, accessTan, halfA, i, side);
    return !insideLoop(x, z, p.y) && !insideRamp(x, z, p.y);
  };
  const loopKeep = (i, side) => {
    const [x, z] = edge(loopPts, loopTan, () => HWY_HALF, i, side);
    return !insideAccess(x, z, HWY_Y) && !insideRamp(x, z, HWY_Y);
  };
  const rampKeep = (i, side) => {
    const p = rampPts[i];
    const [x, z] = edge(rampPts, rampTan, () => RAMP_HALF, i, side);
    return !insideLoop(x, z, p.y) && !insideAccess(x, z, p.y);
  };
  const walls = [
    { pts: accessPts, tans: accessTan, half: halfA, closed: false, keep: accessKeep, down: -0.9, rail: false },
    { pts: loopPts, tans: loopTan, half: () => HWY_HALF, closed: true, keep: loopKeep, down: -0.42, rail: true },
    { pts: rampPts, tans: rampTan, half: () => RAMP_HALF, closed: false, keep: rampKeep, down: -0.42, rail: true },
  ];
  const railMat = new THREE.MeshStandardMaterial({ color: 0xa9afb3, roughness: 0.42, metalness: 0.65 });
  const railPosts = [];
  const eyes = { 1: [], [-1]: [] };      // 視線誘導標（左のふちは白、右のふちは橙に光る）
  for (const w of walls) {
    const o = { half: w.half, closed: w.closed, sides: [-1, 1], keep: w.keep };
    group.add(sweep(w.pts, w.tans, { ...o, profile: wallProfile(w.down), cap: true, material: concrete, name: 'road:wall' }));
    if (w.rail) group.add(sweep(w.pts, w.tans, { ...o, profile: RAIL, cap: true, material: railMat, name: 'road:rail' }));
    const n = w.pts.length;
    const on = (i, side, off) => { const p = w.pts[i]; const t = w.tans[i]; const h = (w.half(i) + off) * side; return [p.x + t.z * h, p.y, p.z - t.x * h, Math.atan2(t.x, t.z)]; };
    for (const side of [-1, 1]) {
      for (let i = 1; i < n - 1; i += 3) {
        if (!w.keep(i, side) || !w.keep(Math.max(0, i - 2), side) || !w.keep(Math.min(n - 1, i + 2), side)) continue;
        const [x, y, z, yaw] = on(i, side, 0.32);
        if (w.rail) railPosts.push([x, y + 1.08, z, yaw]);
        if (i % (w.closed ? 24 : 12) === 1) eyes[side].push([x, y + (w.rail ? 1.09 : 1.03), z, yaw]);
      }
    }
  }
  group.add(repeat('road:posts', new THREE.BoxGeometry(0.05, 0.27, 0.09), railMat, railPosts, true));
  {
    const disc = new THREE.CylinderGeometry(0.055, 0.055, 0.13, 12).rotateX(Math.PI / 2);
    group.add(repeat('road:eyes', disc, new THREE.MeshStandardMaterial({ color: 0xf2f2ea, emissive: 0xfff6e0, emissiveIntensity: 0.25, roughness: 0.3 }), eyes[1]));
    group.add(repeat('road:eyes', disc, new THREE.MeshStandardMaterial({ color: 0xf0a030, emissive: 0xff8a10, emissiveIntensity: 0.3, roughness: 0.3 }), eyes[-1]));
    // 真ん中の黄色の線のあいだの鋲
    const studs = [];
    for (let i = 5; i < NL; i += 10) studs.push([loopPts[i].x, HWY_Y + 0.03, loopPts[i].z, Math.atan2(loopTan[i].x, loopTan[i].z)]);
    group.add(repeat('road:studs', new THREE.BoxGeometry(0.11, 0.03, 0.1), new THREE.MeshStandardMaterial({ color: 0xd9b24a, emissive: 0xffb020, emissiveIntensity: 0.18, roughness: 0.3, metalness: 0.3 }), studs));
  }
  // 橋脚（36m ごと。路面の下が 1m より高いところ。クルーザーの航路の近くは立てない）
  const route = routeCurve().getSpacedPoints(600);
  const nearRoute = (x, z) => route.some((p) => Math.hypot(p.x - x, p.z - z) < 14);
  const piers = [];
  const pierMat = oldConcrete({ color: 0xaaa79e, along: false });
  {
    const CAP = 1.35;
    const colGeo = new THREE.CylinderGeometry(0.9, 0.95, 1, 24);
    const footGeo = new THREE.CylinderGeometry(1.75, 1.75, 1.7, 28);     // 水ぎわの基礎
    const capGeo = pierCap(HWY_HALF * 2 - 1.2, CAP, 1.9);
    const seatGeo = new THREE.BoxGeometry(0.62, 0.16, 0.62);             // 桁を受ける支承
    const pipeGeo = new THREE.CylinderGeometry(0.07, 0.07, 1, 8);        // 雨どい
    for (let i = 0; i < NL; i += 36) {
      const p = loopPts[i];
      const ground = hillHeight(p.x, p.z);
      const bottom = ground < SEA_LEVEL ? SEA_LEVEL - 6 : ground;
      const top = HWY_Y - LOOP_DECK - 0.14;
      if (top - bottom < 1 || nearRoute(p.x, p.z)) continue;
      const yaw = Math.atan2(loopTan[i].x, loopTan[i].z);
      const cap = new THREE.Mesh(capGeo, pierMat);
      cap.position.set(p.x, top, p.z);
      cap.rotation.y = yaw;
      cap.castShadow = true;
      cap.receiveShadow = true;
      group.add(cap);
      for (const o of [-5.1, -1.7, 1.7, 5.1]) {
        const seat = new THREE.Mesh(seatGeo, railMat);
        seat.position.set(p.x + loopTan[i].z * o, top + 0.07, p.z - loopTan[i].x * o);
        seat.rotation.y = yaw;
        group.add(seat);
      }
      const long = top - CAP + 0.1 - bottom;
      if (long <= 0) continue;
      for (const side of [-1, 1]) {
        const x = p.x + loopTan[i].z * 3.8 * side;
        const z = p.z - loopTan[i].x * 3.8 * side;
        const col = new THREE.Mesh(colGeo, pierMat);
        col.scale.y = long;
        col.position.set(x, bottom + long / 2, z);
        col.castShadow = true;
        col.receiveShadow = true;
        group.add(col);
        piers.push({ x, z });
        if (ground < SEA_LEVEL) {
          const foot = new THREE.Mesh(footGeo, pierMat);
          foot.position.set(x, SEA_LEVEL - 0.25, z);
          group.add(foot);
        }
        if (side > 0) {
          const pipe = new THREE.Mesh(pipeGeo, railMat);
          pipe.scale.y = long;
          pipe.position.set(x + loopTan[i].z * 0.98, bottom + long / 2, z - loopTan[i].x * 0.98);
          group.add(pipe);
        }
      }
    }
  }
  // ループ橋の橋脚（18m ごと、真ん中に 1 本。下の道の路面の上には立てない）
  {
    const colGeo = new THREE.CylinderGeometry(0.72, 0.78, 1, 20);
    const capGeo = pierCap(RAMP_HALF * 2 - 0.8, 0.9, 1.3);
    for (let i = 8; i < NR - 4; i += 18) {
      const p = rampPts[i];
      if (p.x < RAMP_GRADE_X) continue;
      const top = p.y - RAMP_DECK;
      const bottom = hillHeight(p.x, p.z);
      if (top - bottom < 1.2) continue;
      // 下の道（高速道路・取り付け道路・ループ橋の低い所）の路面の上なら、少しずらして立てる。ずらしても重なれば立てない
      const t = rampTan[i];
      let x = p.x;
      let z = p.z;
      const blocked = (px, pz) => insideLoop(px, pz, null) || insideAccess(px, pz, null) || (rampNearest(px, pz).y < p.y - 2 && insideRamp(px, pz, null, -1.5));
      if (blocked(x, z)) {
        const alt = [[t.z, -t.x], [-t.z, t.x]].map(([nx, nz]) => [p.x + nx * (RAMP_HALF + 0.9), p.z + nz * (RAMP_HALF + 0.9)]).find(([ax, az]) => !blocked(ax, az));
        if (!alt) continue;
        [x, z] = alt;
      }
      const yaw = Math.atan2(t.x, t.z);
      const cap = new THREE.Mesh(capGeo, pierMat);
      cap.position.set(p.x, top, p.z);
      cap.rotation.y = yaw;
      cap.castShadow = true;
      group.add(cap);
      const col = new THREE.Mesh(colGeo, pierMat);
      if (top - 0.8 - bottom <= 0) continue;
      col.scale.y = top - 0.8 - bottom;
      col.position.set(x, (top - 0.8 + bottom) / 2, z);
      col.castShadow = true;
      group.add(col);
    }
  }
  // --- 標識 -------------------------------------------------------------------------
  const steel = new THREE.MeshStandardMaterial({ color: 0x9aa0a5, roughness: 0.45, metalness: 0.55 });
  const plateBack = new THREE.MeshStandardMaterial({ color: 0x84898d, roughness: 0.6, metalness: 0.4 });
  const gantry = (boards, span, h, x, y, z, yaw) => {
    const g = signGantry({ span, h, boards, steel, back: plateBack });
    g.position.set(x, y, z);
    g.rotation.y = yaw;
    group.add(g);
  };
  /** 高速道路の道のり i に、dir の向き（1 = 南へ下って一周する側）へ走る車から見える門型の標識。板は左側の車線の上 */
  const overHighway = (i, dir, board) => {
    const p = loopPts[((i % NL) + NL) % NL];
    gantry([{ w: 5.4, h: 2.7, x: -3.5, ...board }], HWY_HALF + 0.72, 6.4, p.x, p.y, p.z, facing(loopTan[((i % NL) + NL) % NL], dir));
  };
  // 取り付け道路の東の縁（西から来る車に見える）
  gantry([{ texture: guideSign({ title: '高速道路', roman: 'Expressway', note: 'この先 合流' }), x: 0, w: 4.2, h: 2.1 }], ACCESS_HALF + 0.72, 5.7, 36, 0, 3.4, -Math.PI / 2);
  // 南へ走る車（北から来る）には、左の車線からループ橋へ。北へ走る車（南から来る）には、左の取り付け道路へ
  // （前は南へ走る車にも右の取り付け道路を案内していて、ほぼ U ターンだった）
  overHighway(-462, 1, { texture: guideSign({ title: 'おかのうえ', roman: 'Okanoue', note: '出口 500 m', exit: '1' }) });
  overHighway(10, 1, { texture: guideSign({ title: 'おかのうえ', roman: 'Okanoue', note: '出口 左車線 ループ橋', turn: -0.7, exit: '1' }) });
  overHighway(805, -1, { texture: guideSign({ title: 'おかのうえ', roman: 'Okanoue', note: '出口 500 m', exit: '1' }) });
  overHighway(305, -1, { texture: guideSign({ title: 'おかのうえ', roman: 'Okanoue', note: '出口 家・ガレージ', turn: -0.7, exit: '1' }) });
  // 電光の情報板
  overHighway(1010, 1, { texture: messageSign([['横風 注意', '#ffb020'], ['海の景色 きれい', '#6dff8a']]), lit: 0xffffff, w: 5.6, h: 2.1, frame: 0.3 });
  overHighway(1450, -1, { texture: messageSign([['安全運転で', '#6dff8a'], ['よい休日を', '#ffb020']]), lit: 0xffffff, w: 5.6, h: 2.1, frame: 0.3 });
  // 壁の上の小さな標識：速さ（80）と、曲がりの矢印
  {
    const wallTop = (i, side, dir) => { const p = loopPts[i]; const t = loopTan[i]; const h = (HWY_HALF + 0.32) * side; return [p.x + t.z * h, p.y, p.z - t.x * h, facing(t, dir)]; };
    const speeds = [[90, 1], [560, 1], [1230, 1], [1800, 1], [330, -1], [900, -1], [1560, -1], [1990, -1]].map(([i, dir]) => [i % NL, dir]).filter(([i, dir]) => loopKeep(i, dir)).map(([i, dir]) => wallTop(i, dir, dir));
    const turns = [];
    for (let i = 8; i < NL; i += 16) if (loopTan[i].dot(loopTan[(i + 8) % NL]) < 0.9995 && loopKeep(i, 1)) turns.push(wallTop(i, 1, 1));
    const up = (list, y) => list.map(([x, , z, yaw]) => [x, HWY_Y + y, z, yaw]);
    const face = (texture) => new THREE.MeshStandardMaterial({ map: texture, emissiveMap: texture, emissive: 0xffffff, emissiveIntensity: 0.18, roughness: 0.5 });
    const postGeo = new THREE.CylinderGeometry(0.035, 0.035, 1, 8);
    group.add(repeat('road:speed', new THREE.CircleGeometry(0.42, 32).translate(0, 0, 0.06), face(speedSign(80)), up(speeds, 2.9)));
    group.add(repeat('road:speed', new THREE.CylinderGeometry(0.425, 0.425, 0.02, 32).rotateX(Math.PI / 2).translate(0, 0, 0.046), plateBack, up(speeds, 2.9), true));
    group.add(repeat('road:speed', postGeo.clone().scale(1, 2.35, 1), steel, up(speeds, 2.1), true));
    group.add(repeat('road:turns', new THREE.PlaneGeometry(0.72, 0.72).translate(0, 0, 0.056), face(chevronSign()), up(turns, 1.85)));
    group.add(repeat('road:turns', new THREE.BoxGeometry(0.74, 0.74, 0.02).translate(0, 0, 0.044), plateBack, up(turns, 1.85), true));
    group.add(repeat('road:turns', postGeo.clone().scale(1, 1.3, 1), steel, up(turns, 1.55), true));
  }
  group.add(makeGarage());

  // --- 街灯（夜のドライブ用） -----------------------------------------------------------
  // 高速道路は 40m ごとに左右交互（片側 80m ごと）、取り付け道路は 30m ごと。支柱は壁の外、腕を道の上へ伸ばす。
  // 数十本の本物の光源は重いので、灯具を光らせ、真下の路面に加算の「光だまり」を置いて照らして見せる
  // （光だまりは夜・夕方だけ。灯具は霧に埋もれないように fog を切る。遠くまで灯の列が見える）
  const lamps = [];
  const addLamp = (p, t, half, side) => {
    const nx = t.z * side;
    const nz = -t.x * side;
    const px = p.x + nx * (half + 0.9);
    const pz = p.z + nz * (half + 0.9);
    const hx = p.x + nx * Math.max(0, half - 2.6);
    const hz = p.z + nz * Math.max(0, half - 2.6);
    lamps.push({ px, pz, hx, hz, y: p.y, yaw: Math.atan2(hx - px, hz - pz) });
  };
  for (let i = 0, k = 0; i < NL; i += 40, k++) {
    const side = k % 2 ? 1 : -1;
    const p = loopPts[i];
    const t = loopTan[i];
    const lx = p.x + t.z * side * (HWY_HALF + 0.9);
    const lz = p.z - t.x * side * (HWY_HALF + 0.9);
    if (insideAccess(lx, lz)) continue;
    // ループ橋の路面の上や、橋の下（支柱が橋を突き抜ける）には立てない
    if (insideRamp(lx, lz, null, -3) || insideRamp(p.x, p.z, null, -3)) continue;
    addLamp(p, t, HWY_HALF, side);
  }
  // ループ橋も 30m ごと（ループの外側・橋の両わき）。下の道の路面の上には立てない
  for (let i = 10, k = 0; i < NR - 10; i += 30, k++) {
    const p = rampPts[i];
    const t = rampTan[i];
    const side = k % 2 ? 1 : -1;
    const lx = p.x + t.z * side * (RAMP_HALF + 0.9);
    const lz = p.z - t.x * side * (RAMP_HALF + 0.9);
    if (insideLoop(lx, lz) || insideAccess(lx, lz)) continue;
    addLamp(p, t, RAMP_HALF, side);
  }
  for (let i = 12, k = 0; i < NA - 24; i += 30, k++) {
    const p = accessPts[i];
    if (p.x < GARAGE.maxX + 3) continue;
    addLamp(p, accessTan[i], ACCESS_HALF, k % 2 ? 1 : -1);
  }
  const LAMP_H = 9;
  const poleMat = new THREE.MeshStandardMaterial({ color: 0x8d9197, roughness: 0.5, metalness: 0.6 });
  const headMat = new THREE.MeshStandardMaterial({ color: 0x9aa0a8, emissive: 0xffd9a0, emissiveIntensity: 0.05, roughness: 0.4, fog: false });
  const poolTex = (() => {
    const c = document.createElement('canvas');
    c.width = 128;
    c.height = 128;
    const x = c.getContext('2d');
    const g = x.createRadialGradient(64, 64, 0, 64, 64, 64);
    g.addColorStop(0, 'rgba(255,255,255,1)');
    g.addColorStop(0.45, 'rgba(255,255,255,0.55)');
    g.addColorStop(1, 'rgba(255,255,255,0)');
    x.fillStyle = g;
    x.fillRect(0, 0, 128, 128);
    const tex = new THREE.CanvasTexture(c);
    tex.colorSpace = THREE.SRGBColorSpace;
    return tex;
  })();
  const poolMat = new THREE.MeshBasicMaterial({ map: poolTex, color: 0xffc98a, transparent: true, opacity: 0, blending: THREE.AdditiveBlending, depthWrite: false });
  const shape = lampGeometry(LAMP_H, 3.5);      // 支柱から灯具まで 3.5m（addLamp）
  const poles = new THREE.InstancedMesh(shape.body, poleMat, lamps.length);
  const heads = new THREE.InstancedMesh(shape.lens, headMat, lamps.length);
  const poolGeo = new THREE.PlaneGeometry(18, 18);
  poolGeo.rotateX(-Math.PI / 2);
  const pools = new THREE.InstancedMesh(poolGeo, poolMat, lamps.length);
  pools.renderOrder = 3;
  {
    const m4 = new THREE.Matrix4();
    const q = new THREE.Quaternion();
    const v = new THREE.Vector3();
    const sc = new THREE.Vector3();
    lamps.forEach((l, i) => {
      q.setFromAxisAngle(new THREE.Vector3(0, 1, 0), l.yaw);
      poles.setMatrixAt(i, m4.compose(v.set(l.px, l.y, l.pz), q, sc.set(1, 1, 1)));
      heads.setMatrixAt(i, m4);
      pools.setMatrixAt(i, m4.compose(v.set(l.hx, l.y + 0.06, l.hz), q, sc.set(1, 1, 1)));
    });
    for (const m of [poles, heads]) { m.castShadow = true; m.instanceMatrix.needsUpdate = true; }
    pools.instanceMatrix.needsUpdate = true;
    pools.visible = false;
    group.add(poles, heads, pools);
  }
  /** 夜の明るさ（0 = 昼、0.5 = 夕方、1 = 夜）：街灯を灯して、路面に光だまりを出す */
  function setNight(level) {
    headMat.emissiveIntensity = level > 0 ? 2.2 + level * 2 : 0.05;
    pools.visible = level > 0;
    poolMat.opacity = 0.6 * level;
  }

  // --- 走れる所（gt3.js の track） -------------------------------------------------
  const fa = { p: new THREE.Vector3(), t: new THREE.Vector3(), n: new THREE.Vector3() };
  const fl = { p: new THREE.Vector3(), t: new THREE.Vector3(), n: new THREE.Vector3() };
  const track = {
    length: LOOP_LENGTH,
    /** y（車の高さ）を渡すと、そこから 2.5m 以上上や下の道は選ばない（橋と、その下の道） */
    nearest(x, z, sHint = null, y = null) {
      const onRamp = sHint !== null && sHint >= RAMP_OFS;
      const onLoop = sHint !== null && sHint >= LOOP_OFS && !onRamp;
      const onAccess = sHint !== null && sHint < LOOP_OFS;
      const a = accessNearest(x, z, onAccess ? sHint : null);
      const l = loopNearest(x, z, onLoop ? sHint - LOOP_OFS : null);
      const r = rampNearest(x, z, onRamp ? sHint - RAMP_OFS : null);
      const ha = accessHalf(a.s);
      // どの道にどれだけ入っているか（負ほど内側）。取り付け道路・ループ橋の端より先は、その道の外
      const inA = a.along < -0.01 && a.s <= 0 ? Math.abs(a.lateral) - ha + 0.5 : a.along > NA ? 99 : Math.abs(a.lateral) - ha;
      const inL = Math.abs(l.lateral) - HWY_HALF;
      const inR = r.along < 0 || r.along > NR ? 99 : Math.abs(r.lateral) - RAMP_HALF;
      const cands = [
        { in: inA, y: a.y, hit: () => ({ s: a.s, lateral: a.lateral, y: a.y, road: 'access', half: ha, along: a.along }) },
        { in: inL, y: l.y, hit: () => ({ s: l.s + LOOP_OFS, lateral: l.lateral, y: l.y, road: 'loop', half: HWY_HALF }) },
        { in: inR, y: r.y, hit: () => ({ s: r.s + RAMP_OFS, lateral: r.lateral, y: r.y, road: 'ramp', half: RAMP_HALF, along: r.along }) },
      ];
      const ok = y === null ? cands : cands.filter((c) => Math.abs(c.y - y) < 2.5);
      const pool = ok.length ? ok : cands;
      let best = pool[0];
      for (const c of pool) if (c.in < best.in) best = c;
      return best.hit();
    },
    frame(s) {
      if (s >= RAMP_OFS) return roadFrame('ramp', s - RAMP_OFS, fl);
      return s >= LOOP_OFS ? roadFrame('loop', s - LOOP_OFS, fl) : roadFrame('access', s, fa);
    },
    onGrass: () => false,
    // 路面の端から 1m 内（車の半幅ぶん）で止める
    limit: (after) => after.half - 1.0,
    targetY: (after) => after.y,
    /** ガレージの奥の壁（取り付け道路の始まりより後ろへは下がれない） */
    constrain(pos, after) {
      if (after.road !== 'access' || after.along > -0.2) return false;
      roadFrame('access', 0, fa);
      const back = -0.2 - after.along;
      pos.x += fa.t.x * back;
      pos.z += fa.t.z * back;
      return true;
    },
  };

  return {
    group,
    track,
    setNight,
    lamps,
    /** 高架の橋脚にぶつかるか（ジェットスキー） */
    pierBlocked(x, z) { return piers.some((p) => (p.x - x) ** 2 + (p.z - z) ** 2 < 2.2 * 2.2); },
    /** ガレージの壁（歩いて通り抜けない。world.js の clampToBounds） */
    garageBlocks(x, z, inset = 0) {
      const G = GARAGE;
      const m = 0.1 + inset;
      if (x > G.minX - m && x < G.maxX + m && Math.abs(z - (G.minZ - 0.07)) < 0.07 + m) return true;
      if (x > G.minX - m && x < G.maxX + m && Math.abs(z - (G.maxZ + 0.07)) < 0.07 + m) return true;
      return Math.abs(x - (G.minX - 0.07)) < 0.07 + m && z > G.minZ - m && z < G.westWallTo + m;
    },
    piers,
    accessLength: ACCESS_LENGTH,
    park: F40_PARK,
  };
}
