import { comfort, saveComfort, STANDING_EYE } from './comfort.js';
import * as THREE from 'three';
import { createFootsteps } from './audio.js';
import { VR_GRIP } from './tennis.js';

const MOVE_SPEED = 1.45;        // m/s（室内なので歩く速さくらいに）
const ACCELERATION = 8.0;       // m/s^2 歩き出し
const DECELERATION = 11.0;      // m/s^2 止まるほうが速い
const SNAP_ANGLE = Math.PI / 6; // 30度
const SMOOTH_TURN = 2.0;         // rad/s（なめらか旋回の、いっぱいに倒したときの速さ）
const WHEEL_TURN = 1.1;         // rad/s ハンコンで歩くとき、ハンドルいっぱいで回る速さ（約 63°/s）
const WHEEL_BACK = 0.7;         // ハンコンのブレーキで後ろへ歩く速さ（前の何倍か）
const DEADZONE = 0.25;

// 歩容。人が歩くとき頭は 1 歩ごとに 2〜3cm 沈む。これが無いと、
// どれだけ床を作り込んでも「滑っている」「浮いている」ようにしか感じられない。
const STEP_LENGTH = 0.72;       // m 1 歩の歩幅（毎分 120 歩あたりになる）
const BOB_HEIGHT = 0.022;       // m 頭の上下動
const BOB_SWAY = 0.008;         // m 左右の振れ（VR では大きくすると酔う）

const UP = new THREE.Vector3(0, 1, 0);

// 投げる。手の速度は 1 フレームの差分だとぶれが大きく、離す瞬間には手が
// もう減速しはじめていることが多い（実際に投げると弱く、方向もばらつく）。
// 直近のフレームを覚えておき、いちばん速かった 3 フレームの平均を使う。
const VELOCITY_FRAMES = 12;   // 90Hz で 0.13 秒。振り切ってから離しても、いちばん速いところが残る
/** 手に重さが無いぶん、実際の腕の振りより弱く感じる。そのぶんを少し足す */
const THROW_GAIN = 1.15;
const THROW_MAX = 14;
/** 飛んできたボールがこの距離より手の近くを通れば、その手に収まる（m） */
const HAND_CATCH_RADIUS = 0.2;

/**
 * コントローラーの見た目（簡単なグリップ形状）。
 * 外部アセットを読み込まずに済むよう自前で組み立てる。
 */
function buildControllerMesh() {
  const group = new THREE.Group();
  const material = new THREE.MeshStandardMaterial({ color: 0x20263c, roughness: 0.4, metalness: 0.5 });

  const body = new THREE.Mesh(new THREE.SphereGeometry(0.035, 20, 12), material);
  body.scale.set(1, 1, 1.4);
  group.add(body);

  const handle = new THREE.Mesh(new THREE.CapsuleGeometry(0.018, 0.08, 6, 12), material);
  handle.position.set(0, -0.05, 0.02);
  handle.rotation.x = -0.35;
  group.add(handle);

  const ring = new THREE.Mesh(
    new THREE.TorusGeometry(0.045, 0.006, 8, 24),
    new THREE.MeshStandardMaterial({ color: 0x8ef0ff, emissive: 0x2ea8c4, roughness: 0.3 }),
  );
  ring.rotation.x = Math.PI / 2;
  ring.position.z = -0.01;
  group.add(ring);

  return group;
}

/**
 * ポインター用のレーザー。長さは毎フレームスケールで調整する。
 */
function buildPointer() {
  const group = new THREE.Group();
  group.name = 'pointer';

  const geometry = new THREE.BufferGeometry().setFromPoints([
    new THREE.Vector3(0, 0, 0),
    new THREE.Vector3(0, 0, -1),
  ]);
  const line = new THREE.Line(
    geometry,
    new THREE.LineBasicMaterial({ color: 0x8ef0ff, transparent: true, opacity: 0.8 }),
  );
  line.name = 'pointerLine';
  line.frustumCulled = false; // 視錐台を合成できないヘッドセット対策（main.js のコメント参照）
  group.add(line);

  // 先端のドットはレーザーの兄弟にしておく（線のスケールで潰れないように）
  const dot = new THREE.Mesh(
    new THREE.SphereGeometry(0.012, 12, 8),
    new THREE.MeshBasicMaterial({ color: 0x8ef0ff }),
  );
  // 板（onTop）の上でも隠れないよう、板（renderOrder 6）のあとに描く
  dot.material.transparent = true;
  dot.renderOrder = line.renderOrder = 7;
  dot.name = 'pointerDot';
  dot.frustumCulled = false;
  group.add(dot);

  group.userData.setLength = (distance, hit, onTop = false) => {
    line.material.depthTest = dot.material.depthTest = !onTop;
    line.scale.z = distance;
    dot.position.z = -distance;
    dot.visible = hit;
  };

  return group;
}

/**
 * 足元の影。
 *
 * VR で下を見たときに体が無いと、自分が床の上にいるという手がかりが
 * まったく無い。太陽で落とす本物の影はプレイヤーには付けられない（体の
 * ジオメトリが無い）ので、柔らかい楕円を頭の真下に敷く。
 */
function buildGroundShadow() {
  const canvas = document.createElement('canvas');
  canvas.width = 128;
  canvas.height = 128;
  const ctx = canvas.getContext('2d');
  const gradient = ctx.createRadialGradient(64, 64, 0, 64, 64, 64);
  gradient.addColorStop(0, 'rgba(0, 0, 0, 0.5)');
  gradient.addColorStop(0.5, 'rgba(0, 0, 0, 0.22)');
  gradient.addColorStop(1, 'rgba(0, 0, 0, 0)');
  ctx.fillStyle = gradient;
  ctx.fillRect(0, 0, 128, 128);

  const mesh = new THREE.Mesh(
    new THREE.PlaneGeometry(0.85, 0.85),
    new THREE.MeshBasicMaterial({
      map: new THREE.CanvasTexture(canvas),
      transparent: true,
      depthWrite: false,
      toneMapped: false,
    }),
  );
  mesh.name = 'groundShadow';
  mesh.rotation.x = -Math.PI / 2;
  mesh.position.y = 0.012;
  mesh.renderOrder = 1;
  mesh.frustumCulled = false;
  mesh.visible = false;
  return mesh;
}

/**
 * プレイヤーリグ（カメラ + 両手コントローラー）を作り、
 * つかむ・押す・移動する操作をまとめて面倒を見る。
 *
 * @param {THREE.WebGLRenderer} renderer
 * @param {THREE.PerspectiveCamera} camera
 * @param {THREE.Scene} scene
 * @param {ReturnType<import('./world.js').createWorld>} world
 */
export function createPlayer(renderer, camera, scene, world, { bobScale = 1, muted = false } = {}) {
  const player = new THREE.Group();
  player.name = 'player';
  scene.add(player);

  // 歩容の揺れ用に 1 段はさむ。player.position を直接触ると、移動・
  // スナップターン・壁の押し戻しと取り合いになるので、揺れは子側で持つ。
  // カメラも手もこの下にぶら下げるので、体ごと沈む動きになる。
  const bob = new THREE.Group();
  bob.name = 'bob';
  player.add(bob);
  bob.add(camera);

  // 視野しぼり（快適設定）：歩く・なめらかに回るあいだ、視野の外側を暗くする。頭のまわりの球の内側に描く
  // （目の前の板だと、左右の目で見え方がずれる）。正面 ±35° は透明、±70° より外は黒
  const vignette = new THREE.Mesh(
    new THREE.SphereGeometry(0.3, 32, 16),
    new THREE.ShaderMaterial({
      uniforms: { strength: { value: 0 } },
      vertexShader: 'varying vec3 vDir; void main() { vDir = normalize(position); gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
      fragmentShader: 'uniform float strength; varying vec3 vDir; void main() { float c = dot(normalize(vDir), vec3(0.0, 0.0, -1.0)); float a = smoothstep(0.82, 0.34, c) * strength; gl_FragColor = vec4(0.0, 0.0, 0.0, a); }',
      side: THREE.BackSide,
      transparent: true,
      depthTest: false,
      depthWrite: false,
    }),
  );
  vignette.name = 'vignette';
  vignette.renderOrder = 999;
  vignette.frustumCulled = false;
  vignette.visible = false;
  camera.add(vignette);

  const footsteps = createFootsteps({ muted });

  // 影はリグではなくシーン直下に置く。実空間で歩いて頭だけ動いたときにも
  // 足元に追従させたいので、毎フレーム頭のワールド座標から位置を決める。
  const groundShadow = buildGroundShadow();
  scene.add(groundShadow);

  const raycaster = new THREE.Raycaster();
  const tempMatrix = new THREE.Matrix4();
  const controllers = [];

  function setHover(object, on) {
    if (!object || !object.userData.grabbable) return;
    // ラケットのように部品を束ねた物は、光らせる材質を userData で指定する
    const material = object.userData.hoverMaterial ?? object.material;
    if (!material?.emissive) return;
    material.emissive.copy(on ? object.userData.baseColor : new THREE.Color(0x000000));
    material.emissiveIntensity = on ? 0.45 : 0;
  }

  /** コントローラーが指している物を替える（つかめる物は光らせ、板には指し終わったことを知らせる） */
  function setHovered(controller, object) {
    const last = controller.userData.hovered;
    if (object === last) return;
    setHover(last, false);
    last?.userData.onHoverEnd?.(controller);
    setHover(object, true);
    controller.userData.hovered = object;
  }
  /** 板（VR のメニュー・会話の札）で、指した所を選ぶ。選べたら軽く振動させる */
  function selectOnPanel(hit, controller) {
    if (hit.object.userData.onSelectHit(hit)) controller.userData.gamepad?.hapticActuators?.[0]?.pulse?.(0.3, 30);
  }

  function pick(controller) {
    tempMatrix.identity().extractRotation(controller.matrixWorld);
    raycaster.ray.origin.setFromMatrixPosition(controller.matrixWorld);
    raycaster.ray.direction.set(0, 0, -1).applyMatrix4(tempMatrix);
    raycaster.far = 8;
    const hits = raycaster.intersectObjects(world.interactables, true);
    // VR のメニューは、手前に車体やハンドルがあっても先に当てる
    const hit = hits.find((h) => h.object.userData.onTop) ?? hits[0];
    if (!hit) return null;
    // ラケットは部品（子のメッシュ）に当たるので、つかめる親までさかのぼる
    let object = hit.object;
    while (object && !object.userData.grabbable && !object.userData.interactive) object = object.parent;
    return object ? { ...hit, object } : null;
  }

  /** カートを運転しているあいだは、つかむ・歩く・向きを変えるを止める（kartdrive.js が体を動かす） */
  let driving = false;

  function onSelectStart(event) {
    if (driving) {
      // 座っているあいだも、会話の札（seatedSelect）だけは指して選べる
      const hit = pick(event.target);
      if (hit?.object.userData.seatedSelect && hit.object.userData.onSelectHit) selectOnPanel(hit, event.target);
      return;
    }
    const controller = event.target;
    const hit = pick(controller);
    const menu = Boolean(hit?.object.userData.onSelectHit);      // VR のメニューなどの板は、いつでも押せる
    // ビリヤードの自分の番：右のトリガーで力をためて突く（壁の向こうの物をつかまない）
    if (!menu && world.billiardGame?.triggerStart(controller)) return;
    // テニス：ラケットを持っていないほうの手で、サーブのトス。手もとの球を指しているときは、ふつうにつかむ
    const racketInOther = controllers.some((c) => c !== controller && c.userData.held?.userData.racket);
    if (!menu && racketInOther && !(hit?.object.userData.tennis && hit.distance < 0.6) && world.serveToss?.()) return;
    if (!hit) return;

    const object = hit.object;

    if (object.userData.grabbable) {
      // 別の手が持っていたら奪う
      for (const other of controllers) {
        if (other.userData.held === object) other.userData.held = null;
      }
      object.userData.held = true;
      object.userData.heldBy = 'player';
      object.userData.inBasket = false;   // かごの中の球も、そのままつかめる
      object.userData.velocity.set(0, 0, 0);
      object.userData.spin.set(0, 0, 0);
      setHover(object, false);
      controller.attach(object); // ワールド変換を保ったまま手の子にする
      if (object.userData.racket) {
        // ラケットは握る位置と向きを決めて持たせる（どこをつかんでもグリップを握る）
        object.position.copy(VR_GRIP.position);
        object.quaternion.copy(VR_GRIP.quaternion);
      } else {
        object.position.set(0, 0, -0.12); // 離れた場所からでも手元に引き寄せる
      }
      controller.userData.held = object;
    } else if (object.userData.interactive && object.userData.onSelectHit) {
      // 板（VR のメニュー・会話の札）：どこを指したかで選ぶ
      selectOnPanel(hit, controller);
    } else if (object.userData.interactive && object.userData.onSelect) {
      object.userData.press = 1;
      object.userData.onSelect();
    }
  }

  function onSelectEnd(event) {
    const controller = event.target;
    const object = controller.userData.held;
    if (!object) return;

    scene.attach(object); // シーン直下に戻す（ワールド変換は保持）
    object.userData.held = false;
    object.userData.heldBy = null;

    // 手の振りの速さから投げる速度にする。相手（女の子）のほうへ投げたときは
    // 向きを少しだけ相手へ寄せる（catchball.js の assistThrow）
    throwVelocity(controller, object.userData.velocity);
    sinceRelease = 0;
    // 相手へ寄せるのはキャッチボールの球だけ
    if (object === world.ball) world.catchGame?.assistThrow(object.position, object.userData.velocity, 0.5);
    if (object.userData.tennis && controllers.some((c) => c !== controller && c.userData.held?.userData.racket)) world.handToss?.(object);
    // ブーメランの曲がる向き：右手なら左へ、左手なら右へ。手首をはっきり倒していたら（30° より）、倒した向き
    // （コントローラーの右の軸が上を向く = 手の甲の上が左へ倒れる → 左）
    if (object.userData.boomerang) {
      const tilt = new THREE.Vector3(1, 0, 0).applyQuaternion(controller.getWorldQuaternion(new THREE.Quaternion())).y;
      object.userData.turnSign = Math.abs(tilt) > 0.5 ? Math.sign(tilt) : controller.userData.handedness === 'left' ? -1 : 1;
    }
    object.userData.spin.set(
      (Math.random() - 0.5) * 6,
      (Math.random() - 0.5) * 6,
      (Math.random() - 0.5) * 6,
    ).multiplyScalar(Math.min(1, controller.userData.velocity.length() / 3));

    controller.userData.held = null;
  }

  for (let i = 0; i < 2; i++) {
    const controller = renderer.xr.getController(i);
    controller.userData.held = null;
    controller.userData.hovered = null;
    controller.userData.handedness = null;
    controller.userData.velocity = new THREE.Vector3();
    controller.userData.history = [];
    controller.userData.prevWorldPos = new THREE.Vector3();
    controller.userData.hasPrevPos = false;
    controller.userData.snapLatched = false;

    controller.addEventListener('selectstart', onSelectStart);
    controller.addEventListener('selectend', onSelectEnd);
    controller.addEventListener('connected', (event) => {
      controller.userData.handedness = event.data.handedness;
      controller.userData.gamepad = event.data.gamepad ?? null;   // 振動に使う
      if (event.data.targetRayMode === 'tracked-pointer' && !controller.getObjectByName('pointer')) {
        controller.add(buildPointer());
      }
      controller.visible = true;
    });
    controller.addEventListener('disconnected', () => {
      controller.visible = false;
      controller.userData.gamepad = null;
      setHovered(controller, null);
      controller.userData.hasPrevPos = false;
      controller.userData.history.length = 0;
    });

    bob.add(controller);
    controllers.push(controller);

    const grip = renderer.xr.getControllerGrip(i);
    grip.add(buildControllerMesh());
    bob.add(grip);
  }

  world.controllers = controllers;

  // --- 移動・旋回 ---------------------------------------------------------
  const forward = new THREE.Vector3();
  const right = new THREE.Vector3();
  const camQuat = new THREE.Quaternion();
  const pivot = new THREE.Vector3();

  // 歩容の状態。velocity は world 空間の水平速度で、スティック入力そのものでは
  // なく「そこへ寄せていく目標」として扱う。瞬時に最高速へ飛ぶと、床を蹴って
  // いる感じが出ずに滑っているように見える。
  const desired = new THREE.Vector3();
  const velocity = new THREE.Vector3();
  const towards = new THREE.Vector3();
  let stepDistance = 0;
  let stepsTaken = 0;

  /**
   * 頭のワールドの位置・向き。renderer.xr.getCamera()（XR の ArrayCamera）は親を持たないので、
   * その getWorldPosition / getWorldQuaternion は「XR の部屋の中の頭の姿勢」を返し、リグの位置や
   * 向きが入らない（リグを動かしたり回したりしたあとで、頭の位置がずれていた）。リグの中の
   * camera には、描画のたびに XR の頭の姿勢が写されるので、こちらから取る。
   */
  function headWorldPosition(out) { return camera.getWorldPosition(out); }
  function headWorldQuaternion(out) { return camera.getWorldQuaternion(out); }

  function rotateAroundHead(angle) {
    headWorldPosition(pivot);
    player.position.sub(pivot);
    player.position.applyAxisAngle(UP, angle);
    player.position.add(pivot);
    player.rotation.y += angle;
  }

  /**
   * 頭が壁を抜けないようにリグを押し戻す。
   *
   * リグの原点ではなく **頭のワールド位置** で判定するのが要点。リグだけを
   * 制限しても、実空間で一歩踏み出せば頭は壁の外に出てしまう。
   */
  // 直前に歩ける範囲の中にいた頭の位置。はみ出したら、この点のいた側へ戻す
  // （防球ネットのような薄い仕切りで、向こう側へ抜けないように）
  const lastHead = new THREE.Vector3();
  let hasLastHead = false;
  function clampToBounds() {
    const clamp = world.clampToBounds;
    if (!clamp) return;

    headWorldPosition(pivot);
    const inside = clamp(pivot.x, pivot.z, 0, hasLastHead ? lastHead : null);
    player.position.x += inside.x - pivot.x;
    player.position.z += inside.z - pivot.z;
    lastHead.set(inside.x, 0, inside.z);
    hasLastHead = true;
    // 起伏（カートコースの土手など）の上では、リグ（足元）を地面の高さへ。急に上下すると
    // 酔うので、少しずつ追う
    const ground = world.groundHeight?.(inside.x, inside.z) ?? 0;
    player.position.y += (ground - player.position.y) * 0.25;
    if (Math.abs(ground - player.position.y) < 1e-3) player.position.y = ground;
  }

  function applyDeadzone(value) {
    const magnitude = Math.abs(value);
    if (magnitude < DEADZONE) return 0;
    // 縁で 0 から始まるよう引き伸ばす。切り捨てるだけだと、
    // わずかに倒した瞬間に 0.25 ぶんの速度が飛び出して階段状になる。
    return Math.sign(value) * (magnitude - DEADZONE) / (1 - DEADZONE);
  }

  /**
   * サムスティックの値を読む。
   *
   * xr-standard では axes[2]/axes[3] がサムスティックだが、
   * Pimax Sword や Vive ワンドなど一部のプロファイルでは
   * axes[0]/axes[1] に来る。倒れている方のペアを採用して両対応する。
   */
  function readStick(gamepad) {
    const axes = gamepad.axes;
    let bestX = 0;
    let bestY = 0;
    let bestMagnitude = 0;

    for (let i = 0; i + 1 < axes.length; i += 2) {
      const x = axes[i] ?? 0;
      const y = axes[i + 1] ?? 0;
      const magnitude = Math.hypot(x, y);
      // axes[2]/axes[3] を既定とみなし、他のペアは明確に上回るときだけ採用する
      const bias = i === 2 ? 0.05 : 0;
      if (magnitude + bias > bestMagnitude) {
        bestMagnitude = magnitude + bias;
        bestX = x;
        bestY = y;
      }
    }

    return { x: applyDeadzone(bestX), y: applyDeadzone(bestY) };
  }

  let padSource = null;
  let padSnap = false;
  let wheelSource = null;
  /** このフレームになめらか旋回した強さ（0〜1。視野しぼりに使う） */
  let turning = 0;
  function updateLocomotion(dt) {
    desired.set(0, 0, 0);
    turning = 0;
    if (driving) { velocity.set(0, 0, 0); return; }

    const session = renderer.xr.getSession();
    if (!session) {
      velocity.set(0, 0, 0);
      return;
    }

    headWorldQuaternion(camQuat);
    forward.set(0, 0, -1).applyQuaternion(camQuat);
    forward.y = 0;
    if (forward.lengthSq() < 1e-6) forward.set(0, 0, -1);
    forward.normalize();
    right.set(-forward.z, 0, forward.x); // forward を Y 軸まわりに -90度（右方向）

    const sources = [...session.inputSources];

    sources.forEach((source, index) => {
      const gamepad = source.gamepad;
      if (!gamepad || gamepad.axes.length === 0) return;

      // handedness を返さないランタイムもあるので、その場合は順番で左右を決める
      const hand =
        source.handedness === 'left' || source.handedness === 'right'
          ? source.handedness
          : index === 0
            ? 'left'
            : 'right';

      // three.js は inputSources の並び順どおりにコントローラーを割り当てる
      const controller = controllers[index];
      const { x, y } = readStick(gamepad);

      if (hand === 'right') {
        // スナップターン：一度倒したら中央に戻すまで再入力しない
        if (!controller) return;
        if (comfort.turn === 'smooth') {
          // なめらか旋回（快適設定）。倒した量に比例して回る
          if (x !== 0) {
            rotateAroundHead(-x * SMOOTH_TURN * dt);
            clampToBounds();
            turning = Math.max(turning, Math.abs(x));
          }
        } else if (x === 0) {
          controller.userData.snapLatched = false;
        } else if (!controller.userData.snapLatched) {
          rotateAroundHead(-Math.sign(x) * SNAP_ANGLE);
          clampToBounds();
          controller.userData.snapLatched = true;
        }
      } else {
        desired.addScaledVector(forward, -y * MOVE_SPEED);
        desired.addScaledVector(right, x * MOVE_SPEED);
      }
    });

    // ゲームパッド（VR の最中も使える）：左スティックで歩く、右スティックでスナップターン
    const pad = padSource?.();
    if (pad?.connected) {
      desired.addScaledVector(forward, -pad.move.y * MOVE_SPEED);
      desired.addScaledVector(right, pad.move.x * MOVE_SPEED);
      const lx = pad.look.x;
      if (comfort.turn === 'smooth') {
        if (Math.abs(lx) > 0.15) {
          rotateAroundHead(-lx * SMOOTH_TURN * dt);
          clampToBounds();
          turning = Math.max(turning, Math.abs(lx));
        }
      } else if (Math.abs(lx) < 0.3) padSnap = false;
      else if (!padSnap) {
        rotateAroundHead(-Math.sign(lx) * SNAP_ANGLE);
        clampToBounds();
        padSnap = true;
      }
    }

    // ハンコン（乗り物に乗っていないとき）：ハンドルで向きを変え、アクセルで前へ、ブレーキで後ろへ。
    // 向きは、スナップターンではなく、ハンドルの角度に合わせてなめらかに回す（運転と同じ感覚になるように）
    const wheel = wheelSource?.();
    if (wheel) {
      if (wheel.steer) {
        rotateAroundHead(wheel.steer * Math.abs(wheel.steer) ** 0.5 * WHEEL_TURN * dt);
        clampToBounds();
        headWorldQuaternion(camQuat);
        forward.set(0, 0, -1).applyQuaternion(camQuat);
        forward.y = 0;
        if (forward.lengthSq() < 1e-6) forward.set(0, 0, -1);
        forward.normalize();
      }
      desired.addScaledVector(forward, (wheel.throttle - wheel.brake * WHEEL_BACK) * MOVE_SPEED);
    }

    // 斜め入力で速くならないように頭打ちにする
    if (desired.lengthSq() > MOVE_SPEED * MOVE_SPEED) desired.setLength(MOVE_SPEED);

    // 目標速度へ一定の加速度で寄せる。歩き出しと止まりに時間をかけると、
    // 体重が乗っている感じが出る。止まるほうを速くするのは、
    // 入力を放したあともずるずる進むと操作感が悪いため。
    const rate = (desired.lengthSq() > 1e-6 ? ACCELERATION : DECELERATION) * dt;
    towards.subVectors(desired, velocity);
    if (towards.lengthSq() <= rate * rate) velocity.copy(desired);
    else velocity.addScaledVector(towards.normalize(), rate);

    player.position.addScaledVector(velocity, dt);
    clampToBounds();
  }

  /**
   * 歩容。進んだ距離から歩数を割り出し、頭を上下させて足音を鳴らす。
   *
   * 時間ではなく **距離** を位相にするのが要点。時間で回すと、ゆっくり歩いても
   * 同じ間隔で足音が鳴ってしまい、歩幅と合わない。
   */
  function updateGait(dt) {
    const speed = velocity.length();

    // 遅いときは揺れも足音も弱くする。止まりぎわに 1 歩だけ鳴るのを防ぐ
    const gait = Math.min(1, speed / (MOVE_SPEED * 0.55));

    if (speed > 0.05) {
      stepDistance += speed * dt;
      const count = Math.floor(stepDistance / STEP_LENGTH);
      if (count > stepsTaken) {
        stepsTaken = count;
        footsteps.step(gait);
      }
    }

    // 1 歩ごとに 1 回沈む。左右の振れは 2 歩で 1 周期
    const phase = (stepDistance / STEP_LENGTH) * Math.PI;
    // 座って遊ぶ（快適設定）：目の高さを立ったときの高さまで持ち上げる。手も同じだけ上がる
    bob.position.y = (comfort.seated ? comfort.heightOffset : 0) - Math.abs(Math.sin(phase)) * BOB_HEIGHT * gait * bobScale;
    bob.position.x = Math.sin(phase * 0.5) * BOB_SWAY * gait * bobScale;
  }

  /** 直近のフレームのうち、いちばん速かった 3 フレームの平均速度 */
  function throwVelocity(controller, out) {
    const history = controller.userData.history;
    out.set(0, 0, 0);
    if (history.length === 0) return out.copy(controller.userData.velocity);
    let best = 0;
    let bestSpeed = -1;
    for (let i = 0; i + 2 < history.length; i++) {
      const speed = history[i].length() + history[i + 1].length() + history[i + 2].length();
      if (speed > bestSpeed) { bestSpeed = speed; best = i; }
    }
    const count = Math.min(3, history.length - best);
    for (let i = 0; i < count; i++) out.add(history[best + i]);
    return out.divideScalar(count).multiplyScalar(THROW_GAIN).clampLength(0, THROW_MAX);
  }

  /**
   * 飛んできたボールを手で受ける。トリガーを引いていなくても、手の近くを
   * 通れば手に収まる。投げるときは、トリガーを引いて離す。
   * 1 フレームで 15cm 以上進む速い球もあるので、前のフレームからの線分で見る。
   */
  const lastBall = new THREE.Vector3();
  let sinceRelease = Infinity;   // 投げてからの秒数。離した直後の球を受け直さない
  const segment = new THREE.Line3();
  const closest = new THREE.Vector3();
  function handCatch(dt) {
    sinceRelease += dt;
    const ball = world.ball;
    if (!ball || !renderer.xr.isPresenting) { if (ball) lastBall.copy(ball.position); return; }
    const data = ball.userData;
    if (!data.held && data.velocity.length() > 1.5 && sinceRelease > 0.5) {
      segment.set(lastBall, ball.position);
      for (const controller of controllers) {
        if (controller.userData.held || !controller.visible) continue;
        controller.getWorldPosition(worldPos);
        segment.closestPointToPoint(worldPos, true, closest);
        if (closest.distanceTo(worldPos) > HAND_CATCH_RADIUS) continue;
        // 手へ向かってくる球だけ（手の横をすり抜けていった球を後ろから拾わない）
        if (closest.subVectors(worldPos, lastBall).dot(data.velocity) <= 0) continue;
        data.held = true;
        data.heldBy = 'player';
        data.velocity.set(0, 0, 0);
        data.spin.set(0, 0, 0);
        controller.attach(ball);
        ball.position.set(0, 0, -0.12);
        controller.userData.held = ball;
        break;
      }
    }
    lastBall.copy(ball.position);
  }

  // --- 毎フレーム更新 -----------------------------------------------------
  const worldPos = new THREE.Vector3();

  /**
   * 頭を、ワールドの (x, z) に、向き yaw（-Z を前とした向き。PC のカメラと同じ決め方）で
   * 来るようにリグを動かす。VR を始めたとき、PC で見ていた場所と向きから続けるのに使う。
   * 頭の姿勢は VR が始まって数フレームたたないと取れないので、frames 後に合わせる
   */
  let pendingAlign = null;
  let alignCount = 0;
  function alignHeadTo(x, z, yaw, frames = 3) { pendingAlign = { x, z, yaw, frames }; }
  const _alignQ = new THREE.Quaternion();
  const _alignF = new THREE.Vector3();
  function applyAlign() {
    if (!pendingAlign || !renderer.xr.isPresenting) return;
    if (--pendingAlign.frames > 0) return;
    const { x, z, yaw } = pendingAlign;
    pendingAlign = null;
    alignCount += 1;
    if (driving) return;   // カートに乗っているときは、カートの側で合わせる
    player.updateMatrixWorld(true);
    headWorldQuaternion(_alignQ);
    _alignF.set(0, 0, -1).applyQuaternion(_alignQ);
    const headYaw = Math.atan2(-_alignF.x, -_alignF.z);
    rotateAroundHead(yaw - headYaw);
    player.updateMatrixWorld(true);
    headWorldPosition(pivot);
    player.position.x += x - pivot.x;
    player.position.z += z - pivot.z;
    player.updateMatrixWorld(true);
    hasLastHead = false;
  }

  function update(dt) {
    applyAlign();
    updateLocomotion(dt);
    updateGait(dt);
    // 視野しぼり：速さと旋回から。ふっと出て、ふっと消える
    {
      const want = comfort.vignette && renderer.xr.isPresenting && !driving
        ? Math.min(1, velocity.length() / MOVE_SPEED + turning) * 0.85 : 0;
      const u = vignette.material.uniforms.strength;
      u.value += (want - u.value) * Math.min(1, dt * 8);
      vignette.visible = u.value > 0.01;
    }

    // 足元の影を頭の真下へ。歩幅の沈み込みに合わせて少し濃くすると接地が出る
    groundShadow.visible = renderer.xr.isPresenting;
    if (groundShadow.visible) {
      headWorldPosition(worldPos);
      groundShadow.position.set(worldPos.x, (world.groundHeight?.(worldPos.x, worldPos.z) ?? 0) + 0.012, worldPos.z);
      const sink = -bob.position.y / (BOB_HEIGHT || 1);
      groundShadow.material.opacity = 0.8 + sink * 0.35;
    }

    handCatch(dt);

    for (const controller of controllers) {
      // 手の速度を記録（投げる速度に使う）
      controller.getWorldPosition(worldPos);
      if (controller.userData.hasPrevPos && dt > 0) {
        controller.userData.velocity
          .subVectors(worldPos, controller.userData.prevWorldPos)
          .divideScalar(dt);
        const history = controller.userData.history;
        history.push(controller.userData.velocity.clone());
        if (history.length > VELOCITY_FRAMES) history.shift();
      }
      controller.userData.prevWorldPos.copy(worldPos);
      controller.userData.hasPrevPos = true;

      const pointer = controller.getObjectByName('pointer');
      if (!pointer) continue;

      if (controller.userData.held) {
        pointer.visible = false;
        setHovered(controller, null);
        continue;
      }

      pointer.visible = true;
      const hit = pick(controller);
      const hovered = hit ? hit.object : null;

      setHovered(controller, hovered);
      hovered?.userData.onHover?.(hit, controller);

      pointer.userData.setLength(hit ? hit.distance : 5, Boolean(hit), Boolean(hovered?.userData.onTop));
    }
  }

  /** セッション終了時などに、持っているものを全部離してリグを原点に戻す。 */
  function reset() {
    for (const controller of controllers) {
      if (controller.userData.held) {
        scene.attach(controller.userData.held);
        controller.userData.held.userData.held = false;
        controller.userData.held.userData.heldBy = null;
        controller.userData.held.userData.velocity.set(0, 0, 0);
        controller.userData.held = null;
      }
      setHovered(controller, null);
      controller.userData.hasPrevPos = false;
    }
    player.position.set(0, 0, 0);
    player.rotation.set(0, 0, 0);
    hasLastHead = false;
    velocity.set(0, 0, 0);
    desired.set(0, 0, 0);
    bob.position.set(0, 0, 0);
    stepDistance = 0;
    stepsTaken = 0;
  }

  /** 持っている物をすべて、その場で離す（カートに乗る前など） */
  function releaseHeld() {
    for (const controller of controllers) {
      const object = controller.userData.held;
      if (!object) continue;
      scene.attach(object);
      object.userData.held = false;
      object.userData.heldBy = null;
      object.userData.velocity.set(0, 0, 0);
      controller.userData.held = null;
    }
  }

  return {
    player, bob, controllers, footsteps, update, reset, releaseHeld,
    vignette,
    /**
     * 座って遊ぶ（快適設定）。入れると、いまの頭の高さ（床から）を測って、立った目の高さまで持ち上げる
     */
    setSeated(on) {
      if (on) {
        headWorldPosition(pivot);
        const lift = comfort.seated ? comfort.heightOffset : 0;
        const head = pivot.y - player.position.y - (bob.position.y - lift) - lift;
        comfort.heightOffset = Math.max(0, Math.min(1.2, STANDING_EYE - head));
      }
      comfort.seated = Boolean(on);
      saveComfort();
    },
    setDriving(value) { driving = Boolean(value); hasLastHead = false; },
    /** VR の最中のゲームパッドのスティック（desktop.js の xrPad）を返す関数 */
    setPadSource(fn) { padSource = fn; },
    /** 乗り物に乗っていないときのハンコンの入力（{ steer, throttle, brake } か null。kartdrive.js の walkInput） */
    setWheelSource(fn) { wheelSource = fn; },
    alignHeadTo,
    /** 頭のワールドの位置・向き（VR の最中。XR のカメラから直接取るとリグが入らない） */
    headWorldPosition,
    headWorldQuaternion,
    get driving() { return driving; },
    /** 診断用：頭合わせ（alignHeadTo）を実際に行った回数と、待っているか */
    get alignInfo() { return { done: alignCount, pending: Boolean(pendingAlign) }; },
  };
}
