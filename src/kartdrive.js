import * as THREE from 'three';
import { KART } from './kart.js';
import { KART_TRACK } from './karttrack.js';
import { BIKE } from './bike.js';
import { BIKE_TRACK } from './biketrack.js';
import { createWheelInput, FULL_DEGREES } from './wheel.js';
import { createWheelFFB } from './wheelffb.js';
import { BRIDGE_ZIP, createFfbBridge } from './ffbbridge.js';
import { createEngineSound, createSignalSound, createTireSound } from './audio.js';
import { createRoadSound } from './roadsound.js';
import { ROOM, ANNEX } from './room.js';

/**
 * プレイヤーがカート（またはポケバイ）に乗って運転する。乗り物は近いほうに乗る。
 * 乗り物はどれも同じ窓口（group / body / state / steering / place / update / eye / side / speed）。
 *
 * 乗る：カートに向けてトリガー（VR）、カートをクリックか近くで E（PC）
 * 降りる：グリップを 0.5 秒握る（VR）、E（PC）
 *
 * 操作（どれでもよい。いちばん大きく入っているものを使う）
 *   VR       … 両手でハンドルを握る形にして、左右の手の傾きがハンドルの角度。
 *               右トリガーでアクセル、左トリガーでブレーキ（止まっていればバック）。
 *               ハンドルから手を離していれば、左スティックの左右でも曲がれる
 *   PC       … W / ↑ アクセル、S / ↓ ブレーキ、A D / ← → ハンドル、C で視点（運転席 / 後ろ）
 *   ハンコン  … ハンドルとペダル（wheel.js）。VR の中でも使える。FFB は wheelffb.js
 *   ゲームパッド … 左スティック、RT / LT
 *
 * VR では、乗った瞬間の頭の位置を覚えておき、それが運転席の目の位置に来るように
 * プレイヤーのリグを置く。そのあとの頭の動き（のぞき込むなど）はそのまま効く。
 */
export function createKartDrive({ renderer, camera, player, desktop, world, kart, bike = null, others = [], analogSteer = () => null, menuOpen = () => false }) {
  const vehicles = [kart, bike, ...others].filter(Boolean);
  /** いま乗っている（最後に乗った）乗り物 */
  let vehicle = kart;
  const SEESAW_SPEC = { spec: { maxSpeed: 1 }, track: { width: 1e6 } };
  const GT3_SPEC = { spec: { maxSpeed: 75 }, track: { width: 12 } };
  const specOf = (v) => (v.kind === 'bike' ? { spec: BIKE, track: BIKE_TRACK } : v.kind === 'gt3' ? GT3_SPEC : v.silent ? SEESAW_SPEC : { spec: KART, track: KART_TRACK });
  // シフト（GT3）：押した回数をためて、次のフレームで車に渡す（+1 上げる / -1 下げる）
  let shiftQueue = 0;
  /**
   * シフトの合図は、前の合図から SHIFT_QUIET 秒あいだが空いたときだけ数える（同じ向き。間に来た合図も「前の合図」にする）。
   * ハンコンは Gamepad API・WebHID・デバイスブリッジの複数の口から同じパドルが見えることがあり、1 回押すと合図が
   * 少しずつずれて何本も届いたり、パドルの接点がばたついたりして、1 フレームに 1 段ずつ上がって 6 速まで入っていた
   */
  const SHIFT_QUIET = 0.2;
  const lastShiftAt = { 1: -Infinity, [-1]: -Infinity };
  function requestShift(dir) {
    const now = performance.now() / 1000;
    const quiet = now - lastShiftAt[dir] > SHIFT_QUIET;
    lastShiftAt[dir] = now;
    if (quiet) shiftQueue += dir;
  }
  let autoToggle = false;        // AT / MT の切り替えを押した（次のフレームで GT3 へ）
  let xrStickRight = false;
  const padShift = { up: false, down: false };
  const xrShift = { up: false, down: false };
  // デバイスブリッジ（vrgame2 の ffb-bridge）。入力の中継と FFB の両方に使う
  const bridge = createFfbBridge();
  const wheel = createWheelInput({ bridge });
  const ffb = createWheelFFB({ bridge });
  const engine = createEngineSound();
  const tires = createTireSound();
  const road = createRoadSound();
  const signal = createSignalSound();
  const keys = new Set();
  let driving = false;
  let view = 'first';           // PC の視点：運転席 / 後ろから
  let grip = 0;                 // VR でグリップを握っている時間（降りる）
  const headLocal = new THREE.Vector3();
  let rigYawOffset = 0;
  let stickClick = false;
  const tmp = new THREE.Vector3();
  const tmp2 = new THREE.Vector3();
  const eye = new THREE.Vector3();
  const seatQ = new THREE.Quaternion();
  const turnQ = new THREE.Quaternion();
  const pitchQ = new THREE.Quaternion();
  const UP = new THREE.Vector3(0, 1, 0);
  const RIGHT = new THREE.Vector3(1, 0, 0);
  const wheelCenter = new THREE.Vector3();
  let lastInput = { steer: 0, throttle: 0, brake: 0, kind: 'none', angle: 0 };
  let wasOnCurb = false;

  // --- 乗る / 降りる ---------------------------------------------------------

  /** 近く（2.2m 以内）にある乗り物。無ければ null */
  /** 家のどの部屋か（1 本の部屋、2 ビリヤードの部屋、0 家の外。壁や出入り口の中も 0） */
  const roomOf = (p) => {
    if (p.x > ROOM.minX && p.x < ROOM.maxX && p.z > ROOM.minZ && p.z < ROOM.maxZ) return 1;
    if (p.x > ANNEX.minX && p.x < ANNEX.maxX && p.z > ANNEX.minZ && p.z < ANNEX.maxZ) return 2;
    return 0;
  };
  function nearestVehicle() {
    camera.getWorldPosition(tmp);
    const here = roomOf(tmp);
    let best = null;
    let bestD = 2.2;
    for (const v of vehicles) {
      // 乗り口が目の位置と離れている乗り物（桟橋の横のクルーザー）は、乗り口の近さで見る
      if (v.enterPoint) v.enterPoint(tmp, tmp2); else v.eye(tmp2);
      // 壁の向こうの席は選ばない（ビリヤードの部屋の西の端から、本の部屋の東の壁ぎわのソファーに「座る」が出ていた）
      if (roomOf(tmp2) !== here) continue;
      const d = Math.hypot(tmp.x - tmp2.x, tmp.z - tmp2.z);
      if (d < bestD) { bestD = d; best = v; }
    }
    return best;
  }

  function enter(target = null) {
    if (driving) return;
    vehicle = target ?? nearestVehicle() ?? kart;
    driving = true;
    player.releaseHeld();
    desktop.dropAll();
    player.setDriving(true);
    desktop.setDriving(true);
    if (!vehicle.silent) engine.start(vehicle.engine ?? vehicle.kind ?? 'kart');   // シーソーなど、エンジンの無い乗り物は鳴らさない
    if (!vehicle.silent) road.start(vehicle.engine ?? vehicle.kind ?? 'kart');
    if (vehicle.squeal) tires.start();
    if (renderer.xr.isPresenting) calibrateHead();
    world.onKartEnter?.(vehicle);
    // ハンコンをつなぎ直す。車（ハンドルで運転する乗り物）は、開いていても一度閉じてから開き直す
    // （開いたままでも入力や FFB が届かなくなっていることがあるため）。ほかの乗り物は、切れているときだけ。
    // Gamepad API のハンコンはボタンを 1 回押すまで見えないので、そう知らせる
    // 降りるときに押していたキーの「離した」が届いていないと、ハンドルがキーの値のままになるので、忘れる
    for (const code of ['KeyA', 'KeyD', 'ArrowLeft', 'ArrowRight']) keys.delete(code);
    // 潜るとき：いまのハンドルの角度を、まっすぐとする（歩いて曲がっていたまま潜ると、回り続けた）
    if (vehicle.kind === 'diver') walkArmed.zero = null;
    steerBy.by = 'wheel';
    steerBy.wheelAt = performance.now();
    steerBy.angle = null;
    steerBy.extra = null;
    if (DRIVEN.has(vehicle.kind ?? 'kart')) reconnectWheel();
    else {
      bridgeTry();
      ffb.refresh?.();
      if (!wheel.refresh()) notice('ハンコンが見えません。ハンコンのボタンを 1 回押すと、つながります');
    }
  }
  /**
   * 乗り物に乗ったとき・つなぎ直すとき：デバイスブリッジを試す。ただし、前につながったことがあるか、ハンコンらしい機器が
   * 見えているか、VR の最中（Pimax などに Gamepad API の枠を取られて、ハンコンが見えないことがある）だけ。
   * ハンコンを使わない人のブラウザに、つなげなかったというエラーを出さないため
   */
  function bridgeTry() {
    if (bridge.seen || bridge.connected || wheel.simVisible || renderer.xr.isPresenting) bridge.connectNow();
  }
  /** ハンドルで運転する乗り物（kind。カートは kind を持たないので 'kart'）。カブリオレは GT3 と同じ 'gt3' */
  const DRIVEN = new Set(['kart', 'bike', 'gt3', 'jetski', 'cruiser', 'cessna']);
  /**
   * ハンコン（入力の HID・FFB）を閉じてから開き直す。beep：終わったら音で知らせる（VR では画面の知らせが見えない。
   * 高い音 = ハンドルが見えている、低い音 2 回 = 見えない）
   */
  let reconnecting = null;
  function reconnectWheel({ beep = false } = {}) {
    if (reconnecting) return reconnecting;
    // デバイスブリッジ：切れていればすぐつなぎ直す（つながっていれば触らない。FFB の機器を開き直すと、ブリッジが固まることがある）
    bridgeTry();
    // 入力（wheel.js）を先に開き直し、FFB はそのあとで始め直す（同じ機器のことがあるので、順番に）
    // H（beep）は、入力が届いていても必ず開き直す。乗ったときは、届いていない機器だけ
    reconnecting = wheel.reconnect({ force: beep })
      .then(async (r) => { await (ffb.forceReconnect?.(r.devices) ?? false); return r; })
      .then((r) => {
        if (!r.visible) notice('ハンコンが見えません。ハンコンのボタンを 1 回押すと、つながります');
        if (beep) {
          if (r.visible) signal.beep(true);
          else { signal.beep(false); setTimeout(() => signal.beep(false), 250); }
        }
        return r;
      })
      .catch(() => null)
      .finally(() => { reconnecting = null; });
    return reconnecting;
  }
  // 画面の上に短く出す知らせ（PC）。VR では見えないので、声の代わりに振動などは付けない
  let noticeEl = null;
  let noticeTimer = 0;
  function notice(text) {
    if (typeof document === 'undefined') return;
    // スマホ・タブレットでは、ハンコンの案内は出さない（つながないので、乗るたびに出るとじゃま）
    if (/ハンコン/.test(text) && document.body.classList.contains('touch')) return;
    if (!noticeEl) {
      noticeEl = document.createElement('div');
      noticeEl.style.cssText = 'position:fixed;left:50%;top:14px;transform:translateX(-50%);padding:8px 14px;background:rgba(20,24,36,.85);color:#fff;font:600 14px/1.4 sans-serif;border-radius:8px;z-index:30;pointer-events:none';
      document.body.appendChild(noticeEl);
    }
    noticeEl.textContent = text;
    noticeEl.style.display = '';
    clearTimeout(noticeTimer);
    noticeTimer = setTimeout(() => { noticeEl.style.display = 'none'; }, 6000);
  }

  /**
   * VR：いまの頭の位置（リグから見た）と向きを覚え、頭が運転席の目の位置でカートの前を
   * 向くようにリグを合わせる。乗ったとき、乗ったまま VR を始めたとき（PC で乗ってから
   * ENTER VR すると、合わせないまま VR の基準の向き（SteamVR の部屋の正面など）になって
   * 逆を向いていた）、左スティックを押し込んだときに合わせ直す。
   */
  function calibrateHead() {
    // 頭の姿勢は player.headWorld*（リグの中のカメラ）から取る。renderer.xr.getCamera() の
    // getWorldPosition はリグの位置が入らない値を返し、乗ったまま ENTER VR すると目線が
    // まったく違う所になっていた
    const rig = player.player;
    rig.updateMatrixWorld(true);
    player.headWorldPosition(tmp);
    headLocal.copy(rig.worldToLocal(tmp.clone()));
    // 頭の向きのぶんだけリグを回して、前を向いているようにする
    const q = new THREE.Quaternion();
    player.headWorldQuaternion(q);
    const f = new THREE.Vector3(0, 0, -1).applyQuaternion(q);
    const headYaw = Math.atan2(-f.x, -f.z) - rig.rotation.y;
    rigYawOffset = -headYaw;
  }
  // VR を始めたときに乗っていたら、頭の姿勢が取れるようになってから（数フレーム後）合わせる
  let calibrateIn = 0;
  renderer.xr.addEventListener('sessionstart', () => { if (driving) calibrateIn = 3; });

  function exit() {
    if (!driving) return;
    driving = false;
    walkArmed.throttle = walkArmed.brake = false;
    walkArmed.zero = null;
    player.setDriving(false);
    desktop.setDriving(false);
    engine.stop();
    tires.stop();
    road.stop();
    ffb.release();
    vehicle.side(tmp);
    if (renderer.xr.isPresenting) {
      const rig = player.player;
      // 車両ごと傾いていたら（ジェットコースター）、向きだけ残して起こす
      if (vehicle.seatQuaternion) {
        const f = new THREE.Vector3(0, 0, -1).applyQuaternion(rig.quaternion);
        rig.quaternion.setFromAxisAngle(UP, Math.atan2(-f.x, -f.z));
        rig.updateMatrixWorld(true);
      }
      player.headWorldPosition(tmp2);
      rig.position.x += tmp.x - tmp2.x;
      rig.position.z += tmp.z - tmp2.z;
      rig.position.y = world.groundHeight?.(tmp.x, tmp.z) ?? 0;
    } else {
      // PC：カートの左に立って、カートのほうを向く
      const ahead = new THREE.Vector3(Math.sin(vehicle.state.yaw), 0, Math.cos(vehicle.state.yaw));
      // 目の高さは地面から 1.62m（坂の途中で降りても、地面に立つ）
      camera.position.set(tmp.x, 1.62 + (world.groundHeight?.(tmp.x, tmp.z) ?? 0), tmp.z);
      desktop.controls.target.set(tmp.x + ahead.x * 3, 1.2 + (world.groundHeight?.(tmp.x, tmp.z) ?? 0), tmp.z + ahead.z * 3);
      desktop.controls.update();
    }
    world.onKartExit?.(vehicle);
  }

  for (const v of vehicles) {
    v.body.userData.interactive = true;
    v.body.userData.onSelect = () => enter(v);
  }

  window.addEventListener('keydown', (event) => {
    if (event.target?.tagName === 'INPUT') return;
    // パッドの RB / LB（スペース・Shift として届く）は、運転中はシフト（wheel.js が読む）。ハンドブレーキにしない
    if (event.fromPad && (event.code === 'Space' || event.code === 'ShiftLeft')) return;
    keys.add(event.code);
    // シフト：X で上げる、Z で下げる（ハンコンのボタンを割り当てると、このキーとして届く。VR でも効く）
    // 「＞」（. キー）でも上げ、「＜」（, キー）でも下げる（Shift を押さなくても効く）
    if (!event.repeat && driving && (event.code === 'KeyX' || event.code === 'Period')) requestShift(1);
    if (!event.repeat && driving && (event.code === 'KeyZ' || event.code === 'Comma')) requestShift(-1);
    // AT / MT の切り替え（GT3。Q・パッドの十字キー上・VR の右スティックの押し込み）
    if (!event.repeat && driving && event.code === 'KeyQ') autoToggle = true;
    // 乗る / 降りるは E（どの乗り物も同じ。F は拾う / 投げる）。VR でも効く（ハンコンに割り当てた
    // ボタンはこのキーとして届く。VR でハンコンを握っていると、左グリップで降りられないため）
    if (event.code === 'KeyE' && !event.repeat) {
      if (driving) exit();
      else if (nearestVehicle()) enter();
    }
    // C：PC は視点の切り替え。VR は、いまの頭を運転席の目に合わせ直す（乗ったあと座り直したときなど。
    // 左スティックの押し込みと同じ。ハンコンを握っていてコントローラーを置いているときのため）
    if (event.code === 'KeyC' && driving && !event.repeat) {
      if (renderer.xr.isPresenting) calibrateHead();
      else view = view === 'first' ? 'chase' : 'first';
    }
    // H：VR では設定の画面が見えないので、代わりにハンコンをつなぎ直す（音で知らせる）
    if (event.code === 'KeyH' && !event.repeat && renderer.xr.isPresenting) { reconnectWheel({ beep: true }); return; }
    if (renderer.xr.isPresenting) return;
    if (event.code === 'KeyH') wheel.openPanel();
  });
  window.addEventListener('keyup', (event) => keys.delete(event.code));
  window.addEventListener('blur', () => keys.clear());

  // ハンコンの設定の画面に、FFB の欄を足す
  wheel.onPanel = (panel) => {
    const slot = panel.querySelector('[data-ffb]');
    bridge.connectNow();
    const esc = (v) => String(v ?? '').replace(/[&<>"]/g, (ch) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[ch]));
    /** デバイスブリッジ（ffb-bridge）の欄 */
    const bridgeHtml = () => {
      const st = bridge.status;
      if (bridge.disabled) return '<b>デバイスブリッジ</b>：使わない（?bridge=off）<br>';
      if (!st.connected) {
        return '<b>デバイスブリッジ</b>：<span style="color:#ffb0a0">未接続</span>　'
          + '<small>PC で <a href="' + BRIDGE_ZIP + '" download style="color:#9cf">⬇ ffb-bridge（Windows・ZIP）</a>'
          + 'をダウンロードし、展開して start.bat を起動すると、どの FFB ハンコンにも力を出せ、Gamepad API に見えない機器も読めます</small> '
          + '<button data-bridge-retry>つなぎ直す</button><br>'
          + (st.error ? `<small style="color:#ffb0a0">${esc(st.error)}</small><br>` : '');
      }
      const haptic = st.devices.filter((d) => d.haptic);
      const options = haptic.map((d) => `<option ${d.name === st.selected ? 'selected' : ''}>${esc(d.name)}</option>`).join('');
      return '<b>デバイスブリッジ</b>：<span style="color:#9f9">接続中</span>'
        + `（入力の機器 ${st.devices.length} 台。「SDL: 名前」として割り当ての一覧に出ます）<br>`
        + (st.selected
          ? `FFB を出す機器：<select data-bridge-dev>${options}</select> `
            + '<button data-bridge-test="left">左へ</button><button data-bridge-test="right">右へ</button>'
            + '<button data-bridge-test="rumble">振動</button><button data-bridge-test="center">センター</button><br>'
            + (st.max === null ? '' : `最大出力 <input data-bridge-max type="range" min="10" max="100" step="5" value="${Math.round(st.max * 100)}"> <b data-bridge-maxval>${Math.round(st.max * 100)}%</b>（既定 80%）<br>`)
            + '<small>ブリッジで FFB を出しているあいだは、下の WebHID の FFB は使いません。強さと向きは下の設定も効きます</small><br>'
          : `<span style="color:#ffb0a0">FFB を出せる機器がありません</span>${st.error ? `（${esc(st.error)}）` : ''}<br>`);
    };
    const draw = () => {
      if (!ffb.supported) { slot.innerHTML = `<br>${bridgeHtml()}FFB：このブラウザは WebHID に対応していません（Chrome / Edge で開いてください）`; return; }
      slot.innerHTML = `<br>${bridgeHtml()}<b>FFB</b>（実機では確かめていません）<br>`
        + `<button data-connect>${ffb.connected ? '別のハンコンにつなぎ直す' : 'FFB を有効にする（ハンコンを選ぶ）'}</button> `
        + `${ffb.connected ? '<button data-describe>機器の情報を書き出す</button>' : ''}<br>`
        + `<span data-status>${ffb.status || (ffb.connected ? '' : 'Logitech（G29 / G27 など）は専用の命令、CAMMUS などの DD や Thrustmaster / Fanatec は HID 標準の命令で試します')}</span><br>`
        + (ffb.connected || ffb.bridgeDevice
          ? `強さ <input data-str type="range" min="0" max="1.5" step="0.1" value="${ffb.strength}">　<label><input data-inv type="checkbox" ${ffb.invert ? 'checked' : ''}> 向きを逆にする</label>`
          : '')
        + '<textarea data-dump readonly style="display:none;width:100%;height:10em;font:11px monospace"></textarea>';
    };
    draw();
    // ブリッジの状態が変わったら描き直す（画面を閉じたら外す）
    const unwatch = bridge.onStatus(() => { if (panel.isConnected) draw(); else unwatch(); });
    slot.addEventListener('click', async (event) => {
      if (event.target.hasAttribute?.('data-bridge-retry')) { bridge.connectNow({ force: true }); setTimeout(draw, 800); }
      if (event.target.dataset?.bridgeTest) {
        // 「向きを逆にする」のときは、テストの左右も入れ替える（走行中の力と同じ向きの決め方にする。前はブリッジへ
        // 名前をそのまま送っていたので、逆にしても「左へ」「右へ」だけ逆のままだった）
        const effect = event.target.dataset.bridgeTest;
        const swapped = ffb.invert ? ({ left: 'right', right: 'left' })[effect] ?? effect : effect;
        bridge.test(swapped, Math.min(1, 0.5 * ffb.strength));
      }
      if (event.target.hasAttribute?.('data-connect')) { await ffb.connect(); draw(); }
      if (event.target.hasAttribute?.('data-describe')) {
        const dump = slot.querySelector('[data-dump]');
        dump.value = ffb.describe();
        dump.style.display = '';
        dump.select();
      }
    });
    slot.addEventListener('input', (event) => {
      if (event.target.hasAttribute('data-bridge-max')) slot.querySelector('[data-bridge-maxval]').textContent = `${event.target.value}%`;
    });
    slot.addEventListener('change', (event) => {
      if (event.target.hasAttribute('data-bridge-max')) bridge.setMax(Number(event.target.value) / 100);
      if (event.target.hasAttribute('data-bridge-dev')) bridge.select(event.target.value);
      if (event.target.hasAttribute('data-str')) ffb.strength = event.target.value;
      if (event.target.hasAttribute('data-inv')) ffb.invert = event.target.checked;
    });
  };

  // --- 入力 -------------------------------------------------------------------

  function keyboardInput() {
    const left = keys.has('KeyA') || keys.has('ArrowLeft');
    const right = keys.has('KeyD') || keys.has('ArrowRight');
    // スマホのジャイロ（傾けた分だけ。左下の ◀ ▶ を押しているときはそちら）
    const tilt = left || right ? null : analogSteer();
    return {
      steer: tilt ?? (left ? 1 : 0) - (right ? 1 : 0),
      throttle: keys.has('KeyW') || keys.has('ArrowUp') ? 1 : 0,
      brake: keys.has('KeyS') || keys.has('ArrowDown') ? 1 : 0,
      handbrake: keys.has('Space') ? 1 : 0,
      kind: 'keys',
      angle: 0,
    };
  }

  /** VR のコントローラー。両手の傾きでハンドル、トリガーでアクセル / ブレーキ */
  function xrInput(dt) {
    const session = renderer.xr.getSession();
    if (!session) return null;
    const out = { steer: 0, throttle: 0, brake: 0, handbrake: 0, kind: 'xr', angle: 0, hands: false };
    let stickX = 0;
    let gripped = false;
    [...session.inputSources].forEach((source, index) => {
      const gp = source.gamepad;
      if (!gp) return;
      const hand = source.handedness === 'left' || source.handedness === 'right'
        ? source.handedness : index === 0 ? 'left' : 'right';
      const trigger = gp.buttons[0]?.value ?? 0;
      if (hand === 'right') out.throttle = trigger;
      else out.brake = trigger;
      // 降りるのは左のグリップ（0.5 秒）。右のグリップはハンドブレーキ
      if (hand === 'left' && gp.buttons[1]?.pressed) gripped = true;
      if (hand === 'right') out.handbrake = gp.buttons[1]?.value ?? (gp.buttons[1]?.pressed ? 1 : 0);
      // シフト（GT3）：右手の A で上げる、B で下げる（押した瞬間だけ）
      if (hand === 'right') {
        const up = Boolean(gp.buttons[4]?.pressed);
        const down = Boolean(gp.buttons[5]?.pressed);
        if (up && !xrShift.up) requestShift(1);
        if (down && !xrShift.down) requestShift(-1);
        xrShift.up = up;
        xrShift.down = down;
        // 右スティックの押し込みで AT / MT
        const click = Boolean(gp.buttons[3]?.pressed);
        if (click && !xrStickRight) autoToggle = true;
        xrStickRight = click;
      }
      if (hand === 'left') {
        const x = Math.abs(gp.axes[2] ?? 0) > Math.abs(gp.axes[0] ?? 0) ? gp.axes[2] ?? 0 : gp.axes[0] ?? 0;
        stickX = Math.abs(x) < 0.2 ? 0 : x;
        // 左スティックの押し込み：頭の位置と向きを合わせ直す
        const click = Boolean(gp.buttons[3]?.pressed);
        if (click && !stickClick) calibrateHead();
        stickClick = click;
      }
    });
    // VR のメニューを開いているあいだ、トリガーは板を選ぶのに使う（走り出さないように）
    if (menuOpen()) out.throttle = out.brake = 0;
    grip = gripped ? grip + dt : 0;
    if (grip > 0.5) { grip = 0; exit(); return null; }

    // 両手がハンドルの近くにあれば、手の傾きでハンドルを切る
    const [c0, c1] = player.controllers;
    if (c0.visible && c1.visible) {
      vehicle.steering.getWorldPosition(wheelCenter);
      const a = c0.getWorldPosition(new THREE.Vector3());
      const b = c1.getWorldPosition(new THREE.Vector3());
      if (vehicle.steerFromHands) {
        // ポケバイ：ハンドルバーを握って回す（手を結ぶ線の向き）
        vehicle.body.worldToLocal(a);
        vehicle.body.worldToLocal(b);
        const r = vehicle.steerFromHands(a, b);
        if (r) { out.steer = r.steer; out.angle = r.angle; out.hands = true; }
      } else if (a.distanceTo(wheelCenter) < 0.45 && b.distanceTo(wheelCenter) < 0.45) {
        vehicle.group.worldToLocal(a);
        vehicle.group.worldToLocal(b);
        // 左手・右手の区別がつかないこともあるので、カートの左（+X）にあるほうを左手とする
        const [l, r] = a.x > b.x ? [a, b] : [b, a];
        const angle = Math.atan2(r.y - l.y, l.x - r.x);   // 右手が下がると負（右へ切る）
        out.steer = THREE.MathUtils.clamp(angle / (Math.PI / 2), -1, 1);
        out.angle = THREE.MathUtils.radToDeg(angle);
        out.hands = true;
      }
    }
    if (!out.hands) out.steer = -stickX;
    return out;
  }

  /**
   * ハンコンがあるとき、ゲームパッドや VR の手・スティックがハンドルを取ってよいか。最後に動かしたほうを使う。
   * （以前は、少しでも入っていればそちらを使っていて、ハンコンのそばに置いた VR のコントローラーが「両手でハンドルを
   * 握っている」と見なされると、ハンコンを回しても効かなくなった）
   */
  const steerBy = { by: 'wheel', angle: null, wheelAt: -1e9, extra: null };
  function extraSteers(angle, steer) {
    const now = performance.now();
    steerBy.angle ??= angle;
    steerBy.extra ??= steer;
    if (Math.abs(angle - steerBy.angle) > 6) { steerBy.angle = angle; steerBy.wheelAt = now; steerBy.by = 'wheel'; steerBy.extra = steer; }
    // ハンコンを回していないあいだ（1 秒）に、はっきり動かしたら、そちらへ
    else if (now - steerBy.wheelAt < 1000) steerBy.extra = steer;
    else if (Math.abs(steer - steerBy.extra) > 0.12) { steerBy.by = 'extra'; steerBy.extra = steer; }
    return steerBy.by === 'extra';
  }

  /**
   * いくつかの入力のうち、いちばん大きく入っているものを使う。ハンコンがつながって
   * いても、キー（W / S / A / D）とゲームパッドは効く。アクセル・ブレーキは大きいほう、
   * ハンドルはキーを押しているあいだと、スティックや VR の手を最後に動かしたとき（extraSteers）だけそちらを使う
   * （以前はハンコンを常に優先していて、ペダルが読めないとキーでも進めなかった）
   */
  function readInput(dt) {
    // VR のコントローラーは毎回読む（ハンコンで運転していても、グリップで降りられるように）
    const xr = xrInput(dt);
    // 泳ぐときは、ペダルはそのまま、ハンドルは歩くときと同じく「いまの角度から回した分」だけ使う
    // （角度のまま使うと、切ったまま止まっているハンドルで、潜ったとたんに体がぐるぐる回った）
    const wheelIn = wheel.read();
    const w = vehicle.kind === 'diver' && wheelIn?.kind === 'wheel'
      ? { ...wheelIn, ...freeWheel(wheelIn), angle: 0, noForce: true } : wheelIn;
    if (w?.kind === 'wheel') {
      // キー・パッド・VR のコントローラーを入れているあいだは、そちらのアクセル・ブレーキを使う
      // （ペダルの読み違いでブレーキが踏まれたままに見えても、キーで走れるように）
      const out = { ...w };
      const active = (i) => i.throttle > 0.02 || i.brake > 0.02 || Math.abs(i.steer) > 0.05;
      // ハンドブレーキは、どれで引いても効く
      out.handbrake = Math.max(out.handbrake ?? 0, ...[keyboardInput(), wheel.readPad(), xr].filter(Boolean).map((i) => i.handbrake ?? 0));
      const keysIn = keyboardInput();
      const padIn = wheel.readPad();
      const extras = [keysIn, padIn, xr].filter((i) => i && active(i));
      if (extras.length) {
        out.throttle = Math.max(...extras.map((i) => i.throttle));
        out.brake = Math.max(...extras.map((i) => i.brake));
      }
      const other = Math.abs(xr?.steer ?? 0) > 0.05 ? xr : padIn;
      const byOther = extraSteers(w.angle, other?.steer ?? 0);
      const extra = Math.abs(keysIn.steer) > 0.05 ? keysIn : byOther && Math.abs(other?.steer ?? 0) > 0.05 ? other : null;
      if (extra) { out.steer = extra.steer; out.angle = extra.steer * wheel.fullDegrees; }
      // 手やスティックで運転しているあいだは、ハンコンへ力を出さない（力で回ると、ハンコンを動かしたと見なしてしまう）
      if (extra && extra !== keysIn) out.noForce = true;
      if (xr?.hands && extra === xr) out.hands = true;
      return out;
    }
    const candidates = [keyboardInput(), xr, w].filter(Boolean);
    let best = candidates[0];
    const size = (i) => Math.abs(i.steer) + i.throttle + i.brake;
    for (const c of candidates) if (size(c) > size(best)) best = c;
    return { ...best, handbrake: Math.max(...candidates.map((c) => c.handbrake ?? 0)) };
  }

  /**
   * 乗り物に乗っていないときに、ハンコンで歩く（controllers.js / desktop.js が使う）。
   * ハンドルで向きを変え、アクセルで前へ、ブレーキで後ろへ。ハンコン（ゲームパッドでない機器）が
   * つながっているときだけ返す（ゲームパッドは、これまでどおり左スティックで歩く）。
   * 軸ごとに、一度「離した（まっすぐの）」値を見るまでは 0 とする。ペダルを踏んだまま降りたときや、
   * ペダルの軸の読み違いで踏まれたままに見えるときに、勝手に歩き出さないように。
   * ハンドルは、切ったまま降りるとその角度で残る（FFB が止まり、自分では戻らない）。降りたときの角度（zero）では曲がらず、
   * そこからさらに切ると、その分だけ曲がる。真ん中へ戻すあいだは zero がついてきて、曲がらない（真ん中を通れば、ふだんどおり）。
   * 曲がる向きは、いつもハンドルの本当の左右と同じ。（以前は zero をまっすぐと見なしていて、右へ切ったまま降りて
   * 真ん中へ戻すと、ハンドルはまだ右なのに左へ曲がり、左右が逆に感じられた）
   */
  const walkArmed = { throttle: false, brake: false, zero: null, retryAt: 0 };
  function walkInput() {
    if (driving) return null;
    // 設定の画面でキャリブレーションしているあいだは、回しても踏んでも歩かない（閉じたら、離すまで待つ）
    if (wheel.panelOpen) { walkArmed.throttle = walkArmed.brake = false; walkArmed.zero = null; return null; }
    const w = wheel.read();
    const now = performance.now();
    if (w?.kind !== 'wheel') {
      // ハンコンが見えなくなっていたら、2 秒ごとにつなぎ直す（HID の機器。以前は、次に車へ乗るまで効かないままだった）
      if (now - walkArmed.retryAt > 2000) { walkArmed.retryAt = now; if (!reconnecting) wheel.refresh(); }
      return null;
    }
    const out = freeWheel(w);
    return out.steer || out.throttle || out.brake ? out : null;
  }
  /** ハンドルの力（FFB）が無いとき（歩く・泳ぐ）のハンコンの読み方。離すまで効かせない決まり（walkArmed）は上のとおり */
  function freeWheel(w) {
    walkArmed.zero ??= w.angle;
    walkArmed.zero = walkArmed.zero > 0 ? THREE.MathUtils.clamp(w.angle, 0, walkArmed.zero) : THREE.MathUtils.clamp(w.angle, walkArmed.zero, 0);
    const steer = THREE.MathUtils.clamp((w.angle - walkArmed.zero) / FULL_DEGREES, -1, 1);
    if (w.throttle < 0.05) walkArmed.throttle = true;
    if (w.brake < 0.05) walkArmed.brake = true;
    return {
      steer: Math.abs(steer) > 0.04 ? steer : 0,
      throttle: walkArmed.throttle && w.throttle > 0.05 ? w.throttle : 0,
      brake: walkArmed.brake && w.brake > 0.05 ? w.brake : 0,
    };
  }

  // --- 毎フレーム ---------------------------------------------------------------

  function placeView() {
    vehicle.eye(eye);
    if (calibrateIn > 0 && renderer.xr.isPresenting && --calibrateIn === 0) calibrateHead();
    const yaw = vehicle.state.yaw;
    // 車両ごと傾く乗り物（ジェットコースター）：リグ・カメラを車両の向きごと回す（宙返りでは逆さまに）
    if (vehicle.seatQuaternion) {
      vehicle.seatQuaternion(seatQ);
      if (renderer.xr.isPresenting) {
        const rig = player.player;
        turnQ.setFromAxisAngle(UP, Math.PI + rigYawOffset);
        rig.quaternion.copy(seatQ).multiply(turnQ);
        tmp.copy(headLocal).applyQuaternion(rig.quaternion);
        rig.position.set(eye.x - tmp.x, eye.y - tmp.y, eye.z - tmp.z);
        return;
      }
      if (view === 'first') {
        // 前を向いて、少し下を見る。A / D（lookYawOffset）で見まわす
        turnQ.setFromAxisAngle(UP, Math.PI + (vehicle.lookYawOffset ?? 0));
        pitchQ.setFromAxisAngle(RIGHT, -0.12);
        camera.position.copy(eye);
        camera.quaternion.copy(seatQ).multiply(turnQ).multiply(pitchQ);
      } else if (vehicle.chase) {
        vehicle.chase(camera);
      }
      camera.updateMatrixWorld(true);
      return;
    }
    if (renderer.xr.isPresenting) {
      // 覚えた頭の位置が、運転席の目に来るようにリグを置く
      const rig = player.player;
      rig.rotation.y = yaw + Math.PI + rigYawOffset;
      tmp.copy(headLocal).applyAxisAngle(new THREE.Vector3(0, 1, 0), rig.rotation.y);
      rig.position.set(eye.x - tmp.x, eye.y - headLocal.y, eye.z - tmp.z);
      return;
    }
    // 自分で見る向きを決める乗り物（スキューバ：上下も見る）
    if (view === 'first' && vehicle.firstView) {
      vehicle.firstView(camera);
      camera.updateMatrixWorld(true);
      return;
    }
    if (view === 'first') {
      // lookYawOffset：PC の運転席視点だけ、見る向きをずらす（観覧車は、向かいの女の子と窓の外が両方入るように）
      const ly = yaw + (vehicle.lookYawOffset ?? 0);
      camera.position.copy(eye);
      camera.lookAt(eye.x + Math.sin(ly) * 6, eye.y - 0.35, eye.z + Math.cos(ly) * 6);
    } else if (vehicle.chase) {
      vehicle.chase(camera);      // 観覧車など、その場で動く乗り物は自分で決める
    } else {
      // 追いかけ視点は、進む向き（travelYaw）の後ろから。ハンドブレーキで滑ると、カートが
      // 横を向いて流れるのが見える（車の向きの後ろにすると、滑っていても真後ろしか見えない）
      const ty = vehicle.state.travelYaw ?? yaw;
      const tx = Math.sin(ty);
      const tz = Math.cos(ty);
      const gp = vehicle.group.position;
      const back = vehicle.chaseBack ?? 3.8;
      camera.position.set(gp.x - tx * back, gp.y + (vehicle.chaseUp ?? 2.1), gp.z - tz * back);
      camera.lookAt(gp.x + tx * 2, gp.y + 0.6, gp.z + tz * 2);
    }
    camera.updateMatrixWorld(true);
  }

  const clampKart = (x, z, from) => world.clampToBounds(x, z, 0.75, from);

  function update(dt) {
    // ハンコンのボタンに割り当てたキー（乗り降り・視点など）
    wheel.pollButtons();
    // ハンドルをいっぱいまで回す角度は、乗り物ごと（GT3・カブリオレは大きめ）
    wheel.fullDegrees = (driving && vehicle?.wheelDegrees) || FULL_DEGREES;
    if (!driving) {
      ffb.update(dt, { angle: 0, fullDegrees: FULL_DEGREES, speed: 0, maxSpeed: KART.maxSpeed, onCurb: false, onGrass: false, rpm: 0, driving: false });
      return;
    }
    const input = readInput(dt);
    if (!driving) return;       // 入力を読むあいだに降りた
    // 運転中も、ハンコンが見えなくなっていたら 2 秒ごとにつなぎ直す（以前は歩いているあいだだけで、乗ったときの
    // 開き直しに失敗すると、降りるまでハンドルが効かなかった）
    if (input.kind !== 'wheel' && wheel.config.steer) {
      const now = performance.now();
      if (now - walkArmed.retryAt > 2000) {
        walkArmed.retryAt = now;
        if (!reconnecting) wheel.refresh();
        if (bridge.seen && !bridge.connected) bridge.connectNow();
      }
    }
    // パッドの RB / LB（押した瞬間）でもシフト
    const pad = wheel.readPad();
    if (pad) {
      if (pad.shiftUp && !padShift.up) requestShift(1);
      if (pad.shiftDown && !padShift.down) requestShift(-1);
      padShift.up = Boolean(pad.shiftUp);
      padShift.down = Boolean(pad.shiftDown);
    }
    input.shift = shiftQueue;
    shiftQueue = 0;
    input.toggleAuto = autoToggle;
    autoToggle = false;
    // レースのスタートの合図のあいだは動かない（ブレーキも離す。踏み続けるとバックするので）
    if (vehicle === kart && world.kartRace?.locked) { input.throttle = 0; input.brake = Math.abs(kart.speed) > 0.2 ? 1 : 0; }
    lastInput = input;
    const { spec, track } = specOf(vehicle);
    const before = vehicle.speed;
    // 4 つめは、手で持つ物（釣り竿など）のための VR の手
    // fromSeat：運転席から見ている（VR はいつも。PC は運転席視点のとき）。GT3・F40 は、このあいだ車体を左右に傾けない
    vehicle.update(dt, input, clampKart, { xr: renderer.xr.isPresenting, fromSeat: renderer.xr.isPresenting || view === 'first', controllers: player.controllers });
    // 壁に当たって急に止まった
    const drop = before - vehicle.speed;
    if (drop > 1.2) ffb.bump(Math.min(1, drop / 5), -vehicle.state.steer || 1);
    // ほかの車に当たった：車の向きが振られたほうへ、ハンドルも取られる
    const hit = vehicle.readHit?.();
    if (hit && hit.shock > 0.8) {
      const amount = Math.min(1, hit.shock / 8);
      ffb.bump(amount, hit.side);
      input.pad?.vibrationActuator?.playEffect?.('dual-rumble', { duration: 180, strongMagnitude: amount, weakMagnitude: amount * 0.6 }).catch?.(() => {});
    }
    // GT3 は、車輪が縁石に乗っているかを自分で見ている
    const onCurb = vehicle.state.onCurb ?? (!vehicle.state.onGrass && Math.abs(vehicle.state.lateral) > track.width / 2 - 0.05);
    if (onCurb && !wasOnCurb) input.pad?.vibrationActuator?.playEffect?.('dual-rumble', { duration: 120, strongMagnitude: 0.2, weakMagnitude: 0.5 }).catch?.(() => {});
    wasOnCurb = onCurb;
    // GT3 はエンジンの回転数をそのまま（ギアで上下する）
    const rpm = vehicle.rpm01 ?? Math.min(1, Math.abs(vehicle.speed) / spec.maxSpeed * 0.85 + input.throttle * 0.15);
    engine.update(rpm, vehicle.throttle01 ?? input.throttle, vehicle.engineGear ?? null);
    if (vehicle.squeal) tires.update(vehicle.squeal());
    // ぶつかった強さ：壁（state.hit）と、ほかの車（readHit の shock）の大きいほう
    road.update({ speed: vehicle.speed, onCurb, curb: vehicle.state.curb ?? 0, onGrass: vehicle.state.onGrass, hit: Math.max(vehicle.state.hit ?? 0, hit?.shock ?? 0), turn: vehicle.turnRate ?? 0 });
    ffb.update(dt, {
      angle: input.kind === 'wheel' ? input.angle : input.steer * wheel.fullDegrees,
      fullDegrees: wheel.fullDegrees,
      speed: vehicle.speed,
      maxSpeed: spec.maxSpeed,
      onCurb,
      feel: vehicle.steerFeel ?? 1,
      align: vehicle.steerTorque,
      curb: vehicle.state.curb ?? 0,
      onGrass: vehicle.state.onGrass,
      rpm,
      driving: input.kind === 'wheel' && !input.noForce,
    });
    placeView();
  }

  return {
    bridge,
    /** ハンコンの設定の画面を開く（開始画面のボタンから。H キーと同じ画面。開いていればそのまま） */
    openWheelPanel() { if (!document.getElementById('wheel-panel')) wheel.openPanel(); },
    update,
    enter,
    exit,
    get driving() { return driving; },
    /** 乗っていないとき、E で乗れる近くの乗り物（無ければ null） */
    nearby() { return driving ? null : nearestVehicle(); },
    /** PC の視点（'first' 運転席 / 'chase' 後ろから） */
    get view() { return view; },
    /** いま乗っている（最後に乗った）乗り物 */
    get vehicle() { return vehicle; },
    /** 風・縁石・芝・ぶつかった音（検証用） */
    get roadSound() { return road; },
    get input() { return lastInput; },
    walkInput,
    reconnectWheel,
    wheel,
    ffb,
  };
}
