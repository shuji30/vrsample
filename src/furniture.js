import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { ROOM } from './room.js';
import { THEMES } from './themes.js';
import { createRacket, createTennisBall } from './tennis.js';
import { softBox } from './shapes.js';
import { PALE_WOOD } from './roomdecor.js';

/**
 * 室内の家具と小物。
 *
 * 写実で効くのは造形の凝り方よりも「エッジが立っていないこと」。現実の物に
 * 完全な直角はないので、箱はだいたい RoundedBoxGeometry で面取りしてある。
 * ハイライトが一本走るだけで、見え方がまるで変わる。
 */

/** プレイヤーのラケットとテニスボールを置く所（テニスコートの入口を入ってすぐ、手前の空き地） */
export const RACKET_HOME = { x: 2.2, z: -14.6 };

/** 中央のテーブル。world.js の簡易物理が着地面として参照する。 */
export const TABLE = { center: { x: 0, z: -2.05 }, radius: 0.62, top: 0.745 };

/**
 * ソファ。character.js が座る場所として参照するので、位置と座面はここに出しておく。
 * ローカル +Z が座る側（背もたれは -Z）、yaw の回転で -X を向く。
 */
export const SOFA = {
  center: { x: ROOM.maxX - 0.95, z: 0.35 },
  yaw: -Math.PI / 2,
  /** 座面の高さ（クッションの上面） */
  top: 0.61,
  /** クッション 2 枚の中心（ローカル x） */
  cushions: [-0.5, 0.5],
  /** 腰を下ろす位置のローカル z。背もたれの手前 */
  seatZ: -0.12,
  /** 前縁のローカル z。ここより手前でないと立てない */
  frontZ: 0.44,
};

/** つかめる小物。素材の振れ幅があるほど「物がある」感じが出る。 */
const PROPS = [
  { name: '陶器',     color: 0xf0ece4, roughness: 0.18, metalness: 0.0, clearcoat: 0.9 },
  { name: 'くるみ材', color: 0x6b4a2f, roughness: 0.48, metalness: 0.0, clearcoat: 0.25 },
  { name: '真鍮',     color: 0xb08d4f, roughness: 0.26, metalness: 1.0, clearcoat: 0.0 },
  { name: '黒マット', color: 0x23252a, roughness: 0.72, metalness: 0.15, clearcoat: 0.0 },
  { name: 'テラコッタ', color: 0xb5644a, roughness: 0.66, metalness: 0.0, clearcoat: 0.0 },
  { name: '緑釉',     color: 0x3f6f63, roughness: 0.14, metalness: 0.0, clearcoat: 1.0 },
];

/** 紙に刷ったような説明パネル。額に入れて壁に掛ける。 */
function createPrintTexture(lines, width = 1024, height = 700) {
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d');

  ctx.fillStyle = '#f2efe8';
  ctx.fillRect(0, 0, width, height);

  // 紙のムラ。真っ平らな白は印刷物に見えない
  for (let i = 0; i < 2600; i++) {
    ctx.fillStyle = `rgba(0,0,0,${Math.random() * 0.018})`;
    ctx.fillRect(Math.random() * width, Math.random() * height, 2, 2);
  }

  ctx.textBaseline = 'top';
  let y = 88;
  for (const line of lines) {
    const heading = line.startsWith('#');
    const text = heading ? line.slice(1).trim() : line;
    ctx.font = heading
      ? '600 62px "Hiragino Sans", "Noto Sans JP", system-ui, sans-serif'
      : '36px "Hiragino Sans", "Noto Sans JP", system-ui, sans-serif';
    ctx.fillStyle = heading ? '#1d2430' : '#454b57';
    ctx.fillText(text, 86, y);
    if (heading) {
      ctx.fillStyle = '#c8a04a';
      ctx.fillRect(86, y + 82, 130, 5);
      y += 128;
    } else {
      y += 62;
    }
  }

  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.anisotropy = 8;
  return texture;
}

/**
 * 平面投影の UV を張り直す。
 *
 * CylinderGeometry の天面 UV は円盤に放射状に張られているので、そのまま
 * 木材テクスチャを貼ると年輪のような渦になって大理石に見えてしまう。
 * 実際の丸天板は板を矧いで丸く挽くので、木目はまっすぐ通っている。
 * UV はメートル単位で吐くので、マテリアル側は uvInMeters で受ける。
 */
function planarUV(geometry) {
  const position = geometry.attributes.position;
  const uv = geometry.attributes.uv;
  for (let i = 0; i < position.count; i++) {
    uv.setXY(i, position.getX(i), position.getZ(i));
  }
  uv.needsUpdate = true;
  return geometry;
}

/**
 * 硬式野球ボールの表面。
 *
 * 直径 7.3cm の白い革に、赤い縫い目が 8 の字に 2 本走る。球の UV は
 * 経度 u・緯度 v なので、赤道をはさんで上下に振れる正弦曲線を 2 本描くと
 * それらしい 8 の字になる。縫い目は線ではなく短い斜めのステッチの列。
 */
function createBaseballTexture(size = 512) {
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size / 2;
  const ctx = canvas.getContext('2d');
  const W = canvas.width;
  const H = canvas.height;

  // 革の下地。わずかにムラを入れて真っ白を避ける
  ctx.fillStyle = '#f2f0e8';
  ctx.fillRect(0, 0, W, H);
  for (let i = 0; i < 2200; i++) {
    ctx.fillStyle = `rgba(0,0,0,${Math.random() * 0.035})`;
    ctx.fillRect(Math.random() * W, Math.random() * H, 2, 2);
  }

  const amp = H * 0.26;
  const seam = (x, sign) => H / 2 + sign * amp * Math.sin((x / W) * Math.PI * 2);

  for (const sign of [1, -1]) {
    // 縫い目のくぼみ
    ctx.strokeStyle = 'rgba(120, 110, 100, 0.35)';
    ctx.lineWidth = Math.max(2, size * 0.008);
    ctx.beginPath();
    for (let x = 0; x <= W; x += 4) {
      const y = seam(x, sign);
      if (x === 0) ctx.moveTo(x, y); else ctx.lineTo(x, y);
    }
    ctx.stroke();

    // ステッチ。曲線の接線に対して斜めに短い線を並べる
    ctx.strokeStyle = '#c0392b';
    ctx.lineWidth = Math.max(2, size * 0.009);
    ctx.lineCap = 'round';
    const step = W / 34;
    for (let x = step / 2; x < W; x += step) {
      const y = seam(x, sign);
      const slope = (seam(x + 1, sign) - seam(x - 1, sign)) / 2;
      const angle = Math.atan2(slope, 1) + Math.PI / 2.4 * sign;
      const len = size * 0.022;
      ctx.beginPath();
      ctx.moveTo(x - Math.cos(angle) * len, y - Math.sin(angle) * len);
      ctx.lineTo(x + Math.cos(angle) * len, y + Math.sin(angle) * len);
      ctx.stroke();
    }
  }

  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.anisotropy = 8;
  return texture;
}

/** 本の表紙：背に題の帯。色は 1 冊ずつ付けるので、ここは明るさだけ */
function bookTexture() {
  const canvas = document.createElement('canvas');
  canvas.width = 32;
  canvas.height = 128;
  const ctx = canvas.getContext('2d');
  ctx.fillStyle = '#d8d8d8';
  ctx.fillRect(0, 0, 32, 128);
  ctx.fillStyle = '#ffffff';
  ctx.fillRect(0, 12, 32, 3);
  ctx.fillRect(0, 108, 32, 3);
  ctx.fillRect(11, 30, 10, 48);
  ctx.fillStyle = '#9a9a9a';
  for (let y = 33; y < 76; y += 7) ctx.fillRect(13, y, 6, 4);
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  return texture;
}

/** 額装した板を壁に掛ける。 */
function framed(map, width, height, frameMaterial) {
  const group = new THREE.Group();
  const depth = 0.028;

  const art = new THREE.Mesh(
    new THREE.PlaneGeometry(width, height),
    new THREE.MeshStandardMaterial({ map, roughness: 0.92, metalness: 0 }),
  );
  art.position.z = depth / 2 + 0.001;
  group.add(art);

  const back = new THREE.Mesh(
    new THREE.BoxGeometry(width + 0.05, height + 0.05, depth),
    frameMaterial,
  );
  back.castShadow = true;
  back.receiveShadow = true;
  group.add(back);

  return group;
}

/**
 * 家具一式を作る。
 *
 * @param {THREE.Scene} scene
 * @param {ReturnType<import('./textures.js').createTextures>} tex
 * @param {(key: string) => void} onSelectTheme テーマ切替ボタンが押されたとき
 */
export function createFurniture(scene, tex, onSelectTheme) {
  const group = new THREE.Group();
  group.name = 'furniture';
  scene.add(group);

  const grabbables = [];
  const buttons = [];
  const lampSockets = [];

  // テクセル密度を揃えるために、マテリアルは「その部材が実寸で何メートルか」
  // ごとに分ける。同じ木材マテリアルを天板にも椅子の脚にも使い回すと、
  // 小さい部材ほど木目が細かくなりすぎて、くしゃくしゃの箔のように見える。
  // clearcoat は 0.06 まで下げるとほぼ見えないのに、BRDF の計算量は倍近くなる。
  // Pimax のような広視野機ではピクセル数が桁違いなので、木部は素の
  // MeshStandardMaterial にしてある（つやは roughness だけで作る）。
  const wood = (size, extra = {}) => tex.material('walnut', {
    sizeX: size, sizeY: size,
    roughness: 1,
    normalScale: new THREE.Vector2(0.22, 0.22),
    ...extra,
  });
  const steel = (size) => tex.material('brushedSteel', {
    sizeX: size, sizeY: size,
    roughness: 1, metalness: 1,
    normalScale: new THREE.Vector2(0.28, 0.28),
  });
  const cloth = (color) => tex.material('linen', {
    uvInMeters: true,
    color, roughness: 1,
    normalScale: new THREE.Vector2(0.45, 0.45),
  });

  const woodMaterial = wood(1.3);          // 幕板・小口など
  const tableTopMaterial = wood(1, { uvInMeters: true }); // 天板（平面投影）
  const chairWood = wood(1, { uvInMeters: true });            // 椅子・ソファの脚
  const steelMaterial = steel(0.4);        // テーブルの柱・台座
  const steelThin = steel(0.12);           // ランプの支柱
  const linenMaterial = cloth(0xb5ab9b);  // ソファ本体
  const cushionMaterial = cloth(0xbdb3a3);
  const pillowMaterial = cloth(0x9aa3a8);
  const paintedMaterial = tex.material('walnut', {
    sizeX: 1.5, sizeY: 1.5, color: PALE_WOOD, roughness: 1,
    normalScale: new THREE.Vector2(0.08, 0.08),
  });

  // --- ラグ ---------------------------------------------------------------
  const rug = new THREE.Mesh(
    new THREE.CircleGeometry(1.65, 48),
    tex.material('wool', { sizeX: 3.3, sizeY: 3.3, color: 0x9c8f7d, roughness: 1, normalScale: new THREE.Vector2(0.55, 0.55) }),
  );
  rug.rotation.x = -Math.PI / 2;
  rug.position.set(TABLE.center.x, 0.006, TABLE.center.z);
  rug.receiveShadow = true;
  group.add(rug);

  // --- テーブル -----------------------------------------------------------
  const tableTop = new THREE.Mesh(
    planarUV(new THREE.CylinderGeometry(TABLE.radius, TABLE.radius, 0.042, 64)),
    tableTopMaterial,
  );
  tableTop.position.set(TABLE.center.x, TABLE.top - 0.021, TABLE.center.z);
  tableTop.castShadow = true;
  tableTop.receiveShadow = true;
  group.add(tableTop);

  // 天板の小口を薄く見せるための面取りリング
  const edge = new THREE.Mesh(
    new THREE.TorusGeometry(TABLE.radius - 0.006, 0.008, 8, 64),
    woodMaterial,
  );
  edge.rotation.x = Math.PI / 2;
  edge.position.set(TABLE.center.x, TABLE.top - 0.040, TABLE.center.z);
  group.add(edge);

  const column = new THREE.Mesh(
    new THREE.CylinderGeometry(0.055, 0.075, TABLE.top - 0.10, 20),
    steelMaterial,
  );
  column.position.set(TABLE.center.x, (TABLE.top - 0.10) / 2 + 0.03, TABLE.center.z);
  column.castShadow = true;
  group.add(column);

  for (let i = 0; i < 4; i++) {
    const arm = new THREE.Mesh(new THREE.BoxGeometry(0.42, 0.028, 0.05), steelMaterial);
    arm.position.set(TABLE.center.x, 0.02, TABLE.center.z);
    arm.rotation.y = (i / 4) * Math.PI * 2;
    arm.translateX(0.20);
    arm.castShadow = true;
    group.add(arm);
  }

  // --- 椅子 ---------------------------------------------------------------
  // 座面はお尻の形に浅くくぼみ、背もたれは背中に沿って曲がる。脚は先細りの木で、少し外へ開く
  const chairSeat = softBox(0.44, 0.045, 0.42, 0.016, 14, {
    // 座る高さ（seats.js）は変えないよう、縁を少し上げてくぼみを見せる
    shape: (p) => { if (p.y > 0) p.y += 0.010 * Math.min(1, (p.x / 0.22) ** 2 + (Math.max(0, -p.z) / 0.21) ** 2); p.x *= 1 + p.z * 0.16; },
  });
  const chairBack = softBox(0.42, 0.24, 0.026, 0.011, 14, { shape: (p) => { p.z += (p.x / 0.21) ** 2 * 0.045; } });
  const chairPost = new THREE.CylinderGeometry(0.012, 0.014, 0.44, 10);
  const chairLeg = new THREE.CylinderGeometry(0.019, 0.011, 0.45, 12);
  const chairRail = softBox(0.34, 0.035, 0.018, 0.006, 8);

  for (const angle of [Math.PI * 0.18, Math.PI * 0.82, Math.PI * 1.5]) {
    const chair = new THREE.Group();
    chair.position.set(
      TABLE.center.x + Math.sin(angle) * 0.96,
      0,
      TABLE.center.z + Math.cos(angle) * 0.96,
    );
    chair.rotation.y = angle + Math.PI;
    const part = (geometry, x, y, z, rx = 0, rz = 0) => {
      const m = new THREE.Mesh(geometry, chairWood);
      m.position.set(x, y, z);
      m.rotation.set(rx, 0, rz);
      m.castShadow = true;
      m.receiveShadow = true;
      chair.add(m);
    };
    part(chairSeat, 0, 0.45, 0);
    // 背もたれは、上が後ろへ倒れる向き（+ にすると座る人のほうへ倒れて不自然だった）
    part(chairBack, 0, 0.775, -0.235, -0.12);
    for (const s of [-1, 1]) {
      part(chairPost, s * 0.165, 0.645, -0.200, -0.12);
      part(chairLeg, s * 0.185, 0.222, -0.175, 0.09, s * 0.07);
      part(chairLeg, s * 0.185, 0.222, 0.165, -0.07, s * 0.07);
    }
    part(chairRail, 0, 0.405, 0.150);
    part(chairRail, 0, 0.405, -0.160);

    group.add(chair);
  }

  // --- ソファ -------------------------------------------------------------
  const sofa = new THREE.Group();
  sofa.position.set(SOFA.center.x, 0, SOFA.center.z);
  sofa.rotation.y = SOFA.yaw;

  // 肘掛けは床の近くから立ち上がる。前は台の上に短い箱を載せていて、宙に浮いて見えた
  const upholstery = (geometry, material, x, y, z, rx = 0) => {
    const m = new THREE.Mesh(geometry, material);
    m.position.set(x, y, z);
    m.rotation.x = rx;
    m.castShadow = true;
    m.receiveShadow = true;
    sofa.add(m);
    return m;
  };
  upholstery(softBox(1.84, 0.33, 0.86, 0.03, 10), linenMaterial, 0, 0.305, 0);
  upholstery(softBox(1.90, 0.66, 0.13, 0.045, 12, { puff: 0.012, axis: 'z' }), linenMaterial, 0, 0.62, -0.385, -0.10);
  for (const x of [-0.98, 0.98]) upholstery(softBox(0.16, 0.63, 0.90, 0.055, 14, { puff: 0.014, axis: 'x' }), linenMaterial, x, 0.455, 0);

  // 座面クッション。わずかに間隔と沈み込みを変えると生活感が出る。まん中がいちばん高く（SOFA.top）、縁へ丸く下がる
  for (let i = 0; i < 2; i++) {
    const cushion = upholstery(softBox(0.895, 0.16, 0.80, 0.05, 18, { puff: 0.022, wrinkle: 0.0025, seed: i }), cushionMaterial,
      (i - 0.5) * 0.90, SOFA.top - 0.080 - i * 0.004, 0.035);
    cushion.rotation.y = (i - 0.5) * 0.012;
    // 背もたれのクッション。前の面は座る位置の決まり（ローカル z -0.22。character.js）から出さない
    const back = upholstery(softBox(0.885, 0.42, 0.17, 0.06, 18, { puff: 0.045, axis: 'z', wrinkle: 0.003, seed: i + 5 }), cushionMaterial,
      (i - 0.5) * 0.90, SOFA.top + 0.185, -0.315, -0.13);
    back.rotation.z = (i - 0.5) * 0.02;
  }

  for (let i = 0; i < 2; i++) {
    // 四隅へ向かって薄くなる、詰め物をした形
    const pillow = new THREE.Mesh(softBox(0.42, 0.42, 0.15, 0.03, 18, { pillow: true, wrinkle: 0.003, seed: i + 9 }), pillowMaterial.clone());
    pillow.material.color.setHex(i === 0 ? 0xb96a4f : 0x4c6473);
    // 背もたれに後ろへもたせかけ、下は座面クッションの上に乗せる。前へ倒れた向きで低く置いていたので、
    // 背もたれと座面にめり込んでいた
    // 肘掛けとの隅に斜めに立てかける（まっすぐ置くと、深く座った人の腰に食い込んだ）
    pillow.position.set(-0.765 + i * 1.53, SOFA.top + 0.19, -0.115);
    pillow.rotation.set(-0.24, (0.5 - i) * 2.1, (i - 0.5) * 0.16, 'YXZ');
    pillow.castShadow = true;
    sofa.add(pillow);
  }

  for (const [x, z] of [[-0.9, -0.34], [0.9, -0.34], [-0.9, 0.34], [0.9, 0.34]]) {
    const foot = new THREE.Mesh(new THREE.CylinderGeometry(0.026, 0.016, 0.15, 12), chairWood);
    foot.position.set(x, 0.073, z);
    sofa.add(foot);
  }

  group.add(sofa);

  // --- 本棚 ---------------------------------------------------------------
  const shelf = new THREE.Group();
  shelf.position.set(-1.75, 0, ROOM.maxZ - 0.17);
  // 開いているほうを部屋へ向ける（前は裏板が部屋の側にあり、本は棚の上のしか見えなかった）
  shelf.rotation.y = Math.PI;

  const SHELF_W = 1.5;
  const SHELF_H = 1.85;
  const SHELF_D = 0.30;

  const sideGeometry = new THREE.BoxGeometry(0.03, SHELF_H, SHELF_D);
  for (const x of [-SHELF_W / 2, SHELF_W / 2]) {
    const side = new THREE.Mesh(sideGeometry, paintedMaterial);
    side.position.set(x, SHELF_H / 2, 0);
    side.castShadow = true;
    side.receiveShadow = true;
    shelf.add(side);
  }

  const backPanel = new THREE.Mesh(new THREE.BoxGeometry(SHELF_W, SHELF_H, 0.014), paintedMaterial);
  backPanel.position.set(0, SHELF_H / 2, -SHELF_D / 2);
  backPanel.receiveShadow = true;
  shelf.add(backPanel);

  const bookColors = [0x8a4238, 0x2f4a5c, 0x7d7560, 0xb08a4a, 0x3d5a45, 0x5a4560, 0xc9c0b0, 0x233240, 0xd6cdb8];
  /** 本を並べない所（[左端, 幅]）。飾りを置く。いちばん上の板は本を置かず、鉢を置く（roomdecor.js） */
  const gaps = [[0.36, 0.34], [-0.70, 0.36], [0.18, 0.30], [-0.36, 0.34]];
  const boardGeometry = new THREE.BoxGeometry(SHELF_W, 0.026, SHELF_D);
  const books = [];

  for (let level = 0; level < 5; level++) {
    const y = 0.06 + level * ((SHELF_H - 0.12) / 4);
    const board = new THREE.Mesh(boardGeometry, paintedMaterial);
    board.position.set(0, y, 0);
    board.castShadow = true;
    board.receiveShadow = true;
    shelf.add(board);

    // 本。高さと厚みと傾きを散らして「詰まっている」感じにする
    if (level === 4) continue;
    const [gapX, gapW] = gaps[level];
    let x = -SHELF_W / 2 + 0.05;
    let index = level * 7;
    while (x < SHELF_W / 2 - 0.07) {
      if (x > gapX - 0.05 && x < gapX + gapW) { x = gapX + gapW; continue; }
      const thickness = 0.018 + ((index * 37) % 5) * 0.009;
      const height = 0.20 + ((index * 53) % 7) * 0.014;
      const lean = ((index * 29) % 11) === 0 ? 0.16 : 0;
      books.push({
        x: x + thickness / 2,
        y: y + 0.013 + height / 2,
        thickness, height, lean,
        depth: SHELF_D * (0.60 + ((index * 41) % 9) * 0.02),
        color: bookColors[(index * 5 + level * 3) % bookColors.length],
      });
      x += thickness + 0.003 + lean * 0.1;
      index++;
    }
  }

  // 本は 100 冊近くになるので InstancedMesh にまとめる。
  // 色は setColorAt で 1 冊ずつ変えられるので、見た目は失われない。
  const bookMesh = new THREE.InstancedMesh(
    new THREE.BoxGeometry(1, 1, 1),
    new THREE.MeshStandardMaterial({ map: bookTexture(), roughness: 0.78, metalness: 0 }),
    books.length,
  );
  bookMesh.castShadow = true;
  bookMesh.receiveShadow = true;

  {
    const matrix = new THREE.Matrix4();
    const quaternion = new THREE.Quaternion();
    const position = new THREE.Vector3();
    const scale = new THREE.Vector3();
    const axis = new THREE.Vector3(0, 0, 1);
    const color = new THREE.Color();

    books.forEach((book, i) => {
      position.set(book.x, book.y, 0.118 - book.depth / 2);
      quaternion.setFromAxisAngle(axis, book.lean);
      scale.set(book.thickness, book.height, book.depth);
      bookMesh.setMatrixAt(i, matrix.compose(position, quaternion, scale));
      bookMesh.setColorAt(i, color.setHex(book.color));
    });
    bookMesh.instanceMatrix.needsUpdate = true;
    if (bookMesh.instanceColor) bookMesh.instanceColor.needsUpdate = true;
  }

  shelf.add(bookMesh);

  // 棚の飾り：花びん・木の箱・陶器の玉・写真立て
  {
    const levelY = (level) => 0.06 + level * ((SHELF_H - 0.12) / 4) + 0.013;
    const put = (geometry, material, x, y, z) => {
      const m = new THREE.Mesh(geometry, material);
      m.position.set(x, y, z);
      m.castShadow = true;
      m.receiveShadow = true;
      shelf.add(m);
      return m;
    };
    const lathe = (list) => new THREE.LatheGeometry(list.map(([a, b]) => new THREE.Vector2(a, b)), 32);
    const glazed = (color, roughness = 0.35) => new THREE.MeshStandardMaterial({ color, roughness });
    put(softBox(0.27, 0.15, 0.20, 0.008, 6), chairWood, gaps[0][0] + 0.17, levelY(0) + 0.075, 0);
    put(lathe([[0, 0], [0.045, 0], [0.075, 0.05], [0.078, 0.10], [0.05, 0.17], [0.026, 0.21], [0.028, 0.25], [0.034, 0.262], [0.022, 0.25]]), glazed(0x4f7277), gaps[1][0] + 0.12, levelY(1), 0.02);
    put(lathe([[0, 0], [0.03, 0], [0.055, 0.03], [0.05, 0.075], [0.03, 0.10], [0.024, 0.10]]), glazed(0xe4dccd, 0.6), gaps[1][0] + 0.26, levelY(1), 0.05);
    for (const [dx, r, color] of [[0.08, 0.055, 0xcbb489], [0.20, 0.042, 0xb5644a]]) put(new THREE.SphereGeometry(r, 28, 20), glazed(color, 0.55), gaps[2][0] + dx, levelY(2) + r, 0.03);
    put(lathe([[0, 0], [0.06, 0], [0.066, 0.006], [0.066, 0.18], [0.060, 0.185], [0.058, 0.02]]), glazed(0xd9cfbd, 0.5), gaps[3][0] + 0.10, levelY(3), 0.02);
    for (const [dx, tilt] of [[0.08, -0.10], [0.10, 0.05], [0.12, 0.13]]) {
      const reed = put(new THREE.CylinderGeometry(0.0022, 0.0022, 0.30, 5), glazed(0x9b7a4a, 0.9), gaps[3][0] + dx, levelY(3) + 0.17, 0.02);
      reed.rotation.z = -tilt;
    }
  }

  group.add(shelf);

  // --- 照明器具 -----------------------------------------------------------
  // ペンダント（テーブルの上）
  const shadeMaterial = new THREE.MeshStandardMaterial({
    color: 0xe8e2d6, roughness: 0.6, metalness: 0.05,
    emissive: new THREE.Color(0xffd9a8), emissiveIntensity: 0,
    side: THREE.DoubleSide,
  });

  const pendantY = 1.78;
  const cord = new THREE.Mesh(
    new THREE.CylinderGeometry(0.006, 0.006, ROOM.height - pendantY - 0.09, 6),
    new THREE.MeshStandardMaterial({ color: 0x2a2a2a, roughness: 0.8 }),
  );
  cord.position.set(TABLE.center.x, (ROOM.height + pendantY - 0.09) / 2, TABLE.center.z);
  group.add(cord);

  const shade = new THREE.Mesh(
    new THREE.ConeGeometry(0.24, 0.20, 28, 1, true),
    shadeMaterial,
  );
  shade.position.set(TABLE.center.x, pendantY, TABLE.center.z);
  shade.castShadow = true;
  group.add(shade);

  // ペンダントはスポットライト。点光源のキューブシャドウは 6 面の継ぎ目から
  // 光が漏れて天井に三角形のシミが出るので、影を落とすのは単一の 2D シャドウ
  // マップで済むスポットに任せる。上向きの淡い漏れだけ別に足す。
  lampSockets.push({
    type: 'spot',
    position: new THREE.Vector3(TABLE.center.x, pendantY - 0.04, TABLE.center.z),
    target: new THREE.Vector3(TABLE.center.x, 0, TABLE.center.z),
    material: shadeMaterial,
    intensity: 26,
    angle: 0.95,
    penumbra: 0.65,
  });
  lampSockets.push({
    type: 'point',
    position: new THREE.Vector3(TABLE.center.x, pendantY + 0.14, TABLE.center.z),
    intensity: 2.2,
  });

  // フロアランプ（隅）
  const lampShadeMaterial = shadeMaterial.clone();
  const lamp = new THREE.Group();
  lamp.position.set(ROOM.minX + 0.55, 0, ROOM.maxZ - 0.75);

  const lampBase = new THREE.Mesh(new THREE.CylinderGeometry(0.15, 0.17, 0.03, 24), steelMaterial);
  lampBase.position.y = 0.015;
  lampBase.castShadow = true;
  lamp.add(lampBase);

  const lampPole = new THREE.Mesh(new THREE.CylinderGeometry(0.014, 0.014, 1.42, 10), steelThin);
  lampPole.position.y = 0.72;
  lampPole.castShadow = true;
  lamp.add(lampPole);

  const lampShade = new THREE.Mesh(
    new THREE.CylinderGeometry(0.17, 0.21, 0.26, 28, 1, true),
    lampShadeMaterial,
  );
  lampShade.position.y = 1.44;
  lampShade.castShadow = true;
  lamp.add(lampShade);
  group.add(lamp);

  lampSockets.push({
    type: 'point',
    position: new THREE.Vector3(ROOM.minX + 0.55, 1.40, ROOM.maxZ - 0.75),
    material: lampShadeMaterial,
    intensity: 9,
  });

  // --- 壁の額 -------------------------------------------------------------
  const frameMaterial = tex.material('walnut', { sizeX: 0.5, sizeY: 0.5, color: 0x50412f, roughness: 0.5 });

  const panel = framed(
    createPrintTexture([
      '# WebXR おもちゃ箱',
      'トリガー : つかむ / 離すと投げる',
      '左スティック : 移動',
      '右スティック : スナップターン',
      '壁のスイッチ : 時間帯を変える',
    ]),
    0.78, 0.53, frameMaterial,
  );
  panel.position.set(ROOM.minX + 0.02, 1.52, 1.45);
  panel.rotation.y = Math.PI / 2;
  group.add(panel);

  // --- テーマ切替スイッチ -------------------------------------------------
  const plate = new THREE.Group();
  plate.position.set(ROOM.maxX - 0.02, 1.15, -1.75);
  plate.rotation.y = -Math.PI / 2;

  const plateBody = new THREE.Mesh(
    new RoundedBoxGeometry(0.30, 0.13, 0.016, 3, 0.008),
    new THREE.MeshStandardMaterial({ color: 0xf0eee9, roughness: 0.42, metalness: 0.05 }),
  );
  plateBody.castShadow = true;
  plate.add(plateBody);

  const themeKeys = Object.keys(THEMES);
  themeKeys.forEach((key, i) => {
    const theme = THEMES[key];
    const button = new THREE.Mesh(
      new THREE.CylinderGeometry(0.031, 0.031, 0.014, 24),
      new THREE.MeshStandardMaterial({
        color: theme.swatch,
        roughness: 0.28,
        metalness: 0.05,
        emissive: new THREE.Color(theme.swatch),
        emissiveIntensity: 0.1,
      }),
    );
    button.rotation.x = Math.PI / 2;
    const restZ = 0.014;
    button.position.set((i - (themeKeys.length - 1) / 2) * 0.085, 0, restZ);
    button.castShadow = true;
    button.userData = {
      interactive: true,
      restZ,
      press: 0,
      // 壁付きなので、押し込みは Z 方向（板の法線方向）
      axis: 'z',
      onSelect: () => onSelectTheme(key),
    };
    plate.add(button);
    buttons.push(button);
  });

  group.add(plate);

  // --- つかめる小物 -------------------------------------------------------
  const propGeometry = new RoundedBoxGeometry(0.085, 0.085, 0.085, 4, 0.012);

  PROPS.forEach((prop, i) => {
    const mesh = new THREE.Mesh(
      propGeometry,
      new THREE.MeshPhysicalMaterial({
        color: prop.color,
        roughness: prop.roughness,
        metalness: prop.metalness,
        clearcoat: prop.clearcoat,
        clearcoatRoughness: 0.18,
      }),
    );
    // 奥半分（窓側）に弧を描いて並べる。手前半分にはラケットとテニスボールを置く
    const angle = Math.PI + 0.35 + (i / (PROPS.length - 1)) * (Math.PI - 0.7);
    const home = new THREE.Vector3(
      TABLE.center.x + Math.cos(angle) * 0.36,
      TABLE.top + 0.0425,
      TABLE.center.z + Math.sin(angle) * 0.36,
    );
    mesh.position.copy(home);
    mesh.rotation.y = angle;
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    mesh.userData = {
      grabbable: true,
      label: prop.name,
      home,
      halfSize: 0.0425,
      velocity: new THREE.Vector3(),
      spin: new THREE.Vector3(),
      held: false,
      baseColor: new THREE.Color(prop.color),
      baseEmissive: new THREE.Color(0x000000),
    };
    group.add(mesh);
    grabbables.push(mesh);
  });

  // 生活感の足し算。テーブルの上に浅い受け皿を置いておく
  const tray = new THREE.Mesh(
    new THREE.CylinderGeometry(0.17, 0.155, 0.022, 32),
    new THREE.MeshPhysicalMaterial({ color: 0x2c2f34, roughness: 0.55, metalness: 0.1, clearcoat: 0.2 }),
  );
  tray.position.set(TABLE.center.x, TABLE.top + 0.011, TABLE.center.z);
  tray.castShadow = true;
  tray.receiveShadow = true;
  group.add(tray);

  // --- 野球ボール ---------------------------------------------------------
  // 硬式球は直径 7.3cm。つかんで投げられるよう、小物と同じ扱いにする。
  const BALL_RADIUS = 0.0365;
  const ball = new THREE.Mesh(
    new THREE.SphereGeometry(BALL_RADIUS, 32, 24),
    new THREE.MeshPhysicalMaterial({
      map: createBaseballTexture(),
      roughness: 0.62,
      metalness: 0,
      clearcoat: 0.25,
      clearcoatRoughness: 0.5,
    }),
  );
  const ballHome = new THREE.Vector3(
    TABLE.center.x + 0.30,
    TABLE.top + BALL_RADIUS,
    TABLE.center.z + 0.26,
  );
  ball.position.copy(ballHome);
  ball.castShadow = true;
  ball.receiveShadow = true;
  ball.name = 'baseball';
  ball.userData = {
    grabbable: true,
    label: '野球ボール',
    home: ballHome,
    halfSize: BALL_RADIUS,
    // 革のボールなので小物より弾み、よく転がり、空気抵抗は小さい
    restitution: 0.55,
    rolls: true,
    drag: 0.006,
    velocity: new THREE.Vector3(),
    spin: new THREE.Vector3(),
    held: false,
    baseColor: new THREE.Color(0xf2f0e8),
    baseEmissive: new THREE.Color(0x000000),
  };
  group.add(ball);
  grabbables.push(ball);

  // --- ラケットとテニスボール ---------------------------------------------
  // テニスコートの入口（防球ネットの右端の開いた所）を入ってすぐ、手前の空き地に、面を上にして寝かせる。
  // 先端は -X（コートのまん中）へ向ける。以前は家のテーブルの上だった（コートまで持っていくのが手間）
  const racket = createRacket();
  racket.userData.home.set(RACKET_HOME.x, racket.userData.halfSize, RACKET_HOME.z);
  racket.userData.homeQuaternion.setFromRotationMatrix(new THREE.Matrix4().makeBasis(
    new THREE.Vector3(0, 0, 1), new THREE.Vector3(-1, 0, 0), new THREE.Vector3(0, 1, 0),
  ));
  racket.position.copy(racket.userData.home);
  racket.quaternion.copy(racket.userData.homeQuaternion);
  group.add(racket);
  grabbables.push(racket);

  const tennisBall = createTennisBall();
  tennisBall.userData.home.set(RACKET_HOME.x + 0.1, tennisBall.userData.halfSize, RACKET_HOME.z + 0.35);
  tennisBall.position.copy(tennisBall.userData.home);
  group.add(tennisBall);
  grabbables.push(tennisBall);

  return { group, grabbables, buttons, lampSockets, ball, racket, tennisBall };
}
