import * as THREE from 'three';
import { RectAreaLightUniformsLib } from 'three/addons/lights/RectAreaLightUniformsLib.js';
import { ROOM } from './room.js';
import { THEMES, DEFAULT_THEME } from './themes.js';
import { foliageLight } from './foliage.js';
import { distinctMeshes, only, unready } from './shaderprep.js';

/**
 * ライティングと環境マップ。写実性のほとんどはここで決まる。
 *
 * 組み合わせは 4 つ。
 *
 * 1. 太陽（DirectionalLight）… 影を落とす唯一の外光。窓から斜めに差し込んで
 *    床に光の帯を作る。室内の写実はこの「光の帯」が出るかどうかが大きい。
 * 2. 窓の面光源（RectAreaLight）… 窓から見える空そのもの。点光源や平行光では
 *    出せない、窓際だけ柔らかく明るい減衰を作る。影は落とせない。
 * 3. 室内灯（PointLight）… 夜のための主光源。
 * 4. 環境マップ（PMREM）… 部屋自体をキューブマップに焼いて scene.environment に
 *    戻す。壁の照り返しが金属やクリアコートに映り込むようになり、間接光を
 *    ベイクしたのに近い効果が、アセットなしで得られる。
 *
 * 環境マップは 2 枚。室内用（部屋の中から焼く）と屋外用（庭の上から、家を隠して空・丘・海・遠景を焼く）。
 * 前は室内用の 1 枚を外の物にもかけていたので、夜の庭が室内灯の色で照らされ、海や金属が部屋の中を映していた。
 * プレイヤーが家の外にいるあいだは屋外用、中にいるあいだは室内用を scene.environment にする（setInside）。
 * 海のように、いつも空を映すべき物は、屋外用を素材に直接持たせる（outdoorMaterials）。
 * 屋外用を焼くあいだは、家を隠し（outdoorHide）、海などを NaN の出ない簡単な素材に替える（outdoorSwap）。
 * 2 枚の大きさは揃える（PMREM の大きさが変わるとシェーダーを作り直し、入れ替えのたびにカクつく）。
 */

// 壊れた値（NaN・無限大）を、どの素材からも出さない。海の照り返しなどが、浅い角度でまれに NaN を出す。画面では 1 画素の
// 黒い点で済むが、環境マップに焼き込むと世界じゅうが真っ黒になる。isnan() は最適化で消されることがあるので、min / max で止める
// （最初の素材をコンパイルする前に書き換える必要があるので、読み込んだときに行う）
THREE.ShaderChunk.opaque_fragment += '\ngl_FragColor.rgb = min( max( gl_FragColor.rgb, vec3( 0.0 ) ), vec3( 1000.0 ) );\ngl_FragColor.a = min( max( gl_FragColor.a, 0.0 ), 1.0 );\n';
const ENV_SIZE = 256;
// 環境マップを撮る位置。人が立つあたりの目の高さ
const ENV_PROBE = new THREE.Vector3(0, 1.5, -1.0);
// 屋外用を撮る位置：庭の上、テニスコートの手前（家・丘・海のどれからも近すぎない）
const OUTDOOR_PROBE = new THREE.Vector3(0, 6, -18);

/**
 * @param {THREE.WebGLRenderer} renderer
 * @param {THREE.Scene} scene
 * @param {object} options
 * @param {import('./room.js').createRoom extends never ? never : any[]} options.windows 窓の開口
 * @param {any[]} options.lampSockets 室内灯の位置
 * @param {object} options.skyUniforms 天球シェーダーの uniforms
 * @param {number} [options.shadowMapSize]
 */
export function createLighting(renderer, scene, {
  windows, lampSockets, skyUniforms, shadowMapSize = 4096, environment = true,
  outdoorHide = () => [], outdoorSwap = [], outdoorMaterials = [], alsoWarm = () => [],
}) {
  RectAreaLightUniformsLib.init();

  // --- 太陽 ---------------------------------------------------------------
  const sun = new THREE.DirectionalLight(0xffffff, 1);
  sun.castShadow = true;
  sun.shadow.mapSize.set(shadowMapSize, shadowMapSize);

  // 影のカメラは「部屋 + 窓のすぐ外」だけを覆う。公園の奥まで入れると
  // テクセルが粗くなって室内の影がぼやけるので、ここは欲張らない。
  const half = 11;
  sun.shadow.camera.left = -half;
  sun.shadow.camera.right = half;
  sun.shadow.camera.top = half;
  sun.shadow.camera.bottom = -half;
  sun.shadow.camera.near = 1;
  sun.shadow.camera.far = 70;
  sun.shadow.bias = -0.0002;
  // normalBias は面に沿って少し押し出す。塗り壁のような平らで大きい面の
  // シャドウアクネに効く（bias だけで消そうとすると影が浮いてしまう）
  sun.shadow.normalBias = 0.022;
  sun.target.position.set(0, 0.9, -3.0);
  scene.add(sun);
  scene.add(sun.target);

  // --- 窓の面光源 ---------------------------------------------------------
  const windowLights = windows.map((spec) => {
    const light = new THREE.RectAreaLight(0xffffff, 1, spec.width * 0.95, spec.height * 0.95);
    // 開口のわずかに内側に置く。壁と同一面だと自分の壁を照らしてしまう
    light.position.copy(spec.center).addScaledVector(spec.normal, 0.02);
    light.lookAt(
      spec.center.x + spec.normal.x * 2,
      spec.center.y - 0.35,
      spec.center.z + spec.normal.z * 2,
    );
    scene.add(light);
    return light;
  });

  // --- 環境光（薄く敷くだけ。主役は環境マップ） ---------------------------
  const hemisphere = new THREE.HemisphereLight(0xffffff, 0x444444, 0.4);
  hemisphere.position.set(0, ROOM.height, 0);
  scene.add(hemisphere);

  // --- 室内灯 -------------------------------------------------------------
  // distance は付けない。three.js の distance は「そこで 0 になる」窓関数なので、
  // 部屋より短く取ると壁の途中に光の切れ目がはっきり出てしまう。
  // 物理的に正しい逆二乗（decay = 2）だけに任せる。
  const lamps = lampSockets.map((socket) => {
    if (socket.type === 'spot') {
      const light = new THREE.SpotLight(0xffd9a8, 0, 0, socket.angle, socket.penumbra, 2);
      light.position.copy(socket.position);
      light.target.position.copy(socket.target);
      light.castShadow = true;
      light.shadow.mapSize.set(2048, 2048);
      light.shadow.camera.near = 0.2;
      light.shadow.camera.far = 8;
      light.shadow.bias = -0.0005;
      light.shadow.normalBias = 0.02;
      light.shadow.focus = 1;
      scene.add(light);
      scene.add(light.target);
      return { light, socket };
    }

    const light = new THREE.PointLight(0xffd9a8, 0, 0, 2);
    light.position.copy(socket.position);
    scene.add(light);
    return { light, socket };
  });

  // 室内灯と一緒に、光源として数えたり外したりする物（車のヘッドライト）。明るさは持ち主が決める
  const lampLights = lamps.map(({ light }) => light);
  function follow(light) {
    lampLights.push(light);
    light.visible = lampsOn(currentTheme);
  }

  // --- 環境マップ ---------------------------------------------------------
  const pmrem = new THREE.PMREMGenerator(renderer);
  pmrem.compileCubemapShader();
  // 真っ黒の環境マップ。「環境マップなし」で焼く代わりに使う（照り返しが 0 なのは同じ）。なしにすると素材のシェーダーが
  // 別の種類になり、時間帯を替えるたびに 100 個以上を作って固まっていた
  const blankTarget = environment ? pmrem.fromScene(new THREE.Scene(), 0, 0.1, 10, { size: ENV_SIZE }) : null;
  let envTarget = null;
  let outdoorTarget = null;
  let inside = true;

  /**
   * 焼いた環境マップに、壊れた値（NaN・無限大）が無いか。1 つでもあると、ぼかしで広がって、照らされた物が真っ黒になる。
   * half float は、指数の 5 ビットがすべて 1 なら NaN か無限大。読み出しは時間帯を替えたときだけなので、重さは問題にならない
   */
  let envPixels = null;
  function envIsClean(target) {
    if (target.texture.type !== THREE.HalfFloatType) return true;
    const { width, height } = target;
    const size = width * height * 4;
    if (envPixels?.length !== size) envPixels = new Uint16Array(size);
    renderer.readRenderTargetPixels(target, 0, 0, width, height, envPixels);
    for (let i = 0; i < size; i++) if ((envPixels[i] & 0x7c00) === 0x7c00) return false;
    return true;
  }

  /**
   * 1 枚焼いて検査する。壊れていたら、前の環境マップを当てずにもう一度だけ焼く。それでも壊れていたら null
   * （呼ぶ側は、前の正常な 1 枚を使い続ける）
   */
  function bakeClean(from, far, position) {
    for (const environmentMap of from ? [from, blankTarget.texture] : [blankTarget.texture]) {
      scene.environment = environmentMap;
      // 影も、いまの光で描き直してから焼く。前の時間帯の影のままだと、ランプの光が照り返しに入らず、昼から夜へ
      // 切り替えたときだけ部屋が暗くなっていた（夕方を通ると明るい、というように、切り替える順で変わった）
      renderer.shadowMap.needsUpdate = true;
      const target = pmrem.fromScene(scene, 0, 0.1, far, { size: ENV_SIZE, position });
      if (envIsClean(target)) return target;
      target.dispose();
    }
    console.warn('[vrsample] 環境マップに壊れた値が入ったので、前のものを使います');
    return null;
  }

  /**
   * 部屋と外をキューブマップに焼き直して、環境マップにする。
   * 照明を変えたら呼ぶ。数フレームぶんのコストがかかるので毎フレームは不可。
   */
  function refreshEnvironment() {
    // 切り分け用に丸ごと飛ばせるようにしておく（?safe）。
    // ここはキューブマップを 6 面ぶん描くので、環境によっては最初に疑う場所。
    if (!environment) return;
    // 焼くあいだだけ素材を替える物（海：遠くの海面を光の計算つきで描くと、ところどころ NaN の画素が出て、
    // PMREM のぼかしで環境マップ全体に広がる。光を使わない素材にし、色はテーマから決める（tint）。
    // 室内用でも替える：窓の外の海の NaN が入り、次の室内用へも持ち越して、真っ黒のまま戻らなくなっていた
    const swapped = outdoorSwap.map(([o]) => [o, o.material]);
    for (const [o, m, tint] of outdoorSwap) { if (tint) tint(m, THEMES[currentTheme ?? DEFAULT_THEME]); o.material = m; }
    const hidden = [];
    const lights = [];
    let room = null;
    let outdoor = null;
    try {
      // 室内用：前の室内用を当てたまま焼く（2 回まわすと 1 バウンスぶん間接光が乗る）。天球まで入るように far を大きく取る
      room = bakeClean(envTarget?.texture ?? null, 1000, ENV_PROBE);
      // 屋外用：家（壁・屋根・ビリヤードの部屋）を隠して、空・丘・海・遠景だけを撮る。
      // 環境マップなしで焼く（空の明るさと直接の光だけ。外の物の照り返しは小さいので見た目は変わらない）
      hidden.push(...outdoorHide().filter((o) => o && o.visible));
      // 家の中の明かり（ビリヤードの台のランプ）は、消すだけにして数は変えない。数が変わると、シェーダーが作り直しになる
      for (const o of hidden) o.traverseVisible((light) => { if (light.isLight) lights.push({ light, parent: light.parent, intensity: light.intensity }); });
      for (const { light } of lights) { scene.attach(light); light.intensity = 0; }
      for (const o of hidden) o.visible = false;
      outdoor = bakeClean(null, 3000, OUTDOOR_PROBE);
    } finally {
      for (const o of hidden) o.visible = true;
      for (const { light, parent, intensity } of lights) { parent.attach(light); light.intensity = intensity; }
      for (const [o, m] of swapped) o.material = m;
    }
    if (room) { envTarget?.dispose(); envTarget = room; }
    if (outdoor) { outdoorTarget?.dispose(); outdoorTarget = outdoor; }
    for (const m of outdoorMaterials) { m.envMap = outdoorTarget?.texture ?? null; m.needsUpdate = true; }
    scene.environment = (inside ? envTarget : outdoorTarget)?.texture ?? null;
  }
  /** 屋外では、空の光を強めて日陰を持ち上げる（室内の明るさは変えない） */
  function applyPlace() {
    const theme = THEMES[currentTheme ?? DEFAULT_THEME];
    scene.environmentIntensity = inside ? 1 : (theme.outdoor?.environment ?? 1);
    hemisphere.intensity = inside ? theme.ambientIntensity : (theme.outdoor?.ambient ?? theme.ambientIntensity);
  }
  /** プレイヤー（カメラ）が家の中にいるか。中なら室内用、外なら屋外用の環境マップにする */
  function setInside(value) {
    if (value === inside) return;
    inside = value;
    if (envTarget && outdoorTarget) scene.environment = (inside ? envTarget : outdoorTarget).texture;
    applyPlace();
  }

  // --- ランプの明かりの用意 -------------------------------------------------
  // ランプが灯ると光源の数が変わり、three.js はほとんどの素材のシェーダーを作り直す（約 300 個）。描くときに 1 つずつ
  // 作ると、初めて昼から夕方へ切り替えたときに数十秒固まる。先に少しずつ頼んでおき（WebGL が裏で作る）、
  // できてから切り替える。環境マップに焼くときは、トーンマッピングなしの、また別のシェーダーになる。
  let warmed = false;    // 反対の明かりのシェーダーが、すべて頼んである
  let queue = null;
  const warmTarget = new THREE.WebGLRenderTarget(4, 4, { type: THREE.HalfFloatType, colorSpace: THREE.LinearSRGBColorSpace });
  const lampsOn = (key) => (THEMES[key] ?? THEMES[DEFAULT_THEME]).lampIntensity > 0.01;

  /** シェーダーが別になる組み合わせごとに、見えている物（と、alsoWarm の入れ物の中）を 1 つずつ */
  function listMaterials() {
    const meshes = [];
    const add = (o) => { if (o.material && o.layers.mask !== 0) meshes.push(o); };
    scene.traverseVisible(add);
    for (const root of alsoWarm()) for (const o of root.children) o.traverseVisible(add);
    return distinctMeshes(meshes);
  }

  /** 反対の明かりと、いまの明かりの、それぞれ画面用と、環境マップに焼く用 */
  function compileOne(object, camera, on, visible) {
    const one = only(object);
    const target = renderer.getRenderTarget();
    const { toneMapping } = renderer;
    try {
      for (const light of lampLights) light.visible = on;
      renderer.compile(one, camera, scene);
      renderer.setRenderTarget(warmTarget);
      renderer.toneMapping = THREE.NoToneMapping;
      renderer.compile(one, camera, scene);
      lampLights.forEach((light, i) => { light.visible = visible[i]; });
      renderer.compile(one, camera, scene);
      renderer.setRenderTarget(target);
      renderer.toneMapping = toneMapping;
      renderer.compile(one, camera, scene);
    } finally {
      lampLights.forEach((light, i) => { light.visible = visible[i]; });
      renderer.toneMapping = toneMapping;
      renderer.setRenderTarget(target);
    }
  }
  /**
   * いまと反対の明かり（昼ならランプあり）のシェーダーを、budget ミリ秒ぶんだけ頼む。毎コマ呼ぶ。
   * まだできていない物が waiting 個より多いあいだは、次を頼まない（たまると、描くのに要る物まで待たされて引っかかる）
   */
  function warm(camera, budget, waiting) {
    if (warmed) return;
    if (unready(renderer) > waiting) return;
    queue ??= listMaterials();
    const until = performance.now() + budget;
    const on = !lampsOn(currentTheme);
    const visible = lampLights.map((light) => light.visible);
    try {
      while (queue.length && performance.now() < until) compileOne(queue.pop(), camera, on, visible);
    } catch (error) {
      queue = [];   // 用意できなくても、切り替えるときに作られる
      console.warn('[vrsample] シェーダーの用意', error);
    }
    if (!queue.length) warmed = true;
  }

  /** 時間帯 key へ、固まらずに切り替えられるか */
  function canSwitch(key) {
    if (lampsOn(key) === lampsOn(currentTheme)) return true;
    return warmed && renderer.info.programs.every((p) => p.isReady());
  }

  // --- テーマ適用 ---------------------------------------------------------
  let currentTheme = null;
  const sunDirection = new THREE.Vector3();

  function setTheme(key, { refresh = true } = {}) {
    const theme = THEMES[key] ?? THEMES[DEFAULT_THEME];
    if (currentTheme && lampsOn(key) !== lampsOn(currentTheme)) warmed = true;   // 両方の明かりで描いた
    currentTheme = THEMES[key] ? key : DEFAULT_THEME;

    sunDirection.fromArray(theme.sunDirection).normalize();
    sun.position.copy(sun.target.position).addScaledVector(sunDirection, 30);
    sun.color.setHex(theme.sunColor);
    sun.intensity = theme.sunIntensity;

    for (const light of windowLights) {
      light.color.setHex(theme.windowColor);
      light.intensity = theme.windowIntensity;
    }

    hemisphere.color.setHex(theme.ambientSky);
    hemisphere.groundColor.setHex(theme.ambientGround);
    foliageLight.ambient.value.fromArray(theme.outdoor?.foliageAmbient ?? [0, 0, 0]);
    foliageLight.through.value.fromArray(theme.outdoor?.foliageThrough ?? [0, 0, 0]);

    for (const { light, socket } of lamps) {
      light.color.setHex(theme.lampColor);
      light.intensity = socket.intensity * theme.lampIntensity;
      if (socket.material) {
        socket.material.emissive.setHex(theme.lampColor);
        socket.material.emissiveIntensity = theme.lampIntensity * 1.6;
      }
    }

    // 消えているライトのシャドウマップを毎フレーム焼いても意味がない
    for (const light of lampLights) light.visible = lampsOn(currentTheme);

    skyUniforms.topColor.value.setHex(theme.skyTop);
    skyUniforms.bottomColor.value.setHex(theme.skyBottom);
    skyUniforms.horizonColor?.value.setHex(theme.fog);
    // 太陽（夜は月）の円盤・光の輪・地平線の帯・星。円盤は照明の太陽と同じ向き
    const s = theme.sky;
    if (s && skyUniforms.sunDir) {
      skyUniforms.sunDir.value.copy(sunDirection);
      skyUniforms.skyPow.value = s.pow;
      skyUniforms.discColor.value.setHex(s.disc);
      skyUniforms.discRadius.value = s.discRadius;
      skyUniforms.discSoft.value = s.discSoft;
      skyUniforms.discGain.value = s.discGain ?? 1;
      skyUniforms.moon.value = s.moon ? 1 : 0;
      skyUniforms.glowColor.value.setHex(s.glow);
      skyUniforms.glowPow.value = s.glowPow;
      skyUniforms.bandColor.value.setHex(s.band);
      skyUniforms.stars.value = s.stars;
      // 雲（色・影の色・量）
      skyUniforms.cloudColor.value.setHex(s.cloud ?? 0xffffff);
      skyUniforms.cloudShade.value.setHex(s.cloudShade ?? 0xb8c4d4);
      skyUniforms.cloudAmount.value = s.clouds ?? 0;
    }

    if (!scene.fog) scene.fog = new THREE.Fog(theme.fog, theme.fogNear, theme.fogFar);
    scene.fog.color.setHex(theme.fog);
    scene.fog.near = theme.fogNear;
    scene.fog.far = theme.fogFar;

    renderer.toneMappingExposure = theme.exposure;

    // 環境マップは室内の明るさで焼く（場所ごとの強さは、焼いたあとで掛ける）
    scene.environmentIntensity = 1;
    hemisphere.intensity = theme.ambientIntensity;
    if (refresh) refreshEnvironment();
    applyPlace();
    renderer.shadowMap.needsUpdate = true;
  }

  function dispose() {
    if (envTarget) envTarget.dispose();
    if (outdoorTarget) outdoorTarget.dispose();
    pmrem.dispose();
    warmTarget.dispose();
    blankTarget?.dispose();
  }

  /**
   * 影を落とす範囲の中心を移す。影のカメラは ±11m しか覆わないので、
   * プレイヤーが庭の奥のテニスコートへ出たら、そちらへ寄せる。
   * 動かすのは境目をまたいだときだけ（毎フレーム動かすと影がちらつく）
   */
  const shadowFocus = sun.target.position.clone();
  const baseFocusY = shadowFocus.y;
  /** 影を落とす範囲の真ん中。y は地面の高さ（崖の下の砂浜は -25m。既定は丘の上の 0） */
  function setShadowFocus(x, z, y = baseFocusY) {
    if (Math.hypot(x - shadowFocus.x, z - shadowFocus.z) < 0.01 && Math.abs(y - shadowFocus.y) < 0.01) return;
    const offset = sun.position.clone().sub(sun.target.position);
    shadowFocus.set(x, y, z);
    sun.target.position.copy(shadowFocus);
    sun.position.copy(shadowFocus).add(offset);
    sun.target.updateMatrixWorld();
  }

  /**
   * 影を描き直す（1 コマに 1 回呼ぶ）。毎コマ描く：1 コマおきにすると、動いている女の子に 1 つ前の影が重なって、
   * 体がちらついて（細かく揺れて）見えた。ミラーなど、同じコマの中で 2 度描くときの描き直しだけを省く
   */
  function tickShadow() {
    renderer.shadowMap.autoUpdate = false;
    renderer.shadowMap.needsUpdate = true;
  }

  return {
    sun,
    windowLights,
    lamps,
    setTheme,
    warm,
    /** 裏での用意が済んだか */
    get prepared() { return warmed && unready(renderer) === 0; },
    canSwitch,
    follow,
    setShadowFocus,
    tickShadow,
    refreshEnvironment,
    setInside,
    get inside() { return inside; },
    getTheme: () => currentTheme,
    dispose,
  };
}
