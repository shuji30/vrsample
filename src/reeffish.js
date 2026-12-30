import * as THREE from 'three';
import { SEA_LEVEL } from './hill.js';
import { createFishBody, createFishMaterial } from './fishbody.js';

/**
 * サンゴ礁の熱帯魚（reef.js の根のまわり）。種類ごとに 1 つの形（fishbody.js。目・えら・ひれ・うろこ）を、インスタンスで何匹も描く。
 *
 *   クマノミ（オレンジに白い帯 3 本）……イソギンチャクのすぐ上で、2〜3 匹ずつ
 *   デバスズメダイ（青緑の小さな魚）……根の上に群れ（50 匹）
 *   ナンヨウハギ（青に黒い模様、黄色い尾）・キイロハギ（まっ黄色、円い体）・
 *   チョウチョウウオ（白と黄に黒い目の帯）・ツノダシ（白と黒の帯、長い背びれ）……根から根へゆっくり
 *   ブダイ（青緑にピンク、大きい）……礁の中を大きく回る
 * 泳ぎ方：それぞれの「家」（イソギンチャク・根）のまわりの行き先へ向かい、着いたら次の行き先へ。
 * 群れは互いに離れすぎず・近すぎず。ダイバー（プレイヤー・女の子）が近づくと、体をひねって矢のように逃げる（秒速 2.5〜3.5m）。
 * 急に近づくほど遠くから気づき、群れでは近くの仲間へ次々に伝わる。クマノミはイソギンチャクへ飛び込む。
 * 海の底・根の上・水面より出ない。体はシェーダーでくねらせる（速いほど速く・大きく）
 */
// 見えやすいように、本物より 1.6 倍大きく（10cm の魚は、2m 先では点にしか見えない）
const FISH_SCALE = 1.6;
const SPECIES = [
  { key: 'clown', count: 18, len: 0.11, height: 0.42, width: 0.35, speed: 0.35, home: 'anemone', roam: 0.45, color: clownColor, tail: 'round', scales: 22, finColor: 0xff7a20, finEdge: 0x121212, iris: 0xff8a30, blunt: 2.4, dorsal: [0.24, 0.92, 0.2], anal: [0.6, 0.92, 0.2], tailSpread: 0.75, stalk: 0.36 },
  { key: 'chromis', count: 90, len: 0.08, height: 0.4, width: 0.28, speed: 0.6, home: 'school', roam: 2.2, color: (u, v) => mix(0x6fe0d8, 0x3a9bd8, v * 0.5 + 0.5), tail: 'fork', scales: 18, finColor: 0x7fd6dc, iris: 0xd8f0ee, eyeSize: 1.2, dorsal: [0.28, 0.9, 0.2], stalk: 0.24 },
  { key: 'bluetang', count: 14, len: 0.26, height: 0.55, width: 0.2, speed: 0.55, home: 'head', roam: 4, color: blueTangColor, tail: 'fork', scales: 40, finColor: 0x2446cc, finEdge: 0x0c1020, iris: 0xe8e2c8, eyeAt: [0.12, 0.42], eyeSize: 0.75, blunt: 2.6, dorsal: [0.2, 0.95, 0.13], anal: [0.42, 0.95, 0.12], stalk: 0.2 },
  { key: 'yellowtang', count: 18, len: 0.2, height: 0.78, width: 0.18, speed: 0.45, home: 'head', roam: 3, color: () => 0xffd21a, tail: 'fork', scales: 44, finColor: 0xffc814, iris: 0xfff0b0, eyeAt: [0.17, 0.45], eyeSize: 0.6, snout: 0.12, peak: 0.45, blunt: 1.6, dorsal: [0.22, 0.95, 0.22], anal: [0.42, 0.95, 0.2], stalk: 0.14, tailSpread: 0.55 },
  { key: 'butterfly', count: 12, len: 0.16, height: 0.8, width: 0.16, speed: 0.4, home: 'head', roam: 3, color: butterflyColor, tail: 'round', scales: 24, finColor: 0xffd030, finEdge: 0x2a2416, iris: 0x2a2416, eyeAt: [0.16, 0.3], eyeSize: 0.62, snout: 0.08, peak: 0.48, blunt: 1.5, dorsal: [0.25, 0.96, 0.17], anal: [0.5, 0.96, 0.16], stalk: 0.14, tailSpread: 0.42 },
  { key: 'idol', count: 8, len: 0.2, height: 0.85, width: 0.16, speed: 0.45, home: 'head', roam: 4, color: idolColor, tail: 'fork', crest: true, scales: 46, finColor: 0xf4efd8, finEdge: 0x17171a, iris: 0x6a4a20, eyeAt: [0.18, 0.42], eyeSize: 0.55, snout: 0.07, peak: 0.48, blunt: 1.4, dorsal: [0.3, 0.95, 0.12], anal: [0.5, 0.95, 0.2], stalk: 0.13, tailSpread: 0.4 },
  { key: 'parrot', count: 5, len: 0.55, height: 0.42, width: 0.28, speed: 0.8, home: 'reef', roam: 14, color: parrotColor, tail: 'fork', scales: 13, finColor: 0x2f9ad0, finEdge: 0xf07ab8, iris: 0xf0a050, eyeAt: [0.15, 0.5], eyeSize: 0.62, snout: 0.3, blunt: 2.6, dorsal: [0.24, 0.9, 0.14], anal: [0.6, 0.9, 0.13], stalk: 0.36, tailSpread: 0.8 },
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

  for (const sp of SPECIES) {
    const { geometry, map } = createFishBody(sp);
    const swim = new THREE.InstancedBufferAttribute(new Float32Array(sp.count * 2), 2);
    swim.setUsage(THREE.DynamicDrawUsage);
    geometry.setAttribute('aSwim', swim);
    const mesh = new THREE.InstancedMesh(geometry, createFishMaterial(map, sp.len), sp.count);
    mesh.frustumCulled = false;
    mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    group.add(mesh);
    const fish = [];
    for (let i = 0; i < sp.count; i++) {
      let home;
      if (sp.home === 'anemone') home = reef.anemones[i % reef.anemones.length].clone();
      else if (sp.home === 'school') { const h = heads[Math.floor(i / 30) % heads.length]; home = new THREE.Vector3(h.x, h.y + h.size * 0.9 + 0.8, h.z); }  // 30 匹ずつの群れ
      else if (sp.home === 'head') { const h = heads[Math.floor(Math.random() * heads.length)]; home = new THREE.Vector3(h.x, h.y + h.size * 0.7, h.z); }
      else home = new THREE.Vector3(reef.heads[0].x, reef.heads[0].y + 2, reef.heads[0].z);
      const f = {
        home, pos: home.clone().add(new THREE.Vector3(rand(-1, 1), rand(-0.3, 0.3), rand(-1, 1)).multiplyScalar(sp.roam * 0.5)),
        vel: new THREE.Vector3(rand(-1, 1), 0, rand(-1, 1)).multiplyScalar(sp.speed * 0.3),
        target: new THREE.Vector3(), next: 0, yaw: rand(0, 6), pitch: 0, scale: rand(0.85, 1.2) * FISH_SCALE,
        phase: rand(0, 6), amp: 0.4, roll: 0,
        flee: 0, alarm: 0, burst: 0, dir: new THREE.Vector3(),   // 逃げている残り時間・気づくまでの時間・逃げる速さ・向き
      };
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
   */
  function update(dt, divers = []) {
    if (!group.visible) return;
    dt = Math.min(dt, 0.05);
    divers.forEach((dv, i) => {
      const s = (seen[i] ??= { at: dv.clone(), v: new THREE.Vector3() });
      _p.subVectors(dv, s.at).divideScalar(Math.max(dt, 1e-3));
      if (_p.lengthSq() < 100) s.v.lerp(_p, Math.min(1, dt * 8));   // 乗り降りで飛んだときは数えない
      s.at.copy(dv);
    });
    for (const { sp, mesh, fish, swim } of schools) {
      for (let i = 0; i < fish.length; i++) {
        const f = fish[i];
        f.next -= dt;
        if (f.next <= 0 || f.pos.distanceToSquared(f.target) < 0.04) pickTarget(sp, f);
        // 行き先へ
        _p.subVectors(f.target, f.pos);
        const d = _p.length();
        const want = _p.multiplyScalar(Math.min(1, d) * sp.speed / Math.max(d, 1e-3));
        // 群れ：近すぎる仲間から離れる（同じ種類だけ、近い何匹か）
        if (sp.home === 'school' || sp.home === 'head') {
          for (let k = Math.max(0, i - 6); k < Math.min(fish.length, i + 6); k++) {
            if (k === i) continue;
            const o = fish[k];
            const dx = f.pos.x - o.pos.x;
            const dy = f.pos.y - o.pos.y;
            const dz = f.pos.z - o.pos.z;
            const dd = dx * dx + dy * dy + dz * dz;
            const min = sp.len * 3;
            if (dd < min * min && dd > 1e-6) { const s = (min - Math.sqrt(dd)) / min * sp.speed * 2; want.x += dx * s; want.y += dy * s; want.z += dz * s; }
          }
          // デバスズメダイ：群れの真ん中へも少し寄る
          if (sp.home === 'school') { want.x += (f.home.x - f.pos.x) * 0.15; want.z += (f.home.z - f.pos.z) * 0.15; }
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
        const max = Math.max(sp.speed * 2.2, f.vel.length() * Math.exp(-dt * 2.2));   // 逃げたあとは、すべるように遅くなる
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
