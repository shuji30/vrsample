import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { audioContext, bus, spatial } from './mixer.js';
import { VERSION } from './version.js';
import { prepare } from './shaderprep.js';
import { clearLine, findPath, freeAround } from './pathfind.js';

/**
 * ウェルシュ・コーギー（ペンブローク）の「こむぎ」。庭と公園に放し飼いにしてある。
 *
 * 見た目（Blender で作ったモデル models/corgi.glb）：胴長で脚が短い。大きな立ち耳、トライカラー（背中・頭の上は黒、ほお・わき腹・お尻は茶、
 * 口先・額の筋・胸・おなか・足先は白。目の上に茶色いまゆ）。本物の犬に寄せた、くさび形の顔と小さめの茶色い目。赤い革の首輪に、
 * 丸い迷子札。作り方は blender/corgi/make_corgi_real.py。体の毛並みはここで重ねる殻（addFur）で描く。読めないときに出る、コードで組んだ模型は、赤茶に白（胸・口のまわり・脚・おなか・額の筋）、
 * ふわふわのお尻（しっぽは短い）。体高 0.3m・体長 0.6m。
 *
 * ふるまい（ひとつずつ切り替える）
 *   wander  … 近くの芝生をとことこ歩く。着いたら、においをかぐ・座る・伏せる
 *   zoomies … ときどき急に全力で、ぐるぐる大きな輪を描いて走りまわる（「走りまわってる」）
 *   chase   … キャッチボールの球が飛んだり転がったりしたら、追いかける（くわえはしない）
 *   greet   … プレイヤーが近くに来ると、寄ってきて前に座り、お尻を振って見上げる
 *   follow  … ときどき女の子のあとをついて歩く
 *   happy   … なでられた（VR は手を頭に近づける、PC はクリック）。お尻を振って「ワン！」
 *   fetch   … 投げたブーメラン（boomerang.js）が地面に落ちたら、吠えて走っていき、くわえる
 *   bring   … くわえたブーメランを、プレイヤーの 1m 前まで持ってきて放し、座ってお尻を振る
 *             （どうしても近づけない所に落ちたら、あきらめる。ブーメランは食卓へ戻る）
 * 取りに行く・持ってくる・寄ってくる・ついて歩くときは、壁や柵をよける道（pathfind.js）を通る。家の中と外も行き来する。
 * 歩ける範囲（world.js の clampToBounds）の中だけを動き、池・柵・建物は避ける（ぶつかったら行き先を替える）。
 */

const BARK_COOLDOWN = 4;

function createBark() {
  let ctx = null;
  function ensure() {
    if (ctx) return ctx;
    ctx = audioContext();
    if (!ctx) return null;
    return ctx;
  }
  /** 「ワン」をひとつ。at は遅らせる秒、volume は距離で小さくした大きさ */
  function woof(at, volume, out) {
    const t = ctx.currentTime + at;
    const osc = ctx.createOscillator();
    osc.type = 'sawtooth';
    osc.frequency.setValueAtTime(520, t);
    osc.frequency.exponentialRampToValueAtTime(300, t + 0.13);
    const formant = ctx.createBiquadFilter();
    formant.type = 'bandpass';
    formant.frequency.value = 1100;
    formant.Q.value = 1.4;
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(volume, t + 0.012);
    g.gain.exponentialRampToValueAtTime(0.0001, t + 0.16);
    osc.connect(formant).connect(g).connect(out);
    osc.start(t);
    osc.stop(t + 0.2);
  }
  return {
    /** position があれば、その向きから聞こえる（大きさは volume で決める） */
    bark(times, volume, position = null) {
      if (!ensure()) return;
      const out = (position && spatial(position)?.node) || bus('sfx');
      if (ctx.state === 'suspended') ctx.resume().catch(() => {});
      for (let i = 0; i < times; i++) woof(i * 0.24, volume, out);
    },
  };
}

/** こむぎの模型。+Z が前、原点は足元 */
function createModel() {
  const root = new THREE.Group();
  const bodyPivot = new THREE.Group();
  root.add(bodyPivot);
  const red = new THREE.MeshStandardMaterial({ color: 0xd4843a, roughness: 0.85 });
  const white = new THREE.MeshStandardMaterial({ color: 0xf6f1e8, roughness: 0.9 });
  const dark = new THREE.MeshStandardMaterial({ color: 0x1a1512, roughness: 0.4 });
  const pink = new THREE.MeshStandardMaterial({ color: 0xe8a0a0, roughness: 0.8 });
  const sphere = new THREE.SphereGeometry(1, 18, 12);
  const shade = (m) => { m.castShadow = true; return m; };
  const blob = (mat, sx, sy, sz, x, y, z, parent = bodyPivot) => {
    const m = shade(new THREE.Mesh(sphere, mat));
    m.scale.set(sx, sy, sz);
    m.position.set(x, y, z);
    parent.add(m);
    return m;
  };
  // 胴（長い）・胸（白）・おなか（白）・お尻（ふわふわ）
  blob(red, 0.13, 0.12, 0.3, 0, 0.27, -0.02);
  blob(white, 0.1, 0.1, 0.1, 0, 0.25, 0.2);
  blob(white, 0.1, 0.06, 0.24, 0, 0.19, -0.02);
  const butt = blob(red, 0.13, 0.13, 0.12, 0, 0.29, -0.25);
  blob(white, 0.08, 0.07, 0.05, 0, 0.26, -0.34, butt.parent);
  const tail = blob(red, 0.04, 0.04, 0.05, 0, 0.34, -0.37);
  // 首と頭
  const neck = new THREE.Group();
  neck.position.set(0, 0.33, 0.22);
  bodyPivot.add(neck);
  blob(red, 0.09, 0.1, 0.09, 0, 0.02, 0.02, neck);
  const head = new THREE.Group();
  head.position.set(0, 0.1, 0.08);
  neck.add(head);
  blob(red, 0.1, 0.09, 0.1, 0, 0, 0, head);
  // 口先：上は赤茶、下あごのまわりだけ白（大きな白い口先にすると、正面から卵のように見えた）
  blob(red, 0.05, 0.04, 0.075, 0, -0.02, 0.085, head);
  blob(white, 0.045, 0.03, 0.065, 0, -0.045, 0.09, head);
  blob(dark, 0.02, 0.016, 0.016, 0, -0.012, 0.158, head);
  blob(white, 0.014, 0.05, 0.012, 0, 0.045, 0.092, head);    // 額の白い筋
  for (const side of [-1, 1]) {
    blob(dark, 0.017, 0.02, 0.012, side * 0.045, 0.025, 0.085, head);
    // 大きな立ち耳（外は赤茶、内は桃色）
    const ear = new THREE.Group();
    ear.position.set(side * 0.055, 0.075, -0.01);
    ear.rotation.z = -side * 0.35;
    head.add(ear);
    const outer = shade(new THREE.Mesh(new THREE.ConeGeometry(0.045, 0.12, 4), red));
    outer.position.y = 0.05;
    outer.scale.z = 0.35;
    ear.add(outer);
    const inner = new THREE.Mesh(new THREE.ConeGeometry(0.03, 0.08, 4), pink);
    inner.position.set(0, 0.04, 0.012);
    inner.scale.z = 0.25;
    ear.add(inner);
  }
  // 舌（走っているときに出す）
  const tongue = new THREE.Mesh(new THREE.BoxGeometry(0.03, 0.006, 0.05), pink);
  tongue.position.set(0, -0.07, 0.13);
  tongue.rotation.x = 0.5;
  tongue.visible = false;
  head.add(tongue);
  // 短い脚（白い足先）
  const legs = [];
  for (const [x, z] of [[0.07, 0.17], [-0.07, 0.17], [0.07, -0.2], [-0.07, -0.2]]) {
    const hip = new THREE.Group();
    hip.position.set(x, 0.2, z);
    bodyPivot.add(hip);
    const leg = shade(new THREE.Mesh(new THREE.CylinderGeometry(0.03, 0.028, 0.16, 8), red));
    leg.position.y = -0.08;
    hip.add(leg);
    const paw = shade(new THREE.Mesh(sphere, white));
    paw.scale.set(0.035, 0.025, 0.045);
    paw.position.set(0, -0.17, 0.01);
    hip.add(paw);
    legs.push({ hip, front: z > 0, side: x > 0 ? 1 : -1 });
  }
  return { root, bodyPivot, neck, head, tail, butt, legs, tongue };
}

/**
 * 毛並み（シェルファー）。体のメッシュを、法線の向きへ少しずつふくらませた殻として何枚も重ねて描く。
 * 殻ごとに「毛の根元から見て、その高さまで伸びている毛」だけを残し、ほかは捨てる（discard）。
 * 毛は、体の元の位置（骨で動かす前）を細かい升に分けて、升ごとに長さを決める。だから動いても毛はずれない。
 * 半透明を使わないので、描く順番を気にしなくてよい。?fur=0 で切れる（?fur=12 のように枚数も変えられる）。
 */
const FUR_SHELLS = (() => {
  const v = new URLSearchParams(globalThis.location?.search ?? '').get('fur');
  return v === null ? 14 : Math.max(0, Math.min(24, Number(v) | 0));
})();
const FUR_LENGTH = 0.012;    // 毛の長さ（m）。胸のえり巻きとお尻は長め、口先・耳・足先は短い
const FUR_DENSITY = 760;     // 1m あたりの毛の升の数（1.3mm 間隔）
const FUR_NEAR = 14;         // これより遠いと、毛の殻は描かない（見分けられない）
function addFur(mesh) {
  if (!FUR_SHELLS || !mesh.isSkinnedMesh) return;
  for (let i = 1; i <= FUR_SHELLS; i++) {
    const mat = mesh.material.clone();
    const shell = i / FUR_SHELLS;
    mat.onBeforeCompile = (sh) => {
      sh.uniforms.uShell = { value: shell };
      sh.vertexShader = sh.vertexShader
        .replace('#include <common>', `#include <common>
          uniform float uShell;
          varying vec3 vFurP;
          varying float vFurM;
          // 毛の長さの倍率（座標は Y が上・+Z が前・原点は足元）
          float furMask(vec3 p) {
            float m = 1.0;
            m *= mix(1.0, 0.3, smoothstep(0.300, 0.335, p.z));                                // 口先
            m *= 1.0 - smoothstep(0.378, 0.396, p.y) * smoothstep(0.015, 0.028, abs(p.x)) * 0.72;    // 耳（短い毛。内側には付けない）
            m *= smoothstep(0.010, 0.026, length(vec3(abs(p.x), p.yz) - vec3(0.0315, 0.3535, 0.3165)));                  // 目のまわり
            m *= mix(0.35, 1.0, smoothstep(0.03, 0.08, p.y));                               // 足先
            m += 0.8 * clamp(1.0 - length((p - vec3(0.0, 0.215, 0.205)) / vec3(0.11, 0.11, 0.08)), 0.0, 1.0);   // 胸のえり巻き
            m += 0.6 * clamp(1.0 - length((vec3(abs(p.x), p.yz) - vec3(0.045, 0.16, -0.25)) / vec3(0.08, 0.10, 0.08)), 0.0, 1.0);   // お尻
            return m;
          }`)
        .replace('#include <beginnormal_vertex>', '#include <beginnormal_vertex>\n vec3 furN = objectNormal;')
        .replace('#include <begin_vertex>', `#include <begin_vertex>
          vFurP = position;
          vFurM = furMask(position);
          vec3 fn = normalize(furN);
          // 背中・腰の上は短く、なでつけた毛（立てるととげとげに見える）
          float back = smoothstep(0.3, 0.8, fn.y) * smoothstep(0.17, 0.21, position.y) * (1.0 - smoothstep(0.24, 0.30, position.z));   // 首の付け根まで
          vFurM *= mix(1.0, 0.7, back);
          if (position.y > 0.385) vFurM *= 1.0 - smoothstep(0.1, 0.4, fn.z);
          float furLen = ${FUR_LENGTH.toFixed(4)} * vFurM * uShell;
          // 毛は体に沿って後ろ・下へ寝かせる（毛先ほど大きく。根元の升はそのままなので、毛が傾く）
          vec3 comb = vec3(0.0, -0.45, -1.0);
          comb = comb - fn * dot(comb, fn);
          transformed += fn * furLen * 0.62 + comb * furLen * uShell * mix(1.25, 1.9, back);`);
      sh.fragmentShader = sh.fragmentShader
        .replace('#include <common>', `#include <common>
          uniform float uShell;
          varying vec3 vFurP;
          varying float vFurM;
          float furHash(vec3 c) { return fract(sin(dot(c, vec3(12.9898, 78.233, 37.719))) * 43758.5453); }`)
        .replace('#include <clipping_planes_fragment>', `#include <clipping_planes_fragment>
          // 升の格子は斜めに回し、ゆるく波打たせる（まっすぐな格子を背中の面で切ると、等高線のような縞が出る）
          const mat3 FUR_ROT = mat3(0.36, 0.48, -0.80, -0.80, 0.60, 0.00, 0.48, 0.64, 0.60);
          vec3 fp = FUR_ROT * vFurP * ${FUR_DENSITY.toFixed(1)};
          fp += 0.9 * sin(fp.yzx * 0.37 + sin(fp.zxy * 0.23) * 2.0);
          vec3 cell = floor(fp);
          // 毛の束：となりどうしの毛が寄って、少し長い束・短い束になる
          float clump = furHash(floor(fp / 5.0) + 9.0);
          float h = 0.42 + 0.34 * furHash(cell) + 0.24 * clump;                                            // この升の毛の長さ（0〜1）。そろえると輪郭がなめらか
          vec3 off = vec3(furHash(cell + 1.7), furHash(cell + 3.1), furHash(cell + 5.3)) - 0.5;
          float r = length(fract(fp) - 0.5 - off * 0.3);
          if (vFurM < 0.15 || uShell > h || r > 0.52 * (1.0 - 0.4 * uShell / h)) discard;   // 毛先は少しだけ細く（とがらせない）`)
        .replace('#include <color_fragment>', `#include <color_fragment>
          diffuseColor.rgb *= mix(0.76, 1.05, uShell) * (0.90 + 0.17 * furHash(floor(vFurP * vec3(520.0, 300.0, 150.0))));                                        // 根元は暗く、毛先は明るく`);
    };
    mat.customProgramCacheKey = () => 'corgi-fur';
    const s = new THREE.SkinnedMesh(mesh.geometry, mat);
    s.name = `${mesh.name}_fur${i}`;
    s.position.copy(mesh.position); s.quaternion.copy(mesh.quaternion); s.scale.copy(mesh.scale);
    s.bind(mesh.skeleton, mesh.bindMatrix);
    s.bindMode = mesh.bindMode;
    s.castShadow = false; s.receiveShadow = true; s.frustumCulled = false;
    mesh.parent.add(s);
  }
}

/**
 * Blender で作ったこむぎ（models/corgi.glb。作り方は blender/corgi/）。骨が入っていて、ここで骨を回して動かす。
 * +Z が前、原点は足元。骨のローカル X は、どれも犬の左（+X）を向けてある（ローカル X で回す = 前後に振る）。
 * 読めなければ、上のコードで組んだ模型のまま動く。
 */
async function loadRiggedModel(url) {
  const gltf = await new GLTFLoader().loadAsync(url);
  const root = gltf.scene;
  const bones = {};
  root.traverse((o) => {
    if (o.isBone) bones[o.name] = o;
    if (o.isMesh) { o.castShadow = true; o.frustumCulled = false; }
  });
  const furBody = [];
  const shells = [];
  root.traverse((o) => { if (o.isSkinnedMesh && o.material?.name === 'CorgiFur') furBody.push(o); });
  for (const m of furBody) addFur(m);
  root.traverse((o) => { if (/_fur\d+$/.test(o.name)) shells.push(o); });
  const need = ['hips', 'spine', 'neck', 'head', 'tail', 'earL', 'earR'];
  for (const leg of ['front', 'hind']) for (const s of ['L', 'R']) need.push(`${leg}Upper${s}`, `${leg}Lower${s}`, `${leg}Paw${s}`);
  for (const n of need) if (!bones[n]) throw new Error(`corgi.glb に骨 ${n} がありません`);
  // 骨の「元の向き」を親（新しく挟むグループ）へ移して、骨そのものの回転は 0 から始める（rotation.x = 角度、と書けるように）
  for (const n of need) {
    const b = bones[n];
    const rest = new THREE.Group();
    rest.position.copy(b.position);
    rest.quaternion.copy(b.quaternion);
    b.parent.add(rest);
    rest.add(b);
    b.position.set(0, 0, 0);
    b.quaternion.identity();
  }
  const bodyPivot = new THREE.Group();
  bodyPivot.add(root);
  const outer = new THREE.Group();
  outer.add(bodyPivot);
  const legs = [['front', 'L'], ['front', 'R'], ['hind', 'L'], ['hind', 'R']].map(([leg, s]) => ({
    hip: bones[`${leg}Upper${s}`], lower: bones[`${leg}Lower${s}`], paw: bones[`${leg}Paw${s}`], front: leg === 'front', side: s === 'L' ? 1 : -1,
  }));
  return {
    rigged: true, shells, root: outer, bodyPivot, legs,
    hips: bones.hips, spine: bones.spine, neck: bones.neck, head: bones.head, tail: bones.tail, ears: [bones.earL, bones.earR],
    tongue: root.getObjectByName('CorgiTongue'), mouth: root.getObjectByName('CorgiMouth'),
  };
}

/**
 * @param {object} o
 * @param {THREE.Scene} o.scene
 * @param {(x: number, z: number, inset: number, from?: {x,z}) => {x,z}} o.clamp 歩ける範囲へ寄せる（前の位置 from から動くとき）
 * @param {(x: number, z: number, inset: number) => boolean} o.canStand そこに立てるか（道を探すとき）
 * @param {(x: number, z: number) => number} o.groundHeight
 * @param {() => THREE.Vector3} o.playerPosition 目の位置（カメラ）
 * @param {() => THREE.Vector3|null} o.girlPosition
 * @param {THREE.Object3D} o.ball キャッチボールの球
 * @param {object} [o.boomerang] ブーメラン（boomerang.js）
 * @param {() => THREE.Object3D[]} o.hands VR の手（なでる）
 */
export function createCorgi({ scene, clamp, canStand, groundHeight = () => 0, playerPosition, girlPosition, ball, boomerang = null, voice = null, onPet = null, areas }) {
  let hands = () => [];
  let model = createModel();
  const group = new THREE.Group();
  group.name = 'corgi';
  group.add(model.root);
  scene.add(group);
  // Blender で作ったモデルが読めたら、入れ替える（版を付けて読む：作り直しても名前が同じなので、ブラウザが古いファイルを出さないように）
  loadRiggedModel(`./models/corgi.glb?v=${encodeURIComponent(VERSION)}`).then(async (rigged) => {
    await prepare(rigged.root);
    group.remove(model.root);
    model = rigged;
    group.add(model.root);
  }).catch((err) => console.warn('[corgi] models/corgi.glb を読めませんでした。コードで組んだ模型のまま動かします', err));
  // なでるときにつかめる所（体のまわりの見えない箱。PC はクリック、VR はトリガー）
  const body = new THREE.Mesh(new THREE.BoxGeometry(0.34, 0.45, 0.75), new THREE.MeshBasicMaterial({ visible: false }));
  body.position.y = 0.25;
  group.add(body);
  body.userData.interactive = true;

  const barkSound = createBark();
  const pos = new THREE.Vector3(2.5, 0, -8.5);
  group.position.copy(pos);
  let yaw = 0;
  let speed = 0;
  let mode = 'wander';
  let modeTime = 0;
  let target = new THREE.Vector2(pos.x, pos.z);
  let pose = 'stand';          // stand / sit / lie / sniff
  let poseFor = 0;
  let wantSpeed = 0;
  let phase = 0;
  let clock = 0;
  let zoomLeft = 0;
  let zoomCenter = new THREE.Vector2();
  let zoomAngle = 0;
  let nextZoomies = 25 + Math.random() * 30;
  let nextFollow = 40 + Math.random() * 40;
  let lastGreet = -100;
  let lastBark = -100;
  let wag = 0;
  let stuck = 0;
  let happyFor = 0;
  const tmp = new THREE.Vector3();
  const headWorld = new THREE.Vector3();
  const MOUTH = new THREE.Vector3(0, -0.055, 0.15);   // 頭（head）から見た口先
  const mouthWorld = new THREE.Vector3();
  const carryEuler = new THREE.Euler();
  let fetches = 0;

  const angleDelta = (a, b) => Math.atan2(Math.sin(a - b), Math.cos(a - b));
  const rand = (a, b) => a + Math.random() * (b - a);

  function pickWanderTarget(radius = 6) {
    // 近くの、歩ける範囲の中の点（遠くの範囲へもときどき）
    for (let k = 0; k < 12; k++) {
      let x;
      let z;
      if (Math.random() < 0.15 && areas?.length) {
        const a = areas[Math.floor(Math.random() * areas.length)];
        x = rand(a.minX, a.maxX);
        z = rand(a.minZ, a.maxZ);
      } else {
        const ang = Math.random() * Math.PI * 2;
        const r = rand(1.5, radius);
        x = pos.x + Math.cos(ang) * r;
        z = pos.z + Math.sin(ang) * r;
      }
      if (canStand(x, z, 0.3)) { target.set(x, z); return; }
    }
    target.set(pos.x, pos.z);
  }

  function setMode(next) {
    mode = next;
    modeTime = 0;
    way = null;
    pose = 'stand';
  }

  function bark(times = 1) {
    if (clock - lastBark < BARK_COOLDOWN) return;
    lastBark = clock;
    const d = playerPosition().distanceTo(pos);
    barkSound.bark(times, THREE.MathUtils.clamp(0.5 / Math.max(1, d / 2), 0.04, 0.45), pos);
  }

  /** なでられた */
  function pet() {
    setMode('happy');
    happyFor = 3.5;
    wag = 1;
    bark(2);
    voice?.say('corgiPet', { chance: 0.8 });
    onPet?.();
  }
  body.userData.onSelect = pet;

  function steerTo(x, z, dt, run) {
    const dx = x - pos.x;
    const dz = z - pos.z;
    const d = Math.hypot(dx, dz);
    if (d > 0.05) {
      const want = Math.atan2(dx, dz);
      const rate = run ? 5.5 : 3.5;
      yaw += THREE.MathUtils.clamp(angleDelta(want, yaw), -rate * dt, rate * dt);
    }
    return d;
  }

  // --- 道 ---------------------------------------------------------------------------
  const INSET = 0.27;       // 体の半径より少し広く（道の角で引っかからないように）
  const free = (x, z) => canStand(x, z, INSET);
  let way = null;           // { points, goal: {x, z}, at: 探した時刻, off: 行き先から道の終わりまでの距離 }
  /**
   * (x, z) へ、壁や柵をよけて進む。返すのは { left: 道のりの残り, off: 道の終わりと行き先の距離 }。近づけなければ null
   */
  function goTo(x, z, dt, run) {
    const moved = way ? Math.hypot(x - way.goal.x, z - way.goal.z) : Infinity;
    if (!way || way.stale || (moved > 0.5 && clock - way.at > 0.4) || clock - way.at > 15) {
      let end = null;
      let points = null;
      // いちばん近い点が袋小路（メリーゴーランドと垣根のあいだなど）なら、ほかの向きの点を試す
      // せまい所は、粗い升目（0.3m）だと通れないことがあるので、細かい升目でもう一度。時間をかけすぎない（絵が止まるので）
      const began = performance.now();
      for (const c of freeAround(free, x, z, 4)) {
        end = c;
        points = findPath(free, pos, c) ?? findPath(free, pos, c, { cell: 0.17, limit: 40000 });
        if (points || performance.now() - began > 40) break;
      }
      way = { points, goal: { x, z }, at: clock, off: end ? Math.hypot(end.x - x, end.z - z) : Infinity };
    }
    if (!way.points) return null;
    while (way.points.length > 1 && (Math.hypot(way.points[0].x - pos.x, way.points[0].z - pos.z) < 0.12 || clearLine(free, pos, way.points[1]))) way.points.shift();
    let left = 0;
    let p = pos;
    for (const q of way.points) { left += Math.hypot(q.x - p.x, q.z - p.z); p = q; }
    if (left >= 0.35) steerTo(way.points[0].x, way.points[0].z, dt, run);   // 着いたら、向きは呼んだ側が決める
    // 曲がり角では、向きが合うまで緩める（勢いよく壁へ向かわないように）
    const turn = Math.abs(angleDelta(Math.atan2(way.points[0].x - pos.x, way.points[0].z - pos.z), yaw));
    return { left, off: way.off, slow: turn > 1 ? 0.25 : turn > 0.5 ? 0.6 : 1 };
  }

  function update(dt) {
    clock += dt;
    modeTime += dt;
    const player = playerPosition();
    const girl = girlPosition?.();
    const bd = ball?.userData;
    const ballFree = bd && !bd.held;
    const ballFast = ballFree && (bd.velocity?.length?.() ?? 0) > 1.2;
    const playerNear = Math.hypot(player.x - pos.x, player.z - pos.z) < 4.5;

    // 何をするか（強いものから）
    const busy = mode === 'fetch' || mode === 'bring';
    if (!busy && boomerang?.landed && boomerang.mesh.position.distanceTo(pos) < 45
      && Math.hypot(player.x - boomerang.mesh.position.x, player.z - boomerang.mesh.position.z) < 45) {
      setMode('fetch');
      lastBark = -100;
      bark(2);
      voice?.say('corgiFetch', { chance: 0.7 });
    } else if (!busy && mode !== 'happy' && mode !== 'chase' && ballFast && ball.position.distanceTo(pos) < 16 && Math.random() < 0.02) {
      setMode('chase');
      bark(2);
    } else if ((mode === 'wander' || mode === 'follow') && playerNear && clock - lastGreet > 35) {
      setMode('greet');
      lastGreet = clock;
    } else if (mode === 'wander' && clock > nextZoomies) {
      setMode('zoomies');
      zoomLeft = rand(6, 11);
      const c = clamp(pos.x + rand(-2, 2), pos.z + rand(-2, 2), 3.5);
      zoomCenter.set(c.x, c.z);
      zoomAngle = Math.atan2(pos.z - zoomCenter.y, pos.x - zoomCenter.x);
      nextZoomies = clock + rand(45, 90);
      bark(2);
    } else if (mode === 'wander' && girl && clock > nextFollow) {
      setMode('follow');
      nextFollow = clock + rand(50, 90);
    }

    wantSpeed = 0;
    switch (mode) {
      case 'wander': {
        if (pose !== 'stand') {
          poseFor -= dt;
          if (poseFor <= 0) { pose = 'stand'; pickWanderTarget(); }
          break;
        }
        const d = steerTo(target.x, target.y, dt, false);
        wantSpeed = d > 2.5 ? 1.5 : 0.8;
        if (d < 0.35) {
          const r = Math.random();
          pose = r < 0.35 ? 'sniff' : r < 0.7 ? 'sit' : r < 0.85 ? 'lie' : 'stand';
          poseFor = pose === 'sniff' ? rand(2, 4) : pose === 'sit' ? rand(3, 6) : pose === 'lie' ? rand(6, 12) : 0.5;
          if (pose === 'stand') pickWanderTarget();
        }
        break;
      }
      case 'zoomies': {
        // 大きな輪（半径 3.5m）を、全力で。途中で向きを変えて 8 の字に
        zoomLeft -= dt;
        zoomAngle += dt * (4.2 / 3.5) * (Math.floor(modeTime / 3) % 2 ? -1 : 1);
        const tx = zoomCenter.x + Math.cos(zoomAngle) * 3.5;
        const tz = zoomCenter.y + Math.sin(zoomAngle) * 3.5;
        steerTo(tx, tz, dt, true);
        wantSpeed = 4.2;
        if (zoomLeft <= 0) { setMode('wander'); pose = 'lie'; poseFor = rand(4, 7); }
        break;
      }
      case 'chase': {
        if (!ballFree) { setMode('wander'); pose = 'sit'; poseFor = 2; break; }
        const d = steerTo(ball.position.x, ball.position.z, dt, true);
        wantSpeed = d > 1 ? 3.8 : 0;
        if (d < 0.9) { pose = 'sit'; }
        if (modeTime > 12) setMode('wander');
        break;
      }
      case 'greet': {
        // プレイヤーの前 0.9m へ来て座り、見上げる
        const fx = player.x - pos.x;
        const fz = player.z - pos.z;
        const d = Math.hypot(fx, fz);
        if (d > 1.0 && pose === 'stand') {
          const g = goTo(player.x - (fx / d) * 0.9, player.z - (fz / d) * 0.9, dt, false);
          // 壁の向こうで、遠回りになるなら、あいさつはまた今度
          if (!g || g.left > 12) { setMode('wander'); pickWanderTarget(); break; }
          wantSpeed = (d > 3 ? 2.6 : 1.4) * g.slow;
          if (g.left < 0.2) pose = 'sit';
        } else {
          pose = 'sit';
          yaw += THREE.MathUtils.clamp(angleDelta(Math.atan2(fx, fz), yaw), -3 * dt, 3 * dt);
          wag = 1;
          if (modeTime > 1.2 && modeTime < 1.3) bark(1);
        }
        if (modeTime > 12 || d > 7) { setMode('wander'); pickWanderTarget(); }
        break;
      }
      case 'follow': {
        if (!girl) { setMode('wander'); break; }
        const d = Math.hypot(girl.x - pos.x, girl.z - pos.z);
        if (d > 1.3) {
          const g = goTo(girl.x, girl.z, dt, false);
          if (!g) { setMode('wander'); pickWanderTarget(); break; }
          wantSpeed = g.left < 0.2 ? 0 : (d > 4 ? 2.4 : 1.2) * g.slow;
        }
        if (modeTime > 25) { setMode('wander'); pickWanderTarget(); }
        break;
      }
      case 'fetch': {
        // 落ちたブーメランへ走っていき、口先が届いたらくわえる
        if (!boomerang.landed) { setMode('wander'); pickWanderTarget(); break; }
        const b = boomerang.mesh.position;
        const d = Math.hypot(b.x - pos.x, b.z - pos.z);
        const g = goTo(b.x, b.z, dt, true);
        // 壁ぎわや台の下に落ちて、真上までは行けないときは、いちばん近い所から取る（4m まで。メリーゴーランドのまん中でも届く）
        const near = g && g.left < 0.35;
        if (near || d < 0.55) steerTo(b.x, b.z, dt, true);
        const facing = Math.abs(angleDelta(Math.atan2(b.x - pos.x, b.z - pos.z), yaw));
        wantSpeed = !g || near ? 0 : (g.left > 2 ? 3.8 : 1.4) * g.slow;
        if ((near || d < 0.55) && (facing < 0.6 || d < 0.2)) {
          boomerang.carry(true);
          fetches++;
          setMode('bring');
          break;
        }
        // 届かない所（柵の向こうなど）：あきらめて、ブーメランは食卓へ戻す
        if ((!g && modeTime > 3) || modeTime > 60) { boomerang.reset(); setMode('wander'); pose = 'sit'; poseFor = 2; }
        break;
      }
      case 'bring': {
        if (!boomerang.carried) { setMode('happy'); happyFor = 2; break; }   // プレイヤーが口から取った
        const fx = player.x - pos.x;
        const fz = player.z - pos.z;
        const d = Math.hypot(fx, fz);
        // 壁ごしに近いだけなら、まだ着いていない（道のりの残りで見る）
        const g = goTo(player.x, player.z, dt, true);
        const there = g ? g.left + (g.off > 1 ? g.off : 0) < 1.25 || g.left < 0.2 : modeTime > 3;
        if (!there && modeTime < 60) {
          wantSpeed = g ? (g.left > 3 ? 3.4 : 1.3) * g.slow : 0;
        } else {
          // 放す（口先の真下へ落ちて、ふつうの小物として寝る）
          boomerang.carry(false);
          boomerang.delivered();
          setMode('happy');
          happyFor = 3;
          wag = 1;
          lastBark = -100;
          bark(2);
          voice?.say('corgiBring', { chance: 0.8 });
        }
        break;
      }
      case 'happy': {
        pose = 'sit';
        wag = 1;
        happyFor -= dt;
        if (happyFor <= 0) { setMode('wander'); pickWanderTarget(); }
        break;
      }
      default:
        setMode('wander');
    }

    // VR：手を頭に近づけるとなでられる
    if (mode !== 'happy') {
      model.head.getWorldPosition(headWorld);
      for (const h of hands()) {
        if (!h?.visible) continue;
        h.getWorldPosition(tmp);
        if (tmp.distanceTo(headWorld) < 0.3 || (tmp.distanceTo(group.position) < 0.35 && tmp.y < 0.6)) { pet(); break; }
      }
    }

    // 動く
    const accel = wantSpeed > speed ? 6 : 8;
    speed += THREE.MathUtils.clamp(wantSpeed - speed, -accel * dt, accel * dt);
    if (pose !== 'stand') speed = Math.max(0, speed - 8 * dt);
    const prev = { x: pos.x, z: pos.z };
    pos.x += Math.sin(yaw) * speed * dt;
    pos.z += Math.cos(yaw) * speed * dt;
    const c = clamp(pos.x, pos.z, 0.25, prev);
    const blocked = Math.hypot(c.x - pos.x, c.z - pos.z) > 1e-4;
    pos.x = c.x;
    pos.z = c.z;
    stuck = blocked && speed > 0.3 ? stuck + dt : 0;
    if (stuck > 0.4) {
      // 行き止まり：行き先を替える（走りまわっているなら、輪の真ん中を寄せる）
      stuck = 0;
      if (mode === 'zoomies') { const cc = clamp(pos.x, pos.z, 4); zoomCenter.set(cc.x, cc.z); zoomAngle += Math.PI; }
      else if (way) way.stale = true;      // 道の途中で引っかかった：いまの所から探し直す
      else { yaw += Math.PI * 0.7; pickWanderTarget(4); }
    }
    pos.y = groundHeight(pos.x, pos.z);
    group.position.copy(pos);
    group.rotation.y = yaw;
    animate(dt);
    if (boomerang?.carried) carryBoomerang();
  }

  /** くわえたブーメラン：口先に、腕を左右へ張り出して水平に */
  function carryBoomerang() {
    group.updateMatrixWorld(true);
    if (model.mouth) model.mouth.getWorldPosition(mouthWorld);
    else model.head.localToWorld(mouthWorld.copy(MOUTH));
    const m = boomerang.mesh;
    m.position.copy(mouthWorld);
    // 模型の面は local XY。肘（local -y 側）を口に、腕の先を左右へ
    carryEuler.set(-Math.PI / 2, yaw + Math.PI, 0, 'YXZ');
    m.quaternion.setFromEuler(carryEuler);
    m.position.addScaledVector(tmp.set(Math.sin(yaw), 0, Math.cos(yaw)), 0.07);
  }

  /** Blender のモデル（骨入り）を動かす。考え方は下の animate と同じで、ひざ・足先・耳・腰も使う */
  function animateRigged(dt) {
    const near = playerPosition().distanceTo(pos) < FUR_NEAR;
    if (model.shells.length && model.shells[0].visible !== near) for (const s of model.shells) s.visible = near;
    const running = speed > 2.2;
    phase += (speed / (running ? 0.62 : 0.34)) * dt;      // 脚が短いので、歩幅を小さく・回転を速く
    const w = Math.PI * 2 * phase;
    const amp = Math.min(1, speed / 1.2);
    const sit = pose === 'sit' ? 1 : 0;
    const lie = pose === 'lie' ? 1 : 0;
    const sniff = pose === 'sniff' ? 1 : 0;
    const bob = Math.abs(Math.sin(w)) * (running ? 0.022 : 0.008) * amp;
    const bodyPitch = running ? Math.sin(w) * 0.10 * amp : 0;
    // 座るときは、後ろ脚の付け根（高さ 0.16・z -0.17）を中心に体を起こし、お尻を地面へ下ろす
    const a = bodyPitch - sit * 0.42;
    const py = 0.16;
    const pz = -0.17;
    model.bodyPivot.rotation.x = a;
    model.bodyPivot.position.set(0, py - (py * Math.cos(a) - pz * Math.sin(a)) + bob - lie * 0.096 - sit * 0.086, pz - (py * Math.sin(a) + pz * Math.cos(a)));
    model.legs.forEach((leg, i) => {
      // 歩く：対角の脚がいっしょ。走る：前の 2 本・後ろの 2 本がそろう（跳ねる）
      const off = running ? (leg.front ? 0 : Math.PI) : (i === 0 || i === 3 ? 0 : Math.PI);
      const s = Math.sin(w + off);
      let upper = s * (running ? 0.85 : 0.5) * amp;
      // 前へ運ぶあいだ（振り出し）は、ひざを曲げて足を浮かせる
      let lower = Math.max(0, Math.cos(w + off)) * (running ? 1.0 : 0.6) * amp * (leg.front ? 1 : -0.6);
      let paw = 0;
      if (sit) {
        // 後ろ脚は前へたたみ、前脚は地面へまっすぐ（体を起こしたぶん戻す）
        if (leg.front) { upper = -a; lower = 0; } else { upper = -1.2 - a; lower = 1.8; paw = -0.95; }
      } else if (lie) {
        // 前脚は前へ、後ろ脚は後ろへ投げ出す（コーギーの「へそ天」ならぬ「おしり開き」）
        // 足先は、脚を倒したぶん戻して、地面に沿わせる
        if (leg.front) { upper = -1.5; lower = 0; paw = 1.3; } else { upper = 1.2; lower = 0.4; paw = 0.9; }
      }
      leg.hip.rotation.x = upper;
      leg.hip.position.y = sit && leg.front ? 0.038 : 0;   // 座ると肩が下がって、前足が地面に届く（骨の向きへ）
      leg.lower.rotation.x = lower;
      leg.paw.rotation.x = paw;
    });
    // 首：においをかぐときは下げる。座る・伏せるときは、体の傾きのぶんを戻して前を見る
    model.neck.rotation.x = sniff * 0.9 * (0.8 + 0.2 * Math.sin(clock * 9)) + sit * 0.25 - lie * 0.2 + (running ? 0.12 : 0);
    // 頭：止まっているときは、ゆっくりかしげる
    model.head.rotation.z = Math.sin(clock * 0.9) * 0.08 * (1 - amp) + (sit ? 0.14 * Math.sin(clock * 0.5) : 0);
    // お尻としっぽを振る（うれしいとき・走っているとき）。腰を振ったぶん、背で戻して、前半分は動かさない
    wag = Math.max(0, wag - dt * 0.2);
    const wagging = Math.max(wag, running ? 0.6 : 0.15);
    const swing = Math.sin(clock * 16) * wagging;
    model.tail.rotation.z = swing * 0.9;
    model.hips.rotation.z = swing * 0.10;
    model.spine.rotation.z = -swing * 0.10;
    // 耳：走っているときは後ろへ寝かせ、ときどきぴくっと動かす
    const twitch = Math.max(0, Math.sin(clock * 1.7) - 0.93) * 6;
    model.ears.forEach((ear, i) => { ear.rotation.x = (running ? -0.45 : 0) - (i === 0 ? twitch : 0) * 0.25; });
    if (model.tongue) model.tongue.visible = running || mode === 'happy' || mode === 'greet';
  }

  function animate(dt) {
    if (model.rigged) { animateRigged(dt); return; }
    const running = speed > 2.2;
    phase += (speed / (running ? 0.7 : 0.4)) * dt;
    const w = Math.PI * 2 * phase;
    const amp = Math.min(1, speed / 1.2);
    model.legs.forEach((leg, i) => {
      // 歩く：対角の脚がいっしょ。走る：前の 2 本・後ろの 2 本がそろう（跳ねる）
      const off = running ? (leg.front ? 0 : Math.PI) : (i === 0 || i === 3 ? 0 : Math.PI);
      leg.hip.rotation.x = Math.sin(w + off) * (running ? 0.9 : 0.55) * amp;
    });
    let bob = Math.abs(Math.sin(w)) * (running ? 0.03 : 0.012) * amp;
    let bodyPitch = running ? Math.sin(w) * 0.12 * amp : 0;
    // 座る・伏せる・においをかぐ
    let sit = 0;
    let lie = 0;
    let sniff = 0;
    if (pose === 'sit') sit = 1;
    if (pose === 'lie') lie = 1;
    if (pose === 'sniff') sniff = 1;
    // 座るときは、後ろ脚の付け根（z -0.2・高さ 0.2）を中心に体を起こす（足元を中心にすると、前が浮いた）
    const a = bodyPitch - sit * 0.5;
    const py = 0.2;
    const pz = -0.2;
    model.bodyPivot.rotation.x = a;
    model.bodyPivot.position.set(0, py - (py * Math.cos(a) - pz * Math.sin(a)) + bob - lie * 0.11 - sit * 0.1, pz - (py * Math.sin(a) + pz * Math.cos(a)));
    if (sit) {
      // 後ろ脚は前へたたみ、前脚は地面へまっすぐ（体を起こしたぶん戻す）
      model.legs[2].hip.rotation.x = -1.35 - a;
      model.legs[3].hip.rotation.x = -1.35 - a;
      model.legs[0].hip.rotation.x = -a;
      model.legs[1].hip.rotation.x = -a;
    }
    if (lie) model.legs.forEach((l) => { l.hip.rotation.x = l.front ? -1.3 : 1.3; });
    model.neck.rotation.x = sniff * 0.9 * (0.8 + 0.2 * Math.sin(clock * 9)) - sit * 0.35 + (running ? 0.15 : 0);
    // 頭：座っているときはプレイヤーを見上げる感じで少し傾ける
    model.head.rotation.z = Math.sin(clock * 0.9) * 0.08 * (1 - amp) + (sit ? 0.12 * Math.sin(clock * 0.5) : 0);
    // お尻としっぽを振る（うれしいとき・走っているとき）
    wag = Math.max(0, wag - dt * 0.2);
    const wagging = Math.max(wag, running ? 0.6 : 0.15);
    model.tail.position.x = Math.sin(clock * 16) * 0.025 * wagging;
    model.butt.rotation.y = Math.sin(clock * 16) * 0.12 * wagging;
    model.tongue.visible = running || mode === 'happy' || mode === 'greet';
  }

  return {
    group,
    body,
    update,
    pet,
    /** VR の手（なでる）。main.js がコントローラーを渡す */
    setHands(fn) { hands = fn; },
    get mode() { return mode; },
    /** 検証用：いまの道 */
    get way() { return way?.points ?? null; },
    get free() { return free; },
    get pose() { return pose; },
    get speed() { return speed; },
    get position() { return pos; },
    /** ブーメランを持ってきた回数 */
    get fetches() { return fetches; },
    /** 検証用 */
    debugZoomies() { nextZoomies = 0; setMode('wander'); },
    debugPlace(x, z) { pos.set(x, groundHeight(x, z), z); target.set(x, z); },
    /** 検証用：その場で、決めた姿勢（stand / sit / lie / sniff）を seconds 秒とらせる */
    debugPose(p, seconds = 10) { setMode('wander'); target.set(pos.x, pos.z); speed = 0; pose = p; poseFor = seconds; lastGreet = clock; nextZoomies = clock + 999; nextFollow = clock + 999; },
    /** 検証用：Blender のモデルに入れ替わったか */
    get rigged() { return !!model.rigged; },
  };
}
