import * as THREE from 'three';
import { createTextures } from './textures.js';
import { createRoom, ROOM, ANNEX, EAST_DOOR } from './room.js';
import { createBilliards, annexBlocks, tableBlocks, HOUSE_EAST, tableToWorld } from './billiards.js';
import { createBilliardGame } from './billiardgame.js';
import { createPark, PARK, COURT_BACKSTOP } from './park.js';
import { createGrass } from './grass.js';
import { dressLawn } from './lawn.js';
import { createGardenLights } from './gardenlights.js';
import { plantNature, natureSpots } from './nature.js';
import { createTrackside, circuitGroves } from './trackside.js';
import { mergeStatic, mergeShadows, mergeShadowsByParent, checkMerged } from './merge.js';
import { createFarCull } from './farcull.js';
import { createWallCull } from './wallcull.js';
import { bindShaderPrep, prepare } from './shaderprep.js';
import { createAmbience } from './ambience.js';
import { startWantedPlays, currentPlay } from './plays.js';
import { createMemory } from './memory.js';
import { createFriendship, MAX_LEVEL } from './friendship.js';
import { createGestures } from './gestures.js';
import { createMapBoard } from './mapboard.js';
import { createHouseExterior } from './houseexterior.js';
import { PLATEAU } from './hill.js';
import { KART_TRACK, groundHeight as kartGround } from './karttrack.js';
import { createKart, gridSlot } from './kart.js';
import { createKartGame } from './kartgame.js';
import { createFurniture, TABLE } from './furniture.js';
import { createRoomDecor } from './roomdecor.js';
import { createLighting } from './lighting.js';
import { createCharacter } from './character.js';
import { createCatchGame } from './catchball.js';
import { createVoice } from './voice.js';
import { girlVoice, girlModelId } from './girlchoice.js';
import { girlPersonality } from './girlpersonality.js';
import { feelingFor, moodFor } from './emotions.js';
import { createRacketPhysics, createRacket, createTennisBall, createBallBasket, NET, hitsNet, onCourt, surfaceBounce, addMagnus, spinBounce } from './tennis.js';
import { createTennisGame, HER_RACKET_SPOT } from './tennisgame.js';
import { createDistantEngine, createImpactSound } from './audio.js';
import { createPlaySounds } from './playsound.js';
import { createKartRace } from './kartrace.js';
import { createBike } from './bike.js';
import { BIKE_TRACK, bikeGridSlot } from './biketrack.js';
import { createBikeGame } from './bikegame.js';
import { createSeesaw } from './seesaw.js';
import { createSeesawGame } from './seesawgame.js';
import { createBuranko } from './buranko.js';
import { createBurankoGame } from './burankogame.js';
import { createPond, createFishing, inPond, outOfPond, POND } from './pond.js';
import { createFishingGame } from './fishinggame.js';
import { createStable, stableBlocks, HORSE_PARK, PADDOCK, GATE } from './stable.js';
import { createHorse } from './horse.js';
import { createHorseGame } from './horsegame.js';
import { createCarousel, carouselBlocks } from './carousel.js';
import { createCarouselGame } from './carouselgame.js';
import { createFerrisWheel, ferrisBlocks, FERRIS, ferrisDeckY } from './ferriswheel.js';
import { createFerrisGame } from './ferrisgame.js';
import { CIRCUIT, createCircuit } from './circuit.js';
import { createGT3 } from './gt3.js';
import { createGT3Race } from './gt3race.js';
import { createCorgi } from './corgi.js';
import { createBoomerang } from './boomerang.js';
import { createFireworks } from './fireworks.js';
import { createVehicleSpray } from './spray.js';
import { createBeach, inBeach, beachGround, BEACH_AREA, STAIRS_TOP_AREA, STAIRS, STAIRS_GATE_HALF } from './beach.js';
import { createBeachGame } from './beachgame.js';
import { createSeats } from './seats.js';
import { createCoaster, COASTER } from './coaster.js';
import { createCoasterGame } from './coastergame.js';
import { createGolf } from './golf.js';
import { createGolfGame } from './golfgame.js';
import { createSeatGame } from './seatgame.js';
import { createCruiser, onPier, pierDeckY, PIER } from './cruiser.js';
import { createCruiserGame } from './cruisergame.js';
import { createJetski, seaBlocked } from './jetski.js';
import { createDolphins } from './dolphins.js';
import { createWhales, WHALE_AREA } from './whales.js';
import { createReef } from './reef.js';
import { createReefFish } from './reeffish.js';
import { createDiving } from './diving.js';
import { createDiveGame } from './divegame.js';
import { textPlane } from './textplane.js';
import { createSeagulls } from './seagulls.js';
import { createFlyingFish } from './flyingfish.js';
import { createJetskiGame } from './jetskigame.js';
import { createCessna, inAirfield, AIRFIELD_ARRIVAL, HILL_RETURN, APRON, RUNWAY } from './cessna.js';
import { createCessnaGame } from './cessnagame.js';
import { AIRFIELD_ZONE, BEACH, COASTER_ZONE, SEA_LEVEL, airfieldFlat, golfFlat, hillHeight, circuitFlat } from './hill.js';
import { createRoad } from './road.js';
import { F40_PARK, GARAGE, nearRoad } from './roaddata.js';
import { setListener, setSpace } from './mixer.js';
import { createF40Game } from './f40game.js';
import { createTalk } from './talk.js';

/** 地面の高さ：カートコースの起伏と、観覧車の乗り場の板、崖の下の砂浜（そのほかの丘の上は 0） */
const groundHeight = (x, z) => (onPier(x, z) ? pierDeckY(x, z) : inBeach(x, z) ? beachGround(x, z) : inAirfield(x, z) ? AIRFIELD_ZONE.y : kartGround(x, z) + ferrisDeckY(x, z));
/** 屋外の地面の種類（足音を変える）。家の中かどうかは world の中で見る */
const outdoorSurface = (x, z) => (onPier(x, z) ? 'wood' : inBeach(x, z) ? 'sand'
  : (inAirfield(x, z) || circuitFlat(x, z) > 0.9 || nearRoad(x, z, 1.5)) ? 'stone' : 'grass');

/**
 * 女の子のカートの走り（性能の倍率・攻め具合・腕前・追い上げ）。性格ごとに違う（girlpersonality.js）。
 * 青いカートと同じ性能では、上手に走っても 3 周 43 秒ほどで「遅すぎる」と言われたので、どの子も速めにしてある
 */
const herStyle = girlPersonality().kart;
import { DEFAULT_THEME, THEMES } from './themes.js';

/**
 * 部屋と、窓の外の公園と、照明をまとめて組み立てる。
 *
 * 物理は相変わらず重力と着地だけの数十行。物理エンジンを入れないのは、
 * つかんで投げて戻る、という遊びにはこれで足り、フレーム落ちの原因を
 * 一つ減らせるから。
 */

/** 庭の広さ。歩いて出られる範囲で、公園の遊具や木は柵の向こう側に残る */
const GARDEN = { minX: -6.0, maxX: 6.0 };

const GRAVITY = -9.8;
/**
 * 空気抵抗の係数（1/m）。加速度 = -c |v| v として使う。
 * c = 0.5 ρ Cd A / m なので、硬式球（145g・半径 3.65cm・Cd 0.35）だと
 * およそ 0.006。時速 70km の送球で 2.4m/s^2 ほど減速する計算になる。
 * 軽い小物は同じ大きさでも質量が小さいぶん、もっと効く。
 */
const DRAG_DEFAULT = 0.02;
/** 転がり抵抗（m/s^2）。芝と床の中間くらいの値 */
const ROLL_FRICTION = 0.55;
/** 転がらない物が接地して滑るときの減速（m/s^2） */
const SLIDE_FRICTION = 4.5;
/** これ以下の跳ね返りは止める（m/s） */
const BOUNCE_STOP = 0.32;
const RESTITUTION = 0.38;   // 床の反発。木の床なので跳ねすぎない
const WALL_RESTITUTION = 0.45;
const FRICTION = 0.78;
/** ネットに当たったときの反発（網なので、ほとんど跳ね返らない） */
const NET_RESTITUTION = 0.12;

/**
 * @param {THREE.WebGLRenderer} renderer
 * @param {THREE.Scene} scene
 * @param {object} [options]
 * @param {number} [options.textureQuality] 1 = 既定。軽くしたいときは 0.5
 * @param {number} [options.shadowMapSize]
 * @param {THREE.Camera} [options.camera] キャラクターに視線で追わせる相手
 * @param {string} [options.characterUrl] VRM ファイルの URL
 * @param {boolean} [options.wander] キャラクターを歩きまわらせるか
 * @param {boolean} [options.sit] ときどきソファに座らせるか
 */
/** 女の子のリムライト（縁の光）の色と強さ。テーマごと */
const RIM_LIGHT = {
  day: { color: 0xbcd6ff, strength: 0.12 },
  sunset: { color: 0xff9a5c, strength: 0.38 },
  night: { color: 0x8fa6e8, strength: 0.26 },
};

export function createWorld(renderer, scene, {
  textureQuality = 1,
  shadowMapSize = 4096,
  environment = true,
  camera = null,
  characterUrl,
  wander = true,
  sit = true,
  voice: voiceOn = true,
} = {}) {
  const tex = createTextures(renderer, { quality: textureQuality });

  const room = createRoom(scene, tex);
  // 本の部屋の東へ建て増ししたビリヤードの部屋と、台・球
  const billiards = createBilliards({ scene, tex });
  // 家の外装（板張り・基礎・窓の枠・外灯・雨どい）。本の部屋のグループに入れる（屋外用の環境マップを焼くとき、家といっしょに隠れる）
  const houseExterior = createHouseExterior(room.group);
  const park = createPark(scene, tex);

  let lighting = null;
  // 時間帯。夜のあいだは花火を上げる（fireworks は下で作る）
  let themeKey = DEFAULT_THEME;
  let fireworks = null;
  function applyTheme(key) {
    themeKey = key;
    if (lighting) lighting.setTheme(key);
    if (fireworks) fireworks.active = key === 'night';
    // 夜は沖の灯台が光る
    park?.hill?.setNight(key === 'night');
    // 高速道路の街灯（夕方から灯す）と、カブリオレのヘッドライト（夜）
    road?.setNight(key === 'night' ? 1 : key === 'sunset' ? 0.5 : 0);
    // 家の外灯（夕方から灯す）
    houseExterior?.setNight(key === 'night' ? 1 : key === 'sunset' ? 0.35 : 0);
    updateHeadlights?.();
    nature?.setTheme(key);
    gardenLights?.setNight(key === 'night' ? 1 : key === 'sunset' ? 0.35 : 0);
    // 潜っているあいだに時間帯が替わったら、水の中の見え方に戻す（lighting.setTheme が陸の霧と空にするため）
    waterLook?.();
  }
  let waterLook = null;
  // 時間帯を替える操作（T キー・メニュー・ランプのつまみ）。シェーダーの用意ができていなければ、できてから替える（lighting.js の warm）
  let wantedTheme = null;
  let wantedFor = 0;
  let warmWait = 3;       // 全部読み込んで、新しいシェーダーが増えなくなってから、この秒数だけ待って用意を始める
  let shaders = 0;
  let allLoaded = false;
  let onRide = false;       // 乗り物に乗っているあいだ、裏の用意を止める（GT3 の最初の直線で、画面が引っかかっていた）
  let hidden = null;        // 隠れている物（サーキットなど）の用意。済んでから、反対の明かりの用意へ進む
  function requestTheme(key) {
    if (!lighting || !camera || lighting.canSwitch(key)) { wantedTheme = null; applyTheme(key); return; }
    wantedTheme = key;
    wantedFor = 0;
  }
  function updateTheme(dt) {
    if (!lighting || !camera) return;
    if (wantedTheme) {
      wantedFor += dt;
      lighting.warm(camera, 12, 12);
      if (lighting.canSwitch(wantedTheme) || wantedFor > 30) { const key = wantedTheme; wantedTheme = null; applyTheme(key); }
    } else if (allLoaded && !onRide) {
      // サーキットなど、まだ一度も描いていない物を先に用意する（初めて GT3 に乗るとき、3 秒ほど固まっていた）
      if (!hidden) { hidden = { done: false }; prepare(scene, () => onRide).finally(() => { hidden.done = true; }); }
      if (!hidden.done) return;
      if (warmWait > 0) {
        warmWait = renderer.info.programs.length === shaders ? warmWait - dt : 3;
        shaders = renderer.info.programs.length;
      } else lighting.warm(camera, 2, 1);
    }
  }
  let gardenLights = null;
  let nature = null;
  const _grassEye = new THREE.Vector3();
  let road = null;
  let updateHeadlights = null;
  const furniture = createFurniture(scene, tex, (key) => requestTheme(key));
  createRoomDecor(room.group, tex);

  if (camera) bindShaderPrep(renderer, scene, camera);
  lighting = createLighting(renderer, scene, {
    alsoWarm: () => [belowCliff, ...belowCliff.userData.parts],   // 崖の下は、ふだん隠している
    windows: room.windows,
    lampSockets: furniture.lampSockets,
    skyUniforms: park.skyUniforms,
    shadowMapSize,
    environment,
    // 屋外用の環境マップを焼くときは、家（本の部屋・ビリヤードの部屋）を隠す。海はいつも空を映す
    outdoorHide: () => [room.group, billiards.group],
    // 海は、焼くあいだだけ光を使わない素材にする（遠くの海面で光の計算が NaN を出すため）。色は霧（地平線の空）と海の間
    outdoorSwap: park.hill?.sea ? [[park.hill.sea, new THREE.MeshBasicMaterial({ fog: true }),
      (m, theme) => m.color.setHex(theme.fog).lerp(park.hill.sea.material.color, 0.45).multiplyScalar(0.55)]] : [],
    outdoorMaterials: park.hill?.sea ? [park.hill.sea.material] : [],
  });

  // 初期テーマ。環境マップは「部屋を撮って部屋に返す」ので、
  // 2 回まわすと 1 バウンスぶん間接光が乗って落ち着く。
  lighting.setTheme(DEFAULT_THEME);
  lighting.refreshEnvironment();

  // キャラクターは読み込みが非同期なので、部屋の生成はここで待たない
  const character = createCharacter(scene, { url: characterUrl, camera, wander, sit });
  // 投げられたボールを目で追わせる
  character.watch(furniture.ball);
  // 仲の良さ（friendship.js）。?friend=1〜5 で段階を決めて開く（検証用）
  const friendAsked = Number(new URLSearchParams(window.location.search).get('friend'));
  let friendStorage = null;
  try { friendStorage = window.localStorage; } catch { /* 覚えられなくてもよい */ }
  const friendship = camera ? createFriendship({
    id: girlModelId(), likes: girlPersonality().likes, storage: friendStorage,
    fixed: friendAsked >= 1 && friendAsked <= MAX_LEVEL ? Math.floor(friendAsked) : null,
  }) : null;
  // 女の子の声（音声合成 + 口の動き + 吹き出し）。?voice=off で声だけ切る
  const voice = camera ? createVoice({
    character, scene, camera, muted: !voiceOn, ...girlVoice(), personality: girlPersonality(), bondLevel: () => friendship?.level ?? 1,
    // セリフに合う気持ちを顔に出す（emotions.js）
    onLine: (kind, line) => { const f = feelingFor(kind, line, girlPersonality().feel); if (f) character.body.emote(f.name, f.seconds); },
  }) : null;
  // 庭に出るとキャッチボールが始まる（プレイヤーの頭 = camera の位置で判定）
  const catchGame = camera
    ? createCatchGame({ character, ball: furniture.ball, camera, scene, voice, clampWalk: (x, z, from) => clampToBounds(x, z, 0.22, from), groundAt: (x, z) => groundHeight(x, z) })
    : null;

  const { grabbables, buttons } = furniture;

  // 女の子のラケット。コートの向こう側のネットポストの脇に、面を上にして置いてある。
  // プレイヤーはつかめない（女の子がテニスのときに拾って使う）
  const herRacket = createRacket({ color: 0xd9588f, name: 'herRacket' });
  herRacket.userData.grabbable = false;
  herRacket.userData.label = '女の子のラケット';
  herRacket.userData.home.copy(HER_RACKET_SPOT).setY(herRacket.userData.halfSize);
  herRacket.userData.homeQuaternion.setFromRotationMatrix(new THREE.Matrix4().makeBasis(
    new THREE.Vector3(1, 0, 0), new THREE.Vector3(0, 0, -1), new THREE.Vector3(0, 1, 0),
  ));
  herRacket.position.copy(herRacket.userData.home);
  herRacket.quaternion.copy(herRacket.userData.homeQuaternion);
  scene.add(herRacket);
  grabbables.push(herRacket);

  // ボールかご（手前のコートの左後ろ、防球ネットの前）に 12 個、コートに 3 個の
  // テニスボールを置いておく。打ち損じても、かごから次の球を出せる
  const basket = createBallBasket();
  basket.group.position.set(COURT_BACKSTOP.minX + 0.9, 0, COURT_BACKSTOP.z - 1.0);
  scene.add(basket.group);
  basket.group.updateMatrixWorld(true);
  for (let i = 0; i < 12; i++) {
    const ball = createTennisBall();
    basket.slotWorld(i, ball.userData.home);
    ball.position.copy(ball.userData.home);
    scene.add(ball);
    grabbables.push(ball);
    basket.add(ball);
  }
  for (const [x, z] of [[1.3, -17.2], [-0.9, -16.4], [2.3, -19.6]]) {
    const ball = createTennisBall();
    ball.userData.home.set(x, ball.userData.halfSize, z);
    ball.position.copy(ball.userData.home);
    scene.add(ball);
    grabbables.push(ball);
  }
  const tennisBalls = grabbables.filter((prop) => prop.userData.tennis);
  /** 家（部屋と、ビリヤードの部屋）の床の上か（pad だけ外へ広げる） */
  function inHouseFootprint(x, z, pad) {
    return (x > ROOM.minX - pad && x < ROOM.maxX + pad && z > ROOM.minZ - pad && z < ROOM.maxZ + pad)
      || (x > ANNEX.minX - pad && x < ANNEX.maxX + pad && z > ANNEX.minZ - pad && z < ANNEX.maxZ + pad);
  }

  // 食卓の手前（ソファー側）にブーメラン。投げると左へ曲がって飛び、落ちたらこむぎが拾って持ってくる
  const boomerang = createBoomerang({
    home: new THREE.Vector3(TABLE.center.x - 0.24, TABLE.top + 0.009, TABLE.center.z + 0.25),
    homeYaw: 0.6,
    clamp: (x, z, inset, from) => clampToBounds(x, z, inset, from),
    groundHeight: (x, z) => groundHeight(x, z),
    indoors: (x, z) => inHouseFootprint(x, z, 0),
    // 外の高いところ：家（壁と屋根、3.4m まで）とテニスの防球ネット（3m）にだけ当たる
    tallHit: (px, pz, x, y, z) => {
      if (y < 3.4 && inHouseFootprint(x, z, 0.2) && !inHouseFootprint(px, pz, 0.2)) return true;
      const b = COURT_BACKSTOP;
      return y < b.height && x > b.minX && x < b.maxX && Math.sign(pz - b.z) !== Math.sign(z - b.z);
    },
  });
  scene.add(boomerang.mesh);
  grabbables.push(boomerang.mesh);

  // カート 2 台。女の子のカートは速め（性格ごとに違う。girlpersonality.js）。スタートの枠の前（プレイヤー、青）と後ろ（女の子、ピンク）に置く
  const karts = {
    player: createKart({ color: 0x2b6fd6, number: '1', name: 'playerKart' }),
    her: createKart({ color: 0xe0609a, number: '2', name: 'herKart', perf: herStyle.perf }),
  };
  for (const [kart, slot] of [[karts.player, 0], [karts.her, 1]]) {
    const g = gridSlot(slot);
    kart.place(g.x, g.z, g.yaw);
    scene.add(kart.group);
  }
  // ポケバイ（プレイヤーが乗る）。スタートの線の後ろに置く
  const bike = createBike({ name: 'playerBike' });
  {
    const g = bikeGridSlot();
    bike.place(g.x, g.z, g.yaw);
    scene.add(bike.group);
  }
  // プレイヤーがポケバイに乗ると、女の子はコースの横で応援して、ラップを計る
  const bikeGame = camera ? createBikeGame({ character, bike, voice, scene }) : null;
  if (bikeGame) {
    bikeGame.onFinish = () => {
      character.watch(furniture.ball);
      catchGame?.resume();
    };
  }

  // シーソー（庭の左の芝生）。プレイヤーが片方に乗ると、女の子が反対に座る
  const seesaw = createSeesaw(tex);
  scene.add(seesaw.group);
  const seesawGame = camera ? createSeesawGame({ character, seesaw, voice }) : null;
  if (seesawGame) {
    seesawGame.onFinish = () => {
      character.watch(furniture.ball);
      catchGame?.resume();
    };
  }

  // 夜の花火（公園の奥の空）。開いたら、女の子がときどき声をあげる
  let fireworksShown = false;
  fireworks = createFireworks({
    scene,
    quality: textureQuality,
    isInside: () => Boolean(lighting?.inside),
    onBurst: () => {
      if (!fireworksShown) { fireworksShown = voice?.say('fireworksStart') ?? true; return; }
      voice?.say('fireworksBurst', { chance: 0.35 });
    },
  });
  fireworks.active = themeKey === 'night';

  // 二人乗りのブランコ（シーソーの左）。プレイヤーが右の席に乗ると、女の子が左の席に乗る
  const buranko = createBuranko(tex);
  scene.add(buranko.group);
  const burankoGame = camera ? createBurankoGame({ character, buranko, voice }) : null;
  if (burankoGame) {
    burankoGame.onFinish = () => {
      character.watch(furniture.ball);
      catchGame?.resume();
    };
  }

  // 庭の左の池と釣り。プレイヤーが桟橋のベンチの右に座ると、女の子が左に座って一緒に釣る
  scene.add(createPond(tex));
  let fishingGame = null;
  const fishing = createFishing({
    scene,
    onEvent: (kind, info) => {
      if (!fishingGame?.seated) return;
      const n = info ? `${info.name} ${info.cm}センチ` : '';
      if (kind === 'bite') voice?.say('fishingBite');
      // 声では魚の名前だけ（大きさは吹き出しに出す。VOICEVOX の声を前もって作っておけるように）
      else if (kind === 'caught') voice?.say('fishingCaught', { n, spoken: info?.name });
      else if (kind === 'escaped') voice?.say('fishingEscaped', { chance: 0.7 });
      else if (kind === 'girlCaught') voice?.say('fishingGirlCaught', { n, spoken: info?.name });
    },
  });
  fishingGame = camera ? createFishingGame({ character, fishing, voice }) : null;
  if (fishingGame) {
    fishingGame.onFinish = () => {
      character.watch(furniture.ball);
      catchGame?.resume();
    };
  }

  // 丘の東のふもとのサーキットと GT3。家の右の芝生に飾ってある GT3 に乗ると、暗くなって
  // サーキットのグリッドへ移る（女の子も自分の GT3 で並ぶ）。降りると、暗くなって丘の上へ戻る
  const circuit = createCircuit({ ground: park.hill.groundMaterial });   // 逃げ場の芝は、まわりの地面と同じ材質
  scene.add(circuit.group);
  scene.add(createTrackside({ quality: textureQuality }).group);   // 看板・タイヤの壁・観客・タイヤの跡
  const GT3_PARK = { x: 14.5, z: -0.6, yaw: -Math.PI / 2, y: 0.08 };   // y は飾り台の上面
  const gt3 = createGT3({ park: GT3_PARK });
  scene.add(gt3.group);
  // 高速道路と、家の東の芝生の東の端のガレージ。カブリオレ（models/cabriolet.glb。運転は GT3 と同じ。道の上だけを走る）
  road = createRoad();
  scene.add(road.group);
  road.setNight(themeKey === 'night' ? 1 : themeKey === 'sunset' ? 0.5 : 0);
  const f40 = createGT3({ park: F40_PARK, color: 0xc8161d, style: 'cabriolet', track: road.track, name: 'f40' });
  scene.add(f40.group);
  // ヘッドライト（本物の光源 2 つ。影は付けない）。夜に乗っているあいだだけ灯す。乗ったときに光源の数が変わると、
  // シェーダーの作り直しで十数秒固まるので、数は室内灯と一緒に変え（lighting.js の follow）、乗っていないあいだは明るさを 0 にする
  // ルームミラーを描くあいだは車を隠す（gt3.js の renderMirror）ので、車の子にはせず、場面に置いて車の位置に合わせる
  const headRig = new THREE.Group();
  headRig.name = 'headRig';
  let lampsBorrowed = false;      // 夜に潜っているあいだ、この 2 つをプレイヤーと女の子のヘッドライトに使う
  headRig.updateMatrixWorld = () => {
    if (lampsBorrowed) {
      headRig.matrixWorld.identity();
      for (const o of headRig.children) o.updateMatrixWorld(true);
      return;
    }
    f40.model.root.updateWorldMatrix(true, false);
    headRig.matrixWorld.copy(f40.model.root.matrixWorld);
    for (const o of headRig.children) o.updateMatrixWorld(true);
  };
  scene.add(headRig);
  const headlights = [-1, 1].map((side) => {
    const l = new THREE.SpotLight(0xfff1d6, 0, 80, 0.42, 0.55, 1.1);
    headRig.add(l, l.target);
    lighting?.follow(l);
    return l;
  });
  /** 明かりを車の所へ（戻す） */
  const lampsToCar = () => {
    lampsBorrowed = false;
    headlights.forEach((l, i) => {
      const side = i ? 1 : -1;
      l.position.set(side * 0.66, 0.62, 2.45);   // 車の鼻先より前（後ろに置くと自分の車を照らす）
      l.target.position.set(side * 0.9, 0, 24);
      l.color.setHex(0xfff1d6);
      l.distance = 80;
      l.angle = 0.42;
      l.penumbra = 0.55;
    });
    updateHeadlights?.();
  };
  const lampsToDivers = () => {
    lampsBorrowed = true;
    headlights.forEach((l, i) => {
      l.color.setHex(0xe9f6ff);
      l.distance = 15;
      l.angle = i ? 0.38 : 0.55;
      l.penumbra = 0.9;
      l.intensity = 0;
    });
  };
  lampsToCar();
  updateHeadlights = () => {
    if (lampsBorrowed) return;
    const on = f40Ridden && (themeKey === 'night' || themeKey === 'sunset');
    for (const l of headlights) l.intensity = !on ? 0 : themeKey === 'night' ? 90 : 45;
    for (const m of f40.model.headMats) m.emissiveIntensity = on ? 3 : 0.8;
  };
  let f40Ridden = false;
  let f40Wait = 0;
  const f40AtHome = () => Math.hypot(f40.group.position.x - F40_PARK.x, f40.group.position.z - F40_PARK.z) < 3 && Math.abs(f40.speed) < 1;
  {
    const stage = new THREE.Mesh(new THREE.CylinderGeometry(3.2, 3.3, 0.12, 40), new THREE.MeshStandardMaterial({ color: 0x3a3e46, roughness: 0.6, metalness: 0.3 }));
    stage.position.set(GT3_PARK.x, 0.02, GT3_PARK.z);
    stage.receiveShadow = true;
    scene.add(stage);
    const c = document.createElement('canvas');
    c.width = 512; c.height = 192;
    const x = c.getContext('2d');
    x.fillStyle = '#16203a'; x.fillRect(0, 0, 512, 192);
    x.fillStyle = '#fff'; x.font = 'bold 64px sans-serif'; x.textAlign = 'center';
    x.fillText('サーキットへ', 256, 84);
    x.font = '30px sans-serif';
    x.fillText('GTカーに乗ると移動します', 256, 150);
    const t = new THREE.CanvasTexture(c);
    t.colorSpace = THREE.SRGBColorSpace;
    const sign = new THREE.Mesh(new THREE.PlaneGeometry(2.4, 0.9), new THREE.MeshStandardMaterial({ map: t, roughness: 0.7 }));
    sign.position.set(GT3_PARK.x + 3.8, 1.5, GT3_PARK.z);
    sign.rotation.y = -Math.PI / 2;
    scene.add(sign);
    const post = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.05, 1.1, 8), new THREE.MeshStandardMaterial({ color: 0x888888 }));
    post.position.set(GT3_PARK.x + 3.85, 0.55, GT3_PARK.z);
    scene.add(post);
  }
  const gt3Race = camera ? createGT3Race({ scene, character, playerCar: gt3, circuit, voice }) : null;
  // 移るときに画面を暗くする幕（カメラの子。VR でも頭についてくる）
  const fader = new THREE.Mesh(
    new THREE.SphereGeometry(0.3, 16, 12),
    new THREE.MeshBasicMaterial({ color: 0x000000, transparent: true, opacity: 0, side: THREE.BackSide, depthTest: false, depthWrite: false, fog: false }),
  );
  fader.renderOrder = 10000;
  fader.frustumCulled = false;
  fader.visible = false;
  camera?.add(fader);
  let fade = 0;
  const blackout = () => { fade = 1.4; fader.visible = true; fader.material.opacity = 1; };

  // 放し飼いのコーギー「こむぎ」。庭と公園を歩きまわり、ときどき全力で走りまわる
  const corgiEye = new THREE.Vector3();
  // 家の前の柵（真ん中の切れ目は通れる）と、庭の木・ベンチ・滑り台も通り抜けない
  const corgiFence = (x, z, inset) => Math.abs(z - PARK.fence.z) < 0.06 + inset && Math.abs(x - PARK.fence.gapX) > PARK.fence.gap / 2 - inset && Math.abs(x - PARK.fence.gapX) < PARK.fence.length / 2 + inset;
  /** 庭の物 o のまん中の線から (x, z) までの向きと距離 */
  const fromObstacle = (o, x, z) => {
    const ux = (o.x2 ?? o.x) - o.x;
    const uz = (o.z2 ?? o.z) - o.z;
    const k = ux || uz ? THREE.MathUtils.clamp(((x - o.x) * ux + (z - o.z) * uz) / (ux * ux + uz * uz), 0, 1) : 0;
    const dx = x - o.x - ux * k;
    const dz = z - o.z - uz * k;
    return { dx, dz, d: Math.hypot(dx, dz) };
  };
  const corgiFree = (x, z, inset) => canStand(x, z, inset) && !corgiFence(x, z, inset) && PARK.obstacles.every((o) => fromObstacle(o, x, z).d >= o.r * 0.7 + inset);
  const corgiClamp = (x, z, room, from = null) => {
    let p = clampToBounds(x, z, room, from);
    const inset = Math.min(room, 0.3);
    // 丸い物は、まわりを滑るように外へ押し出す
    for (const o of PARK.obstacles) {
      const { dx, dz, d } = fromObstacle(o, p.x, p.z);
      const keep = o.r * 0.7 + inset;
      if (d < keep) p = d > 1e-4 ? { x: p.x + (dx / d) * (keep - d), z: p.z + (dz / d) * (keep - d) } : { x: p.x + keep, z: p.z };
    }
    if (corgiFence(p.x, p.z, inset)) {
      const side = Math.sign((from ?? p).z - PARK.fence.z) || 1;
      p = { x: p.x, z: PARK.fence.z + side * (0.061 + inset) };
    }
    return p;
  };
  const corgi = camera ? createCorgi({
    scene,
    clamp: corgiClamp,
    canStand: corgiFree,
    groundHeight: (x, z) => groundHeight(x, z),
    playerPosition: () => camera.getWorldPosition(corgiEye),
    // 女の子がサーキットにいるあいだは、ついていかない
    girlPosition: () => (character.body.loaded && !gt3Race?.active && !beachGame?.active ? character.body.position : null),
    ball: furniture.ball,
    boomerang,
    voice,
    onPet: () => friendship?.corgi(),
    areas: [
      { minX: -5.5, maxX: 5.5, minZ: -13, maxZ: -4.5 },     // 庭
      { minX: HOUSE_EAST + 0.8, maxX: 21, minZ: -5, maxZ: 4 }, // 家の右（GT3 の所。ビリヤードの部屋より東）
      { minX: -16, maxX: -6.5, minZ: -5.5, maxZ: 4.5 },     // 家の左（メリーゴーランドのまわり）
      { minX: -16.5, maxX: -6, minZ: -13.5, maxZ: -6 },     // 遊び場
      { minX: -30, maxX: -17.5, minZ: -8, maxZ: -6 },       // 池のほとり
    ],
  }) : null;
  let corgiMode = '';

  // 家の左の芝生のメリーゴーランド。プレイヤーが木馬に乗ると、女の子がすぐ前の木馬に横乗りする
  const carousel = createCarousel();
  scene.add(carousel.group);
  let carouselRidden = false;
  const carouselGame = camera ? createCarouselGame({ character, carousel, voice }) : null;
  if (carouselGame) {
    carouselGame.onFinish = () => {
      character.watch(furniture.ball);
      catchGame?.resume();
    };
  }

  // 家の左の芝生の奥（池の南）の観覧車。プレイヤーがゴンドラに乗ると、女の子も隣に乗る
  const ferris = createFerrisWheel();
  scene.add(ferris.group);
  let ferrisRidden = false;
  const ferrisGame = camera ? createFerrisGame({ character, ferris, voice, camera }) : null;
  if (ferrisGame) {
    ferrisGame.onFinish = () => {
      character.watch(furniture.ball);
      catchGame?.resume();
    };
  }

  // 崖の下の砂浜。看板で行き来する（暗くしてから移す）。女の子も下りてきてビーチボールで遊ぶ
  const beach = createBeach(tex);
  scene.add(beach.group);
  const beachGame = camera ? createBeachGame({ character, beach, voice, playerPosition: () => camera.getWorldPosition(beachEye) }) : null;
  const beachEye = new THREE.Vector3();
  const beachLook = new THREE.Vector3();
  if (beachGame) {
    beachGame.onFinish = () => {
      character.watch(furniture.ball);
      catchGame?.resume();
    };
    beach.onBall = (kind, by) => beachGame.onBall(kind, by);
    beach.onShell = (n, all) => beachGame.onShell(n, all);
    beach.onPoint = (winner, score, game) => beachGame.onPoint(winner, score, game);
  }
  // 砂浜の東の桟橋とクルーザー。プレイヤーが乗ると、女の子も桟橋を渡ってきて隣に座り、島をめぐる
  // 自分で操縦する。ぶつかる物：海の浅瀬・岩場・桟橋・島・灯台（seaBlocked）、高架の橋脚、ジェットスキー
  const cruiser = createCruiser({
    blocked: (x, z) => seaBlocked(x, z) || road.pierBlocked(x, z) || jetskiBlocks(x, z),
    tex,
  });
  scene.add(cruiser.group);
  let cruiserRidden = false;
  const cruiserGame = camera ? createCruiserGame({ character, cruiser, beach, voice, scene, playerHead: (out) => camera.getWorldPosition(out) }) : null;
  if (cruiserGame) {
    cruiser.onBump = (v) => cruiserGame.onBump(v);
    cruiserGame.onFinish = () => {
      if (beachGame?.active) beachGame.resume();
      else {
        character.watch(furniture.ball);
        catchGame?.resume();
      }
    };
  }
  // 桟橋の西の横のジェットスキー。自分で運転し、女の子は後ろに横乗り。クルーザーにはぶつかる
  const cruiserBlocks = (x, z) => {
    const b = cruiser.boat.position;
    const y = cruiser.state.yaw;
    const dx = x - b.x;
    const dz = z - b.z;
    // 前へ 7.4m（とがった船首）、後ろへ 5.5m、横へ 1.85m（と少しの余白）
    const f = dx * Math.sin(y) + dz * Math.cos(y);
    return f > -5.9 && f < 7.8 && Math.abs(dx * Math.cos(y) - dz * Math.sin(y)) < 2.3;
  };
  // クルーザーから見たジェットスキー（長さ 3.3m・幅 1.2m ＋余白）
  const jetskiBlocks = (x, z) => {
    const p = jetski.position;
    const y = jetski.state.yaw;
    const dx = x - p.x;
    const dz = z - p.z;
    return Math.abs(dx * Math.sin(y) + dz * Math.cos(y)) < 2.1 && Math.abs(dx * Math.cos(y) - dz * Math.sin(y)) < 1.0;
  };
  const jetski = createJetski({ blocked: (x, z) => cruiserBlocks(x, z) || road.pierBlocked(x, z) });
  scene.add(jetski.group);
  // 水しぶき・タイヤの煙・砂ぼこり
  const vehicleSpray = createVehicleSpray({ scene, jetski, cruiser, cars: [[gt3, 'gt3'], [f40, 'cabriolet']], karts: [karts.player, karts.her], bike, herCar: gt3Race?.herCar.root, quality: textureQuality });
  // 海のイルカ（4 頭）。周遊の道に沿って泳ぎ、ときどき跳ぶ。走っている船の横に寄ってきて並んで泳ぐ
  const dolphins = createDolphins({ count: 4, blocked: (x, z) => seaBlocked(x, z) || road.pierBlocked(x, z) });
  scene.add(dolphins.group);
  cruiserGame?.setDolphins(dolphins);
  // カモメ（7 羽）。砂浜・桟橋・丘の北の崖の縁・沖の上を輪を描いて飛ぶ。船に乗っていると 3 羽がついてくる
  const seagulls = createSeagulls({ sound: Boolean(camera) });
  scene.add(seagulls.group);
  const gullEar = new THREE.Vector3();
  const seaEye = new THREE.Vector3();
  const whaleEar = new THREE.Vector3();
  // トビウオ：船で沖を走っていると、前や横から群れで飛び出して滑空する。女の子が乗っていたら声をあげる
  const flyingFish = createFlyingFish({ blocked: (x, z) => seaBlocked(x, z) || road.pierBlocked(x, z), pier: { x: PIER.x, z: PIER.headZ } });
  scene.add(flyingFish.group);
  flyingFish.onLaunch = () => { if (cruiserGame?.active || jetskiGame?.active) voice?.say('flyingFish', { chance: 0.6 }); };
  // ホエールウォッチング：島巡りの道のいちばん沖に、マッコウクジラの親子。潮を吹く・尾びれを上げて潜る。
  // 女の子が船（クルーザー・ジェットスキー）に乗っていて、近く（160m 以内）なら、声をあげてそっちを見る
  const whales = createWhales({ blocked: (x, z) => seaBlocked(x, z) || road.pierBlocked(x, z) });
  scene.add(whales.group);
  const whaleSeenAt = new THREE.Vector3();
  let whaleFound = false;
  const girlBoat = () => {
    if (cruiserRidden && cruiserGame?.seated) return cruiser.boat.position;
    if (jetskiRidden && jetskiGame?.seated) return jetski.position;
    return null;
  };
  const whaleWatch = (x, y, z, line, chance) => {
    const b = girlBoat();
    if (!b || Math.hypot(x - b.x, z - b.z) > 160) return;
    voice?.say(whaleFound ? line : 'whaleFound', { chance: whaleFound ? chance : 1 });
    whaleFound = true;
    cruiserGame?.look(whaleSeenAt.set(x, y, z), 3.5);
  };
  // クジラの音は、砂浜と海の上（高さ -12m より下）でだけ鳴らす。丘の上では、姿も見えないのに音だけ聞こえて不自然だった
  const whaleAudible = () => Boolean(camera) && camera.getWorldPosition(whaleHearAt).y < -12;
  const whaleHearAt = new THREE.Vector3();
  whales.onBlow = (x, y, z, strong) => {
    // 潮吹きの音（プシューッ）。遠くまで聞こえる（30m で半分）
    if (whaleAudible()) soundAt(whaleSeenAt.set(x, y, z), 'whaleBlow', Math.min(1, strong), 30);
    whaleWatch(x, y + 2.5, z, 'whaleBlow', 0.8);
  };
  whales.onFluke = (x, z) => whaleWatch(x, SEA_LEVEL + 2, z, 'whaleDive', 0.9);
  // スキューバダイビング：浜の西の受付から、沖のサンゴ礁（reef.js）へ潜る。熱帯魚（reeffish.js）。女の子もいっしょに（divegame.js）
  const reef = createReef();
  scene.add(reef.group);
  const reefFish = createReefFish({ reef });
  scene.add(reefFish.group);
  const diver = createDiving({ scene, renderer, camera, reef, groundAt: (x, z) => hillHeight(x, z), beachGround });
  let diveRidden = false;
  const diveEye = new THREE.Vector3();
  const diveGame = camera ? createDiveGame({ character, diving: diver, reef, fish: reefFish, voice, playerHead: (out) => camera.getWorldPosition(out) }) : null;
  if (diveGame) {
    diveGame.onFinish = () => {
      if (beachGame?.active) beachGame.resume();
      else {
        character.watch(furniture.ball);
        catchGame?.resume();
      }
    };
  }
  // 水の中の見え方：霧を暗い青に濃く（18m 先は見えない）、空も同じ色に。出たら、いまの時間の見え方へ戻す
  // 時間帯ごとの、水の色・水面の色・差しこむ光の強さ。夜は月明かりだけの深い青で、ヘッドライト（車の明かりを借りる）と、光るサンゴ・夜光虫・クラゲが見える
  const WATER_LOOK = {
    day: { water: 0x0b3f5a, surface: 0xffffff, light: 1, far: 18 },
    sunset: { water: 0x173a52, surface: 0xf0b9a0, light: 0.6, far: 17 },
    night: { water: 0x04152a, surface: 0x16304f, light: 0.35, far: 17 },
  };
  let savedBackground = null;
  diver.onUnderwater = (on) => {
    reefFish.group.visible = on;
    if (!on) {
      scene.background = savedBackground;
      reef.setGlow(0);
      diver.night.on = false;
      if (lampsBorrowed) lampsToCar();
      lighting?.setTheme(themeKey);
      return;
    }
    savedBackground = scene.background;
    waterLook();
  };
  const lampAt = new THREE.Vector3();
  const lampDir = new THREE.Vector3();
  /** 夜の海：ヘッドライトを、見ているほうへ向ける */
  function updateNightSea(dt) {
    if (!lampsBorrowed) return;
    const [mine, hers] = headlights;
    diver.headlamp(mine.position, lampDir, diveEye);
    mine.target.position.copy(mine.position).add(lampDir);
    mine.intensity = 75;
    const lamp = diveGame?.lamp ?? null;
    hers.intensity = lamp ? 45 : 0;
    if (lamp) { hers.position.copy(lamp.pos); hers.target.position.copy(lampAt.copy(lamp.pos).add(lamp.dir)); }
    diver.night.update(dt, diveEye, diver.swimSpeed, diveGame?.active ? diveGame.position : null, lamp);
  }
  waterLook = () => {
    if (!diver.active) return;
    const night = themeKey === 'night';
    reef.setGlow(night ? 1.9 : 0);
    if (night && lighting) lighting.sun.intensity *= 0.03;      // 月の光を弱める（砂の照り返しがぎらつかず、光るものが引き立つ。setTheme で戻る）
    diver.night.on = night;
    if (diveGame) diveGame.night = night;
    if (night && !lampsBorrowed) lampsToDivers(); else if (!night && lampsBorrowed) lampsToCar();
    // 背景も水の色に（何も描かれない所が黒く見えないように）
    const look = WATER_LOOK[themeKey] ?? WATER_LOOK.day;
    const WATER = look.water;
    diver.setSurface(look.surface);
    reef.setLight(look.light);
    diver.rings.setLight(look.light);
    scene.background = new THREE.Color(WATER);
    if (scene.fog) { scene.fog.color.setHex(WATER); scene.fog.near = 0.5; scene.fog.far = look.far; }
    const u = park.skyUniforms;
    for (const k of ['topColor', 'bottomColor', 'horizonColor']) u[k]?.value.setHex(WATER);
    // 水の中では、太陽・月・星・光の輪・夕方の帯を描かない（水面の上に戻ると setTheme で戻る）
    if (u.discRadius) { u.discRadius.value = 0; u.glowColor.value.setHex(0); u.bandColor.value.setHex(0); u.stars.value = 0; u.cloudAmount.value = 0; }
  };
  // バブルリングをくぐった音（続けるほど高く）。女の子も喜ぶ
  diver.rings.onPass = ({ chain, gold }) => {
    impact.play(gold ? 'ringGold' : 'ring', 0.7, null, 2 ** (Math.min(chain - 1, 7) / 6));
    if (gold && diveGame?.active) character.body.emote('ooyorokobi', 2.5);
  };
  diver.rings.onFinish = () => { impact.play('ringDone', 0.8); if (diveGame?.active) character.body.emote('ooyorokobi', 4); };
  // 息の音：吸う（シューッ）と、吐いた泡（ぶくぶく）
  diver.onBreath = (kind) => impact.play(kind === 'in' ? 'regIn' : 'bubbles', 0.55);
  whales.onBreach = (x, y, z) => whaleWatch(x, y, z, 'whaleJump', 1);
  // 跳んだクジラが水に落ちる「ザバーン」（遠くまで聞こえる）
  whales.onSplash = (x, y, z, strength) => { if (whaleAudible()) soundAt(whaleSeenAt.set(x, y, z), 'whaleSplash', Math.min(1, strength), 40); };
  let jetskiRidden = false;
  let jetskiWait = 0;
  const jetskiGame = camera ? createJetskiGame({ character, jetski, beach, voice, scene, playerHead: (out) => camera.getWorldPosition(out) }) : null;
  if (jetskiGame) {
    jetski.onBump = (v) => jetskiGame.onBump(v);
    jetskiGame.onFinish = () => {
      if (beachGame?.active) beachGame.resume();
      else {
        character.watch(furniture.ball);
        catchGame?.resume();
      }
    };
  }
  // カブリオレ：プレイヤーが運転席に座ると、女の子が助手席に来る
  const f40Game = camera ? createF40Game({ character, car: f40, voice, playerHead: (out) => camera.getWorldPosition(out), isNight: () => themeKey === 'night' }) : null;
  if (f40Game) {
    f40Game.onFinish = () => {
      character.watch(furniture.ball);
      catchGame?.resume();
    };
  }
  // 丘の南西のふもとの飛行場とセスナ。看板で行くと女の子も来て、セスナの右の席に乗る
  const cessna = createCessna({ onTravel: (dest) => travel(dest) });
  scene.add(cessna.group, cessna.field);
  let cessnaRidden = false;
  let cessnaWait = 0;
  const cessnaGame = camera ? createCessnaGame({ character, cessna, voice, scene, playerHead: (out) => camera.getWorldPosition(out) }) : null;
  if (cessnaGame) {
    cessnaGame.onFinish = () => {
      character.watch(furniture.ball);
      catchGame?.resume();
    };
  }
  cessna.onEvent = (kind) => {
    // ぶつかったら暗くして、止めておく所へ（cessna.js が戻す）
    if (kind === 'crash') blackout();
    cessnaGame?.onEvent(kind);
  };
  // 家の南のジェットコースター。プレイヤーが乗ると、女の子も隣に乗る
  const coaster = createCoaster();
  scene.add(coaster.group);
  let coasterRidden = false;
  const coasterEye = new THREE.Vector3();
  const coasterGame = camera ? createCoasterGame({ character, coaster, voice, scene, playerHead: (out) => camera.getWorldPosition(out) }) : null;
  if (coasterGame) {
    coasterGame.onFinish = () => {
      character.watch(furniture.ball);
      catchGame?.resume();
    };
  }
  void coasterEye;
  // 観覧車の南のパットゴルフ。芝地に入ると、女の子も来て交互に打つ
  const golf = createGolf();
  scene.add(golf.group);
  golf.drawBoard([[], []], [0, 0]);
  const golfEye = new THREE.Vector3();
  const golfGame = camera ? createGolfGame({ character, golf, voice, camera, playerHead: (out) => camera.getWorldPosition(out) }) : null;
  if (golfGame) {
    golfGame.onFinish = () => {
      character.watch(furniture.ball);
      catchGame?.resume();
    };
  }
  // ビリヤード：ビリヤードの部屋に入ると、女の子が来て交互に突く
  const billiardEye = new THREE.Vector3();
  const billiardGame = camera ? createBilliardGame({ character, billiards, voice, scene, camera, playerHead: (out) => camera.getWorldPosition(out) }) : null;
  if (billiardGame) {
    billiardGame.onFinish = () => {
      character.watch(furniture.ball);
      catchGame?.resume();
    };
  }
  // 座れる所（ソファー・食卓の椅子・庭のベンチ・パラソルの下）。座ると女の子が来て、隣か向かいで話す
  const seats = createSeats();
  scene.add(seats.group);
  const talk = camera ? createTalk({ voice, body: character.body, chat: girlPersonality().chat,
    // 気の合う返事：その子の agree にあるもの。決めていない子は、女の子が笑う返事
    onAnswer: (key, smile) => { if (girlPersonality().agree?.includes(key) ?? smile) friendship?.talked(key); },
  }) : null;
  if (talk) scene.add(talk.vrPanel);
  const seatEye = new THREE.Vector3();
  const seatGame = talk ? createSeatGame({ character, talk, voice, playerHead: (out) => camera.getWorldPosition(out), isNight: () => themeKey === 'night' }) : null;
  if (seatGame) {
    seatGame.onFinish = (spot) => {
      // 砂浜ならビーチバレーへ、ほかはキャッチボール（部屋なら部屋のうろうろ）へ
      if (beachGame?.active) beachGame.resume();
      else {
        character.watch(furniture.ball);
        catchGame?.resume();
      }
      void spot;
    };
  }
  void seatEye;
  /** 看板：砂浜へ / 丘の上へ。暗くしてから、プレイヤー（main.js の onPlayerTravel）と女の子を移す */
  const travelPoint = new THREE.Vector3();
  /**
   * 砂浜・飛行場に着いたことを、そこの遊びに知らせる（女の子も来る）。丘の上の遊びを女の子がまだ片づけている
   * （カートを止める・馬から降りるなど）あいだは待つ。途中で呼ぶと、乗り物に付いたまま砂浜へ移ってしまう
   */
  let arriving = null;
  const HILL_PLAYS = ['kart', 'bike', 'seesaw', 'buranko', 'fishing', 'horse', 'carousel', 'f40', 'ferris', 'coaster', 'golf', 'billiard', 'seat'];
  function arrive(where) { arriving = where; checkArriving(); }
  function checkArriving() {
    if (!arriving || HILL_PLAYS.some((name) => plays[name]?.active)) return;
    const game = arriving === 'beach' ? beachGame : cessnaGame;
    if (game) game.playerHere = true;
    arriving = null;
  }
  /** 砂浜から (x, z) へ離れる：海の遊びと砂浜の席をその場で終えて、女の子もそこへ */
  function leaveBeach(x, z) {
    const sea = [cruiserGame, jetskiGame, diveGame].filter((g) => g?.active && g.state !== 'waitStand');
    if (seatGame?.active && seatGame.spot?.where === 'beach') sea.push(seatGame);
    for (const g of sea) (g.cancel ?? g.finish)();
    travelPoint.set(x, 0, z);
    if (beachGame?.wanted) { beachGame.playerHere = false; beachGame.leave(travelPoint); }
    else if (sea.length) character.body.position.set(x + 1.1, 0, z + 0.6);
  }
  function travel(dest) {
    blackout();
    arriving = null;
    if (dest === 'airfield') {
      onPlayerTravel?.(AIRFIELD_ARRIVAL.x, AIRFIELD_ZONE.y, AIRFIELD_ARRIVAL.z, { x: -0.9, z: -0.45 });
      arrive('airfield');
      return;
    }
    if (dest === 'hillFromAirfield') {
      travelPoint.set(HILL_RETURN.x, 0, HILL_RETURN.z);
      onPlayerTravel?.(travelPoint.x, 0, travelPoint.z, { x: 0.3, z: -1 });
      if (cessnaGame) { cessnaGame.playerHere = false; cessnaGame.leave(travelPoint); }
      return;
    }
    if (dest === 'beach') {
      beach.bottomPoint(travelPoint);
      onPlayerTravel?.(travelPoint.x, travelPoint.y, travelPoint.z - 0.4, { x: 0, z: -1 });
      arrive('beach');
    } else {
      beach.topPoint(travelPoint);
      onPlayerTravel?.(travelPoint.x, 0, travelPoint.z, { x: 0, z: 1 });
      if (beachGame) { beachGame.playerHere = false; beachGame.leave(travelPoint); }
    }
  }
  let onPlayerTravel = null;
  /**
   * 地図（map.js）で選んだ所へ移る。暗くしてから。乗り物に乗っている・座っているときは、main.js が先に降ろす。
   * (x, z) が歩けない所（池の水・遊具の中・矩形の外）なら、いちばん近い歩ける所へ。
   * 砂浜と丘の上・飛行場のあいだを行き来するときは、看板と同じく砂浜・飛行場の遊びに知らせる（女の子も移る）。
   * 女の子はふだんは移さない（キャッチボールは庭へ連れ戻すので）。遊びを始めると、いつものように来る
   * @returns {boolean} 移ったか
   */
  function mapTravel(x, z, look = null, dest = null) {
    // 看板と同じ行き来（飛行場）。砂浜にいたら、丘の上を通って行く扱いにする
    if (dest) {
      leaveBeach(HILL_RETURN.x, HILL_RETURN.z);
      travel(dest);
      return true;
    }
    const p = freeSpotNear(x, z);
    if (!p) return false;
    if (!look && camera) {
      camera.getWorldDirection(travelPoint);
      look = { x: travelPoint.x, z: travelPoint.z };
    }
    const len = Math.hypot(look?.x ?? 0, look?.z ?? 0);
    look = len > 1e-4 ? { x: look.x / len, z: look.z / len } : { x: 0, z: -1 };
    const toBeach = inBeach(p.x, p.z) || onPier(p.x, p.z);
    blackout();
    arriving = null;
    onPlayerTravel?.(p.x, groundHeight(p.x, p.z), p.z, look);
    if (!toBeach) leaveBeach(p.x, p.z);
    else if (!beachGame?.wanted) arrive('beach');
    if (cessnaGame?.wanted) { cessnaGame.playerHere = false; travelPoint.set(p.x, 0, p.z); cessnaGame.leave(travelPoint); }
    return true;
  }
  /** (x, z) のまわりで、プレイヤーが立てるいちばん近い所（10m 以内）。立てるかは「寄せても動かない」で見る */
  function freeSpotNear(x, z) {
    const inset = 0.3;
    const start = clampToRegions(x, z, inset);
    const ok = (px, pz) => {
      const q = clampToBounds(px, pz, inset, { x: px, z: pz });
      // 崖の階段の門のすぐ前は、立つと砂浜へ運ばれるので避ける
      const gate = Math.abs(px - STAIRS.x) < STAIRS_GATE_HALF + 0.3 && pz < STAIRS_TOP_AREA.minZ + 0.6;
      return !gate && Math.abs(q.x - px) < 1e-6 && Math.abs(q.z - pz) < 1e-6;
    };
    if (ok(start.x, start.z)) return start;
    for (let r = 0.3; r <= 10; r += 0.3) {
      const n = Math.max(8, Math.round(r * 8));
      for (let k = 0; k < n; k++) {
        const a = (k / n) * Math.PI * 2;
        const q = clampToRegions(start.x + Math.cos(a) * r, start.z + Math.sin(a) * r, inset);
        if (ok(q.x, q.z)) return q;
      }
    }
    return null;
  }
  beach.onTravel = travel;
  beach.onBallSelect = () => {
    if (!camera || !beachGame?.wanted) return;
    camera.getWorldPosition(beachEye);
    camera.getWorldDirection(beachLook);
    if (beachEye.distanceTo(beach.ball.position) > 8) return;
    beach.hitFrom(beachEye, beachLook, beachGame.active ? character.body.position : null);
  };

  // 池の奥の厩と馬場。馬に乗ると、はじめは女の子が引き馬で 1 周、そのあとは自分で乗る
  const stable = createStable(tex);
  scene.add(stable.group);
  let horseGame = null;
  let horseRidden = false;
  // 馬は馬場の外（庭・公園・丘の上）へも出られる。家の中（と掃き出し窓の通り道）には入らない
  // 家（本の部屋とビリヤードの部屋）には入らない
  const horseBlocked = (x, z) => (x > ROOM.minX - 0.4 && x < ROOM.maxX + 0.4 && z > ROOM.minZ - 1.4 && z < ROOM.maxZ + 0.4)
    || (x > ROOM.maxX && x < HOUSE_EAST + 0.4 && z > ANNEX.minZ - 0.6 && z < ANNEX.maxZ + 0.6);
  const horse = createHorse({ paddock: PADDOCK, park: HORSE_PARK, gate: GATE, ground: (x, z) => groundHeight(x, z), blocked: horseBlocked, clampTo: (x, z, from) => clampToBounds(x, z, 0.25, from), onGait: (g, prev) => horseGame?.onGait(g, prev) });
  scene.add(horse.group, horse.reins, horse.leadRope);
  horseGame = camera ? createHorseGame({ character, horse, voice, scene, playerHead: (out) => camera.getWorldPosition(out) }) : null;
  if (horseGame) {
    horseGame.onFinish = () => {
      character.watch(furniture.ball);
      catchGame?.resume();
    };
  }

  // プレイヤーがカートに乗ると、女の子もピンクのカートに乗る。スタートの枠に並ぶとレース
  const kartRace = camera ? createKartRace({ scene, playerKart: karts.player, herKart: karts.her, voice, skill: herStyle.skill, chase: herStyle.chase }) : null;
  const kartGame = camera
    ? createKartGame({
      character, kart: karts.her, playerKart: karts.player, voice, race: kartRace, attack: herStyle.attack,
      clamp: (x, z, from) => clampToBounds(x, z, 0.75, from),
    })
    : null;
  if (kartGame) {
    kartGame.onFinish = () => {
      character.watch(furniture.ball);
      catchGame?.resume();
    };
  }

  // テニス。プレイヤーがラケットを持ってコートに入ると、キャッチボールから体を引き取る
  const tennisGame = camera
    ? createTennisGame({
      character, balls: tennisBalls, racket: herRacket, playerRacket: furniture.racket, camera, scene, voice,
    })
    : null;
  if (tennisGame) {
    tennisGame.onFinish = () => {
      character.watch(furniture.ball);
      catchGame?.resume();
    };
  }

  // --- VR のサーブ：ラケットを持っていないほうの手のトリガーで、球がかごから出て、打ちやすい所へゆっくり上がる ------------
  const serveHead = new THREE.Vector3();
  const serveDir = new THREE.Vector3();
  const serveHint = textPlane(512, 110, 0.055);
  scene.add(serveHint.sprite);
  let serveCount = 0;
  let serveWait = 0;
  /** プレイヤーが VR で、ラケットを持って、コートの手前側にいるか */
  function canServe() {
    const d = furniture.racket.userData;
    if (!tennisGame || !renderer.xr.isPresenting || !d.held || d.heldBy !== 'player') return false;
    camera.getWorldPosition(serveHead);
    return onCourt(serveHead.x, serveHead.z) && serveHead.z > NET.z + 0.6;
  }
  function serveToss() {
    if (!canServe() || serveWait > 0) return false;
    // かごから 1 つ。空なら、止まっている球（こちら側を先に。無ければネットの向こうの球も）
    const still = tennisBalls.filter((b) => !b.userData.held && !b.userData.inBasket && !b.userData.serve && b.userData.velocity.lengthSq() < 0.05);
    const ball = basket.take() ?? still.find((b) => b.position.z > NET.z) ?? still[0];
    if (!ball) return false;
    // ラケットを持つ手の側の、顔の少し前。目の高さから 20cm あまり上がって、ゆっくり下りてくる
    camera.getWorldDirection(serveDir).setY(0);
    if (serveDir.lengthSq() < 1e-4) serveDir.set(0, 0, -1);
    serveDir.normalize();
    const side = furniture.racket.parent?.userData.handedness === 'left' ? -1 : 1;
    ball.position.set(serveHead.x + serveDir.x * 0.55 - serveDir.z * 0.25 * side, serveHead.y, serveHead.z + serveDir.z * 0.55 + serveDir.x * 0.25 * side);
    ball.userData.velocity.set(0, 1.0, 0);
    ball.userData.spin.set(0, 0, 0);
    tennisGame.startServe(ball);
    serveCount++;
    serveWait = 0.8;
    return true;
  }
  /** 手で上げたトスも、同じようにゆっくりにする（ラケットを持って、上へ離したとき） */
  function handToss(ball) {
    if (!canServe() || ball.userData.velocity.y < 0.4) return;
    const v = ball.userData.velocity;
    v.set(v.x * 0.3, Math.min(1.3, v.y * 0.5), v.z * 0.3);
    tennisGame.startServe(ball);
  }
  function updateServe(dt) {
    tennisGame?.tickServe(dt);
    serveWait = Math.max(0, serveWait - dt);
    const other = serveCount < 3 && canServe() ? controllersOf?.().find((c) => c.visible && !c.userData.held) : null;
    serveHint.sprite.visible = Boolean(other) && serveWait === 0;
    if (!serveHint.sprite.visible) return;
    other.getWorldPosition(serveHint.sprite.position).y += 0.11;
    serveHint.write(['トリガーでトス'], { box: true });
  }
  let controllersOf = null;

  // 歩ける範囲。掃き出し窓から庭へ出られるようになったので、単純な箱ひとつ
  // ではなく「部屋」「窓の通り道」「庭」の 3 つの矩形の和で表す。隣り合う
  // 矩形をわずかに重ねておくと、境目で引っかからずに通り抜けられる。
  //
  // 通り道の幅は room.doorway がそのまま返す「引き戸が開いている側」の幅。
  // 見た目の開口と歩ける幅がずれていると、ガラスをすり抜けたり、
  // 開いて見えるのに進めなかったりして、どちらも気持ち悪い。
  const MARGIN = 0.35;
  const outerZ = ROOM.minZ - ROOM.wall;       // 外壁の外面
  const door = room.doorway;
  //
  // 通り道は壁の厚みぶんではなく、**前後に 1m ほど長く** 取る。inset（体や
  // 物の半径ぶんの余白）は矩形を四方から縮めるので、隣り合う矩形が薄くしか
  // 重なっていないと、縮めた瞬間に継ぎ目に隙間が空いて通り抜けられなくなる。
  // 実際これで「外に出られない」状態になっていた。長い筒にしておけば、
  // 縮めても部屋側・庭側と必ず重なる。はみ出した部分はどちらも既に歩ける
  // 場所なので、和集合としての形は変わらない。
  const THROUGH = 1.0;
  const regions = [
    { minX: ROOM.minX + MARGIN, maxX: ROOM.maxX - MARGIN, minZ: ROOM.minZ + MARGIN, maxZ: ROOM.maxZ - MARGIN },
    // ビリヤードの部屋と、本の部屋の東の壁の出入り口（両方の部屋へ 1m ずつ食い込ませる）。台は clampToBounds で外す
    { minX: ANNEX.minX + MARGIN, maxX: ANNEX.maxX - MARGIN, minZ: ANNEX.minZ + MARGIN, maxZ: ANNEX.maxZ - MARGIN },
    { minX: ROOM.maxX - MARGIN - THROUGH, maxX: ANNEX.minX + MARGIN + THROUGH, minZ: EAST_DOOR.z - EAST_DOOR.width / 2 + 0.18, maxZ: EAST_DOOR.z + EAST_DOOR.width / 2 - 0.18 },
    { minX: door.x - door.width / 2 + 0.18, maxX: door.x + door.width / 2 - 0.18, minZ: outerZ - THROUGH, maxZ: ROOM.minZ + MARGIN + THROUGH },
    // 庭は手前の防球ネットのすぐ前まで
    { minX: GARDEN.minX, maxX: GARDEN.maxX, minZ: COURT_BACKSTOP.z + 0.05, maxZ: outerZ - 0.2 },
    // 庭の奥のテニスコート（外まわりまで）。左右と奥は柵、手前は防球ネットなので、
    // ここが境目になる。庭とはネットの右端の入口だけでつながる
    courtRegion(),
    // 入口。ネットの右端から右の柵まで。コートと庭の両方へ 1m ほど食い込ませる
    // （inset で縮めても継ぎ目が切れないように）
    {
      minX: COURT_BACKSTOP.maxX, maxX: COURT_BACKSTOP.gapMaxX,
      minZ: COURT_BACKSTOP.z - 1.2, maxZ: COURT_BACKSTOP.z + 1.0,
    },
    // 庭の右のカートコース。庭（x 6 まで）と 1m 重ねてつなぐ（inset 0.25 で両側から縮めても
    // 継ぎ目が切れないように。0.2m だと庭の端で止まった）。テニスコートの右の柵
    // （x 4.5）とのあいだは庭の芝で、コートの外まわりとは重ならない
    { ...KART_TRACK.area },
    // 庭の左のポケバイのコース（と、その手前の芝生）。庭（x -6 から）と 1m 重ねてつなぐ。
    // テニスコートの左の柵（x -4.5）とは重ならない
    { ...BIKE_TRACK.area },
    // さらに左の池のまわり（pond.js）。ポケバイの範囲と 0.5m 重ねる。左の生け垣は x -32.5。
    // 池の水の上は clampToBounds の最後で外す（桟橋の上は歩ける）
    { minX: -31.5, maxX: -16.5, minZ: -33.5, maxZ: -5.5 },
    // 家の左の芝生（メリーゴーランド）。庭（x -6 まで）と 0.5m、ポケバイの範囲（z -5.5 まで）と 0.5m 重ねる。
    // 家（x -3 から）には重ならない。回転台の上は clampToBounds で外す
    { minX: -16.5, maxX: -5.5, minZ: -6.0, maxZ: 5.0 },
    // 丘の北の縁の、崖の階段の上の看板の前（池のまわりの範囲と 0.5m 重ねる）
    { ...STAIRS_TOP_AREA },
    // 崖の下の砂浜（丘の上の範囲とはつながっていない。看板で行き来する）
    { ...BEACH_AREA },
    // 砂浜から北の沖へ延びる桟橋（cruiser.js）と、その先の T 字。砂浜と 1m、T 字と重ねる
    { minX: PIER.x - PIER.width / 2 + 0.1, maxX: PIER.x + PIER.width / 2 - 0.1, minZ: PIER.toZ + 0.05, maxZ: BEACH_AREA.minZ + 1.0 },
    { minX: PIER.headMinX + 0.1, maxX: PIER.headMaxX - 0.1, minZ: PIER.toZ + 0.05, maxZ: PIER.headZ - 0.05 },
    // 丘の南西のふもとの飛行場（cessna.js。丘の上とはつながっていない。看板で行き来する）：駐機場（滑走路の西の端まで）と滑走路
    { minX: APRON.minX, maxX: APRON.maxX, minZ: RUNWAY.z - RUNWAY.width / 2, maxZ: APRON.maxZ },
    { minX: RUNWAY.x0, maxX: RUNWAY.x1, minZ: RUNWAY.z - RUNWAY.width / 2, maxZ: RUNWAY.z + RUNWAY.width / 2 },
    // 家の東の芝生の東の端のガレージの中（東の芝生・南の芝生と重ねる。壁と止めてある車は clampToBounds で外す）
    { minX: 17.6, maxX: GARAGE.maxX - 0.4, minZ: GARAGE.minZ + 0.2, maxZ: GARAGE.maxZ - 0.2 },
    // 観覧車のまわり（池の南、メリーゴーランドの西）。池のまわり（z -5.5 まで）と 0.5m、
    // メリーゴーランドの芝生（x -16.5 から）と 0.5m 重ねる。脚とゴンドラの通り道は clampToBounds で外す
    { minX: -31.5, maxX: -16.0, minZ: -6.0, maxZ: 12.0 },
    // 家の右の芝生（GT3 を飾っておく所）。庭（x 6 まで）と 0.5m、カートコースの範囲（z -5 まで）と 0.6m 重ねる
    { minX: 5.5, maxX: 22.0, minZ: -5.6, maxZ: 4.5 },
    // 観覧車の南のパットゴルフの芝地（観覧車のまわりの範囲と 0.5m 重ねる）
    { minX: -37.5, maxX: -15.5, minZ: 11.5, maxZ: 34.5 },
    // 家の南の芝生と、ジェットコースターの駅のホーム（線路の手前まで）。家の右の芝生と 0.5m 重ねる。
    // 北は本の部屋の南の外壁の外面まで（前は 4.0 からで、壁の 0.5m 手前に見えない壁があった）
    { minX: -3.5, maxX: 18.0, minZ: ROOM.maxZ + ROOM.wall, maxZ: COASTER.station.z - 0.75 },
    // 家のまわりの芝生の抜け（前は歩けず、「壁がないのに進めない」所になっていた）。家の外壁の外面まで。
    // 西：本の部屋の西の外壁と、メリーゴーランドの芝生（x -5.5 まで）のあいだ
    { minX: -6.0, maxX: ROOM.minX - ROOM.wall, minZ: ROOM.minZ - ROOM.wall - 0.5, maxZ: 5.0 },
    // 南西：メリーゴーランドの芝生の南、観覧車のまわりの東、家の南の芝生の西（ジェットコースターの線路（z 10.5〜）の 1m 手前まで）
    { minX: -16.5, maxX: -3.0, minZ: 4.5, maxZ: 9.5 },
    // その南、パットゴルフの芝地（x -15.5 まで）とジェットコースターの線路（x -7.6 より東）のあいだの芝生（線路の 1m 手前まで）
    { minX: -16.5, maxX: -8.6, minZ: 9.0, maxZ: 34.5 },
    // ビリヤードの部屋の南の外壁の前（本の部屋より 0.3m 北へ引っ込んでいる）と、北の外壁の前（庭とのあいだ）
    { minX: ROOM.maxX + ROOM.wall, maxX: 6.0, minZ: ANNEX.maxZ + ANNEX.wall, maxZ: 4.5 },
    { minX: ROOM.maxX + ROOM.wall, maxX: 6.0, minZ: outerZ - 0.5, maxZ: ANNEX.minZ - ANNEX.wall },
  ];

  function courtRegion() {
    const c = PARK.court;
    const halfW = c.width / 2 + c.runoffSide;
    const halfL = c.length / 2 + c.runoffEnd;
    return { minX: c.x - halfW, maxX: c.x + halfW, minZ: c.z - halfL, maxZ: COURT_BACKSTOP.z };
  }

  /**
   * 与えた点を、歩ける範囲へ寄せる。inset は物の半径ぶんの余白（壁にめり込ませないため）。
   *
   * from（直前にいた点）を渡すと、はみ出したときは from のいた矩形の中で寄せる
   * （壁に沿って滑る）。渡さなければ、いちばん近い矩形へ寄せる。
   *
   * from が要るのは、防球ネットのように薄い仕切りの両側で矩形が近いとき。VR の頭は
   * 余白 0 で判定するので、コート側と庭側の矩形が 5cm しか離れておらず、ターンや
   * 身を乗り出した拍子にネットの線を少し越えると、「いちばん近い矩形」が向こう側に
   * なって、ネットの外へ出てしまった。
   */
  // --- 女の子にぶつかっても体の中が見えないように -------------------------------------------
  // 歩いて女の子に近づいたら、体の中心から GIRL_KEEP_OUT（体の半径 + 頭の半径）の外で止める。
  // 以前は体を素通りして、目が体の中に入り、内側（裏面）が見えた（ユーザーの報告）。
  // 押し戻すのはプレイヤーの移動だけ（ボールなどの小物や、乗り物に乗っているときには使わない）
  const GIRL_KEEP_OUT = 0.38;
  const girlFeet = new THREE.Vector3();
  function clampForPlayer(x, z, inset = 0, from = null) {
    const p = clampToBounds(x, z, inset, from);
    if (!character.body.loaded) return p;
    character.group.getWorldPosition(girlFeet);
    // 崖の上と砂浜のように高さが違うときは、ぶつからない
    if (camera && Math.abs(camera.getWorldPosition(cliffEyeTmp).y - girlFeet.y - 1.2) > 1.4) return p;
    const dx = p.x - girlFeet.x;
    const dz = p.z - girlFeet.z;
    const d = Math.hypot(dx, dz);
    if (d >= GIRL_KEEP_OUT) return p;
    // 体の中心からまっすぐ外へ。真上に重なったときは、来た向き（なければ手前）へ
    let ux = dx / (d || 1);
    let uz = dz / (d || 1);
    if (d < 1e-3) {
      const fx = (from?.x ?? x) - girlFeet.x;
      const fz = (from?.z ?? z) - girlFeet.z;
      const fl = Math.hypot(fx, fz);
      if (fl > 1e-3) { ux = fx / fl; uz = fz / fl; } else { ux = 0; uz = 1; }
    }
    const q = clampToBounds(girlFeet.x + ux * GIRL_KEEP_OUT, girlFeet.z + uz * GIRL_KEEP_OUT, inset, from);
    return q;
  }
  const cliffEyeTmp = new THREE.Vector3();
  /**
   * それでも目が体の中に入ったら（女の子のほうから歩いてきた、VR で体を乗り出した）、そのあいだだけ女の子を描かない
   */
  const girlEye = new THREE.Vector3();
  function hideGirlIfInside() {
    const vrm = character.vrm;
    if (!camera || !vrm) return;
    camera.getWorldPosition(girlEye);
    character.group.getWorldPosition(girlFeet);
    const top = girlFeet.y + (character.body.headHeight || 1.5) + 0.12;
    const inside = Math.hypot(girlEye.x - girlFeet.x, girlEye.z - girlFeet.z) < 0.2 && girlEye.y > girlFeet.y + 0.15 && girlEye.y < top;
    vrm.scene.visible = !inside;
  }

  /** (x, z) が、建物・乗り物・台などの中か（inset ぶんの余白つき） */
  function solidAt(x, z, inset) {
    const gt3Blocks = !gt3.state.atCircuit && Math.abs(x - GT3_PARK.x) < 2.5 + inset && Math.abs(z - GT3_PARK.z) < 1.2 + inset;
    // ガレージの壁と、ガレージに止めてあるカブリオレ（走りに出ているあいだは、その場所を歩ける）
    const f40Blocks = f40AtHome() && Math.abs(x - F40_PARK.x + 0.04) < 2.45 + inset && Math.abs(z - F40_PARK.z) < 1.0 + inset;
    // ビリヤードの部屋の外壁と、台
    return gt3Blocks || f40Blocks || stableBlocks(x, z, inset) || carouselBlocks(x, z, inset) || ferrisBlocks(x, z, inset)
      || road.garageBlocks(x, z, inset) || annexBlocks(x, z, inset) || tableBlocks(x, z, inset);
  }
  /** (x, z) に立てるか（押し戻さずに、立てるかどうかだけ答える。clampToBounds は from が無いと、物の中でもそのまま返す） */
  function canStand(x, z, inset) {
    if (solidAt(x, z, inset) || inPond(x, z, inset + 0.2)) return false;
    const q = clampToRegions(x, z, inset);
    return q.x === x && q.z === z;
  }
  function clampToBounds(x, z, inset = 0, from = null) {
    const p = clampToRegions(x, z, inset, from);
    // 池の水の上には入れない（縁の石のぶん 0.2m 広く見る）。直前の点が池の外なら、
    // 縁に沿って滑らせる（桟橋の先から横へ落ちたとき、縁まで大きく飛ばさないように）
    // 厩の建物と馬場の柵、メリーゴーランドの回転台も同じように（馬場の入口は通れる）
    // 飾ってある GT3（丘の上にあるとき）も、歩いて通り抜けない
    const solid = (x, z) => solidAt(x, z, inset);
    if (solid(p.x, p.z)) {
      if (!from) return p;
      // 直前の点がもう壁（の余白）の中なら、いちばん近い空いている点（ふつうは入ってきた側）を直前の点とみなす。
      // 前は「中にいるなら、どこへでも動いてよい」としていたので、ズームや立ち上がりで壁の余白に入ると、
      // そのまま歩いて壁の向こうへ抜けられた（外からは余白に入らないので入れない）
      let f = from;
      if (solid(from.x, from.z)) {
        f = nearestFree(from.x, from.z, solid, inset);
        if (!f) return p;
      }
      if (!solid(p.x, f.z)) return { x: p.x, z: f.z };
      if (!solid(f.x, p.z)) return { x: f.x, z: p.z };
      return { x: f.x, z: f.z };
    }
    const m = inset + 0.2;
    if (!inPond(p.x, p.z, m)) return p;
    if (from && !inPond(from.x, from.z, m)) {
      if (!inPond(p.x, from.z, m)) return { x: p.x, z: from.z };
      if (!inPond(from.x, p.z, m)) return { x: from.x, z: p.z };
      return { x: from.x, z: from.z };
    }
    return outOfPond(p.x, p.z, m);
  }
  /** (x, z) のまわりで、壁などに当たらず歩ける範囲の中の、いちばん近い点（1m 以内。無ければ null） */
  function nearestFree(x, z, solid, inset) {
    for (let r = 0.04; r <= 1.0; r += 0.04) {
      for (let k = 0; k < 24; k++) {
        const a = (k / 24) * Math.PI * 2;
        const fx = x + Math.cos(a) * r;
        const fz = z + Math.sin(a) * r;
        if (solid(fx, fz)) continue;
        const q = clampToRegions(fx, fz, inset);
        if (q.x === fx && q.z === fz) return q;
      }
    }
    return null;
  }
  function clampToRegions(x, z, inset = 0, from = null) {
    let best = null;
    let bestDistance = Infinity;
    let home = null;
    let homeDistance = Infinity;
    for (const region of regions) {
      const minX = region.minX + inset;
      const maxX = region.maxX - inset;
      const minZ = region.minZ + inset;
      const maxZ = region.maxZ - inset;
      if (maxX < minX || maxZ < minZ) continue;
      const cx = Math.min(Math.max(x, minX), maxX);
      const cz = Math.min(Math.max(z, minZ), maxZ);
      const distance = (cx - x) ** 2 + (cz - z) ** 2;
      if (distance === 0) return { x, z };          // 中にいる
      if (distance < bestDistance) {
        bestDistance = distance;
        best = { x: cx, z: cz };
      }
      // 直前にいた矩形（少しはみ出していても、その矩形のそばにいたなら）
      if (from) {
        const fx = Math.min(Math.max(from.x, minX), maxX);
        const fz = Math.min(Math.max(from.z, minZ), maxZ);
        const away = (fx - from.x) ** 2 + (fz - from.z) ** 2;
        if (away < 1e-4 && distance < homeDistance) {
          homeDistance = distance;
          home = { x: cx, z: cz };
        }
      }
    }
    return home ?? best ?? { x, z };
  }

  const tmp = new THREE.Vector3();
  const spinAxis = new THREE.Vector3();
  const spinStep = new THREE.Quaternion();

  /** 小物を初期位置に戻す。 */
  function resetProp(prop) {
    const data = prop.userData;
    prop.position.copy(data.home);
    if (data.homeQuaternion) prop.quaternion.copy(data.homeQuaternion);
    else prop.rotation.set(0, 0, 0);
    data.velocity.set(0, 0, 0);
    data.spin.set(0, 0, 0);
    data.onReset?.();
  }

  // 影を落とす範囲。プレイヤーがテニスコートへ出たらコートへ寄せ、庭へ
  // 戻ったら家のまわりへ戻す。境目に 2m の遊びをつけて、行き来でちらつかせない
  const courtNear = PARK.court.z + PARK.court.length / 2 + PARK.court.runoffEnd;
  const eye = new THREE.Vector3();
  let shadowOnCourt = false;
  // カートコースへ出たら、コースの真ん中へ寄せる
  let shadowAt = 'house';
  /** 目が家の中か（本の部屋・ビリヤードの部屋。壁の外面まで） */
  const eyeInHouse = (p) => (p.x > ROOM.minX - ROOM.wall && p.x < ROOM.maxX + ROOM.wall && p.z > ROOM.minZ - ROOM.wall && p.z < ROOM.maxZ + ROOM.wall && p.y < ROOM.height + 1)
    || (p.x > ANNEX.minX - ANNEX.wall && p.x < ANNEX.maxX + ANNEX.wall && p.z > ANNEX.minZ - ANNEX.wall && p.z < ANNEX.maxZ + ANNEX.wall && p.y < ANNEX.height + 1);
  /** 足もとの地面の種類：'wood'（家の中・桟橋）| 'grass' | 'sand' | 'stone'（舗装）。足音を変える */
  const surfaceAt = (x, z) => (eyeInHouse(earPos.set(x, 1, z)) ? 'wood' : outdoorSurface(x, z));
  const earPos = new THREE.Vector3();
  const earQ = new THREE.Quaternion();
  const earF = new THREE.Vector3();
  const earU = new THREE.Vector3();
  /** 聞く人（カメラ）の位置と向きを、音のまとめ役へ。向きのある音（声・打球・犬・かもめ・花火・馬）が左右に振り分けられる */
  function updateListener() {
    if (!camera) return;
    camera.getWorldPosition(earPos);
    camera.getWorldQuaternion(earQ);
    setListener(earPos, earF.set(0, 0, -1).applyQuaternion(earQ), earU.set(0, 1, 0).applyQuaternion(earQ));
  }
  // 車で遠くを走っているあいだは、丘の上の小さな部品を描かない。いっしょに動く物は除く
  const farCull = createFarCull(scene, { skip: () => [gt3.group, f40.group, gt3Race?.herCar?.root, character.body.group ?? character.group, corgi?.group, camera, camera?.parent],
    // 歩いているあいだに見直す物。ボール・ラケット・旗のある所（ゴルフ・テニス・ビリヤードの球）は入れない
    roots: () => scene.children.filter((o) => WALK_CULL.has(o.name)),
    behind: () => scene.children.filter((o) => ['furniture', 'billiards', 'golf', 'horse', 'playerBike', 'herBike', 'tennis'].includes(o.name)),
    ridge: { z: PLATEAU.minZ, minX: PLATEAU.minX + 1, maxX: PLATEAU.maxX - 1 } });
  const WALK_CULL = new Set(['room', 'park', 'carousel', 'ferrisWheel', 'seesaw', 'buranko', 'stable', 'pond', 'coaster', 'airfield', 'circuit', 'road', 'seagulls', 'dolphins', 'whales', 'cessna', 'gt3', 'f40', 'playerKart', 'herKart', 'beach']);
  const WALK_SMALL = new URLSearchParams(globalThis.location?.search ?? '').get('farcull') === 'off' ? 0 : 0.0015;   // 直径で約 0.17°
  /** 歩いているときに描かない小ささ。崖の下からは、丘の上の物はほとんど崖に隠れるので、少し大きい物まで */
  const walkCull = (y) => (y < -12 ? WALK_SMALL * 2 : WALK_SMALL);
  // 家の中にいるあいだ、壁に隠れた外の物を描かない（wallcull.js）。開口の寸法は room.js の OPENINGS・billiards.js の窓と同じ
  const annexX = (ANNEX.minX + ANNEX.maxX) / 2;
  const annexZ = (ANNEX.minZ + ANNEX.maxZ) / 2;
  const eastDoor = { axis: 'x', lo: EAST_DOOR.z - EAST_DOOR.width / 2, hi: EAST_DOOR.z + EAST_DOOR.width / 2, sill: 0, head: EAST_DOOR.head };
  const wallCull = new URLSearchParams(globalThis.location?.search ?? '').get('wallcull') === 'off' ? null : createWallCull(renderer, scene, {
    rooms: [
      { min: [ROOM.minX, -1, ROOM.minZ], max: [ROOM.maxX, ROOM.height, ROOM.maxZ],
        openings: [...room.windows.map((w) => ({ axis: w.axis === 'x' ? 'x' : 'z', at: w.axis === 'x' ? w.center.x : w.center.z, lo: (w.axis === 'x' ? w.center.z : w.center.x) - w.width / 2, hi: (w.axis === 'x' ? w.center.z : w.center.x) + w.width / 2, sill: w.center.y - w.height / 2, head: w.center.y + w.height / 2 })), { ...eastDoor, at: ROOM.maxX }] },
      { min: [ANNEX.minX, -1, ANNEX.minZ], max: [ANNEX.maxX, ANNEX.height, ANNEX.maxZ],
        openings: [{ ...eastDoor, at: ANNEX.minX }, { axis: 'z', at: ANNEX.minZ, lo: annexX - 0.5, hi: annexX + 1.3, sill: 0.9, head: 2.15 }, { axis: 'x', at: ANNEX.maxX, lo: annexZ - 0.8, hi: annexZ + 0.8, sill: 0.9, head: 2.15 }] },
    ],
    skip: () => [character.body.group ?? character.group, camera, camera?.parent === scene ? null : camera?.parent],
    bodies: () => [{ root: corgi?.group, radius: 1.2 }, { root: horse.group, radius: 3 }],
  });
  function updateShadowFocus() {
    if (!camera) return;
    // 環境マップ：家の中は室内用、外は屋外用（夜の庭が室内灯の色で照らされないように）
    camera.getWorldPosition(eye);
    lighting.setInside(eyeInHouse(eye));
    // サーキットにいるあいだは、プレイヤーの車のまわりに影を落とす
    // 高速道路を走っているあいだは、カブリオレのまわりに
    if (f40Ridden && !f40AtHome()) {
      lighting.setShadowFocus(f40.group.position.x, f40.group.position.z, f40.group.position.y);
      shadowAt = 'road';
      return;
    }
    // 観覧車に乗っているあいだは、影の範囲をゴンドラに付けて動かす（止めておくと、上るにつれて影のふちが体の上を流れて、揺れて見える）
    if (ferrisRidden) {
      ferris.eye(eye);
      lighting.setShadowFocus(eye.x, eye.z, eye.y - 1.2);
      shadowAt = 'gondola';
      return;
    }
    if (gt3.state.atCircuit) {
      // （高さも合わせる。丘の上の高さのままだと、10m 低いサーキットでは影の範囲が横へずれて、車が出入りしてちらついた）
      lighting.setShadowFocus(gt3.group.position.x, gt3.group.position.z, gt3.group.position.y + 0.5);
      shadowAt = 'circuit';
      return;
    }
    camera.getWorldPosition(eye);
    // 崖の下の砂浜：いる所のまわりに（地面は -25m）
    if (eye.y < -12) {
      lighting.setShadowFocus(eye.x, eye.z - 2, beachGround(eye.x, eye.z));
      shadowAt = 'beach';
      return;
    }
    let next = shadowAt;
    if (eye.x > KART_TRACK.area.minX + 1.5) next = 'kart';
    else if (eye.x < -5.5 && eye.x > -18.5 && eye.z > -6.5) next = 'carousel';
    else if (eye.x <= -18.5 && eye.z > -6.5) next = 'ferris';
    else if ((eye.x < -18.5 || (shadowAt === 'stable' && eye.x < -17)) && eye.z < -17.5) next = 'stable';
    else if (eye.x < -18.5 || (shadowAt === 'pond' && eye.x < -17)) next = 'pond';
    else if (eye.x < BIKE_TRACK.area.maxX - 1.5 && eye.z < -13.5) next = 'bike';
    else if (eye.x < KART_TRACK.area.minX - 0.5 || shadowAt !== 'kart') {
      if (shadowAt !== 'court' && eye.z < courtNear - 1.0) next = 'court';
      else if (shadowAt === 'court' && eye.z > courtNear + 1.0) next = 'house';
      else if (shadowAt === 'kart' || shadowAt === 'bike' || shadowAt === 'pond' || shadowAt === 'stable' || shadowAt === 'carousel' || shadowAt === 'ferris' || shadowAt === 'circuit' || shadowAt === 'beach') next = eye.z < courtNear - 1.0 ? 'court' : 'house';
    }
    if (next === shadowAt) return;
    shadowAt = next;
    shadowOnCourt = next === 'court';
    if (next === 'kart') lighting.setShadowFocus(16.5, -19.5);
    else if (next === 'bike') lighting.setShadowFocus(-11.5, -22.5);
    else if (next === 'pond') lighting.setShadowFocus(-24.0, -11.0);
    else if (next === 'stable') lighting.setShadowFocus(-25.0, -26.0);
    else if (next === 'carousel') lighting.setShadowFocus(-9.5, -1.5);
    else if (next === 'ferris') lighting.setShadowFocus(FERRIS.x + 1, FERRIS.z);
    else if (next === 'court') lighting.setShadowFocus(PARK.court.x, PARK.court.z + 1.5);
    else lighting.setShadowFocus(0, -3.0);
  }

  // ラケットで打つ。打った音と弾む音は、聞いている位置（camera）からの距離で小さくする
  const impact = createImpactSound();
  const hearing = new THREE.Vector3();
  const billiardSoundPos = new THREE.Vector3();
  /** position で鳴った音。聞く位置から reach（m）離れると半分の大きさ */
  function soundAt(position, kind, strength, reach = 3) {
    if (!camera) return;
    camera.getWorldPosition(hearing);
    const falloff = 1 / (1 + hearing.distanceTo(position) / reach);
    // 大きさは距離で決め、左右の振り分けは音のまとめ役（PannerNode）が向きから決める
    impact.play(kind, strength * falloff, position);
  }
  // 女の子の車のエンジン音。走らせているあいだだけ、車のいる所から鳴らす（サーキットは広いので、GT3 は遠くまで届く）
  const herKartSound = createDistantEngine('kart', { reach: 6, far: 70 });
  const herGT3Sound = createDistantEngine('gt3', { reach: 12, far: 180 });
  function updateHerEngines() {
    if (!camera) return;
    camera.getWorldPosition(hearing);
    const racing = Boolean(gt3Race?.active);
    if (racing) {
      const { rpm, throttle, gear } = gt3Race.herEngine;
      const p = gt3Race.herCar.root.position;
      herGT3Sound.update(p, hearing.distanceTo(p), rpm, throttle, gear);
    } else herGT3Sound.stop();
    if (!racing && kartGame?.driving) {
      const { rpm, throttle } = kartGame.engine;
      const p = karts.her.group.position;
      herKartSound.update(p, hearing.distanceTo(p), rpm, throttle);
    } else herKartSound.stop();
  }
  // 庭の遊びと、女の子の足音（playsound.js。状態の変わり目を見て鳴らす）
  const playSounds = createPlaySounds({
    fishing, golf, ball: furniture.ball, catchStats: () => catchGame?.stats, seesaw, buranko, ferris, character, surfaceAt,
    riding: () => ({ buranko: Boolean(burankoGame?.wanted) }),
    mutedSteps: new URLSearchParams(globalThis.location?.search ?? '').has('mute'),
  });
  const rackets = grabbables.filter((prop) => prop.userData.racket);
  const racketHits = [];
  const racketPhysics = createRacketPhysics({
    rackets,
    balls: tennisBalls,
    onHit: (hit) => {
      soundAt(hit.position, 'racket', Math.min(1, 0.3 + hit.speed / 14));
      tennisGame?.onRacketHit(hit);
      for (const listener of racketHits) listener(hit);
    },
  });

  /**
   * 手前の防球ネット。網の線（z 一定）をまたいだ球を、網のあるところ（入口を除く・
   * 高さ 3m まで）で止める。網なので、ほとんど跳ね返らずに下へ落ちる
   */
  function backstopCollision(prop, prevZ) {
    const data = prop.userData;
    const r = data.halfSize;
    const b = COURT_BACKSTOP;
    const x = prop.position.x;
    if (x < b.minX || x > b.maxX || prop.position.y > b.height) return;
    const before = prevZ - b.z;
    const after = prop.position.z - b.z;
    if (!((before > r && after < r) || (before < -r && after > -r))) return;
    const side = Math.sign(before);
    prop.position.z = b.z + side * r;
    data.velocity.z = -data.velocity.z * NET_RESTITUTION;
    data.velocity.x *= 0.5;
    data.velocity.y *= 0.4;
    data.spin.multiplyScalar(0.3);
    soundAt(prop.position, 'net', Math.min(1, Math.abs(data.velocity.z) / 2 + 0.2));
  }

  /** ネットを通り抜けようとした球を止める（tennis.js の hitsNet で網をまたいだかを見る） */
  function netCollision(prop, prevZ) {
    const data = prop.userData;
    if (!hitsNet(prevZ, prop.position, data.halfSize)) return;
    const side = Math.sign(prevZ - NET.z);
    prop.position.z = NET.z + side * data.halfSize;
    data.velocity.z = -data.velocity.z * NET_RESTITUTION;
    data.velocity.x *= 0.5;
    data.velocity.y *= 0.5;
    data.spin.multiplyScalar(0.3);
    soundAt(prop.position, 'net', Math.min(1, Math.abs(data.velocity.z) / 2 + 0.2));
    tennisGame?.onBallNet(prop);
  }

  const flatQuaternion = new THREE.Quaternion();
  const flatMatrix = new THREE.Matrix4();
  const axisX = new THREE.Vector3();
  const axisY = new THREE.Vector3();
  const axisZ = new THREE.Vector3();
  /** 床に落ちたラケットを、面を上か下にして寝かせる */
  function layFlat(prop, dt) {
    axisY.set(0, 1, 0).applyQuaternion(prop.quaternion);
    axisY.y = 0;
    if (axisY.lengthSq() < 1e-6) axisY.set(1, 0, 0).applyQuaternion(prop.quaternion).setY(0);
    if (axisY.lengthSq() < 1e-6) axisY.set(1, 0, 0);
    axisY.normalize();
    const up = new THREE.Vector3(0, 0, 1).applyQuaternion(prop.quaternion).y >= 0 ? 1 : -1;
    axisZ.set(0, up, 0);
    axisX.crossVectors(axisY, axisZ);
    flatQuaternion.setFromRotationMatrix(flatMatrix.makeBasis(axisX, axisY, axisZ));
    prop.quaternion.slerp(flatQuaternion, Math.min(1, dt * 12));
    prop.userData.spin.set(0, 0, 0);
  }

  // 崖の階段の門：丘の上で門まで歩いて行くと砂浜へ、砂浜で階段の下まで歩いて行くと丘の上へ（看板を選ぶのと同じ）。
  // 着いた所（看板の前・階段の下から 2〜3m）は門から離れているので、すぐに戻ってしまうことはない。念のため少し待つ
  let gateWait = 0;
  function checkStairsGate(dt) {
    if (!camera) return;
    gateWait = Math.max(0, gateWait - dt);
    if (gateWait > 0 || fade > 0) return;
    camera.getWorldPosition(beachEye);
    const { x, z } = beachEye;
    if (Math.abs(x - STAIRS.x) < STAIRS_GATE_HALF && z < STAIRS_TOP_AREA.minZ + 0.35 && z > STAIRS_TOP_AREA.minZ - 1) {
      gateWait = 2; travel('beach');
    } else if (Math.abs(x - STAIRS.x) < 1.2 && z > BEACH_AREA.maxZ - 0.35 && z < BEACH_AREA.maxZ + 1) {
      gateWait = 2; travel('hill');
    }
  }

  function update(dt) {
    updateTheme(dt);
    updateShadowFocus();
    lighting?.tickShadow();
    if (camera) farCull.update(dt, gt3.state.atCircuit || (f40Ridden && !f40AtHome()), camera.getWorldPosition(eye), walkCull(eye.y));
    updateBelowCliff();
    if (ambience && camera) {
      camera.getWorldPosition(ambienceEye);
      const place = { inside: Boolean(lighting?.inside), underwater: diver.active };
      setSpace(place);   // 家の中は響かせ、水の中は外の音をこもらせる
      ambience.update(dt, { theme: themeKey, ...place, eye: ambienceEye, cliffZ: PLATEAU.minZ });
    }
    checkStairsGate(dt);
    checkArriving();
    // 暗くした幕を、少し待ってから明ける
    if (fade > 0) {
      fade = Math.max(0, fade - dt / 0.9);
      fader.material.opacity = Math.min(1, fade * 1.5);
      fader.visible = fade > 0;
    }
    character.body.curtain = fade > 0.9;   // 真っ暗なあいだに、女の子を乗り口の近くへ移してよい（character.js の approach）
    // サーキットにいるあいだは、女の子はレースだけ（庭の遊びは止めておく）
    if (gt3Race?.active) { gt3Race.update(dt); memory?.notePlay('gt3'); if (['lights', 'race', 'done'].includes(gt3Race.state)) friendship?.playing('gt3', dt); }
    else {
    // 遊びの始まりと、いま女の子を使っている遊び（plays.js。ROADMAP 7）。
    // ビリヤードの部屋・パットゴルフの芝地にいるかは、決める前に入れておく
    if (billiardGame) {
      if (camera) camera.getWorldPosition(billiardEye);
      billiardGame.playerHere = billiardGame.inAnnex(billiardEye.x, billiardEye.z);
    }
    if (golfGame) {
      if (camera) camera.getWorldPosition(golfEye);
      golfGame.playerHere = golf.inZone(golfEye.x, golfEye.z);
    }
    startWantedPlays(plays);
    // カートの当たりは、女の子が乗り込む前の、止まっているピンクのカートにも効かせる
    kartGame?.collide();
    // ブランコの女の子の席は、女の子を座らせる（burankoGame）前に進める。あとで進めると、
    // 体と手が 1 フレーム前の席と鎖に合わせたままになり、こいでいるあいだ手が鎖から離れて見えた
    buranko.updateGirl(dt);
    const play = currentPlay(plays);
    memory?.notePlay(play);
    memory?.noteRally(catchGame?.stats?.rally);
    // キャッチボールは、待っているだけのときも play が 'catch' なので、ラリーが続いたら数える
    if (play !== 'catch') friendship?.playing(play, dt);
    else if (catchGame?.stats?.rally >= 3) friendship?.played('catch');
    mapBoard?.update(dt, { ready: character.body.loaded && (lighting?.prepared ?? true), day: themeKey === 'day' });
    // ポケバイは下で動かす（女の子が見ていないあいだもラップを数える）
    if (play === 'catch') catchGame?.update(dt);
    else if (play && play !== 'bike') plays[play].update(dt);
    }
    // ポケバイは、女の子が見ていないあいだもラップを数えて、表示を出す
    bikeGame?.update(dt);
    // プレイヤーが乗っていないシーソーは、ゆっくりプレイヤーの側へ下りて止まる
    if (!seesawGame?.wanted) seesaw.update(dt, {});
    fireworks.update(dt, camera);
    park.hill.update(dt, camera ? camera.getWorldPosition(seaEye) : null);
    // こむぎ。走りまわりはじめたら、近くの女の子が声をあげる
    boomerang.update(dt);
    if (corgi) {
      corgi.update(dt);
      if (corgi.mode !== corgiMode && corgi.mode === 'zoomies' && !gt3Race?.active
        && character.body.position.distanceTo(corgi.position) < 10) voice?.say('corgiZoom', { chance: 0.6 });
      corgiMode = corgi.mode;
    }
    // ブランコ：プレイヤーの席は乗っていないときだけ、ここで動かす（女の子の席は上で先に）
    if (!burankoGame?.wanted) buranko.settle(dt);
    // 女の子の竿（座って釣っているあいだだけ出す）
    fishing.updateGirl(dt, Boolean(fishingGame?.seated));
    // 厩の白い馬と、乗っていないときの馬（その場で草を食む）
    stable.update(dt);
    if (!horseRidden) horse.idle(dt);
    // メリーゴーランド：乗っていないときは止まるまでゆるめる。音楽は聞く人との距離で
    if (!carouselRidden) carousel.idle(dt);
    if (camera) carousel.listen(camera.getWorldPosition(hearing));
    // 砂浜（ボール・波・貝がら）
    beach.update(dt, { listener: camera ? camera.getWorldPosition(hearing) : null, playerHere: Boolean(beachGame?.wanted), underwater: diver.active });
    // 観覧車：乗っていないときは、無人のままゆっくり回り続ける
    if (!ferrisRidden) ferris.idle(dt);
    // ジェットコースター：乗っていないときは駅に止めておく
    if (!coasterRidden) coaster.idle(dt);
    // クルーザー：乗っていないときは桟橋につないでおく
    if (!cruiserRidden) cruiser.idle(dt);
    if (!jetskiRidden) jetski.idle(dt);
    vehicleSpray.update(dt, themeKey);
    // ビリヤードの球
    billiards.step(dt);
    // ビリヤードの音（球どうし・クッション・ポケット・突く）。聞く位置からの距離で小さくする
    for (const snd of billiards.takeSounds()) {
      tableToWorld(snd.x, snd.z, billiardSoundPos);
      soundAt(billiardSoundPos, snd.kind, snd.strength);
    }
    // イルカ：乗っている船（クルーザー・ジェットスキー）の横へ寄ってくる
    const boatNow = cruiserRidden ? { x: cruiser.boat.position.x, z: cruiser.boat.position.z, yaw: cruiser.state.yaw, speed: cruiser.speed }
      : jetskiRidden ? { x: jetski.position.x, z: jetski.position.z, yaw: jetski.state.yaw, speed: jetski.speed } : null;
    dolphins.update(dt, boatNow, camera ? camera.getWorldPosition(whaleEar) : null);
    seagulls.update(dt, camera ? camera.getWorldPosition(gullEar) : null, boatNow);
    flyingFish.update(dt, boatNow);
    whales.update(dt, boatNow, camera ? camera.getWorldPosition(whaleEar) : null);
    // 水の中：泡・マリンスノー・サンゴの揺れ・熱帯魚。影はダイバーのまわりに
    if (diver.active && camera) {
      camera.getWorldPosition(diveEye);
      diver.tick(dt, diveEye);
      reefFish.update(dt, diveGame?.active ? [diveEye, diveGame.position] : [diveEye], diver.rings);
      lighting.setShadowFocus(diveEye.x, diveEye.z, reef.groundAt(diveEye.x, diveEye.z));
      updateNightSea(dt);
    }
    // はじめてクジラを見つけた（女の子が乗った船から 90m 以内）。クジラのいる所から離れたら、また見つけられる
    if (boatNow) {
      const wn = whales.nearest(boatNow.x, boatNow.z);
      if (!whaleFound && wn.distance < 90) whaleWatch(wn.point.x, wn.point.y, wn.point.z, 'whaleFound', 1);
      if (Math.hypot(boatNow.x - WHALE_AREA.x, boatNow.z - WHALE_AREA.z) > 350) whaleFound = false;
    }
    // セスナ：乗ったのに女の子がいない（飛行場に来ていない）ときは、3 秒で動けるようにする
    cessnaWait = cessnaRidden && cessna.hold && !cessnaGame?.active ? cessnaWait + dt : 0;
    if (cessnaWait > 3) cessna.hold = false;
    // カブリオレ：女の子が助手席に座るまでは動かない（向かっているなら 30 秒まで、来られないなら 3 秒で動ける）
    f40Wait = f40Ridden && !f40Game?.seated ? f40Wait + dt : 0;
    f40.locked = f40Ridden && !f40Game?.seated && f40Wait < (f40Game?.active ? 30 : 3);
    // 乗ったのに女の子が来ない（ほかの遊びの途中など）ときは、3 秒で動けるようにする
    jetskiWait = jetskiRidden && jetski.hold && !jetskiGame?.active ? jetskiWait + dt : 0;
    if (jetskiWait > 3) jetski.hold = false;
    ferris.setNight(themeKey === 'night');
    carousel?.setNight?.(themeKey === 'night' ? 1 : themeKey === 'sunset' ? 0.3 : 0);
    // 女の子の縁に、空の色を薄く足す（昼は空の青、夕方は夕焼け、夜は月明かり）。家の中では消す
    const rim = RIM_LIGHT[themeKey] ?? RIM_LIGHT.day;
    character.setRim?.(rim.color, lighting?.inside ? 0 : rim.strength);
    kartRace?.update(dt, { driving: Boolean(kartGame?.wanted), seated: Boolean(kartGame?.driving) });
    // カートコースの起伏の上を歩くときは、足元を地面の高さに（カートに乗り降りしているあいだは除く）
    if (character.body.loaded && !['getIn', 'drive', 'stopKart', 'getOut'].includes(kartGame?.state)) {
      const bp = character.body.position;
      const a = KART_TRACK.area;
      if (bp.x > a.minX && bp.x < a.maxX && bp.z > a.minZ && bp.z < a.maxZ) bp.y = groundHeight(bp.x, bp.z);
    }
    character.body.setFloorAt(ferrisDeckY);
    character.body.setMood(moodFor(character.state, { coaster: coaster.section, fireworks: fireworks.active }));
    gestures?.update(dt, gt3Race?.active ? 'gt3' : currentPlay(plays));
    character.update(dt);
    hideGirlIfInside();
    tennisGame?.afterPose();
    updateListener();
    updateHerEngines();
    if (camera) playSounds.update(dt, camera);
    nature?.update(dt);
    grass.update(dt, camera?.getWorldPosition(_grassEye));
    voice?.update(dt);

    // --- スイッチの押し込み ------------------------------------------------
    for (const button of buttons) {
      const data = button.userData;
      data.press = Math.max(0, data.press - dt * 4);
      button.position.z = data.restZ - data.press * 0.007;
      button.material.emissiveIntensity = 0.1 + data.press * 0.9;
    }

    updateServe(dt);
    // --- 小物の簡易物理 ----------------------------------------------------
    for (const prop of grabbables) {
      const data = prop.userData;
      // 飛んでいるブーメランと、こむぎがくわえているブーメランは boomerang.js / corgi.js が動かす
      if (data.held || data.inBasket || data.flying || data.carried) continue;

      const prevY = prop.position.y;
      const prevX = prop.position.x;
      const prevZ = prop.position.z;

      // 空気抵抗。速さの二乗に比例するので、山なりに投げた球の飛距離と
      // 落ち際の速さがそれらしくなる。
      const speed = data.velocity.length();
      if (speed > 0.01) {
        const loss = Math.min(0.9, (data.drag ?? DRAG_DEFAULT) * speed * dt);
        data.velocity.multiplyScalar(1 - loss);
      }

      // マグヌス効果（回転で曲がる。tennis.js と先読みで同じ式を使う）
      addMagnus(data.velocity, data.spin, data, dt);

      data.velocity.y += GRAVITY * (data.gravity ?? 1) * dt;
      prop.position.addScaledVector(data.velocity, dt);
      netCollision(prop, prevZ);
      backstopCollision(prop, prevZ);

      // 着地面。テーブルの真上から落ちてきたときだけ天板に乗る
      const dx = prop.position.x - TABLE.center.x;
      const dz = prop.position.z - TABLE.center.z;
      const onTable =
        Math.hypot(dx, dz) < TABLE.radius && prevY >= TABLE.top + data.halfSize - 1e-3;
      // 床（カートコースの起伏の上なら、その高さ）
      const surfaceY = onTable ? TABLE.top : groundHeight(prop.position.x, prop.position.z);
      const restY = surfaceY + data.halfSize;
      let grounded = false;

      if (prop.position.y <= restY + 1e-4) {
        prop.position.y = restY;
        if (data.velocity.y < 0) {
          const restitution = (data.restitution ?? RESTITUTION) * (data.spinBounce ? surfaceBounce(prop.position.x, prop.position.z) : 1);
          const bounce = -data.velocity.y * restitution;
          if (bounce < BOUNCE_STOP) {
            // ただ床に載っているだけ。ここで衝突の摩擦を掛けてはいけない。
            //
            // 落とし穴だった。接地中は毎フレーム重力で velocity.y が負になり、
            // この枝に入り続ける。以前は入るたびに水平成分へ FRICTION(0.78) を
            // 掛けていたので、転がり出したボールが 0.2 秒で止まっていた。
            // 転がっている間の減速は下の ROLL_FRICTION だけが受け持つ。
            data.velocity.y = 0;
          } else if (data.spinBounce) {
            spinBounce(data.velocity, data.spin, data, restitution);
            if (bounce > 0.8) soundAt(prop.position, 'bounce', Math.min(1, bounce / 5));
          } else {
            if (-data.velocity.y > 1.2) playSounds.thud(prop.position, -data.velocity.y);
            data.velocity.y = bounce;
            // 弾んだときだけの摩擦。水平成分を落とし、そのぶんを回転へまわす
            const before = Math.hypot(data.velocity.x, data.velocity.z);
            data.velocity.x *= FRICTION;
            data.velocity.z *= FRICTION;
            if (data.rolls && before > 0.2) {
              // 擦れたぶんスピンが乗る（跳ねたあとに転がりはじめる）
              data.spin.set(data.velocity.z, 0, -data.velocity.x).multiplyScalar(1 / data.halfSize);
            } else {
              data.spin.multiplyScalar(0.6);
            }
          }
        }
        grounded = Math.abs(data.velocity.y) < 0.06;
      }

      // 接地して転がる / 滑る
      if (grounded) {
        const horizontal = Math.hypot(data.velocity.x, data.velocity.z);
        if (horizontal > 0.005) {
          const decel = (data.rolls ? data.rollFriction ?? ROLL_FRICTION : SLIDE_FRICTION) * dt;
          const scale = Math.max(0, horizontal - decel) / horizontal;
          data.velocity.x *= scale;
          data.velocity.z *= scale;
        } else {
          data.velocity.x = 0;
          data.velocity.z = 0;
        }

        if (data.rolls) {
          // 転がりは角速度を速度から決める。進行方向に直交する水平軸まわりに
          // ω = v / r で回る（滑らずに転がっている状態）
          data.spin.set(data.velocity.z, 0, -data.velocity.x).multiplyScalar(1 / data.halfSize);
        }
      }

      // 回転。オイラー角に足し込むと軸の順序に引きずられて転がりが破綻するので、
      // ワールド軸まわりのクォータニオンで積む。
      const spinRate = data.spin.length();
      if (spinRate > 1e-4) {
        spinAxis.copy(data.spin).divideScalar(spinRate);
        spinStep.setFromAxisAngle(spinAxis, spinRate * dt);
        prop.quaternion.premultiply(spinStep);
        // 転がっているあいだは速度から決め直すので、ここでは減衰させない
        if (!(grounded && data.rolls)) data.spin.multiplyScalar(Math.max(0, 1 - dt * (data.spinDecay ?? 0.8)));
      }
      if (grounded && data.laysFlat) layFlat(prop, dt);

      // 壁。歩ける範囲と同じ形で押し戻し、押し戻した向きに速度を反射する。
      // 掃き出し窓の開口ぶんはここが空いているので、ボールは庭へ抜けていく。
      const r = data.halfSize;
      const clamped = clampToBounds(prop.position.x, prop.position.z, r, { x: prevX, z: prevZ });
      const pushX = clamped.x - prop.position.x;
      const pushZ = clamped.z - prop.position.z;
      if (pushX * pushX + pushZ * pushZ > 1e-8) {
        prop.position.x = clamped.x;
        prop.position.z = clamped.z;
        const length = Math.hypot(pushX, pushZ);
        const nx = pushX / length;
        const nz = pushZ / length;
        const along = data.velocity.x * nx + data.velocity.z * nz;
        if (along < 0) {
          data.velocity.x -= (1 + WALL_RESTITUTION) * along * nx;
          data.velocity.z -= (1 + WALL_RESTITUTION) * along * nz;
        }
      }
      // 天井は室内だけ
      if (prop.position.z > ROOM.minZ && prop.position.y > ROOM.height - r) {
        prop.position.y = ROOM.height - r;
        data.velocity.y = -Math.abs(data.velocity.y) * 0.3;
      }

      // 念のため。窓から飛び出すなどして行方不明になったら戻す
      tmp.set(prop.position.x, 0, prop.position.z);
      // （テニスコートの奥の柵が 30m 先にあるので、それより遠く）
      // ブーメランは砂浜（地面が -25m）や遠くの公園でも落ちたままにする（こむぎが届かなければ、corgi.js が食卓へ戻す）
      if (data.boomerang ? prop.position.y < groundHeight(prop.position.x, prop.position.z) - 2 : (prop.position.y < -2 || tmp.length() > 45)) resetProp(prop);
    }

    // --- ラケットで打つ ------------------------------------------------------
    racketPhysics.update(dt);
    basket.update(tennisBalls);
  }

  // 女の子を使う遊び（plays.js が始まりと順番を決める）
  const plays = {
    kart: kartGame, bike: bikeGame, seesaw: seesawGame, buranko: burankoGame, fishing: fishingGame, horse: horseGame,
    carousel: carouselGame, f40: f40Game, cessna: cessnaGame, beach: beachGame, seat: seatGame, cruiser: cruiserGame,
    dive: diveGame, jetski: jetskiGame, ferris: ferrisGame, billiard: billiardGame, golf: golfGame, coaster: coasterGame,
    tennis: tennisGame, catch: catchGame,
  };
  // 思い出ノートと思い出ボード（memory.js。ROADMAP 8）。ボードは家の奥の壁（本棚と扉のあいだ）
  const memory = camera ? createMemory(room.group, { x: -0.3, y: 1.45, z: ROOM.maxZ - 0.015, yaw: Math.PI }, { hearts: () => friendship.level }) : null;
  friendship?.onLevelUp(() => memory.redraw());
  // 手を振る・目を合わせる長さ（gestures.js）。家の中と外では、壁ごしになるので気づかない
  const gestures = camera ? createGestures({
    body: character.body, camera, voice, friendship, bonded: Boolean(girlPersonality().bond), sees: (a, b) => eyeInHouse(a) === eyeInHouse(b),
  }) : null;
  const interactables = [...grabbables.filter((prop) => prop.userData.grabbable), ...buttons, karts.player.body, bike.body, seesaw.body, buranko.body, fishing.body, horse.body, carousel.body, ferris.body, coaster.body, cruiser.body, jetski.body, cessna.body, ...cessna.interactables, gt3.body, f40.body, ...beach.interactables, ...seats.bodies, ...(corgi ? [corgi.body] : [])];
  // 会話の札（VR）は、出しているあいだだけこの表に入る
  if (talk) talk.interactables = interactables;
  // 芝の草の束：庭の物をすべて置いたあとで、芝の見えている所だけに生やす（grass.js）。軽い設定では数を減らす
  // 芝の色むら・刈り跡・際の土（草の束より前。束の色もこのむらに合わせる）
  dressLawn(renderer, scene, { lawnMaterial: park.lawnMaterial, bounds: PLATEAU });
  const grass = createGrass(renderer, scene, { lawnMaterial: park.lawnMaterial, slopeMaterial: park.slopeMaterial, bounds: PLATEAU, margin: 26, height: hillHeight, count: textureQuality >= 1 ? 62000 : 16000 });
  // 庭の足もと灯（夜、小道をたどれるように）
  gardenLights = createGardenLights(scene, { isLawn: grass.isLawn });
  // Blender で作った木・生け垣・花・岩・島（nature.js）。読めなければ、コードで作った木のまま
  const natureReady = plantNature(scene, {
    backdrop: park.backdrop,
    far: park.hill.far,
    height: (x, z) => (x > PLATEAU.minX && x < PLATEAU.maxX && z > PLATEAU.minZ && z < PLATEAU.maxZ ? 0 : hillHeight(x, z)),
    quality: textureQuality,
    groves: circuitGroves({ height: hillHeight, avoid: (x, z) => nearRoad(x, z, 12) }),
    plants: natureSpots({
      isLawn: grass.isLawn, height: hillHeight, seaLevel: SEA_LEVEL, fence: PARK.fence, tree: PARK.tree, smallTree: PARK.smallTree, pond: POND, plateau: PLATEAU, beach: BEACH, stairsX: STAIRS.x,
      avoid: (x, z) => nearRoad(x, z, 11) || golfFlat(x, z) > 0.02 || airfieldFlat(x, z) > 0.02 || circuitFlat(x, z) > 0.02
        || (x > COASTER_ZONE.minX - 4 && x < COASTER_ZONE.maxX + 4 && z > COASTER_ZONE.minZ - 4 && z < COASTER_ZONE.maxZ + 4),
    }),
  }).then((n) => { nature = n; nature.setTheme(themeKey); return n; })
    .catch((err) => { console.warn('[nature] models/nature.glb を読めませんでした。コードで作った木のままにします', err); return null; });

  // --- 描画の軽量化（売り物の水準 A8） ------------------------------------------
  // 崖の下（砂浜と海辺）の物は、丘の上からは崖の縁に隠れて見えないのに、毎フレーム 300 ほどの描画命令を使っていた。
  // 目が丘の上（崖の縁から 10m より内側）にいるあいだは描かない。物の visible はゲームの側が切り替えるもの
  // （潜ったときの珊瑚など）があるので、触らずに、入れ物の Group にまとめて、その入れ物の表示だけを切り替える
  const belowCliff = new THREE.Group();
  belowCliff.name = 'belowCliff';
  scene.add(belowCliff);
  for (const name of ['cruiser', 'jetski', 'diveStand', 'reef']) {
    const object = scene.children.find((c) => c.name === name);
    if (object) belowCliff.attach(object);
  }
  // 砂浜の group には、崖の上の看板と門・階段も入っている。低い所（高さ -12m より下）の部品だけを移す
  {
    const beachLow = new THREE.Group();
    beachLow.name = 'beachLow';
    const box = new THREE.Box3();
    for (const child of [...beach.group.children]) {
      box.setFromObject(child);
      if (!box.isEmpty() && box.max.y < -12) beachLow.attach(child);
    }
    beach.group.add(beachLow);
    belowCliff.userData.parts = [beachLow];
  }
  // あそびの地図（mapboard.js。ROADMAP 10）。家の東の壁、ソファーの上。シーンを真上から描いた地図に遊びの場所の札
  const mapBoard = camera ? createMapBoard({
    renderer, scene, parent: room.group,
    at: { x: ROOM.maxX - 0.015, y: 1.58, z: 0.35, yaw: -Math.PI / 2 },
    hide: () => [character.group, ...scene.children.filter((c) => c.name === 'corgi' || c.name === 'player')],
    show: () => [belowCliff, ...belowCliff.userData.parts],
  }) : null;
  // 環境音（ambience.js）：風・遠い波・小鳥・ひぐらし・虫。家の中ではこもる
  const ambience = camera ? createAmbience() : null;
  const ambienceEye = new THREE.Vector3();
  const cliffEye = new THREE.Vector3();
  function updateBelowCliff() {
    if (!camera) return;
    camera.getWorldPosition(cliffEye);
    // 砂浜へ下りた（低い）、崖の縁に近い（北）、高く上がった（セスナ・観覧車・コースター）ときは見える
    const show = cliffEye.y < -8 || cliffEye.y > 12 || cliffEye.z < PLATEAU.minZ + 10;
    belowCliff.visible = show;
    for (const part of belowCliff.userData.parts) part.visible = show;
  }

  // 小さな物（半径 8cm 未満：テニスボール・ボルト・小さな飾り）は影を落とさない。影の地図の 1 画素は約 2cm なので、
  // 数画素の影しかできないのに、1 つにつき描画命令が 1 つ増える。人や動物（スキンのメッシュ）は除く
  scene.traverse((o) => {
    if (!o.isMesh || !o.castShadow || o.isSkinnedMesh || o.isInstancedMesh) return;
    const g = o.geometry;
    if (!g.boundingSphere) g.computeBoundingSphere();
    const scale = o.getWorldScale(cliffEye).x;
    if (g.boundingSphere.radius * scale < 0.08) o.castShadow = false;
  });

  // 動かない部品をまとめて、描画命令を減らす（merge.js。計画書 3-1）。?merge=off で切れる
  if (new URLSearchParams(globalThis.location?.search ?? '').get('merge') !== 'off') {
    const find = (name) => { let hit = null; scene.traverse((o) => { if (!hit && o.name === name) hit = o; }); return hit; };
    // 全体が動かない物：下の Group もまたいでまとめる
    for (const name of ['road', 'houseExterior', 'kartCourse', 'bikeCourse', 'circuit']) mergeStatic(find(name), { deep: true, cell: 60 });
    mergeStatic(park.group, { deep: true, cell: 40, skip: (o) => ['hill', 'sarusuberi', 'kartCourse', 'bikeCourse'].includes(o.name) });
    mergeStatic(find('roomDecor'), { deep: true, cell: 60 });
    mergeStatic(find('furniture'), { deep: true, cell: 60, skip: (o) => o.userData.grabbable });
    // 動く部分のある物：同じ親の部品どうしだけ
    carousel.mergeParts();
    // 部屋とビリヤードの部屋。別にまとめた物（家の外側・飾り）の枝は除く
    mergeStatic(room.group, { deep: true, cell: 60, skip: (o) => ['houseExterior', 'roomDecor'].includes(o.name) });
    mergeStatic(billiards.group, { deep: true, cell: 60 });
    mergeStatic(find('seats'));
    for (const name of ['ferrisWheel', 'carousel', 'stable', 'golf', 'coaster', 'airfield', 'horse', 'seesaw', 'buranko', 'ballBasket', 'pond']) mergeStatic(find(name));
    // 動かない物の影をまとめる（影の範囲は 22m 四方）。家は区切ると 4 つに分かれるので、まるごと 1 つに。庭は 20m 四方ごと。つかめる物・時計の針などは除く
    const still = (o) => !o.userData.grabbable;
    for (const name of ['room', 'billiards', 'furniture']) mergeShadows(find(name), { skip: (o) => !still(o) });
    for (const name of ['ferrisWheel', 'coaster', 'airfield', 'stable', 'golf', 'seesaw', 'buranko', 'pond', 'road']) mergeShadowsByParent(find(name));
    // 手に持つブーメランと、ポケバイの車体・ハンドル（車輪は別の Group で回る）
    for (const o of [boomerang.mesh, bike.body, find('herBike')]) if (o) mergeStatic(o);
    mergeShadows(bike.body, { skip: (o) => o === bike.steering });
    mergeShadows(bike.steering);
    mergeShadows(park.group, { cell: 20, skip: (o) => !still(o) || ['hill', 'sarusuberi'].includes(o.name) });
  }

  // 女の子は、シェーダーの用意ができるまで描かない（描くときに作ると、出てきたコマで固まる）
  const girlShown = character?.ready?.then(async (vrm) => {
    if (!vrm?.scene || !camera) return;
    const masks = [];
    vrm.scene.traverse((o) => { if (o.isMesh) { masks.push([o, o.layers.mask]); o.layers.mask = 0; } });
    try { await prepare(vrm.scene); } finally { for (const [o, mask] of masks) o.layers.mask = mask; }
  });
  Promise.allSettled([natureReady, girlShown]).then(() => { allLoaded = true; });

  return {
    vehicleSpray,
    surfaceAt,
    grass,
    /** 検証用。まとめた部品が、あとから動いていないか（merge.js） */
    merged: { check: checkMerged },
    natureReady,
    farCull,
    wallCull,
    walkCull,
    billiardGame,
    billiards,
    dolphins,
    seagulls,
    flyingFish,
    whales,
    diver,
    reef,
    reefFish,
    diveGame,
    grabbables,
    boomerang,
    interactables,
    floor: room.floor,
    /** 地面の高さ（カートコースの起伏。ほかは 0） */
    groundHeight,
    bounds: regions,
    ambience,
    memory,
    friendship,
    gestures,
    /** いまの女の子との仲を、はじめからにする（設定の画面） */
    resetFriendship() { friendship?.reset(); gestures?.applyGaze(); memory?.redraw(); },
    mapBoard,
    /** いま女の子を使っている遊びの名前（plays.js。'catch' はキャッチボール・ふだんのとき） */
    get currentPlay() { return currentPlay(plays); },
    /** プレイヤーの歩ける範囲（VR・PC・スマホの移動が使う）。女の子の体の中へは入らない */
    clampToBounds: clampForPlayer,
    room,
    park,
    furniture,
    ball: furniture.ball,
    racket: furniture.racket,
    tennisBall: furniture.tennisBall,
    /** テニスボールすべて（机の 1 個・かごの 12 個・コートの 3 個） */
    tennisBalls,
    basket,
    karts,
    kartGame,
    kartRace,
    /** kartdrive.js から：プレイヤーがカートに乗った / 降りた */
    onKartEnter: (v) => {
      character.body.playerBoarded();
      onRide = v.kind !== 'seat';
      if (v.kind === 'seat') { if (seatGame) seatGame.playerSeat = v; if (character.seats) seats.useBodySeats(character.seats); v.aimAtGirl?.(); return; }
      if (v === bike) { if (bikeGame) bikeGame.playerRiding = true; } else if (v === seesaw) { if (seesawGame) seesawGame.playerRiding = true; } else if (v === buranko) { if (burankoGame) burankoGame.playerRiding = true; } else if (v === fishing) { if (fishingGame) fishingGame.playerRiding = true; } else if (v === horse) { horseRidden = true; if (horseGame) horseGame.playerRiding = true; } else if (v === carousel) { carouselRidden = true; if (carouselGame) carouselGame.playerRiding = true; } else if (v === ferris) {
        // 暗くして、いちばん下のゴンドラを乗り場にぴったり止めてから乗る
        blackout();
        ferrisRidden = true;
        ferris.board();
        if (ferrisGame) ferrisGame.playerRiding = true;
      } else if (v === f40) {
        f40Ridden = true;
        updateHeadlights();
        if (f40Game) f40Game.playerRiding = true;
      } else if (v === cessna) {
        cessnaRidden = true;
        cessna.board();
        if (cessnaGame) cessnaGame.playerRiding = true;
      } else if (v === diver) {
        // 暗くして、サンゴ礁の上の水の中へ（女の子も道具をつけて）
        blackout();
        diveRidden = true;
        diver.begin();
        if (diveGame) diveGame.playerRiding = true;
      } else if (v === jetski) {
        jetskiRidden = true;
        jetski.board();
        if (jetskiGame) jetskiGame.playerRiding = true;
      } else if (v === cruiser) {
        cruiserRidden = true;
        cruiser.board();
        // 砂浜へ来る前（まだ丘の上で立ち上がるところ）なら、来るまで待つ
        cruiser.girlComing = beachGame?.state === 'waitStand';
        if (cruiserGame) cruiserGame.playerRiding = true;
      } else if (v === coaster) {
        coasterRidden = true;
        coaster.board();
        if (coasterGame) coasterGame.playerRiding = true;
      } else if (v === gt3) {
        // 暗くして、サーキットのグリッドへ。女の子も（していた遊びをやめて）自分の車へ
        blackout();
        if (tennisGame?.active) tennisGame.stop();
        catchGame?.suspend();
        gt3Race?.start();
        if (!gt3Race) gt3.placeOnCircuit(CIRCUIT.startAt - CIRCUIT.grid - CIRCUIT.slot, -3);
      } else if (kartGame) kartGame.playerDriving = true;
    },
    onKartExit: (v) => {
      onRide = false;
      if (v.kind === 'seat') { if (seatGame) seatGame.playerSeat = null; return; }
      if (v === bike) { if (bikeGame) bikeGame.playerRiding = false; } else if (v === seesaw) { if (seesawGame) seesawGame.playerRiding = false; } else if (v === buranko) { if (burankoGame) burankoGame.playerRiding = false; } else if (v === fishing) { fishing.leave(); if (fishingGame) fishingGame.playerRiding = false; } else if (v === horse) { horseRidden = false; horse.leave(); if (horseGame) horseGame.playerRiding = false; } else if (v === carousel) { carouselRidden = false; if (carouselGame) carouselGame.playerRiding = false; } else if (v === ferris) {
        // 1 周して乗り場に着いていればそのまま降りる。途中なら暗くして乗り場へ（女の子も）
        const midway = ferris.phase !== 'arrived';
        if (midway) blackout();
        ferrisRidden = false;
        if (ferrisGame) {
          ferrisGame.playerRiding = false;
          if (midway) ferrisGame.dropAtStation();
        }
      } else if (v === f40) {
        // ガレージで止まっていればそのまま降りる。道の途中なら、暗くしてガレージへ戻す（女の子も）
        const midway = !f40AtHome();
        if (midway) blackout();
        f40Ridden = false;
        updateHeadlights();
        f40.locked = false;
        f40.parkAtHome();
        if (f40Game) {
          f40Game.playerRiding = false;
          if (midway) f40Game.dropAtGarage();
        }
      } else if (v === cessna) {
        // 地上で止まっていればそのまま降りる。空や走っている途中なら、暗くして止めておく所へ（女の子も）
        const midway = !cessna.parked;
        if (midway) { blackout(); cessna.reset(); }
        cessnaRidden = false;
        cessna.leave();
        if (cessnaGame) {
          cessnaGame.playerRiding = false;
          if (midway) cessnaGame.dropAtPlane();
        }
      } else if (v === diver) {
        // 暗くして、浜の受付の前へ（女の子は道具を外して横に）
        blackout();
        diveRidden = false;
        diver.end();
        if (diveGame) diveGame.playerRiding = false;
      } else if (v === jetski) {
        // 桟橋のそばならそのまま降りる。沖にいれば暗くして桟橋へ（女の子も）
        const midway = !jetski.atDock;
        if (midway) blackout();
        jetskiRidden = false;
        jetski.leave();
        if (jetskiGame) {
          jetskiGame.playerRiding = false;
          if (midway) jetskiGame.dropAtPier();
        }
      } else if (v === cruiser) {
        // 桟橋のそばで、つないである向きに止まっていればそのまま降りる。沖や逆向きなら暗くして桟橋へ（女の子も）
        const midway = !cruiser.atDock || !cruiser.alongside;
        if (midway) blackout();
        cruiserRidden = false;
        cruiser.leave();
        if (cruiserGame) {
          cruiserGame.playerRiding = false;
          if (midway) cruiserGame.dropAtPier();
        }
      } else if (v === coaster) {
        // 駅に止まっていればそのまま降りる。走っている途中なら暗くして駅へ（女の子も）
        const midway = coaster.phase !== 'arrived' && coaster.phase !== 'boarding';
        if (midway) blackout();
        coasterRidden = false;
        coaster.leave();
        if (coasterGame) {
          coasterGame.playerRiding = false;
          if (midway) coasterGame.dropAtStation();
        }
      } else if (v === gt3) {
        // 暗くして、丘の上へ。車は飾っておく所に戻し、女の子は車の横に立ってから庭へ戻る
        blackout();
        gt3Race?.stop();
        gt3.parkAtHome();
        const b = character.body;
        b.position.set(GT3_PARK.x - 0.5, 0, GT3_PARK.z + 2.4);
        b.setYaw(Math.PI);
        character.watch(furniture.ball);
        catchGame?.resume();
      } else if (kartGame) kartGame.playerDriving = false;
    },
    seesaw,
    seesawGame,
    buranko,
    burankoGame,
    fishing,
    fishingGame,
    horse,
    horseGame,
    carousel,
    carouselGame,
    ferris,
    ferrisGame,
    coaster,
    coasterGame,
    cruiser,
    cruiserGame,
    jetski,
    jetskiGame,
    cessna,
    cessnaGame,
    road,
    f40,
    f40Game,
    golf,
    golfGame,
    beach,
    beachGame,
    seats,
    seatGame,
    talk,
    /** 砂浜へ / 丘の上へ（看板と同じ） */
    travel,
    /** 地図で選んだ所へ（map.js）。移ったら true */
    mapTravel,
    /** 女の子の足もと（地図に出す） */
    girlPosition: (out = new THREE.Vector3()) => (character.body.loaded ? character.group.getWorldPosition(out) : null),
    /** main.js から：プレイヤーを (x, y, z) に、look の向きで立たせる */
    set onPlayerTravel(fn) { onPlayerTravel = fn; },
    /** PC の F：砂浜にいるときは、近くのビーチボールを打つ・貝がらを拾う。使ったら true */
    /** 砂浜で F を押したら何ができるか（'ball' / 'shell' / null。スマホのボタンの名前） */
    beachCanUse(cam) {
      if (!beachGame?.wanted) return null;
      cam.getWorldPosition(beachEye);
      return beach.canUse(beachEye);
    },
    /** 近くに砂浜の行き来の看板があれば { dest, label }（E キー・スペースで選ぶため） */
    signNear(cam) {
      cam.getWorldPosition(beachEye);
      return beach.nearSign(beachEye);
    },
    beachUse(cam) {
      if (!beachGame?.wanted) return false;
      cam.getWorldPosition(beachEye);
      cam.getWorldDirection(beachLook);
      return beach.use(beachEye, beachLook, beachGame.active ? character.body.position : null);
    },
    circuit,
    gt3,
    gt3Race,
    /** 女の子の車のエンジン音（検証用） */
    herEngines: { kart: herKartSound, gt3: herGT3Sound },
    playSounds,
    corgi,
    stable,
    bike,
    bikeGame,
    /** ラケットで打ったときに呼ばれる（{ racket, ball, speed, racketSpeed, by, position }） */
    onRacketHit: (listener) => racketHits.push(listener),
    lighting,
    character,
    catchGame,
    tennisGame,
    serveToss,
    handToss,
    /** VR の両手（controllers.js が渡す） */
    set controllers(list) { controllersOf = () => list; },
    herRacket,
    voice,
    update,
    setTheme: (key) => applyTheme(key),
    /** 時間帯を替える操作（開始画面の設定）。用意ができていなければ、できてから替わる */
    requestTheme,
    /** 時間帯を順に替える（昼 → 夕方 → 夜 → 昼）。替えた先を返す */
    cycleTheme() {
      const keys = Object.keys(THEMES);
      const next = keys[(keys.indexOf(wantedTheme ?? themeKey) + 1) % keys.length];
      requestTheme(next);
      return next;
    },
    get theme() { return wantedTheme ?? themeKey; },
    fireworks,
    getTheme: () => lighting.getTheme(),
    // 持っている物はそのまま（手の子になっているので、位置を戻すと手元から飛ぶ）
    resetProps: () => grabbables.filter((prop) => !prop.userData.held).forEach(resetProp),
  };
}
