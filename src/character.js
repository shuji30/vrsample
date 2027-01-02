import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { VRMLoaderPlugin, VRMUtils } from '@pixiv/three-vrm';
import { createGirlModel } from './girlmodel.js';
import { SOFA } from './furniture.js';
import { ROOM } from './room.js';
import { FEELINGS } from './emotions.js';
import { createHairWind } from './hairwind.js';
import { createClothBoard } from './clothboard.js';

/**
 * 部屋を歩きまわる VRM キャラクター。
 *
 * この部屋で唯一の「外から持ち込んだアセット」。VRM は glTF の拡張なので
 * GLTFLoader に @pixiv/three-vrm のプラグインを挿すだけで読めるが、
 * 素の glTF として読むと
 *
 * - MToon（トゥーン）マテリアルが unlit にフォールバックして部屋の光を拾わない
 * - 髪や服が揺れない（VRMC_springBone）
 * - 視線が動かない（VRMC_vrm の lookAt）
 * - T ポーズのまま立つ
 *
 * ということになる。前 3 つはプラグインが面倒を見てくれる。
 *
 * 動きのほうは**モーションデータを持っていない**（このモデルに animations は
 * 入っていないし、部屋のテクスチャと同じで外部アセットは増やしたくない）ので、
 * 歩き・立ち・座りはすべて正規化ボーンに角度を入れて作っている。
 *
 *   立ちポーズ / 座りポーズ … STAND_POSE と SIT_POSE を混ぜる
 *   歩き               … 位相 1 本の sin で脚と腕を振る
 *   ふるまい            … 経路上をうろうろし、ときどきソファに座る状態機械
 *
 * 足が滑って見えるかどうかは**位相を時間ではなく進んだ距離から進める**かで
 * 決まる。速度が変わっても歩幅が変わらないので、接地した足が流れない。
 */

export const CHARACTER = {
  url: './models/girl-onepiece.vrm',
  /** 歩く速さ（m/s）。小柄なモデルなので人間の 1.3m/s よりだいぶ遅い */
  speed: 0.5,
  /** 1 歩の歩幅（m）。身長 1.4m を基準に、読み込んだモデルの身長で補正する */
  stride: 0.34,
  /** 旋回の速さ（rad/s） */
  turnRate: 2.8,
};

/**
 * うろうろする経路。テーブルと椅子・ソファ・本棚を避けて、部屋を反時計回りに
 * ひとまわりする閉ループ。節点を順に辿るだけなので、経路探索も当たり判定も
 * 要らない（部屋の家具は動かないので、これで十分）。
 *
 *   6 ───── 5 ──── 4          ↑ +Z（背面・ドアと本棚）
 *   │              │
 *   0              3          ← ループの内側にテーブルと椅子、
 *   │              │             右にソファがある
 *   1 ───── 2 ─────┘
 */
const ROUTE = [
  [-1.25, -1.05],   // 0 窓のあいだ（起動時に立っている場所）
  [-1.95, 0.35],    // 1 左の窓ぎわ
  [-1.85, 1.95],    // 2 本棚の手前
  [-0.45, 2.75],    // 3 ドアの前
  [0.95, 2.35],     // 4 背面の右
  [1.05, 1.15],     // 5 ソファの脇
  [0.75, -0.25],    // 6 ソファの前
].map(([x, z]) => new THREE.Vector2(x, z));
/** 経路の内側の真ん中（テーブルのあたり）。歩くとき・立ち止まったときに、壁ではなくこちらを見る */
const ROOM_CENTER = ROUTE.reduce((sum, p) => sum.add(p), new THREE.Vector2()).divideScalar(ROUTE.length);
/** 経路の角を、この距離だけ手前から曲がり始める（m）。角まで行くと、壁へ向かって歩いてから向きを変えることになる */
const CORNER = 0.25;

/**
 * 目を合わせる：ふだんはあたりを見て、ときどき相手（カメラ）を見る。
 * reach は首と目で届く角度（体の正面から。rad）、far は届く距離（m）。hold / rest は見ている・離しているあいだの長さ（秒。最短と幅）
 * smile は、目が合ったときに、にこりと微笑む割合。目が合ってから少し置いて笑う
 */
const CONTACT = { reach: 1.12, lose: 1.3, far: 9, hold: [2.4, 2.0], rest: [15, 15], smile: 0.6, smileAfter: 1.9,
  // 目だけで見る割合と、目だけで届く角度（いまの頭の向きから。横・縦、rad）。届かない所にいれば首ごと向く
  eyesOnly: 0.5, eyeYaw: 0.38, eyePitch: 0.22,
  // 話し始めに相手を見る割合。前に見てから gap 秒は見ない
  speak: 0.3, gap: 8 };
/** 目玉の動く範囲（度）。横・上・下。人の目は、上より下へ大きく動く */
const EYE_RANGE = { horizontal: 23, up: 13, down: 24 };
/** アニメ調（MToon）のモデルの範囲。瞳が目の骨から遠く、同じ角度でも大きくずれるので、作者の設定と同じくらいに抑える（広げると、瞳がまぶたに隠れて白目になる） */
const EYE_RANGE_ANIME = { horizontal: 10, up: 8, down: 10 };
/** 下を見たとき、上まぶたが目玉についていく量（まばたきの割合）。目玉だけ下がると、正面を見たままに見える。from 度までは動かさない */
const LID = { from: 8, amount: 0.38 };
export const lidFollow = (pitch) => LID.amount * smoothstep(LID.from, EYE_RANGE.down, pitch);
/** 目が合ったときの微笑みと、にっこり笑った顔。目は細めきらない（ひとみが見えていないと、目が合って見えない） */
const SMILE_FACE = { relaxed: 0.5, happy: 0.16 };
const GRIN_FACE = { relaxed: 0.5, grin: 0.6 };
/** grin は歯を見せる笑顔、happy は口を閉じて口角だけ上げる笑顔。grin の表情を持たないモデルでは happy にまとめる */
const weightOf = (face, name, hasGrin) => (name === 'happy' && !hasGrin ? Math.max(face?.happy ?? 0, face?.grin ?? 0) : name === 'grin' && !hasGrin ? 0 : face?.[name] ?? 0);
/**
 * 笑いの流れ（笑い始めてからの秒）：微笑む → にっこり → 微笑みに戻る → しばらく微笑んだまま → ゆっくりふつうの顔へ。
 * にっこりからすぐ無表情に戻ると、作り笑いに見える。gaze は目を離す時刻（微笑みが薄れてから）
 */
const SMILE_FLOW = { soft: [0, 0.9], grin: [1.2, 1.9], back: [3.4, 4.5], fade: [5.8, 8.0], gaze: 7.2 };
/** セリフなどで笑ったあと、微笑みを残す長さ（秒）と濃さ */
const AFTERGLOW = { seconds: 1.4, amount: 0.8 };

/**
 * 掃き出し窓から庭へ出る道順。経路のソファの前（節点 6）から、テーブルと
 * 椅子の右脇を抜けて、引き戸の開いている側（x = -0.4..1.4）を通る。
 */
const EXIT_NODE = 6;

/** カートで座ったとき、スカートの前・横のボーンを下へ回す角度（ラジアン） */
const SKIRT_DRAPE_FRONT = 1.3;
const SKIRT_DRAPE_SIDE = 0.5;
/** 揺れ骨が腿の子になっているスカート（実写寄りのニットの子）で、座ったとき前の布を腿の上へ下ろす角度 */
const SKIRT_DRAPE_LAP = 0.8;
/** そのスカートで、膝の上の手を布の上へ出すために上げる高さ（m） */
const LAP_HAND_LIFT = 0.06;
/** 膝の上の手のひら・前腕の中心を、布の表面からどれだけ離すか（m） */
const LAP_CLEARANCE = 0.022;
/** 膝の上に平らに置く手：指を内側へ向ける度合いと、左右の手を外へ離す量（m） */
const LAP_FINGERS_IN = 0.25;
const LAP_HANDS_APART = 0.015;
/** 膝の上の手を、布に沿って傾ける上限（前後・左右。1m あたりの高さの差） */
const LAP_SLOPE_MAX = 1.0;
const LAP_ROLL_MAX = 0.5;
/** 膝の上の手：手のひらと親指を布へ押しつけてよい深さ（m。布も腿もやわらかい）。親指は、布に当たったら liftMax（rad）まで持ち上げる */
const LAP_PRESS = { palm: 0.002, thumb: 0.007, liftMax: 0.7 };
/** 膝の上の指：布からのすき間の目当て（m）と、曲げ具合の範囲（FINGER_CURL への割合。マイナスは反らせる） */
const LAP_FINGER = { gap: 0.003, min: -0.15, max: 0.45, tries: 12 };   // tries：布に合わせ直す回数の限り
/** ソファーの手を、自分の側の腿の真上へ寄せる割合（0 だと両腿の間に寄り、親指がスカートの縁に乗り上げて手が浮く） */
const LAP_OVER_THIGH = 0.65;
const LAP_FINGER_NAMES = ['Index', 'Middle', 'Ring', 'Little'];
/** 膝の上の手の、指の曲がり（ふだんの「軽く握った手」に対する割合） */
const LAP_FINGER_CURL = 0.3;
/** 台の縁を握る手の、指の曲がり（同じく割合） */
const EDGE_FINGER_CURL = 0.45;
/** 骨 hemFront のあるスカート（深い紫のドレスの子）で、座ったとき前の布を膝のほうへ送る長さ（m） */
const HEM_SLIDE = 0.11;
/** そのとき、前の布を腿の上へ下ろす角度（ラジアン） */
const HEM_DROP = 0.16;
/** 布の高さを測るとき、1 コマで調べる頂点の数 */
const LAP_VERTS_PER_FRAME = 900;

/** 背もたれに預けて座るときの腰のソファローカル z（背もたれの前面は -0.22） */
const LOUNGE_SEAT_Z = -0.11;
/** ふつうに座るときの脚の付け根の、座面からの高さ（m） */
const SIT_LIFT = 0.10;
/** そのときの脚の付け根の、座面からの高さ（m）。0.13 では腿が 5.6cm、お尻が 2cm 浮いていた（クッションに少し沈むくらいにする） */
const LOUNGE_LIFT = 0.09;
/** 横になるときの腰のソファローカル x / z と、座面からの高さ */
const NAP_X = 0.10;
const NAP_Z = 0.10;
// 0.24 では腰・腿・胸が座面から 11cm 浮いていた（ソファーに寝ている感じがしない）。クッションに 1〜2cm 沈むくらい
const NAP_LIFT = 0.13;
/**
 * 眠るときに腰かける位置（ソファローカル x）。クッションの真ん中（+0.5）に
 * 座ってから体を倒すと、伸ばした足先が肘掛けに当たった。ソファの中ほどに
 * 座れば、倒したあと頭は -X 側のクッション、足は肘掛けの手前に収まる
 */
const NAP_SEAT_X = 0.15;
/**
 * 座るとき / 立つときに、座面の縁まで下がる位置（腰のボーンのソファローカル z）。
 * このモデルは小柄で、座面（61cm）がお尻より高い。まっすぐ後ろへ下がると
 * お尻が座面の前側へ突っ込むので（12cm めり込んだ）、縁まで下がってから、
 * 腰を持ち上げて奥へ乗る。
 */
const EDGE_Z = SOFA.frontZ + 0.16;
/** 奥へ乗るときに腰を持ち上げる高さ（m） */
const HOP = 0.10;
/** 横になる / 起き上がる途中で腰を浮かせる高さ（m）。倒す途中で腰の横が沈む */
const ROLL_LIFT = 0.12;
/** ビリヤードの部屋から本の部屋へ出る所（room.js の EAST_DOOR：東の壁 x 3.0〜3.14・z 2.05〜3.15） */
const ANNEX_DOOR = {
  wallX: 3.0,
  path: [[3.9, 2.6], [2.3, 2.6]].map(([x, z]) => new THREE.Vector2(x, z)),
};
const EXIT_PATH = [
  [1.35, -1.4],
  [1.15, -3.25],
  [0.9, -4.5],
].map(([x, z]) => new THREE.Vector2(x, z));

/** 立ちポーズ。T ポーズからの差分。肩から先を段階的に曲げると自然に見える */
// 腕は体の横へまっすぐ下ろす。肘を曲げて脇を開けていると、止まっているときに
// 小包を抱えているように見え、歩くと肘を張って偉そうに見えた
const STAND_POSE = {
  leftUpperArm: [0, 0, -1.30],
  rightUpperArm: [0, 0, 1.30],
  leftLowerArm: [0, -0.08, -0.05],
  rightLowerArm: [0, 0.08, 0.05],
  leftHand: [0, 0, -0.10],
  rightHand: [0, 0, 0.10],
};

/** 裾の広がったスカートの子の、腕の開き方（measureArmOut）：前腕・手の厚みの半分と布とのすき間、手首から指先まで（m）、開く角度の上限（rad） */
const ARM_OUT = { fore: 0.055, palm: 0.074, hand: 0.12, max: 0.42 };

/**
 * 座りポーズ。腿を前に倒して（-x）膝を曲げ（+x）、腕は少し前に置く。
 * 腰の高さは座面に合わせてルートごと下げる（sitRootY）。
 *
 * 腿は水平まで倒さず少し下げている。このモデルは身長 1.4m しかなく、大人用の
 * ソファ（座面 61cm）には足が届かない。浅く腰かけて足をぶら下げる姿勢のほうが
 * 実際の見た目に合う。
 */
const SIT_POSE = {
  // 手は腿の上に置く。座ると腕を下ろす場所が無くなるし、スカートの裾も落ち着く
  leftUpperArm: [0.05, 0, -1.02],
  rightUpperArm: [0.05, 0, 1.02],
  leftLowerArm: [-0.10, -1.05, -0.30],
  rightLowerArm: [-0.10, 1.05, 0.30],
  leftHand: [0, 0, -0.10],
  rightHand: [0, 0, 0.10],
  // 腿は水平から 24 度の下り。ここが浅い（水平に近い）とスカートの裾が腿に
  // 乗り上げてめくれ、深い（下げすぎ）と腿が座面クッションにめり込む。
  // 座る位置は placeSeats がこの角度から逆算して前寄りに取るので、
  // 膝は座面の前縁を越え、腿の下面がちょうど座面をなぞる。
  // 膝は閉じる。スカートが短いので、開くとどうしても中が見えてしまう
  // 膝をそろえる向きは、左脚が -Z・右脚が +Z（両方の符号を描いて確かめた。
  // 以前の +0.11 / -0.11 は膝が開いて、短いスカートの中が正面から見えていた）
  leftUpperLeg: [-1.15, 0.05, -0.08],
  rightUpperLeg: [-1.15, -0.05, 0.08],
  // 脛はほぼ真下。身長 1.4m のモデルに座面 61cm のソファなので足は床に
  // 届かない。無理に届かせようとすると腰を沈めるしかなくなる。
  leftLowerLeg: [1.10, 0, 0],
  rightLowerLeg: [1.10, 0, 0],
  leftFoot: [0.20, 0, 0],
  rightFoot: [0.20, 0, 0],
  // 背すじを伸ばし、ほんの少しだけ前へ。前傾は +X まわり（モデルは +Z を向く）。
  // 以前は -0.15 / -0.10 で「やや前かがみ」のつもりが、実際は後ろへ反り返っていた
  spine: [0.06, 0, 0],
  chest: [0.04, 0, 0],
};

/**
 * 足を組む（右脚を左の腿に乗せる）。SIT_POSE との差ぶんだけ書く。
 * 載せる右腿は深く上げて内へ寄せ、脛は下へ垂らす。
 */
const CROSS_LEGS = {
  rightUpperLeg: [-1.42, -0.10, 0.34],
  rightLowerLeg: [1.30, 0, 0],
  rightFoot: [0.35, 0, 0],
  leftUpperLeg: [-1.12, 0.05, -0.06],
};

/**
 * 姿勢。首の骨が前へ倒れたモデルは、顔が前へ突き出て猫背に見える。首を neckTilt まで起こし、
 * 胸を少し張る。顔の向きが上を向かないように、起こしたぶんは頭で戻す。
 */
const POSTURE = { neckTilt: 0.07, maxNeck: 0.30, spineSit: -0.05, chestSit: -0.07, chestStand: -0.05 };
/** 姿勢をどれだけ起こすか。肩と首が出ていて猫背が目立つ花柄のワンピースの子は全部、ほかの子は控えめに */
const postureStrength = (url) => (/girl-(onepiece|dress|blouse)[.-]/.test(url ?? '') ? 1 : 0.4);

/**
 * 腿まで隠れるスカートの子の「足を組む」：腿を上げると布を突き抜けるので、膝はそろえたまま、
 * 脛を同じ向きへ斜めに流す。
 */
const SLANT_LEGS = {
  leftLowerLeg: [1.12, 0, 0.24],
  rightLowerLeg: [1.12, 0, 0.24],
};

/**
 * 背もたれに背中をつけて、足を前へ伸ばす座り方。骨盤を後ろへ倒して
 * 背もたれに預け、腿は座面に沿わせ、膝を伸ばして踵を床へ出す。
 */
const LOUNGE_POSE = {
  hips: [-0.30, 0, 0],
  spine: [-0.06, 0, 0],
  chest: [0.02, 0, 0],
  neck: [0.20, 0, 0],
  head: [0.12, 0, 0],
  leftUpperArm: [0.05, 0, -1.10],
  rightUpperArm: [0.05, 0, 1.10],
  leftLowerArm: [0, -0.40, -0.10],
  rightLowerArm: [0, 0.40, 0.10],
  leftHand: [0, 0, -0.10],
  rightHand: [0, 0, 0.10],
  // 脚は座面の上へまっすぐ伸ばし、足先を座面の縁から出す。小柄なので膝が
  // 縁まで届かず、膝を曲げると脛が座面へ折れ込んでいた（5.5cm めり込み）
  leftUpperLeg: [-1.24, 0.06, -0.07],
  rightUpperLeg: [-1.24, -0.06, 0.07],
  leftLowerLeg: [0.10, 0, 0],
  rightLowerLeg: [0.10, 0, 0],
  leftFoot: [-0.25, 0, 0],
  rightFoot: [-0.25, 0, 0],
};

/**
 * 細い板（シーソー）をまたいで座る。SIT_POSE との差ぶんだけ書く（setSeat の straddle）。
 * 膝を閉じた座り方だと、幅 22cm の板が腿のあいだを通り、脚が板に埋まっていた。腿を少し下へ垂らして
 * （水平から 47° 下がり）、左右へ開き（左脚は +Z・右脚は -Z が開く向き）、板の両わきへ脚を下ろす。
 * 脛はほぼ真下。スカートは setSeat の skirt で腰に沿わせる（腿といっしょに持ち上がって中が見えないように）
 */
const STRADDLE_POSE = {
  leftUpperLeg: [-0.72, 0.02, 0.3],
  rightUpperLeg: [-0.72, -0.02, -0.3],
  leftLowerLeg: [0.72, 0, 0],
  rightLowerLeg: [0.72, 0, 0],
};

/**
 * カートの座席に座る。腰を背もたれへ預け、背中を少し丸めて、手がハンドルに届くようにする。膝を立ててハンドルの下に
 * 収め、かかとを床板に乗せて、足裏をペダルへ向ける（脚を前へ伸ばすと、すねから先が床板に沈んだ）。
 * 膝は、腿だけを上げずに腰ごと倒して上げる（腿だけを上げると、スカートの前を腿が突き抜けた）。
 * 腕は reachHands でハンドルを握る。
 */
const KART_POSE = {
  hips: [-0.40, 0, 0],
  spine: [0.34, 0, 0],
  chest: [0.02, 0, 0],
  neck: [0.12, 0, 0],
  head: [0.07, 0, 0],
  leftUpperLeg: [-1.47, 0.04, -0.07],
  rightUpperLeg: [-1.47, -0.04, 0.07],
  leftLowerLeg: [1.10, 0, 0],
  rightLowerLeg: [1.10, 0, 0],
  leftFoot: [-0.45, 0, 0],
  rightFoot: [-0.45, 0, 0],
};

/**
 * ソファに横になって眠る。座った向きのまま体を右へ倒し（腰を Z まわりに
 * 90 度）、右半身を下にして、背中を背もたれへ向ける。膝は軽く曲げる。
 */
const NAP_POSE = {
  hips: [0, 0, 1.5708],
  spine: [0.12, 0, 0],
  chest: [0.08, 0, 0],
  neck: [0.10, 0, 0.18],
  head: [0.05, 0, 0.12],
  leftUpperArm: [0.3, 0, -1.2],
  rightUpperArm: [0.3, 0, 1.2],
  leftLowerArm: [0, -0.8, 0],
  rightLowerArm: [0, 0.8, 0],
  leftHand: [0, 0, -0.10],
  rightHand: [0, 0, 0.10],
  leftUpperLeg: [-0.62, 0, 0.02],
  rightUpperLeg: [-0.48, 0, -0.02],
  leftLowerLeg: [1.05, 0, 0],
  rightLowerLeg: [0.95, 0, 0],
  leftFoot: [0.35, 0, 0],
  rightFoot: [0.35, 0, 0],
};

/** 実写寄りの子たちの寝姿。膝をそろえて重ねる（ふつうの寝姿だと、上の脚が宙に浮いて脚が開き、裾が割れる） */
const NAP_KNEES_TOGETHER = {
  leftUpperLeg: [-0.55, 0, -0.15],
  rightUpperLeg: [-0.55, 0, 0.02],
  leftLowerLeg: [1.0, 0, 0],
  rightLowerLeg: [1.0, 0, 0],
};

/**
 * 横になる / 起き上がる途中だけ、脚を胸のほうへ引き寄せる。座面の縁から
 * 垂れた脛をそのまま回すと、体を倒す途中で脛が座面をなでて沈む（9cm）。
 */
const TUCK_POSE = {
  // 膝を深く曲げると足先がお尻の下（座面の中）へ入るので、腿を高く上げて
  // 膝は浅めに曲げる。足先は座面より前・上に残る
  leftUpperLeg: [-1.95, 0, -0.05],
  rightUpperLeg: [-1.95, 0, 0.05],
  leftLowerLeg: [1.35, 0, 0],
  rightLowerLeg: [1.35, 0, 0],
  leftFoot: [0.2, 0, 0],
  rightFoot: [0.2, 0, 0],
};

/**
 * 笑顔のリアクション。毎回同じ顔だと作り物に見えるので、いくつか用意して
 * 前回と違うものを選ぶ。face は VRM の表情の重み、tilt / nod は首のかしげと
 * 上下（rad）。steps があるものは、途中で顔が切り替わる（びっくり → にこっ）。
 */
const REACTIONS = {
  // 目を細めて、にっこり
  nikkori: { face: { grin: 0.9 }, tilt: 0.06 },
  // 目は開けたまま、やわらかく微笑む
  hohoemi: { face: { relaxed: 0.75, happy: 0.25 }, tilt: -0.08, nod: 0.05 },
  // 少し口を開けて大よろこび。少し顔を上げる（口を大きく開けると、笑顔と重なって不自然に見える）
  yorokobi: { face: { grin: 0.5, aa: 0.1 }, tilt: 0.04, nod: -0.10 },
  // ウインク
  wink: { face: { blinkRight: 1.0, happy: 0.35, ee: 0.25 }, tilt: 0.16 },
  // えへへ（照れ笑い）。首をかしげる
  ehehe: { face: { grin: 0.6, ee: 0.35 }, tilt: -0.20, nod: 0.06 },
  // びっくりしてから、にこっ
  bikkuri: {
    steps: [
      { until: 0.35, face: { surprised: 0.85, oh: 0.45 }, nod: -0.08 },
      { face: { grin: 0.85 }, tilt: 0.08 },
    ],
  },
};
const REACTION_NAMES = Object.keys(REACTIONS);
const REACTION_FACES = ['happy', 'grin', 'relaxed', 'surprised', 'angry', 'sad', 'aa', 'ih', 'ou', 'ee', 'oh', 'blinkRight'];
/** 口の形（しゃべるとき voice.js が入れる） */
const MOUTH_SHAPES = ['aa', 'ih', 'ou', 'ee', 'oh'];

/** 立っているときの、足の裏から足首・つま先のボーンまでの高さ（m。いまのモデルで測った値） */
const FOOT_SOLE = { ankle: 0.085, toes: 0.032 };

const POSE_BONES = [...new Set([
  ...Object.keys(STAND_POSE), ...Object.keys(SIT_POSE), ...Object.keys(CROSS_LEGS),
  ...Object.keys(LOUNGE_POSE), ...Object.keys(KART_POSE), ...Object.keys(NAP_POSE), ...Object.keys(STRADDLE_POSE), 'hips', 'neck', 'head',
])];

/** 指を軽く握らせる。開いたままの手は VR で見ると妙に目につく */
const FINGERS = ['Index', 'Middle', 'Ring', 'Little'].flatMap((finger) =>
  ['Proximal', 'Intermediate', 'Distal'].map((joint) => `${finger}${joint}`),
);

/**
 * 力を抜いて軽く握った手（付け根・中・先の曲げ、rad）。小指側ほど深く曲がるのが
 * 自然な形で、全部同じ角度だと作り物に見える。以前は全部 0.28rad で、ほとんど
 * 開いた「パー」だったので、歩くとロボットのように見えた。
 */
const FINGER_CURL = {
  Index: [0.50, 0.62, 0.42],
  Middle: [0.62, 0.72, 0.48],
  Ring: [0.72, 0.78, 0.50],
  Little: [0.82, 0.82, 0.50],
};
/**
 * 棒を握った手（シーソーの取っ手・ブランコの鎖・竿・ハンドル）。付け根から深く曲げて、
 * 指先が手のひらへ回り込む形。親指は棒の反対側から押さえる
 */
const FINGER_GRIP = {
  Index: [1.15, 1.25, 0.85],
  Middle: [1.25, 1.3, 0.85],
  Ring: [1.3, 1.3, 0.85],
  Little: [1.35, 1.3, 0.85],
};

/**
 * 歩きのパラメータ。
 *
 * 腿と膝の角度はここには無い。以前は腿の振り幅を角度で決め打ちしていたが、
 * それだと足の可動範囲（脚長 × sin 振り幅）と歩幅が一致せず、立脚中の足が
 * 地面を滑る。いまは歩幅と脚の長さから毎フレーム逆算している（solveLeg）。
 */
const GAIT = {
  arm: 0.30,        // 腕は脚と逆位相。大きく振ると勇ましく見える
  elbow: 0.12,      // 前に振れた側だけ肘をわずかに曲げる。深く曲げると肘を張って偉そうに見える
  ankle: 0.30,      // 蹴り出し / 着地の足首
  lift: 0.075,      // 遊脚で足を持ち上げる高さ（歩幅に対する比）。0.3 では足先が 20cm も上がり、足踏みのように見えた
  rise: 0.62,       // 腰の上下（脚を伸ばしきって歩いたときの上下に対する比）。小さいほど膝がやわらかい
  sway: 0.012,      // 体重の乗った足のほうへ、腰が寄る量（m）
  roll: 0.050,      // 腰の左右の傾き（遊脚側が下がる）
  twist: 0.075,     // 胸の捻り。骨盤と逆に回る
  lean: 0.050,      // 歩くときの前傾
};

const TAU = Math.PI * 2;
/** crouch = 1 のときに腰を落とす量（m）。ボールを拾うときに膝を曲げるぶん */
const CROUCH_DEPTH = 0.42;
/** bend = 1 のときに上体を前へ倒す角度（rad）。背骨と胸で分ける */
const BEND_ANGLE = 1.4;
/** しゃがんだときに腰を後ろへ引く量（m）。上体を倒したぶんの釣り合いを取る */
const CROUCH_BACK = 0.12;
const IDENTITY = new THREE.Quaternion();

const clamp01 = (v) => (v < 0 ? 0 : v > 1 ? 1 : v);
const clamp = (v, lo, hi) => (v < lo ? lo : v > hi ? hi : v);
const lerp = (a, b, t) => a + (b - a) * t;
const smoothstep = (edge0, edge1, x) => {
  const t = clamp01((x - edge0) / (edge1 - edge0));
  return t * t * (3 - 2 * t);
};
/** 角度の差を -π..π に畳む */
const angleDelta = (to, from) => {
  let d = (to - from) % (Math.PI * 2);
  if (d > Math.PI) d -= Math.PI * 2;
  if (d < -Math.PI) d += Math.PI * 2;
  return d;
};

/** ソファのローカル座標をワールドの XZ に移す */
function sofaToWorld(localX, localZ) {
  const c = Math.cos(SOFA.yaw);
  const s = Math.sin(SOFA.yaw);
  return new THREE.Vector2(
    SOFA.center.x + localX * c + localZ * s,
    SOFA.center.z - localX * s + localZ * c,
  );
}

/**
 * 座れる場所。クッション 2 枚ぶん。`approach` はソファの前に立つ位置で、
 * ここまで歩いてから向きを変え、後ろ向きに下がって腰を下ろす。
 * `seat`（腰を下ろす点）だけはモデルの腿の長さで決まるので、読み込み後に入れる。
 */
const SEATS = SOFA.cushions.map((localX) => {
  const approach = sofaToWorld(localX, SOFA.frontZ + 0.30);
  // 経路のどの節点から入るか（いちばん近い節点）
  let via = 0;
  let best = Infinity;
  ROUTE.forEach((node, i) => {
    const d = node.distanceTo(approach);
    if (d < best) { best = d; via = i; }
  });
  return { localX, seat: sofaToWorld(localX, SOFA.seatZ), approach, via, top: SOFA.top, yaw: SOFA.yaw };
});

/** 眠るときの席。いちばん近い節点は +X 側のクッションと同じ */
function napSeat() {
  const base = SEATS.find((s) => s.localX > 0);
  return {
    ...base,
    localX: NAP_SEAT_X,
    seat: sofaToWorld(NAP_SEAT_X, base.localZ ?? SOFA.seatZ),
    approach: sofaToWorld(NAP_SEAT_X, SOFA.frontZ + 0.30),
  };
}

/**
 * 腰を下ろす点を、膝が座面の前縁あたりに来るように決める。
 * 腿が座面より短いモデル（子どもや小柄なキャラクター）が座面の奥に腰を下ろすと、
 * 脛がクッションに埋まってしまう。深さは背もたれまでで頭打ちにする。
 */
function placeSeats(thighReach) {
  // +0.08 は脛のぶんの逃げ。膝が座面の前縁より少し前に出るようにする
  const localZ = Math.max(SOFA.seatZ, SOFA.frontZ - thighReach + 0.08);
  for (const seat of SEATS) {
    seat.seat = sofaToWorld(seat.localX, localZ);
    seat.localZ = localZ;
  }
}

/**
 * VRM を読み込んで部屋に立たせる。読み込みは非同期なので、部屋の生成は
 * 待たせない（キャラクターだけ後から現れる）。
 *
 * @param {THREE.Scene} scene
 * @param {object} [options]
 * @param {string} [options.url] VRM ファイルの URL
 * @param {THREE.Camera} [options.camera] 視線で追わせる相手
 * @param {boolean} [options.wander] false なら歩かせず、その場に立たせる
 */
/**
 * 足の下に敷く柔らかい影。
 *
 * 太陽の影だけに頼ると、直射日光の当たらない場所に立ったときに影がまったく
 * 出ず、床に貼り付いていないように見える。実際この部屋は窓から差す光が
 * 届く範囲が狭いので、立ち位置によっては影がゼロになる。接地感は
 * 「足の真下が暗いこと」でほとんど決まるので、別に敷いてしまう。
 */
function buildContactShadow() {
  const canvas = document.createElement('canvas');
  canvas.width = 64;
  canvas.height = 64;
  const ctx = canvas.getContext('2d');
  // 濃い部分を靴の下だけに置くと、その靴に隠れて何も見えない。実際これで
  // 一度失敗している（影は描かれていたが、濃い範囲が 15cm しかなく、
  // 立った姿勢では靴に覆われて画面に出てこなかった）。減衰をゆるくして
  // 履物の外側まではみ出させる。
  const gradient = ctx.createRadialGradient(32, 32, 0, 32, 32, 32);
  gradient.addColorStop(0, 'rgba(0, 0, 0, 0.55)');
  gradient.addColorStop(0.5, 'rgba(0, 0, 0, 0.32)');
  gradient.addColorStop(0.8, 'rgba(0, 0, 0, 0.10)');
  gradient.addColorStop(1, 'rgba(0, 0, 0, 0)');
  ctx.fillStyle = gradient;
  ctx.fillRect(0, 0, 64, 64);

  const mesh = new THREE.Mesh(
    new THREE.PlaneGeometry(1, 1),
    new THREE.MeshBasicMaterial({
      map: new THREE.CanvasTexture(canvas),
      transparent: true,
      depthWrite: false,
      toneMapped: false,
    }),
  );
  mesh.rotation.x = -Math.PI / 2;
  mesh.renderOrder = 1;
  mesh.frustumCulled = false;
  return mesh;
}

/**
 * MeshStandardMaterial（と Physical）に、縁だけ光る項を足す。
 *
 * three の標準の光だけだと、逆光や夜に体の縁が背景と同じ暗さになり、
 * 輪郭が消える（特に黒いニットと黒髪）。映像でいうリムライトの代わりに、
 * 視線と法線の角度（フレネル）で縁を空の色に持ち上げる。
 * MToon（VRoid のモデル）は自前のリムを持つので触らない。
 */
function addRimLight(root, uniform) {
  const done = new Set();
  root.traverse((object) => {
    if (!object.isMesh) return;
    for (const material of [].concat(object.material)) {
      if (!material?.isMeshStandardMaterial || done.has(material)) continue;
      done.add(material);
      const before = material.onBeforeCompile;
      material.onBeforeCompile = (shader, renderer) => {
        before?.call(material, shader, renderer);
        shader.uniforms.uGirlRim = uniform;
        shader.fragmentShader = shader.fragmentShader
          .replace('#include <common>', '#include <common>\nuniform vec3 uGirlRim;')
          .replace('#include <opaque_fragment>', `{
            float rimF = 1.0 - saturate( dot( normal, normalize( vViewPosition ) ) );
            rimF = rimF * rimF * rimF;
            // 裏から見えている面（顔の横の、髪の内側など）は縁ではない。光らせると、髪が白く抜けて見える
            if ( ! gl_FrontFacing ) rimF *= 0.2;
            // 黒い布でも縁が見えるよう、素の色に下駄をはかせる
            outgoingLight += uGirlRim * rimF * ( 0.35 + 0.65 * diffuseColor.rgb );
          }
          #include <opaque_fragment>`);
      };
      const key = material.customProgramCacheKey?.bind(material);
      material.customProgramCacheKey = () => `${key ? key() : ''}|girlRim`;
      // 切りぬき（まつ毛・眉・毛先）のふちを、アンチエイリアスでなめらかにする
      if (material.alphaTest > 0) material.alphaToCoverage = true;
      material.needsUpdate = true;
    }
  });
}

export function createCharacter(scene, { url = CHARACTER.url, camera = null, wander = true, sit = true } = {}) {
  const group = new THREE.Group();
  group.name = 'character';
  group.position.set(ROUTE[0].x, 0, ROUTE[0].y);

  let yaw = -0.24;             // 正面の窓のほうへ少し体を捻って立っている
  group.rotation.y = yaw;
  scene.add(group);

  // 影はキャラクターの Group ではなくシーン直下に置く。床に貼り付いていて
  // ほしいので、体の傾きや腰の上下に引きずられないほうがよい。
  const footShadows = [buildContactShadow(), buildContactShadow()];
  for (const shadow of footShadows) {
    shadow.visible = false;
    scene.add(shadow);
  }

  const loader = new GLTFLoader();
  loader.register((parser) => new VRMLoaderPlugin(parser));

  let vrm = null;
  /** 風になびく髪（hairwind.js）。前髪が毛束で分かれているモデルだけ */
  let hairWind = null;
  /** 足もとの影を置く、足の骨（読み込み後） */
  let footNodes = [];
  // リムライト（輪郭の光）。空の色を、体の縁にだけ薄く足す。夕方と夜に、
  // 黒い服や髪が背景に溶けて見えなくなるのを防ぐ（売り物の水準 A2）
  const rimUniform = { value: new THREE.Color(0, 0, 0) };
  const rimWant = new THREE.Color(0, 0, 0);
  function updateRim(dt) {
    const k = 1 - Math.exp(-dt * 3);
    rimUniform.value.lerp(rimWant, k);
  }
  /** @type {Record<string, THREE.Object3D>} */
  let bones = {};
  let hipsRestY = 0;      // 腰のボーンの、足元からの高さ
  let hipsRestZ = 0;
  let stride = CHARACTER.stride;

  // 脚の寸法。歩幅と辻褄の合う脚の角度を逆算するのに要る
  let thighLen = 0.34;    // 腰から膝
  let shinLen = 0.34;     // 膝から足首
  let legLength = 0.67;   // 腰の付け根から足首までの、立ちポーズでの高さ
  let ankleRestY = 0.06;  // 足首の床からの高さ（実測）
  let footShape = null;   // 足（靴）の形：足首から見た頂点の [高さ, 前後] の並び（measureFootShape）
  let footRestLow = 0;    // 立ち姿勢での、足首から足の裏までの深さ（負）
  let footSoleDepth = FOOT_SOLE.ankle;
  let legTopOffset = -0.05; // 腰のボーンから見た脚の付け根の高さ（負）
  let hipWidth = 0.06;    // 左右の脚の間隔（片側）

  // --- ふるまいの状態 -----------------------------------------------------
  let state = 'idle';
  let clock = 0;          // 読み込んでからの秒数
  let stateUntil = 4;     // idle / sit の終了時刻。最初は少し立っている
  let nodeIndex = 0;      // いま居る経路の節点
  let direction = 1;      // 経路を回る向き
  let nextSitAt = 30;     // この時刻を過ぎたら次の到着時に座りにいく
  /** @type {{point: THREE.Vector2, seat?: object}[]} */
  const queue = [];       // これから向かう地点
  let goal = null;
  let seated = null;      // 座っている（or 座りにいく）席
  let transition = 0;     // 座る / 立つの進み（0..1）

  // --- 姿勢の状態 ---------------------------------------------------------
  let phase = 0;          // 歩きの位相。進んだ距離から進める
  let gait = 0;           // 歩いている度合い（0..1）。踏み出し / 止まりを滑らかに
  let sitAmount = 0;      // 座りポーズの混ざり具合（0..1）
  // 座り方。upright（ふつう）/ lounge（背もたれに預けて足を伸ばす）/ nap（横になって眠る）
  let lounge = 0;         // lounge の混ざり具合
  let napAmount = 0;      // 横になっている度合い
  let kartSeat = 0;       // カートの座り方の度合い（setSeat から）
  let tuck = 0;           // 横になる途中で脚を引き寄せる度合い
  let clothBoard = null;  // またいだ板の上に布を乗せる（clothboard.js）
  let straddle = 0;       // 細い板をまたいで脚を開く度合い（シーソー。setSeat の straddle）
  let legCross = 0;       // 足を組んでいる度合い（ふつうの座りのとき）
  let legCrossWant = 0;
  let wearsSkirt = true;  // スカート（ワンピース・ドレスも）をはいているか。ショートパンツ・水着は false
  let skirtPoints = 0;
  let longSkirt = false;  // 腿の半分より下まで隠れるスカートか（読み込んだときに測る）
  let armCross = 0;       // 腕を組んでいる度合い
  let armCrossWant = 0;
  let fidgetAt = 0;       // 次に腕や足を組み替える時刻
  const seatRoot = new THREE.Vector3();   // 腰を下ろしている（寝ている）ときのルート位置
  let elapsed = 0;        // 呼吸とまばたきの時計
  let blinkAt = 2.5;
  let blink = 0;
  let settleSprings = 0;  // スプリングボーンを落ち着かせる残りフレーム数

  // --- 外から動かすとき（キャッチボール） -----------------------------------
  /** 値が入っているあいだは、部屋をうろうろする状態機械を止めて任せる */
  let driver = null;
  let strideGain = 1;     // 歩幅の倍率。急ぐときは歩幅を広げて、回転数を上げすぎない
  let crouch = 0;         // 膝を曲げて腰を落とす度合い（0..1）
  let crouchWant = 0;
  let bend = 0;           // 上体を前に倒す度合い（0..1）
  let bendWant = 0;
  let armAmount = 0;      // 腕を目標へ伸ばす度合い（0..1）
  let armWant = 0;
  const armTarget = new THREE.Vector3();   // 両手のあいだに来てほしい点（ワールド）
  // 腕を下ろしはじめたときの目標点を、体から見た位置で覚えておく。
  // ワールドのまま残すと、力を抜いているあいだに振り返って走り出したとき、
  // 背中側に残った目標点へ両腕が引っぱられた（走りながら腕を後ろへ突き出す）
  const armLocal = new THREE.Vector3();
  let armFollow = false;
  let armSpread = 0.08;                     // 手首どうしの間隔の半分
  const catchPoint = new THREE.Vector3();  // 両手のあいだの点。毎フレーム更新
  let onPosed = null;
  let focus = false;                        // 止まっているボールでも目で追う
  let attend = false;                       // ボールを見ていないときは相手（camera）の顔を見る
  let handOpen = 0;                         // 指の開き（0 = 軽く握る）
  let handOpenWant = 0;
  let grip = 0;                             // 棒を握る（1 = しっかり握る）
  let gripWant = 0;
  // 片手だけの握り（null なら grip に従う）。ビリヤードで、右手はキューを握り、左手は開いて台に置く
  const gripSide = { left: null, right: null };
  const gripSideNow = { left: 0, right: 0 };
  /** 座っているとき、足の裏をこの高さ（ワールド）より下へ下ろさない。null で使わない */
  let footFloor = null;
  // 笑顔のリアクション。いまの顔の重みを faceNow に持って、目標へ寄せる
  let reaction = null;                      // { recipe, start, until, strength }
  let mood = null;                          // 場面の顔つき（emotions.js の moodFor）。リアクション・微笑み・寝顔が優先
  let lastReaction = '';
  const faceNow = Object.fromEntries(REACTION_FACES.map((n) => [n, 0]));
  // しゃべっている口。リアクションの口（大よろこびの aa など）と大きいほうを使う
  const mouthWant = Object.fromEntries(MOUTH_SHAPES.map((n) => [n, 0]));
  const mouthNow = Object.fromEntries(MOUTH_SHAPES.map((n) => [n, 0]));
  let tiltNow = 0;
  let nodNow = 0;
  /**
   * 投球の姿勢（throwing.js が毎フレーム入れる）。null なら何もしない。
   * { weight, hipsYaw, chestYaw, bend, hipShift, hipDrop,
   *   left: {forward, lift}, right: {forward, lift} }
   */
  let throwPose = null;
  // 泳ぐ（スキューバ）：うつ伏せになって、脚でばた足。swimWant 0..1、swimPhase はばた足の位相
  let swimWant = 0;
  let swimAmount = 0;
  let swimPhase = 0;
  let swimKick = 1;
  /** 片手ずつの目標。投球中は両手で 1 点ではなく、左右が別々に動く */
  const hands = {
    left: { target: new THREE.Vector3(), amount: 0, pole: null, axis: null, flat: null, lap: false },
    right: { target: new THREE.Vector3(), amount: 0, pole: null, axis: null, flat: null, lap: false },
    active: false,
  };                       // 姿勢が決まったあとに呼ぶ（持ったボールを手に付ける）

  // --- 視線 ---------------------------------------------------------------
  let watched = null;      // 投げられたら目で追うもの（野球ボール）
  let gaze = 0;            // それを見ている度合い（0..1）
  let lookYaw = 0;         // いま首が向いている角度（体の正面から）
  let lookPitch = 0;
  let idleYaw = 0;         // きょろきょろの目標
  let idlePitch = 0;
  let idleUntil = 1.5;
  let headRestY = 1.2;     // 頭のボーンの、足元からの高さ
  let contact = false;     // いま相手（カメラ）と目を合わせているか
  let contactUntil = 0;
  let contactNext = 6;
  let contactLast = -100;  // 前に目を離した時刻
  let contactEyes = false; // 目だけで見ている（首は動かさない）
  let eyesNext = true;     // 次は目だけで見るか。その前に、顔を相手の少し脇へ流しておく（approach）
  let approach = false;
  let spoke = false;
  let steady = false;      // キャッチボールのように、相手をずっと見る遊びか（setAttend の steady）
  let smileAt = Infinity;  // 微笑み始める時刻（Infinity なら、今回は微笑まない）
  let smileNow = 0;        // 微笑みの濃さ（0..1）
  let grinNow = 0;         // そのうえに、にっこり笑う濃さ（0..1）
  let smileStop = 0;       // 笑うために、この時刻まで立ち止まる（歩いているとき）
  let laughed = false;     // 直前まで、セリフなどで笑っていたか
  let glowUntil = 0;       // 笑ったあとの微笑みを残す時刻
  let aimYaw = 0;          // 目を合わせているあいだの、頭の向きの直し（腰のひねり・背もたれの傾きなどのぶん）
  let aimPitch = 0;
  const lookPoint = new THREE.Object3D();   // 目玉が見る点（group の中の座標）。急に飛ばないように追いかけさせる
  lookPoint.position.set(0, 1.4, 3);
  group.add(lookPoint);

  // url が 'original' なら、コードで作るオリジナルのモデル（girlmodel.js。VRM と同じ口を持つ）。ほかは VRM を読む
  const source = url === 'original'
    ? Promise.resolve().then(() => createGirlModel({ camera }))
    : loader.loadAsync(url).then((gltf) => {
      const model = gltf.userData.vrm;
      if (!model) throw new Error('VRM 拡張が入っていないファイルです');

      // VRM 0.x は後ろ（-Z）を向いて出てくる。1.0 なら何もしない
      VRMUtils.rotateVRM0(model);
      // VR は 1 フレームに 2 回描くので、無駄な頂点とスキンは落としておく
      VRMUtils.removeUnnecessaryVertices(model.scene);
      VRMUtils.combineSkeletons(model.scene);
      VRMUtils.combineMorphs(model);
      return model;
    });
  const ready = source
    .then((model) => {
      vrm = model;

      vrm.scene.traverse((object) => {
        if (!object.isMesh) return;
        object.castShadow = true;
        object.receiveShadow = true;
        // スキニングしたメッシュのバウンディングは当てにならない。
        // main.js のバウンディングスフィア膨張も読み込み前に済んでいるので、
        // ここだけはカリングから外す
        object.frustumCulled = false;
      });

      cacheBones(vrm.humanoid);
      footNodes = ['leftFoot', 'rightFoot'].map((n) => vrm.humanoid?.getRawBoneNode(n) ?? null);
      hairWind = createHairWind(vrm.scene);
      addRimLight(vrm.scene, rimUniform);
      clothBoard = createClothBoard(vrm.scene);
      curlFingers(vrm.humanoid);
      fixUnskinnedVertices(vrm);
      relaxSkirtWeights(vrm);
      findHem();

      // 腰の高さと腿の長さは、座面に腰を乗せる位置に要る。歩幅も身体に合わせる
      hipsRestY = bones.hips ? bones.hips.position.y : 0.7;
      hipsRestZ = bones.hips ? bones.hips.position.z : 0;
      stride = CHARACTER.stride * (hipsRestY / 0.70);

      // 正規化ボーンのローカル位置は、そのまま骨の長さになっている
      thighLen = bones.leftLowerLeg ? bones.leftLowerLeg.position.length() : thighLen;
      shinLen = bones.leftFoot ? bones.leftFoot.position.length() : shinLen;
      hipWidth = bones.leftUpperLeg ? Math.abs(bones.leftUpperLeg.position.x) : hipWidth;
      placeSeats(measureThigh(vrm) * Math.sin(-SIT_POSE.leftUpperLeg[0]));

      // 視線でこちらを追わせる。XR 中も camera の matrixWorld は
      // WebXRManager が更新してくれるので、これで両対応になる
      if (camera && vrm.lookAt) vrm.lookAt.target = camera;
      calibrateEyes(vrm);

      group.add(vrm.scene);
      measureLegs();
      if (bones.head) {
        const head = new THREE.Vector3();
        bones.head.getWorldPosition(head);
        headRestY = head.y;
      }
      return vrm;
    })
    .catch((error) => {
      // モデルが無いのは想定内の状態なので、読み込み失敗で部屋ごと止めたりはしない
      console.warn(`[character] ${url} を読み込めませんでした:`, error.message ?? error);
      return null;
    });

  /**
   * スカートの頂点が腿（UpperLeg）から受けている影響を、腰（Hips）へ移す。
   *
   * このモデルのスカートは腿にスキニングされているので、座って腿を上げると
   * 裾が腿に引っぱられて持ち上がり、めくれ上がったように見える。スカートの
   * ボーンを畳んでも直らないのはこのため（実際に試して変わらなかった）。
   *
   * 「スカートの頂点」は、スプリングボーン用のスカートボーン（VRoid 系なら
   * J_Sec_*Skirt*）から影響を受けているかどうかで判定する。名前でメッシュを
   * 探すより、モデルによる違いに強い。
   *
   * 腰へ移すと、歩いたときに脚がスカートを押し広げる動きは失われるが、
   * 裾はスプリングボーンが揺らすので見た目の破綻はない。
   */
  const skirtWeightSets = [];
  let skirtOnLegsNow = false;
  /** スカートの重みを、腿に乗る元のもの（true）と腰へ移したもの（false）で切り替える */
  function skirtOnLegs(on) {
    if (on === skirtOnLegsNow) return;
    skirtOnLegsNow = on;
    for (const { mesh, relaxed, original } of skirtWeightSets) {
      const set = on ? original : relaxed;
      mesh.geometry.setAttribute('skinIndex', set.index);
      mesh.geometry.setAttribute('skinWeight', set.weight);
    }
  }

  /**
   * どの骨にも付いていない頂点を、いちばん近い（骨に付いた）頂点と同じ骨に付け直す。
   * Blender の書き出し（glTF）は、骨の重みのない頂点を「neutral_bone」という動かない骨に付ける。立っているときは
   * 元の位置のまま体の中に隠れているが、ソファーに横になるなどで体が動くと、その頂点だけが残って体とのあいだが
   * 引き伸ばされ、顔から長い線が出て見えた（ストリートコーデの女の子：口の中の頂点 約 200 個）
   */
  function fixUnskinnedVertices(model) {
    let fixed = 0;
    model.scene.traverse((mesh) => {
      if (!mesh.isSkinnedMesh) return;
      const bones = mesh.skeleton?.bones;
      const index = mesh.geometry?.attributes?.skinIndex;
      const weight = mesh.geometry?.attributes?.skinWeight;
      const pos = mesh.geometry?.attributes?.position;
      if (!bones || !index || !weight || !pos) return;
      const neutral = new Set();
      bones.forEach((b, i) => { if (/neutral_bone/i.test(b?.name ?? '')) neutral.add(i); });
      if (neutral.size === 0) return;
      const n = index.count;
      const bad = [];
      const good = [];
      for (let v = 0; v < n; v++) {
        let w = 0;
        for (let k = 0; k < 4; k++) if (neutral.has(index.getComponent(v, k))) w += weight.getComponent(v, k);
        (w > 0.5 ? bad : good).push(v);
      }
      if (bad.length === 0 || good.length === 0) return;
      for (const v of bad) {
        const x = pos.getX(v), y = pos.getY(v), z = pos.getZ(v);
        let best = -1;
        let bd = Infinity;
        for (const g of good) {
          const dx = pos.getX(g) - x, dy = pos.getY(g) - y, dz = pos.getZ(g) - z;
          const d = dx * dx + dy * dy + dz * dz;
          if (d < bd) { bd = d; best = g; }
        }
        for (let k = 0; k < 4; k++) {
          index.setComponent(v, k, index.getComponent(best, k));
          weight.setComponent(v, k, weight.getComponent(best, k));
        }
        fixed++;
      }
      index.needsUpdate = true;
      weight.needsUpdate = true;
    });
    return fixed;
  }

  function relaxSkirtWeights(model) {
    let moved = 0;

    model.scene.traverse((mesh) => {
      if (!mesh.isSkinnedMesh) return;
      const skeleton = mesh.skeleton?.bones;
      const index = mesh.geometry?.attributes?.skinIndex;
      const weight = mesh.geometry?.attributes?.skinWeight;
      if (!skeleton || !index || !weight) return;

      const skirt = new Set();
      const thigh = new Set();
      let hips = -1;
      skeleton.forEach((bone, i) => {
        const name = bone?.name ?? '';
        if (/skirt/i.test(name)) skirt.add(i);
        else if (/upperleg/i.test(name)) thigh.add(i);
        else if (hips < 0 && /hips/i.test(name)) hips = i;
      });
      if (hips < 0 || skirt.size === 0 || thigh.size === 0) return;
      // Blender で作った女の子のスカートは、腿に強く付けて作ってある（すそで腿 0.96。揺れ骨は揺らすぶんだけ）。
      // 腰へ移すと、揺れ骨の重さで後ろのすそが座面を突き抜けて垂れた。スカートの頂点の腿の重みが平均で大きいメッシュは、
      // 腿に付けたままにする（座って腿を上げると、すそも腿といっしょに上がる）
      let thighSum = 0;
      let skirtVerts = 0;
      for (let v = 0; v < index.count; v++) {
        let onSkirt = false;
        let t = 0;
        for (let k = 0; k < 4; k++) {
          const w = weight.getComponent(v, k);
          const b = index.getComponent(v, k);
          if (w > 0.01 && skirt.has(b)) onSkirt = true;
          if (thigh.has(b)) t += w;
        }
        if (onSkirt) { skirtVerts++; thighSum += t; }
      }
      // スカートの頂点が 1 つもないメッシュ（肌など）も触らない。ニットの子の肌まで切り替えの対象になり、
      // 席や乗り物に座らせると、手と脚だけが立ち姿のまま体から離れて描かれた
      if (skirtVerts === 0 || thighSum / skirtVerts > 0.25) return;
      // 元の（腿に乗る）重みも取っておく。カートのように腿を前へ出して座るときは、
      // こちらに戻すと裾が腿の上をおおう（skirtOnLegs）
      const original = { index: index.clone(), weight: weight.clone() };

      for (let v = 0; v < index.count; v++) {
        let isSkirt = false;
        for (let k = 0; k < 4; k++) {
          if (weight.getComponent(v, k) > 0.01 && skirt.has(index.getComponent(v, k))) {
            isSkirt = true;
            break;
          }
        }
        if (!isSkirt) continue;

        let transfer = 0;
        for (let k = 0; k < 4; k++) {
          const w = weight.getComponent(v, k);
          if (w > 0 && thigh.has(index.getComponent(v, k))) {
            transfer += w;
            weight.setComponent(v, k, 0);
          }
        }
        if (transfer <= 0) continue;

        // すでに腰の枠があればそこへ、無ければ空いた枠を腰にする
        let slot = -1;
        for (let k = 0; k < 4; k++) if (index.getComponent(v, k) === hips) { slot = k; break; }
        if (slot < 0) {
          for (let k = 0; k < 4; k++) if (weight.getComponent(v, k) <= 0) { slot = k; break; }
          if (slot >= 0) index.setComponent(v, slot, hips);
        }
        if (slot < 0) continue;   // 4 枠が全部埋まっている頂点はあきらめる

        weight.setComponent(v, slot, weight.getComponent(v, slot) + transfer);
        moved++;
      }

      index.needsUpdate = true;
      weight.needsUpdate = true;
      skirtWeightSets.push({ mesh, relaxed: { index, weight }, original });
    });

    return moved;
  }

  /** 左右の腿にまたがって付いた布の点が、腿の share（0 付け根 〜 1 膝）より下にいくつあるか（ズボンやタイツは、左右にまたがらない） */
  function skirtPointsBelow(share) {
    const left = vrm.humanoid?.getRawBoneNode('leftUpperLeg');
    const right = vrm.humanoid?.getRawBoneNode('rightUpperLeg');
    const knee = vrm.humanoid?.getRawBoneNode('leftLowerLeg');
    if (!left || !right || !knee) return 0;
    group.updateMatrixWorld(true);
    const p = new THREE.Vector3();
    const hip = left.getWorldPosition(p).y;
    const half = hip + (knee.getWorldPosition(p).y - hip) * share;
    let n = 0;
    vrm.scene.traverse((m) => {
      if (!m.isSkinnedMesh || !m.skeleton) return;
      const idx = m.geometry.attributes.skinIndex;
      const wt = m.geometry.attributes.skinWeight;
      const l = m.skeleton.bones.indexOf(left);
      const r = m.skeleton.bones.indexOf(right);
      const hems = m.skeleton.bones.map((b) => /^hem(Front$|Back$|Sway_)/.test(b?.name ?? ''));   // 前後の布の骨は、左右の腿に半分ずつとして数える
      if (!idx || !wt || l < 0 || r < 0) return;
      for (let i = 0; i < idx.count; i++) {
        let a = 0;
        let b = 0;
        for (let k = 0; k < 4; k++) {
          const j = idx.getComponent(i, k);
          if (j === l) a += wt.getComponent(i, k); else if (j === r) b += wt.getComponent(i, k);
          else if (hems[j]) { a += wt.getComponent(i, k) / 2; b += wt.getComponent(i, k) / 2; }
        }
        if (a > 0.15 && b > 0.15 && m.getVertexPosition(i, p).applyMatrix4(m.matrixWorld).y < half) n++;
      }
    });
    return n;
  }

  /**
   * 立つ・歩くときに、下ろした腕を外へ開く角度（rad）。スカートの広がりを測り、手と前腕が布に入らない所まで開く。
   * 全員同じ角度で下ろしていたので、裾の広がった白いワンピースの子は、手が布の中へ 7cm 入っていた。
   * 腕を振るぶん（前後 17cm）の布の、いちばん外へ出ている所に合わせる
   */
  let armOut = 0;
  function measureArmOut() {
    const shoulder = bones.leftUpperArm;
    if (!shoulder || !bones.leftLowerArm || !bones.leftHand) return 0;
    const toLocal = new THREE.Matrix4().copy(group.matrixWorld).invert();
    const at = shoulder.getWorldPosition(new THREE.Vector3()).applyMatrix4(toLocal);
    const wrist = bones.leftLowerArm.position.length() + bones.leftHand.position.length();
    const p = new THREE.Vector3();
    let widest = 0;
    vrm.scene.traverse((m) => {
      const idx = m.isSkinnedMesh && m.geometry.attributes.skinIndex;
      const wt = m.isSkinnedMesh && m.geometry.attributes.skinWeight;
      if (!idx || !wt) return;
      const cloth = m.skeleton.bones.map((b) => /hips|upperleg|upper_leg|skirt|^hem(front$|back$|sway_)/i.test(b?.name ?? ''));
      for (let i = 0; i < idx.count; i++) {
        let w = 0;
        for (let k = 0; k < 4; k++) if (cloth[idx.getComponent(i, k)]) w += wt.getComponent(i, k);
        if (w < 0.6) continue;
        m.getVertexPosition(i, p).applyMatrix4(m.matrixWorld).applyMatrix4(toLocal);
        const down = at.y - p.y;
        if (Math.abs(p.z - at.z) > 0.17 || down < wrist * 0.5 || down > wrist + ARM_OUT.hand) continue;
        // 手は指が内へ曲がっているぶん、前腕より厚く見る
        const thick = down > wrist * 0.9 ? ARM_OUT.palm : ARM_OUT.fore;
        widest = Math.max(widest, Math.atan2(Math.abs(p.x) + thick - Math.abs(at.x), down));
      }
    });
    return clamp(widest - (Math.PI / 2 + STAND_POSE.leftUpperArm[2]), 0, ARM_OUT.max);
  }

  /**
   * 脚の寸法を、立ちポーズの実体から測る。
   *
   * 腿と脛の長さを足したものを「腰から足首までの高さ」として使ってはいけない。
   * 脚は真下に一直線に伸びているわけではない（付け根が外へ開いている）ので、
   * 合計は実際の高さより 1〜2cm 長くなる。それを足首の基準にすると、歩き
   * はじめた瞬間に靴がそのぶん床へめり込む。実際に一度これで沈めた。
   */
  function measureLegs() {
    longSkirt = skirtPointsBelow(0.5) > 20;
    skirtPoints = skirtPointsBelow(0.3);
    wearsSkirt = longSkirt || skirtPoints > 20;
    const legTop = new THREE.Vector3();
    const ankle = new THREE.Vector3();
    group.updateMatrixWorld(true);
    armOut = wearsSkirt ? measureArmOut() : 0;
    if (!bones.leftUpperLeg || !bones.leftFoot) return;
    bones.leftUpperLeg.getWorldPosition(legTop);
    bones.leftFoot.getWorldPosition(ankle);

    ankleRestY = ankle.y;
    legTopOffset = legTop.y - hipsRestY;
    // 立ちポーズの脚の伸び具合をそのまま基準にする。offset = 0 のときに
    // 腰がちょうど元の高さに戻るので、歩いても中腰にならない
    legLength = Math.min(legTop.y - ankle.y, thighLen + shinLen - 0.001);
    stride = Math.min(stride, legLength * 0.5);
    measureFootShape(ankle);
    // 足の頂点は、採寸とは別に必ず覚える（採寸は条件に合う点が少ないと途中で戻る）
    collectFootVertices();
  }

  /**
   * 足（靴）の形を測る：左足の足首より下の頂点を、足首から見た位置（高さ dy・前後 dz。モデルの前が +z）として残す。
   * ヒールのある靴は、かかとが足首より後ろへ長く、下へ深い。足首を回して歩く（かかとを上げる・つま先を上げる）と、
   * かかとやつま先が地面の下へ入る。前は前のモデル（ヒールなし）で測った値を全員に使っていて、歩くと沈んでいた
   */
  function measureFootShape(ankleWorld) {
    const pts = [];
    const p = new THREE.Vector3();
    const toLocal = new THREE.Matrix4().copy(group.matrixWorld).invert();
    // 足首も、頂点と同じく体（group）から見た位置にして比べる。部屋の中の位置のまま比べていたので、女の子が部屋の
    // 原点以外に立っていると頂点が 1 つも拾えず、足の形が測れていなかった（歩くとヒールのつま先が 3cm もぐっていた）
    const ankle = ankleWorld.clone().applyMatrix4(toLocal);
    vrm.scene.traverse((m) => {
      if (!m.isSkinnedMesh) return;
      const pos = m.geometry.attributes.position;
      const step = Math.max(1, Math.floor(pos.count / 40000));
      for (let i = 0; i < pos.count; i += step) {
        m.getVertexPosition(i, p);
        p.applyMatrix4(m.matrixWorld).applyMatrix4(toLocal);
        // 左足（+x の側）の、足首より下で、足首から 25cm 以内
        if (p.x < 0.02 || p.y > ankle.y + 0.01) continue;
        const dy = p.y - ankle.y;
        const dz = p.z - ankle.z;
        if (Math.hypot(p.x - ankle.x, dz) > 0.25) continue;
        pts.push(dy, dz);
      }
    });
    if (pts.length < 20) return;
    // 多すぎると毎フレームの計算が重いので、間引く（最大 300 点）
    const keep = Math.max(1, Math.floor(pts.length / 2 / 300));
    footShape = new Float32Array(Math.ceil(pts.length / 2 / keep) * 2);
    let k = 0;
    for (let i = 0; i < pts.length; i += 2 * keep) { footShape[k++] = pts[i]; footShape[k++] = pts[i + 1]; }
    footShape = footShape.subarray(0, k);
    footRestLow = footLowest(0);
    // 座ったときの足の裏の見積もり（soleY）も、測った深さを使う
    footSoleDepth = -footRestLow;
  }

  /**
   * 両足（靴）の頂点を、足ごとに 300 個ほど選んで覚える（足首・つま先の骨に重みがいちばん大きい頂点）。
   * 毎フレーム、この頂点の実際の位置から足のいちばん低い所を測り、地面より下なら体を持ち上げる（keepFeetAboveGround）
   */
  /** メッシュごとの { m, bones（使う骨の番号）, pos, slot（bones の何番目か）, weight } */
  let footSets = [];
  function collectFootVertices() {
    footSets = [];
    const want = new Set(['leftFoot', 'rightFoot', 'leftToes', 'rightToes'].map((n) => vrm.humanoid?.getRawBoneNode(n)).filter(Boolean));
    vrm.scene.traverse((m) => {
      if (!m.isSkinnedMesh || !m.skeleton) return;
      const idx = m.geometry.attributes.skinIndex;
      const wt = m.geometry.attributes.skinWeight;
      if (!idx || !wt) return;
      const picked = [];
      for (let i = 0; i < idx.count; i++) {
        let best = 0;
        let bi = -1;
        for (let k = 0; k < 4; k++) { const w = wt.getComponent(i, k); if (w > best) { best = w; bi = idx.getComponent(i, k); } }
        if (bi >= 0 && want.has(m.skeleton.bones[bi])) picked.push(i);
      }
      const step = Math.max(1, Math.floor(picked.length / 600));
      const mine = [];
      for (let i = 0; i < picked.length; i += step) mine.push(picked[i]);
      if (!mine.length) return;
      const set = { m, bones: [], pos: new Float32Array(mine.length * 3), slot: new Uint16Array(mine.length * 4), weight: new Float32Array(mine.length * 4), rows: null };
      mine.forEach((i, n) => {
        _footP.fromBufferAttribute(m.geometry.attributes.position, i).applyMatrix4(m.bindMatrix).toArray(set.pos, n * 3);
        for (let k = 0; k < 4; k++) {
          const w = wt.getComponent(i, k);
          if (!w) continue;
          const b = idx.getComponent(i, k);
          let s = set.bones.indexOf(b);
          if (s < 0) s = set.bones.push(b) - 1;
          set.slot[n * 4 + k] = s;
          set.weight[n * 4 + k] = w;
        }
      });
      set.rows = new Float32Array(set.bones.length * 4);
      footSets.push(set);
    });
  }
  const _footM = new THREE.Matrix4();
  const _footN = new THREE.Matrix4();
  /**
   * 足の頂点の、いちばん低い高さ（ワールド）。getVertexPosition と同じ計算を、高さだけ・骨ごとにまとめて行う
   * （1 点ずつ getVertexPosition を呼ぶと、毎コマの計算の 1 割近くを使っていた）
   */
  function lowestFoot() {
    let lo = Infinity;
    for (const { m, bones: used, pos, slot, weight, rows } of footSets) {
      _footN.multiplyMatrices(m.matrixWorld, m.bindMatrixInverse);
      used.forEach((b, s) => {
        const e = _footM.multiplyMatrices(_footN, m.skeleton.bones[b].matrixWorld).multiply(m.skeleton.boneInverses[b]).elements;
        rows[s * 4] = e[1]; rows[s * 4 + 1] = e[5]; rows[s * 4 + 2] = e[9]; rows[s * 4 + 3] = e[13];
      });
      for (let n = 0, count = pos.length / 3; n < count; n++) {
        let y = 0;
        for (let k = n * 4; k < n * 4 + 4; k++) {
          const w = weight[k];
          if (!w) continue;
          const r = slot[k] * 4;
          y += w * (rows[r] * pos[n * 3] + rows[r + 1] * pos[n * 3 + 1] + rows[r + 2] * pos[n * 3 + 2] + rows[r + 3]);
        }
        if (y < lo) lo = y;
      }
    }
    return lo;
  }
  const _footP = new THREE.Vector3();
  let footLift = 0;       // いま体を持ち上げている量（m）
  /**
   * 足のいちばん低い所が地面（体の根もとの高さ）より下なら、その分だけモデルを持ち上げる（ヒールのある靴で沈まないように）。
   * 持ち上げは、要るときはすぐ上げ、要らなくなったら 1 コマで戻さずにゆっくり下ろす（一気に戻すと体がストンと落ちて見える）
   */
  function keepFeetAboveGround(dt) {
    if (!footSets.length) return;
    vrm.scene.position.y = 0;
    // 座っている・泳いでいる・乗り物で体を任されているあいだは、足が床の上にあるとは限らないので、しない
    if (sitAmount > 0.2 || swimAmount > 0.05 || kartSeat > 0) { footLift = 0; return; }
    group.updateMatrixWorld(true);
    const lo = lowestFoot();
    const sink = group.position.y - lo;
    const want = sink > 0.002 ? Math.min(sink, 0.08) : 0;
    footLift = want >= footLift ? want : Math.max(want, footLift - 0.06 * dt);
    if (footLift > 0.0005) {
      vrm.scene.position.y = footLift;
      vrm.scene.updateMatrixWorld(true);
    }
  }
  /** 足を角度 g（rotation.x。+ でつま先が下がる）だけ回したときの、足首から見たいちばん低い所 */
  function footLowest(g) {
    const c = Math.cos(g);
    const s = Math.sin(g);
    let lo = 0;
    for (let i = 0; i < footShape.length; i += 2) {
      const y = footShape[i] * c - footShape[i + 1] * s;
      if (y < lo) lo = y;
    }
    return lo;
  }


  /** 腿の長さ（腰から膝まで）を実体のボーンから測る */
  function measureThigh(model) {
    const humanoid = model.humanoid;
    const hips = humanoid?.getRawBoneNode('hips');
    const knee = humanoid?.getRawBoneNode('leftLowerLeg');
    if (!hips || !knee) return 0.35;
    model.scene.updateMatrixWorld(true);
    return hips.getWorldPosition(new THREE.Vector3())
      .distanceTo(knee.getWorldPosition(new THREE.Vector3()));
  }

  /**
   * 目玉の動きを、見る相手の角度に合わせる。モデルの設定は「90° 横で 8〜10° だけ動く」で、相手が 30° 横にいても
   * 目玉は 3° しか動かず、ほとんど目が合わなかった。同じ範囲（8〜10°）の中で、角度のとおりに動かす（目だけで見られるよう、範囲は EYE_RANGE まで広げる）。残りは首が向く。
   * 目の位置（offsetFromHeadBone）も、モデルによって頭の骨より下になっていたので、目の骨から取り直す
   */
  /** まばたきの形を逆へ少し動かして、目をいつもより開く（マスクの中では目もとだけが見え、半分閉じた目は眠そう・不機嫌に見える）。vrm.update のあとに呼ぶ */
  function openEyes(k) {
    const shut = vrm.expressionManager?.getExpression('blink');
    if (!shut) return;
    for (const bind of shut.binds ?? []) for (const mesh of bind.primitives ?? []) {
      const now = mesh.morphTargetInfluences[bind.index];
      if (now < 0.3) mesh.morphTargetInfluences[bind.index] = now - k * (1 - now / 0.3);
    }
  }
  let eyeUp = null;      // 目玉が上を向く量（three-vrm の範囲。潜っているあいだは減らす）
  function calibrateEyes(model) {
    const lookAt = model.lookAt;
    if (!lookAt?.applier) return;
    let range = EYE_RANGE;
    model.scene.traverse((o) => { if ([o.material].flat().some((m) => m?.isMToonMaterial)) range = EYE_RANGE_ANIME; });
    for (const name of ['rangeMapHorizontalInner', 'rangeMapHorizontalOuter', 'rangeMapVerticalDown', 'rangeMapVerticalUp']) {
      const map = lookAt.applier[name];
      if (map && lookAt.applier.constructor.type === 'bone') {
        // three-vrm は、下向き（pitch が正）のとき VerticalUp のほうを使う
        map.inputMaxValue = map.outputScale = /Horizontal/.test(name) ? range.horizontal : name === 'rangeMapVerticalUp' ? range.down : range.up;
      }
    }
    eyeUp = lookAt.applier.rangeMapVerticalDown ? { map: lookAt.applier.rangeMapVerticalDown, was: lookAt.applier.rangeMapVerticalDown.outputScale } : null;
    const [head, left, right] = ['head', 'leftEye', 'rightEye'].map((n) => model.humanoid?.getNormalizedBoneNode(n));
    if (!head || !left || !right) return;
    eyeMid.addVectors(left.position, right.position).multiplyScalar(0.5);
    // lookAt が使うのは実体の頭の骨。ドレス・ブラウスの子は、その骨の元の向きが傾いているので、実体の骨から見た位置に直す
    // （正規化した骨の値のまま渡すと、目の高さが数 cm ずれて、視線がいつも 1〜2° 上へそれていた）
    const [rawHead, rawLeft, rawRight] = ['head', 'leftEye', 'rightEye'].map((n) => model.humanoid.getRawBoneNode(n));
    model.scene.updateMatrixWorld(true);
    rawLeft.getWorldPosition(lookAt.offsetFromHeadBone).add(rawRight.getWorldPosition(_eyeAt)).multiplyScalar(0.5);
    rawHead.worldToLocal(lookAt.offsetFromHeadBone);
  }
  const eyeMid = new THREE.Vector3(0, 0.06, 0);   // 両目の真ん中（正規化した頭の骨から）
  const _eyeAt = new THREE.Vector3();
  /**
   * 黒目の描かれた位置の癖（度）。目の骨が正面を向いていても黒目が上に寄っている子は、下の白目が見えて、
   * 相手の頭の上を見ているように見える。そのぶん視線を下げる
   */
  const eyeDrop = Math.tan(THREE.MathUtils.degToRad(/girl-blouse[.-]/.test(url ?? '') ? 7 : /girl-dress[.-]/.test(url ?? '') ? 3 : 0));

  const posture = postureStrength(url);
  // 潜っているときの目もと。open：いつもより目を開く量（マイナスは閉じる）、down：視線を下げる量、sad：まゆをやわらげる量。
  // 白ワンピースの子はもともと目が大きく、開くと黒目のまわりに白目が出て見開いた目になるので、陸と同じにする
  const swimEyes = /girl-onepiece2[.-]/.test(url ?? '') ? { open: 0, down: -0.03, sad: 0.05 } : { open: 0.2, down: 0.07, sad: /girl-blouse[.-]/.test(url ?? '') ? 0.05 : 0.2 };
  const napTogether = /girl-\w+[.-]/.test(url ?? '');
  let neckRaise = 0;      // 首を起こす角度（モデルごと。cacheBones で測る）
  /** 使うボーンを引いておく。正規化ボーンに角度を入れると vrm.update() が実体に流す */
  function cacheBones(humanoid) {
    if (!humanoid) return;
    const names = [
      ...POSE_BONES, 'hips', 'spine', 'chest', 'upperChest', 'neck', 'head',
      'leftUpperLeg', 'rightUpperLeg', 'leftLowerLeg', 'rightLowerLeg', 'leftFoot', 'rightFoot',
      'leftUpperArm', 'rightUpperArm', 'leftLowerArm', 'rightLowerArm', 'leftHand', 'rightHand', 'leftShoulder', 'rightShoulder',
    ];
    for (const name of new Set(names)) {
      const node = humanoid.getNormalizedBoneNode(name);
      if (node) bones[name] = node;
    }
    if (!bones.chest) bones.chest = bones.upperChest;
    // 首の骨の前への傾き（休止姿勢）。モデルごとに違うので測っておき、applyPosture で起こす
    const tilt = bones.neck && bones.head ? Math.atan2(bones.head.position.z, bones.head.position.y) : 0;
    neckRaise = Math.max(0, Math.min(POSTURE.maxNeck, tilt - POSTURE.neckTilt));
  }

  /** 指のボーンを引いておく。姿勢は毎フレーム applyFingers が入れる */
  const fingerNodes = [];
  const thumbRoots = { left: null, right: null };
  /** 膝の上の指の曲げ具合（人差し指〜小指）と、親指を持ち上げる角度（5 番目）。clothLift が、布に触れる所を測って want を決める */
  const lapCurl = Object.fromEntries(['left', 'right'].map((side) => [side, { soft: 0, now: [0.1, 0.1, 0.1, 0.1, 0.1], want: [0.1, 0.1, 0.1, 0.1, 0.1], tries: [0, 0, 0, 0, 0], off: [0, 0, 0, 0, 0] }]));
  const lapSoft = { left: 0, right: 0 };        // 膝の上に平らに置いているあいだ 1
  const GRIP_BONES = ['Hand', ...LAP_FINGER_NAMES.flatMap((name) => ['Proximal', 'Intermediate', 'Distal'].map((joint) => name + joint)), 'ThumbMetacarpal', 'ThumbProximal', 'ThumbDistal'];
  /** 読み込んだときの手の骨の向き（正規化ボーンから見たもの）。指の骨がはじめから曲がっている子がいて、皮膚だけからは分からない */
  const handRest = new Map();
  function rememberHandRest(humanoid) {
    const root = humanoid.normalizedHumanBonesRoot;
    root.updateWorldMatrix(true, true);
    for (const side of ['left', 'right']) {
      for (const name of GRIP_BONES) {
        const raw = humanoid.getRawBoneNode(side + name);
        const node = humanoid.getNormalizedBoneNode(side + name);
        if (raw && node) handRest.set(side + name, node.getWorldQuaternion(new THREE.Quaternion()).invert().multiply(raw.getWorldQuaternion(new THREE.Quaternion())));
      }
    }
  }
  function curlFingers(humanoid) {
    if (!humanoid) return;
    rememberHandRest(humanoid);
    for (const side of ['left', 'right']) {
      const sign = side === 'left' ? -1 : 1;
      for (const [finger, curls] of Object.entries(FINGER_CURL)) {
        ['Proximal', 'Intermediate', 'Distal'].forEach((joint, i) => {
          const node = humanoid.getNormalizedBoneNode(`${side}${finger}${joint}`);
          if (node) fingerNodes.push({ node, side, joint: i, finger: LAP_FINGER_NAMES.indexOf(finger), axis: 'z', angle: sign * curls[i], grip: sign * FINGER_GRIP[finger][i] });
        });
      }
      // 親指は人差し指の脇へ寄せて、先を少し曲げる
      thumbRoots[side] = humanoid.getNormalizedBoneNode(`${side}ThumbMetacarpal`);
      const thumb = humanoid.getNormalizedBoneNode(`${side}ThumbProximal`);
      if (thumb) fingerNodes.push({ node: thumb, side, finger: 4, axis: 'y', angle: sign * -0.45, grip: sign * -0.75 });
      const thumbTip = humanoid.getNormalizedBoneNode(`${side}ThumbDistal`);
      if (thumbTip) fingerNodes.push({ node: thumbTip, side, axis: 'y', angle: sign * -0.35, grip: sign * -0.6 });
    }
    applyFingers(0);
  }

  /**
   * 棒の握り方を、その子の手の皮膚から決める。手の皮膚の点を骨ごとの重みつきで覚えておき（gripSkin）、
   * 指の角度を変えたときに皮膚が棒へ入るかどうかを、手の中だけで計算する（描いている姿勢には触らない）。
   * 指の長さ・肉の厚み・もとの曲がりは子によって違うので、決めた角度では、太い棒の横に指が浮いたり、めり込んだりした。
   *
   * 座標は左手の向き（指が +X、手のひらが -Y、親指が +Z）。右手は X を裏返して同じ計算をする
   */
  const GRIP = {
    ahead: -0.034,       // 棒の中心を、指の付け根の線より指先の側へ出す長さ。細い棒は手のひらの中ほどへ引くと、指が深く巻けて、親指も向こう側まで届く
    wide: 1.12,          // 棒が太いほど、指先の側へ戻す割合（引いたままだと、太い棒に人差し指が回らない）
    gap: 0.0004,         // 皮膚と棒のすきま
    press: 0.001,        // 手のひらの肉は、このくらい棒に押されてへこむ
    crease: 0.0015,      // 関節の内側のしわは、このくらいまで棒に押されてよい
    palm: 0.008,         // 指先を手のひらへ近づけてよい所（手の骨からの深さ）
    limit: 1.75,         // 第 2 関節の曲げの限り
    follow: 0.65,        // 先の関節は、第 2 関節のこの割合だけ曲がる
    step: 0.15,          // 傾きの刻み
    steep: 0.9,          // 傾きの限り
    spare: 0.25,         // 前腕と棒の傾きのうち、手首を曲げて受けるぶん
  };
  const gripSkins = { left: undefined, right: undefined };
  /** 手の皮膚の点：{ part：いちばん強く付いている骨（GRIP_BONES の番号）, sure：その重み, on：[[骨, 重み, 骨から見た位置], …] } */
  function gripSkin(side) {
    if (gripSkins[side] !== undefined) return gripSkins[side];
    const raw = GRIP_BONES.map((name) => vrm.humanoid.getRawBoneNode(side + name));
    const nodes = GRIP_BONES.map((name) => vrm.humanoid.getNormalizedBoneNode(side + name));
    if (raw.includes(null) || nodes.includes(null)) return (gripSkins[side] = null);
    const mirror = side === 'left' ? 1 : -1;
    const owner = new Map();
    raw[0].traverse((o) => {
      let b = o;
      while (!raw.includes(b)) b = b.parent;
      owner.set(o, raw.indexOf(b));
    });
    const skin = { at: nodes.map((n) => n.position.clone().setX(n.position.x * mirror)), points: [] };
    vrm.scene.traverse((m) => {
      if (!m.isSkinnedMesh || !m.geometry.attributes.skinIndex) return;
      const { position, skinIndex, skinWeight } = m.geometry.attributes;
      const { bones: list, boneInverses } = m.skeleton;
      const of = list.map((b) => owner.get(b) ?? -1);
      if (!of.includes(0)) return;
      const rest = raw.map((b) => boneInverses[list.indexOf(b)] ?? null);
      for (let i = 0; i < position.count; i++) {
        const weight = new Map();
        let all = 0;
        for (let k = 0; k < 4; k++) {
          const b = of[skinIndex.getComponent(i, k)];
          const w = skinWeight.getComponent(i, k);
          if (w <= 0 || b < 0 || !rest[b]) continue;
          all += w;
          weight.set(b, (weight.get(b) ?? 0) + w);
        }
        if (all < 0.9) continue;
        const v = new THREE.Vector3().fromBufferAttribute(position, i).applyMatrix4(m.bindMatrix);
        const on = [...weight].map(([b, w]) => {
          const p = v.clone().applyMatrix4(rest[b]).applyQuaternion(handRest.get(side + GRIP_BONES[b]));
          return [b, w / all, p.setX(p.x * mirror)];
        }).sort((p, q) => q[1] - p[1]);
        skin.points.push({ part: on[0][0], sure: on[0][1], on });
      }
    });
    return (gripSkins[side] = skin.points.length ? skin : null);
  }

  const grips = new Map();
  /** side の手で、半径 thick の棒を握る形。lean：ふだんより棒を手のひらの中で斜めに通す量。rim：輪（ハンドル）の半径。0 ならまっすぐ */
  function gripOf(side, thick, lean = 0, rim = 0) {
    const key = `${side}:${thick}:${lean.toFixed(2)}:${rim}`;
    if (!grips.has(key)) grips.set(key, shapeGrip(side, thick, lean, rim));
    return grips.get(key);
  }
  const _gcP = new THREE.Vector3();
  const _gcQ = new THREE.Vector3();
  const _gcE = new THREE.Euler();
  function shapeGrip(side, thick, lean, rim) {
    const skin = gripSkin(side);
    if (!skin) return null;
    const { at, points } = skin;
    const roots = [1, 4, 7, 10].map((b) => at[b]);
    const slant = clamp(clamp(Math.atan2(roots[0].x - roots[3].x, roots[0].z - roots[3].z), -0.1, 0.45) + lean, -0.3, GRIP.steep);
    const along = new THREE.Vector3(Math.cos(slant), 0, -Math.sin(slant));       // 棒に直角な、指先のほう
    const bar = new THREE.Vector3(Math.sin(slant), 0, Math.cos(slant));           // 棒の向き（親指の側）
    const mean = (d) => roots.reduce((sum, p) => sum + p.dot(d), 0) / 4;
    const hole = { along: mean(along) + GRIP.ahead + Math.min(thick, 0.026) * GRIP.wide, palm: 0, up: mean(bar) };

    // 手の骨の、いまの位置と向き
    const place = at.map((p) => ({ p: p.clone(), q: new THREE.Quaternion() }));
    const pose = (b, parent, x, y, z) => {
      place[b].p.copy(at[b]).applyQuaternion(place[parent].q).add(place[parent].p);
      place[b].q.copy(place[parent].q).multiply(_gS.setFromEuler(_gcE.set(x, y, z)));
    };
    place[0].p.set(0, 0, 0);
    const poseFinger = (f, bends) => bends.forEach((a, j) => pose(1 + f * 3 + j, j ? f * 3 + j : 0, 0, 0, -a));
    const poseThumb = (a) => { pose(13, 0, a[0], a[1], 0); pose(14, 13, a[2], a[3], 0); pose(15, 14, 0, a[4], 0); };
    const skinAt = (v) => {
      _gcP.set(0, 0, 0);
      for (const [b, w, p] of v.on) _gcP.addScaledVector(_gcQ.copy(p).applyQuaternion(place[b].q).add(place[b].p), w);
      return _gcP;
    };
    // 輪は、握った所から離れるほど、手のひらの向く側（輪の中心）へ曲がっていく
    const sag = (p) => (rim ? (p.dot(bar) - hole.up) ** 2 / (2 * rim) : 0);
    const gapOf = (p) => Math.hypot(p.dot(along) - hole.along, -p.y - hole.palm - sag(p)) - thick;

    // 手のひら：手のひらと指の付け根の肉が棒に触れる所まで、棒を近づける
    const fingers = [0, 1, 2, 3].map((f) => {
      poseFinger(f, [0.35, 0.5, 0.3]);
      return points.filter((v) => v.part > f * 3 && v.part <= f * 3 + 3).map((v) => ({ v, part: v.part - f * 3 - 1, base: v.part === f * 3 + 1 && v.on.some(([b, w]) => b === 0 && w > 0.08) }));
    });
    poseThumb([0.2, 0, 0, 0, 0]);
    const pad = [...points.filter((q) => q.part === 0), ...fingers.flat().filter((q) => q.base).map((q) => q.v)];
    const seat = () => { hole.palm = 0; for (const v of pad) {
      const p = skinAt(v);
      const u = p.dot(along) - hole.along;
      if (Math.abs(u) < thick && Math.abs(p.dot(bar) - hole.up) < 0.06) hole.palm = Math.max(hole.palm, -p.y + Math.sqrt(thick * thick - u * u) + GRIP.gap - sag(p) - (v.part ? GRIP.press : 0));
    } };
    seat();

    // 4 本の指：第 2 関節と先の関節はいっしょに曲がる（先は GRIP.follow の割合）。付け根の角度ごとに、棒に触れるまで丸めて、
    // 指ぜんたいがいちばん棒に沿うものを選ぶ。関節を 1 つずつ曲げると、先の関節だけが折れた、人にはできない形になった
    const close = () => fingers.map((list, f) => {
      // 指の骨がはじめから曲がっているぶん（lie）は差し引く
      const droop = [1, 2].map((j) => Math.atan2(-at[1 + f * 3 + j].y, at[1 + f * 3 + j].x));
      const lie = [droop[0], droop[1] - droop[0], 0];
      const mine = list.filter((q) => !q.base);
      const bendTo = (root, curl) => { const b = [root - lie[0], curl - lie[1], curl * GRIP.follow - lie[2]]; poseFinger(f, b); return b; };
      const gaps = [1, 1, 1];
      const clear = (root, curl) => {
        bendTo(root, curl);
        gaps.fill(1);
        for (const { v, part } of mine) {
          const p = skinAt(v);
          const gap = gapOf(p);
          if (gap < (v.sure < 0.75 ? -GRIP.crease : GRIP.gap * 0.5) || (part && -p.y < GRIP.palm && curl > 0.6)) return false;
          gaps[part] = Math.min(gaps[part], gap);
        }
        return true;
      };
      let best = Infinity;
      let pick = [0, 0.15];
      for (let root = -0.3; root < 1.5; root += 0.11) {
        let curl = null;
        for (let c = 0.15; c < GRIP.limit && clear(root, c); c += 0.12) curl = c;
        if (curl === null) continue;
        for (let d = 0.06; d > 0.012; d /= 2) if (clear(root, curl + d)) curl += d;
        clear(root, curl);
        const score = gaps[0] * 0.6 + gaps[1] + gaps[2] * 1.2 + 0.004 * (root - 0.6) ** 2 + 0.025 * Math.max(0, 0.5 - curl);      // 棒にそって伸びきった指にしない
        if (score < best) { best = score; pick = [root, curl]; }
      }
      return bendTo(...pick);
    });
    // 付け根の肉は、指を曲げるとふくらむ。曲げた形で手のひらの位置を決め直して、もう一度曲げる
    close();
    seat();
    const wrap = close();

    // 親指：人差し指の上側を通って、棒の向こう側へ先を回す。角度は、少しずつ変えながら良くなるほうへ
    const all = points.filter((v) => v.part >= 13);
    const some = all.filter((_, i) => i % Math.ceil(all.length / 160) === 0);
    const indexTop = points.filter((v) => v.part === 1 || v.part === 2).reduce((most, v) => Math.max(most, skinAt(v).dot(bar)), -1);
    const tip = new THREE.Vector3();
    const cost = (a) => {
      poseThumb(a);
      let inside = 0;
      let near = 1;
      let over = 0;
      for (const v of some) {
        const p = skinAt(v);
        const gap = gapOf(p);
        inside = Math.max(inside, GRIP.gap - gap);
        if (v.part === 15) near = Math.min(near, gap);
        if (v.part >= 14 && -p.y > hole.palm - thick) over = Math.max(over, indexTop - p.dot(bar));
      }
      // 先が、棒をはさんで手のひらと向かい合う所（far）まで回り込んで、腹で押さえる
      tip.copy(at[15]).setLength(0.022).applyQuaternion(place[15].q).add(place[15].p);
      const far = Math.max(0, hole.palm + sag(tip) + thick * 0.75 + tip.y);
      const across = Math.max(0, hole.along - thick * 0.1 - tip.dot(along));
      return inside * 25 + Math.max(0, near) * 2 + over * 2 + far * 1.1 + across * 0.5 + Math.max(0, hole.up + 0.008 - tip.dot(bar)) * 2
        + (a[0] * a[0] * 0.4 + a[1] * a[1] + (a[2] * a[2] + (a[3] - 0.45) ** 2 + (a[4] - 0.55) ** 2) * 0.8) * 0.012;
    };
    const LOW = [-0.5, -0.5, -0.35, 0.1, 0.15];
    const HIGH = [0.5, 0.5, 0.75, 1.15, 1.15];
    // 範囲の中をまんべんなく試して（いつも同じ並び）、良かった所のまわりを、幅をせばめながら詰める
    let seed = 1;
    const random = () => { seed = (seed * 16807) % 2147483647; return seed / 2147483647; };
    let best = Infinity;
    let thumb = null;
    let span = 1;
    for (let n = 0; n < 420; n++) {
      const a = LOW.map((low, k) => (n < 200 ? low + (HIGH[k] - low) * random() : clamp(thumb[k] + span * (random() - 0.5), low, HIGH[k])));
      const c = cost(a);
      if (c < best) { best = c; thumb = a; } else if (n >= 200) span = Math.max(0.03, span * 0.985);
    }
    return { slant: slant * (side === 'left' ? 1 : -1), hole, wrap, thumb };
  }

  /**
   * いま握っている形（gripOf の結果へ、なめらかに寄せる）。lean：ふだんの握りより、棒を手のひらの中で斜めに通す量。
   * 前腕と棒の角度が直角でないときは、こぶしを棒に対して傾ける代わりに、棒を斜めに通す（傾けると、棒が手を突き抜けた）
   */
  const holding = { left: { on: false, lean: 0, want: 0 }, right: { on: false, lean: 0, want: 0 } };
  function easeGrip(side, dt) {
    const hand = hands[side];
    const now = holding[side];
    if (!hands.active || !hand.axis) { now.on = false; return null; }
    if (hand.lean !== null) now.lean = hand.lean;
    else if (!now.on) now.lean = now.want = 0;
    else if (Math.abs(now.want - now.lean) > GRIP.step * 0.7) now.lean = Math.round(now.want / GRIP.step) * GRIP.step;
    const to = gripOf(side, hand.thick, now.lean, hand.rim);
    if (!to) { now.on = false; return null; }
    const k = now.on ? Math.min(1, dt * 14) : 1;
    if (!now.on) Object.assign(now, { hole: { along: 0, palm: 0, up: 0 }, slant: 0, wrap: to.wrap.map(() => [0, 0, 0]), thumb: [0, 0, 0, 0, 0] });
    now.on = true;
    for (const key of ['along', 'palm', 'up']) now.hole[key] += (to.hole[key] - now.hole[key]) * k;
    now.slant += (to.slant - now.slant) * k;
    now.wrap.forEach((list, f) => list.forEach((v, i) => { list[i] = v + (to.wrap[f][i] - v) * k; }));
    now.thumb.forEach((v, i) => { now.thumb[i] = v + (to.thumb[i] - v) * k; });
    return now;
  }
  /**
   * 指を入れる。open が 1 に近いほど開く。ボールを受けようと手を伸ばすときだけ
   * 開き、ふだんは軽く握っておく。
   */
  function applyFingers(dt) {
    const splayOf = (f) => {
      if (f.splay === undefined) {
        const turn = (name) => { const p = vrm.humanoid.getNormalizedBoneNode(`${f.side}${name}Intermediate`)?.position; return p ? (f.side === 'left' ? Math.atan2(-p.z, p.x) : Math.atan2(p.z, -p.x)) : 0; };
        f.splay = turn(LAP_FINGER_NAMES[f.finger]) - turn('Middle');      // 休止姿勢での、中指との開き
      }
      return f.splay;
    };
    const held = { left: null, right: null };
    for (const side of ['left', 'right']) held[side] = easeGrip(side, dt);
    handOpen += (handOpenWant - handOpen) * Math.min(1, dt * 8);
    grip += (gripWant - grip) * Math.min(1, dt * 10);
    for (const side of ['left', 'right']) {
      const want = gripSide[side] ?? grip;
      gripSideNow[side] += (want - gripSideNow[side]) * Math.min(1, dt * 10);
    }
    const k = 1 - handOpen * 0.7;
    for (const side of ['left', 'right']) lapSoft[side] += ((onLap(side) ? 1 : 0) - lapSoft[side]) * Math.min(1, dt * 8);
    for (const side of ['left', 'right']) edgeSoft[side] += ((edgeOf(side) && sitAmount > 0.5 ? 1 : 0) - edgeSoft[side]) * Math.min(1, dt * 4);
    for (const side of ['left', 'right']) {
      const c = lapCurl[side];
      c.soft += ((onLap(side) && !(hands.active && hands[side].aside) ? 1 : 0) - c.soft) * Math.min(1, dt * 5);
      for (let i = 0; i < 5; i++) c.now[i] += (c.want[i] - c.now[i]) * Math.min(1, dt * 5);
    }
    for (const side of ['left', 'right']) {
      const root = thumbRoots[side];
      const g = held[side] ? gripSide[side] === null ? grip : gripSideNow[side] : 0;
      root?.rotation.set((held[side]?.thumb[0] ?? 0) * g, (held[side]?.thumb[1] ?? 0) * (side === 'left' ? g : -g), 0);
    }
    for (const f of fingerNodes) {
      const g = gripSide[f.side] === null ? grip : gripSideNow[f.side];
      // 開いた平手（open）：指をほとんど伸ばす（台に置くブリッジの手）
      // 振る手も開く
      const flat = Math.max(hands[f.side]?.flat && hands.active ? 0.85 * (1 - edgeSoft[f.side]) : 0, f.side === 'right' ? waveAmount * 0.8 : 0);
      f.node.rotation.set(0, 0, 0);
      f.node.rotation[f.axis] = ((f.angle + (f.grip - f.angle) * g * (1 - lapSoft[f.side])) * (1 - lapSoft[f.side] * (1 - (hands.active && hands[f.side].aside ? EDGE_FINGER_CURL * edgeSoft[f.side] : LAP_FINGER_CURL)))) * k * (1 - flat) * (1 - 0.45 * swimAmount);      // 泳ぐときは指を軽く伸ばす
      if (held[f.side]) {
        const sign = f.side === 'left' ? 1 : -1;
        const { wrap, thumb } = held[f.side];
        const turn = f.node.rotation;
        if (f.joint !== undefined) turn.z += (-sign * wrap[f.finger][f.joint] - turn.z) * g;
        else if (f.finger === 4) { turn.x = thumb[2] * g; turn.y += (sign * thumb[3] - turn.y) * g; }
        else turn.y += (sign * thumb[4] - turn.y) * g;
      }
      // 泳ぐときは、開いた指を中指の向きへそろえる
      if (swimAmount > 0.01 && f.joint === 0) f.node.rotation.y -= splayOf(f) * swimAmount;
      const lap = lapCurl[f.side];
      if (f.finger === 4) f.node.rotation.x -= lap.now[4] * lap.soft;
      else if (f.finger >= 0 && lap.soft > 0.001) f.node.rotation[f.axis] += (f.angle * lap.now[f.finger] - f.node.rotation[f.axis]) * lap.soft;
    }
  }

  // ------------------------------------------------------------------------
  // ふるまい（どこへ行くか）
  // ------------------------------------------------------------------------

  /** 次の目的地を決める。節点に着くたびに呼ばれる */
  function decide() {
    if (queue.length > 0) {
      goal = queue.shift();
      state = 'walk';
      return;
    }
    // ソファが空いていて、前に座ってからしばらく経っていたら座りにいく。
    // ?sit=off で座らせないようにもできる（座り姿勢はスカートの裾が
    // 腿に乗り上げてしまうモデルがあるため、切れるようにしてある）
    if (sit && clock > nextSitAt && Math.random() < 0.6) {
      // 座り方を選ぶ。ふつう 5 割、背もたれに預けて足を伸ばす 3 割、横になって眠る 2 割。
      // 眠るときは右半身を下にして頭をソファの -X 側へ倒すので、+X 側のクッションに座る
      const r = Math.random();
      const style = r < 0.5 ? 'upright' : r < 0.8 ? 'lounge' : 'nap';
      const seat = style === 'nap' ? napSeat() : SEATS[Math.floor(Math.random() * SEATS.length)];
      planSit(seat, style);
      return;
    }
    // 4 割は立ち止まって少し休む
    if (Math.random() < 0.4) {
      state = 'idle';
      stateUntil = clock + 2.5 + Math.random() * 4.5;
      idleFace = pickIdleFace();
      return;
    }
    walkToNextNode();
  }

  /** 立ち止まったときに体を向ける先。壁を向いたままにせず、部屋の中か、近くにいる相手のほうへ */
  let idleFace = null;
  function pickIdleFace() {
    let to = ROOM_CENTER;
    if (camera && Math.random() < 0.2) {
      camera.getWorldPosition(_gazeAt);
      if (Math.hypot(_gazeAt.x - group.position.x, _gazeAt.z - group.position.z) < 5) to = { x: _gazeAt.x, y: _gazeAt.z };
    }
    const face = Math.atan2(to.x - group.position.x, to.y - group.position.z);
    return Math.abs(angleDelta(face, yaw)) > 0.35 ? face : null;
  }

  function walkToNextNode() {
    if (Math.random() < 0.15) direction = -direction; // たまに引き返す
    nodeIndex = (nodeIndex + direction + ROUTE.length) % ROUTE.length;
    goal = { point: ROUTE[nodeIndex], corner: true };
    state = 'walk';
  }

  /** 席までの経路を積む。閉ループなので近いほうの回りで辿る */
  function planSit(seat, style = 'upright') {
    seat = { ...seat, style };
    const size = ROUTE.length;
    const forward = (seat.via - nodeIndex + size) % size;
    const backward = (nodeIndex - seat.via + size) % size;
    const step = forward <= backward ? 1 : -1;
    const count = Math.min(forward, backward);
    for (let i = 0; i < count; i++) {
      nodeIndex = (nodeIndex + step + size) % size;
      queue.push({ point: ROUTE[nodeIndex] });
    }
    direction = step;
    queue.push({ point: seat.approach, seat });
    goal = queue.shift();
    state = 'walk';
  }

  // ------------------------------------------------------------------------
  // 移動
  // ------------------------------------------------------------------------

  /** 目標に向かって 1 フレームぶん歩く。着いたら true */
  function stepTowards(target, dt, speed = CHARACTER.speed) {
    // 速く歩くときは歩幅を広げる。歩幅そのままで速度だけ上げると、足が
    // 小刻みにばたついて見える（人は速く歩くとき、回転数より先に歩幅を伸ばす）
    const gainWant = 1 + 0.55 * clamp01((speed - CHARACTER.speed) / 0.8);
    strideGain += (gainWant - strideGain) * Math.min(1, dt * 4);

    const dx = target.x - group.position.x;
    const dz = target.y - group.position.z;
    const distance = Math.hypot(dx, dz);
    if (distance < 0.02) return true;

    const turned = turnTowards(Math.atan2(dx, dz), dt, { inward: !driver });

    // 向きが大きくずれているあいだは前に出ない（その場で回る）
    const facing = Math.abs(angleDelta(Math.atan2(dx, dz), yaw));
    const moved = facing < 0.7 ? Math.min(speed * dt, distance) : 0;
    group.position.x += Math.sin(yaw) * moved;
    group.position.z += Math.cos(yaw) * moved;

    // 位相は「進んだ距離」だけから進める。ここに旋回ぶんを足すと、進んでいない
    // のに足が振られて立脚の足が滑る。歩きながらは常に進路を微調整しているので、
    // わずかな係数でも効いてしまう。その場で回っているときだけ足を動かす。
    advanceGait(moved > 0 ? moved : Math.abs(turned) * 0.2, dt, moved > 0 ? 1 : 0.55);
    return distance - moved < 0.02;
  }

  /** 旋回。実際に回った角度を返す */
  function turnTowards(wanted, dt, { inward = false, rate = CHARACTER.turnRate } = {}) {
    const delta = angleDelta(wanted, yaw);
    let way = Math.sign(delta);
    // 引き返すときは、壁の側ではなく部屋の内側を通って向きを変える
    if (inward && Math.abs(delta) > 2.3) {
      way = Math.sign(angleDelta(Math.atan2(ROOM_CENTER.x - group.position.x, ROOM_CENTER.y - group.position.z), yaw)) || way;
    }
    const step = way * Math.min(Math.abs(delta), rate * dt);
    yaw += step;
    group.rotation.y = yaw;
    return step;
  }

  /** 低い台（観覧車の乗り場の板など）の上では、台の高さに立つ。floorAt は world.js が渡す（丘の上の地面からの高さ） */
  let floorAt = null;
  let onFloor = false;
  function settle(dt) {
    if (!floorAt || sitAmount > 0.01 || Math.abs(group.position.y) > 0.2) { onFloor = false; return; }
    const want = floorAt(group.position.x, group.position.z);
    if (!want && !onFloor) return;
    group.position.y += clamp(want - group.position.y, -0.35 * dt, 0.35 * dt);
    onFloor = want > 0 || group.position.y > 1e-4;
  }

  /** 歩きの位相と「歩いている度合い」を進める */
  function advanceGait(distance, dt, wanted) {
    phase += (Math.PI * distance) / (stride * strideGain);
    gait += (wanted - gait) * Math.min(1, dt * 8);
    settle(dt);
  }

  // ------------------------------------------------------------------------
  // 状態機械
  // ------------------------------------------------------------------------

  function updateBehavior(dt) {
    clock += dt;

    switch (state) {
      case 'idle':
        if (idleFace !== null) {
          const turned = turnTowards(idleFace, dt, { rate: 1.7 });
          advanceGait(Math.abs(turned) * 0.2, dt, 0.5);
          if (Math.abs(angleDelta(idleFace, yaw)) < 0.05) idleFace = null;
        } else advanceGait(0, dt, 0);
        if (clock > stateUntil) decide();
        break;

      case 'walk':
        if (contact && elapsed < smileStop) {
          camera.getWorldPosition(_gazeAt);
          const want = Math.atan2(_gazeAt.x - group.position.x, _gazeAt.z - group.position.z);
          const turned = Math.abs(angleDelta(want, yaw)) > 0.3 ? turnTowards(want, dt, { rate: 1.2 }) : 0;
          advanceGait(Math.abs(turned) * 0.2, dt, turned ? 0.5 : 0);
          break;
        }
        if (stepTowards(goal.point, dt) || (goal.corner && Math.hypot(goal.point.x - group.position.x, goal.point.y - group.position.z) < CORNER)) {
          if (goal.seat) {
            seated = goal.seat;
            state = 'turn';
          } else {
            decide();
          }
        }
        break;

      // ソファに背を向ける
      case 'turn': {
        const turned = turnTowards(seated.yaw, dt);
        advanceGait(Math.abs(turned) * 0.2, dt, Math.abs(turned) > 1e-3 ? 0.5 : 0);
        if (Math.abs(angleDelta(seated.yaw, yaw)) < 0.05) {
          transition = 0;
          state = 'sitDown';
        }
        break;
      }

      // 後ろ向きに座面の縁まで下がり、腰を持ち上げて奥へ乗る
      case 'sitDown': {
        // ゆっくり座る。急に腿を上げるとスプリングボーン（スカート）が
        // 跳ね上がって裾がめくれる
        transition = Math.min(1, transition + dt / 2.6);
        const before = new THREE.Vector2(group.position.x, group.position.z);
        // 眠るときも、いったんふつうに腰かけてから横になる
        const style = seated.style === 'lounge' ? 'lounge' : 'upright';
        const target = seatPoint(style);
        const edge = sofaToWorld(seated.localX, EDGE_Z);
        const t = transition;
        if (t < 0.35) {
          const k = smoothstep(0, 1, t / 0.35);
          group.position.x = lerp(seated.approach.x, edge.x, k);
          group.position.z = lerp(seated.approach.y, edge.y, k);
          group.position.y = 0;
          sitAmount = 0.12 * k;
        } else {
          const u = (t - 0.35) / 0.65;
          // 先に腿を上げ（sitAmount）、腰を浮かせながら奥へ滑り込む
          sitAmount = 0.12 + 0.88 * smoothstep(0, 0.7, u);
          const slide = smoothstep(0.2, 1, u);
          group.position.x = lerp(edge.x, target.x, slide);
          group.position.z = lerp(edge.y, target.y, slide);
          group.position.y = lerp(0, sitRootY(style), smoothstep(0, 1, u)) + HOP * Math.sin(Math.PI * Math.min(1, u * 1.15));
        }
        lounge = style === 'lounge' ? smoothstep(0.6, 1, t) : 0;
        // 下がっているあいだは足も動く（位相は後ろ向きに進める）
        const moved = before.distanceTo(new THREE.Vector2(group.position.x, group.position.z));
        advanceGait(-moved, dt, t < 0.35 ? 0.7 : 0);
        if (transition >= 1) {
          group.position.y = sitRootY(style);
          seatRoot.copy(group.position);
          fidgetAt = clock + 2 + Math.random() * 3;
          if (seated.style === 'nap') {
            transition = 0;
            state = 'lieDown';
            break;
          }
          state = 'sit';
          stateUntil = clock + (seated.style === 'lounge' ? 16 + Math.random() * 14 : 14 + Math.random() * 14);
          // 腰かけ終わったらスカートの揺れを一度落ち着かせる。遷移中に
          // 溜まった勢いがそのまま残ると、裾が持ち上がったままになる
          settleSprings = 2;
        }
        break;
      }

      case 'sit': {
        // ふつうの座りのあいだは、ときどき腕を組んだり足を組んだりする
        if (seated.style === 'upright' && clock > fidgetAt && clock < stateUntil - 2) {
          fidgetAt = clock + 5 + Math.random() * 5;
          if (Math.random() < 0.6) armCrossWant = armCrossWant > 0.5 ? 0 : 1;
          if (Math.random() < 0.5) legCrossWant = legCrossWant > 0.5 ? 0 : 1;
        }
        // 立つ前に組んでいた腕と足をほどく
        if (clock > stateUntil - 1.5) { armCrossWant = 0; legCrossWant = 0; }
        const k = Math.min(1, dt * 1.6);
        armCross += (armCrossWant - armCross) * k;
        legCross += (legCrossWant - legCross) * k;
        if (clock > stateUntil && armCross < 0.05 && legCross < 0.05) {
          armCross = 0;
          legCross = 0;
          transition = 0;
          state = 'standUp';
        }
        break;
      }

      // 腰かけた姿勢から、右へ体を倒して横になる。腰は座面の中ほどへずらす
      case 'lieDown': {
        transition = Math.min(1, transition + dt / 2.6);
        const t = transition;
        // 先に体を倒して脚を座面の上へ上げ、それから奥（寝る位置）へずれる。
        // 同時にずらすと、縁から垂れた脛が上がる前に座面へ入り込んだ（12cm）
        napAmount = smoothstep(0, 0.7, t);
        tuck = Math.sin(Math.PI * Math.min(1, t / 0.75)) * 0.85;
        const slide = smoothstep(0.55, 1, t);
        const lie = napPoint();
        group.position.x = lerp(seatRoot.x, lie.x, slide);
        group.position.z = lerp(seatRoot.z, lie.y, slide);
        group.position.y = lerp(seatRoot.y, napRootY(), smoothstep(0, 0.8, t)) + ROLL_LIFT * Math.sin(Math.PI * Math.min(1, t / 0.8));
        if (transition >= 1) {
          tuck = 0;
          state = 'nap';
          stateUntil = clock + 25 + Math.random() * 20;
          settleSprings = 2;
        }
        break;
      }

      case 'nap':
        if (clock > stateUntil) {
          transition = 0;
          state = 'getUp';
        }
        break;

      // 起き上がって、腰かけた姿勢へ戻る
      case 'getUp': {
        transition = Math.min(1, transition + dt / 2.4);
        const t = transition;
        // 横になるときの逆。先に手前へずれてから、体を起こして脚を下ろす
        const slide = smoothstep(0, 0.45, t);
        napAmount = 1 - smoothstep(0.3, 1, t);
        tuck = Math.sin(Math.PI * Math.max(0, Math.min(1, (t - 0.25) / 0.75))) * 0.85;
        const lie = napPoint();
        group.position.x = lerp(lie.x, seatRoot.x, slide);
        group.position.z = lerp(lie.y, seatRoot.z, slide);
        const u = Math.max(0, (t - 0.2) / 0.8);
        group.position.y = lerp(napRootY(), seatRoot.y, smoothstep(0, 1, u)) + ROLL_LIFT * Math.sin(Math.PI * u);
        if (transition >= 1) {
          napAmount = 0;
          tuck = 0;
          seated = { ...seated, style: 'upright' };
          state = 'sit';
          stateUntil = clock + 2.5;
          settleSprings = 2;
        }
        break;
      }

      // 座面の縁まで滑り出て床に足をつき、立ち上がってソファの前に戻る
      case 'standUp': {
        transition = Math.min(1, transition + dt / 1.8);
        const t = transition;
        const before = new THREE.Vector2(group.position.x, group.position.z);
        const edge = sofaToWorld(seated.localX, EDGE_Z);
        if (t < 0.65) {
          const u = t / 0.65;
          const slide = smoothstep(0, 0.8, u);
          group.position.x = lerp(seatRoot.x, edge.x, slide);
          group.position.z = lerp(seatRoot.z, edge.y, slide);
          group.position.y = lerp(seatRoot.y, 0, smoothstep(0, 1, u)) + HOP * Math.sin(Math.PI * Math.max(0, u * 1.15 - 0.15));
          sitAmount = 0.12 + 0.88 * (1 - smoothstep(0.3, 1, u));
          lounge *= 1 - smoothstep(0, 0.5, u);
        } else {
          const k = smoothstep(0, 1, (t - 0.65) / 0.35);
          group.position.x = lerp(edge.x, seated.approach.x, k);
          group.position.z = lerp(edge.y, seated.approach.y, k);
          group.position.y = 0;
          sitAmount = 0.12 * (1 - k);
          lounge = 0;
        }
        const moved = before.distanceTo(new THREE.Vector2(group.position.x, group.position.z));
        advanceGait(t >= 0.65 ? moved : 0, dt, t >= 0.65 && t < 1 ? 0.7 : 0);
        if (transition >= 1) {
          nodeIndex = seated.via;
          seated = null;
          lounge = 0;
          nextSitAt = clock + 45 + Math.random() * 45;
          queue.push({ point: ROUTE[nodeIndex] });
          decide();
        }
        break;
      }
    }
  }

  /** 腰を座面に乗せるためのルートの高さ（床より下がることもある） */
  /** 腰を下ろす点（XZ）。背もたれに預けるときは奥へ、眠るときは座面の中ほど */
  function seatPoint(style) {
    if (style === 'lounge') return sofaToWorld(seated.localX, LOUNGE_SEAT_Z);
    return seated.seat;
  }
  function napPoint() { return sofaToWorld(NAP_X, NAP_Z); }
  /** 横になったときのルートの高さ。腰（横倒しの骨盤）の厚みの半分だけ座面から浮かす */
  function napRootY() { return seated.top + NAP_LIFT - hipsRestY; }

  function sitRootY(style = 'upright') {
    // 背もたれに預けるときは少し沈む（骨盤を倒して座面の奥へ滑り込む）
    if (style === 'lounge') return seated.top + LOUNGE_LIFT - hipsRestY - legTopOffset;
    // 「脚の付け根が座面より 13cm 上」に来るようルートを置く。腰のボーンでは
    // なく脚の付け根を基準にするのが要点で、ここを間違えると腿が座面に沈む
    // （+0.08 を腰のボーン基準で取っていたときは、膝が座面より 7cm 下だった）。
    // 10cm は腿の太さぶん。13cm では、腿は座面に触れていても、お尻が 3.8cm 浮いていた
    // （クッションは柔らかいので、腿が 2〜3cm 沈むくらいがちょうど座って見える）
    return seated.top + SIT_LIFT - hipsRestY - legTopOffset;
  }

  // ------------------------------------------------------------------------
  // 姿勢
  // ------------------------------------------------------------------------

  /**
   * 座っているときの 1 本ぶんの角度。ふつうの座り → 足組み → 背もたれに
   * 預ける → 横になる、の順に重ねて混ぜる
   */
  const _seatValue = [0, 0, 0];
  function seatValue(name) {
    const up = SIT_POSE[name];
    for (let i = 0; i < 3; i++) {
      let v = up?.[i] ?? 0;
      const cross = (longSkirt ? SLANT_LEGS : CROSS_LEGS)[name];
      if (cross) v = lerp(v, cross[i], legCross);
      v = lerp(v, LOUNGE_POSE[name]?.[i] ?? 0, lounge);
      if (kartSeat > 0) v = lerp(v, KART_POSE[name]?.[i] ?? 0, kartSeat);
      v = lerp(v, ((napTogether && NAP_KNEES_TOGETHER[name]) || NAP_POSE[name])?.[i] ?? 0, napAmount);
      const tuckValue = TUCK_POSE[name];
      if (tuckValue && tuck > 0) v = lerp(v, tuckValue[i], tuck);
      const straddleValue = STRADDLE_POSE[name];
      if (straddleValue && straddle > 0) v = lerp(v, straddleValue[i], straddle);
      _seatValue[i] = v;
    }
    return _seatValue;
  }

  /** 立ちポーズと座りポーズを混ぜて入れる */
  function applyPose() {
    for (const name of POSE_BONES) {
      const node = bones[name];
      if (!node) continue;
      const a = STAND_POSE[name];
      const b = sitAmount > 0 ? seatValue(name) : null;
      node.rotation.set(
        lerp(a?.[0] ?? 0, b?.[0] ?? 0, sitAmount),
        lerp(a?.[1] ?? 0, b?.[1] ?? 0, sitAmount),
        lerp(a?.[2] ?? 0, b?.[2] ?? 0, sitAmount),
      );
    }
    if (armOut > 0) {
      if (bones.leftUpperArm) bones.leftUpperArm.rotation.z += armOut * (1 - sitAmount);
      if (bones.rightUpperArm) bones.rightUpperArm.rotation.z -= armOut * (1 - sitAmount);
    }
    // 腰と首の角度は上の表で毎フレーム入れ直している（歩き / 呼吸は加算で触る）。
    // 位置だけここで戻す
    if (bones.hips) {
      bones.hips.position.y = hipsRestY;
      bones.hips.position.z = hipsRestZ;
    }
  }

  /**
   * 足 1 本の、腰から見た着地点を返す。位相 u は 0 で接地、π で離地。
   *
   * 立脚（u < π）では、体が進むぶんだけ足を真後ろへ **等速で** 送る。
   * こうすると足は地面に対して静止する。以前は腿の角度を sin で振っていたが、
   * それだと足の移動量が歩幅と一致せず（脚長 0.62m × sin0.46 の往復 = 0.62m に
   * 対して歩幅は 0.34m）、1 歩ごとに 28cm ぶん足が滑っていた。
   */
  function footPlan(p) {
    const u = ((p % TAU) + TAU) % TAU;

    const step = stride * strideGain;
    if (u < Math.PI) {
      const t = u / Math.PI;
      return { offset: step * (0.5 - t), lift: 0, stance: t };
    }

    // 遊脚。前へ運びながら持ち上げる
    const t = (u - Math.PI) / Math.PI;
    // 前後は、離れる・着く瞬間の速さを地面に合わせる（3 次。合わせないと、着くたびに足が急に止まってドスンと見える）。
    // 高さは、離れてすぐがいちばん高く、つま先からそっと降りる
    const eased = t * (-1 + t * (6 - 4 * t));
    return { offset: step * (eased - 0.5), lift: Math.sin(Math.PI * t ** 0.8) ** 2 * step * GAIT.lift, stance: -1, swing: t };
  }

  /**
   * 足 1 本を、与えた着地点に届くよう腿と膝で解く（2 関節の逆運動学）。
   *
   * 腰から足首までの距離 d が分かれば、余弦定理で膝の角度が出る。膝は
   * 前へ突き出るので、腿は腰-足首を結ぶ線より α だけ前に倒す。
   */
  function solveLeg(leg, p, hipY, amount, { forward = 0, pitch = 0, lift = 0 } = {}) {
    const upper = bones[`${leg}UpperLeg`];
    const lower = bones[`${leg}LowerLeg`];
    const foot = bones[`${leg}Foot`];
    if (!upper || !lower) return;

    const plan = footPlan(p);
    const dz = plan.offset + forward;
    // 脚の付け根は腰のボーンより少し下にあり、腰を左右に傾けるとさらに上下する。
    // これを無視すると、傾いたぶんだけ足が床にめり込んだり浮いたりする。
    const roll = bones.hips ? bones.hips.rotation.z : 0;
    const rootY = hipY + legTopOffset * Math.cos(roll) + upper.position.x * Math.sin(roll);
    // 足首に足す傾き（+ でつま先が下がる）：後半で踵が上がり（つま先で蹴る）、着地直後はわずかにつま先が上を向く。
    // 遊脚はつま先を上げておく（下げたままだと床を擦って見える）
    let tilt;
    if (plan.stance >= 0) {
      tilt = GAIT.ankle * smoothstep(0.55, 1, plan.stance)
        - GAIT.ankle * 0.45 * (1 - smoothstep(0, 0.18, plan.stance));
    } else {
      // 蹴った向き（つま先が下）から、なめらかに着地の向き（つま先が少し上）へ
      tilt = GAIT.ankle * (1 - smoothstep(0, 0.55, plan.swing)) - GAIT.ankle * 0.45 * smoothstep(0.5, 1, plan.swing);
    }
    // 足首を軸に足を傾けると、足首より低い所（ヒールのある靴のつま先・かかと）が地面へもぐる。傾けたぶんだけ足首を
    // 持ち上げて、足のいちばん低い所を地面に乗せたままにする（踵を上げるときは、つま先を支点に足首が上がる）。
    // これが無いと、もぐった足を体ごと持ち上げて隠し（keepFeetAboveGround）、足が離れた瞬間に体が 2cm 落ちて、
    // ドスンドスンと歩いて見えた（ニットの女の子：つま先が 3cm もぐっていた）
    const rise = footShape ? Math.max(0, footRestLow - footLowest(tilt)) : 0;
    const dy = (ankleRestY + plan.lift + lift + rise) - rootY;
    const reach = Math.min(
      Math.max(Math.hypot(dy, dz), Math.abs(thighLen - shinLen) + 0.001),
      thighLen + shinLen - 0.001,
    );

    const beta = Math.atan2(dz, -dy);             // 真下からの角度（前が +）
    const alpha = Math.acos(clamp(
      (thighLen * thighLen + reach * reach - shinLen * shinLen) / (2 * thighLen * reach), -1, 1,
    ));
    const knee = Math.PI - Math.acos(clamp(
      (thighLen * thighLen + shinLen * shinLen - reach * reach) / (2 * thighLen * shinLen), -1, 1,
    ));
    const thigh = beta + alpha;

    // 足裏を床と平行に保つ。そのうえで蹴り出しと着地の足首を足す
    const ankle = thigh - knee + tilt;

    // 立ち / 座りポーズからの混ぜ込み。amount が 0 ならそのまま
    // 骨盤を前へ倒していれば（pitch）、そのぶん腿を戻して足の向きを保つ
    upper.rotation.x += (-thigh - pitch - upper.rotation.x) * amount;
    lower.rotation.x += (knee - lower.rotation.x) * amount;
    if (foot) foot.rotation.x += (ankle - foot.rotation.x) * amount;
  }

  /**
   * 足を体の中心寄りに置く。腰の骨の幅が広いモデル（Blender の 3 人は脚の付け根の間が 18.8cm）は、脚をまっすぐ下ろすと
   * 足を左右に大きく開いたまま立ち・歩き、ガニ股に見えた（スカートだと特に）。腿を少し内へ回し（足首を中心へ寄せる）、
   * 足の裏が傾かないよう足首で戻す。歩いているときは、足を 1 本の線の近くに運ぶ（女性の歩き方）
   */
  function narrowStance() {
    const weight = (1 - sitAmount) * (1 - swimAmount);
    if (weight < 0.01 || !legLength) return;
    // 足首の、体の中心からの目標の距離：立つと 6.5cm、歩くと 5cm
    const target = lerp(0.065, 0.05, gait);
    const angle = clamp(Math.atan2(hipWidth - target, legLength), 0, 0.14) * weight;
    if (angle < 0.002) return;
    for (const [side, sign] of [['left', 1], ['right', -1]]) {
      const upper = bones[`${side}UpperLeg`];
      const foot = bones[`${side}Foot`];
      if (upper) upper.rotation.z -= sign * angle;
      if (foot) foot.rotation.z += sign * angle;
    }
  }

  /**
   * 歩きを重ねる。
   *
   * 腰の高さは、立脚の幾何から決める。両足が前後に開いた着地の瞬間に最も低く、脚が真下に来たとき最も高い。
   * ただし脚を伸ばしきった弧（コンパス）のままだと、足が入れ替わる瞬間に腰の上下の速さが急に変わり
   * （0.6〜0.7m/s）、どすどす歩いて見えた。膝を少しやわらかく使い、いちばん低い所も高い所もなめらかな波にする。
   */
  function applyGait() {
    const amount = gait * (1 - sitAmount);
    if (amount < 0.001) return;

    const s = Math.sin(phase);
    const c = Math.cos(phase);

    // 立脚している側の脚から腰の高さを決める（同時に接地するのは片脚だけ）
    const legs = [['left', phase], ['right', phase + Math.PI]];
    let hipY = hipsRestY;
    for (const [, p] of legs) {
      const plan = footPlan(p);
      if (plan.stance < 0) continue;
      const half = (stride * strideGain) / 2;
      const low = Math.sqrt(Math.max(0, legLength * legLength - half * half));
      hipY = ankleRestY - legTopOffset + low + (legLength - low) * GAIT.rise * (0.5 - 0.5 * Math.cos(TAU * plan.stance));
    }
    hipY -= CROUCH_DEPTH * crouch;

    if (bones.hips) {
      bones.hips.position.y += (hipY - bones.hips.position.y) * amount;
      // 脚は **実際に置いた腰の高さ** で解く。理想値のまま解くと、立ち上がりの
      // 混ぜ込み中に腰と足の辻褄が合わず、接地した足が浮いたり沈んだりする
      hipY = bones.hips.position.y;
      bones.hips.rotation.z = GAIT.roll * s * amount;
      bones.hips.position.x = GAIT.sway * s * amount;
    }

    for (const [leg, p] of legs) solveLeg(leg, p, hipY, amount);
    // 腰を傾けた・寄せたぶん、腿を戻す（戻さないと、足が左右へ 4cm 振れて、がに股に見える）
    if (bones.hips) {
      const back = bones.hips.rotation.z + bones.hips.position.x / Math.max(legLength, 0.3);
      for (const side of ['left', 'right']) {
        if (bones[`${side}UpperLeg`]) bones[`${side}UpperLeg`].rotation.z -= back;
        if (bones[`${side}Foot`]) bones[`${side}Foot`].rotation.z += bones.hips.position.x / Math.max(legLength, 0.3);
      }
    }

    // 腕は脚と逆位相。肩を上げずに前後に振り、前へ出た側だけ肘を曲げる。
    // 肘が伸びたままだと腕が棒のように見え、上半身が止まって感じられる。
    if (bones.leftUpperArm) bones.leftUpperArm.rotation.x += GAIT.arm * c * amount;
    if (bones.rightUpperArm) bones.rightUpperArm.rotation.x -= GAIT.arm * c * amount;
    if (bones.leftLowerArm) bones.leftLowerArm.rotation.y -= GAIT.elbow * Math.max(0, c) * amount;
    if (bones.rightLowerArm) bones.rightLowerArm.rotation.y += GAIT.elbow * Math.max(0, -c) * amount;

    // 体幹。骨盤と胸を逆に捻り、わずかに前傾させる。ここが完全に静止していると、
    // 脚だけが動いて体は引きずられているように見える（「ふわふわ」の主因）。
    if (bones.spine) {
      // 前傾は +X まわり（モデルは +Z を向いている）。以前は -= で、前傾の
      // つもりがわずかに反り返っていた（しゃがむ動きを作ったときに気づいた）
      bones.spine.rotation.x += GAIT.lean * amount;
      bones.spine.rotation.y = GAIT.twist * 0.5 * s * amount;
    }
    if (bones.chest) bones.chest.rotation.y = -GAIT.twist * s * amount;

    // 頭は水平に保つ。腰が揺れても頭が揺れないことで、体が地面を捉えている
    // ように見える（実際の歩行でも頭の揺れは腰よりずっと小さい）
    if (bones.neck) {
      bones.neck.rotation.z = -GAIT.roll * s * amount * 0.8;
      bones.neck.rotation.y = GAIT.twist * s * amount * 0.6;
      bones.neck.rotation.x = -GAIT.lean * amount * 0.7;
    }
  }

  /**
   * 首と視線。
   *
   * やることは 2 つ。ふだんは少しずつあたりを見まわし（キョロキョロ）、
   * ボールが動いていればそちらを追う。追うのは速く、外すのはゆっくりにすると
   * 「気づいて目で追い、やがて興味を失う」ように見える。
   *
   * 首だけでなく頭にも配分するのは、片方だけだと可動域に対して曲がりすぎて
   * 不自然になるため。目玉は VRM の lookAt に任せる。
   *
   * ときどき相手（カメラ）を見て、目を合わせる（CONTACT）。声を出しているあいだとリアクションのあいだも見る。
   */
  /** 目を合わせるかどうかを決める。rel は体の正面から見た相手の向き */
  function updateContact(rel, distance, pitch) {
    const awake = napAmount < 0.1 && gaze < 0.45 && !lookHold;
    const speaking = Boolean(reaction && elapsed < reaction.until) || MOUTH_SHAPES.some((n) => mouthNow[n] > 0.08);
    const starts = speaking && !spoke;
    spoke = speaking;
    if (contact) {
      if (speaking) contactUntil = Math.max(contactUntil, Math.min(elapsed + 0.4, contactStart + 5));
      if (!awake || elapsed > contactUntil || Math.abs(rel) > CONTACT.lose || distance > CONTACT.far + 1) {
        contact = false;
        contactLast = elapsed;
        contactNext = elapsed + (CONTACT.rest[0] + Math.random() * CONTACT.rest[1]) * closeness.rest;
        // 目を離したら、すぐ別の所を見る
        idleUntil = 0;
      }
      return;
    }
    const inReach = awake && Math.abs(rel) < CONTACT.reach && distance < CONTACT.far;
    // 首ごと向くか、目だけ動かすか。目だけのときは、顔が近くを向くのを待つ（待っても届かなければ首ごと）
    const near = Math.abs(rel - lookYaw) < CONTACT.eyeYaw - 0.05 && Math.abs(pitch - lookPitch) < CONTACT.eyePitch;
    const due = inReach && elapsed > contactNext;
    approach = due && eyesNext && !near && elapsed < contactNext + 7;
    if ((due && !approach) || (inReach && starts && elapsed > contactLast + CONTACT.gap && Math.random() < CONTACT.speak)) {
      contact = true;
      contactStart = elapsed;
      approach = false;
      contactEyes = near && eyesNext;
      eyesNext = Math.random() < CONTACT.eyesOnly;
      contactUntil = elapsed + (CONTACT.hold[0] + Math.random() * CONTACT.hold[1]) * closeness.hold;
      // 笑うのは、顔ごと向き合ったときだけ（横目のまま笑うと、不気味に見える）
      planSmile(!contactEyes && Math.random() < CONTACT.smile);
    }
  }

  let contactStart = 0;
  /** 微笑むなら、しばらく見つめてから笑う。微笑みが薄れるまで目を離さない（SMILE_FLOW） */
  function planSmile(yes) {
    smileAt = yes ? elapsed + CONTACT.smileAfter + Math.random() * 0.4 : Infinity;
    if (!yes) return;
    contactUntil = Math.max(contactUntil, smileAt + SMILE_FLOW.gaze);
    // 笑い終わるまでは、歩き出したり立ち上がったりしない。歩いていたら、立ち止まって相手のほうを向く
    // （前は、笑いかけたところで道を曲がり、すぐ真顔でそっぽを向いて見えた）
    smileStop = contactUntil;
    if (state === 'idle' || state === 'sit') stateUntil = Math.max(stateUntil, clock + contactUntil - elapsed + 0.8);
  }

  /** 目を合わせているあいだ、実際の頭の向きと相手とのずれを測って、首の角度を少しずつ直す（骨が決まったあとに呼ぶ） */
  const _headDir = new THREE.Vector3();
  const _headAt = new THREE.Vector3();
  const _headQuat = new THREE.Quaternion();
  // 目を合わせる長さと、離しているあいだの長さの倍率（仲の良さで変わる。gestures.js）
  let closeness = { hold: 1, rest: 1 };

  /**
   * 手を振る。右腕を上げて、ひじから先を左右に振る。体は相手のほうへ向ける（歩いていたら立ち止まる）。
   * 手のひらは前、指は上、親指は顔のほう。ねじれは前腕と手首で分ける
   */
  let waveUntil = 0;
  let waveStart = 0;
  let waveAmount = 0;
  const _wvF = new THREE.Vector3();
  const _wvR = new THREE.Vector3();
  const _wvD = new THREE.Vector3();
  /** 腕が空いているか（座る・持つ・投げる・泳ぐ・伸ばすのどれもしていない） */
  const armsFree = () => sitAmount < 0.02 && napAmount < 0.02 && !hands.active && armWant < 0.01 && armAmount < 0.05 && !throwPose && swimAmount < 0.01;
  function applyWave(dt) {
    const on = elapsed < waveUntil && armsFree();
    if (!on) waveUntil = 0;
    waveAmount += ((on ? 1 : 0) - waveAmount) * Math.min(1, dt * (on ? 6 : 5));
    if (waveAmount < 0.004) { waveAmount = 0; return; }
    const upper = bones.rightUpperArm;
    const lower = bones.rightLowerArm;
    const hand = bones.rightHand;
    if (!upper || !lower || !hand) return;
    const a = waveAmount * waveAmount * (3 - 2 * waveAmount);
    group.updateMatrixWorld(true);
    _wvF.set(Math.sin(yaw), 0, Math.cos(yaw));
    _wvR.set(-Math.cos(yaw), 0, Math.sin(yaw));
    const swing = Math.sin((elapsed - waveStart) * 11) * smoothstep(0.25, 0.6, elapsed - waveStart);
    aimBone(upper, lower, _wvD.copy(_wvR).multiplyScalar(0.66).addScaledVector(_wvF, 0.42).setY(-0.5).normalize(), a);
    aimBone(lower, hand, _wvD.copy(_wvR).multiplyScalar(0.2 + 0.3 * swing).addScaledVector(_wvF, 0.16).setY(1).normalize(), a);
    // 手の向き：X = 指の逆、Y = 手の甲（後ろ）、Z = 親指（体の内側）
    hand.getWorldPosition(_gX).sub(lower.getWorldPosition(_gY)).normalize();
    _gX.addScaledVector(_wvR, 0.12 * swing).normalize().negate();
    _gY.copy(_wvF).negate().addScaledVector(_gX, _wvF.dot(_gX)).normalize();
    _gM.makeBasis(_gX, _gY, _gT.crossVectors(_gX, _gY));
    hand.parent.getWorldQuaternion(_pq);
    _bq.copy(_pq).invert().multiply(_gQ.setFromRotationMatrix(_gM));
    hand.quaternion.slerp(_bq, a);
    hand.updateMatrixWorld(true);
    shareTwist(upper, lower, hand, 0.3);
  }

  function trimAim(dt) {
    if (!((contact && !contactEyes) || (attend && steady)) || gaze > 0.45 || !bones.head || !camera) {
      const keep = Math.max(0, 1 - dt * 1.5);
      aimYaw *= keep;
      aimPitch *= keep;
      return;
    }
    bones.head.updateWorldMatrix(true, false);
    bones.head.getWorldQuaternion(_headQuat);
    _headDir.set(0, 0, 1).applyQuaternion(_headQuat);
    _headAt.copy(eyeMid).applyMatrix4(bones.head.matrixWorld);
    camera.getWorldPosition(_gazeAt).sub(_headAt);
    const k = Math.min(1, dt * 2.5);
    const flat = Math.max(0.05, Math.hypot(_gazeAt.x, _gazeAt.z));
    aimYaw = Math.max(-0.3, Math.min(0.3, aimYaw + angleDelta(Math.atan2(_gazeAt.x, _gazeAt.z), Math.atan2(_headDir.x, _headDir.z)) * k));
    aimPitch = Math.max(-0.4, Math.min(0.4, aimPitch + (Math.atan2(_gazeAt.y, flat) - Math.asin(Math.max(-1, Math.min(1, _headDir.y)))) * k));
  }

  /**
   * 座ったまま上半身をひねる・前へかがむ（ゴンドラ）。首は、かがんだぶん起こす。
   * lookHold があるあいだは、きょろきょろせず、目も合わせず、胸から見たその向き（yaw・pitch）を眺める
   */
  let twistWant = 0;
  let twist = 0;
  let leanWant = 0;
  let lean = 0;
  let lookHold = null;
  /**
   * side：片側へ傾ける（+ で左）。
   * reach のあいだ、置く手が目標の高さまで届いていなければ、届くまで少しずつ前へかがむ（reachMore）。
   * reach が 'shoulders' なら、背すじは伸ばしたまま、両肩を少しだけ落とす（drop）。まだ足りなければ、手のひらの付け根を浮かせて、
   * 指のほうで支える（palmLift）。肩だけで届かせると、24 度も下がって、なで肩に見えた
   */
  let sideWant = 0;
  let side = 0;
  let tiltWant = 0;       // 首をかしげる角度（+ で左）
  let tilt = 0;
  let dropWant = 0;
  let drop = 0;
  const DROP_MAX = 0.09;
  const PALM_LIFT_MAX = 0.5;
  let palmLiftWant = 0;
  let palmLift = 0;       // 指先を下へ向ける量（傾きの正接）
  let reachOn = false;
  let reachMore = 0;
  const _reachP = new THREE.Vector3();
  const rawHand = (sd) => vrm.humanoid.getRawBoneNode(`${sd}Hand`);
  function applyTorso(dt) {
    // ほかの乗り物・ベンチで膝に手を置くときも、腕が足りなければ少しだけかがむ
    const onKnees = hands.active && sitAmount > 0.9 && ['left', 'right'].every((sd) => hands[sd].lap && !hands[sd].flat);
    const byShoulders = hands.active && reachOn === 'shoulders';
    if (hands.active && (reachOn || onKnees)) {
      let short = 0;
      for (const sd of ['left', 'right']) {
        // bones はこのコマの腕をまだ曲げる前なので、前のコマで描いた骨の高さを見る
        if (hands[sd].lap && (hands[sd].aside || lapOf[sd].down)) short = Math.max(short, rawHand(sd).getWorldPosition(_reachP).y - reachGoal[sd]);
      }
      if (byShoulders) {
        if (short > 0.002) {
          const more = Math.min(0.3, short * 8) * dt;
          if (dropWant < DROP_MAX) dropWant = Math.min(DROP_MAX, dropWant + more);
          else palmLiftWant = Math.min(PALM_LIFT_MAX, palmLiftWant + more);
        }
      } else if (short > 0.006 && Math.abs(lean - leanWant) < 0.04) reachMore = Math.min(reachOn ? 0.3 : 0.2, reachMore + Math.min(0.2, short * 6) * dt);
    }
    if (byShoulders || !(hands.active && (reachOn || onKnees))) reachMore = Math.max(0, reachMore - dt * 0.12);
    if (!byShoulders) {
      dropWant = Math.max(0, dropWant - dt * 0.2);
      palmLiftWant = Math.max(0, palmLiftWant - dt * 0.4);
    }
    palmLift += (palmLiftWant - palmLift) * Math.min(1, dt * 2.4);
    side += (sideWant - side) * Math.min(1, dt * 2.4);
    drop += (dropWant - drop) * Math.min(1, dt * 2.4);
    if (Math.abs(side) > 1e-4) {
      if (bones.spine) bones.spine.rotation.z -= side * 0.6;
      if (bones.chest) bones.chest.rotation.z -= side * 0.4;
      if (bones.neck) bones.neck.rotation.z += side * 0.4;
      if (bones.head) bones.head.rotation.z += side * 0.35;
    }
    tilt += (tiltWant - tilt) * Math.min(1, dt * 2.4);
    if (Math.abs(tilt) > 1e-4) {
      if (bones.neck) bones.neck.rotation.z -= tilt * 0.5;
      if (bones.head) bones.head.rotation.z -= tilt * 0.5;
    }
    // 肩の骨を動かすのはここだけなので、足さずに入れる（毎コマ 0 には戻らない）
    if (bones.leftShoulder) bones.leftShoulder.rotation.z = -drop;
    if (bones.rightShoulder) bones.rightShoulder.rotation.z = drop;
    const k = Math.min(1, dt * 2.4);
    twist += (twistWant - twist) * k;
    lean += (leanWant - lean) * k;
    const bow = lean + reachMore;
    if (Math.abs(twist) + Math.abs(bow) < 1e-4) return;
    if (bones.spine) { bones.spine.rotation.y += twist * 0.45; bones.spine.rotation.x += bow * 0.55; }
    if (bones.chest) { bones.chest.rotation.y += twist * 0.55; bones.chest.rotation.x += bow * 0.45; }
    if (bones.neck) bones.neck.rotation.x -= bow * 0.68;      // 首は付け根から起こす。頭だけで起こすと、首が胴の先へ長く突き出して見えた
    if (bones.head) bones.head.rotation.x -= bow * 0.12;
  }

  const _gazeAt = new THREE.Vector3();
  const _lookLocal = new THREE.Vector3();
  /** 頭の高さ。泳いでいるときは体が前へ倒れているので、立っているときより低い（同じにすると、目だけが上を向いて白目がちになる） */
  const headNowY = () => group.position.y + lerp(headRestY, hipsRestY + 0.42, swimAmount);
  function applyGaze(dt) {
    const data = watched?.userData;
    const speed = data?.velocity ? data.velocity.length() : 0;
    // 持たれている / 飛んでいるあいだは気にする
    // 自分で持っているときは相手（カメラ）を見る。拾いにいくときは止まっている
    // ボールでも見続ける（focus）
    const heldByMe = data?.heldBy === 'character';
    // キャッチボール中は、相手が手に持っている球ではなく相手の顔を見る
    const heldByOther = Boolean(data?.held && !heldByMe);
    // 遊びの側が「相手の顔を見る」と言っているときも、見つめ続けない。ときどき目を合わせる（updateContact）
    const atFace = Boolean(watched && camera && !data?.velocity && camera.getWorldPosition(_gazeAt).distanceToSquared(watched.getWorldPosition(_lookLocal)) < 0.2);
    const interested = Boolean(data && !atFace && !heldByMe && (focus || (heldByOther && !attend) || (!data.held && speed > 0.6)));
    gaze += ((interested ? 1 : 0) - gaze) * Math.min(1, dt * (interested ? 7 : 1.1));

    // --- 目標の向きを決める -----------------------------------------------
    let wantYaw = 0;
    let wantPitch = 0;

    if (gaze > 0.01 && watched) {
      const dx = watched.position.x - group.position.x;
      const dz = watched.position.z - group.position.z;
      const dy = watched.position.y - headNowY();
      const horizontal = Math.hypot(dx, dz);
      wantYaw = angleDelta(Math.atan2(dx, dz), yaw + twist);
      wantPitch = Math.atan2(dy, Math.max(0.2, horizontal));
    }

    // きょろきょろ。数秒ごとに見る先を変え、そこへゆっくり向く
    if (elapsed > idleUntil) {
      idleYaw = (Math.random() - 0.5) * 0.62;
      idlePitch = (Math.random() - 0.5) * 0.20;
      idleUntil = elapsed + 2.2 + Math.random() * 3.4;
    }
    // ゆっくりした揺らぎを足して、目標に着いたあと完全に止まらないようにする
    const driftYaw = Math.sin(elapsed * 0.37) * 0.05 + Math.sin(elapsed * 0.83 + 1.7) * 0.03;
    const driftPitch = Math.sin(elapsed * 0.29 + 0.6) * 0.022;

    // ふだんの見る先。キャッチボール中はきょろきょろせず相手の顔を見る
    let baseYaw = idleYaw + driftYaw;
    let basePitch = idlePitch + driftPitch;
    // 部屋を歩いているあいだは、壁ではなく部屋の内側（進む先と真ん中のあいだ）を見る
    if (!driver && sitAmount < 0.5 && napAmount < 0.1) {
      const inward = angleDelta(Math.atan2(ROOM_CENTER.x - group.position.x, ROOM_CENTER.y - group.position.z), yaw);
      baseYaw = Math.max(-0.62, Math.min(0.62, inward * 0.5)) + idleYaw * 0.55 + driftYaw;
    }
    if (lookHold) {
      baseYaw = lookHold.yaw + idleYaw * 0.3 + driftYaw;
      basePitch = lookHold.pitch + idlePitch * 0.5 + driftPitch;
    }
    let toYaw = 0;
    let toPitch = 0;
    if (camera) {
      camera.getWorldPosition(_gazeAt);
      const flat = Math.hypot(_gazeAt.x - group.position.x, _gazeAt.z - group.position.z);
      toYaw = angleDelta(Math.atan2(_gazeAt.x - group.position.x, _gazeAt.z - group.position.z), yaw + twist);
      toPitch = Math.atan2(_gazeAt.y - headNowY(), Math.max(0.3, flat));
      updateContact(toYaw, flat, toPitch);
      if (approach) {
        baseYaw = toYaw - Math.sign(toYaw - lookYaw) * 0.26;
        basePitch = Math.max(toPitch - 0.12, Math.min(toPitch + 0.12, basePitch));
      }
    }
    const facing = Boolean(camera && !lookHold && ((attend && steady) || contact));
    if (facing && contactEyes && !(attend && steady)) {
      // 目だけで見る：首はいまの向きのまま。体が動いて目が届かなくなるぶんだけ付いていく
      baseYaw = Math.max(toYaw - CONTACT.eyeYaw, Math.min(toYaw + CONTACT.eyeYaw, lookYaw));
      basePitch = Math.max(toPitch - CONTACT.eyePitch, Math.min(toPitch + CONTACT.eyePitch, lookPitch));
    } else if (facing) {
      const dx = _gazeAt.x - group.position.x;
      const dz = _gazeAt.z - group.position.z;
      baseYaw = angleDelta(Math.atan2(dx, dz), yaw + twist) + driftYaw * 0.3 + aimYaw;
      basePitch = Math.atan2(_gazeAt.y - headNowY(), Math.max(0.3, Math.hypot(dx, dz))) + driftPitch * 0.3 + aimPitch;
    }
    wantYaw = lerp(baseYaw, wantYaw, gaze);
    wantPitch = lerp(basePitch, wantPitch, gaze);

    // 首が回りきらないように抑える
    wantYaw = Math.max(-0.95, Math.min(0.95, wantYaw));
    wantPitch = Math.max(-0.5, Math.min(0.45, wantPitch));

    // 追うときは速く、ふだんはゆっくり
    const follow = Math.min(1, dt * lerp(facing ? 3.6 : 1.8, 9, gaze));
    lookYaw += (wantYaw - lookYaw) * follow;
    lookPitch += (wantPitch - lookPitch) * follow;

    // 眠っているあいだは首を動かさない
    const awake = 1 - napAmount;
    lookYaw *= awake > 0.99 ? 1 : awake;
    lookPitch *= awake > 0.99 ? 1 : awake;
    // 首と頭で分担する
    if (bones.neck) {
      bones.neck.rotation.y += lookYaw * 0.55;
      bones.neck.rotation.x += -lookPitch * 0.5;
    }
    if (bones.head) {
      bones.head.rotation.y += lookYaw * 0.45;
      bones.head.rotation.x += -lookPitch * 0.5;
      // 追っているときは少し首をかしげる。生き物らしさが出る
      bones.head.rotation.z += lookYaw * 0.10 * gaze;
    }

    // 目玉は VRM の lookAt に任せる。見る点を動かすだけ（首より先に目が動く）。
    // 点は体から見た座標で追いかけさせる（乗り物で動いていても遅れない）
    if (vrm.lookAt) {
      // 泳いでいるときは、目玉だけで上を見ない（黒目の下に白目が出て、にらんで見える）。上は顔ごと向く
      if (eyeUp) eyeUp.map.outputScale = lerp(eyeUp.was, 0.5, swimAmount);
      if (gaze > 0.45 && watched) watched.getWorldPosition(_lookLocal);
      else if (facing) _lookLocal.copy(_gazeAt);
      else {
        const a = yaw + twist + wantYaw;
        _lookLocal.set(group.position.x + Math.sin(a) * 3, headNowY() + Math.tan(wantPitch) * 3, group.position.z + Math.cos(a) * 3);
        if (group.parent) group.parent.localToWorld(_lookLocal);
      }
      group.worldToLocal(_lookLocal);
      _lookLocal.y -= (eyeDrop + swimEyes.down * swimAmount) * Math.hypot(_lookLocal.x, _lookLocal.z);
      lookPoint.position.lerp(_lookLocal, Math.min(1, dt * 16));
      vrm.lookAt.target = lookPoint;
    }
  }

  /**
   * 立ち姿を生かす。棒立ちは 3D だとすぐ人形に見えるので、呼吸（1 分に 15 回
   * くらい）と、それより遅い重心の揺れを別々の周期で重ねる。
   */
  function applyIdle(dt) {
    elapsed += dt;

    const breath = Math.sin(elapsed * 1.6);
    const sway = Math.sin(elapsed * 0.42) * (1 - gait);
    const drift = Math.sin(elapsed * 0.27 + 1.1) * (1 - gait);

    if (bones.hips) {
      // 呼吸で腰を上下させるのは立ち止まっているときだけ。歩行中に動かすと、
      // せっかく地面に固定した足が腰ごと持ち上がって滑る
      bones.hips.position.y += breath * 0.006 * (1 - gait);
      bones.hips.rotation.z += sway * 0.02;
      bones.hips.rotation.y += drift * 0.03 * (1 - sitAmount);
    }
    if (bones.spine) bones.spine.rotation.x += breath * 0.012;
    if (bones.chest) bones.chest.rotation.x += breath * 0.018;
    if (bones.neck) bones.neck.rotation.z += sway * -0.015;

    // まばたき。2〜6 秒に 1 回、0.12 秒で閉じて開く
    const expressions = vrm.expressionManager;
    if (!expressions) return;
    if (elapsed > blinkAt) {
      blink += dt / 0.12;
      if (blink >= 2) {
        blink = 0;
        blinkAt = elapsed + 2 + Math.random() * 4;
      }
    }
    // にっこり。ふっと笑って、少し残してから戻す
    // リアクションの顔。立ち上がりは速く、戻りはゆっくり
    let want = null;
    let tiltWant = 0;
    let nodWant = 0;
    if (reaction && elapsed < reaction.until) {
      const t = elapsed - reaction.start;
      const recipe = reaction.recipe;
      const step = recipe.steps ? recipe.steps.find((q) => q.until === undefined || t < q.until) : recipe;
      want = step.face;
      tiltWant = (step.tilt ?? 0) * reaction.strength;
      nodWant = (step.nod ?? 0) * reaction.strength;
    }
    // セリフなどで笑ったあとは、微笑みを少し残してから、ふつうの顔へ戻る
    if (want) { laughed = Math.max(want.happy ?? 0, want.grin ?? 0) > 0.3; glowUntil = 0; } else if (laughed) { laughed = false; glowUntil = elapsed + AFTERGLOW.seconds; }
    // 目が合ったときの笑い（SMILE_FLOW）。途中で目が離れたら、にっこりを先に、微笑みはゆっくり消す
    const smiling = contact && !contactEyes && elapsed > smileAt && !want;
    const at = elapsed - smileAt;
    const glow = elapsed < glowUntil ? AFTERGLOW.amount : 0;
    const F = SMILE_FLOW;
    const softWant = smiling ? Math.max(glow, smoothstep(...F.soft, at) * (1 - smoothstep(...F.fade, at))) : glow;
    const grinWant = smiling ? smoothstep(...F.grin, at) * (1 - smoothstep(...F.back, at)) : 0;
    smileNow += (softWant - smileNow) * Math.min(1, dt * (want ? 2.6 : smiling || glow ? 8 : 1.1));
    grinNow += (grinWant - grinNow) * Math.min(1, dt * (smiling ? 8 : 2));
    const hasGrin = Boolean(expressions.expressionMap?.grin);
    const smileOf = (name) => { const a = weightOf(SMILE_FACE, name, hasGrin); return (a + (weightOf(GRIN_FACE, name, hasGrin) - a) * grinNow) * smileNow; };
    if (smiling && smileNow > 0.4) { tiltWant = 0.05; nodWant = 0.02; }
    // 口は速く動かす（1 拍 0.13 秒ほど）。表情ほどなめらかにするとぼやける
    for (const name of MOUTH_SHAPES) {
      mouthNow[name] += (mouthWant[name] - mouthNow[name]) * Math.min(1, dt * 22);
    }
    // 場面の顔つきは、リアクションも微笑みも寝てもいないときだけ
    const calm = want ? 0 : (1 - smileNow) * (1 - napAmount);
    // おどろいた口はもう開いているので、しゃべる口の形を重ねすぎない（あごが外れたように開く）
    const jaw = 1 - 0.75 * Math.min(1, faceNow.surprised);
    for (const name of REACTION_FACES) {
      const target = want ? weightOf(want, name, hasGrin) * (reaction?.strength ?? 1) : weightOf(mood, name, hasGrin) * calm;
      faceNow[name] += (target - faceNow[name]) * Math.min(1, dt * (target > faceNow[name] ? (want ? 9 : 2) : 2.4));
      const awake = name === 'surprised' || name === 'angry' || name === 'sad' ? 1 - napAmount : 1;
      // 潜っているあいだは、口はレギュレーターをくわえていて見えない。目が細くなるだけなので、表情は弱くする。まゆは少しやわらげる（sad をうっすら）
      expressions.setValue(name, Math.max(faceNow[name] * awake, (mouthNow[name] ?? 0) * jaw, smileOf(name)) * (1 - 0.85 * swimAmount) + (name === 'sad' ? swimEyes.sad * swimAmount : 0));
    }
    tiltNow += (tiltWant - tiltNow) * Math.min(1, dt * 5);
    nodNow += (nodWant - nodNow) * Math.min(1, dt * 5);
    if (bones.head) {
      bones.head.rotation.z += tiltNow;
      bones.head.rotation.x += nodNow;
    }
    // 目を細めた笑顔（happy）にまばたきを重ねると潰れすぎる
    const smile = Math.max(faceNow.happy + faceNow.grin, smileOf('happy') + smileOf('grin'));
    // 笑っている目（細めた目）に、まばたきを重ねると目が潰れすぎる
    const open = 1 - Math.min(1, smile * 1.4);
    // 眠っているあいだは目を閉じ、表情を少しゆるめる
    const shut = Math.max((blink <= 1 ? blink : 2 - blink) * open, napAmount);
    const lid = lidFollow(vrm.lookAt?.pitch ?? 0) * open * (1 - swimAmount);
    expressions.setValue('blink', lid + (1 - lid) * shut);
    expressions.setValue('relaxed', Math.max(faceNow.relaxed, smileOf('relaxed'), napAmount * 0.35) * (1 - 0.85 * swimAmount));
  }

  /**
   * 足の接地影を置く。
   *
   * 足のワールド座標はボーンから取らず、歩容の計画値（前後のオフセット）と
   * 体の向きから直に出す。update はレンダリングの前に走るのでボーンの
   * ワールド行列がまだ更新されておらず、わざわざ更新するより安い。
   */
  const footWorld = new THREE.Vector3();
  function updateFootShadows() {
    const amount = gait * (1 - sitAmount);
    const sin = Math.sin(yaw);
    const cos = Math.cos(yaw);
    const legs = [['left', phase, -1], ['right', phase + Math.PI, 1]];

    legs.forEach(([, p, side], index) => {
      const shadow = footShadows[index];
      const plan = amount > 0.001 ? footPlan(p) : { offset: 0, lift: 0 };
      // 歩容ぶんは amount で薄めて、立ち止まっているときは足元に戻す
      const forward = plan.offset * amount;
      const lift = plan.lift * amount;
      const lateral = side * hipWidth;

      // 影は実際の足（骨）の真下に置く。腰幅から計算すると、脚を内へ寄せた
      // （narrowStance）モデルでは影が足の外へずれていた（2026-11-25）
      const foot = footNodes[index];
      let fx = group.position.x + lateral * cos + forward * sin;
      let fz = group.position.z - lateral * sin + forward * cos;
      if (foot) {
        foot.getWorldPosition(footWorld);
        fx = footWorld.x;
        fz = footWorld.z;
      }
      shadow.position.set(
        fx,
        // ラグ（y = 0.006）と同じ高さに置くと Z ファイティングで消える。足元（体の根元）の高さに置く
        // （以前は 0.014 のままで、砂浜では宙に浮いていた）
        group.position.y + 0.014,
        fz,
      );

      // 浮くほど大きく薄くなる。接地の瞬間がいちばん濃い
      const height = clamp01(lift / 0.12);
      const scale = 0.60 * (1 + height * 0.6);
      shadow.scale.set(scale, scale, 1);
      shadow.material.opacity = (1 - height * 0.75) * (1 - sitAmount) * (1 - swimAmount);
      shadow.visible = shadow.material.opacity > 0.02;
    });
  }

  /**
   * しゃがむ・前かがみ。
   *
   * 腰を落とすだけだと足が床に沈むので、立ち止まっているあいだは両足を
   * その場に置いたまま脚を解き直す（歩いているときは applyGait が同じ腰の
   * 高さで解いている）。上体は背骨と胸に分けて倒す。1 か所で折ると
   * 腰から上が板のように見える。
   */
  function applyCrouch(dt) {
    const k = Math.min(1, dt * 6);
    crouch += (crouchWant - crouch) * k;
    bend += (bendWant - bend) * k;

    // 前かがみは +X まわり（モデルは +Z を向いている）。
    //
    // 背骨だけを曲げても肩はほとんど下がらない。人は物を拾うとき、まず
    // 骨盤ごと前へ倒し（股関節で曲げ）、腰を後ろへ引いて釣り合いを取る。
    // それをしないと、このモデル（肩 1.1m・腕 0.38m）では手が地面から
    // 40cm も上で止まった。骨盤の傾きは立ち止まっているときだけ入れる。
    // 歩きながら骨盤を倒すと、歩容の脚の解き方と噛み合わない。
    const standing = (1 - gait) * (1 - sitAmount);
    const pitch = BEND_ANGLE * 0.5 * bend * standing;
    const back = CROUCH_BACK * smoothstep(0, 1, Math.max(crouch, bend)) * standing;

    const legWeight = standing * smoothstep(0, 0.08, Math.max(crouch, bend));
    if (legWeight > 0.001 && bones.hips) {
      const hipY = hipsRestY - CROUCH_DEPTH * crouch;
      bones.hips.position.y += (hipY - bones.hips.position.y) * legWeight;
      bones.hips.position.z = hipsRestZ - back;
      bones.hips.rotation.x += pitch;
      // 位相 π/2 は立脚のまん中で、足の前後のずれが 0 になる。腰を引いたぶん
      // 足は腰より前にある
      const options = { forward: back, pitch };
      solveLeg('left', Math.PI / 2, bones.hips.position.y, legWeight, options);
      solveLeg('right', Math.PI / 2, bones.hips.position.y, legWeight, options);
    }

    if (bend > 0.001) {
      if (bones.spine) bones.spine.rotation.x += BEND_ANGLE * 0.3 * bend + BEND_ANGLE * 0.5 * bend * (1 - standing);
      if (bones.chest) bones.chest.rotation.x += BEND_ANGLE * 0.2 * bend;
      // 顔は少しだけ起こす。拾うときは手元を見るので起こしすぎない
      if (bones.neck) bones.neck.rotation.x -= BEND_ANGLE * 0.2 * bend;
    }
  }

  /**
   * 首を起こして胸を張る（POSTURE）。寝ているとき・泳いでいるときはしない。
   * 乗り物や遊具では手の位置が決まっているので、胸は動かさず首だけ起こす
   */
  function applyPosture() {
    const w = (1 - napAmount) * (1 - swimAmount) * posture;
    if (w < 0.001 || !bones.neck || !bones.head) return;
    const body = driver ? 0 : w * (1 - lounge) * (1 - bend);
    const spine = POSTURE.spineSit * sitAmount * body;
    const chest = lerp(POSTURE.chestStand, POSTURE.chestSit, sitAmount) * body;
    if (bones.spine) bones.spine.rotation.x += spine;
    if (bones.chest) bones.chest.rotation.x += chest;
    bones.neck.rotation.x -= neckRaise * w;
    bones.head.rotation.x += neckRaise * w - spine - chest;
  }

  /**
   * 投球の体幹と脚。throwing.js が決めた値をそのまま骨に入れる。
   *
   * 捻りは腰・背骨・胸に分ける（腰だけで回すと、脚ごと回って足が滑る）。
   * 脚は「体の正面方向に何 m 踏み出すか」で受け取り、腰を捻っているぶんは
   * cos で割り引いて腰の向きの中で解く。横ずれ（sin 側）は無視している。
   * 捻りは 0.35rad 程度なので、踏み出し 0.3m に対して 10cm 以内に収まる。
   */
  function applyThrow() {
    const p = throwPose;
    if (!p || p.weight < 0.001 || !bones.hips) return;
    const w = p.weight * (1 - sitAmount);

    bones.hips.rotation.y += p.hipsYaw * w;
    if (bones.spine) {
      bones.spine.rotation.y += p.chestYaw * 0.45 * w;
      bones.spine.rotation.x += p.bend * 0.55 * w;
    }
    if (bones.chest) {
      bones.chest.rotation.y += p.chestYaw * 0.55 * w;
      bones.chest.rotation.x += p.bend * 0.45 * w;
    }
    // 顔は投げる相手へ向けたまま。体を捻ったぶん首で戻す
    if (bones.neck) {
      bones.neck.rotation.y -= (p.hipsYaw + p.chestYaw) * 0.6 * w;
      bones.neck.rotation.x -= p.bend * 0.4 * w;
    }
    if (bones.head) bones.head.rotation.y -= (p.hipsYaw + p.chestYaw) * 0.3 * w;

    const hipY = hipsRestY - p.hipDrop;
    bones.hips.position.y += (hipY - bones.hips.position.y) * w;
    bones.hips.position.z = hipsRestZ + p.hipShift * w;
    const c = Math.cos(p.hipsYaw * w);
    for (const side of ['left', 'right']) {
      const foot = p[side];
      solveLeg(side, Math.PI / 2, bones.hips.position.y, w, {
        forward: (foot.forward - p.hipShift) * c,
        lift: foot.lift,
      });
    }
  }

  /**
   * 泳ぐ（スキューバ）：体をほぼまっすぐのまま、前へ 57° 倒す。首と頭を 46° 起こして前を見る
   * （まっすぐ腹ばいで首だけを起こすと、甲羅から首を伸ばした亀のように、背中を反らせて補うとエビぞりに見えた）。
   * 腕は体に沿わせ、脚は左右交互にばた足（膝を少し曲げ、つま先を伸ばす）。体の根元の位置と向きは呼ぶ側が決める
   * （腰の高さ = 根元 + hipsHeight）。正規化ボーンは休止姿勢（T ポーズ）で回転 0：
   * 腰の x 回転 + で頭が +Z（前）へ、下腿の +x で膝が曲がり、足の +x でつま先が下がる
   */
  function applySwim(dt) {
    swimAmount += (swimWant - swimAmount) * Math.min(1, dt * 3);
    if (swimAmount < 0.002 || !bones.hips) return;
    const w = swimAmount;
    const lerpTo = (node, axis, value) => { if (node) node.rotation[axis] += (value - node.rotation[axis]) * w; };
    bones.hips.rotation.x += 1.0 * w;
    bones.hips.rotation.z += Math.sin(swimPhase * 0.5) * 0.04 * w;
    if (bones.spine) bones.spine.rotation.x -= 0.04 * w;
    if (bones.chest) bones.chest.rotation.x -= 0.05 * w;
    if (bones.neck) bones.neck.rotation.x -= (0.4 + neckRaise) * w;      // 首の骨が前へ倒れたモデルは、そのぶんも起こす（POSTURE）
    if (bones.head) bones.head.rotation.x -= (0.4 - neckRaise) * w;
    // 腕：体に沿って足のほうへ（肘を少し曲げる）
    lerpTo(bones.leftUpperArm, 'z', -1.2);
    lerpTo(bones.rightUpperArm, 'z', 1.2);
    lerpTo(bones.leftUpperArm, 'x', 0.22);
    lerpTo(bones.rightUpperArm, 'x', 0.22);
    lerpTo(bones.leftUpperArm, 'y', 0);
    lerpTo(bones.rightUpperArm, 'y', 0);
    // 肘は前（おなか側）へ曲がる。左は -y、右は +y（逆にすると、肘が背中側へ折れて見える）
    lerpTo(bones.leftLowerArm, 'y', -0.3);
    lerpTo(bones.rightLowerArm, 'y', 0.3);
    for (const side of ['left', 'right']) {
      for (const axis of ['x', 'z']) lerpTo(bones[`${side}LowerArm`], axis, 0);
      for (const axis of ['x', 'y', 'z']) lerpTo(bones[`${side}Hand`], axis, 0);      // 手は前腕の先へまっすぐ
    }
    // 脚：ばた足
    for (const [side, off] of [['left', 0], ['right', Math.PI]]) {
      const k = Math.sin(swimPhase + off) * swimKick;
      const upper = bones[`${side}UpperLeg`];
      const lower = bones[`${side}LowerLeg`];
      const foot = bones[`${side}Foot`];
      if (upper) { upper.rotation.set(upper.rotation.x + (0.32 * k - upper.rotation.x) * w, upper.rotation.y * (1 - w), upper.rotation.z * (1 - w)); }
      lerpTo(lower, 'x', 0.08 + 0.3 * Math.max(0, Math.sin(swimPhase + off + 0.9)) * swimKick);
      // つま先を脚の向きへ伸ばす。足の骨の休止の向きはモデル（靴のかかとの高さ）で違うので、脛の延長まであと 5° の所に合わせる
      const toe = bones[`${side}Toes`]?.position;
      const reach = toe ? Math.atan2(toe.z, -toe.y) : 1;      // 脛の延長までの角度（0.83〜1.16）
      lerpTo(foot, 'x', reach - 0.08 - 0.1 * k);             // 蹴るときに水に押されて、足首が少ししなる
    }
  }

  // --- 腕の逆運動学 ---------------------------------------------------------
  const _pq = new THREE.Quaternion();
  const _bq = new THREE.Quaternion();
  const _dq = new THREE.Quaternion();
  const _a = new THREE.Vector3();
  const _b = new THREE.Vector3();
  const _c = new THREE.Vector3();
  const _dir = new THREE.Vector3();
  const _pole = new THREE.Vector3();
  const _goal = new THREE.Vector3();

  /**
   * ボーンを回して、子ボーンへ向かう向きを dir（ワールド、単位ベクトル）に
   * 合わせる。いまの向きからの最小の回転を足すので、腕のねじれは元のまま残る。
   * 正規化ボーンは休止姿勢で回転が 0 なので、子の位置がそのまま骨の向き。
   */
  function aimBone(bone, child, dir, amount) {
    bone.parent.getWorldQuaternion(_pq);
    _bq.copy(_pq).multiply(bone.quaternion);
    _a.copy(child.position).normalize().applyQuaternion(_bq);
    _dq.setFromUnitVectors(_a, dir);
    // slerpQuaternions(IDENTITY, _dq, t) は先に自分を IDENTITY で上書きするので
    // 使えない（実際それで腕がまったく動かなかった）。自分から IDENTITY へ寄せる
    if (amount < 1) _dq.slerp(IDENTITY, 1 - amount);
    _bq.premultiply(_dq);
    bone.quaternion.copy(_pq.invert().multiply(_bq));
    bone.updateMatrixWorld(true);
  }

  /**
   * 片腕を、手首が target に来るように解く（肩-肘-手首の 2 関節）。
   *
   * 肘は下・外・少し後ろへ逃がす。ボールを受ける腕は肘が体の脇へ下がって
   * いるので、そちらに曲がるように極（pole）を置く。
   */
  function solveArm(side, target, amount, poleOverride = null) {
    const upper = bones[`${side}UpperArm`];
    const lower = bones[`${side}LowerArm`];
    const hand = bones[`${side}Hand`];
    if (!upper || !lower || !hand) return;

    const a = lower.position.length();
    const b = hand.position.length();
    // target は手のひらの中心。手首は曲げないので、手のひらは前腕の延長 7cm 先にある。
    // 「前腕 + 手のひら」を 1 本の骨（長さ b + 0.07）として、その先を target に合わせて解く。
    // 以前は手首を「肩→target の向きに 7cm 手前」に置いていて、肘を曲げて棒を握るときに
    // 手のひらが 6〜13cm ずれ、握っていないように見えた（くり返し解き直しても収束しなかった）
    solveTwoBone(side, upper, lower, hand, a, b + 0.07, target, amount, poleOverride);
  }

  /**
   * 棒を握る腕。拳の穴（握った指の輪の中心）が target に、穴の向き（親指の側）が axis に
   * そろうように、手首の位置と手の向きを決める。
   *
   * 正規化ボーンの手は、休止姿勢で 左手の指が +X・右手の指が -X、手のひらは -Y、親指は +Z
   * （指は Z まわりに曲がるので、拳の穴は Z 向き）。握る向き F は肩から棒への向き（axis に
   * 直角な成分）にして、手首がなるべく曲がらないようにする。手のひら P は F と axis から
   * 決まる（左手 P = F × axis、右手 P = axis × F）。穴の中心は、棒の太さとその子の手から決める
   * （gripOf。骨が足りない手のときだけ GRIP_HOLE）
   */
  const GRIP_HOLE = { along: 0.052, palm: 0.018, up: 0 };
  const gripHole = (side) => (holding[side].on ? holding[side].hole : GRIP_HOLE);
  const _gUp = new THREE.Vector3(0, 1, 0);
  const _gS = new THREE.Quaternion();
  /** 指の付け根の線が棒にそろうように、こぶしを少し傾ける（握る手の向き q に掛ける） */
  const slantGrip = (side, q) => q.multiply(_gS.setFromAxisAngle(_gUp, -(holding[side].on ? holding[side].slant : 0)));
  const _gF = new THREE.Vector3();
  const _gP = new THREE.Vector3();
  const _gT = new THREE.Vector3();
  const _gW = new THREE.Vector3();
  const _gM = new THREE.Matrix4();
  const _gQ = new THREE.Quaternion();
  const _gX = new THREE.Vector3();
  const _gY = new THREE.Vector3();
  function solveGrip(side, target, axis, amount, poleOverride, along = null) {
    const upper = bones[`${side}UpperArm`];
    const lower = bones[`${side}LowerArm`];
    const hand = bones[`${side}Hand`];
    if (!upper || !lower || !hand) return;
    _gT.copy(axis);
    upper.getWorldPosition(_a);
    if (along && holding[side].on && hands[side].lean === null) {
      // 前腕が棒に対して斜めなら、棒を手のひらの中で斜めに通す
      hand.getWorldPosition(_hgL).sub(lower.getWorldPosition(_c)).normalize();
      const rise = Math.asin(clamp(_hgL.dot(axis), -1, 1)) - (Math.abs(holding[side].slant) - holding[side].lean);
      holding[side].want += (clamp(rise - clamp(rise, -GRIP.spare, GRIP.spare), -0.3, 0.6) - holding[side].want) * 0.1;
    }
    if (along) _gF.copy(along); else _gF.subVectors(target, _a);
    _gF.addScaledVector(_gT, -_gF.dot(_gT));
    if (_gF.lengthSq() < 1e-6) _gF.set(Math.sin(yaw), 0, Math.cos(yaw));
    _gF.normalize();
    if (side === 'left') _gP.crossVectors(_gF, _gT); else _gP.crossVectors(_gT, _gF);
    const hole = gripHole(side);
    _gW.copy(target).addScaledVector(_gF, -hole.along).addScaledVector(_gP, -hole.palm).addScaledVector(_gT, -hole.up);
    solveTwoBone(side, upper, lower, hand, lower.position.length(), hand.position.length(), _gW, amount, poleOverride);
    if (along) hingeElbow(upper, lower, hand, amount);
    // 手の向き：X = 指（左）/ 指の逆（右）、Y = 手の甲（-P）、Z = 親指（axis）
    _gX.copy(_gF).multiplyScalar(side === 'left' ? 1 : -1);
    _gY.copy(_gP).negate();
    _gM.makeBasis(_gX, _gY, _gT);
    slantGrip(side, _gQ.setFromRotationMatrix(_gM));
    hand.parent.getWorldQuaternion(_pq);
    _bq.copy(_pq).invert().multiply(_gQ);
    const limit = hands[side].wrist;
    if (limit) bendLimit(_bq, hand, limit);
    hand.quaternion.slerp(_bq, amount);
    hand.updateMatrixWorld(true);
    if (along || limit) shareTwist(upper, lower, hand, 0);
  }

  /** 手の向き q（前腕から見たもの）の、手首の曲がりを limit（rad）までにする。前腕のまわりのねじれは変えない */
  const _blT = new THREE.Quaternion();
  const _blA = new THREE.Vector3();
  function bendLimit(q, hand, limit) {
    _blA.copy(hand.position).normalize();
    const d = q.x * _blA.x + q.y * _blA.y + q.z * _blA.z;
    if (d * d + q.w * q.w < 1e-6) return;
    _blT.set(_blA.x * d, _blA.y * d, _blA.z * d, q.w).normalize();
    q.multiply(_gS.copy(_blT).invert());                  // 残りが手首の曲がり
    const bend = 2 * Math.acos(Math.min(1, Math.abs(q.w)));
    if (bend > limit) q.slerp(IDENTITY, 1 - limit / bend);
    q.multiply(_blT);
  }

  /**
   * 体の脇に下がった鎖を握る腕（ブランコ）。solveGrip と同じ拳で、手の向きだけ前腕にそろえる。
   * solveGrip は「肩から棒への向き」に指を向けるので、鎖が肩の真横に来ると手だけが外を向き、手首が 129 度折れていた。
   * 指は前を向くところから始めて、解いた前腕の向きへ寄せ（体の前から外へ HANG.out・内へ HANG.in まで）、
   * 前腕の上がり下がりは、鎖を手のひらの中で斜めに通して（holding の lean）逃がす。拳そのものは HANG.tilt までしか傾けない。肘は体の後ろ・下へ引く
   */
  const HANG = { out: 0.3, in: 0.7, tilt: 0.02 };
  const _hgF = new THREE.Vector3();
  const _hgS = new THREE.Vector3();
  const _hgL = new THREE.Vector3();
  const _hgT = new THREE.Vector3();
  const _hgPole = new THREE.Vector3();
  const _hgU = new THREE.Quaternion();
  const _hgLq = new THREE.Quaternion();
  function solveHang(side, target, axis, amount, outMax = HANG.out, elbow = null) {
    const upper = bones[`${side}UpperArm`];
    const lower = bones[`${side}LowerArm`];
    const hand = bones[`${side}Hand`];
    if (!upper || !lower || !hand) return;
    const out = side === 'left' ? 1 : -1;
    const sn = Math.sin(yaw);
    const c = Math.cos(yaw);
    // 鎖に直角な面の、前（_hgF）と体の外（_hgS）
    _hgF.set(sn, 0, c).addScaledVector(axis, -(sn * axis.x + c * axis.z)).normalize();
    _hgS.crossVectors(axis, _hgF).multiplyScalar(out);
    // 前へ振れて鎖が後ろへ倒れたときは、肘を外へ逃がす（後ろへ張ったままだと、前腕が鎖と平行になって手首が折れる。
    // 下げると、肘が胴の中へ入る）
    const wide = 0.3 + 0.45 * Math.max(0, _hgF.y);
    if (elbow) _hgPole.copy(elbow);
    else _hgPole.set(c * out * wide - sn * 0.8, -0.75, -sn * out * wide - c * 0.8);
    _gF.copy(_hgF);
    _hgT.copy(axis);
    const upperQ = _hgU.copy(upper.quaternion);
    const lowerQ = _hgLq.copy(lower.quaternion);
    const hole = gripHole(side);
    for (let i = 0; i < 4; i++) {
      upper.quaternion.copy(upperQ);
      lower.quaternion.copy(lowerQ);
      upper.updateMatrixWorld(true);
      if (side === 'left') _gP.crossVectors(_gF, _hgT); else _gP.crossVectors(_hgT, _gF);
      _gW.copy(target).addScaledVector(_gF, -hole.along).addScaledVector(_gP, -hole.palm).addScaledVector(_hgT, -hole.up);
      solveTwoBone(side, upper, lower, hand, lower.position.length(), hand.position.length(), _gW, amount, _hgPole);
      if (i === 3) break;
      hand.getWorldPosition(_hgL).sub(lower.getWorldPosition(_c)).normalize();
      const turn = clamp(Math.atan2(_hgL.dot(_hgS), Math.max(0.05, _hgL.dot(_hgF))), -HANG.in, outMax);
      const lift = Math.asin(clamp(_hgL.dot(axis), -1, 1)) - holding[side].slant * out;
      if (i === 2 && holding[side].on) holding[side].want += (clamp(holding[side].lean + lift - clamp(holding[side].lean + lift, -GRIP.spare, GRIP.spare), -0.3, 0.6) - holding[side].want) * 0.06;
      const rise = clamp(lift, -HANG.tilt, HANG.tilt);
      _gF.copy(_hgF).multiplyScalar(Math.cos(turn)).addScaledVector(_hgS, Math.sin(turn));
      // 拳を、指の向きが前腕の上がり下がりにつくように傾ける
      _hgT.copy(axis).multiplyScalar(Math.cos(rise)).addScaledVector(_gF, -Math.sin(rise));
      _gF.multiplyScalar(Math.cos(rise)).addScaledVector(axis, Math.sin(rise));
    }
    // 体の横の棒：肘の先は、前腕と反対の側（_pole と上腕が平行に近く、そこからは決められない）
    if (outMax > HANG.out) _pole.copy(_hgL).negate();
    hingeElbow(upper, lower, hand, amount);
    _gX.copy(_gF).multiplyScalar(out);
    _gY.copy(_gP).negate();
    _gM.makeBasis(_gX, _gY, _hgT);
    slantGrip(side, _gQ.setFromRotationMatrix(_gM));
    hand.parent.getWorldQuaternion(_pq);
    _bq.copy(_pq).invert().multiply(_gQ);
    hand.quaternion.slerp(_bq, amount);
    hand.updateMatrixWorld(true);
    shareTwist(upper, lower, hand, 0);
  }

  /**
   * 平手で置く：手のひらの中心を target に、指を fingers の向きへ、手のひらを下へ（台に置いたブリッジの手）。
   * 手首は手のひらの中心から指の逆へ 7cm（palmOf と同じ）
   */
  const _fX = new THREE.Vector3();
  const _fY = new THREE.Vector3(0, 1, 0);
  const _fZ = new THREE.Vector3();
  function solveFlat(side, target, fingers, amount, poleOverride, roll = 0) {
    const upper = bones[`${side}UpperArm`];
    const lower = bones[`${side}LowerArm`];
    const hand = bones[`${side}Hand`];
    if (!upper || !lower || !hand) return;
    _gW.copy(target).addScaledVector(fingers, -0.07);
    const bench = hands.active ? smoothstep(0, 1, benchK[side]) : 0;
    solveTwoBone(side, upper, lower, hand, lower.position.length(), hand.position.length(), _gW, amount, bench > 0 ? benchPole(side, poleOverride, bench) : poleOverride, hands.active ? elbowTurn[side] : null);
    if (bench > 0) hingeElbow(upper, lower, hand, bench * amount);
    // 手の向き：休止姿勢は左手の指が +X・右手の指が -X、手のひらが -Y、親指が +Z
    _fX.copy(fingers).multiplyScalar(side === 'left' ? 1 : -1);
    _fY.set(-fingers.z * roll, 1, fingers.x * roll);      // 手の横（fingers.z, -fingers.x）へ roll だけ上がる面に、手のひらを合わせる
    _fZ.crossVectors(_fX, _fY).normalize();
    _fY.crossVectors(_fZ, _fX);          // 指先を少し上げて置くとき（台につく手）も、軸を直角に保つ
    _gM.makeBasis(_fX, _fY, _fZ);
    _gQ.setFromRotationMatrix(_gM);
    hand.parent.getWorldQuaternion(_pq);
    _bq.copy(_pq).invert().multiply(_gQ);
    hand.quaternion.slerp(_bq, amount);
    hand.updateMatrixWorld(true);
    shareTwist(upper, lower, hand, (1 - bench) / 3);
  }

  /**
   * 台に手をつく腕の、肘の先を向ける向き：体の後ろ、少し外。
   * ふだんの「外・下・少し後ろ」だと、かがんで肩が手より前へ出たときに、腕に直角な成分が前を向き、肘が逆へ折れた
   */
  const _bpA = new THREE.Vector3();
  const _bpB = new THREE.Vector3();
  function benchPole(side, base, k) {
    const out = side === 'left' ? 1 : -1;
    const sn = Math.sin(yaw);
    const c = Math.cos(yaw);
    if (base) _bpA.copy(base);
    else _bpA.set(c * out * 0.55 - sn * 0.25, -1, -sn * out * 0.55 - c * 0.25);
    return _bpA.lerp(_bpB.set(c * out * 0.5 - sn, 0, -sn * out * 0.5 - c), k);
  }

  /**
   * 上腕を自分の軸のまわりに回して、肘の先（休止姿勢の -Z）を今の曲がる面（solveTwoBone の _pole）に合わせ、前腕はその面の中だけで曲げる。
   * 肩から手への向きだけで解くと、肘の内側が正面を向かないまま、横へ折れて見えた
   */
  const _heX = new THREE.Vector3();
  const _heZ = new THREE.Vector3();
  const _heP = new THREE.Vector3();
  const _heQ = new THREE.Quaternion();
  function hingeElbow(upper, lower, hand, k) {
    upper.getWorldQuaternion(_heQ);
    _heX.copy(lower.position).normalize().applyQuaternion(_heQ);
    _heZ.set(0, 0, -1).applyQuaternion(_heQ);
    _heZ.addScaledVector(_heX, -_heZ.dot(_heX)).normalize();
    _heP.copy(_pole).addScaledVector(_heX, -_pole.dot(_heX)).normalize();
    const turn = Math.atan2(_heX.dot(_bpB.crossVectors(_heZ, _heP)), _heZ.dot(_heP));
    upper.quaternion.multiply(_heQ.setFromAxisAngle(_heX.copy(lower.position).normalize(), turn * k));
    lower.quaternion.slerp(IDENTITY, k);
    upper.updateMatrixWorld(true);
    lower.getWorldPosition(_c);
    _b.subVectors(_goal, _c).normalize();
    aimBone(lower, hand, _b, k);
  }

  /**
   * 手の向きを決めたあとの、前腕のまわりのねじれを、上腕（up の割合）・前腕・手首に分ける（骨の位置と手の向きは変えない）。
   * 手首だけに 60 度入っていて、手首が細くよじれて見えた。人の腕も、手のひらを返すときは前腕と肩が回る。
   * 台に手をつく腕は、上腕の向きを肘に合わせてあるので、前腕と手首だけで分ける
   */
  const _twA = new THREE.Vector3();
  const _twQ = new THREE.Quaternion();
  const _twU = new THREE.Quaternion();
  const _twL = new THREE.Quaternion();
  const _twH = new THREE.Quaternion();
  function shareTwist(upper, lower, hand, up) {
    const q = hand.quaternion;
    _twA.copy(hand.position).normalize();
    let twist = 2 * Math.atan2(q.x * _twA.x + q.y * _twA.y + q.z * _twA.z, q.w);
    twist = angleDelta(twist, 0);
    if (Math.abs(twist) < 0.02) return;
    upper.getWorldQuaternion(_twU);
    lower.getWorldQuaternion(_twL);
    hand.getWorldQuaternion(_twH);
    _twL.multiply(_twQ.setFromAxisAngle(_twA, twist * (1 + up) / 2));
    _twU.multiply(_twQ.setFromAxisAngle(_twA.copy(lower.position).normalize(), twist * up));
    upper.quaternion.copy(upper.parent.getWorldQuaternion(_pq).invert()).multiply(_twU);
    lower.quaternion.copy(_twU.invert()).multiply(_twL);
    hand.quaternion.copy(_twL.invert()).multiply(_twH);
    upper.updateMatrixWorld(true);
  }

  /**
   * 肘の向き（_pole）が、腕（_dir）のまわりを急に回らないようにする。
   * 姿勢を移る途中で、肘を逃がす向きが腕の向きとほぼ重なると、肘が 1 コマで 5cm 飛んでいた。前のコマの向きは体から見て覚える
   */
  const elbowTurn = { left: { v: new THREE.Vector3(), at: -1 }, right: { v: new THREE.Vector3(), at: -1 } };
  const ELBOW_TURN_RATE = 4;      // rad/秒
  const _epP = new THREE.Vector3();
  const _epC = new THREE.Vector3();
  function easePole(turn) {
    const dt = elapsed - turn.at;
    turn.at = elapsed;
    if (dt >= 0 && dt < 0.2) {
      _epP.copy(turn.v).applyAxisAngle(_epC.set(0, 1, 0), yaw);
      _epP.addScaledVector(_dir, -_epP.dot(_dir));
      if (_epP.lengthSq() > 1e-4) {
        _epP.normalize();
        const a = Math.atan2(_dir.dot(_epC.crossVectors(_epP, _pole)), _epP.dot(_pole));
        const step = ELBOW_TURN_RATE * dt;
        if (Math.abs(a) > step) _pole.copy(_epP).applyAxisAngle(_dir, Math.sign(a) * step);
      }
    }
    turn.v.copy(_pole).applyAxisAngle(_epC.set(0, 1, 0), -yaw);
  }

  /** 肩-肘の 2 関節を、先の骨（長さ b。前腕 + 手のひら）の先が wrist に来るように解く */
  function solveTwoBone(side, upper, lower, hand, a, b, wrist, amount, poleOverride, turn = null) {
    upper.getWorldPosition(_a);
    _dir.subVectors(wrist, _a);
    const d = clamp(_dir.length(), Math.abs(a - b) + 0.01, (a + b) * (hands.active ? 0.985 + 0.011 * smoothstep(0, 1, benchK[side]) : 0.985));      // 台につく手は、肘を伸ばしきってよい
    _dir.normalize();
    _goal.copy(_a).addScaledVector(_dir, d);

    // モデルは +Z を向き、左手が +X にある。これをいまの体の向きへ回す
    const outward = side === 'left' ? 1 : -1;
    if (poleOverride) _pole.copy(poleOverride);
    else _pole.set(Math.cos(yaw) * outward * 0.55 - Math.sin(yaw) * 0.25, -1, -Math.sin(yaw) * outward * 0.55 - Math.cos(yaw) * 0.25);
    _pole.addScaledVector(_dir, -_pole.dot(_dir));
    if (_pole.lengthSq() < 1e-6) _pole.set(0, -1, 0);
    _pole.normalize();
    if (turn) easePole(turn);

    const cosA = clamp((a * a + d * d - b * b) / (2 * a * d), -1, 1);
    const alpha = Math.acos(cosA);
    _b.copy(_dir).multiplyScalar(Math.cos(alpha)).addScaledVector(_pole, Math.sin(alpha));
    aimBone(upper, lower, _b, amount);

    lower.getWorldPosition(_c);
    _b.subVectors(_goal, _c).normalize();
    aimBone(lower, hand, _b, amount);
  }

  /**
   * 両手のひらのあいだの点。手首から前腕の向きに 7cm 先が手のひらの中心。
   * 手首どうしの中点だと、下へ手を伸ばしたときに 7cm 届かない計算になる。
   */
  function palmOf(side, out) {
    if (hands.active && hands[side].axis && holding[side].on) {      // 握っている手は、拳の穴の中心
      const { slant, hole } = holding[side];
      const sign = side === 'left' ? 1 : -1;
      const s = slant * sign;
      out.set(sign * (Math.cos(s) * hole.along + Math.sin(s) * hole.up), -hole.palm, Math.cos(s) * hole.up - Math.sin(s) * hole.along);
      bones[`${side}Hand`].getWorldQuaternion(_pq);
      return out.applyQuaternion(_pq).add(bones[`${side}Hand`].getWorldPosition(_a));
    }
    bones[`${side}Hand`].getWorldPosition(_a);
    bones[`${side}LowerArm`].getWorldPosition(_b);
    _b.subVectors(_a, _b).normalize();
    return out.copy(_a).addScaledVector(_b, 0.07);
  }

  function palmCenter(out) {
    out.set(0, 0, 0);
    for (const side of ['left', 'right']) {
      bones[`${side}Hand`].getWorldPosition(_a);
      bones[`${side}LowerArm`].getWorldPosition(_b);
      _b.subVectors(_a, _b).normalize();
      out.add(_a).addScaledVector(_b, 0.07);
    }
    return out.multiplyScalar(0.5);
  }

  /** 両手を armTarget へ伸ばし、両手のあいだの点（catchPoint）を出す */
  /**
   * 座っているときの腕。腕組み・お腹の上で手を重ねる・寝ている腕は、角度を
   * 並べて合わせ込むより、手を置く場所を決めて IK で解くほうが体格に左右されない。
   * 手の置き場所は胸・腰・頭のボーンから、体の向き（yaw）で前後左右を決める。
   */
  const _seatA = new THREE.Vector3();
  const _seatB = new THREE.Vector3();
  const _poleL = new THREE.Vector3();
  const _poleR = new THREE.Vector3();
  /**
   * 膝の上の布（スカートや腿）の高さを測り、手がその上に出るのに要る高さを返す。
   * ふくらんだスカート（白いワンピースの子）では、決め打ちの高さだと手首から先が布の中へ入ってしまう。
   * 布の頂点は最初に一度だけ選ぶ。全部を 1 コマで測ると VR でカクつくので、LAP_VERTS_PER_FRAME 個ずつ測り、手はなめらかに動かす
   */
  let lapVerts = null;
  let lapTris = null;
  let lapPos = null;
  /** 手の表面を布から浮かせる高さ（m） */
  const SKIN_CLEARANCE = 0.003;
  // 手ごとの、布の上へ出す高さ（want：測った値、lift：なめらかに動かした今の値、recent：最近の測った値。いちばん高いものに合わせる）
  const lapOf = Object.fromEntries(['left', 'right'].map((side) => [side, { want: 0, lift: 0, recent: [], at: new THREE.Vector3(), slope: 0, slopeWant: 0, roll: 0, rollWant: 0, down: false }]));
  let lapSamples = null;   // 測っている途中の点（null なら次のコマで測り始める）
  let lapCursor = 0;
  let lapLastAt = 0;
  const _lapP = new THREE.Vector3();
  const _lapE = new THREE.Vector3();
  const _lapInv = new THREE.Matrix4();
  const _lapM = new THREE.Matrix4();
  function collectLapVerts() {
    lapVerts = [];
    const tris = [];
    const front = vrm.meta?.metaVersion === '1';      // 手を置くのは体の前か横なので、後ろの布は測らない（VRM 1.0 は +Z が前）
    vrm.scene.traverse((m) => {
      if (!m.isSkinnedMesh || !m.skeleton) return;
      const idx = m.geometry.attributes.skinIndex;
      const wt = m.geometry.attributes.skinWeight;
      if (!idx || !wt) return;
      const lap = m.skeleton.bones.map((b) => /hips|upperleg|upper_leg|skirt|^hem(front$|back$|sway_)/i.test(b?.name ?? ''));
      // 膝に手を置く子のために、膝のすぐ下までも測る
      const shins = ['leftLowerLeg', 'rightLowerLeg'].map((n) => vrm.humanoid.getRawBoneNode(n));
      const shin = m.skeleton.bones.map((b) => shins.includes(b));
      const knee = shin.indexOf(true);
      const kneeY = knee < 0 ? Infinity : _lapM.copy(m.skeleton.boneInverses[knee]).invert().elements[13];
      const rest = m.geometry.attributes.position;
      const picked = new Set();      // 複数の材質の部品は、同じ頂点を共有していることがある
      for (let i = 0; i < idx.count; i++) {
        let w = 0;
        for (let k = 0; k < 4; k++) if (lap[idx.getComponent(i, k)] || (shin[idx.getComponent(i, k)] && rest.getY(i) > kneeY - 0.09)) w += wt.getComponent(i, k);
        if (w > 0.6) picked.add(i);
      }
      const at = new Map();
      const pos = m.geometry.attributes.position;
      for (const i of picked) if (!front || pos.getZ(i) > -0.04) { at.set(i, lapVerts.length); lapVerts.push([m, i]); }
      const index = m.geometry.index;
      const count = index ? index.count : pos.count;
      const groups = Array.isArray(m.material) ? m.geometry.groups : [{ start: m.geometry.drawRange.start, count: Math.min(m.geometry.drawRange.count, count) }];
      for (const g of groups) {
        for (let k = g.start; k + 2 < Math.min(count, g.start + g.count); k += 3) {
          const tri = [0, 1, 2].map((q) => at.get(index ? index.getX(k + q) : k + q));
          if (tri.every((q) => q !== undefined)) tris.push(...tri);
        }
      }
    });
    lapTris = new Uint32Array(tris);
    lapPos = new Float32Array(lapVerts.length * 3);
  }
  /** 手から 15cm までの布の頂点。手が動かないあいだは、ここだけ測り直す（布の細かい子では、全部だと 1 回りに 1 秒近くかかる） */
  let lapNear = null;
  const lapNearAt = [];
  function findNearCloth() {
    lapNear = [];
    lapNearAt.length = 0;
    for (const q of lapSamples) if (q.tag === 'palm' || q.t > 0.3) lapNearAt.push({ side: q.side, tag: q.tag, x: q.x, z: q.z });
    for (let n = 0; n < lapVerts.length; n++) {
      const x = lapPos[n * 3];
      const z = lapPos[n * 3 + 2];
      if (lapSamples.some((q) => (x - q.x) ** 2 + (z - q.z) ** 2 < 0.15 * 0.15)) lapNear.push(n);
    }
  }
  /** 測り終えた頂点の三角形から、それぞれの点の真下・真上にある、いちばん上の面の高さを出す（点の近さで見積もると、数 cm の余裕が要り、手が浮く） */
  function measureLapTops() {
    let x0 = Infinity;
    let x1 = -Infinity;
    let z0 = Infinity;
    let z1 = -Infinity;
    for (const q of lapSamples) { x0 = Math.min(x0, q.x); x1 = Math.max(x1, q.x); z0 = Math.min(z0, q.z); z1 = Math.max(z1, q.z); }
    const P = lapPos;
    for (let k = 0; k < lapTris.length; k += 3) {
      const a = lapTris[k] * 3;
      const b = lapTris[k + 1] * 3;
      const c = lapTris[k + 2] * 3;
      const ax = P[a];
      const bx = P[b];
      const cx = P[c];
      if ((ax < x0 && bx < x0 && cx < x0) || (ax > x1 && bx > x1 && cx > x1)) continue;
      const az = P[a + 2];
      const bz = P[b + 2];
      const cz = P[c + 2];
      if ((az < z0 && bz < z0 && cz < z0) || (az > z1 && bz > z1 && cz > z1)) continue;
      const det = (bz - cz) * (ax - cx) + (cx - bx) * (az - cz);
      if (Math.abs(det) < 1e-10) continue;
      const tx0 = Math.min(ax, bx, cx);
      const tx1 = Math.max(ax, bx, cx);
      const tz0 = Math.min(az, bz, cz);
      const tz1 = Math.max(az, bz, cz);
      for (const q of lapSamples) {
        if (q.x < tx0 || q.x > tx1 || q.z < tz0 || q.z > tz1) continue;
        const s = ((bz - cz) * (q.x - cx) + (cx - bx) * (q.z - cz)) / det;
        const t = ((cz - az) * (q.x - cx) + (ax - cx) * (q.z - cz)) / det;
        if (s < 0 || t < 0 || s + t > 1) continue;
        const y = s * P[a + 1] + t * P[b + 1] + (1 - s - t) * P[c + 1];
        if (y > q.top) q.top = y;
      }
    }
  }
  /**
   * 布がふくらんでいるほど、手を膝のほうへ出す量。座っているあいだは増えるだけで戻さない。
   * 戻すと、手が前へ出る → 下の布が低くなる → 手が戻る、を繰り返して、手が上下に揺れ続ける（ドレスの子で 3.4cm）
   */
  let lapAhead = 0;
  function lapForward() {
    if (elapsed - lapLastAt > 0.5) { lapAhead = 0; lapOf.left.recent = []; lapOf.right.recent = []; lapSamples = null; }   // 座り直した
    lapAhead = Math.max(lapAhead, Math.min(0.12, Math.max(lapOf.left.lift, lapOf.right.lift) * 1.2));
    return lapAhead;
  }
  /** targets：[手, 手のひらの点, 平手なら指の向き]。手ごとの高さは lapOf に入り、返すのはそのうち高いほう */
  function clothLift(targets) {
    if (!lapVerts) collectLapVerts();
    // 測るのに何コマもかかるので、体から見た位置で比べる。ワールドの位置で比べると、ゴンドラやセスナが上下したぶんだけ測り違えて、手が上下に動き続ける
    _lapInv.copy(group.matrixWorld).invert();
    if (!lapSamples && lapPause > 0) { lapPause--; return settleLap(targets); }
    if (!lapSamples) {
      // 手のひらと、そこからひじへ向かう前腕の上の点（t：0 手のひら 〜 1 ひじ）
      lapSamples = [];
      lapCursor = 0;
      let near = false;       // 手が目標の所に来ているか。来ていれば表面で測るので、手のひらの点の余裕は要らない
      const add = (side, t, clear, raised = null, tag = '', d = 0, e = 0, press = 0, finger = -1) => { _lapP.applyMatrix4(_lapInv); lapSamples.push({ side, t, tag, d, e, finger, raised: raised ?? 0, clear: raised === null ? clear * LAP_CLEARANCE * (near && t === 0 ? 0.2 : 1) : SKIN_CLEARANCE - press, x: _lapP.x, y: _lapP.y - (raised ?? 0), z: _lapP.z, top: -Infinity }); };
      for (const [side, p, fingers] of targets) {
        rawHand(side).getWorldPosition(_lapE);
        near = Math.hypot(_lapE.x - p.x, _lapE.z - p.z) < 0.15;
        // 手を別の所へ動かしているあいだは、前の場所の高さを引きずらない
        _lapP.copy(p).applyMatrix4(_lapInv);
        if (Math.hypot(_lapP.x - lapOf[side].at.x, _lapP.z - lapOf[side].at.z) > 0.012) { lapOf[side].recent = []; lapCurl[side].tries.fill(0); }
        lapOf[side].at.copy(_lapP);
        // 遊びの側が置く所を決めた手（シート・窓の手すり）は下げない
        lapOf[side].down = Boolean(fingers) && !(hands.active && hands[side].flat && (hands[side].aside || !(hands[side].ahead > 0)));
        bones[`${side}LowerArm`].getWorldPosition(_lapE);
        // 腰の横に下ろした腕は、腿や腰の布のすぐわきを通る。前腕の下を測ると、手まで腰の高さへ上がる
        for (const t of hands.active && hands[side].aside ? [0] : fingers ? [0, 0.2, 0.4] : [-0.12, 0, 0.2, 0.4]) { _lapP.lerpVectors(p, _lapE, t); add(side, t, t > 0 ? 1 : 0.8, null, t === 0 ? 'palm' : 'arm'); }
        // 平手で置く手は、伸ばした指の下も測る
        if (fingers) for (const d of [0.05, 0.09]) { _lapP.copy(p).addScaledVector(fingers, d); add(side, 0, 0.6, null, d > 0.08 ? 'tip' : 'mid', d * Math.hypot(fingers.x, fingers.z)); }
        // 手のひらの付け根と、左右の縁
        if (fingers) {
          for (const [d, e] of [[-0.05, 0], [-0.03, 0.03], [-0.03, -0.03], [0.02, 0.035], [0.02, -0.035]]) {
            _lapP.copy(p).addScaledVector(fingers, d);
            _lapP.x += fingers.z * e;
            _lapP.z -= fingers.x * e;
            add(side, 0, 0.9, null, 'edge', d * Math.hypot(fingers.x, fingers.z), e * Math.hypot(fingers.x, fingers.z));
          }
        }
        // 手が着いていれば、手の表面そのものの下を測る（指の開き・曲がり・太さは子によって違う）。
        // 表面の高さにはもう持ち上げたぶんが入っているので、引いておく（raised）
        if (near) {
          const soft = lapOf[side].down;
          for (const [m, i, thumb, finger] of handSkinOf(side)) {
            m.getVertexPosition(i, _lapP).applyMatrix4(m.matrixWorld);
            add(side, 0, 0, lapOf[side].lift, 'skin', 0, 0, soft ? SKIN_CLEARANCE + (thumb ? LAP_PRESS.thumb : LAP_PRESS.palm) : 0, soft ? (thumb ? 4 : finger) : -1);
          }
        }
      }
    }
    if (lapNear && lapCursor === 0) {
      for (const q of lapSamples) {
        if (q.tag !== 'palm') continue;
        const was = lapNearAt.find((c) => c.side === q.side && c.tag === 'palm');
        if (!was || Math.hypot(was.x - q.x, was.z - q.z) > 0.05) { lapNear = null; break; }
      }
    }
    const total = lapNear ? lapNear.length : lapVerts.length;
    const end = Math.min(total, lapCursor + Math.max(LAP_VERTS_PER_FRAME, Math.min(2000, total / 16)));
    for (; lapCursor < end; lapCursor++) {
      const n = lapNear ? lapNear[lapCursor] : lapCursor;
      const [m, i] = lapVerts[n];
      m.getVertexPosition(i, _lapP).applyMatrix4(_lapM.multiplyMatrices(_lapInv, m.matrixWorld));
      lapPos[n * 3] = _lapP.x;
      lapPos[n * 3 + 1] = _lapP.y;
      lapPos[n * 3 + 2] = _lapP.z;
    }
    if (lapCursor >= total) {
      measureLapTops();
      if (!lapNear) findNearCloth();
      else if (lapSamples.every((q) => q.tag !== 'palm' || lapOf[q.side].recent.length > 1)) lapPause = 4;      // 落ち着いたら、たまに測ればよい
      for (const side of new Set(lapSamples.map((q) => q.side))) {
        const o = lapOf[side];
        // 平手は、布が低ければ下げて、布に触れさせる（o.down）
        o.by = '';
        let want = o.down && lapSamples.some((q) => q.side === side && q.top > -Infinity) ? -0.2 : 0;
        for (const q of lapSamples) {
          if (q.side !== side || q.top === -Infinity || q.finger >= 0) continue;
          const up = (q.top + q.clear - q.y) / (1 - Math.max(0, q.t));
          if (up > want) { want = up; o.by = q.tag || 'finger'; }
        }
        // 指は、手の高さではなく曲げ具合で布に合わせる。曲げた指先で手を支えると、手のひらが 3〜5cm 浮いた。反らせても足りないときだけ、手を上げる
        for (let f = 0; f < 5; f++) {
          let gap = Infinity;
          for (const q of lapSamples) if (q.side === side && q.finger === f && q.top > -Infinity) gap = Math.min(gap, q.y + q.raised - q.top);
          if (gap === Infinity) continue;
          const c = lapCurl[side];
          const off = gap - LAP_FINGER.gap;
          // 布に合ったら（または何度か合わせたら）、そこで止めておく。布は小さく揺れ続けるので、毎回合わせ直すと指がいつまでも動く。
          // 大きくずれたままのとき（続けて 3 回）だけ、合わせ直す
          if (c.tries[f] >= LAP_FINGER.tries) {
            c.off[f] = off > 0.014 || off < -0.008 ? c.off[f] + 1 : 0;
            if (c.off[f] < 3) continue;
            c.tries[f] = LAP_FINGER.tries - 4;
          }
          c.off[f] = 0;
          c.tries[f] = Math.abs(off) < 0.004 ? LAP_FINGER.tries : c.tries[f] + 1;
          if (f === 4) {
            if (c.now[4] > LAP_PRESS.liftMax - 0.05 && -gap > LAP_PRESS.thumb && o.lift - gap - LAP_PRESS.thumb > want) { want = o.lift - gap - LAP_PRESS.thumb; o.by = 'thumb'; }
            if (off < -0.002 || off > 0.01) c.want[4] = clamp(c.now[4] - clamp(off * 10, -0.25, 0.1), 0, LAP_PRESS.liftMax);
            continue;
          }
          if (off < -0.004 && c.now[f] < LAP_FINGER.min + 0.03 && o.lift - off > want) { want = o.lift - off; o.by = 'finger'; }
          if (Math.abs(off) > 0.002) c.want[f] = clamp(c.now[f] + clamp(off * 7, -0.25, 0.15), LAP_FINGER.min, LAP_FINGER.max);
        }
        o.recent.push(Math.min(want, 0.20));
        if (o.recent.length > 5) o.recent.shift();
        want = Math.max(...o.recent);
        // 手を動かすと、下にある布の高さも変わる。少しの違いで追いかけると、手がいつまでも落ち着かない
        if (Math.abs(want - o.want) > (want > o.want ? 0.003 : 0.007)) o.want = want;
        // 腿は膝へ向かって下がり、左右にも丸い。手のひらを、手の下の布に当てはめた面の傾き（前後 slope・左右 roll）に沿わせる。
        // 水平のままだと、一点だけが触れて残りが浮く
        const face = o.down ? clothPlane(side) : null;
        if (face) {
          if (Math.abs(face.slope - o.slopeWant) > 0.05) o.slopeWant = face.slope;
          if (Math.abs(face.roll - o.rollWant) > 0.05) o.rollWant = face.roll;
        } else if (!o.down) { o.slopeWant = 0; o.rollWant = 0; }
      }
      lapSamples = null;
    }
    return settleLap(targets);
  }
  /** 手のひらと指の下の布の高さに、面を当てはめる（最小二乗）。返すのは、指の向き・その横の向きへ 1m 進んだときの高さの差 */
  function clothPlane(side) {
    const q = lapSamples.filter((p) => p.side === side && p.top > -Infinity && /^(palm|mid|edge)$/.test(p.tag));
    if (q.length < 5) return null;
    const mean = (k) => q.reduce((a, p) => a + p[k], 0) / q.length;
    const [d, e, h] = [mean('d'), mean('e'), mean('top')];
    let dd = 0; let ee = 0; let de = 0; let dh = 0; let eh = 0;
    for (const p of q) {
      dd += (p.d - d) ** 2; ee += (p.e - e) ** 2; de += (p.d - d) * (p.e - e);
      dh += (p.d - d) * (p.top - h); eh += (p.e - e) * (p.top - h);
    }
    const det = dd * ee - de * de;
    if (det < 1e-9) return null;
    return { slope: clamp((dh * ee - eh * de) / det, -LAP_SLOPE_MAX, 0.05), roll: clamp((eh * dd - dh * de) / det, -LAP_ROLL_MAX, LAP_ROLL_MAX) };
  }
  let lapPause = 0;
  /** 測った高さと傾きへ、なめらかに近づける。返すのは、高いほうの手の高さ */
  function settleLap(targets) {
    const dt = Math.min(0.1, Math.max(0, elapsed - lapLastAt));
    lapLastAt = elapsed;
    let high = 0;
    for (const [side] of targets) {
      const o = lapOf[side];
      o.lift += (o.want - o.lift) * Math.min(1, dt * 6);
      o.slope += (o.slopeWant - o.slope) * Math.min(1, dt * 4);
      o.roll += (o.rollWant - o.roll) * Math.min(1, dt * 4);
      high = Math.max(high, o.lift);
    }
    return high;
  }
  /** ソファーで、両手を膝に平らに置いているか（指の曲がりをゆるめる） */
  let sofaLap = false;
  function applySeatedArms() {
    sofaLap = false;
    if (driver || sitAmount < 0.01) return false;
    const cross = armCross * (1 - lounge) * (1 - napAmount);
    const belly = lounge * (1 - napAmount);
    const nap = napAmount;
    // 腕を組んでいないときは、両手を膝の上（スカートの前）にそろえて置く
    const lap = (1 - armCross) * (1 - lounge) * (1 - napAmount);
    const w = Math.max(cross, belly, nap, lap) * sitAmount;
    if (w < 0.002 || !bones.leftHand) return false;
    group.updateMatrixWorld(true);
    const fx = Math.sin(yaw);
    const fz = Math.cos(yaw);
    const lx = Math.cos(yaw);
    const lz = -Math.sin(yaw);
    const at = (base, f, l, u, out) => out.set(base.x + fx * f + lx * l, base.y + u, base.z + fz * f + lz * l);

    // 布が腿の上に乗るスカートでは、手が布の下へ入らないように、布の厚みのぶん上へ置く
    findDrapeBones();
    const lift = lapSkirt ? LAP_HAND_LIFT + (longSkirt ? 0 : 0.03 * legCross) : 0;
    let left;
    let right;
    if (nap > cross && nap > belly) {
      // 下になった右手は顔の前、上の左手は胸の前の座面に置く
      (bones.head ?? bones.chest).getWorldPosition(_a);
      // 下になった腕は座面の上に置く。頭より下へ置くと前腕が座面へ沈む
      right = at(_a, 0.20, 0.02, -0.02, _seatA);
      // 上になった左手は腰の前（スカートの裾のあたり）に置く
      bones.hips.getWorldPosition(_b);
      left = at(_b, 0.16, 0.06, 0.02, _seatB);
      // スカートがふくらんでいると、ここは布の中になるので、布の上へ出す
      const lifted = clothLift([['left', left]]);
      left.y += lifted + Math.min(0.012, lifted);
      // 下の右ひじは体の前（ソファーの前側）へ向ける。真下へ向けると、横に寝ているので座面の中を指し、
      // 二の腕と前腕が座面より 21cm 下まで埋まった
      _poleR.set(fx, 0.15, fz);
      _poleL.set(fx * 0.3 + lx * 0.3, 1, fz * 0.3 + lz * 0.3);
    } else if (lap > cross && lap > belly) {
      bones.hips.getWorldPosition(_a);
      // 手はそろえた腿の付け根の前に置く。短いスカートなので、低い目線からは
      // ここが見えてしまう（実際の人も手で押さえる位置）
      left = at(_a, 0.22, 0.045, -0.01 + lift, _seatA);
      right = at(_a, 0.23, -0.045, lift, _seatB);
      _poleL.set(lx, -0.8, lz);
      _poleR.set(-lx, -0.8, -lz);
    } else if (belly > cross) {
      // 下腹の上で手を重ねる（スカートの前を押さえる位置）
      bones.hips.getWorldPosition(_a);
      left = at(_a, 0.24, 0.035, lift, _seatA);
      right = at(_a, 0.25, -0.035, 0.02 + lift, _seatB);
      _poleL.set(lx, -0.8, lz);
      _poleR.set(-lx, -0.8, -lz);
    } else {
      // 腕を組む。左手は右の二の腕へ、右手は左の二の腕へ。前後に少しずらして重ねる
      (bones.upperChest ?? bones.chest).getWorldPosition(_a);
      left = at(_a, 0.15, -0.10, -0.08, _seatA);
      right = at(_a, 0.19, 0.10, -0.06, _seatB);
      _poleL.set(lx + fx * 0.25, -0.5, lz + fz * 0.25);
      _poleR.set(-lx + fx * 0.25, -0.5, -lz + fz * 0.25);
    }
    if (Math.max(lap, belly) > Math.max(nap, cross)) {
      left.y -= lift;
      right.y -= lift;
      // 布がふくらんでいるほど、手を膝のほうへ出す（腰の近くは布がいちばん高い）
      const out = lapForward();
      for (const p of [left, right]) { p.x += fx * out; p.z += fz * out; }
      // 手は両腿の間ではなく、それぞれの腿の上に乗せる。足を組むと腿が寄るので、左手は少し外へ離す
      if (lap > belly && bones.leftLowerLeg && bones.rightLowerLeg) {
        for (const [side, p, apart] of [['left', left, 0.04 * legCross], ['right', right, 0]]) {
          bones[`${side}UpperLeg`].getWorldPosition(_a);
          bones[`${side}LowerLeg`].getWorldPosition(_b);
          const along = (_b.x - _a.x) * fx + (_b.z - _a.z) * fz;
          if (along < 0.1) continue;
          const k = clamp(((p.x - _a.x) * fx + (p.z - _a.z) * fz) / along, 0, 1);
          const off = (_a.x + (_b.x - _a.x) * k - p.x) * lx + (_a.z + (_b.z - _a.z) * k - p.z) * lz + apart;
          const move = clamp(off, -0.08, 0.08) * (LAP_OVER_THIGH + (1 - LAP_OVER_THIGH) * legCross);
          p.x += lx * move;
          p.z += lz * move;
        }
      }
      // 膝の上では、乗り物と同じように平手で置く。曲げた指先は、布の中へ入ってしまう
      sofaLap = lap > belly;
      for (const [side, out2] of [['left', 1], ['right', -1]]) {
        if (sofaLap) lapFingers[side].set(fx - lx * out2 * LAP_FINGERS_IN, lapOf[side].slope, fz - lz * out2 * LAP_FINGERS_IN).normalize();
      }
      if (sofaLap) for (const [p, out2] of [[left, 1], [right, -1]]) { p.x += lx * out2 * LAP_HANDS_APART; p.z += lz * out2 * LAP_HANDS_APART; }
      const up = Math.max(lift, clothLift(sofaLap ? [['left', left, lapFingers.left], ['right', right, lapFingers.right]] : [['left', left], ['right', right]]));
      left.y += sofaLap ? lapOf.left.lift : up;
      right.y += sofaLap ? lapOf.right.lift : up;
      if (sofaLap) {
        solveFlat('left', left, lapFingers.left, w, _poleL.normalize(), lapOf.left.roll);
        solveFlat('right', right, lapFingers.right, w, _poleR.normalize(), lapOf.right.roll);
        palmCenter(catchPoint);
        return true;
      }
    }
    solveArm('left', left, w, _poleL.normalize());
    solveArm('right', right, w, _poleR.normalize());
    palmCenter(catchPoint);
    return true;
  }

  /**
   * 座っていて足が footFloor より下へ行くとき（シーソーのいちばん下など）、膝を伸ばして
   * 足を前の地面に着ける。膝を上げて縮める向きにすると、短いスカートの中が前から
   * 見えてしまうので、脛を前へ出す向きにだけ直す。足首は、脛を前へ出したぶん
   * つま先を下げて、足の裏を地面にそわせる。
   * 足の裏は、立っているときの足首・つま先の高さ（FOOT_SOLE）で見積もる
   */
  const _floorA = new THREE.Vector3();
  function soleY(side) {
    const foot = bones[`${side}Foot`];
    const toes = bones[`${side}Toes`];
    foot.getWorldPosition(_floorA);
    let y = _floorA.y - footSoleDepth;
    if (toes) { toes.getWorldPosition(_floorA); y = Math.min(y, _floorA.y - FOOT_SOLE.toes); }
    return y;
  }
  /**
   * カートのペダルに足を乗せる（setPedals）。かかとを床に着けたまま、足の裏の前（つま先の付け根）をペダルの板に当てる。
   * 脚の長さ・靴の形は子によって違うので、角度では決めずに、足首の場所を出してから膝を解く。踏むと、かかとを軸に足を前へ倒す
   */
  let pedals = null;
  const PEDAL_HEEL = 0.05;       // 足首から、かかとの後ろの端まで（m）
  const _pdM = new THREE.Matrix4();
  const _pdX = new THREE.Vector3();
  const _pdY = new THREE.Vector3();
  const _pdZ = new THREE.Vector3();
  const _pdPole = new THREE.Vector3();
  const _pdQ = new THREE.Quaternion();
  const _pdK = new THREE.Quaternion();
  function applyPedals() {
    const k = pedals && driver ? smoothstep(0.5, 1, sitAmount) : 0;
    if (k <= 0) return false;
    group.updateMatrixWorld(true);
    pedals.frame.updateWorldMatrix(true, false);
    _pdK.setFromRotationMatrix(_pdM.extractRotation(pedals.frame.matrixWorld));
    for (const side of ['left', 'right']) {
      const upper = bones[`${side}UpperLeg`];
      const lower = bones[`${side}LowerLeg`];
      const foot = bones[`${side}Foot`];
      const toes = vrm.humanoid.getNormalizedBoneNode(`${side}Toes`);
      if (!upper || !lower || !foot || !toes) continue;
      const out = side === 'left' ? 1 : -1;
      const { x, y, z, floor, press } = pedals;
      // 足の裏の線（かかと → つま先の付け根）が、床から板の真ん中まで届く傾き
      const long = toes.position.z + PEDAL_HEEL;
      const rest = Math.asin(clamp((y - floor) / long, 0.2, 0.9));
      const heelZ = z - Math.cos(rest) * long;
      const tilt = rest - press[side] * 0.2;
      const dy = Math.sin(tilt);
      const dz = Math.cos(tilt);
      // 足首：かかとの後ろの端から、足の裏に沿って前へ PEDAL_HEEL、足の裏に直角に足首の高さ
      _gW.set(x * out, floor + dy * PEDAL_HEEL + dz * footSoleDepth, heelZ + dz * PEDAL_HEEL - dy * footSoleDepth).applyMatrix4(pedals.frame.matrixWorld);
      // 膝はまっすぐ上へ（開くと、腿が短いスカートの横から出る）
      _pdPole.set(0, 1, 0.1).applyQuaternion(_pdK);
      solveTwoBone(side, upper, lower, foot, lower.position.length(), foot.position.length(), _gW, k, _pdPole);
      _pdZ.set(0, dy, dz).applyQuaternion(_pdK);
      _pdY.set(0, dz, -dy).applyQuaternion(_pdK);
      _pdX.crossVectors(_pdY, _pdZ);
      _pdQ.setFromRotationMatrix(_pdM.makeBasis(_pdX, _pdY, _pdZ));
      foot.parent.getWorldQuaternion(_pq);
      foot.quaternion.slerp(_pq.invert().multiply(_pdQ), k);
      foot.updateMatrixWorld(true);
    }
    return true;
  }

  /** 板をまたいで座ったとき、足を着けるために膝を伸ばす限り（ラジアン。伸ばしきると棒のような脚になる） */
  const STRADDLE_KNEE = 0.45;
  /**
   * 板をまたぐ脚は腿を下げてあるので、いちばん下では膝を伸ばしても足が地面に埋まる。足の裏が地面に着くまで、腿を上げる。
   * 立ち座りの途中（体が下がって、まだ座りきっていないとき）は、膝も同じだけ曲げて、しゃがむ形にする
   */
  function raiseThigh(side, foot) {
    const upper = bones[`${side}UpperLeg`];
    const lower = bones[`${side}LowerLeg`];
    if (!upper) return;
    const thigh = upper.rotation.x;
    const knee = lower.rotation.x;
    const ankle = foot.rotation.x;
    const crouching = 1 - clamp01(sitAmount);
    const set = (m) => {
      upper.rotation.x = thigh - m;
      lower.rotation.x = knee + m * crouching;
      foot.rotation.x = ankle + m * (1 - crouching);
      upper.updateMatrixWorld(true);
    };
    let lo = 0;
    let hi = 1.5;
    for (let i = 0; i < 20; i++) {
      const mid = (lo + hi) / 2;
      set(mid);
      if (soleY(side) < footFloor) lo = mid; else hi = mid;
    }
    set(hi);
  }
  function applyFootFloor() {
    if (applyPedals()) return;
    if (footFloor === null || !driver || (sitAmount < 0.3 && !straddle)) return;
    group.updateMatrixWorld(true);
    for (const side of ['left', 'right']) {
      const lower = bones[`${side}LowerLeg`];
      const foot = bones[`${side}Foot`];
      if (!lower || !foot) continue;
      const bend = lower.rotation.x;
      const ankle = foot.rotation.x;
      const set = (b) => {
        lower.rotation.x = b;
        foot.rotation.x = ankle + (bend - b) * 0.8;
        lower.updateMatrixWorld(true);
      };
      if (soleY(side) >= footFloor) continue;
      // 膝の曲げを、足が床に着くところまで伸ばす（二分法。伸ばしきっても届かなければ伸ばしきる）
      let lo = straddle ? Math.min(STRADDLE_KNEE, bend) : Math.min(0, bend);
      let hi = bend;
      set(lo);
      if (soleY(side) < footFloor) {
        if (straddle) raiseThigh(side, foot);
        continue;
      }
      // 10 回では刻みが 0.4mm ほど残り、上下するゴンドラの中で足が細かく震えた
      for (let i = 0; i < 20; i++) {
        const mid = (lo + hi) / 2;
        set(mid);
        if (soleY(side) >= footFloor) lo = mid; else hi = mid;
      }
      set(lo);
    }
  }

  /**
   * 席や乗り物で膝の上に置く手（reachHands の lap: true）を、布の上へ出す。遊びの側は座面からの決め打ちの高さを渡すので、
   * ふくらんだスカート（白いワンピースの子）では、手首から先が布の中へ 3〜9cm 入っていた。
   * 目標の点は毎コマ入れ直されるので、ここで足してよい
   */
  const _lapF = new THREE.Vector3();
  const _lapSide = new THREE.Vector3();
  const lapFingers = { left: new THREE.Vector3(), right: new THREE.Vector3() };
  const _lapQ = new THREE.Quaternion();
  const onLap = (side) => (hands.active ? sitAmount >= 0.5 && hands[side].lap : sofaLap);
  /**
   * 腰の横のシートに添える手（aside）：広がったスカートの上に乗ってしまう子は、布の外まで手をずらす。
   * ずらした量は、添えているあいだは増えるだけ（戻すと行き来する）
   */
  const lapAside = { left: 0, right: 0 };
  const reachGoal = { left: 0, right: 0 };      // 手首を置きたい高さ（applyTorso が見る）
  /**
   * 台につく手の、手首から台までの高さ。手の表面のいちばん低い所から決める（指の形・太さは子によって違い、骨から見積もると 3cm 浮いた）。
   * 親指はほかの指より下がっているので、少し（8mm）なら台に押しつけてよいことにする
   */
  const PALM_PITCH = 0.04;      // 指の付け根を反らせて、手のひらの付け根と指先の両方を台に着ける
  const THUMB_PRESS = 0.008;
  const benchK = { left: 0, right: 0 };
  const restHeight = { left: 0.04, right: 0.04 };
  const restWant = { left: 0.04, right: 0.04 };
  const restTick = { left: 0, right: 3 };
  let handSkin = null;
  function collectHandSkin() {
    handSkin = { left: [], right: [] };
    vrm.scene.traverse((m) => {
      const idx = m.isSkinnedMesh && m.geometry.attributes.skinIndex;
      const wt = m.isSkinnedMesh && m.geometry.attributes.skinWeight;
      if (!idx || !wt) return;
      for (const side of ['left', 'right']) {
        const under = (name) => {
          const set = new Set();
          vrm.humanoid.getRawBoneNode(name)?.traverse((o) => set.add(o));
          return m.skeleton.bones.map((b) => set.has(b));
        };
        const hand = under(`${side}Hand`);
        if (!hand.includes(true)) continue;
        const thumb = under(`${side}ThumbProximal`);
        const fingers = LAP_FINGER_NAMES.map((n) => under(`${side}${n}Intermediate`));
        const list = [];
        for (let i = 0; i < idx.count; i++) {
          let w = 0;
          let th = 0;
          const fw = [0, 0, 0, 0];
          for (let k = 0; k < 4; k++) {
            const j = idx.getComponent(i, k);
            if (hand[j]) w += wt.getComponent(i, k);
            if (thumb[j]) th += wt.getComponent(i, k);
            for (let f = 0; f < 4; f++) if (fingers[f][j]) fw[f] += wt.getComponent(i, k);
          }
          if (w > 0.6) list.push([m, i, th > 0.5 ? THUMB_PRESS : 0, fw.findIndex((x) => x > 0.5)]);
        }
        const every = Math.max(1, Math.ceil(list.length / 250));
        for (let i = 0; i < list.length; i += every) handSkin[side].push(list[i]);
      }
    });
  }
  /** 布の高さを測る点。台につくときの点（250 ほど）を 3 つに 1 つ */
  const lapSkin = {};
  function handSkinOf(side) {
    if (!handSkin) collectHandSkin();
    lapSkin[side] ??= handSkin[side].filter((v, i) => i % 3 === 0 || (v[3] >= 0 && i % 3 === 1));      // 指は細いので、倍の点で測る
    return lapSkin[side];
  }
  /**
   * 台の縁を握る手（reachHands の edge）：手のひらの付け根を縁に乗せ、手を下へ傾けて、指を縁の前へ下ろす。
   * 平手のままだと、かがんだときに手首が 120 度も反り返って見えた。縁より先の指は台の外なので、高さを測るときに数えない
   */
  const edgeOf = (side) => (hands.active && hands[side].aside && hands[side].edge) || null;
  /** 縁から手を離しきるまでは、握っていた縁を覚えておく（すぐ忘れると、離す瞬間に手の傾きが変わって腕が飛ぶ）。傾きはなめらかに変える */
  const heldEdge = { left: null, right: null };
  function holdEdge(side, dt) {
    const e = edgeOf(side);
    const h = heldEdge[side];
    if (e) {
      const pitch = h ? h.pitch + (e.pitch - h.pitch) * Math.min(1, dt * 4) : e.pitch;
      heldEdge[side] = Object.assign(h ?? {}, e, { pitch });
    } else if (benchK[side] <= 0) heldEdge[side] = null;
    return heldEdge[side];
  }
  const pastEdge = (p, e) => (p.x - e.x) * e.nx + (p.z - e.z) * e.nz > 0;
  const edgeSoft = { left: 0, right: 0 };
  function wristAboveBench(side, dt) {
    if (!handSkin) collectHandSkin();
    // 指の形は置いているあいだほとんど変わらないので、6 コマに 1 回測る
    if (restTick[side]++ % 6 === 0 && handSkin[side].length) {
      const wrist = rawHand(side).getWorldPosition(_lapP).y;      // 皮膚と同じ、前のコマで描いた骨
      let low = 0;
      const edge = heldEdge[side];
      for (const [m, i, press] of handSkin[side]) {
        m.getVertexPosition(i, _lapE).applyMatrix4(m.matrixWorld);
        if (!edge || !pastEdge(_lapE, edge)) low = Math.max(low, wrist - _lapE.y - press);
      }
      restWant[side] = clamp(low + 0.002, 0.015, 0.12);
    }
    restHeight[side] += (restWant[side] - restHeight[side]) * Math.min(1, dt * 5);
    return restHeight[side];
  }  function moveAside(side, dt) {
    const h = hands[side];
    if (!h.aside) { lapAside[side] = Math.max(0, lapAside[side] - dt * 0.15); return; }
    if (benchK[side] >= 1 && lapOf[side].lift > 0.012) lapAside[side] = Math.min(h.aside, lapAside[side] + dt * 0.12);
  }
  function liftLapHands() {
    const step = Math.min(0.05, Math.max(0, elapsed - lapLastAt));
    for (const side of ['left', 'right']) moveAside(side, step);
    const sides = ['left', 'right'].filter(onLap);
    if (!sides.length || !bones.hips) return;
    _lapF.set(0, 0, 1).applyQuaternion(group.getWorldQuaternion(_lapQ)).setY(0).normalize();
    _lapSide.set(_lapF.z, 0, -_lapF.x);      // 体の左
    bones.hips.getWorldPosition(_a);
    const forward = lapForward();
    for (const side of sides) {
      // 指は膝のほうへ、少し内側へ向ける。左右の指が重ならないよう、手は少し離す
      const out = side === 'left' ? 1 : -1;
      if (hands[side].flat) lapFingers[side].copy(hands[side].flat);      // 遊びの側が、指の向きも置く所も決めている（ゴンドラ）
      else lapFingers[side].copy(_lapF).addScaledVector(_lapSide, -out * LAP_FINGERS_IN).normalize();
      const edge = holdEdge(side, step);
      if (edge) { hands[side].target.x += edge.nz * out * lapAside[side]; hands[side].target.z -= edge.nx * out * lapAside[side]; }      // 縁に沿ってずらす
      else hands[side].target.addScaledVector(_lapSide, out * (hands[side].flat ? lapAside[side] : LAP_HANDS_APART));
      // 腿の傾き・台につくときの反りは、姿勢が変わる瞬間に手が飛ばないよう、なめらかに混ぜる
      benchK[side] = clamp(benchK[side] + (hands[side].aside ? 1 : -1) * step * 1.6, 0, 1);
      const onBench = smoothstep(0, 1, benchK[side]);
      lapFingers[side].y += lapOf[side].slope * (1 - onBench) + (edge ? -edge.pitch : PALM_PITCH - palmLift) * onBench;
      lapFingers[side].normalize();
      // target は手のひらの中心
      if (onBench > 0) hands[side].target.y += onBench * (wristAboveBench(side, step) + 0.07 * lapFingers[side].y);
      // 腰の近くは布がいちばん高いので、膝のほうへ出す（膝より先へは出さない）
      const p = hands[side].target;
      const ahead = (p.x - _a.x) * _lapF.x + (p.z - _a.z) * _lapF.z;
      p.addScaledVector(_lapF, Math.min(forward, Math.max(0, 0.34 - ahead)) * hands[side].ahead);
    }
    clothLift(sides.map((side) => [side, hands[side].target, lapFingers[side]]));
    for (const side of sides) {
      hands[side].target.y += lapOf[side].lift;
      reachGoal[side] = hands[side].target.y - 0.07 * lapFingers[side].y;
    }
  }

  function applyArms(dt) {
    if (applySeatedArms()) return;
    if (armFollow) {
      // 下ろしている途中の目標点は体といっしょに動かす
      const c = Math.cos(yaw);
      const sn = Math.sin(yaw);
      armTarget.set(
        group.position.x + armLocal.x * c + armLocal.z * sn,
        group.position.y + armLocal.y,
        group.position.z - armLocal.x * sn + armLocal.z * c,
      );
    }
    if (hands.active) {
      group.updateMatrixWorld(true);
      liftLapHands();
      for (const side of ['left', 'right']) {
        const hand = hands[side];
        if (hand.amount <= 0.001) continue;
        if (hand.axis && hand.hang) solveHang(side, hand.target, hand.axis, hand.amount, hand.out, hand.pole);
        else if (hand.axis) solveGrip(side, hand.target, hand.axis, hand.amount, hand.pole, hand.along);
        else if (onLap(side)) solveFlat(side, hand.target, lapFingers[side], hand.amount, hand.pole, lapOf[side].roll * (1 - smoothstep(0, 1, benchK[side])));
        else if (hand.flat) solveFlat(side, hand.target, hand.flat, hand.amount, hand.pole);
        else solveArm(side, hand.target, hand.amount, hand.pole);
      }
      palmCenter(catchPoint);
      return;
    }
    armAmount += (armWant - armAmount) * Math.min(1, dt * 7);
    if (armAmount < 0.002 || !bones.leftHand || !bones.rightHand) {
      armAmount = Math.max(0, armAmount);
      // 手の位置が要るのはキャッチボール中だけ。部屋を歩いているあいだは、
      // 行列の更新ぶん（VR では毎フレーム効く）を省く
      if (bones.leftHand && driver) {
        group.updateMatrixWorld(true);
        palmCenter(catchPoint);
      }
      return;
    }
    group.updateMatrixWorld(true);

    // 左右の手のひらをボールの両脇に置く。体の左右方向に開く
    const lx = Math.cos(yaw);
    const lz = -Math.sin(yaw);
    _c.set(armTarget.x + lx * armSpread, armTarget.y, armTarget.z + lz * armSpread);
    solveArm('left', _c, armAmount);
    _c.set(armTarget.x - lx * armSpread, armTarget.y, armTarget.z - lz * armSpread);
    solveArm('right', _c, armAmount);

    palmCenter(catchPoint);
  }

  /** 部屋の経路で、いまの場所からいちばん近い節点 */
  function nearestNode() {
    let best = 0;
    let bestDistance = Infinity;
    ROUTE.forEach((node, i) => {
      const d = Math.hypot(node.x - group.position.x, node.y - group.position.z);
      if (d < bestDistance) { bestDistance = d; best = i; }
    });
    return best;
  }

  // --- 乗り物へ来るとき：遠くから全部は歩かない ------------------------------------
  /** 乗り口までの、歩いて見せる道のり（m）と、これより長い道は縮める長さ */
  const NEAR = 3.6;
  const LONG = 6;
  const JOG = 2.4;
  let boardedAt = -Infinity;
  let hurry = null;       // { path（遊びの側の道順の配列そのもの）, t, fresh（この場所へ移ってきたばかり） }
  /** (x, z) に立つ人が、プレイヤーから見えるか（向きと、家の中・外だけで見積もる） */
  function inSight(x, z) {
    if (!camera || body.curtain) return false;
    camera.getWorldPosition(_gazeAt);
    const dx = x - _gazeAt.x;
    const dz = z - _gazeAt.z;
    const d = Math.hypot(dx, dz);
    if (d > 60 || Math.abs(_gazeAt.y - group.position.y) > 12) return false;
    const inside = (px, pz) => px > ROOM.minX && px < ROOM.maxX && pz > ROOM.minZ && pz < ROOM.maxZ;
    if (d > 6 && inside(x, z) !== inside(_gazeAt.x, _gazeAt.z)) return false;
    camera.getWorldDirection(_headAt);
    const f = Math.hypot(_headAt.x, _headAt.z);
    return d < 1 || f < 0.2 || (dx * _headAt.x + dz * _headAt.z) / (d * f) > 0.5;    // 左右 60° まで
  }
  /** いまの所から path をたどって、終わりから left m の点。{ x, z, next（次に向かう点の番号） } */
  function pointBefore(path, left) {
    let sum = 0;
    for (let i = path.length - 1; i >= 0; i--) {
      const b = path[i];
      const ax = i ? path[i - 1].x : group.position.x;
      const az = i ? path[i - 1].y : group.position.z;
      const d = Math.hypot(b.x - ax, b.y - az);
      if (sum + d >= left) { const k = (left - sum) / d; return { x: b.x + (ax - b.x) * k, z: b.y + (az - b.y) * k, next: i }; }
      sum += d;
    }
    return null;          // 残りが、もう left より短い
  }
  /**
   * 道を縮める：本人も、現れる所も、プレイヤーから見えないときに、乗り口の近くへ移す。見えているあいだは小走りで来て、
   * 3 秒たってもまだ遠ければ、なるべく離れた所へ移す。縮めたら true（道順の先頭には、もう着いた点を入れておく）
   */
  function shorten(dt) {
    const { path } = hurry;
    hurry.t += dt;
    if (!pointBefore(path, LONG)) { hurry = null; return false; }
    const late = hurry.t > 3;
    if (!late && !hurry.fresh && inSight(group.position.x, group.position.z)) return false;
    let at = null;
    for (const left of [NEAR, 5, 7]) {
      const p = pointBefore(path, left);
      if (!p) break;
      if (camera.getWorldPosition(_gazeAt) && Math.hypot(p.x - _gazeAt.x, p.z - _gazeAt.z) < 1.6) continue;    // プレイヤーに重ならない
      if (!inSight(p.x, p.z)) { at = p; break; }
      if (hurry.t > 1 || hurry.fresh) at = p;
    }
    if (!at) return false;
    hurry = null;
    group.position.x = at.x;
    group.position.z = at.z;
    const to = path[at.next];
    yaw = Math.atan2(to.x - at.x, to.y - at.z);
    group.rotation.y = yaw;
    path.splice(0, at.next, new THREE.Vector2(at.x, at.z));
    settleSprings = 2;     // 髪と服が、移った勢いで跳ねないように
    return true;
  }

  /**
   * 外から動かすための窓口。キャッチボールはこれ越しに体を動かす。
   * うろうろの状態機械は driver が入っているあいだ止まる。
   */
  const body = {
    get loaded() { return Boolean(vrm); },
    get position() { return group.position; },
    get yaw() { return yaw; },
    /** 足音のために（playsound.js）：歩きの位相（π で 1 歩）と、歩いている度合い（座っている・泳いでいるあいだは 0） */
    get walkPhase() { return phase; },
    get gait() { return sitAmount > 0.3 || swimAmount > 0.1 ? 0 : gait; },
    /** 頭のボーンの高さ（身長の目安） */
    get headHeight() { return headRestY; },
    get wearsSkirt() { return wearsSkirt; },
    /** 膝の関節の位置（ワールド）。読み込む前は null */
    knee(side, out) { return bones[`${side}LowerLeg`]?.getWorldPosition(out) ?? null; },
    /** 腕の長さ（肩から手首） */
    get armLength() {
      return (bones.leftLowerArm?.position.length() ?? 0.22) + (bones.leftHand?.position.length() ?? 0.2);
    },
    /** 部屋の状態機械から引き取れるか（座っていない） */
    get free() { return state === 'idle' || state === 'walk'; },
    get sitting() { return ['sit', 'sitDown', 'turn', 'standUp', 'lieDown', 'nap', 'getUp'].includes(state); },
    get catchPoint() { return catchPoint; },
    /** 座っていたら（眠っていたら）早めに立たせる */
    requestStand() {
      // 見えていなければ、起きて立ち上がるまでの 2〜7 秒を待たせず、ソファの前に立ったことにする
      if (seated && !inSight(group.position.x, group.position.z)) {
        group.position.set(seated.approach.x, 0, seated.approach.y);
        sitAmount = lounge = napAmount = tuck = 0;
        armCross = legCross = armCrossWant = legCrossWant = 0;
        nodeIndex = seated.via;
        seated = null;
        nextSitAt = clock + 45 + Math.random() * 45;
        queue.length = 0;
        queue.push({ point: ROUTE[nodeIndex] });
        settleSprings = 2;
        decide();
        return;
      }
      if (state === 'sit' || state === 'nap') stateUntil = Math.min(stateUntil, clock);
    },
    /** 画面を暗くしているあいだ true（world.js）。見えないので、位置を移してよい */
    curtain: false,
    /**
     * 乗り物へ来る道順 path（THREE.Vector2 の配列。遊びの側が先頭から減らしていく、その配列）を渡す。遠ければ、
     * プレイヤーから見えないときに乗り口の数歩手前へ移して、そこから歩かせる（待たせない）。
     * fresh は、別の場所（丘の上など）から移してきたばかりのとき。見えていても、すぐ近くへ移してよい
     */
    approach(path, fresh = false) { hurry = { path, t: 0, fresh: fresh || clock - boardedAt < 0.3 }; return path; },
    /** プレイヤーが乗り物に乗った（視点が座席へ移った）瞬間。このときなら、移しても目の前で消えたようには見えない */
    playerBoarded() { boardedAt = clock; },
    /** 体を任せる。null で部屋のうろうろに戻す（node はそこから歩き出す節点） */
    drive(next, node = null) {
      driver = next;
      hurry = null;
      kartSeat = 0;
      skirtOnLegs(false);
      // 握り・足の床は、体を任された遊びごとに入れ直す（前の遊びのものを持ち越さない）
      gripWant = 0;
      footFloor = null;
      twistWant = 0;
      leanWant = 0;
      sideWant = 0;
      dropWant = 0;
      tiltWant = 0;
      reachOn = false;
      lookHold = null;
      if (!next) {
        crouchWant = 0; bendWant = 0; armWant = 0;
        attend = false; handOpenWant = 0;
        nodeIndex = node ?? nearestNode();
        queue.length = 0;
        goal = { point: ROUTE[nodeIndex] };
        state = 'walk';
      }
    },
    get driven() { return driver !== null; },
    stepTowards(point, dt, speed) {
      if (hurry && hurry.path[0] === point) {
        if (shorten(dt)) return true;
        if (hurry) return stepTowards(point, dt, Math.max(speed ?? 0, JOG));
      }
      return stepTowards(point, dt, speed);
    },
    /**
     * 体の向き（faceYaw）を保ったまま point へ寄る。後ろへ下がるときは位相を
     * 逆に回すので、足は後ろ向きに運ばれる（座るときの下がり方と同じ）。
     * 短い距離の位置直し用。着いたら true
     */
    stepFacing(point, dt, speed, faceYaw) {
      turnTowards(faceYaw, dt);
      const dx = point.x - group.position.x;
      const dz = point.y - group.position.z;
      const d = Math.hypot(dx, dz);
      if (d < 0.03) { advanceGait(0, dt, 0); return true; }
      const moved = Math.min(speed * dt, d);
      group.position.x += (dx / d) * moved;
      group.position.z += (dz / d) * moved;
      const along = (dx * Math.sin(yaw) + dz * Math.cos(yaw)) / d;
      advanceGait(along >= 0 ? moved : -moved, dt, 1);
      return d - moved < 0.03;
    },
    turnTowards(angle, dt) {
      const turned = turnTowards(angle, dt);
      advanceGait(Math.abs(turned) * 0.2, dt, Math.abs(turned) > 1e-3 ? 0.5 : 0);
      return Math.abs(angleDelta(angle, yaw)) < 0.06;
    },
    /** その場で立ち止まる（歩きの度合いを 0 へ戻す） */
    stand(dt) { advanceGait(0, dt, 0); },
    setCrouch(value) { crouchWant = clamp01(value); },
    setBend(value) { bendWant = clamp01(value); },
    /** 両手を point へ伸ばす。null なら腕を下ろす */
    reach(point, amount = 1, spread = 0.08) {
      if (!point) {
        if (!armFollow) {
          // 体の向きで回して、体から見た位置にする
          const dx = armTarget.x - group.position.x;
          const dz = armTarget.z - group.position.z;
          const c = Math.cos(yaw);
          const sn = Math.sin(yaw);
          armLocal.set(dx * c - dz * sn, armTarget.y - group.position.y, dx * sn + dz * c);
          armFollow = true;
        }
        armWant = 0;
        return;
      }
      armFollow = false;
      armTarget.copy(point);
      armWant = clamp01(amount);
      armSpread = spread;
    },
    set onPosed(fn) { onPosed = fn; },
    /** 止まっているボールでも見続ける（拾いにいくとき） */
    setFocus(value) { focus = Boolean(value); },
    /** ボールを見ていないときは、相手（camera）の顔を見る */
    /** 相手の顔を見る。steady なら見つめ続ける（キャッチボール）。でなければ、ときどき目を合わせる */
    setAttend(value, { steady: keep = false } = {}) { attend = Boolean(value); steady = Boolean(keep); },
    /** 座ったまま上半身を動かす。twist：左へひねる角度、lean：前へかがむ角度、side：左へ傾ける角度（rad）、tilt：首をかしげる角度（+ で左）、reach：置く手が届くまで前へかがむか（'shoulders' なら、かがまずに、肩を少し落として手のひらの付け根を浮かせる）、look：胸から見て眺める向き { yaw, pitch }（null でふだんどおり） */
    setTorso({ twist: t = 0, lean: l = 0, side: sd = 0, tilt: tl = 0, reach = false, look = null } = {}) { twistWant = t; leanWant = l; sideWant = sd; tiltWant = tl; reachOn = reach; lookHold = look; },
    /** 髪に当たる風 { gust, breeze, dir }（hairwind.js）。省くと止む */
    setHairWind(wind) { hairWind?.set(wind); },
    get hairWind() { return hairWind; },
    /** このあとすぐ、目を合わせる（届く所にいれば） */
    glance() { contactNext = Math.min(contactNext, elapsed); },
    /** 目を合わせる長さ（hold）と、離しているあいだの長さ（rest）の倍率 */
    setCloseness(value) { closeness = value ?? { hold: 1, rest: 1 }; },
    /** 手を振る（seconds 秒）。腕がふさがっているとき・相手が横や後ろにいるときは振らず、false を返す */
    wave(seconds = 2.4) {
      if (!vrm || !camera || !armsFree()) return false;
      if (!driver && state !== 'idle' && state !== 'walk') return false;
      camera.getWorldPosition(_gazeAt);
      const to = Math.atan2(_gazeAt.x - group.position.x, _gazeAt.z - group.position.z);
      if (Math.abs(angleDelta(to, yaw)) > CONTACT.reach) return false;
      waveStart = elapsed;
      waveUntil = elapsed + seconds;
      contact = true;
      contactEyes = false;
      contactStart = elapsed;
      contactUntil = smileStop = elapsed + seconds + 1.2;
      if (!driver && state === 'idle') { idleFace = to; stateUntil = Math.max(stateUntil, clock + seconds + 1.5); }
      return true;
    },
    /** 検証用：手を振っている度合い */
    get waving() { return waveAmount; },
    /** にっこり笑う（seconds 秒、strength 0..1） */
    smile(seconds = 2, strength = 1, kind = null) {
      // セリフに合わせた気持ち（emote）を出した直後は、ただの笑顔で上書きしない
      if (!kind && reaction?.feeling && elapsed < reaction.until && elapsed - reaction.start < 0.5) return;
      // 前回と違う笑い方を選ぶ（kind を渡せばそれ）
      let name = kind;
      if (!name) {
        const choices = REACTION_NAMES.filter((n) => n !== lastReaction);
        name = choices[Math.floor(Math.random() * choices.length)];
      }
      lastReaction = name;
      reaction = { recipe: REACTIONS[name], start: elapsed, until: elapsed + seconds, strength, name };
    },
    /** 気持ちを顔に出す（emotions.js の FEELINGS の名前。seconds 秒、strength 0..1） */
    emote(name, seconds = 2.6, strength = 1) {
      const recipe = FEELINGS[name];
      if (recipe) reaction = { recipe, start: elapsed, until: elapsed + seconds, strength, name, feeling: true };
    },
    /** 場面の顔つき（{ 表情: 重み }）。null でふだんの顔 */
    setMood(face) { mood = face ?? null; },
    /** 口の形を入れる（{ aa, ih, ou, ee, oh }、0..1）。null で閉じる */
    setMouth(shape) {
      for (const name of MOUTH_SHAPES) mouthWant[name] = shape?.[name] ?? 0;
    },
    /** 検証用：いまの口の開き（いちばん大きい形の値） */
    get mouthOpen() { return Math.max(...MOUTH_SHAPES.map((n) => mouthNow[n])); },
    /** 検証用：いまのリアクションの名前 */
    get reactionName() { return reaction && elapsed < reaction.until ? reaction.name : null; },
    /** 指を開く度合い（0 = 軽く握る、1 = 開く） */
    setHandOpen(value) { handOpenWant = clamp01(value); },
    /**
     * 棒を握る（0〜1）。取っ手・鎖・竿・ハンドルを持つあいだ 1。side（'left' / 'right'）を渡すとその手だけ
     * （value が null ならその手を両手の値に戻す）。side なしで呼ぶと、片手だけの値も解く
     */
    setGrip(value, side = null) {
      if (side === 'left' || side === 'right') { gripSide[side] = value === null ? null : clamp01(value); return; }
      gripWant = clamp01(value);
      gripSide.left = gripSide.right = null;
    },
    /** 座っているとき、足の裏をこの高さより下へ下ろさない（地面なら 0。null でやめる） */
    /** 低い台の高さを返す関数（(x, z) => m） */
    setFloorAt(fn) { floorAt = fn; },
    setFootFloor(y) { footFloor = y ?? null; },
    /**
     * カートのペダルに足を乗せる：{ frame（カートの Object3D）, x, y, z（ペダルの板の真ん中。左右は ±x）, floor（床の高さ）, press: { left, right } }。
     * 場所は frame のローカル、press は踏みぐあい 0〜1。null でやめる
     */
    setPedals(spec) { pedals = spec; },
    /** 投球の体幹・脚の姿勢。null で解除 */
    setThrowPose(pose) { throwPose = pose; },
    /**
     * 泳ぐ（スキューバ）。on で、うつ伏せのばた足へ（0.3 秒ほどで移る）。phase はばた足の位相、kick は脚の振れ（0..1）
     */
    setSwim(on, phase = swimPhase, kick = 1) { swimWant = on ? 1 : 0; swimPhase = phase; swimKick = kick; },
    get swimming() { return swimAmount > 0.5; },
    /** 腰のボーンの、足元（体の根元）からの高さ */
    get hipsHeight() { return hipsRestY; },
    /**
     * 外から座らせる（カートの座席など。drive しているときだけ効く）。amount は座りの
     * 混ざり具合、style は 'kart'（カートの座席）か 'lounge'（背もたれに預けて脚を伸ばす）。
     * skirt: true で、スカートを腿に沿わせる（向かいに人が座るとき。カートの座席はいつも）。
     * straddle: true で、細い板をまたいで脚を開いて座る（シーソー）
     */
    setSeat(amount, style = 'kart', { skirt = false, straddle: wantStraddle = false } = {}) {
      if (!driver) return;
      sitAmount = clamp01(amount);
      // straddle: true で、細い板をまたいで脚を開いて座る（シーソー）
      straddle = wantStraddle ? 1 : 0;
      lounge = style === 'lounge' ? 1 : 0;
      kartSeat = style === 'kart' && sitAmount > 0 ? 1 : 0;
      skirtOnLegs((kartSeat > 0 || skirt) && sitAmount > 0.35);
      napAmount = 0;
      tuck = 0;
      legCross = 0;
      legCrossWant = 0;
    },
    /** またいで座った板の上に、スカートの前を乗せる。matrix は板のワールド行列、shape は clothboard.js。amount 0 で元へ戻す */
    setClothBoard(matrix, shape, amount) { clothBoard?.set(matrix, shape, amount); },
    /** 座面の高さ top に、脚を前へ伸ばして座るときのルート（足元）の高さ */
    seatRootY(top) { return top + LOUNGE_LIFT - hipsRestY - legTopOffset; },
    /**
     * 左右の手を別々の点へ伸ばす（投球用）。null を渡すと両手で 1 点へ伸ばす
     * ふだんの reach に戻る。pole は肘を逃がす向き（ワールド）
     */
    reachHands(spec) {
      if (!spec) {
        // 抜けた瞬間は、いま手のある所（両手のあいだ）から両手の IK を続ける。
        // 投げる前の古い目標と効き具合が戻ってくると、腕が一瞬でどこかへ飛ぶ
        // （両手とももう離しきっているときは、続けるものがない）
        if (hands.active) { armTarget.copy(catchPoint); armAmount = armWant = hands.left.amount + hands.right.amount > 0.001 ? 1 : 0; armFollow = false; }
        hands.active = false;
        return;
      }
      hands.active = true;
      for (const side of ['left', 'right']) {
        const src = spec[side];
        hands[side].amount = src ? clamp01(src.amount ?? 1) : 0;
        if (src?.target) hands[side].target.copy(src.target);
        hands[side].pole = src?.pole ?? null;
        hands[side].hang = Boolean(src?.hang);
        hands[side].out = src?.out ?? HANG.out;        // hang の手を、体の外へ向けてよい角度（体の横の棒を握るときは大きく）
        // 膝の上に置く手：スカートがふくらんでいれば、target より上へ（布の上へ）出す。flat も渡すと、その向きに指を伸ばす。
        // ahead は、布がふくらんだぶん膝のほうへ出す割合（flat を渡したときは、省くと 0）
        hands[side].lap = Boolean(src?.lap);
        hands[side].aside = src?.aside ?? 0;
        // 台の縁を握る（aside といっしょに使う）：{ x, z, nx, nz, pitch }。縁の上の点、台から外へ向かう向き、手を下へ傾ける量（正接）
        hands[side].edge = src?.edge ?? null;
        hands[side].ahead = src?.ahead ?? (src?.flat ? 0 : 1);
        // 棒を握る：axis は握る棒の向き（親指の側）。target は棒の中心（拳の穴）になる
        if (src?.grip) hands[side].axis = (hands[side].axis ?? new THREE.Vector3()).copy(src.grip).normalize();
        else hands[side].axis = null;
        // thick：握る棒の半径（m）。指をその太さに巻きつける
        hands[side].thick = src?.thick ?? 0.012;
        // along：指の付け根の向き（棒に直角）。渡すと、肩からの向きの代わりに使う。lean：棒を手のひらの中で斜めに通す量（省くと、吊るす手は前腕から決める）
        hands[side].rim = src?.rim ?? 0;      // 輪を握るときの、輪の半径
        hands[side].along = src?.along ?? null;
        hands[side].lean = src?.lean ?? null;
    hands[side].wrist = src?.wrist ?? null;
        // 平手で置く：flat は指の向き（水平）。target は手のひらの中心。手のひらを下へ向ける
        if (src?.flat) hands[side].flat = (hands[side].flat ?? new THREE.Vector3()).copy(src.flat).setY(0).normalize();
        else hands[side].flat = null;
      }
    },
    /** 肩の関節（ワールド） */
    /** 肩から手首までの腕の長さ */
    armLength(side) { return (bones[`${side}LowerArm`]?.position.length() ?? 0.24) + (bones[`${side}Hand`]?.position.length() ?? 0.22); },
    shoulder(side, out = new THREE.Vector3()) { return bones[`${side}UpperArm`].getWorldPosition(out); },
    /** 片手の手のひらの中心（ワールド） */
    palm(side, out = new THREE.Vector3()) { return palmOf(side, out); },
    /** 体の向きを直接決める（投球中に体の正面を相手へ固定する） */
    setYaw(value) { yaw = value; group.rotation.y = yaw; },
    /** 部屋から掃き出し窓までの道順（経路の節点をたどってソファの前から出る） */
    exitRoute() {
      const size = ROUTE.length;
      // ビリヤードの部屋（本の部屋の東の壁より東）にいれば、東の壁の出入り口を通って、ソファの南（節点 4）から
      const inAnnex = group.position.x > ANNEX_DOOR.wallX;
      const from = inAnnex ? 4 : nearestNode();
      const lead = inAnnex ? ANNEX_DOOR.path.map((p) => p.clone()) : [];
      const forward = (EXIT_NODE - from + size) % size;
      const backward = (from - EXIT_NODE + size) % size;
      const step = forward <= backward ? 1 : -1;
      const points = [ROUTE[from].clone()];
      for (let i = from; i !== EXIT_NODE;) {
        i = (i + step + size) % size;
        points.push(ROUTE[i].clone());
      }
      return lead.concat(points, EXIT_PATH.map((p) => p.clone()));
    },
    /** 掃き出し窓から部屋へ戻る道順（exitRoute の窓より先を逆にたどる） */
    entryRoute() {
      return [...EXIT_PATH].reverse().map((p) => p.clone()).concat([ROUTE[EXIT_NODE].clone()]);
    },
    exitNode: () => EXIT_NODE,
  };

  function update(dt) {
    if (!vrm) return;
    if (driver) clock += dt;
    else if (wander) updateBehavior(dt);
    applyPose();
    applyGait();
    narrowStance();
    applyIdle(dt);
    applyTorso(dt);
    applyGaze(dt);
    applyCrouch(dt);
    applyPosture();
    applyThrow();
    applyFootFloor();
    applyArms(dt);
    applyWave(dt);
    applySwim(dt);
    applyFingers(dt);
    onPosed?.();
    // スプリングボーン（髪・服）、視線、表情をまとめて進める
    vrm.update(dt);
    if (swimAmount > 0.01) openEyes(swimEyes.open * swimAmount);
    hairWind?.update(dt);
    trimAim(dt);
    // 足が地面に沈まないように（vrm.update で骨が決まったあとで測る）
    keepFeetAboveGround(dt);
    followHem();
    // 影は足の骨の位置から置くので、骨が決まってから
    updateFootShadows();
    updateRim(dt);

    // 座っているあいだはスカートの揺れを毎フレーム初期状態へ戻す。
    //
    // 腿をほぼ水平まで上げると、スプリングボーンだけでは裾が腿に乗り上げて
    // めくれ上がってしまう（スカートのコライダーは立ち姿勢を前提に作られて
    // いることがほとんど）。揺れを止めると、モデルが作られたときの「垂れた」
    // 形に落ち着く。腿にわずかに食い込むが、めくれるよりはずっとよい。
    if (sitAmount > 0.5 || settleSprings > 0) {
      // 頭につながる毛束（hairLock_）は、座っていても揺らし続ける。止めると、顔を回したとき髪が 1 枚の板のように回って胸へ入る
      if (settleSprings > 0) vrm.springBoneManager?.reset?.();
      else for (const joint of vrm.springBoneManager?.joints ?? []) if (!/^hairLock_/.test(joint.bone.name)) joint.reset();
      if (settleSprings > 0) settleSprings--;
      if (sitAmount > 0.5) drapeSkirt();
    }
  }

  /**
   * 前の布・後ろの布の骨（hemFront・hemBack。ドレスの子）を、脚に合わせて回す。
   * 前の布は前に出ているほうの腿、後ろの布は後ろのほうの腿に付く。左右の脚に別々に付けると、歩くとズボンのように見える。
   * 座って両脚がそろうと、どちらも腿と同じ向きになるので、布は腿の上に乗ったまま
   */
  let hem = null;
  const _hemL = new THREE.Quaternion();
  const _hemR = new THREE.Quaternion();
  const _hemV = new THREE.Vector3();
  function findHem() {
    const front = vrm.scene.getObjectByName('hemFront');
    const back = vrm.scene.getObjectByName('hemBack');
    const left = vrm.humanoid?.getRawBoneNode('leftUpperLeg');
    const right = vrm.humanoid?.getRawBoneNode('rightUpperLeg');
    if (!front || !back || !left || !right) return;
    // 腰の骨は傾いて作られていることがあるので、「前」と「下」を腰の骨から見た向きに直しておく
    vrm.scene.updateWorldMatrix(true, true);
    const toHips = left.parent.getWorldQuaternion(new THREE.Quaternion()).invert().multiply(vrm.scene.getWorldQuaternion(new THREE.Quaternion()));
    hem = { front, back, left, right, ahead: new THREE.Vector3(0, 0, 1).applyQuaternion(toHips), down: new THREE.Vector3(0, -1, 0).applyQuaternion(toHips), restL: left.quaternion.clone().invert(), restR: right.quaternion.clone().invert(), at: front.position.clone() };
  }
  function followHem() {
    if (!hem) return;
    _hemL.copy(hem.left.quaternion).multiply(hem.restL);
    _hemR.copy(hem.right.quaternion).multiply(hem.restR);
    const pitch = (q) => { _hemV.copy(hem.down).applyQuaternion(q); return Math.atan2(_hemV.dot(hem.ahead), _hemV.dot(hem.down)); };   // 前へ上げると +
    const t = clamp01((pitch(_hemL) - pitch(_hemR)) / 0.3 + 0.5);
    const k = t * t * (3 - 2 * t);      // 1 で左脚が前
    hem.front.quaternion.slerpQuaternions(_hemR, _hemL, k);
    hem.back.quaternion.slerpQuaternions(_hemL, _hemR, k);
    // 座ると、お尻と腰まわりに布を取られて前の裾が腿の半ばまで上がる。両脚がそろって上がったぶんだけ、前の布を膝のほうへ送る（歩きでは 0）
    const up = clamp01((Math.min(pitch(_hemL), pitch(_hemR)) - 0.7) / 0.6);
    const e = up * up * (3 - 2 * up);
    // 布は立ったときに腿より前へ張り出しているので、そのまま上げると腿から浮いて、前から中が見える。腿の上へ下ろす
    hem.front.quaternion.premultiply(_hemL.setFromAxisAngle(_hemV.crossVectors(hem.ahead, hem.down).normalize(), HEM_DROP * e));
    _hemV.copy(hem.down).applyQuaternion(hem.front.quaternion);
    hem.front.position.copy(hem.at).addScaledVector(_hemV, HEM_SLIDE * e);
  }

  /**
   * カートの座席で、スカートの前（と横）を膝のほうへ垂らす。脚を前へ伸ばして座ると、
   * スカートの前は腿の上に水平に乗ったままで、腿のあいだから中が見えてしまう。
   * 前のスカートのボーンを、体の左右の軸まわりに下へ回して、腿のあいだへ垂らす。
   * スプリングボーンのボーンは matrixAutoUpdate が切られているので、回したら
   * updateMatrix を呼ぶ（呼ばないと描画に効かない。これで一度つまずいた）。
   */
  let drapeBones = null;
  const _drapeAxis = new THREE.Vector3();
  const _drapeLocal = new THREE.Vector3();
  const _drapeParent = new THREE.Quaternion();
  const _drapeQ = new THREE.Quaternion();
  let lapSkirt = false;   // 揺れ骨が腿の子のスカートか（座ったとき、布が腿の少し上に乗る）
  function findDrapeBones() {
    if (!drapeBones) {
      drapeBones = [];
      const thighs = ['leftUpperLeg', 'rightUpperLeg'].map((n) => vrm.humanoid?.getRawBoneNode(n)).filter(Boolean);
      for (const joint of vrm.springBoneManager?.joints ?? []) {
        const bone = joint.bone;
        // チェーンの根元（親がスカートのボーンでないもの）の、前と横
        if (!/skirt/i.test(bone.name) || /coat/i.test(bone.name) || /skirt/i.test(bone.parent?.name ?? '')) continue;
        // 腿の子の揺れ骨は、腿といっしょに持ち上がって布が腿から浮く。座席の種類によらず、前だけを腿の上へ下ろす
        if (thighs.includes(bone.parent)) {
          lapSkirt = true;
          if (/front/i.test(bone.name)) drapeBones.push({ bone, angle: SKIRT_DRAPE_LAP, lap: true });
          continue;
        }
        if (/front/i.test(bone.name)) drapeBones.push({ bone, angle: SKIRT_DRAPE_FRONT });
        else if (/side/i.test(bone.name)) drapeBones.push({ bone, angle: SKIRT_DRAPE_SIDE });
      }
    }
    return drapeBones;
  }
  function drapeSkirt() {
    findDrapeBones();
    _drapeAxis.set(Math.cos(yaw), 0, -Math.sin(yaw));   // 体の左（+X）。この軸まわりの + が前を下げる向き
    for (const { bone, angle, lap } of drapeBones) {
      if (!lap && kartSeat <= 0) continue;
      bone.parent.updateWorldMatrix(true, false);
      bone.parent.getWorldQuaternion(_drapeParent).invert();
      _drapeQ.setFromAxisAngle(_drapeLocal.copy(_drapeAxis).applyQuaternion(_drapeParent), lap ? angle * Math.min(1, (sitAmount - 0.5) * 2) * (longSkirt ? 1 : 1 - legCross) : angle);
      bone.quaternion.premultiply(_drapeQ);
      bone.updateMatrix();
      bone.updateMatrixWorld(true);
    }
  }

  return {
    group,
    ready,
    update,
    /** 投げられたら目で追う対象（野球ボールなど）を登録する */
    watch(object) { watched = object; },
    /**
     * 体の縁に足す光（リムライト）。空の色と強さ（0〜1 ほど）。0 で消える。
     * 屋外では空の色、夜は月明かりの青で、背景から体の輪郭を浮かせる
     */
    setRim(color, strength = 1) { rimWant.set(color).multiplyScalar(strength); },
    get vrm() { return vrm; },
    /** 検証用。腿まで隠れるスカートの子か */
    get longSkirt() { return longSkirt; },
    get wearsSkirt() { return wearsSkirt; },
    /** 検証用：膝の布の測り方（頂点と三角形の数、手ごとの高さと傾き） */
    get lapInfo() { return { verts: lapVerts?.length, tris: lapTris?.length / 3, left: lapOf.left, right: lapOf.right }; },
    /** 検証用 */
    get skirtPoints() { return skirtPoints; },
    /** ライセンス表記用。読み込み前は null */
    get meta() { return vrm?.meta ?? null; },
    /** キャッチボールなど、外から体を動かすための窓口 */
    body,
    /**
     * 検証用。指定の座り方でソファに座らせたまま止める（状態機械は動かさない）。
     * style: 'upright' | 'lounge' | 'nap'、arms / legs: 腕組み・足組み（0..1）
     */
    /** 検証用。いまいる所から、指定の座り方で座りにいかせる（状態機械はそのまま動く） */
    debugPlanSit(style = 'upright') {
      const seat = style === 'nap' ? napSeat() : SEATS[0];
      queue.length = 0;
      planSit(seat, style);
    },
    debugSeat({ style = 'upright', seat = 0, arms = 0, legs = 0 } = {}) {
      const base = style === 'nap' ? napSeat() : SEATS[seat];
      seated = { ...base, style };
      sitAmount = 1;
      lounge = style === 'lounge' ? 1 : 0;
      napAmount = style === 'nap' ? 1 : 0;
      armCross = armCrossWant = arms;
      legCross = legCrossWant = legs;
      yaw = seated.yaw;
      group.rotation.y = yaw;
      const p = style === 'nap' ? napPoint() : seatPoint(style);
      group.position.set(p.x, style === 'nap' ? napRootY() : sitRootY(style), p.y);
      seatRoot.copy(group.position);
      gait = 0;
      state = style === 'nap' ? 'nap' : 'sit';
      stateUntil = Infinity;
      settleSprings = 2;
    },
    /** デバッグ用 */
    get state() { return driver ? `driven:${driver.state ?? ''}` : state; },
    /** 検証用。いま相手と目を合わせているか */
    get eyeContact() { return contact; },
    /** 検証用。微笑みの濃さ（0..1） */
    get smiling() { return smileNow; },
    /** 検証用。にっこり笑っている濃さ（0..1） */
    get grinning() { return grinNow; },
    /** 検証用。目だけで見ているか */
    get eyesOnly() { return contact && contactEyes; },
    route: ROUTE,
    seats: SEATS,
  };
}
