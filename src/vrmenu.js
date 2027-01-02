import * as THREE from 'three';
import * as mixer from './mixer.js';
import { comfort, saveComfort } from './comfort.js';
import { drawMap, pickMap, PLACES } from './map.js';

/**
 * VR の中のメニュー（売り物の水準 B3）。
 *
 * VR に入ると開始画面（DOM）は見えないので、音量や時間帯を変えるには、いちど VR を出るしかなかった。
 * 左手の Y ボタンで、目の前に板を出す。右手のレーザーで項目を指してトリガーで選ぶ（会話の札と同じ）。
 *
 *   BGM・声・効果音・環境音の音量 … 板の左の「－」・右の「＋」。このブラウザに覚える（PC でも効く）
 *                      開始画面の「声を出す」を外していると、声の音量は「切」。「＋」で戻る
 *   すべての音を消す   … 4 つの音量はそのままで、全部を消す・戻す
 *   時間帯           … 昼 → 夕方 → 夜
 *   あそびへ行く       … 遊びの一覧。選ぶと、その遊びの前へ飛ぶ（乗り物に乗っていれば降りてから）
 *   マップ           … 丘の地図（map.js）。場所の札か地面を指してトリガーで、そこへ移る
 *   操作のしかた      … VR の操作の一覧に切り替える（もう一度選ぶと戻る）
 *   VR をやめる       … VR を終える
 *   閉じる           … 板を消す（Y ボタンでも）
 *
 * 乗り物に乗っているあいだに開いた板は、体（リグ）に付けて一緒に動かす。車体に隠れず、レーザーも車体より先に当たる。
 */

const LEVELS_KEY = 'vrsample.levels';
const SILENT_KEY = 'vrsample.silent';
const VOICE_OFF_KEY = 'vrsample.voiceOff';
const W = 512;
const H = 848;
const ROW0 = 70;
const ROW_H = 46;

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
const PLAY_ROW_H = Math.floor((H - ROW0 - 70) / Math.ceil(PLAYS.length / PLAY_COLS));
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
  panel.userData.onSelectHit = (hit) => { if (hit?.uv) press(hit.uv); };

  let page = 'main';
  const THEME_NAME = { day: '昼', sunset: '夕方', night: '夜' };
  const rows = () => [
    ...(map ? [{ label: 'あそびへ行く', value: '▶', act: () => { page = 'plays'; mapMsg = ''; } }] : []),
    { label: 'BGM の音量', value: `${Math.round(levels.music * 100)}%`, step: 'music' },
    { label: '声の音量', value: voiceOn ? `${Math.round(levels.voice * 100)}%` : '切', step: 'voice' },
    { label: '効果音の音量', value: `${Math.round(levels.sfx * 100)}%`, step: 'sfx' },
    { label: '環境音の音量', value: `${Math.round(levels.ambience * 100)}%`, step: 'ambience' },
    { label: 'すべての音を消す', value: mixer.isSilent() ? '入' : '切', act: () => setSilent(!mixer.isSilent()) },
    { label: '時間帯', value: THEME_NAME[theme()] ?? theme(), act: () => cycleTheme() },
    { label: '旋回', value: comfort.turn === 'smooth' ? 'なめらか' : '30° ずつ', act: () => { comfort.turn = comfort.turn === 'smooth' ? 'snap' : 'smooth'; saveComfort(); } },
    { label: '視野しぼり（酔い止め）', value: comfort.vignette ? '入' : '切', act: () => { comfort.vignette = !comfort.vignette; saveComfort(); } },
    { label: '座って遊ぶ', value: comfort.seated ? `入（+${Math.round(comfort.heightOffset * 100)}cm）` : '切', act: () => setSeated?.(!comfort.seated) },
    { label: 'コースター', value: comfort.coaster === 'full' ? '宙返りあり*' : 'やさしい*', act: () => { comfort.coaster = comfort.coaster === 'full' ? 'gentle' : 'full'; saveComfort(); } },
    ...(map ? [{ label: 'マップ（行きたい所へ）', act: () => { page = 'map'; mapMsg = ''; } }] : []),
    { label: '操作のしかた', act: () => { page = 'help'; } },
    { label: 'VR をやめる', act: () => { close(); renderer.xr.getSession()?.end(); }, warn: true },
    { label: '閉じる', act: () => close() },
  ];

  /** 地図のページ：地図の描いた範囲（板の上の W × H の座標）と、移れなかったときの一言 */
  let mapLayout = null;
  let mapMsg = '';
  const MAP_FOOT = 64;
  const TITLE = { main: 'メニュー', help: '操作のしかた', map: 'マップ', plays: 'あそびへ行く' };
  /** 見出しの右の一言（移れなかったわけがあれば、それを） */
  function drawNote(text) {
    ctx.fillStyle = mapMsg ? '#ffcf8a' : '#8fa3cc';
    ctx.font = '18px system-ui, sans-serif';
    ctx.textAlign = 'right';
    ctx.fillText(mapMsg || text, W - 24, 40);
  }
  /** 板の下の「戻る」「閉じる」 */
  function drawFoot() {
    const y = H - MAP_FOOT + 4;
    for (const [i, label] of ['戻る', '閉じる'].entries()) {
      const x = 18 + i * (W - 36) / 2;
      ctx.fillStyle = 'rgba(255, 255, 255, 0.08)';
      roundRect(x + 4, y, (W - 36) / 2 - 8, MAP_FOOT - 16, 12);
      ctx.fill();
      ctx.fillStyle = '#e8ecf8';
      ctx.font = '26px system-ui, sans-serif';
      ctx.textAlign = 'center';
      ctx.fillText(label, x + (W - 36) / 4, y + (MAP_FOOT - 16) / 2);
    }
  }
  function draw() {
    ctx.setTransform(RES, 0, 0, RES, 0, 0);
    ctx.clearRect(0, 0, W, H);
    ctx.fillStyle = 'rgba(10, 16, 34, 0.92)';
    roundRect(0, 0, W, H, 28);
    ctx.fill();
    ctx.strokeStyle = 'rgba(143, 220, 255, 0.6)';
    ctx.lineWidth = 3;
    ctx.stroke();
    ctx.fillStyle = '#bfe8ff';
    ctx.font = 'bold 30px system-ui, sans-serif';
    ctx.textBaseline = 'middle';
    ctx.textAlign = 'left';
    ctx.fillText(TITLE[page], 28, 38);
    if (page === 'map') {
      drawNote('札か地面を指してトリガー');
      mapLayout = drawMap(ctx, map.image.canvas, 12, 62, W - 24, H - 62 - MAP_FOOT - 6, { ...map.marks(), scale: 1.05 });
      drawFoot();
    } else if (page === 'plays') {
      drawNote('選ぶと、その場所へ飛びます');
      PLAYS.forEach((place, i) => {
        const x = 18 + (i % PLAY_COLS) * PLAY_COL_W;
        const y = ROW0 + Math.floor(i / PLAY_COLS) * PLAY_ROW_H;
        ctx.fillStyle = 'rgba(95, 200, 255, 0.14)';
        roundRect(x + 4, y, PLAY_COL_W - 8, PLAY_ROW_H - 8, 12);
        ctx.fill();
        ctx.fillStyle = '#e8ecf8';
        ctx.font = '24px system-ui, sans-serif';
        ctx.textAlign = 'center';
        ctx.fillText(place.play ?? place.label, x + PLAY_COL_W / 2, y + (PLAY_ROW_H - 8) / 2, PLAY_COL_W - 24);
      });
      drawFoot();
    } else if (page === 'help') {
      ctx.fillStyle = '#e8ecf8';
      ctx.font = '24px system-ui, sans-serif';
      HELP.forEach((line, i) => ctx.fillText(line, 28, ROW0 + 22 + i * 52, W - 56));
      ctx.fillStyle = '#8fa3cc';
      ctx.font = '20px system-ui, sans-serif';
      ctx.fillText('（どこかを選ぶと戻る）', 28, H - 28);
    } else {
      ctx.fillStyle = '#8fa3cc';
      ctx.font = '18px system-ui, sans-serif';
      ctx.textAlign = 'left';
      ctx.fillText('* コースターは、ページを読み込み直すと変わります', 28, H - 22);
      rows().forEach((row, i) => {
        const y = ROW0 + i * ROW_H;
        ctx.fillStyle = 'rgba(255, 255, 255, 0.06)';
        roundRect(18, y, W - 36, ROW_H - 8, 12);
        ctx.fill();
        ctx.fillStyle = row.warn ? '#ffb0a8' : '#e8ecf8';
        ctx.font = '26px system-ui, sans-serif';
        ctx.textAlign = 'left';
        ctx.fillText(row.label, 36, y + (ROW_H - 8) / 2);
        if (row.step) {
          ctx.textAlign = 'center';
          ctx.fillStyle = '#5fc8ff';
          ctx.font = 'bold 30px system-ui, sans-serif';
          ctx.fillText('－', W - 200, y + (ROW_H - 8) / 2);
          ctx.fillText('＋', W - 60, y + (ROW_H - 8) / 2);
          ctx.fillStyle = '#e8ecf8';
          ctx.font = '24px system-ui, sans-serif';
          ctx.fillText(row.value, W - 130, y + (ROW_H - 8) / 2);
        } else if (row.value) {
          ctx.textAlign = 'right';
          ctx.fillStyle = '#5fc8ff';
          ctx.fillText(row.value, W - 40, y + (ROW_H - 8) / 2);
        }
      });
    }
    texture.needsUpdate = true;
  }
  function roundRect(x, y, w, h, r) {
    ctx.beginPath();
    ctx.moveTo(x + r, y);
    ctx.arcTo(x + w, y, x + w, y + h, r);
    ctx.arcTo(x + w, y + h, x, y + h, r);
    ctx.arcTo(x, y + h, x, y, r);
    ctx.arcTo(x, y, x + w, y, r);
    ctx.closePath();
  }

  /** 「あそびへ行く」の一覧で、板の上の点がどの遊びか。pickMap と同じ形（{ place }）。無ければ null */
  function pickPlay(px, py) {
    const col = Math.floor((px - 18) / PLAY_COL_W);
    const row = Math.floor((py - ROW0) / PLAY_ROW_H);
    if (col < 0 || col >= PLAY_COLS || row < 0) return null;
    const place = PLAYS[row * PLAY_COLS + col];
    return place ? { place } : null;
  }

  /** 板の上の uv（0〜1）で選んだ */
  function press(uv) {
    if (!panel.visible) return;
    if (page === 'help') { page = 'main'; draw(); return; }
    const px = uv.x * W;
    const py = (1 - uv.y) * H;
    if (page === 'map' || page === 'plays') {
      if (py > H - MAP_FOOT) {
        if (px < W / 2) page = 'main';
        else { close(); return; }
      } else {
        const hit = page === 'plays' ? pickPlay(px, py)
          : mapLayout && pickMap(mapLayout, (px - mapLayout.ox) / mapLayout.mw, (py - mapLayout.oy) / mapLayout.mh);
        if (!hit) return;
        const result = map.onPick(hit);
        if (typeof result === 'string') mapMsg = result;
        else if (result) { close(); return; }
      }
      draw();
      return;
    }
    const i = Math.floor((py - ROW0) / ROW_H);
    const row = rows()[i];
    if (!row) return;
    if (row.step) {
      // 左半分（－の側）で下げる、右の端（＋）で上げる。10% きざみ
      const delta = px > W - 95 ? 0.1 : px > W - 235 && px < W - 165 ? -0.1 : 0;
      if (!delta) return;
      if (row.step === 'voice' && !voiceOn) {
        // 開始画面で声を切ってあった：＋で元の音量に戻す（0% なら 10% に）
        if (delta < 0) return;
        setVoiceOn(true);
        if (levels.voice === 0) setLevel('voice', delta);
      } else setLevel(row.step, levels[row.step] + delta);
    } else {
      row.act?.();
    }
    if (panel.visible) draw();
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
