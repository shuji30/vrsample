/**
 * 女の子の気持ちと表情。
 *
 * - FEELINGS   … 気持ちごとの顔（VRM の表情の重み・首のかしげ・うなずき）。steps は途中で顔が変わる
 * - feelingFor … セリフ（voice.js の種類と文）から、その気持ちを選ぶ
 * - moodFor    … しゃべっていないあいだの、場面ごとのうすい顔つき（勝負中は真剣、コースターの上りは不安げ など）
 *
 * 顔を実際に動かすのは character.js（body.emote・body.setMood）。目が合ったときの微笑みと寝顔は、いつも場面の顔つきより優先する。
 */

export const FEELINGS = {
  // うれしい
  ureshii: { face: { happy: 0.85 }, tilt: 0.05 },
  ooyorokobi: { face: { happy: 1.0 }, tilt: 0.05, nod: -0.10 },
  nikoniko: { face: { happy: 0.4, relaxed: 0.45 }, tilt: 0.05 },
  tere: { face: { happy: 0.5, relaxed: 0.35 }, tilt: -0.18, nod: 0.09 },
  tokui: { face: { happy: 0.55, relaxed: 0.2 }, tilt: 0.10, nod: -0.10 },
  wink: { steps: [{ until: 0.9, face: { blinkRight: 1.0, happy: 0.75 }, tilt: 0.14 }, { face: { happy: 0.6 }, tilt: 0.08 }] },
  // くつろぐ・うっとり
  uttori: { face: { relaxed: 0.35, happy: 0.3 }, tilt: 0.08, nod: -0.04 },
  akubi: { steps: [{ until: 1.3, face: { relaxed: 0.9, oh: 0.7 }, nod: -0.10 }, { face: { relaxed: 0.7 }, nod: 0.04 }] },
  // おどろく
  odoroki: { steps: [{ until: 0.9, face: { surprised: 0.75 }, nod: -0.06 }, { face: { happy: 0.7 }, tilt: 0.06 }] },
  bikkuri2: { face: { surprised: 0.7 }, nod: -0.05 },
  kyaa: { steps: [{ until: 1.0, face: { surprised: 0.9 }, nod: -0.05 }, { face: { happy: 0.55 }, tilt: -0.06 }] },
  zekkyou: { steps: [{ until: 2.6, face: { surprised: 1.0 }, nod: -0.08 }, { face: { happy: 0.8 }, nod: -0.04 }] },
  // こわい・どきどき
  kowai: { face: { sad: 0.65, surprised: 0.16 }, nod: 0.06 },
  dokidoki: { face: { sad: 0.3, surprised: 0.18 }, tilt: -0.05 },
  // かなしい・くやしい
  shonbori: { face: { sad: 0.9 }, tilt: -0.08, nod: 0.14 },
  zannen: { face: { sad: 0.55 }, tilt: 0.08, nod: 0.06 },
  gomen: { steps: [{ until: 1.4, face: { sad: 0.7 }, nod: 0.18 }, { face: { relaxed: 0.5, happy: 0.2 }, nod: 0.02 }] },
  makechatta: { steps: [{ until: 1.5, face: { sad: 0.8 }, nod: 0.12 }, { face: { happy: 0.6 }, tilt: 0.06 }] },
  kuyashii: { face: { angry: 0.6, sad: 0.3 }, tilt: -0.06, nod: 0.08 },
  // おこる・真剣
  punpun: { face: { angry: 0.9 }, tilt: 0.08, nod: 0.04 },
  itai: { steps: [{ until: 0.6, face: { surprised: 0.8 } }, { face: { angry: 0.65 }, tilt: 0.08, nod: 0.05 }] },
  kiai: { face: { angry: 0.4, happy: 0.15 }, nod: 0.05 },
};

/** 文を見て決める（同じ種類の中に、喜びと悔しさが混ざっているため）。上から順に見る */
const BY_TEXT = [
  [/くやしい/, 'kuyashii'],
  [/ぶつけないで|きをつけてね！|だしすぎ！/, 'itai'],
  [/こわい|おちちゃう/, 'kowai'],
  [/まけちゃった|まけた(?![くら])/, 'makechatta'],
  [/ごめん/, 'gomen'],
  [/ふぁ|ふわぁ|ねちゃってた|よくねた|おはよ…/, 'akubi'],
  [/(^|[^な])きゃ|わわ|ひゃあ/, 'kyaa'],
  [/てれるね|えへへ、ありがと|うれしい/, 'tere'],
  [/わあ|わぁ|みてみて|あっ、(クジラ|イルカ|トビウオ|おうち|ひこうじょう)/, 'odoroki'],
];

/** 種類で決める。いくつか書いた中から選ぶ。ここに無い種類（案内・ふつうの受け答え）は、顔を変えない */
const BY_KIND = {
  // 喜ぶ・ほめる
  playerCatch: ['ureshii', 'nikoniko', 'wink'], herCatch: ['tokui', 'ureshii'], rally: ['ooyorokobi', 'ureshii'], invite: ['nikoniko', 'ureshii'], goIn: ['nikoniko'],
  greet: ['nikoniko'], guideHello: ['ooyorokobi'], guideCatch: ['nikoniko'], guideSit: ['nikoniko'], guideNext: ['ureshii'], girlNamed: ['tere'], talkName: ['ureshii'],
  tennisInvite: ['kiai', 'ureshii'], kartInvite: ['kiai', 'ureshii'], tennisNice: ['ureshii', 'odoroki', 'wink'], tennisRally: ['ooyorokobi'], tennisPlayerMiss: ['nikoniko'],
  corgiPet: ['uttori', 'nikoniko'], corgiZoom: ['odoroki', 'ureshii'], corgiFetch: ['ureshii'], corgiBring: ['ureshii', 'nikoniko'],
  // 花火・景色
  fireworksStart: ['odoroki'], fireworksBurst: ['odoroki', 'uttori', 'ureshii'],
  // 勝負
  gt3Invite: ['kiai'], gt3Grid: ['kiai'], gt3Go: ['kiai'], gt3Pass: ['tokui', 'wink'], gt3Overtaken: ['kuyashii', 'bikkuri2'], gt3LastLap: ['kiai'], gt3Win: ['ooyorokobi'], gt3Lose: ['odoroki'], gt3Again: ['kiai'], gt3Bump: ['itai'],
  raceGrid: ['nikoniko'], raceReady: ['kiai'], raceGo: ['kiai'], racePass: ['tokui', 'wink'], raceOvertaken: ['kuyashii', 'bikkuri2'], raceLastLap: ['kiai'], raceHerWin: ['ooyorokobi'], racePlayerWin: ['odoroki'],
  tennisHit: ['kiai'], tennisNet: ['zannen'], tennisOut: ['zannen'], tennisMyNet: ['gomen'], tennisMyOut: ['shonbori'], tennisMiss: ['kuyashii', 'shonbori'],
  beachArrive: ['ooyorokobi'], beachServe: ['kiai', 'ureshii'], beachHit: ['kiai'], beachRally: ['ureshii'], beachMiss: ['zannen'], beachPointGirl: ['tokui'], beachPointPlayer: ['kuyashii', 'zannen'], beachWin: ['ooyorokobi'], beachLose: ['makechatta'],
  beachWait: ['punpun', 'nikoniko'], beachWater: ['kyaa'], beachShellFirst: ['ureshii'], beachShell: ['nikoniko'], beachShellAll: ['ooyorokobi'], beachLeave: ['nikoniko'],
  billiardInvite: ['ureshii'], billiardMyTurn: ['kiai'], billiardPot: ['ooyorokobi', 'tokui'], billiardNice: ['ureshii', 'odoroki'], billiardMiss: ['shonbori', 'zannen'], billiardScratch: ['zannen'], billiardFoul: ['zannen'], billiardFoulMine: ['gomen'], billiardWin: ['ooyorokobi'], billiardLose: ['kuyashii'], billiardAgain: ['kiai'],
  golfInvite: ['ureshii'], golfMyTurn: ['kiai'], golfPlayerIn: ['ureshii', 'wink'], golfPlayerAce: ['odoroki'], golfGirlIn: ['ooyorokobi'], golfGirlAce: ['ooyorokobi'], golfClose: ['zannen'], golfWin: ['tokui', 'ooyorokobi'], golfLose: ['kuyashii'], golfDraw: ['nikoniko'],
  // 乗り物
  coasterInvite: ['ureshii'], coasterReady: ['dokidoki'], coasterLift: ['dokidoki', 'kowai'], coasterTop: ['kowai'], coasterDrop: ['zekkyou'], coasterLoop: ['kyaa'], coasterFun: ['kyaa', 'ooyorokobi'], coasterEnd: ['ureshii'],
  ferrisInvite: ['ureshii'], ferrisReady: ['tere'], ferrisUp: ['uttori'], ferrisSea: ['odoroki', 'uttori'], ferrisTop: ['odoroki'], ferrisDown: ['zannen'], ferrisEnd: ['nikoniko'], ferrisAsk: ['nikoniko'], ferrisWhat: ['nikoniko'], ferrisFun: ['uttori', 'nikoniko'],
  carouselInvite: ['ureshii'], carouselReady: ['nikoniko'], carouselStart: ['ooyorokobi'], carouselFun: ['ureshii', 'uttori'],
  burankoInvite: ['ureshii'], burankoSync: ['ureshii'], burankoHigh: ['ooyorokobi'], burankoPump: ['punpun', 'nikoniko'], seesawInvite: ['ureshii'], seesawUp: ['ooyorokobi'], seesawHigh: ['ooyorokobi'], seesawKick: ['punpun'],
  cruiseInvite: ['ureshii'], cruiseLighthouse: ['odoroki'], cruiseIsland: ['odoroki'], cruiseFun: ['uttori', 'nikoniko'], cruiseBack: ['zannen'], cruiseEnd: ['ureshii'], cruiseTurn: ['kyaa'], cruiseDolphin: ['odoroki'], cruiseDolphinJump: ['odoroki'], cruiseBump: ['itai'], flyingFish: ['odoroki'],
  whaleFound: ['odoroki'], whaleBlow: ['odoroki'], whaleJump: ['odoroki'], whaleDive: ['odoroki', 'zannen'], diveStart: ['ureshii'], diveFun: ['uttori', 'ureshii'], diveClown: ['ooyorokobi'], diveEnd: ['ooyorokobi'],
  jetInvite: ['ureshii'], jetReady: ['dokidoki'], jetGo: ['ooyorokobi'], jetFast: ['kyaa'], jetTurn: ['kowai'], jetBump: ['itai'], jetBumpSoft: ['bikkuri2'], jetFun: ['ureshii'], jetStop: ['uttori'], jetBye: ['ureshii'],
  airfieldArrive: ['odoroki'], cessnaInvite: ['ureshii'], cessnaReady: ['dokidoki'], cessnaRoll: ['dokidoki'], cessnaLiftoff: ['odoroki'], cessnaHigh: ['odoroki'], cessnaHouse: ['odoroki'], cessnaSea: ['uttori'], cessnaCircuit: ['odoroki'], cessnaTurn: ['kyaa'], cessnaFun: ['uttori'], cessnaLanding: ['ureshii'], cessnaCrash: ['kowai'], cessnaBye: ['ureshii'],
  f40Invite: ['odoroki', 'ureshii'], f40Start: ['ooyorokobi'], f40Highway: ['ureshii'], f40Ramp: ['kyaa'], f40Night: ['uttori'], f40Fast: ['kyaa'], f40VeryFast: ['kowai'], f40Sea: ['odoroki'], f40Airfield: ['odoroki'], f40Corner: ['kyaa'], f40Fun: ['nikoniko', 'uttori'], f40Home: ['nikoniko'], f40Bye: ['ureshii'],
  horseInvite: ['ureshii'], horseRideStart: ['ooyorokobi'], horseTandem: ['uttori', 'nikoniko'], horseTandemStop: ['nikoniko'], horseDismount: ['nikoniko'], horseTrot: ['ureshii'], horseCanter: ['ooyorokobi'], horseHalt: ['nikoniko'], horseCheer: ['ureshii'],
  fishingInvite: ['ureshii'], fishingReady: ['kiai'], fishingBite: ['bikkuri2'], fishingCaught: ['ooyorokobi', 'odoroki'], fishingEscaped: ['shonbori', 'zannen'], fishingGirlCaught: ['ooyorokobi', 'tokui'], fishingChat: ['zannen', 'uttori'],
  bikeBest: ['odoroki'], bikeCheer: ['ureshii'], unreachable: ['zannen', 'punpun'], fumble: ['zannen'], playerMiss: ['nikoniko'], wake: ['akubi'],
  // 話す
  seatSitHouse: ['nikoniko'], seatSitTable: ['nikoniko'], seatSitGarden: ['uttori'], seatSitBeach: ['uttori'], talkIdle: ['uttori'], talkIdleBeach: ['uttori'], talkFood: ['ureshii'], talkPlay: ['ureshii'], talkCorgi: ['nikoniko'], talkThanks: ['tere'], talkSleepy: ['akubi'],
  talkDream: ['uttori'], talkHungry: ['zannen'], talkSea: ['uttori'], talkStars: ['uttori'], talkLikeSea: ['ureshii'], talkLikeBoth: ['ureshii'], talkNextTennis: ['kiai'], talkNextKart: ['kiai'], talkNextFerris: ['ureshii'], talkMeCute: ['tere'], talkMeFun: ['ureshii'], talkMeSecret: ['punpun'],
  talkFunYes: ['ureshii'], talkFunSoSo: ['zannen'], talkSweetYes: ['ureshii'], talkSweetNo: ['nikoniko'],
};

/** その顔を続ける長さ（秒） */
const SECONDS = { zekkyou: 4.2, akubi: 3, makechatta: 3.4, gomen: 3, shonbori: 3, wink: 2.2 };

/** セリフに合う気持ち。{ name, seconds } か null（顔を変えない）。feel は、その子だけの場面ごとの顔（girlpersonality.js） */
export function feelingFor(kind, line = '', feel = null) {
  const kinds = feel?.[kind] ? [feel[kind]] : BY_KIND[kind];
  let name = BY_TEXT.find(([re]) => re.test(line))?.[1] ?? null;
  // 絶叫は、文（「わあああ」）で決めると普通のおどろきになってしまう
  if (kind === 'coasterDrop') name = 'zekkyou';
  if (!name && kinds) name = kinds[Math.floor(Math.random() * kinds.length)];
  return name ? { name, seconds: SECONDS[name] ?? 2.6 } : null;
}

const MOODS = {
  serious: { angry: 0.22 },                       // 勝負の最中
  uneasy: { sad: 0.4, surprised: 0.12 },          // コースターの上り
  scared: { sad: 0.5, surprised: 0.16 },          // 頂上
  scream: { surprised: 0.7 },                     // 落ちているあいだ・宙返り
  dreamy: { relaxed: 0.25, happy: 0.08 },                       // 観覧車・メリーゴーランド・馬・釣り・水の中
  wonder: { surprised: 0.16, relaxed: 0.2 },      // 花火を見上げる
};

/**
 * 場面の顔つき。state は character.state（遊びの最中は 'driven:遊び:段階…'）。
 * @returns {Record<string, number> | null}
 */
export function moodFor(state = '', { coaster = null, fireworks = false } = {}) {
  if (/^driven:coaster:ride/.test(state)) {
    if (coaster === 'lift') return MOODS.uneasy;
    if (coaster === 'top') return MOODS.scared;
    if (coaster === 'drop' || coaster === 'loop') return MOODS.scream;
    return null;
  }
  if (/^driven:(kart:drive|gt3:(lights|race)|tennis:(ready|run|swing))/.test(state)) return MOODS.serious;
  if (/^driven:(billiards|golf):.*:girl$/.test(state)) return MOODS.serious;
  if (fireworks) return MOODS.wonder;
  if (/^driven:(ferris|carousel|fishing):ride|^driven:horse:ride|^driven:dive:dive/.test(state)) return MOODS.dreamy;
  return null;
}