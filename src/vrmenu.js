import * as THREE from 'three';
import * as mixer from './mixer.js';
import { comfort, saveComfort } from './comfort.js';
import { drawMap, pickMap, PLACES } from './map.js';
import { roundRect, UI, uiFont } from './uitheme.js';

/**
 * VR の中のメニュー（売り物の水準 B3）。
 *
 * VR に入ると開始画面（DOM）は見えないので、音量や時間帯を変えるには、いちど VR を出るしかなかった。
 * 左手の Y ボタンで、目の前に板を出す。右手のレーザーで項目を指してトリガーで選ぶ（会話の札と同じ）。
 *
 *   あそびへ行く … 遊びの一覧。選ぶと、その遊びの前へ飛ぶ（乗り物に乗っていれば降りてから）
 *   マップ     … 丘の地図（map.js）。場所の札か地面を指してトリガーで、そこへ移る
 *   音        … BGM・声・効果音・環境音の音量（「－」「＋」）と、全部の音を消す。このブラウザに覚える（PC でも効く）
 *                開始画面の「声を出す」を外していると、声の音量は「切」。「＋」で戻る
 *   設定       … 時間帯・旋回・視野しぼり・座って遊ぶ・コースター
 *   操作のしかた … VR の操作の一覧
 *   VR をやめる … 確かめてから、VR を終える
 *   閉じる      … 板を消す（Y ボタンでも）
 *
 * 押せる所は、描くときに zones に入れる。選ぶ・指している所を明るくするのは、どのページもこれで決める。
 *
 * 乗り物に乗っているあいだに開いた板は、体（リグ）に付けて一緒に動かす。車体に隠れず、レーザーも車体より先に当たる。
 */

const LEVELS_KEY = 'vrsample.levels';
const SILENT_KEY = 'vrsample.silent';
const VOICE_OFF_KEY = 'vrsample.voiceOff';
const W = 512;
const H = 848;
const ROW0 = 76;
/** 下の「戻る」「閉じる」の高さ */
const FOOT = 72;

const HELP = [
  '歩く：左スティック　向き：右スティック',
  'つかむ・投げる・選ぶ：トリガー',
  '乗る：乗り物にトリガー',
  '降りる：左グリップを 0.5 秒',
  '乗り物で目線を合わせ直す：左スティック押し込み',
  'このメニュー：左手の Y',
  '別の遊びへ：このメニューの「あそびへ行く」',
];

/** 「あそびへ行く」の一覧（2 列）。地図の行き先のうち、遊びでないもの（play: false）を除く */
const PLAYS = PLACES.filter((p) => p.play !== false);
const PLAY_COLS = 2;
const PLAY_ROW_H = Math.floor((H - ROW0 - FOOT) / Math.ceil(PLAYS.length / PLAY_COLS));
const PLAY_COL_W = (W - 36) / PLAY_COLS;

/** 覚えている音量（0〜1）。覚えていない種類は既定（前の版で覚えた BGM と声は、そのまま使う） */
export function loadLevels() {
  const levels = { music: 1, voice: 1, sfx: 1, ambience: 1 };
  try {
    const v = JSON.parse(localStorage.getItem(LEVELS_KEY) ?? 'null');
    for (const name of Object.keys(levels)) if (Number.isFinite(v?.[name])) levels[name] = Math.min(1, Math.max(0, v[name]));
  } catch { /* 覚えていない */ }
  return levels;
}

/**
 * @param {object} options
 * @param {THREE.WebGLRenderer} options.renderer
 * @param {THREE.Camera} options.camera
 * @param {object[]} options.interactables レーザーで指せる物の表（開いているあいだだけ板を入れる）
 * @param {() => string} options.theme いまの時間帯
 * @param {() => string} options.cycleTheme 時間帯を次へ。替えた先を返す
 * @param {() => (THREE.Object3D | null)} options.carrier 乗り物に乗っているあいだ、板を付けて一緒に動かす物（体のリグ）。歩いているときは null
 */
export function createVrMenu({ renderer, camera, interactables, theme, cycleTheme, setSeated = null, map = null, carrier = () => null }) {
  const levels = loadLevels();
  const apply = () => {
    for (const [name, level] of Object.entries(levels)) mixer.setBusLevel(name, name === 'voice' && !voiceOn ? 0 : level);
  };
  // 女の子の声を出すか。?voice=off は、覚えた設定より先に使う（覚え直しはしない）
  let voiceOn = true;
  try { voiceOn = localStorage.getItem(VOICE_OFF_KEY) !== '1'; } catch { /* 覚えていない */ }
  if (new URLSearchParams(window.location.search).get('voice') === 'off') voiceOn = false;
  let onVoiceChange = null;
  /** 女の子の声を出す・止める。このブラウザに覚える */
  function setVoiceOn(on) {
    voiceOn = on;
    apply();
    if (!on) { try { window.speechSynthesis?.cancel(); } catch { /* 止まっている */ } }
    try { localStorage.setItem(VOICE_OFF_KEY, on ? '0' : '1'); } catch { /* 覚えられなくてもよい */ }
    onVoiceChange?.(on);
  }
  apply();
  const save = () => { try { localStorage.setItem(LEVELS_KEY, JSON.stringify(levels)); } catch { /* 覚えられなくてもよい */ } };

  // 全部の音を消す。?sound=off・?sound=on は、覚えた設定より先に使う（覚え直しはしない）
  const asked = new URLSearchParams(window.location.search).get('sound');
  let remembered = false;
  try { remembered = localStorage.getItem(SILENT_KEY) === '1'; } catch { /* 覚えていない */ }
  mixer.setSilent(asked ? asked === 'off' : remembered);
  /** 全部の音を消す・戻す。このブラウザに覚える */
  function setSilent(on) {
    mixer.setSilent(on);
    try { localStorage.setItem(SILENT_KEY, on ? '1' : '0'); } catch { /* 覚えられなくてもよい */ }
  }

  /** 音量を変えて覚える（10% きざみ）。開始画面の設定（settings.js）からも使う */
  function setLevel(name, level) {
    levels[name] = Math.round(Math.min(1, Math.max(0, level)) * 10) / 10;
    apply();
    save();
  }

  const canvas = document.createElement('canvas');
  // 地図の小さな字も読めるように、板の絵は 2 倍の細かさで描く（座標は W × H のまま）
  const RES = 2;
  canvas.width = W * RES;
  canvas.height = H * RES;
  const ctx = canvas.getContext('2d');
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  const panel = new THREE.Mesh(
    new THREE.PlaneGeometry(0.4, 0.4 * H / W),
    new THREE.MeshBasicMaterial({ map: texture, transparent: true, toneMapped: false, depthTest: false }),
  );
  panel.name = 'vrMenu';
  panel.visible = false;
  panel.renderOrder = 6;
  panel.userData.interactive = true;
  panel.userData.seatedSelect = true;   // 乗り物に乗っているあいだも指して選べる
  panel.userData.onTop = true;          // 手前に物（ハンドルや車体）があっても、先に当てる（controllers.js の pick）
  panel.userData.onSelectHit = (hit) => Boolean(hit?.uv && press(hit.uv));
  // 指している所を明るくする（コントローラーごとに覚え、変わったときだけ描き直す）
  const hovers = new Map();
  const isHover = (key) => [...hovers.values()].includes(key);
  panel.userData.onHover = (hit, controller) => {
    const key = (hit?.uv && zoneAt(hit.uv)?.key) ?? null;
    if ((hovers.get(controller) ?? null) === key) return;
    hovers.set(controller, key);
    draw();
  };
  panel.userData.onHoverEnd = (controller) => { if (hovers.delete(controller) && panel.visible) draw(); };

  let page = 'main';
  const THEME_NAME = { day: '昼', sunset: '夕方', night: '夜' };
  const go = (next) => () => { page = next; mapMsg = ''; };
  const flip = (key, a, b) => () => { comfort[key] = comfort[key] === a ? b : a; saveComfort(); };
  const percent = (v) => `${Math.round(v * 100)}%`;
  /** 行を並べるページの中身。value は右に出す今の値、step は「－」「＋」で変える音量 */
  const ROWS = {
    main: () => [
      ...(map ? [{ label: 'あそびへ行く', value: '›', act: go('plays') }, { label: 'マップ', value: '›', act: go('map') }] : []),
      { label: '音', value: mixer.isSilent() ? '消しています　›' : '›', act: go('sound') },
      { label: '設定', value: '›', act: go('options') },
      { label: '操作のしかた', value: '›', act: go('help') },
      { label: 'VR をやめる', value: '›', act: go('quit'), warn: true },
      { label: '閉じる', act: () => close() },
    ],
    sound: () => [
      { label: 'BGM', value: percent(levels.music), step: 'music' },
      { label: '声', value: voiceOn ? percent(levels.voice) : '切', step: 'voice' },
      { label: '効果音', value: percent(levels.sfx), step: 'sfx' },
      { label: '環境音', value: percent(levels.ambience), step: 'ambience' },
      { label: 'すべての音を消す', value: mixer.isSilent() ? '入' : '切', act: () => setSilent(!mixer.isSilent()) },
    ],
    options: () => [
      { label: '時間帯', value: THEME_NAME[theme()] ?? theme(), act: () => cycleTheme() },
      { label: '旋回', value: comfort.turn === 'smooth' ? 'なめらか' : '30° ずつ', act: flip('turn', 'smooth', 'snap') },
      { label: '視野しぼり（酔い止め）', value: comfort.vignette ? '入' : '切', act: flip('vignette', true, false) },
      { label: '座って遊ぶ', value: comfort.seated ? `入（+${Math.round(comfort.heightOffset * 100)}cm）` : '切', act: () => setSeated?.(!comfort.seated) },
      { label: 'コースター', value: comfort.coaster === 'full' ? '宙返りあり' : 'やさしい', act: flip('coaster', 'full', 'gentle') },
    ],
    quit: () => [
      { label: 'VR をやめる', act: () => { close(); renderer.xr.getSession()?.end(); }, warn: true },
      { label: 'やめない（戻る）', act: go('main') },
    ],
  };
  const TITLE = { main: 'メニュー', sound: '音', options: '設定', quit: 'VR をやめますか？', help: '操作のしかた', map: 'マップ', plays: 'あそびへ行く' };

  /** いまのページで押せる所 [{ key, x, y, w, h, act }]（板の上の W × H の座標）。draw で作り直す */
  let zones = [];
  /** 地図のページ：地図の描いた範囲（板の上の W × H の座標）と、移れなかったときの一言 */
  let mapLayout = null;
  let mapMsg = '';
  /** 押せる箱を 1 つ描いて、zones に入れる */
  function box(key, x, y, w, h, act, { fill = UI.row, hover = UI.rowHover } = {}) {
    zones.push({ key, x, y, w, h, act });
    const on = isHover(key);
    ctx.fillStyle = on ? hover : fill;
    roundRect(ctx, x, y, w, h, 12);
    ctx.fill();
    if (!on) return;
    ctx.strokeStyle = UI.accent;
    ctx.lineWidth = 3;
    ctx.stroke();
  }
  function text(s, x, y, { px = 26, bold = false, color = UI.text, align = 'left', max } = {}) {
    ctx.fillStyle = color;
    ctx.font = uiFont(px, bold);
    ctx.textAlign = align;
    ctx.fillText(s, x, y, max);
  }
  /** 見出しの右の一言（移れなかったわけがあれば、それを） */
  const drawNote = (s) => text(mapMsg || s, W - 24, 40, { px: 20, color: mapMsg ? UI.warn : UI.sub, align: 'right' });
  /** 板の下の「戻る」「閉じる」 */
  function drawFoot() {
    const w = (W - 36) / 2;
    const y = H - FOOT + 4;
    for (const [i, [label, act]] of [['戻る', go('main')], ['閉じる', () => close()]].entries()) {
      const x = 18 + i * w;
      box(`foot:${i}`, x + 4, y, w - 8, FOOT - 18, act);
      text(label, x + w / 2, y + (FOOT - 18) / 2, { align: 'center' });
    }
  }
  function drawRows() {
    const list = ROWS[page]();
    const rowH = Math.min(104, (H - ROW0 - (page === 'main' ? 16 : FOOT + 40)) / list.length);
    list.forEach((row, i) => {
      const y = ROW0 + i * rowH;
      const h = rowH - 10;
      const mid = y + h / 2;
      if (row.step) {
        ctx.fillStyle = UI.row;
        roundRect(ctx, 18, y, W - 36, h, 12);
        ctx.fill();
        for (const [sign, x] of [['－', W - 258], ['＋', W - 106]]) {
          box(`${row.step}${sign}`, x, y + 8, 78, h - 16, () => step(row.step, sign === '＋' ? 0.1 : -0.1), { fill: UI.choice, hover: UI.choiceHover });
          text(sign, x + 39, mid, { px: 34, bold: true, align: 'center' });
        }
        text(row.value, W - 143, mid, { align: 'center' });
      } else {
        box(`row:${i}`, 18, y, W - 36, h, row.act);
        if (row.value) text(row.value, W - 38, mid, { color: UI.accent, align: 'right' });
      }
      text(row.label, 38, mid, { px: 28, color: row.warn ? UI.danger : UI.text });
    });
    if (page === 'options') text('コースターは、ページを読み込み直すと変わります', 28, H - FOOT - 18, { px: 20, color: UI.sub });
    if (page !== 'main') drawFoot();
  }
  function draw() {
    zones = [];
    ctx.setTransform(RES, 0, 0, RES, 0, 0);
    ctx.clearRect(0, 0, W, H);
    ctx.fillStyle = UI.panel;
    roundRect(ctx, 0, 0, W, H, 28);
    ctx.fill();
    ctx.strokeStyle = UI.line;
    ctx.lineWidth = 3;
    ctx.stroke();
    ctx.textBaseline = 'middle';
    text(TITLE[page], 28, 40, { px: 30, bold: true, color: UI.head });
    if (page === 'map') {
      drawNote('札か地面を指してトリガー');
      const place = [...hovers.values()].find((k) => k?.startsWith('place:'))?.slice(6);
      mapLayout = drawMap(ctx, map.image.canvas, 12, 66, W - 24, H - 66 - FOOT - 4, { ...map.marks(), scale: 1.2, hover: place });
      ctx.textBaseline = 'middle';
      drawFoot();
    } else if (page === 'plays') {
      drawNote('選ぶと、その場所へ飛びます');
      PLAYS.forEach((place, i) => {
        const x = 18 + (i % PLAY_COLS) * PLAY_COL_W;
        const y = ROW0 + Math.floor(i / PLAY_COLS) * PLAY_ROW_H;
        box(`play:${place.key}`, x + 4, y, PLAY_COL_W - 8, PLAY_ROW_H - 8, () => travel({ place }));
        text(place.play ?? place.label, x + PLAY_COL_W / 2, y + (PLAY_ROW_H - 8) / 2, { px: 24, align: 'center', max: PLAY_COL_W - 24 });
      });
      drawFoot();
    } else if (page === 'help') {
      HELP.forEach((line, i) => text(line, 28, ROW0 + 30 + i * 60, { px: 24, max: W - 56 }));
      drawFoot();
    } else drawRows();
    texture.needsUpdate = true;
  }

  function step(name, delta) {
    if (name === 'voice' && !voiceOn) {
      // 開始画面で声を切ってあった：＋で元の音量に戻す（0% なら 10% に）
      if (delta < 0) return;
      setVoiceOn(true);
      if (levels.voice === 0) setLevel('voice', delta);
    } else setLevel(name, levels[name] + delta);
  }
  function travel(hit) {
    const result = map.onPick(hit);
    if (typeof result === 'string') mapMsg = result;
    else if (result) close();
  }
  /** 板の上の uv（0〜1）にある、押せる所。無ければ null */
  function zoneAt(uv) {
    const px = uv.x * W;
    const py = (1 - uv.y) * H;
    const zone = zones.find((z) => px >= z.x && px <= z.x + z.w && py >= z.y && py <= z.y + z.h);
    if (zone || page !== 'map' || !mapLayout) return zone ?? null;
    const hit = pickMap(mapLayout, (px - mapLayout.ox) / mapLayout.mw, (py - mapLayout.oy) / mapLayout.mh);
    return hit && { key: hit.place ? `place:${hit.place.key}` : 'ground', act: () => travel(hit) };
  }
  /** 板の上の uv（0〜1）で選んだ。押せる所だったら true */
  function press(uv) {
    const zone = panel.visible ? zoneAt(uv) : null;
    if (!zone) return false;
    zone.act();
    hovers.clear();   // ページが替わると、同じ所に別の行がくる（次のコマで、指している所を見直す）
    if (panel.visible) draw();
    return true;
  }

  const eye = new THREE.Vector3();
  const dir = new THREE.Vector3();
  let home = null;      // 板のふだんの親（シーン）
  let carried = null;   // 乗り物に乗っているあいだの親（体のリグ）
  function open() {
    home ??= panel.parent;
    if (carried) home.add(panel);
    carried = null;
    panel.scale.setScalar(1);
    camera.getWorldPosition(eye);
    camera.getWorldDirection(dir);
    dir.y = 0;
    if (dir.lengthSq() < 1e-6) dir.set(0, 0, -1);
    dir.normalize();
    // 目の前 55cm、少し下。顔のほうへ向ける
    panel.position.set(eye.x + dir.x * 0.55, eye.y - 0.12, eye.z + dir.z * 0.55);
    panel.lookAt(eye.x, eye.y - 0.05, eye.z);
    carried = carrier();
    if (carried) { carried.updateWorldMatrix(true, false); carried.attach(panel); }
    page = 'main';
    hovers.clear();
    draw();
    panel.visible = true;
    if (!interactables.includes(panel)) interactables.push(panel);
  }
  function close() {
    panel.visible = false;
    const at = interactables.indexOf(panel);
    if (at >= 0) interactables.splice(at, 1);
  }

  let yWas = false;
  let redrawIn = 0;
  return {
    panel,
    get open() { return panel.visible; },
    toggle() { if (panel.visible) close(); else open(); },
    press,
    levels,
    setLevel,
    get silent() { return mixer.isSilent(); },
    setSilent,
    get voiceOn() { return voiceOn; },
    setVoiceOn,
    /** 声の入・切が変わったら呼ぶ（開始画面のチェックを合わせる） */
    set onVoiceChange(fn) { onVoiceChange = fn; },
    /** 毎フレーム：左手の Y ボタンで開け閉め。VR を出たら閉じる。地図のページは自分と女の子の印を描き直す */
    update(dt = 0) {
      // 開いたまま乗った・降りた：板が置き去りになるので閉じる
      if (panel.visible && carrier() !== carried) close();
      if (panel.visible && page === 'map') {
        redrawIn -= dt;
        if (redrawIn <= 0) { redrawIn = 0.25; draw(); }
      }
      const session = renderer.xr.isPresenting ? renderer.xr.getSession() : null;
      if (!session) { if (panel.visible) close(); yWas = false; return; }
      let y = false;
      [...session.inputSources].forEach((source, index) => {
        const hand = source.handedness === 'left' || source.handedness === 'right' ? source.handedness : index === 0 ? 'left' : 'right';
        if (hand === 'left' && source.gamepad?.buttons[5]?.pressed) y = true;
      });
      if (y && !yWas) { if (panel.visible) close(); else open(); }
      yWas = y;
    },
  };
}
