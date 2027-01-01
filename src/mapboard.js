import * as THREE from 'three';

/**
 * 家の中の地図の板（ROADMAP 10「VR の中で遊びを見つける手がかり」）。
 *
 * VR に入ると開始画面の「遊べること」は見えない。どこで何が遊べるかを、家のソファーの上の壁にかけた地図で見せる。
 *
 *   左   … 丘の上（家・庭・公園・遊園地）を真上から描いたもの
 *   右上 … 崖の下の砂浜と桟橋
 *   右下 … 遠くへ行く方法（飛行場・サーキット・高速道路・砂浜）
 *
 * 地図の絵は、シーンそのものを真上から正射影で描いて作る（形を手で描き直さなくても、物を動かせば地図もついてくる）。
 * 昼の明るさで描きたいので、昼のあいだに、読み込みが落ち着いてから 1 回描く（遅れて読み込まれる車などのために、少しあとでもう 1 回）。
 */

const W = 1440;
const H = 768;
const PX = 8;              // 1m を何ピクセルで描くか
const M = 24;              // 余白
const TOP = 72;            // 題の下

/** 丘の上・砂浜の範囲（ワールド。北〔-z〕を上に描く） */
const HILL = { x0: -45, x1: 40, z0: -45, z1: 38 };
const SHORE = { x0: -45, x1: 40, z0: -118, z1: -76 };
const HILL_AT = { x: M, y: TOP };
const SHORE_AT = { x: M * 2 + (HILL.x1 - HILL.x0) * PX, y: TOP };

/** [名前, x, z, 札の向き（'l' 左・'r' 右・'u' 上・'d' 下）] */
const HILL_LABELS = [
  ['いまここ（家）', 0, 0, 'u', true],
  ['ビリヤード', 5.9, 0.45, 'd'],
  ['キャッチボール', 1, -7, 'u'],
  ['テニス', 0.5, -19, 'u'],
  ['カート', 13, -16, 'u'],
  ['ポケバイ', -11, -22, 'u'],
  ['シーソー・ブランコ', -11.5, -9.2, 'l'],
  ['釣り', -24.5, -12.2, 'u'],
  ['乗馬（厩）', -26, -31, 'r'],
  ['メリーゴーランド', -11.5, 0.5, 'l'],
  ['観覧車', -24, 4, 'd'],
  ['パットゴルフ', -27, 24, 'r'],
  ['ジェットコースター', 8, 10.5, 'r'],
  ['看板（飛行場へ）', -3, 7, 'd'],
  ['GTレース', 14.5, -0.6, 'r'],
  ['カブリオレ', 21.7, 3.4, 'r'],
  ['海辺への階段', -19, -40.6, 'r'],
];
const SHORE_LABELS = [
  ['階段の下', -19, -77, 'l'],
  ['ビーチバレー', -11, -82.3, 'u'],
  ['パラソルの下', 6, -81, 'u'],
  ['ダイビング', -36, -83, 'u'],
  ['ジェットスキー', 25, -106, 'l'],
  ['クルーザー（桟橋の先）', 28, -112, 'l'],
];
const HOWTO = [
  ['砂浜', '丘の北の縁の階段の門か、看板「海辺へ」'],
  ['飛行場', '家の南の看板「飛行場へ」（セスナで空へ）'],
  ['サーキット', '家の東に飾ってある GTカーに乗る'],
  ['高速道路', '東の端のガレージのカブリオレに乗る'],
  ['そのほか', '女の子は、遊びの所へ行くとついてきます'],
];

/**
 * @param {object} options
 * @param {THREE.WebGLRenderer} options.renderer
 * @param {THREE.Scene} options.scene
 * @param {THREE.Object3D} options.parent 板をかける所（部屋の group）
 * @param {{ x: number, y: number, z: number, yaw: number }} options.at 板の中心と向き
 * @param {() => THREE.Object3D[]} [options.hide] 地図に描かない物（女の子など）
 * @param {() => THREE.Object3D[]} [options.show] 地図を描くあいだだけ見せる物（ふだん隠している崖の下など）
 */
export function createMapBoard({ renderer, scene, parent, at, hide = () => [], show = () => [] }) {
  const canvas = document.createElement('canvas');
  canvas.width = W;
  canvas.height = H;
  const ctx = canvas.getContext('2d');
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.anisotropy = 8;

  const board = new THREE.Group();
  board.name = 'mapBoard';
  const w = 1.5;
  const h = w * H / W;
  const frame = new THREE.Mesh(new THREE.BoxGeometry(w + 0.05, h + 0.05, 0.025), new THREE.MeshStandardMaterial({ color: 0x3a2a1c, roughness: 0.7 }));
  frame.position.z = -0.012;
  board.add(frame);
  const face = new THREE.Mesh(new THREE.PlaneGeometry(w, h), new THREE.MeshStandardMaterial({ map: texture, roughness: 0.85 }));
  face.position.z = 0.002;
  board.add(face);
  board.position.set(at.x, at.y, at.z);
  board.rotation.y = at.yaw;
  parent.add(board);

  /** 範囲 area を真上から描いた絵（ImageData） */
  function shoot(area) {
    const pw = Math.round((area.x1 - area.x0) * PX);
    const ph = Math.round((area.z1 - area.z0) * PX);
    // 北（-z）を上に。カメラの上を -z に向けて真下を見る
    const cam = new THREE.OrthographicCamera(area.x0, area.x1, -area.z0, -area.z1, 1, 500);
    cam.position.set(0, 250, 0);
    cam.up.set(0, 0, -1);
    cam.lookAt(0, 0, 0);
    cam.updateMatrixWorld();
    const rt = new THREE.WebGLRenderTarget(pw, ph, { colorSpace: THREE.SRGBColorSpace, samples: 4 });
    renderer.setRenderTarget(rt);
    renderer.clear();
    renderer.render(scene, cam);
    const buf = new Uint8Array(pw * ph * 4);
    renderer.readRenderTargetPixels(rt, 0, 0, pw, ph, buf);
    rt.dispose();
    const img = ctx.createImageData(pw, ph);
    for (let y = 0; y < ph; y++) img.data.set(buf.subarray((ph - 1 - y) * pw * 4, (ph - y) * pw * 4), y * pw * 4);
    return img;
  }

  function roundRect(x, y, rw, rh, r) {
    ctx.beginPath();
    ctx.moveTo(x + r, y);
    ctx.arcTo(x + rw, y, x + rw, y + rh, r);
    ctx.arcTo(x + rw, y + rh, x, y + rh, r);
    ctx.arcTo(x, y + rh, x, y, r);
    ctx.arcTo(x, y, x + rw, y, r);
    ctx.closePath();
  }

  function labels(list, area, origin) {
    ctx.font = 'bold 21px system-ui, sans-serif';
    ctx.textBaseline = 'middle';
    for (const [name, x, z, side, here] of list) {
      const px = origin.x + (x - area.x0) * PX;
      const py = origin.y + (z - area.z0) * PX;
      const tw = ctx.measureText(name).width + 16;
      const th = 30;
      const gap = 14;
      let tx = px - tw / 2;
      let ty = py - th / 2;
      if (side === 'u') ty = py - gap - th;
      if (side === 'd') ty = py + gap;
      if (side === 'l') tx = px - gap - tw;
      if (side === 'r') tx = px + gap;
      // 地図の枠からはみ出さない
      const right = origin.x + (area.x1 - area.x0) * PX;
      const bottom = origin.y + (area.z1 - area.z0) * PX;
      tx = Math.min(Math.max(tx, origin.x + 2), right - tw - 2);
      ty = Math.min(Math.max(ty, origin.y + 2), bottom - th - 2);
      // 点
      ctx.fillStyle = here ? '#e0303a' : '#ffffff';
      ctx.strokeStyle = '#1b1b1b';
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.arc(px, py, here ? 8 : 6, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
      // 札
      ctx.fillStyle = here ? 'rgba(224, 48, 58, 0.92)' : 'rgba(255, 255, 255, 0.9)';
      roundRect(tx, ty, tw, th, 8);
      ctx.fill();
      ctx.strokeStyle = 'rgba(0, 0, 0, 0.35)';
      ctx.lineWidth = 1.5;
      ctx.stroke();
      ctx.fillStyle = here ? '#ffffff' : '#1d2430';
      ctx.textAlign = 'center';
      ctx.fillText(name, tx + tw / 2, ty + th / 2 + 1);
    }
  }

  function drawFrame(maps) {
    ctx.fillStyle = '#f3ecd9';
    ctx.fillRect(0, 0, W, H);
    ctx.fillStyle = '#2b2116';
    ctx.textBaseline = 'middle';
    ctx.textAlign = 'left';
    ctx.font = 'bold 36px system-ui, sans-serif';
    ctx.fillText('ふたりの休日　あそびの地図', M, 38);
    ctx.font = '22px system-ui, sans-serif';
    ctx.textAlign = 'right';
    ctx.fillText('上が北（海）', W - M, 40);

    const hw = (HILL.x1 - HILL.x0) * PX;
    const hh = (HILL.z1 - HILL.z0) * PX;
    const sw = (SHORE.x1 - SHORE.x0) * PX;
    const sh = (SHORE.z1 - SHORE.z0) * PX;
    if (maps) {
      ctx.putImageData(maps.hill, HILL_AT.x, HILL_AT.y);
      ctx.putImageData(maps.shore, SHORE_AT.x, SHORE_AT.y);
    } else {
      ctx.fillStyle = '#cfd8c0';
      ctx.fillRect(HILL_AT.x, HILL_AT.y, hw, hh);
      ctx.fillStyle = '#bcd6e0';
      ctx.fillRect(SHORE_AT.x, SHORE_AT.y, sw, sh);
      ctx.fillStyle = '#5a6050';
      ctx.textAlign = 'center';
      ctx.font = '26px system-ui, sans-serif';
      ctx.fillText('（昼になると地図を描きます）', HILL_AT.x + hw / 2, HILL_AT.y + hh / 2);
    }
    ctx.strokeStyle = '#2b2116';
    ctx.lineWidth = 3;
    ctx.strokeRect(HILL_AT.x, HILL_AT.y, hw, hh);
    ctx.strokeRect(SHORE_AT.x, SHORE_AT.y, sw, sh);
    // 地図の名前
    const tag = (text, x, y) => {
      ctx.font = 'bold 22px system-ui, sans-serif';
      ctx.textAlign = 'left';
      const tw = ctx.measureText(text).width + 18;
      ctx.fillStyle = 'rgba(43, 33, 22, 0.85)';
      roundRect(x + 8, y + 8, tw, 32, 8);
      ctx.fill();
      ctx.fillStyle = '#fff7e0';
      ctx.fillText(text, x + 17, y + 25);
    };
    labels(HILL_LABELS, HILL, HILL_AT);
    labels(SHORE_LABELS, SHORE, SHORE_AT);
    tag('丘の上（家・庭・公園）', HILL_AT.x, HILL_AT.y + hh - 48);
    tag('崖の下の砂浜（階段で下りる）', SHORE_AT.x, SHORE_AT.y);

    // 遠くへ行くには
    const bx = SHORE_AT.x;
    const by = SHORE_AT.y + sh + 22;
    ctx.fillStyle = '#2b2116';
    ctx.textAlign = 'left';
    ctx.font = 'bold 28px system-ui, sans-serif';
    ctx.fillText('行きかた', bx, by + 16);
    HOWTO.forEach(([what, how], i) => {
      const y = by + 62 + i * 50;
      ctx.fillStyle = '#7a4a1e';
      ctx.font = 'bold 24px system-ui, sans-serif';
      ctx.fillText(what, bx, y);
      ctx.fillStyle = '#2b2116';
      ctx.font = '24px system-ui, sans-serif';
      ctx.fillText(how, bx + 130, y);
    });
    texture.needsUpdate = true;
  }
  drawFrame(null);

  /** 地図を描く（シーンを真上から 2 枚） */
  function render() {
    const xr = renderer.xr;
    const xrWas = xr.enabled;
    const target = renderer.getRenderTarget();
    const fog = scene.fog;
    const hidden = hide().filter((o) => o?.visible);
    const shown = show().filter((o) => o && !o.visible);
    hidden.forEach((o) => { o.visible = false; });
    shown.forEach((o) => { o.visible = true; });
    board.visible = false;
    // 霧は外さず、届かない遠さにする。外すと、ほとんどの素材で別のシェーダーが要り、作るあいだ 10 秒ほど固まっていた
    if (fog) scene.fog = new THREE.Fog(fog.color, 1e6, 2e6);
    // VR の最中でも、地図のカメラで描く（xr が有効なあいだは、描くカメラが VR のカメラに置き換わる）
    xr.enabled = false;
    try {
      const maps = { hill: shoot(HILL), shore: shoot(SHORE) };
      drawFrame(maps);
    } finally {
      xr.enabled = xrWas;
      renderer.setRenderTarget(target);
      scene.fog = fog;
      board.visible = true;
      hidden.forEach((o) => { o.visible = true; });
      shown.forEach((o) => { o.visible = false; });
    }
  }

  let clock = 0;
  let drawn = 0;
  const WHEN = [3, 25];    // 読み込みが済んでから何秒で描くか（2 回目は遅れて読み込まれる物のため）
  return {
    board,
    render,
    get drawn() { return drawn; },
    /**
     * 毎フレーム
     * @param {number} dt
     * @param {{ ready: boolean, day: boolean }} state ready：女の子などの読み込みが済んだ
     */
    update(dt, { ready, day }) {
      if (!ready || drawn >= WHEN.length) return;
      clock += dt;
      if (day && clock >= WHEN[drawn]) {
        render();
        drawn++;
        if (drawn < WHEN.length && clock >= WHEN[drawn]) drawn = WHEN.length;   // 遅れて昼になったときは 1 回で足りる
      }
    },
  };
}
