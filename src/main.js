import { createVrMenu } from './vrmenu.js';
import { createSettings } from './settings.js';
import { createScreens } from './screens.js';
import { closeDialogs, releaseFocus } from './dialog.js';
import { createKeyHints, toast } from './hud.js';
import { createGuide } from './guide.js';
import { createMapImage, createMapScreen, PLACES } from './map.js';
import * as THREE from 'three';
import { VRButton } from 'three/addons/webxr/VRButton.js';
import { createWorld } from './world.js';
import { prepareView } from './shaderprep.js';
import { createPlayer } from './controllers.js';
import { createDesktopControls } from './desktop.js';
import { createKartDrive } from './kartdrive.js';
import { createDebugPanel } from './debug.js';
import { createMusic } from './music.js';
import { GIRL_MODELS, girlModelId, girlModelUrl, setGirlModel } from './girlchoice.js';
import { girlPersonality } from './girlpersonality.js';
import { createTouchControls, isTouchDevice } from './touch.js';
import * as mixer from './mixer.js';
import { createXrMirror } from './xrmirror.js';
import { VERSION, RELEASED } from './version.js';

const statusEl = document.getElementById('status');

// 開始画面は「はじめる」（遊んでいる途中は「つづける」）で閉じ、「☰ メニュー」か I キーで開き直せる。閉じたことは覚えておく
const overlayEl = document.getElementById('overlay');
const OVERLAY_KEY = 'vrsample.overlayClosed';
/** 読み込みが済んだら true。「はじめる」を押せる */
let startReady = false;
/** いちど開始画面を閉じたら、ボタンの字を「つづける」にする */
let played = false;
function labelStart() {
  const button = document.getElementById('start');
  if (!button || !startReady) return;
  button.disabled = false;
  button.textContent = played ? 'つづける' : 'はじめる';
}
function setOverlay(open) {
  if (!open) played = true;
  labelStart();
  overlayEl?.classList.toggle('closed', !open);
  if (!open) releaseFocus();
  try { localStorage.setItem(OVERLAY_KEY, open ? '0' : '1'); } catch { /* 覚えられなくても動く */ }
}
try { if (localStorage.getItem(OVERLAY_KEY) === '1') { overlayEl?.classList.add('closed'); played = true; } } catch { /* 開いたまま */ }
document.getElementById('overlay-open')?.addEventListener('click', () => setOverlay(true));
window.addEventListener('keydown', (event) => {
  if (event.code === 'KeyI' && event.target?.tagName !== 'INPUT') setOverlay(overlayEl?.classList.contains('closed'));
});
const perfEl = document.getElementById('perf');
const creditEl = document.getElementById('credit');
// バージョン（開始画面の題の下）。いま開いているのが最新かどうかを確かめられるように
const versionEl = document.getElementById('version');
if (versionEl) versionEl.textContent = `バージョン ${VERSION}（${RELEASED}）`;
console.info(`[vrsample] version ${VERSION} (${RELEASED})`);
const params = new URLSearchParams(location.search);

/**
 * 起動の進捗と失敗を画面に出す。
 *
 * ヘッドセットで試すときは DevTools を開くのが面倒なので、どこまで進んだかと
 * 何で落ちたかは必ずページ上に出す。ここが無いと「開けなかった」としか
 * 分からなくなる。
 */
function report(message, isError = false) {
  if (!statusEl) return;
  statusEl.textContent = message;
  statusEl.style.color = isError ? '#ff9c9c' : '';
  statusEl.style.whiteSpace = 'pre-wrap';
}

function fail(stage, error) {
  console.error(`[vrsample] ${stage}`, error);

  // 例外の種類まで出す。DOMException は message だけだと
  //「An attempt was made to use an object that is not, or is no longer, usable」
  // のように、どこで何が起きたのかまったく分からない。
  const name = error?.name ? `${error.name}: ` : '';
  const lines = [`${stage}で失敗しました。`, `${name}${error?.message ?? error}`];

  // XR セッションの確保に失敗する典型は、要求された解像度が大きすぎて
  // フレームバッファを取れないケース。広視野のヘッドセットで起きやすい。
  if (error?.name === 'InvalidStateError' || error?.name === 'OperationError' || error?.name === 'NotSupportedError') {
    lines.push('?scale=0.6 か ?safe を付けて開き直すと通ることがあります。');
  }

  report(lines.join('\n'), true);
  // 起動が済む前の失敗は、遊べない。技術的な文面ではなく、エラーの画面を出す（売り物の水準 B5）
  if (!appStarted) showFatal(lines);
  // VR に入れなかったときは、開始画面を開いて理由を見せる
  else if (/^VR/.test(stage)) setOverlay(true);
}

/** 起動（start）が済んだか（start の中の started は開始の時刻で、別物） */
let appStarted = false;
/** 読み込めなかったときの画面。読み込み直す・軽い設定で開く・詳しい内容 */
function showFatal(lines) {
  if (document.getElementById('fatal')) return;
  const el = document.createElement('div');
  el.id = 'fatal';
  const safeUrl = new URL(location.href);
  safeUrl.searchParams.set('safe', '');
  el.innerHTML = `<div class="box">
    <h2>読み込めませんでした</h2>
    <p>ページを読み込み直すと、たいていは開けます。何度も失敗するときは、軽い設定で開いてください。</p>
    <p class="buttons"><button type="button" data-act="reload">読み込み直す</button><button type="button" data-act="safe">軽い設定で開く</button></p>
    <details><summary>詳しい内容（不具合を知らせるとき）</summary><pre></pre></details>
  </div>`;
  el.querySelector('pre').textContent = `${lines.join('\n')}\nバージョン ${VERSION}（${RELEASED}）\n${navigator.userAgent}`;
  el.querySelector('[data-act="reload"]').addEventListener('click', () => location.reload());
  el.querySelector('[data-act="safe"]').addEventListener('click', () => { location.href = safeUrl.toString().replace('safe=', 'safe'); });
  document.body.appendChild(el);
}

/**
 * VR セッションの実測をひとことにまとめる。
 *
 * 目安として、90fps を保てるのはおおむね 900 万ピクセル／フレームまで。
 * それを超えていれば、まず解像度を落とすのが一番効く。
 */
function describeSession(stats) {
  if (!stats || stats.seconds <= 0) return 'VR を終了しました。';

  const fps = stats.frames / stats.seconds;
  const pixels = stats.width * stats.height;
  const megapixels = (pixels / 1e6).toFixed(1);
  const lines = [
    `VR 実測: ${fps.toFixed(0)}fps / フレームバッファ ${stats.width}x${stats.height}（${megapixels}Mpx）`,
  ];

  if (pixels > 9e6) {
    const suggested = Math.max(0.4, Math.min(1, Math.sqrt(9e6 / pixels))).toFixed(1);
    lines.push(`解像度が大きすぎます。?scale=${suggested} を試してください。`);
  } else if (fps < 60) {
    lines.push('?scale=0.8 または ?shadow=1024、それでも重ければ ?safe を試してください。');
  }

  return lines.join('\n');
}

window.addEventListener('error', (event) => fail('スクリプトエラー', event.error ?? event.message));

/** ENTER VR を押して、まだ返事が来ていない状態か */
let requestingSession = false;

window.addEventListener('unhandledrejection', (event) => {
  const message = String(event.reason?.message ?? event.reason ?? '');
  // VRButton は requestSession に catch を付けていないので、VR に入れなかった
  // ときはここに落ちてくる。「すでにセッションがある」は原因がはっきりして
  // いるので、例外の文面ではなく対処を出す。
  if (/already an active/i.test(message)) {
    requestingSession = false;
    report(
      'VR セッションがすでに開いています。別のタブやウィンドウでこのページ'
      + '（や他の WebXR サイト）を開いていないか確認し、そちらで VR を終了する'
      + 'と入れるようになります。VR 中にリロードしたあとは、ブラウザを開き直すと戻ります。',
      true,
    );
    return;
  }
  fail('非同期処理', event.reason);
});

// `?safe` は原因の切り分け用。影を切り、テクスチャを最小にし、
// XR の解像度も落として「重すぎて開けない」のかどうかを見る。
const safeMode = params.has('safe');
// スマホ・タブレット（指で触る端末）：タッチ操作を出し、画質の既定を下げる（URL で指定したら、そちらが優先）
const touchMode = isTouchDevice(params);
if (touchMode) document.body.classList.add('touch');
// 開始画面の「遊べること」「操作のしかた」「おまけ・クレジット」。読み込みが済む前でも読める
const screens = createScreens({ touch: touchMode });

/** GPU の名前。Chrome が伏せている場合もあるので、取れなければそう言う。 */
function describeGpu(gl) {
  try {
    const ext = gl.getExtension('WEBGL_debug_renderer_info');
    return String(ext ? gl.getParameter(ext.UNMASKED_RENDERER_WEBGL) : gl.getParameter(gl.RENDERER));
  } catch {
    return '不明';
  }
}

const renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: 'high-performance' });
// 描画コストはピクセル数にほぼ比例する。4K ディスプレイを 200% 表示で使っていると
// devicePixelRatio が 2 になり、同じウィンドウでも塗る量が 4 倍になる。
// GPU が上の PC のほうが重い、という現象はたいていこれ。?dpr=1 で抑えられる。
const dprLimit = Number(params.get('dpr')) || (touchMode ? 1.5 : 2);
renderer.setPixelRatio(Math.min(window.devicePixelRatio, dprLimit));
renderer.setSize(window.innerWidth, window.innerHeight);
// r180 台で PCFSoftShadowMap は削除され、PCF に一本化された。
// 室内は影の縁がそのまま目に入るので、Basic ではなく PCF を使う。
renderer.shadowMap.type = THREE.PCFShadowMap;
renderer.shadowMap.enabled = !safeMode && params.get('shadow') !== 'off';
// 色の変換。?tone=aces・agx・neutral で見比べられる
renderer.toneMapping = { aces: THREE.ACESFilmicToneMapping, agx: THREE.AgXToneMapping, neutral: THREE.NeutralToneMapping }[params.get('tone')] ?? THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 1.0; // 実際の値はテーマが上書きする
renderer.xr.enabled = true;
renderer.xr.setReferenceSpaceType('local-floor');

// 超広視野のヘッドセット（Pimax など）はレンダーターゲットが巨大になるので、
// 重いときは ?scale=0.8 のように解像度を落とせるようにしておく。
/** GT3 のルームミラー（?mirror=off で描かない） */
const MIRROR_ON = params.get('mirror') !== 'off';
const framebufferScale = Number(params.get('scale')) || (safeMode ? 0.7 : 0);
if (Number.isFinite(framebufferScale) && framebufferScale > 0) {
  renderer.xr.setFramebufferScaleFactor(framebufferScale);
}
document.body.appendChild(renderer.domElement);

const gpuName = describeGpu(renderer.getContext());

/**
 * 実際に塗っているピクセル数。CSS ピクセルではなくバックバッファの実寸で見る。
 * 2 台の PC で重さを比べるときは、まずこの数字が同じかどうかを確認する。
 */
function describeCanvas() {
  const canvas = renderer.domElement;
  const megapixels = (canvas.width * canvas.height / 1e6).toFixed(1);
  return `${canvas.width}x${canvas.height} (${megapixels}Mpx) dpr ${renderer.getPixelRatio().toFixed(2)}`;
}

// WebGL のコンテキストが飛ぶと画面が固まるだけで何も分からないので拾っておく。
// Pimax のような巨大なレンダーターゲットではメモリ不足で起こりうる。
renderer.domElement.addEventListener('webglcontextlost', (event) => {
  event.preventDefault();
  report('WebGL のコンテキストが失われました。?safe を付けて開き直してください。', true);
});

// VRButton は requestSession と setSession の失敗を握りつぶすので、
// 先に包んでおく。ここを通さないと、セッションの確保に失敗したときに
// 「非同期処理で失敗しました」という中身の無い表示にしかならない。
if (navigator.xr?.requestSession) {
  const requestSession = navigator.xr.requestSession.bind(navigator.xr);
  navigator.xr.requestSession = (...args) => requestSession(...args).catch((error) => {
    requestingSession = false;
    // 「すでにセッションがある」は上の unhandledrejection がもっと具体的な
    // 案内を出すので、ここでは黙って投げ直す（二重に書くと上書き合戦になる）
    if (!/already an active/i.test(String(error?.message ?? error))) {
      fail('VR セッションの要求', error);
    }
    throw error;
  });
}
// Chrome 156 の WebXR Layers (投影レイヤー) は、Pimax の OpenXR と組み合わさると、VR に入ったあと
// 画面の順番が回ってこない (どの WebXR のページも止まる。2026-10-31 に確かめた。Chrome を
// --disable-features=WebXRLayers で起動すると直る)。three.js r186 は XRWebGLBinding に
// createProjectionLayer があると投影レイヤーを使うので、消して、昔からの XRWebGLLayer で描かせる
if (typeof XRWebGLBinding !== 'undefined' && 'createProjectionLayer' in XRWebGLBinding.prototype) {
  try { delete XRWebGLBinding.prototype.createProjectionLayer; } catch { /* 消せないブラウザはそのまま */ }
}
{
  const setSession = renderer.xr.setSession.bind(renderer.xr);
  renderer.xr.setSession = (session) => Promise.resolve(setSession(session)).catch((error) => {
    // ここで投げ直しても VRButton は受けないので、報告して後始末だけする
    requestingSession = false;
    fail('VR セッションの初期化', error);
    try { session?.end?.(); } catch { /* すでに終わっている */ }
  });
}

// 「ENTER VR」ボタンは重い初期化より **先** に出す。
// 後ろに置くと、シーン構築でこけたときにボタンごと出なくなる。
const vrButton = VRButton.createButton(renderer);
vrButton.id ||= 'VRButton';
document.body.appendChild(vrButton);
// VR を使えない端末では「VR NOT SUPPORTED」のボタンを出さない（style.css の no-vr。わけは設定の画面に書く）
/** VR に入れるか（調べ終わるまで null） */
let vrReady = null;
(navigator.xr?.isSessionSupported?.('immersive-vr') ?? Promise.resolve(false)).catch(() => false).then((ok) => {
  vrReady = ok;
  document.body.classList.toggle('no-vr', !ok);
});

// 二度押しよけ。VRButton は requestSession が返るまで内部の currentSession が
// null のままなので、返事を待たずにもう一度押すとセッションを 2 本要求してしまい
// 「There is already an active, immersive XRSession」で落ちる。
// capture で聞いて、VRButton 自身のハンドラより先に握りつぶす。
vrButton.addEventListener('click', (event) => {
  if (renderer.xr.isPresenting) return;   // 終了のクリックはそのまま通す
  if (requestingSession) {
    event.stopImmediatePropagation();
    event.preventDefault();
    return;
  }
  requestingSession = true;
  // ランタイムが無反応のまま返ってこないこともあるので、保険で戻す
  setTimeout(() => { requestingSession = false; }, 10000);
}, true);

const scene = new THREE.Scene();
// 天球が半径 300 あるので far はそれより外に取る
const camera = new THREE.PerspectiveCamera(70, window.innerWidth / window.innerHeight, 0.1, 4000);   // 丘から海の沖まで

window.addEventListener('resize', () => {
  camera.aspect = window.innerWidth / window.innerHeight;
  camera.updateProjectionMatrix();
  renderer.setSize(window.innerWidth, window.innerHeight);
});

window.__vrsample = { renderer, scene, camera, THREE, safeMode, touchMode, version: VERSION };

async function start() {
  // テクスチャを CPU で焼くあいだ画面が止まるので、先に一度描画させる
  report('部屋を焼いています…');
  await new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve)));

  const started = performance.now();
  const world = createWorld(renderer, scene, {
    textureQuality: Number(params.get('quality')) || (safeMode ? 0.25 : touchMode ? 0.5 : 1),
    shadowMapSize: Number(params.get('shadow')) || (touchMode ? 1024 : 2048),
    environment: !safeMode,
    // キャラクターの視線に追わせる。?vrm= で別の VRM に差し替えられる
    camera,
    // ?girl=original で、コードで作るオリジナルのモデル（src/girlmodel.js）
    // どちらも無ければ、説明画面の「女の子の見た目」で選んだモデル（src/girlchoice.js）
    characterUrl: params.get('girl') === 'original' ? 'original' : (params.get('vrm') ?? girlModelUrl(VERSION)),
    wander: params.get('walk') !== 'off',
    sit: params.get('sit') !== 'off',
  });
  const buildMs = Math.round(performance.now() - started);

  // VRM のライセンスはたいてい作者表示（creditNotation）を求めるので、
  // 読み込めたら名前と作者を出しておく。
  world.character?.ready?.then((vrm) => {
    if (!vrm || !creditEl) return;
    const meta = vrm.meta;
    const name = meta.name ?? meta.title ?? 'VRM';
    const authors = meta.authors?.join(', ') ?? meta.author ?? '';
    creditEl.textContent = `キャラクター: ${name}${authors ? ` / ${authors}` : ''}`;
  }).catch(() => {});

  report('操作の準備中…');
  const player = createPlayer(renderer, camera, scene, world, {
    // 歩くときの頭の上下動・左右の振れ（VR の歩きだけにかかる）。既定は切っておく。VR では揺れているのが
    // 自分の目なので、近くの壁や机（家）ほど動いて見え、「移動すると家が動く」と報告された。
    // ?bob=1 で入れる、?bob=0.5 で弱めに入れる
    bobScale: params.has('bob') ? Number(params.get('bob')) || 0 : 0,
    muted: params.has('mute'),
  });
  const desktop = createDesktopControls(renderer, camera, world);
  // スマホのボタン：いまできることだけを、そのときの名前で（touch.js）。kartDrive はこのあとで作るので、呼ばれたときに読む
  const touch = touchMode ? createTouchControls({ isXR: () => renderer.xr.isPresenting, actions: () => touchActions() }) : null;
  // カートの運転（乗り降り・操作・ハンコン・FFB）
  const kartDrive = createKartDrive({ renderer, camera, player, desktop, world, kart: world.karts.player, bike: world.bike, others: [world.seesaw, world.buranko, world.fishing, world.horse, world.carousel, world.ferris, world.coaster, world.cruiser, world.jetski, world.cessna, world.gt3, world.f40, world.diver, ...(world.seats?.list ?? [])].filter(Boolean), analogSteer: () => touch?.steer ?? null, menuOpen: () => Boolean(vrMenu?.open) });
// パットゴルフ：VR は右手のパター、PC は視点を球の後ろへ
// セスナ：機内から見ているあいだ（VR・PC の運転席視点）は、機体を水平のまま見せる（酔いにくいように）
if (world.cessna) world.cessna.firstPerson = () => kartDrive.driving && kartDrive.vehicle === world.cessna && (renderer.xr.isPresenting || kartDrive.view === 'first');
world.golfGame?.bind({ controllers: player.controllers, desktop, isXR: () => renderer.xr.isPresenting });
// ビリヤード：VR は右手のキュー（左手がブリッジ）、PC は視点を手球の後ろへ
world.billiardGame?.bind({ controllers: player.controllers, desktop, isXR: () => renderer.xr.isPresenting });
// 会話の「そろそろいこうか」は、E と同じく立つ
if (world.talk) world.talk.onLeave = () => kartDrive.exit();
const talkEye = new THREE.Vector3();

  // three.js は左右の目が平行に向いている前提で、カリング用にひとつの視錐台を
  // 合成する（WebXRManager の setProjectionFromUnion）。Pimax のようにディスプレイが
  // 内向きに傾いたヘッドセットではこの視錐台が実際より狭くなり、視界の外縁で
  // オブジェクトが早々に消える。
  //
  // シーンが数百オブジェクトあるのでカリング自体は効かせたまま、各ジオメトリの
  // バウンディングスフィアを膨らませて対処する。
  const inflated = new Set();
  scene.traverse((object) => {
    const geometry = object.geometry;
    if (!geometry || inflated.has(geometry)) return;
    inflated.add(geometry);
    if (!geometry.boundingSphere) geometry.computeBoundingSphere();
    if (geometry.boundingSphere) geometry.boundingSphere.radius *= 1.35;
  });

  // それでも外縁が欠けるヘッドセット向けの最終手段
  if (params.get('cull') === 'off') {
    scene.traverse((object) => { object.frustumCulled = false; });
  }

  const debugPanel = createDebugPanel(renderer, player);
  debugPanel.setVisible(params.has('debug'));

  // BGM。?bgm=off で最初から切る、?bgm=0.3 のように数字なら音量。M キーでオン / オフ
  const bgmParam = params.get('bgm');
  const music = createMusic({
    enabled: bgmParam !== 'off',
    volume: bgmParam && !Number.isNaN(Number(bgmParam)) ? Math.min(1, Number(bgmParam)) : 0.35,
  });

  window.addEventListener('keydown', (event) => {
    // カートの運転中は D が右へのハンドルなので、デバッグ表示は切り替えない
    if ((event.key === 'd' || event.key === 'D') && !kartDrive.driving) debugPanel.toggle();
    if (event.key === 'r' || event.key === 'R') world.resetProps();
    if (event.key === 'm' || event.key === 'M') music.toggle();
    // C：乗り物に乗っていないときは、視点の位置を戻す（乗っているあいだは kartdrive.js が視点の切り替えに使う）
    if (event.code === 'KeyC' && !event.repeat && !kartDrive.driving) resetView();
    // 時間帯を順に（昼 → 夕方 → 夜）。夜は公園の奥で花火が上がる
    if (event.key === 't' || event.key === 'T') {
      const key = world.cycleTheme();
      if (key) console.info(`時間帯: ${key}`);
    }
    // 女の子の声を替える（入っている日本語の声を順に。選んだ声は覚えておく）
    if (event.key === 'v' || event.key === 'V') {
      if (vrMenu && !vrMenu.voiceOn) vrMenu.setVoiceOn(true);   // 声を選ぶなら、聞こえるように
      const name = world.voice?.cycleVoice();
      if (name) console.info(`声: ${name}`);
    }
  });

  // VR 中の実測。ヘッドセットを被っている間は画面の文字が読めないので、
  // 抜けた瞬間に「何ピクセル要求されて、何 fps 出ていたか」を残す。
  // Pimax のような広視野機はレンダーターゲットが桁違いに大きくなるので、
  // 重いときはまずこの数字を見る。
  let stats = null;

  renderer.xr.addEventListener('sessionstart', () => {
    sessionStarts += 1;
    requestingSession = false;
    music.unlock();   // ENTER VR を押した操作の続きなので、ここで鳴らし始められる
    document.body.classList.add('xr-presenting');
    closeDialogs();
    // PC で見ていた場所と向きから VR を始める（以前はリグを部屋の原点へ戻していて、
    // ENTER VR を押した場所と VR の中の場所が合わなかった）。頭の姿勢は数フレーム後に取れる
    // ので、そのときに合わせる。カートに乗っているときは、カートの側で運転席に合わせる
    camera.updateMatrixWorld(true);
    const from = camera.getWorldPosition(new THREE.Vector3());
    const look = camera.getWorldDirection(new THREE.Vector3());
    player.reset();
    player.player.position.set(0, 0, 0.9);
    player.alignHeadTo(from.x, from.z, Math.atan2(-look.x, -look.z));

    const layer = renderer.xr.getSession()?.renderState?.baseLayer;
    stats = {
      width: layer?.framebufferWidth ?? 0,
      height: layer?.framebufferHeight ?? 0,
      frames: 0,
      seconds: 0,
      warmup: 1.0,   // 最初の 1 秒はシェーダーのコンパイルが混ざるので捨てる
    };
  });

  renderer.xr.addEventListener('sessionend', () => {
    document.body.classList.remove('xr-presenting');
    player.reset(); // 持ったままのオブジェクトを手放し、PC 操作に戻す
    report(describeSession(stats));
    stats = null;
  });

  // --- VR の診断表示（VR の最中だけ、PC のモニターの左下に出す。?vrdiag か ?debug のとき）---------
  // 実機（Pimax など）でしか起きない不具合（移動しても位置が変わらない・目線合わせが効かない等）を
  // 調べるため、XR の状態・リグと頭の位置・VR のコントローラーとゲームパッドの値を見せる
  let sessionStarts = 0;
  const diagEl = document.createElement('pre');
  diagEl.id = 'vrdiag';
  document.body.appendChild(diagEl);
  // 実機の不具合を調べるときだけ（?vrdiag か ?debug）。遊ぶ人の PC のモニターには出さない（売り物の水準 B5）
  const showDiag = params.has('vrdiag') ? params.get('vrdiag') !== 'off' : params.has('debug');
  let diagIn = 0;
  const f2 = (v) => (Number.isFinite(v) ? v.toFixed(2) : String(v));
  const vec = (v) => `${f2(v.x)}, ${f2(v.y)}, ${f2(v.z)}`;
  function updateDiag(dt) {
    const session = renderer.xr.getSession?.();
    diagEl.style.display = showDiag && (session || renderer.xr.isPresenting) ? 'block' : 'none';
    if (diagEl.style.display === 'none') return;
    diagIn -= dt;
    if (diagIn > 0) return;
    diagIn = 0.2;
    const head = camera.getWorldPosition(new THREE.Vector3());
    const lines = [
      `VR 診断（?vrdiag）`,
      `isPresenting=${renderer.xr.isPresenting} session=${Boolean(session)} sessionstart=${sessionStarts} align=${JSON.stringify(player.alignInfo)}`,
      `rig=${vec(player.player.position)} rigYaw=${f2(player.player.rotation.y)} head=${vec(head)} headLocal=${vec(camera.position)}`,
      `driving=${kartDrive.driving} vehicle=${kartDrive.driving ? kartDrive.vehicle?.kind ?? '?' : '-'}`,
    ];
    for (const [i, src] of [...(session?.inputSources ?? [])].entries()) {
      const g = src.gamepad;
      lines.push(`xr[${i}] ${src.handedness} ${src.targetRayMode} axes=[${g ? [...g.axes].map(f2).join(',') : '-'}] btn=${g ? [...g.buttons].map((b) => (b.pressed ? 1 : 0)).join('') : '-'}`);
    }
    for (const g of [...(navigator.getGamepads?.() ?? [])].filter(Boolean)) {
      lines.push(`pad[${g.index}] ${g.id.slice(0, 40)} map=${g.mapping || '-'} n=${g.buttons.length} axes=[${[...g.axes].map(f2).join(',')}]`);
    }
    const xp = desktop.xrPad;
    lines.push(`vrpad=${desktop.vrPadMode}（auto は VR のコントローラーが無いときだけ） xrControllers=${[...(session?.inputSources ?? [])].filter((x) => x.gamepad).length}`);
    lines.push(`xrPad connected=${Boolean(xp?.connected)} move=${xp ? `${f2(xp.move.x)},${f2(xp.move.y)}` : '-'} look=${xp ? `${f2(xp.look.x)},${f2(xp.look.y)}` : '-'}`);
    diagEl.textContent = lines.join('\n');
  }

  // VR の最中、左目の映像を PC の画面にも映す（?pcview=off で映さない）
  const xrMirror = params.get('pcview') === 'off' ? null : createXrMirror(renderer);

  const timer = new THREE.Timer();
  timer.connect(document); // タブが非表示の間は時間を進めない
  let loopErrors = 0;
  let loopErrorsInARow = 0;
  /** 描画ループの例外を、画面の上に 8 秒だけ小さく出す（?debug のときだけ） */
  function showLoopError(error) {
    // 遊ぶ人には出さない（ループは続くので遊べる）。数と最後の内容は「クレジットとライセンス」の技術情報に書く
    const techEl = document.getElementById('tech');
    if (techEl) {
      const base = techEl.dataset.base ?? techEl.textContent;
      techEl.dataset.base = base;
      techEl.textContent = `${base}\nエラー ${loopErrors} 件（最後：${error?.name ? `${error.name}: ` : ''}${error?.message ?? error}）`;
    }
    if (!params.has('debug')) return;
    const where = String(error?.stack ?? '').split('\n').find((l) => /src\//.test(l))?.trim().replace(/^at /, '') ?? '';
    toast(`エラーが起きました（続けます）：${error?.name ? `${error.name}: ` : ''}${error?.message ?? error}${where ? `\n${where}` : ''}`, { ms: 8000, error: true });
  }
  // 検証用
  window.__vrsample.loopErrors = () => loopErrors;

  /** 最初の 5 分の案内（guide.js）。world ができてから作る */
  let guide = null;
  /** VR の中のメニュー（vrmenu.js）。左手の Y で開け閉め */
  let vrMenu = null;
  /** 画面の地図（map.js）。PC・スマホ */
  let mapScreen = null;
  // 最初のコマに要るシェーダーを先に用意する（描くときに作ると、「はじめる」を押せるようになった直後に数秒固まる）
  await prepareView((k) => report(`景色を用意しています… ${Math.round(k * 100)}%`));
  /** 乗っているあいだ BGM を下げる物：レース（カート・ポケバイ・GT3）・海（クルーザー・ジェットスキー・ダイビング）・ドライブ（カブリオレ） */
  const quietBgm = new Set([world.karts.player, world.bike, world.gt3, world.cruiser, world.jetski, world.diver, world.f40]);
  /** 女の子の声が聞こえているか（声を切っているあいだは、ほかの音を下げない） */
  const voiceHeard = () => Boolean(world.voice?.speaking) && vrMenu?.voiceOn !== false;
  renderer.setAnimationLoop((timestamp) => {
    try {
      timer.update(timestamp);
      const elapsed = timer.getDelta();
      const dt = Math.min(elapsed, 0.05); // フレーム落ち時の飛びを抑える

      // 計測には **クランプ前の実時間** を使う。物理用の dt は 0.05 秒で
      // 頭打ちにしてあるので、それで fps を出すと 20fps より下が測れず、
      // 重さを調べるための表示としては嘘をつくことになる。
      if (stats) {
        if (stats.warmup > 0) stats.warmup -= elapsed;
        else { stats.frames++; stats.seconds += elapsed; }
      }

      player.update(dt);
      desktop.update(dt);
      touch?.update(dt);
      updateActionHint(dt);
      kartDrive.update(dt);
      // 足音は足もとの地面で変える（芝生・砂浜・舗装・木）
      player.footsteps.setSurface(world.surfaceAt(player.player.position.x, player.player.position.z));
      world.update(dt);
      guide?.update(dt);
      vrMenu?.update(dt);
      mapScreen?.update(dt);
      // 女の子がしゃべっているあいだと、レース・海・ドライブのあいだは BGM を下げ、メリーゴーランドの曲が鳴っているあいだは止める
      music.update(dt, { ducked: voiceHeard(), paused: Boolean(world.carousel?.musicPlaying), behind: kartDrive.driving && quietBgm.has(kartDrive.vehicle), theme: world.theme });
      mixer.duckRide(voiceHeard());   // せりふが聞き取れるように、エンジンと風も少し下げる
      debugPanel.update(elapsed);
      updatePerf(elapsed);
      updateDiag(elapsed);

      // 会話の札（VR は目の前に。PC は画面の下の札）
      if (world.talk?.active && kartDrive.driving && kartDrive.vehicle?.kind === 'seat') {
        world.talk.placeVr(kartDrive.vehicle.eye(talkEye), kartDrive.vehicle.state.yaw, renderer.xr.isPresenting);
      }
      // GT3 のルームミラー（運転席から見ているときだけ。VR はいつも運転席）
      // （カブリオレも同じ作りのミラー）
      for (const car of [world.gt3, world.f40]) {
        if (!car?.renderMirror || !MIRROR_ON) continue;
        if (kartDrive.driving && kartDrive.vehicle === car && (renderer.xr.isPresenting || kartDrive.view === 'first')) car.renderMirror(renderer, scene, [world.voice?.bubble]);
        else car.hideMirror();
      }
      renderer.render(scene, camera);
      xrMirror?.update();
      loopErrorsInARow = 0;
    } catch (error) {
      // 1 フレームで例外が起きても、ループは止めない。以前は setAnimationLoop(null) で止めていたので、
      // 一度の例外（スマホの音声合成など）で画面がそのまま固まり、ゲームが先へ進まなくなった。
      // 内容は画面の上に小さく出す（説明画面を閉じていても見えるように）。同じ例外が続くときは 10 秒に 1 回だけ
      loopErrors++;
      loopErrorsInARow++;
      if (loopErrors === 1 || loopErrorsInARow % 600 === 1) {
        console.error('[vrsample] 描画ループ', error);
        showLoopError(error);
      }
      try { renderer.render(scene, camera); } catch { /* 描けなくても、次のフレームでもう一度 */ }
    }
  });

  // こむぎを VR の手でなでられるように
  world.corgi?.setHands(() => player.controllers);
  // 砂浜：VR の手でビーチボールをはたく、PC の F で打つ・貝がらを拾う、看板で行き来する
  world.beach?.setHands(() => player.controllers);
  // VR の最中もゲームパッドで歩く・向きを変える
  player.setPadSource(() => desktop.xrPad);
  // 乗り物に乗っていないときも、ハンコンで歩く（ハンドルで向き、アクセルで前、ブレーキで後ろ）
  player.setWheelSource(() => kartDrive.walkInput());
  desktop.setWheelSource(() => kartDrive.walkInput());
  desktop.onUse = () => Boolean(world.beachUse?.(camera));
  world.onPlayerTravel = (x, y, z, look) => {
    if (renderer.xr.isPresenting) {
      player.player.position.y = y;
      player.alignHeadTo(x, z, Math.atan2(-look.x, -look.z), 1);
    } else {
      camera.position.set(x, y + 1.62, z);
      desktop.controls.target.set(x + look.x * 3, y + 1.3, z + look.z * 3);
      desktop.controls.update();
    }
  };
  /**
   * 視点を戻す（C）：いまいる所にいちばん近い歩ける所の、地面の上の目の高さへ。向きはそのまま。
   * 地面の下にもぐってしまったとき・歩ける範囲の外へ出てしまったときのため。VR はリグを地面へ置いて、頭をそこへ合わせる
   */
  function resetView() {
    const clamp = (x, z) => world.clampToBounds?.(x, z, 0.25) ?? { x, z };
    const ground = (x, z) => world.groundHeight?.(x, z) ?? 0;
    if (renderer.xr.isPresenting) {
      const head = player.headWorldPosition(new THREE.Vector3());
      const q = new THREE.Quaternion();
      player.headWorldQuaternion(q);
      const f = new THREE.Vector3(0, 0, -1).applyQuaternion(q);
      const p = clamp(head.x, head.z);
      player.player.position.y = ground(p.x, p.z);
      player.alignHeadTo(p.x, p.z, Math.atan2(-f.x, -f.z), 1);
      return;
    }
    const c = camera.position;
    const t = desktop.controls.target;
    let fx = t.x - c.x;
    let fz = t.z - c.z;
    const len = Math.hypot(fx, fz) || 1;
    fx /= len;
    fz /= len;
    const p = clamp(c.x, c.z);
    const g = ground(p.x, p.z);
    camera.position.set(p.x, g + 1.62, p.z);
    desktop.controls.target.set(p.x + fx * 3, g + 1.2, p.z + fz * 3);
    desktop.controls.update();
  }
  /**
   * 操作はスマホも PC も同じ形にそろえる：歩く・運転（PC は W A S D。スマホはスティックと、運転中は右下のアクセル・ブレーキ・左下の ◀ ▶）と、右のボタン（PC はスペース）1 つ。
   *   - 歩いているとき：スペース（右の大きいボタン）が「いまできること」になる（打つ・投げる・拾う・乗る・座る…）。
   *     contextAction() がそれを決め、スペースを押すと、その動きのキー（F / E など）に置き換えて送る
   *   - 乗り物：W / S（スマホは右下のアクセル・ブレーキ）、A / D（スマホは左下の ◀ ▶）でハンドル。スペースはサイドブレーキ（潜っているときは上へ）
   * スマホのボタンは touchActions() が決める（{ buttons: 右下, chips: 上の小さいボタン, dpad: 左下の ◀ ▶（運転中） }）
   */
  const btn = (code, key, label, size = 'big', hint) => ({ code, key, label, size, ...(hint ? { hint } : {}) });
  const SIT = new Set(['seat', 'ferris', 'carousel', 'coaster']);
  const LEFT = btn('KeyA', 'a', '◀');
  const RIGHT = btn('KeyD', 'd', '▶');
  /** 歩いているときに、スペースでできること（{ code, key, label, hint }。無ければ null） */
  function contextAction() {
    if (kartDrive.driving) return null;
    const g = world.golfGame;
    if (g?.state === 'play' && g.turn === 'player' && g.phase === 'aim') return btn('Space', ' ', '打つ', 'big', '長押しで強く');
    const b = world.billiardGame;
    if (b?.state === 'play' && b.turn === 'player' && b.phase === 'aim' && !desktop.swing?.holding) return btn('Space', ' ', '突く', 'big', '長押しで強く');
    if (b?.state === 'play' && b.turn === 'player' && b.phase === 'place' && !desktop.swing?.holding) return btn('Space', ' ', '置く', 'big', 'フリーボール');
    const held = desktop.heldKind;
    if (held === 'boomerang') return btn('KeyF', 'f', '投げる', 'big', '長押しで遠く');
    if (desktop.swing?.holding) return btn('Space', ' ', held === 'tennis' ? 'サーブ' : '振る');
    if (held) return btn('KeyF', 'f', '投げる');
    // ビリヤード・パットゴルフの最中（相手の番・球が転がっているあいだ）は、ほかの候補（近くの椅子の「座る」など）を出さない。
    // 出すと、次に突こうとしてスペースを押したときに座ってしまう
    if (b?.state === 'play' || g?.state === 'play') return null;
    const beach = world.beachCanUse?.(camera);
    if (beach) return btn('KeyF', 'f', beach === 'ball' ? '打つ' : '拾う');
    if (desktop.canPick()) return btn('KeyF', 'f', '拾う');
    const near = kartDrive.nearby();
    if (near) {
      const k = near.kind;
      return btn('KeyE', 'e', k === 'seat' ? '座る' : k === 'diver' ? 'もぐる' : k === 'fishing' ? '釣る' : '乗る');
    }
    const sign = world.signNear?.(camera);
    if (sign) return btn('KeyE', 'e', sign.label);
    return null;
  }
  // 砂浜の行き来の看板：近くで E（ハンコンに割り当てた「乗る / 降りる」ボタンも E として届く）を押すと、看板を選んだのと同じ。
  // 乗り物の E（kartdrive.js）より先に見るため capture で受ける。乗っているとき・乗り物が近いときは何もしない
  window.addEventListener('keydown', (e) => {
    if (e.code !== 'KeyE' || e.repeat || e.target?.tagName === 'INPUT') return;
    if (kartDrive.driving || kartDrive.nearby()) return;
    const sign = world.signNear?.(camera);
    if (sign) world.travel(sign.dest);
  }, true);
  /**
   * やめる（PC の Esc・スマホの左上の「やめる」）。乗り物を降りる・席を立つ・潜るのをやめる、
   * ビリヤード・パットゴルフ・テニスをやめる。やめられるものが無ければ null
   */
  function quitAction() {
    if (kartDrive.driving) return () => kartDrive.exit();
    const game = [world.billiardGame, world.golfGame, world.tennisGame].find((g) => g?.active && g.quit);
    return game ? () => game.quit() : null;
  }
  window.addEventListener('keydown', (e) => {
    if (e.code !== 'Escape' || e.repeat || renderer.xr.isPresenting || e.target?.tagName === 'INPUT') return;
    const quit = quitAction();
    if (!quit) return;
    e.preventDefault();
    quit();
  });
  const QUIT = btn('Escape', 'Escape', 'やめる');
  function touchActions() {
    const a = touchActionsFor();
    return quitAction() ? { ...a, quit: QUIT } : a;
  }
  function touchActionsFor() {
    if (kartDrive.driving) {
      const v = kartDrive.vehicle;
      const kind = v?.kind ?? 'kart';
      const view = btn('KeyC', 'c', '視点');
      const gyro = { code: 'gyro', label: touch.gyro ? 'ジャイロ ON' : 'ジャイロ', on: touch.gyro };
      const top = (b) => ({ ...b, row: 'top' });
      const steer = { left: LEFT, right: RIGHT };
      // 右下の下の段は、右から「前へ」（アクセル）・「後ろへ」（ブレーキ）。上の段にサイドブレーキ・シフト
      const pedals = (fwd, back) => [btn('KeyW', 'w', fwd), ...(back ? [btn('KeyS', 's', back)] : [])];
      if (kind === 'diver') {
        return { buttons: [...pedals('進む', '下がる'), top(btn('Space', ' ', '上へ', 'small')), top(btn('KeyG', 'g', '下へ', 'small'))], chips: [view], dpad: steer };
      }
      // 降りる・立つは、左上の「やめる」（PC は Esc。E でも降りられる）
      if (kind === 'seat') return {};
      if (SIT.has(kind)) return { chips: [view] };
      if (kind === 'seesaw') return { buttons: pedals('ける') };
      if (kind === 'buranko') return { buttons: pedals('こぐ', '止める') };
      if (kind === 'fishing') return { buttons: pedals('投げる・巻く') };
      if (kind === 'horse') return { buttons: pedals('進む', '止まる'), chips: [view, gyro], dpad: steer };
      const buttons = pedals('アクセル', 'ブレーキ');
      const chips = [view, gyro];
      if (kind === 'kart' || kind === 'gt3' || kind === 'bike') buttons.push(top(btn('Space', ' ', 'サイド', 'small')));
      // GT3・カブリオレ：シフトは右の上の段（PC は ＞ ＜）、上に AT / MT
      if (kind === 'gt3') { buttons.push(top(btn('KeyX', 'x', 'シフト▲', 'small')), top(btn('KeyZ', 'z', 'シフト▼', 'small'))); chips.push(btn('KeyQ', 'q', 'AT/MT')); }
      return { buttons, chips, dpad: steer };
    }
    // 歩いているとき：右の大きいボタンはスペース（いまできることの名前で）。2 つ目が要るときだけ小さく
    const a = contextAction();
    if (!a) return {};
    const buttons = [{ ...btn('Space', ' ', a.label), ...(a.hint ? { hint: a.hint } : {}) }];
    if (desktop.heldKind === 'boomerang') buttons.push(btn('KeyG', 'g', '右へ投げる', 'small'));
    if (desktop.swing?.holding) {
      if (desktop.canPick()) buttons.push(btn('KeyF', 'f', '拾う', 'small'));
      buttons.push(btn('KeyG', 'g', 'ラケットを置く', 'small'));
    }
    return { buttons };
  }
  // スペース：歩いているときは「いまできること」のキーに置き換えて送る（PC・スマホ共通。押しているあいだ押し続ける）
  let spaceAs = null;
  window.addEventListener('keydown', (e) => {
    if (e.code !== 'Space' || e.repeat || e.fromPad || e.spaceMapped || renderer.xr.isPresenting || e.target?.tagName === 'INPUT') return;
    const a = contextAction();
    if (!a || a.code === 'Space') return;
    e.preventDefault();
    e.stopImmediatePropagation();
    spaceAs = a;
    const ev = new KeyboardEvent('keydown', { code: a.code, key: a.key, bubbles: true });
    window.dispatchEvent(ev);
  }, true);
  window.addEventListener('keyup', (e) => {
    if (e.code !== 'Space' || !spaceAs) return;
    e.stopImmediatePropagation();
    const a = spaceAs;
    spaceAs = null;
    window.dispatchEvent(new KeyboardEvent('keyup', { code: a.code, key: a.key, bubbles: true }));
  }, true);
  // PC：いまできることを、画面の下に小さく出す（スマホは右下のボタンの名前で分かる）。
  // 乗った直後は操作を全部見せ、少したつと keep の付いたものだけにする（hud.js）
  const keyHints = touchMode ? null : createKeyHints();
  const tip = (keys, label, keep = false) => ({ keys, label, keep });
  const STEER = tip(['A', 'D'], 'ハンドル');
  const VIEW = tip(['C'], '視点');
  const OFF = tip(['Esc'], '降りる', true);
  /** 乗り物ごとの操作（kind → 札に出すもの）。この乗り物で本当に効くものだけを書く */
  const RIDE_TIPS = {
    kart: [tip(['W', 'S'], 'アクセル・ブレーキ'), STEER, tip(['スペース'], 'サイド'), VIEW, OFF],
    gt3: [tip(['W', 'S'], 'アクセル・ブレーキ'), STEER, tip(['X', 'Z'], 'シフト'), tip(['Q'], 'AT / MT'), tip(['スペース'], 'サイド'), VIEW, OFF],
    cruiser: [tip(['W', 'S'], '前・後ろ'), tip(['A', 'D'], '舵'), VIEW, OFF],
    jetski: [tip(['W', 'S'], '前・後ろ'), STEER, VIEW, OFF],
    cessna: [tip(['W', 'S'], '上昇・降下'), tip(['A', 'D'], '旋回'), VIEW, OFF],
    cessnaGround: [tip(['W', 'S'], '加速・ブレーキ'), tip(['A', 'D'], '向き'), VIEW, OFF],
    diver: [tip(['W', 'S'], '進む・下がる'), tip(['A', 'D'], '向き'), tip(['スペース'], '上へ', true), tip(['Shift'], '下へ', true), tip(['Esc'], '浜へ戻る', true)],
    horse: [tip(['W', 'S'], '速く・遅く'), tip(['A', 'D'], '向き'), VIEW, OFF],
    seesaw: [tip(['W'], 'ける', true), OFF],
    buranko: [tip(['W', 'S'], 'こぐ・止める', true), OFF],
    fishing: [tip(['W'], '投げる・合わせる・巻く', true), tip(['Esc'], 'やめる', true)],
    seat: [tip(['A', 'D'], '見まわす'), tip(['Esc'], '立つ', true)],
  };
  RIDE_TIPS.bike = RIDE_TIPS.kart;
  const JUST_SIT = [VIEW, OFF];   // 観覧車・メリーゴーランド・コースター
  /** 縦向きのスマホでは運転しにくい乗り物 */
  const WIDE_RIDES = new Set(['kart', 'bike', 'gt3', 'cruiser', 'jetski', 'cessna']);
  let hintIn = 0;
  let hintRide = null;
  function updateActionHint(dt) {
    if ((hintIn -= dt) > 0) return;
    hintIn = 0.2;
    const ride = kartDrive.driving ? kartDrive.vehicle : null;
    const kind = ride ? ride.kind ?? 'kart' : null;
    if (ride !== hintRide) {
      hintRide = ride;
      document.body.classList.toggle('riding', Boolean(ride));   // ほかの遊びの札を隠す（style.css）
      if (ride && touchMode && WIDE_RIDES.has(kind) && window.innerHeight > window.innerWidth) toast('スマホを横向きにすると、運転しやすくなります', { ms: 4000 });
    }
    if (!keyHints) return;
    // 開始画面を開いているあいだは出さない（閉じてから数え始める）
    if (renderer.xr.isPresenting || !overlayEl?.classList.contains('closed')) { keyHints.set('', []); return; }
    if (ride) {
      const key = kind === 'cessna' && ride.onGround ? 'cessnaGround' : kind;
      keyHints.set(key, RIDE_TIPS[key] ?? JUST_SIT, 0.2);
      return;
    }
    const a = contextAction();
    const list = [];
    const aiming = a?.code === 'Space' && (world.golfGame?.state === 'play' || world.billiardGame?.state === 'play');
    if (aiming && a.label !== '置く') list.push(tip(['ドラッグ'], '狙う'));
    if (a) list.push(tip(['スペース'], a.hint ? `${a.label}（${a.hint}）` : a.label, true));
    if (aiming && a.label === '突く') list.push(tip(['↑', '↓', '←', '→'], '突く所'));
    if (desktop.swing?.holding) list.push(tip(['G'], 'ラケットを置く'));
    if (desktop.heldKind === 'boomerang') list.push(tip(['G'], '右へ曲げて投げる'));
    if (quitAction()) list.push(tip(['Esc'], 'やめる', true));
    keyHints.set(aiming ? a.label : desktop.heldKind ?? 'walk', list, 0.2);
  }
  /** ハンコンの設定を開く（設定の画面から。H キーは気づきにくい）。開始画面は、閉じたと覚えずに隠す */
  const openWheelPanel = () => {
    closeDialogs();
    overlayEl?.classList.add('closed');
    releaseFocus();
    kartDrive.openWheelPanel();
  };
  // 最初の 5 分の案内（売り物の水準 B2）：出迎え → キャッチボール → 座って話す → 次の遊び。1 回だけ（?guide=again でもう一度）
  guide = createGuide({
    voice: world.voice,
    catchGame: world.catchGame,
    talk: world.talk,
    overlayOpen: () => !overlayEl?.classList.contains('closed'),
    // 何かで遊んでいるあいだは、案内を隠して待つ（座って話すのは、案内の続き）
    busy: () => (kartDrive.driving ? kartDrive.vehicle?.kind !== 'seat' : [world.billiardGame, world.golfGame, world.tennisGame].some((g) => g?.active)),
    touch: touchMode,
    again: params.get('guide') === 'again',
  });
  // VR の中のメニュー（売り物の水準 B3）：音量・時間帯・操作・VR をやめる
  // 丘の地図（map.js）。PC・スマホは「🗺 マップ」・N キー、VR はメニューの「マップ」。札か地面を選ぶと移る
  const mapImage = createMapImage({ renderer, scene });
  const mapLook = new THREE.Vector3();
  const mapGirl = new THREE.Vector3();
  const mapMarks = () => {
    camera.getWorldPosition(mapGirl);
    const player = { x: mapGirl.x, z: mapGirl.z };
    camera.getWorldDirection(mapLook);
    player.yaw = Math.atan2(-mapLook.x, -mapLook.z);
    const g = world.girlPosition?.(mapGirl);
    return { player, girl: g ? { x: g.x, z: g.z } : null };
  };
  const mapPick = (hit) => {
    // 乗り物に乗っている・座っているなら、降りてから移る（途中で降りたときの片づけは world.onKartExit）
    kartDrive.exit();
    // ビリヤードなどの途中なら、やめてから移る（札や番が、行った先に残らないように）
    for (const g of [world.billiardGame, world.golfGame, world.tennisGame]) if (g?.active) g.quit?.();
    const ok = hit.place
      ? world.mapTravel(hit.place.x, hit.place.z, hit.place.look ?? null, hit.place.travel)
      : world.mapTravel(hit.x, hit.z, null);
    return ok ? true : 'そこへは行けません';
  };
  mapScreen = createMapScreen({ image: mapImage, marks: mapMarks, onPick: mapPick });
  // 閉じるのは N・Esc・×（開いているあいだのキーは dialog.js が受ける）
  window.addEventListener('keydown', (e) => {
    if (e.target?.tagName === 'INPUT' || renderer.xr.isPresenting) return;
    if (e.code === 'KeyN' && !e.repeat) mapScreen.toggle();
  });
  // 「遊べること」の「ここへ行く」：画面を閉じて、その場所へ移る
  screens.onGo = (key) => {
    const place = PLACES.find((p) => p.key === key);
    if (!place) return;
    closeDialogs();
    setOverlay(false);
    const result = mapPick({ place });
    if (typeof result === 'string') toast(result);
  };
  vrMenu = createVrMenu({
    renderer, camera, interactables: world.interactables, theme: () => world.theme, cycleTheme: () => world.cycleTheme(), setSeated: (on) => player.setSeated(on),
    map: { image: mapImage, marks: mapMarks, onPick: mapPick },
    carrier: () => (kartDrive.driving ? player.player : null),
  });
  scene.add(vrMenu.panel);
  // 開始画面の「設定」。中身は VR のメニューと同じ設定
  const settings = createSettings({ levels: vrMenu.levels, setLevel: vrMenu.setLevel, silent: () => vrMenu.silent, setSilent: vrMenu.setSilent, theme: () => world.theme, setTheme: (key) => world.requestTheme(key), resetFriendship: () => world.resetFriendship?.(), openWheel: openWheelPanel, vrReady: () => vrReady });
  const settingsButton = document.getElementById('settings-open');
  if (settingsButton) {
    settingsButton.disabled = false;
    settingsButton.addEventListener('click', () => settings.open());
  }
  Object.assign(window.__vrsample, { mixer, contextAction, updateActionHint, keyHints, toast, screens, world, player, desktop, touch, debugPanel, music, kartDrive, resetView, guide, vrMenu, settings, mapScreen, mapImage });

  // 女の子の声の状態を開始画面に出す。日本語の声が無い端末では、入れ方を案内する
  const voiceStatusEl = document.getElementById('voice-status');
  {
    // 女の子の見た目：選び直したら覚えて、ページを読み込み直す（モデルは起動のときに 1 回だけ読むので）
    const modelEl = document.getElementById('girl-model');
    if (modelEl) {
      for (const m of GIRL_MODELS) modelEl.add(new Option(`${m.label}：${girlPersonality(m.id).name}`, m.id));
      modelEl.value = girlModelId();
      const personalityEl = document.getElementById('girl-personality');
      if (personalityEl) personalityEl.textContent = `性格：${girlPersonality().name}。${girlPersonality().about}（カートと GTレースの走り、せりふ、会話に出ます）`;
      // ?vrm= や ?girl=original で開いているあいだは、そちらが先に効く
      if (params.get('vrm') || params.get('girl') === 'original') modelEl.disabled = true;
      modelEl.addEventListener('change', () => {
        if (setGirlModel(modelEl.value)) {
          const url = new URL(location.href);
          url.searchParams.delete('model');   // URL の指定が残っていると、覚えた選択より先に効いてしまう
          location.replace(url);
        } else {
          const note = document.getElementById('girl-model-note');
          if (note) note.textContent = 'このブラウザでは選択を覚えられないので、入れ替えられませんでした（URL の末尾に ?model=swim か ?model=street を付けると選べます）';
          modelEl.value = girlModelId();
        }
      });
    }
  }

  const voiceCheck = document.getElementById('girl-voice');
  const showVoice = (st) => {
    if (voiceCheck) { voiceCheck.disabled = false; voiceCheck.checked = vrMenu.voiceOn; }
    if (!voiceStatusEl) return;
    const short = (name) => name.replace(/^(Microsoft|Google|Apple)\s+/i, '').replace(/\s*-\s*Japanese.*$/i, '');
    if (!vrMenu.voiceOn) {
      voiceStatusEl.textContent = '女の子の声：切（台詞は吹き出しで出ます）';
    } else if (!st.enabled) {
      voiceStatusEl.textContent = '女の子の声：このブラウザは音声合成に対応していません（台詞は吹き出しで出ます）';
    } else if (st.engine === 'voicevox') {
      // VOICEVOX の利用規約で、声を使うときは「VOICEVOX:キャラクター名」の表記が要る
      voiceStatusEl.textContent = `女の子の声：${st.credit}　V キーで替えられます`;
    } else if (st.japanese) {
      voiceStatusEl.textContent = `女の子の声：${short(st.name)}（日本語）　V キーで替えられます`;
    } else if (st.searching) {
      voiceStatusEl.textContent = '女の子の声：日本語の声を探しています…';
    } else {
      voiceStatusEl.textContent = '女の子の声：日本語の声が見つかりません。台詞は吹き出しだけになります。'
        + 'Windows なら［設定］→［時刻と言語］→［言語と地域］→［日本語］の［言語のオプション］で'
        + '「音声合成」を追加するか、Microsoft Edge / Google Chrome で開いてください。';
    }
    voiceStatusEl.style.color = vrMenu.voiceOn && st.enabled && !st.japanese && !st.searching ? 'var(--warn)' : '';
  };
  world.voice?.onStatus(showVoice);
  vrMenu.onVoiceChange = () => { if (world.voice) showVoice(world.voice.status); };
  voiceCheck?.addEventListener('change', () => { vrMenu.setVoiceOn(voiceCheck.checked); voiceCheck.blur(); });

  // 実測表示（?perf / ?debug）
  const showPerf = params.has('perf') || params.has('debug');
  let perfTimer = 0;
  let perfFrames = 0;
  let perfSeconds = 0;
  if (perfEl && showPerf) perfEl.hidden = false;

  function updatePerf(dt) {
    if (!perfEl || !showPerf || renderer.xr.isPresenting) return;
    perfFrames++;
    perfSeconds += dt;
    perfTimer += dt;
    if (perfTimer < 0.5) return;

    const fps = perfFrames / perfSeconds;
    perfEl.textContent = `${fps.toFixed(0)} fps\n${describeCanvas()}\n${gpuName}`;
    perfTimer = 0;
    perfFrames = 0;
    perfSeconds = 0;
  }

  // 起動状況の表示。生成時間・画面の大きさ・GPU の名前は遊ぶ人には要らないので、「クレジットとライセンス」の
  // 中の技術情報へ回す（売り物の水準 B1）。?debug / ?perf のときは、題の下にも出す
  const tech = `生成 ${buildMs}ms${safeMode ? ' / safe' : ''} / ${describeCanvas()} / ${gpuName}`;
  const techEl = document.getElementById('tech');
  if (techEl) techEl.textContent = `技術情報：${tech}`;
  const suffix = params.has('debug') || params.has('perf') ? `\n${tech}` : '';
  if (navigator.xr?.isSessionSupported) {
    navigator.xr.isSessionSupported('immersive-vr').then((supported) => {
      report((supported
        ? 'VR に入れます（画面の下の「ENTER VR」）。'
        : '') + suffix);
    }).catch(() => {
      report(suffix);
    });
  } else {
    report(suffix);
  }
  // 「はじめる」：読み込みが済んだら押せる。押すと開始画面を閉じる（I キー・左上の「☰ メニュー」でまた開ける）
  const startButton = document.getElementById('start');
  if (startButton) {
    startReady = true;
    labelStart();
    startButton.addEventListener('click', () => setOverlay(false));
  }
  appStarted = true;
}

start().catch((error) => fail('シーンの構築', error));
