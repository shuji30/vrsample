import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { CIRCUIT, CIRCUIT_LENGTH, circuitBank, circuitFrame, circuitHalf, circuitNearest, circuitRail, circuitSurface, circuitWall } from './circuit.js';
import { createCircuitMap } from './circuitmap.js';
import { attachCarModel, CAR_MODELS } from './carmodel.js';
import { CARS, createCarDynamics, tireSqueal, wheelAngle } from './cardynamics.js';

/**
 * GT3 のレースカー（見た目は models/gt3.glb。carmodel.js。乗り物の窓口。kartdrive.js の乗り降り・VR の目線合わせ・視点・ハンコン・FFB を使う）。
 *
 * 6 速のシーケンシャル。AT（自動で変速）と MT（手動）を切り替えられる（Q・パッドの十字キー上・
 * VR の右スティックの押し込み・ハンコンに割り当てたボタン。選んだほうは localStorage に覚える）。
 * AT のままシフト（パドル・X / Z・パッドの RB / LB・VR の A / B）を使うと MT になる。
 * R（バック）は、止まって 1 速からシフトダウン。R ではアクセルで後ろへ、シフトアップで 1 速へ。エンジンは回転数からトルクを出し、ギア比で駆動力にする。
 * 車の動きは cardynamics.js（4 輪それぞれのタイヤの滑り・荷重の移動・空転とロック・ダウンフォース・TC・ABS）。縁石・芝（はみ出すとすべる）、外の防護壁。
 * サイドブレーキ（スペースなど）で後輪が止まって、後ろが流れる。
 * 路面の高さはコース上の位置から（立体交差の橋）。
 *
 * 屋根のある車なので、女の子も乗って運転できる（スカートが見えない）。女の子の車は、同じ模型を
 * gt3race.js がコースの上に置いて動かす（followTrack）。
 *
 * 模型は +Z が前、原点は車の真ん中の地面。左ハンドル（運転席はローカル +X の側）。
 */
export const GT3 = {
  mass: CARS.gt3.mass,
  wheelRadius: CARS.gt3.wheelRadius,
  maxSpeed: 75,
};
/** 芝の抵抗（N）：速いほど強い。全開でも 85km/h ほどで頭打ちになり、遅いあいだは軽いので、止まってもすぐ道へ戻れる */
const GRASS_DRAG = 800;
const GRASS_DRAG_SPEED = 265;
const GRASS_DRAG_MAX = 10000;
/** ?tc=off・?abs=off で、空転・ロックを抑える装置を切る（ハンコン向け） */
const AIDS = new URLSearchParams(globalThis.location?.search ?? '');
const TC_OFF = AIDS.get('tc') === 'off';
const ABS_OFF = AIDS.get('abs') === 'off';
const SEAT = new THREE.Vector3(0.38, 0.3, -0.3);
/**
 * ルームミラー（車のローカル）。運転席の目（SEAT.x, 1.12, SEAT.z - 0.05）から左へ 22°・上へ 10° ほど。
 * 屋根の前の端（z 0.075）より前で、フロントガラス（z 0.725）より内側。道の見える所（水平線より下）にはかからない
 */
const MIRROR = { x: 0.02, y: 1.29, z: 0.56, w: 0.27, h: 0.078 };

function numberTexture(text, color) {
  const c = document.createElement('canvas');
  c.width = 128; c.height = 128;
  const x = c.getContext('2d');
  x.fillStyle = '#ffffff';
  x.beginPath(); x.arc(64, 64, 58, 0, Math.PI * 2); x.fill();
  x.fillStyle = color;
  x.font = 'bold 76px sans-serif';
  x.textAlign = 'center';
  x.textBaseline = 'middle';
  x.fillText(text, 64, 68);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

/**
 * コースの窓口（update が使う）。サーキットのほか、高速道路（road.js）も同じ形で渡せる。
 * nearest(x, z, sHint) → { s, lateral（左が +）, y }、frame(s) → { p, t, n }、
 * onGrass(near)：芝に出ているか、limit(after)：壁までの横の距離、targetY(after)：路面の高さ。
 * あれば bank(near)：横の傾き（左が高いと +）、wall(after)：壁に沿う向き { t, n }
 */
export const CIRCUIT_TRACK = {
  length: CIRCUIT_LENGTH,
  nearest: (x, z, sHint) => circuitNearest(x, z, sHint),
  frame: (s) => circuitFrame(s),
  onGrass: (near) => Math.abs(near.lateral) > circuitHalf(near.s) + CIRCUIT.curb,
  onCurb: (near) => { const over = Math.abs(near.lateral) - circuitHalf(near.s); return over > 0 && over <= CIRCUIT.curb; },
  // 外の防護壁（橋の上は、路面の縁の壁）。車の半分の幅だけ手前で止まる
  limit: (after) => circuitRail(after.s, after.lateral) - 1.2,
  wall: (after) => circuitWall(after.s, Math.sign(after.lateral) || 1),
  bank: (near) => circuitBank(near.s, near.lateral),
  // 路面・路肩・逃げ場の高さ（横の傾きも入っている）
  targetY: (after) => after.y,
};

/** 車の模型（プレイヤーの車・女の子の車で共通） */
const AUTO_KEY = 'vrsample.gt3.gearbox';
/** 前に選んだ AT / MT（はじめは AT） */
function savedAuto() {
  try { return localStorage.getItem(AUTO_KEY) !== 'mt'; } catch { return true; }
}

export function createGT3Model({ color = 0x2a5ad8, accent = 0xffffff, number = '7', style = 'gt3' } = {}) {
  const root = new THREE.Group();
  const body = new THREE.Group();   // 揺れ（前後・左右の傾き）はここ
  root.add(body);
  const paint = new THREE.MeshStandardMaterial({ color, roughness: 0.25, metalness: 0.5 });
  const stripe = new THREE.MeshStandardMaterial({ color: accent, roughness: 0.3, metalness: 0.3 });
  const carbon = new THREE.MeshStandardMaterial({ color: 0x1b1c20, roughness: 0.5, metalness: 0.3 });
  const glass = new THREE.MeshStandardMaterial({ color: 0x223040, roughness: 0.05, metalness: 0.2, transparent: true, opacity: 0.35, depthWrite: false });
  const shade = (m) => { m.castShadow = true; m.receiveShadow = true; return m; };

  // 灯火
  const lightMat = new THREE.MeshStandardMaterial({ color: 0xfff6d8, emissive: 0xfff0c0, emissiveIntensity: 0.8 });
  const tailMat = new THREE.MeshStandardMaterial({ color: 0xff3020, emissive: 0xff2010, emissiveIntensity: 0.4 });
  if (style === 'cabriolet') {
    // ガレージのカブリオレ。見た目は models/cabriolet.glb（carmodel.js が読んで入れ替える）。ここで組むのは、読み込むまで・読めないときの
    // 代わりの模型（もとの F40 ふうの、赤い低いくさび形。前は低く、ボンネットの上にリトラクタブルのふた、後ろは全幅の大きなウイング、
    // エンジンの上はすだれ、ドアに空気の取り入れ口、丸いテール）
    // 車体の下半分。前は 1 つの箱で、車室まで詰まっていたので、助手席の女の子の脚・腰が埋まっていた。
    // 車室（左右 ±0.86・前後 -1.2〜0.9）をくり抜き、前・後ろのかたまり、左右のサイドシル、床下の板、
    // ダッシュボード（下は足もとの空き）に分けた。外から見た形（幅 2.0・高さ 0.21〜0.71・長さ 4.45）は同じ
    const CAB = { x: 0.86, zBack: -1.2, zFront: 0.9 };
    const LOW = { y0: 0.21, y1: 0.71, zBack: -2.275, zFront: 2.175 };
    const lowH = LOW.y1 - LOW.y0;
    const lowY = (LOW.y0 + LOW.y1) / 2;
    const front = shade(new THREE.Mesh(new RoundedBoxGeometry(2.0, lowH, LOW.zFront - CAB.zFront, 3, 0.2), paint));
    front.position.set(0, lowY, (LOW.zFront + CAB.zFront) / 2);
    body.add(front);
    const rear = shade(new THREE.Mesh(new RoundedBoxGeometry(2.0, lowH, CAB.zBack - LOW.zBack, 3, 0.2), paint));
    rear.position.set(0, lowY, (CAB.zBack + LOW.zBack) / 2);
    body.add(rear);
    for (const side of [-1, 1]) {
      // 前後のかたまりに 0.2 ずつ食い込ませて、角の丸みのすき間をふさぐ
      const sill = shade(new THREE.Mesh(new RoundedBoxGeometry(1.0 - CAB.x, lowH, CAB.zFront - CAB.zBack + 0.4, 2, 0.06), paint));
      sill.position.set(side * (1.0 + CAB.x) / 2, lowY, (CAB.zFront + CAB.zBack) / 2);
      body.add(sill);
    }
    const pan = shade(new THREE.Mesh(new THREE.BoxGeometry(2 * CAB.x + 0.02, 0.1, CAB.zFront - CAB.zBack + 0.3), paint));
    pan.position.set(0, LOW.y0 + 0.05, (CAB.zFront + CAB.zBack) / 2);
    body.add(pan);
    // ダッシュボード：車室の前の端の上のほう。下（床 0.35〜0.6）は足を伸ばせるように空ける
    const dashboard = shade(new THREE.Mesh(new RoundedBoxGeometry(2 * CAB.x, 0.17, 0.34, 2, 0.05), carbon));
    dashboard.position.set(0, 0.69, CAB.zFront - 0.15);
    body.add(dashboard);
    const nose = shade(new THREE.Mesh(new RoundedBoxGeometry(1.94, 0.22, 1.35, 3, 0.1), paint));
    nose.position.set(0, 0.68, 1.45);
    nose.rotation.x = 0.13;
    body.add(nose);
    for (const side of [-1, 1]) {
      // 前のフェンダーのふくらみと、ヘッドライトのふた（閉じた四角）・前の小さな灯
      const fender = shade(new THREE.Mesh(new RoundedBoxGeometry(0.46, 0.2, 1.1, 2, 0.08), paint));
      fender.position.set(side * 0.75, 0.74, 1.35);
      fender.rotation.x = 0.1;
      body.add(fender);
      const lid = new THREE.Mesh(new THREE.BoxGeometry(0.36, 0.015, 0.3), carbon);
      lid.position.set(side * 0.6, 0.79, 1.55);
      lid.rotation.x = 0.13;
      body.add(lid);
      const duct = new THREE.Mesh(new THREE.BoxGeometry(0.02, 0.1, 0.4), carbon);
      duct.position.set(side * 1.005, 0.62, -0.35);
      body.add(duct);
      const rearFender = shade(new THREE.Mesh(new RoundedBoxGeometry(0.42, 0.34, 1.5, 2, 0.1), paint));
      rearFender.position.set(side * 0.78, 0.8, -1.35);
      body.add(rearFender);
      // ウイングは後ろのフェンダーから立ち上がる板で支える（一体のウイング）
      const plate = shade(new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.26, 0.5), paint));
      plate.position.set(side * 0.93, 1.08, -2.02);
      body.add(plate);
    }
    // エンジンの上のすだれ（黒い板の上に細い板）
    const engine = shade(new THREE.Mesh(new RoundedBoxGeometry(1.2, 0.2, 1.35, 2, 0.06), paint));
    engine.position.set(0, 0.86, -1.35);
    body.add(engine);
    for (let i = 0; i < 7; i++) {
      const slat = new THREE.Mesh(new THREE.BoxGeometry(1.05, 0.02, 0.05), carbon);
      slat.position.set(0, 0.97, -0.8 - i * 0.16);
      body.add(slat);
    }
    const wing = shade(new THREE.Mesh(new THREE.BoxGeometry(1.92, 0.05, 0.42), paint));
    wing.position.set(0, 1.2, -2.05);
    wing.rotation.x = -0.14;
    body.add(wing);
    const splitter = shade(new THREE.Mesh(new THREE.BoxGeometry(2.0, 0.04, 0.3), carbon));
    splitter.position.set(0, 0.2, 2.1);
    body.add(splitter);
    const grille = new THREE.Mesh(new THREE.BoxGeometry(1.1, 0.12, 0.03), carbon);
    grille.position.set(0, 0.46, 2.19);
    body.add(grille);
    // 屋根は低く、ガラスの箱を小さく（目の高さ 1.12 の上に 0.18）
    const cabin = new THREE.Mesh(new RoundedBoxGeometry(1.5, 0.5, 1.9, 3, 0.16), glass);
    cabin.position.set(0, 1.03, -0.3);
    body.add(cabin);
    const roof = shade(new THREE.Mesh(new RoundedBoxGeometry(1.3, 0.05, 0.95, 2, 0.03), paint));
    roof.position.set(0, 1.3, -0.45);
    body.add(roof);
    for (const side of [-1, 1]) {
      const aPillar = shade(new THREE.Mesh(new THREE.BoxGeometry(0.04, 0.04, 0.66), paint));
      aPillar.position.set(side * 0.73, 1.06, 0.45);
      aPillar.rotation.x = 0.78;
      body.add(aPillar);
      const cPillar = shade(new THREE.Mesh(new THREE.BoxGeometry(0.1, 0.46, 0.55), paint));
      cPillar.position.set(side * 0.7, 1.02, -1.08);
      cPillar.rotation.x = -0.55;
      body.add(cPillar);
      // 丸いテール（左右 2 つずつ）とヘッドライト
      for (const dx of [0.5, 0.78]) {
        const tail = new THREE.Mesh(new THREE.CylinderGeometry(0.075, 0.075, 0.04, 16), tailMat);
        tail.rotation.x = Math.PI / 2;
        tail.position.set(side * dx, 0.66, -2.28);
        body.add(tail);
      }
      const head = new THREE.Mesh(new THREE.BoxGeometry(0.3, 0.06, 0.04), lightMat);
      head.position.set(side * 0.66, 0.6, 2.2);
      body.add(head);
    }
    // 助手席（女の子が座る）
    const passenger = new THREE.Mesh(new RoundedBoxGeometry(0.5, 0.7, 0.55, 2, 0.08), carbon);
    passenger.position.set(-SEAT.x, 0.62, SEAT.z - 0.25);
    passenger.rotation.x = -0.25;
    body.add(passenger);
  } else {
    const lower = shade(new THREE.Mesh(new RoundedBoxGeometry(2.0, 0.62, 4.6, 3, 0.22), paint));
    lower.position.set(0, 0.5, 0);
    body.add(lower);
    // ボンネットの段（前へ下がる）とトランク
    const hood = shade(new THREE.Mesh(new RoundedBoxGeometry(1.8, 0.25, 1.5, 3, 0.1), paint));
    hood.position.set(0, 0.78, 1.35);
    hood.rotation.x = 0.08;
    body.add(hood);
    const deck = shade(new THREE.Mesh(new RoundedBoxGeometry(1.85, 0.25, 1.1, 3, 0.1), paint));
    deck.position.set(0, 0.82, -1.65);
    body.add(deck);
    // 屋根の枠（A ピラー・屋根・B ピラー）と、ガラスの箱
    const cabin = new THREE.Mesh(new RoundedBoxGeometry(1.55, 0.6, 2.05, 3, 0.18), glass);
    cabin.position.set(0, 1.08, -0.3);
    body.add(cabin);
    const roof = shade(new THREE.Mesh(new RoundedBoxGeometry(1.35, 0.06, 1.05, 2, 0.03), paint));
    roof.position.set(0, 1.38, -0.45);
    body.add(roof);
    for (const side of [-1, 1]) {
      // A ピラーは細く、ガラスの箱の角に（太いと運転席から視界の真ん中へ入ってきた）
      const aPillar = shade(new THREE.Mesh(new THREE.BoxGeometry(0.045, 0.045, 0.72), paint));
      aPillar.position.set(side * 0.76, 1.1, 0.5);
      aPillar.rotation.x = 0.78;
      body.add(aPillar);
      const cPillar = shade(new THREE.Mesh(new THREE.BoxGeometry(0.1, 0.55, 0.5), paint));
      cPillar.position.set(side * 0.72, 1.08, -1.12);
      cPillar.rotation.x = -0.5;
      body.add(cPillar);
      // 屋根の上の白いライン・ドアのゼッケン
      const num = new THREE.Mesh(new THREE.CircleGeometry(0.28, 20), new THREE.MeshStandardMaterial({ map: numberTexture(number, '#1a1a22'), roughness: 0.5 }));
      num.position.set(side * 1.005, 0.55, -0.1);
      num.rotation.y = side * Math.PI / 2;
      body.add(num);
    }
    const hoodStripe = new THREE.Mesh(new THREE.BoxGeometry(0.35, 0.01, 1.45), stripe);
    hoodStripe.position.set(0, 0.915, 1.36);
    hoodStripe.rotation.x = 0.08;
    body.add(hoodStripe);
    // 前のスプリッターと、後ろのウイング
    const splitter = shade(new THREE.Mesh(new THREE.BoxGeometry(2.05, 0.05, 0.4), carbon));
    splitter.position.set(0, 0.2, 2.25);
    body.add(splitter);
    const wing = shade(new THREE.Mesh(new THREE.BoxGeometry(1.9, 0.05, 0.38), carbon));
    wing.position.set(0, 1.3, -2.15);
    wing.rotation.x = -0.12;
    body.add(wing);
    for (const side of [-1, 1]) {
      const stay = shade(new THREE.Mesh(new THREE.BoxGeometry(0.04, 0.4, 0.2), carbon));
      stay.position.set(side * 0.55, 1.1, -2.1);
      body.add(stay);
      const plate = shade(new THREE.Mesh(new THREE.BoxGeometry(0.03, 0.3, 0.45), carbon));
      plate.position.set(side * 0.95, 1.28, -2.15);
      body.add(plate);
    }
    // 灯火
    for (const side of [-1, 1]) {
      const head = new THREE.Mesh(new THREE.BoxGeometry(0.45, 0.1, 0.05), lightMat);
      head.position.set(side * 0.62, 0.72, 2.3);
      head.rotation.x = 0.3;
      body.add(head);
      const tail = new THREE.Mesh(new THREE.BoxGeometry(0.5, 0.08, 0.04), tailMat);
      tail.position.set(side * 0.62, 0.78, -2.31);
      body.add(tail);
    }
  }
  // 室内：床・シート・ハンドル
  const mirrorAt = CAR_MODELS[style]?.mirror ?? MIRROR;
  const floor = new THREE.Mesh(new THREE.BoxGeometry(1.7, 0.05, 2.0), carbon);
  floor.position.set(0, 0.32, -0.2);
  body.add(floor);
  const seat = new THREE.Mesh(new RoundedBoxGeometry(0.5, 0.7, 0.55, 2, 0.08), carbon);
  seat.position.set(SEAT.x, 0.62, SEAT.z - 0.25);
  seat.rotation.x = -0.25;
  body.add(seat);
  const steering = new THREE.Group();
  // ハンドルの面（輪のローカル +Z）を運転席の胸のほうへ向ける（実車のように、上の縁が少し前へ倒れる）。
  // ローカル +X は車の右、+Y はハンドルの上。回すのはローカル Z のまわり（運転席から見て左回り = 正）
  // 下の縁は車体（上面 0.81）より上、上の縁は目より 6cm ほど下（前の道にかからない）
  steering.position.set(SEAT.x, 0.935, 0.18);
  steering.rotation.set(0.55, Math.PI, 0);
  const wheel = new THREE.Mesh(new THREE.TorusGeometry(0.16, 0.022, 8, 24), carbon);
  steering.add(wheel);
  // 真ん中の四角い部分（ハブ）。メーター（下の dash）をこの運転席側の面にはめ込む
  const hub = new THREE.Mesh(new THREE.BoxGeometry(0.2, 0.108, 0.04), carbon);
  steering.add(hub);
  // ここまでが車体（GLB が読めたら隠す。carmodel.js）
  const shell = body.children.slice();
  body.add(steering);
  // 車輪（前の 2 つはハンドルで切れる）
  const tire = new THREE.MeshStandardMaterial({ color: 0x151515, roughness: 0.85 });
  const rim = new THREE.MeshStandardMaterial({ color: 0xb8bcc4, roughness: 0.3, metalness: 0.9 });
  const wheels = [];
  for (const [x, z] of [[0.88, 1.45], [-0.88, 1.45], [0.88, -1.45], [-0.88, -1.45]]) {
    const hold = new THREE.Group();
    hold.position.set(x, GT3.wheelRadius, z);
    root.add(hold);
    const spin = new THREE.Group();
    hold.add(spin);
    const t = shade(new THREE.Mesh(new THREE.CylinderGeometry(GT3.wheelRadius, GT3.wheelRadius, 0.3, 20), tire));
    t.rotation.z = Math.PI / 2;
    spin.add(t);
    const r = new THREE.Mesh(new THREE.CylinderGeometry(0.22, 0.22, 0.31, 10), rim);
    r.rotation.z = Math.PI / 2;
    spin.add(r);
    wheels.push({ hold, spin, front: z > 0 });
  }
  // ルームミラーの枠（屋根の前の端、フロントガラスの上の真ん中）。映るのはプレイヤーの車だけ（createGT3）
  const mirrorFrame = new THREE.Mesh(new RoundedBoxGeometry(mirrorAt.w + 0.03, mirrorAt.h + 0.03, 0.03, 2, 0.012), carbon);
  mirrorFrame.position.set(mirrorAt.x, mirrorAt.y, mirrorAt.z + 0.02);
  mirrorFrame.lookAt(SEAT.x, 1.12, SEAT.z - 0.05);
  body.add(mirrorFrame);
  const mirrorStay = new THREE.Mesh(new THREE.BoxGeometry(0.02, 0.07, 0.02), carbon);
  mirrorStay.position.set(mirrorAt.x, mirrorAt.y + 0.06, mirrorAt.z + 0.03);
  body.add(mirrorStay);
  shell.push(mirrorStay);
  // メーター（ハンドルの奥）。gt3.js の update が描く
  // カブリオレは、メーターとフロントガラスの表示（carmodel.js の hud）で同じ絵を使う。横長で、字を大きく
  const wide = style === 'cabriolet';
  const dashCanvas = document.createElement('canvas');
  dashCanvas.width = wide ? 768 : 512;
  dashCanvas.height = 256;
  const dashTex = new THREE.CanvasTexture(dashCanvas);
  dashTex.colorSpace = THREE.SRGBColorSpace;
  // ハンドルの真ん中の四角い部分（ハブ）の、運転席側の面にはめ込む（実車の GT3 のハンドルのように、ハンドルと一緒に回る）。
  // 前は車の真ん中（センターコンソール）の上段にあった。ハブはもとから目と前の道のあいだにあるので、新たに道を隠さない。
  // ハブの面（ローカル +Z）から 1mm 浮かせる（重なってちらつかないように）。GLB の車は、その車のメーターの所へ（carmodel.js）
  const dash = new THREE.Mesh(new THREE.PlaneGeometry(0.184, 0.092), new THREE.MeshBasicMaterial({ map: dashTex, toneMapped: false }));
  dash.position.set(0, 0, 0.021);
  steering.add(dash);
  // コースの地図（メーターの下）。VR でも目を少し左下へ向ければ見える
  const mapCanvas = document.createElement('canvas');
  mapCanvas.width = 256;
  mapCanvas.height = 192;
  const mapTex = new THREE.CanvasTexture(mapCanvas);
  mapTex.colorSpace = THREE.SRGBColorSpace;
  // ミップマップを使うと、少し離れただけで細い線がにじんで消える
  mapTex.generateMipmaps = false;
  mapTex.minFilter = THREE.LinearFilter;
  const mapPlane = new THREE.Mesh(new THREE.PlaneGeometry(0.2, 0.15), new THREE.MeshBasicMaterial({ map: mapTex, toneMapped: false }));
  // ダッシュボードの上に立てた GPS（カーナビ）ふう：黒い縁の箱と、ダッシュボードへの短い台。車の真ん中寄りに置き、
  // 運転席の目のほうへ向ける（車の前を向いて +X が運転席の側）。ダッシュボードの上（車体の上面 0.81）に載せ、上の縁は運転席から見たボンネットの線より下
  // （前の道を隠さない）。カブリオレは高速道路で地図を描かないので付けない
  const eyeAt = new THREE.Vector3(SEAT.x, 1.12, SEAT.z - 0.05);
  const unit = (x, y, z) => {
    const g = new THREE.Group();
    g.position.set(x, y, z);
    body.add(g);
    g.lookAt(eyeAt);
    return g;
  };
  const gps = unit(SEAT.x - 0.6, 0.905, 0.42);
  const gpsCase = new THREE.Mesh(new RoundedBoxGeometry(0.226, 0.172, 0.03, 2, 0.012), carbon);
  gpsCase.position.z = -0.016;
  gps.add(gpsCase);
  mapPlane.position.set(0, 0, 0.0005);
  gps.add(mapPlane);
  const gpsStand = new THREE.Mesh(new THREE.CylinderGeometry(0.012, 0.03, 0.08, 10), carbon);
  gpsStand.position.set(0, -0.1, -0.025);
  gps.add(gpsStand);
  gps.visible = style !== 'cabriolet';
  // ラップタイマー（青い枠の表示器）。ハンドルと GPS のあいだのダッシュボードの上に（運転席から見てハンドルのすぐ右。
  // ドア側に置くと、ハンドルの輪に隠れた）。createGT3 の update が描く
  const lapCanvas = document.createElement('canvas');
  lapCanvas.width = 256;
  lapCanvas.height = 128;
  const lapTex = new THREE.CanvasTexture(lapCanvas);
  lapTex.colorSpace = THREE.SRGBColorSpace;
  const timer = unit(SEAT.x - 0.39, 0.89, 0.42);
  const timerCase = new THREE.Mesh(new RoundedBoxGeometry(0.172, 0.096, 0.03, 2, 0.01),
    new THREE.MeshStandardMaterial({ color: 0x1f6fe6, emissive: 0x0b3fa0, emissiveIntensity: 0.35, roughness: 0.35, metalness: 0.3 }));
  timerCase.position.z = -0.016;
  timer.add(timerCase);
  const lapScreen = new THREE.Mesh(new THREE.PlaneGeometry(0.152, 0.076), new THREE.MeshBasicMaterial({ map: lapTex, toneMapped: false }));
  lapScreen.position.z = 0.0005;
  timer.add(lapScreen);
  const timerStand = new THREE.Mesh(new THREE.BoxGeometry(0.05, 0.05, 0.02), carbon);
  timerStand.position.set(0, -0.066, -0.02);
  timer.add(timerStand);
  timer.visible = style !== 'cabriolet';
  // tailMats・headMats：ブレーキ・夜に光らせる材質（GLB の車は、その車のライトも足す。carmodel.js）
  const model = { root, body, steering, wheels, dash, dashCanvas, dashTex, tailMat, headMat: lightMat, tailMats: [tailMat], headMats: [lightMat], mapPlane, mapCanvas, mapTex, mirrorFrame, gps, lapTimer: timer, lapCanvas, lapTex };
  // 見た目を GLB（GT3・カブリオレ）に入れ替える。読めないときは、ここで組んだ模型のまま
  if (CAR_MODELS[style]) {
    attachCarModel(model, style, { eyeAt, shell, color: style === 'gt3' ? color : null })
      .catch((err) => console.warn(`[car] ${CAR_MODELS[style].url} を読めませんでした。コードで組んだ模型のまま走ります`, err));
  }
  return model;
}

/**
 * プレイヤーの GT3。
 * @param {{ park: { x: number, z: number, yaw: number } }} options park は丘の上に飾っておく所
 */
export function createGT3({ park, color = 0x2a5ad8, number = '7', track = null, style = 'gt3', name = 'gt3' } = {}) {
  // track を渡すと、そのコース（高速道路など）の上をいつでも走る（サーキットへ移す placeOnCircuit は使わない）
  const road = track;
  const T = road ?? CIRCUIT_TRACK;
  /** この車の数値（重さ・タイヤ・エンジン・変速。cardynamics.js） */
  const spec = CARS[style] ?? CARS.gt3;
  const group = new THREE.Group();
  group.name = name;
  const model = createGT3Model({ color, number, style });
  group.add(model.root);
  const body = new THREE.Mesh(new THREE.BoxGeometry(2.1, 1.4, 4.7), new THREE.MeshBasicMaterial({ visible: false }));
  body.position.y = 0.7;
  group.add(body);

  const state = {
    speed: 0, yaw: park.yaw, travelYaw: park.yaw, steer: 0, onGrass: false, lateral: 0, u: 0,
    gear: 1, rpm: spec.idle, auto: savedAuto(), s: 0, atCircuit: false, reverse: false,
    curb: 0,       // 縁石に乗っている側（1 = 左、-1 = 右、0 = 乗っていないか両方）
    onCurb: false,
    hit: 0,        // このコマで壁に当たった速さ（m/s。ぶつかった音に使う）
  };
  let shiftCut = 0;
  let hold = 0;          // AT：どれくらい踏み込んで走っているか（0〜1）
  let shiftWait = 0;     // AT が続けて変速しないように
  const dyn = createCarDynamics(spec);
  const pedal = { steer: 0, throttle: 0, brake: 0 };
  /** 車輪ごとの、路面のすべりやすさと転がりの抵抗（N） */
  const surface = { grip: [1, 1, 1, 1], rolling: [47.5, 47.5, 47.5, 47.5], grass: [false, false, false, false] };
  let slope = 0;         // 路面の坂（上りが +、rad）
  let pitchV = 0;
  let pitch = 0;
  let roll = 0;
  let tilt = 0;          // 路面の横の傾き（車から見て、左が高いと +）
  let dashIn = 0;
  let mapIn = 0;
  let mapCars = [];
  const circuitMap = createCircuitMap();
  let roadY = 0;         // ひとつ前のコマの、路面の高さ
  const hud = { lap: '', pos: '' };
  /** ラップタイマー（gt3race.js から）。秒。null は未計測 */
  const laps = { current: null, last: null, best: null };
  let lapIn = 0;

  function place(x, z, yaw, y = 0) {
    group.position.set(x, y, z);
    roadY = y;
    state.yaw = state.travelYaw = yaw;
    state.speed = 0;
    dyn.reset(0);
    pedal.steer = pedal.throttle = pedal.brake = 0;
    slope = pitch = pitchV = roll = tilt = 0;
    state.reverse = false;
    state.gear = 1;
    state.rpm = spec.idle;
    group.rotation.set(0, yaw, 0);
  }
  place(park.x, park.z, park.yaw, park.y ?? 0);

  /** サーキットのグリッドへ（s の位置、横 lateral） */
  function placeOnCircuit(s, lateral) {
    const f = circuitFrame(s);
    place(f.p.x + f.n.x * lateral, f.p.z + f.n.z * lateral, Math.atan2(f.t.x, f.t.z), CIRCUIT.origin.y + circuitSurface(s, lateral));
    state.s = s;
    state.atCircuit = true;
  }
  function parkAtHome() {
    place(park.x, park.z, park.yaw, park.y ?? 0);
    state.atCircuit = false;
  }

  const torque = (rpm) => spec.torque.peak * Math.max(spec.torque.floor, 1 - ((rpm - spec.torque.at) / spec.torque.width) ** 2);
  const wheelRpm = (v, gear) => (Math.abs(v) / GT3.wheelRadius) * spec.ratios[gear - 1] * spec.finalDrive * (60 / (Math.PI * 2));

  function shift(dir) {
    const next = THREE.MathUtils.clamp(state.gear + dir, 1, 6);
    if (next === state.gear) return;
    // シフトダウンで回りすぎるなら入れない（エンジンを守る）
    if (dir < 0 && wheelRpm(state.speed, next) > spec.redline + 200) return;
    state.gear = next;
    shiftCut = spec.shiftCut;
    shiftWait = 0.35;
  }

  let locked = false;
  let hit = null;
  function update(dt, input = {}, _clamp = null, { fromSeat = false } = {}) {
    if (!road && !state.atCircuit) return;
    // スタートの合図のあいだは動かない（ブレーキを踏んだまま）
    const { steer = 0, shift: shiftReq = 0 } = input;
    // キーは押すか離すかしかないので、足や手の速さで動かす。ほかの入力はほぼそのまま
    const keys = input.kind === 'keys';
    const wheel = input.kind === 'wheel';
    const ease = (now, to, up, down) => now + THREE.MathUtils.clamp(to - now, -(Math.abs(to) > Math.abs(now) ? up : down) * dt, (Math.abs(to) > Math.abs(now) ? up : down) * dt);
    pedal.throttle = keys ? ease(pedal.throttle, input.throttle ?? 0, 5, 9) : input.throttle ?? 0;
    pedal.brake = keys ? ease(pedal.brake, input.brake ?? 0, 5, 10) : input.brake ?? 0;
    pedal.steer = wheel ? steer : ease(pedal.steer, steer, keys ? 3.2 : 7, keys ? 5 : 9);
    const throttle = locked ? 0 : pedal.throttle;
    const brake = locked ? 1 : pedal.brake;
    const handbrake = locked ? 0 : input.handbrake ?? 0;
    let v = state.speed;
    state.hit = 0;
    // シフト
    // AT / MT の切り替え（選んだほうを覚えておき、次に乗ったときもそのまま）
    if (input.toggleAuto) {
      state.auto = !state.auto;
      try { localStorage.setItem(AUTO_KEY, state.auto ? 'at' : 'mt'); } catch { /* 保存できなくても遊べる */ }
    }
    // R（バック）：止まっているときに 1 速からシフトダウンで入り、シフトアップで 1 速へ戻る。
    // （「止まってブレーキを 0.8 秒踏み続けても R」にしていたら、スタートの合図のあいだブレーキを
    // 踏んでいたハンコンの人が、合図のあと R に入っていて、アクセルを踏んでも前へ出なかった。やめた）
    const stopped = Math.abs(v) < 0.4;
    if (shiftReq < 0 && !locked && stopped && state.gear === 1 && !state.reverse) state.reverse = true;
    else if (shiftReq > 0 && state.reverse) { if (stopped) state.reverse = false; }
    // AT のままパドルを使うと MT になる（AT に戻すのは切り替えのボタン）
    else if (shiftReq) { state.auto = false; shift(Math.sign(shiftReq)); }
    if (state.auto && !state.reverse) {
      // 踏むほど高い回転まで引っぱる。踏み込んだとき・ブレーキのときは、早めに下のギアへ
      // アクセルを離しても、しばらくは回転を保つ（離すたびに上のギアへ、踏むたびに下のギアへ、と行き来しないように）
      const push = Math.max(throttle, brake * 0.9);
      hold = push > hold ? push : Math.max(push, hold - dt * 0.22);
      if (shiftWait <= 0) {
        const { up, upMax, down } = spec.auto;
        if (state.rpm > up[0] + up[1] * hold && (throttle > 0.1 || state.rpm > upMax) && state.gear < 6) shift(1);
        else if (state.rpm < down[0] + down[1] * hold && state.gear > 1) shift(-1);
      }
    }
    shiftCut = Math.max(0, shiftCut - dt);
    shiftWait = Math.max(0, shiftWait - dt);
    // スタートの合図のあいだはブレーキを踏んだことにしているので、バックには入れない
    if (locked) state.reverse = false;

    // エンジンの回転数（1 速の発進は半クラッチで回しておく）
    // 後輪の回る速さから出すので、空転すると回転が跳ね上がり、ロックすると落ちる
    const spin = ((dyn.state.wheels[2].omega + dyn.state.wheels[3].omega) / 2) * GT3.wheelRadius;
    const fromWheels = wheelRpm(spin, state.gear);
    state.rpm = Math.max(fromWheels, state.gear === 1 && !state.reverse ? spec.idle + throttle * 3800 * Math.max(0, 1 - Math.abs(v) / 12) : spec.idle);
    state.rpm = Math.min(state.rpm, spec.redline + 100);

    // エンジンの力。レッドラインで絞る・空転とロックを抑えるのは cardynamics.js
    // R ではアクセルで後ろへ（前は、アクセルを踏むと R が抜けて前へ出てしまい、バックできなかった）
    const ratio = (spec.ratios[state.gear - 1] * spec.finalDrive) / GT3.wheelRadius;
    let drive = 0;
    if (state.reverse) drive = -throttle * 5200;
    else if (shiftCut <= 0) drive = throttle * torque(state.rpm) * THREE.MathUtils.clamp(spec.speedLimit - v, 0, 1) * ratio * spec.efficiency;
    // アクセルを離すと、エンジンブレーキ（低いギアほど強い）
    const engineBrake = (1 - throttle) * (state.reverse ? 0 : THREE.MathUtils.clamp((state.rpm - spec.idle - 400) / 7000, 0, 1) * spec.engineBrake * ratio);

    // 芝に出るとすべって遅くなる
    const near = T.nearest(group.position.x, group.position.z, state.s, group.position.y);
    state.s = near.s;
    state.u = near.s / T.length;
    state.lateral = near.lateral;
    state.onGrass = T.onGrass(near);
    // 横の傾き。コーナーでは内側へ引かれて、平らな道より少し速く回れる
    if (T.bank) { const { n } = T.frame(near.s); tilt = T.bank(near) * (Math.cos(state.yaw) * n.x - Math.sin(state.yaw) * n.z); }
    // 路面は、車輪ごとに見る（片側だけ芝や縁石に乗ると、そちらへ取られる）
    if (T.onCurb || state.onGrass) {
      const { n } = T.frame(near.s);
      const sin = Math.sin(state.yaw);
      const cos = Math.cos(state.yaw);
      const drag = Math.min(GRASS_DRAG_MAX, GRASS_DRAG + GRASS_DRAG_SPEED * Math.abs(state.speed)) / 4;
      let left = 0;
      let right = 0;
      dyn.state.wheels.forEach((w, i) => {
        const at = { ...near, lateral: near.lateral + (sin * w.x + cos * w.y) * n.x + (cos * w.x - sin * w.y) * n.z };
        const grass = T.onGrass(at);
        const curb = !grass && Boolean(T.onCurb?.(at));
        surface.grass[i] = grass;
        surface.grip[i] = grass ? 0.55 : curb ? 0.92 : 1;
        surface.rolling[i] = grass ? drag : curb ? 120 : 190 / 4;
        if (curb) { if (w.y > 0) left++; else right++; }
      });
      state.onCurb = left + right > 0;
      state.curb = Math.sign(left - right);
    }    // ほかの車に当たったとき（gt3race.js）は、速さが外から変わっている
    if (Math.abs(state.speed - dyn.state.vx) > 1e-6) dyn.state.vx = state.speed;
    v = Math.abs(dyn.state.vx);
    const going = Math.hypot(dyn.state.vx, dyn.state.vy);
    // 曲がる：ハンコンは切った角度から（速いほど、真ん中あたりをゆるやかに）。ほかの入力は、いっぱいに切るとタイヤの限界になる角度まで
    const beta = going > 6 && !state.reverse ? THREE.MathUtils.clamp(Math.atan2(dyn.state.vy, dyn.state.vx), -0.8, 0.8) : 0;
    let delta = wheel ? wheelAngle(spec, pedal.steer, v) : pedal.steer * dyn.steerLimit(v);
    // 後ろが流れたら、流れた向きへ少し当てる（キー・スティック・VR の手では間に合わないので）
    if (!wheel) delta += Math.max(0, Math.abs(beta) - 0.06) * Math.sign(beta) * 0.9;
    delta = THREE.MathUtils.clamp(delta, -0.55, 0.55);
    dyn.step(dt, {
      delta, drive, engineBrake, brake, handbrake, reverse: state.reverse, slope, bank: tilt,
      grip: surface.grip,
      rolling: surface.rolling,
      // 助けは、ハンコンでは弱くする（足とハンドルで加減できるので）
      assist: wheel ? 0.25 : 1,
      tc: TC_OFF ? 0 : wheel ? spec.tcWheel : 1,
      abs: ABS_OFF ? 0 : wheel ? 0.8 : 1,
      gearing: shiftCut > 0 ? 0 : ratio * GT3.wheelRadius,
      omegaMax: state.reverse ? 8.3 / GT3.wheelRadius : ((spec.redline + 80) * Math.PI) / 30 / (ratio * GT3.wheelRadius),
    });
    // 進める（向きは、左が +X の車のローカルから）
    const sinY = Math.sin(state.yaw);
    const cosY = Math.cos(state.yaw);
    group.position.x += sinY * dyn.state.dx + cosY * dyn.state.dy;
    group.position.z += cosY * dyn.state.dx - sinY * dyn.state.dy;
    state.yaw += dyn.state.dyaw;
    state.steer = pedal.steer;
    v = dyn.state.vx;

    // 防護壁（橋の上は、路面の縁の壁）
    const after = T.nearest(group.position.x, group.position.z, state.s, group.position.y);
    const limit = T.limit(after);
    if (Math.abs(after.lateral) > limit) {
      const f = T.wall?.(after) ?? T.frame(after.s);
      const back = Math.abs(after.lateral) - limit;
      group.position.x -= f.n.x * Math.sign(after.lateral) * back;
      group.position.z -= f.n.z * Math.sign(after.lateral) * back;
      // 壁へ向かう速さだけを失い（少しはね返る）、こすったぶん遅くなって、壁に沿う向きへ少し寄る
      const side = Math.sign(after.lateral);
      const sy = Math.sin(state.yaw);
      const cy = Math.cos(state.yaw);
      let wx = sy * v + cy * dyn.state.vy;
      let wz = cy * v - sy * dyn.state.vy;
      const into = (wx * f.n.x + wz * f.n.z) * side;
      if (into > 0) {
        state.hit = into;
        wx -= f.n.x * side * into * 1.2;
        wz -= f.n.z * side * into * 1.2;
        const rub = Math.max(0.3, 1 - into * 0.025);
        wx *= rub;
        wz *= rub;
        const along = Math.atan2(f.t.x, f.t.z) + (Math.sin(state.yaw) * f.t.x + Math.cos(state.yaw) * f.t.z < 0 ? Math.PI : 0);
        state.yaw += Math.atan2(Math.sin(along - state.yaw), Math.cos(along - state.yaw)) * Math.min(0.5, into * 0.05);
        dyn.state.r *= 0.3;
        v = wx * Math.sin(state.yaw) + wz * Math.cos(state.yaw);
        // 横を向いて後ろ向きに流れているときは、そのまま
        if (state.reverse) v = Math.min(0, v);
        else if (dyn.state.vx >= 0) v = Math.max(0, v);
        dyn.state.vy = wx * Math.cos(state.yaw) - wz * Math.sin(state.yaw);
      }
    }
    state.speed = v;
    // 前後の端（行き止まり。高速道路のガレージの奥の壁など）
    if (T.constrain?.(group.position, after)) { state.hit = Math.max(state.hit, Math.abs(v)); v *= 0.3; }
    state.speed = dyn.state.vx = v;
    // 進む向き（滑っているときは、車の向きとずれる）。追いかける視点はこちらを向く
    state.travelYaw = state.yaw + (!state.reverse && Math.hypot(v, dyn.state.vy) > 4 ? Math.atan2(dyn.state.vy, v) : 0);
    // 高さ：コースの上は路面、外は平らな地面（橋の上からは外へ出られない）
    const targetY = T.targetY(after);
    // 坂は、進んだ距離と路面の高さの差から。坂のぶんは遅れずに付いていく（前は、橋を速く上ると路面に沈んでいた）
    const run = v * dt;
    const rise = targetY - roadY;
    roadY = targetY;
    if (Math.abs(run) > 0.02) slope += (THREE.MathUtils.clamp(Math.abs(rise) < 0.2 + Math.abs(run) * 0.2 ? rise / run : 0, -0.2, 0.2) - slope) * Math.min(1, dt * 10);
    group.position.y += slope * run;
    group.position.y += (targetY - group.position.y) * Math.min(1, dt * 25);
    // 前後の傾き：坂と、加減速の沈み込み（ばねとダンパー。踏んだ瞬間にすっと沈み、離すと戻る）
    // 車ごとに、固い・柔らかいを変える。運転席から見ているときは、どちらも小さく（車内が目の前で大きく動くと酔う）
    const soft = spec.body;
    pitchV += ((-dyn.state.ax * (fromSeat ? Math.min(soft.pitch, 0.003) : soft.pitch) - pitch) * soft.spring - pitchV * soft.damper) * dt;
    pitch += pitchV * dt;
    // 曲がるときは外へ少しだけ（左へ曲がると右へ）。バイクのように内へ倒れると逆で、大きいと揺れすぎる
    // 運転席から見ているとき（VR・PC の運転席視点）は左右に傾けない。目は水平のままなので、傾けると、ハンドルを切るたびに
    // 車内だけが左右に動いて見える。前後（ブレーキの沈み込み・坂）は残す
    if (fromSeat) roll = 0;
    else roll += (THREE.MathUtils.clamp(dyn.state.ay * soft.roll, -soft.rollMax, soft.rollMax) - roll) * Math.min(1, dt * 6);
    group.rotation.set(0, state.yaw, 0);
    model.body.rotation.set(pitch - slope, 0, roll);
    // 横に傾いた路面に、車輪ごと合わせる（運転席から見ているときは、上と同じ理由で傾けない）
    model.root.rotation.z = fromSeat ? 0 : Math.atan(tilt);
    // 車輪
    model.wheels.forEach((w, i) => {
      w.spin.rotation.x += dyn.state.wheels[i].omega * dt;   // 空転・ロックも見える
      if (w.front) w.hold.rotation.y = delta;
    });
    model.steering.rotation.z = pedal.steer * (wheel ? THREE.MathUtils.degToRad(spec.steer.turn) : 1.2);
    for (const m of model.tailMats) m.emissiveIntensity = brake > 0.1 ? 2.5 : 0.4;
    dashIn -= dt;
    if (dashIn < 0) { drawDash(); dashIn = 0.1; }
    mapIn -= dt;
    if (mapIn < 0 && state.atCircuit && !road) { drawMap(); mapIn = 0.2; }
    lapIn -= dt;
    if (lapIn < 0 && model.lapTimer.visible) { drawLapTimer(); lapIn = 0.05; }
  }

  /** 車内のコースの地図。自分は青、ほかの車（レースの相手）は setMapCars で */
  function drawMap() {
    const c = model.mapCanvas.getContext('2d');
    c.fillStyle = '#0b0d12';
    c.fillRect(0, 0, 256, 192);
    circuitMap.draw(c, 0, 0, 256, 192, [...mapCars, { s: state.s, color: '#3a8aff', me: true }]);
    model.mapTex.needsUpdate = true;
  }

  /** ラップタイマー：いまの周を大きく、下に前の周とベスト（液晶ふうの緑がかった白） */
  const lapFmt = (t) => (t === null ? '-:--.--' : `${Math.floor(t / 60)}:${(t % 60).toFixed(2).padStart(5, '0')}`);
  function drawLapTimer() {
    const c = model.lapCanvas.getContext('2d');
    c.fillStyle = '#060a10';
    c.fillRect(0, 0, 256, 128);
    c.fillStyle = '#7fb4ff';
    c.font = 'bold 18px sans-serif';
    c.textAlign = 'left';
    c.fillText('LAP', 10, 22);
    c.textAlign = 'right';
    c.fillText(hud.lap, 246, 22);
    c.fillStyle = '#e8fff0';
    c.font = 'bold 50px monospace';
    c.textAlign = 'center';
    c.fillText(lapFmt(laps.current), 128, 74);
    c.font = 'bold 15px monospace';
    c.fillStyle = '#b8c8d8';
    c.textAlign = 'left';
    c.fillText(`LAST ${lapFmt(laps.last)}`, 8, 112);
    c.textAlign = 'right';
    c.fillStyle = '#ffd24a';
    c.fillText(`BEST ${lapFmt(laps.best)}`, 250, 112);
    model.lapTex.needsUpdate = true;
  }

  /** カブリオレの表示：左に速さ、右にギア、上に回転の帯。背景は透明（メーターの面では黒になる） */
  function drawWide() {
    const c = model.dashCanvas.getContext('2d');
    c.clearRect(0, 0, 768, 256);
    const k = (state.rpm - spec.idle) / (spec.redline - spec.idle);
    for (let i = 0; i < 20; i++) {
      c.fillStyle = k > i / 20 ? (i < 13 ? '#6ff2ff' : i < 17 ? '#ffd23c' : '#ff4a38') : 'rgba(150,190,210,0.28)';
      c.fillRect(24 + i * 36, 10, 30, 26);
    }
    // 明るい空や路面の上でも読めるように、字に暗いふちを付ける
    c.lineJoin = 'round';
    const put = (text, x, y, font, align, color, edge) => {
      c.font = font;
      c.textAlign = align;
      c.lineWidth = edge;
      c.strokeStyle = 'rgba(0,12,20,0.85)';
      c.strokeText(text, x, y);
      c.fillStyle = color;
      c.fillText(text, x, y);
    };
    put(`${Math.round(Math.abs(state.speed) * 3.6)}`, 390, 226, 'bold 200px sans-serif', 'right', '#ffffff', 16);
    put('km/h', 404, 226, 'bold 52px sans-serif', 'left', '#bfefff', 9);
    put(state.reverse ? 'R' : String(state.gear), 690, 226, 'bold 190px sans-serif', 'right', state.reverse ? '#ffb040' : '#6ff2ff', 16);
    put(state.auto ? 'AT' : 'MT', 404, 128, 'bold 52px sans-serif', 'left', '#ffd23c', 9);
    model.dashTex.needsUpdate = true;
  }

  function drawDash() {
    if (style === 'cabriolet') { drawWide(); return; }
    const c = model.dashCanvas.getContext('2d');
    c.setTransform(2, 0, 0, 2, 0, 0);     // 下の寸法は 256 × 128 のつもり
    c.fillStyle = '#0b0d12';
    c.fillRect(0, 0, 256, 128);
    // エンジンの回転：上いっぱいの帯（上限の手前で黄、近づくと赤）と、数字。消えているところも、どこまであるか見えるようにする
    const k = state.rpm / spec.redline;
    for (let i = 0; i < 16; i++) {
      c.fillStyle = k > i / 16 ? (i < 10 ? '#3fdc5a' : i < 13 ? '#ffc830' : '#ff3a2a') : '#39414f';
      c.fillRect(9 + i * 15, 9, 12, 24);
    }
    c.fillStyle = '#fff';
    c.textAlign = 'center';
    c.font = 'bold 64px sans-serif';
    c.fillText(state.reverse ? 'R' : String(state.gear), 128, 92);
    c.font = 'bold 26px sans-serif';
    c.textAlign = 'left';
    c.fillText(`${Math.round(Math.abs(state.speed) * 3.6)}`, 12, 66);
    c.font = '14px sans-serif';
    c.fillText('km/h', 12, 84);
    c.fillText(state.auto ? 'AT' : 'MT', 12, 116);
    c.textAlign = 'right';
    c.font = 'bold 18px sans-serif';
    c.fillText(hud.lap, 248, 60);
    c.fillText(hud.pos, 248, 82);
    c.fillStyle = k > 13 / 16 ? '#ff5a48' : '#9fe8b0';
    c.font = 'bold 20px sans-serif';
    c.fillText(`${Math.round(state.rpm / 100) * 100}`, 216, 116);
    c.font = '13px sans-serif';
    c.fillText('rpm', 248, 116);
    model.dashTex.needsUpdate = true;
  }
  drawDash();

  const eyeLocal = new THREE.Vector3(SEAT.x, 1.12, SEAT.z - 0.05);
  const tmp = new THREE.Vector3();

  // --- ルームミラー ---
  // 後ろ向きのカメラで小さな画面に描いて、ミラーの面に左右を反転して貼る（鏡に映ったように）。
  // 自分の車は描かない（ウイングが真ん中を横切って、後ろの車が隠れる）。後ろを映すカメラのようなもの
  const mirrorTarget = new THREE.WebGLRenderTarget(576, 160, { samples: 0 });
  mirrorTarget.texture.colorSpace = THREE.LinearSRGBColorSpace;
  mirrorTarget.texture.wrapS = THREE.RepeatWrapping;
  mirrorTarget.texture.repeat.x = -1;
  mirrorTarget.texture.offset.x = 1;
  const MR = CAR_MODELS[style]?.mirror ?? MIRROR;
  const mirror = new THREE.Mesh(new THREE.PlaneGeometry(MR.w, MR.h), new THREE.MeshBasicMaterial({ map: mirrorTarget.texture, color: 0xd8dde4 }));
  mirror.name = 'gt3-mirror';
  mirror.position.set(MR.x, MR.y, MR.z);
  model.body.add(mirror);
  // 向きは枠と同じに（lookAt はワールドの点を取るので、置き場所へ動かした後の車では使えない）
  mirror.quaternion.copy(model.mirrorFrame.quaternion);
  mirror.visible = false;   // 乗って運転席から見ているときだけ（renderMirror）
  // far は天球（半径 2600）より外。手前で切ると空が真っ黒になる
  const mirrorCam = new THREE.PerspectiveCamera(13, MR.w / MR.h, 0.3, 3000);
  mirrorCam.position.set(MR.x, MR.y, MR.z);
  // 真後ろの少し下を見る（車のローカルで向きを決める）
  mirrorCam.quaternion.setFromRotationMatrix(new THREE.Matrix4().lookAt(mirrorCam.position, new THREE.Vector3(MR.x, MR.y - 0.34, -15), new THREE.Vector3(0, 1, 0)));
  // 車体（model.body）ではなく車に付ける。車体は加減速と坂で前後に傾くのに、座っている女の子は傾かないので、
  // 車体に付けると、遠くを大きく写す鏡の中で、女の子だけが細かく揺れて見えた
  group.add(mirrorCam);
  let mirrorFrame = 0;
  /** ドアミラー：同じ絵の左右の端（斜め後ろ）を、それぞれの鏡に映す。前は空の映り込みだけで、後ろの道も車も映っていなかった */
  const doorMirrors = [];
  function addDoorMirrors() {
    model.doorGlass?.forEach((glass, i) => {
      if (!glass) return;
      const { geometry, center, aspect } = glass;
      const part = Math.min(1, aspect / mirrorCam.aspect);
      const uv = geometry.attributes.uv;
      for (let k = 0; k < uv.count; k++) uv.setX(k, (i ? 1 - part : 0) + uv.getX(k) * part);
      const mesh = new THREE.Mesh(geometry, mirror.material);
      mesh.name = 'gt3-mirror';
      mesh.position.copy(center);
      model.body.add(mesh);
      doorMirrors.push(mesh);
    });
    model.doorGlass = null;
  }

  /**
   * ミラーを描く（main.js の描画の前。運転席から見ているときだけ呼ぶ）。重いので 2 フレームに 1 回。
   * hide は、鏡に映さない物（女の子の吹き出し。字が裏返しで、後ろの道を隠す）。
   * three.js の Reflector と同じく、VR（xr.enabled）と影の更新を一時的に止めて、別の描き先へ描く
   */
  function renderMirror(renderer, scene, hide = []) {
    // GLB の車が読めたら、その車の鏡の面の形に替える（四角い板だと、枠からずれてはみ出した）
    if (model.mirrorGlass) {
      const { geometry, center, aspect } = model.mirrorGlass;
      model.mirrorGlass = null;
      mirror.geometry.dispose();
      mirror.geometry = geometry;
      mirror.position.copy(center);
      mirror.quaternion.identity();
      mirrorCam.aspect = aspect;
      mirrorCam.updateProjectionMatrix();
    }
    if (model.doorGlass) addDoorMirrors();
    mirror.visible = true;
    for (const m of doorMirrors) m.visible = true;
    if ((mirrorFrame++ & 1) === 1) return;
    const prevTarget = renderer.getRenderTarget();
    const prevXr = renderer.xr.enabled;
    // 影の描き直しは、本番の描画に残しておく。ここで使うと、自分の車を隠したままの影になって、
    // ミラーを描く 1 コマおきに、車内の影が消えてちらついた
    const prevShadow = renderer.shadowMap.autoUpdate;
    const shadowDue = renderer.shadowMap.needsUpdate;
    renderer.shadowMap.needsUpdate = false;
    renderer.xr.enabled = false;
    renderer.shadowMap.autoUpdate = false;
    group.visible = false;
    group.updateMatrixWorld(true);
    const shown = hide.filter((o) => o?.visible);
    for (const o of shown) o.visible = false;
    renderer.setRenderTarget(mirrorTarget);
    renderer.state.buffers.depth.setMask(true);
    if (renderer.autoClear === false) renderer.clear();
    // 物の位置は、すぐあとの本番の描画で計算し直すので、ここでは前のコマの値を使う（全部の物をたどるので、2 回すると重い）
    const prevAuto = scene.matrixWorldAutoUpdate;
    scene.matrixWorldAutoUpdate = false;
    try { renderer.render(scene, mirrorCam); } finally { scene.matrixWorldAutoUpdate = prevAuto; }
    group.visible = true;
    for (const o of shown) o.visible = true;
    renderer.xr.enabled = prevXr;
    renderer.shadowMap.autoUpdate = prevShadow;
    renderer.shadowMap.needsUpdate = shadowDue;
    renderer.setRenderTarget(prevTarget);
  }
  /** 運転席から見ていないとき（降りた・追いかけ視点）は、ミラーの面を隠す（古い絵が残らないように） */
  function hideMirror() {
    mirror.visible = false;
    for (const m of doorMirrors) m.visible = false;
  }
  return {
    group,
    body,
    state,
    steering: model.steering,
    model,
    kind: 'gt3',
    /** エンジン音の種類（engines.js）：'gt3' か 'cabriolet' */
    engine: style,
    /** ハンコンをいっぱいまで回す角度（中央から片側、度） */
    wheelDegrees: spec.steer.turn,
    place,
    placeOnCircuit,
    parkAtHome,
    /** 検証用：好きな所へ置く（道の上なら、その道の s も合わせる） */
    debugPlace(x, z, yaw, y = 0) {
      place(x, z, yaw, y);
      if (road) state.s = road.nearest(x, z, null, y).s;
    },
    update,
    /** 追いかける視点は、長い車なので遠めに */
    chaseBack: 7.5,
    chaseUp: 2.6,
    eye(out = new THREE.Vector3()) {
      group.updateMatrixWorld(true);
      return group.localToWorld(out.copy(eyeLocal));
    },
    /** 降りる所：サーキットからは丘の上の、飾っておく所の横へ戻る（world.js が車も戻す） */
    side(out = new THREE.Vector3()) {
      return out.set(park.x + Math.cos(park.yaw) * 1.8, 0, park.z - Math.sin(park.yaw) * 1.8);
    },
    get speed() { return state.speed; },
    /** ほかの車に当たった（gt3race.js）：ワールドでの速さ vx・vz と、向きの変わる速さ r を入れ直す。shock は衝撃の強さ（m/s） */
    takeHit({ vx, vz, r }, shock) {
      const sin = Math.sin(state.yaw);
      const cos = Math.cos(state.yaw);
      const turned = r - dyn.state.r;
      const v = vx * sin + vz * cos;
      state.speed = dyn.state.vx = state.reverse ? Math.min(0, v) : Math.max(0, v);
      dyn.state.vy = vx * cos - vz * sin;
      dyn.state.r = THREE.MathUtils.clamp(r, -1.6, 1.6);   // 一度に回りきらないように
      if (shock > (hit?.shock ?? 0)) hit = { shock, side: Math.sign(turned) || 1 };
    },
    /** 前に読んでからあとに受けた衝撃（{ shock, side }。無ければ null）。kartdrive.js が、ハンドルとパッドの振れに使う */
    readHit() { const h = hit; hit = null; return h; },
    /** 車の動き（検証用。cardynamics.js） */
    dynamics: dyn.state,
    /** i 番目の車輪（左前・右前・左後・右後）が芝の上か（タイヤの煙と砂ぼこり。spray.js） */
    wheelGrass: (i) => surface.grass[i],
    /** 前輪の手ごたえ（1 = しっかり、限界を越えて滑ると軽くなる）。ハンコンの FFB に使う */
    get steerFeel() { return THREE.MathUtils.clamp(1.25 - Math.abs(dyn.state.slipFront) / (spec.tire.peakFront * 1.6), 0.35, 1); },
    /** タイヤがハンドルを回そうとする力（左へが +。1 = 重い）。ハンコンの FFB に使う */
    get steerTorque() { return dyn.state.steerTorque; },
    /** タイヤの鳴き（{ front, rear, pitch, loud }。cardynamics.js の tireSqueal） */
    squeal: () => tireSqueal(spec, dyn.state, surface.grass),
    /** エンジンの音の高さ（0〜1） */
    get rpm01() { return THREE.MathUtils.clamp((state.rpm - spec.idle) / (spec.redline - spec.idle), 0, 1); },
    /** エンジン音のための、実際に効いているアクセル（0〜1。スタートの合図のあいだは 0）とギア */
    get throttle01() { return locked ? 0 : pedal.throttle; },
    get engineGear() { return state.gear; },
    setAuto(v) { state.auto = Boolean(v); },
    set locked(v) { locked = Boolean(v); },
    get locked() { return locked; },
    /** メーターの周回・順位（gt3race.js から） */
    setHud(lap, pos) { hud.lap = lap; hud.pos = pos; },
    /** ラップタイマー（{ current, last, best }。秒、null は未計測） */
    setLapTimes(t) { laps.current = t.current ?? null; laps.last = t.last ?? null; laps.best = t.best ?? null; },
    /** 地図に出すほかの車 [{ s, color }] */
    setMapCars(list) { mapCars = list ?? []; },
    /** コースの地図（PC の画面の表示でも同じものを使う） */
    circuitMap,
    renderMirror,
    /** ミラーの描き先（テスト用） */
    mirrorTarget,
    hideMirror,
    mirror,
  };
}

export { SEAT as GT3_SEAT };
