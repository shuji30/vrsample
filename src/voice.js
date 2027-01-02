import * as THREE from 'three';
import { audioContext, bus, busLevel } from './mixer.js';

/**
 * 女の子の声。
 *
 * ブラウザの音声合成（Web Speech API）で短い台詞をしゃべらせ、台詞の仮名の
 * 母音に合わせて口を動かす（VRM の aa / ih / ou / ee / oh）。頭の横に吹き出しも
 * 出すので、日本語の声が入っていない端末や、音を出せない場面でも伝わる。
 *
 * 声の種類は端末しだい。Windows の Edge なら Nanami（Natural）、Chrome なら
 * Google 日本語や Haruka / Ayumi、Mac なら Kyoko などが入っている。
 * 若い女性の自然な声を名前で選び、声ごとに高さと速さを合わせる。どの声も一律に
 * ピッチを上げると、自然な声（ニューラル音声）ほど機械っぽく割れて聞こえた。
 * V キーで入っている声を順に試せる（選んだ声は覚えておく）。
 *
 * 台詞は仮名で書く。口の形を母音から決めるためで、漢字だと読みが分からない。
 *
 * VOICEVOX の声：scripts/voicevox.mjs で台詞を前もって音声ファイルにしておくと
 * （voices/<女の子の id>/manifest.json）、その台詞はファイルで鳴らす。口は、ファイルに添えた
 * 「拍ごとの母音と時間」で動かすので、声とぴったり合う。声は女の子の頭の位置から聞こえる
 * （WebAudio の PannerNode。VR では向きで聞こえ方が変わる）。manifest に無い台詞
 * （名前を呼ぶ台詞など）はブラウザの音声合成で読む。?voice=tts でいつもブラウザの音声合成にできる。
 */

/**
 * 言葉を入れる台詞（{n}）で、声を前もって作っておく言葉（scripts/voicevox.mjs が読む）。
 * ゲームがこれ以外の言葉で言わせたときは、ブラウザの音声合成で読む。
 * 釣りの魚は、声では名前だけ（大きさは吹き出しに出す）。
 * 回数・個数・秒数を読みあげる台詞は置かない（2027-01-01 にやめた）
 */
export const VOICE_NUMBERS = {
  fishingCaught: ['コイ', 'フナ', 'キンギョ', 'ニジマス'],
  fishingGirlCaught: ['コイ', 'フナ', 'キンギョ', 'ニジマス'],
};
/** LINES のほかに声を作っておく台詞 */
export const EXTRA_LINES = ['このこえ、どうかな？'];
/** 数を入れた台詞（声のファイルを探すときと、作るときで同じにする） */
export function spokenLine(line, n) { return line.replace('{n}', String(n ?? '')); }

/** 場面ごとの台詞。同じ場面でも毎回違うものを選ぶ */
export const LINES = {
  playerCatch: ['ナイスキャッチ！', 'わぁ、じょうず！', 'やったね！', 'いいかんじ！', 'ばっちり！'],
  herCatch: ['とれたっ！', 'ナイスボール！', 'よしっ！', 'えへへ、とれた！'],
  fumble: ['あっ、ごめん！', 'わわっ！', 'おとしちゃった…'],
  playerMiss: ['ドンマイ！', 'ごめん、それちゃった！', 'あれれ？'],
  rally: ['つづいてるね！', 'すごいすごい！', 'いいちょうし！'],
  unreachable: ['とどかないよー', 'あそこにはいっちゃった…', 'とってきてー'],
  invite: ['ねえねえ、キャッチボールしよ！', 'おそとであそぼ！', 'まってー、いまいくね！'],
  goIn: ['またあそぼうね！', 'たのしかったね！'],
  wake: ['ふぁ…よくねた', 'んー…ねちゃってた', 'おはよ…'],
  greet: ['なあに？', 'どうしたの？', 'えへへ', 'いいてんきだね'],
  /** 最初の 5 分の案内（guide.js）：出迎え → キャッチボール → 座って話す → 次の遊び */
  guideHello: ['きてくれたんだ！きょうはいっぱいあそぼうね！', 'いらっしゃい！まってたよ！'],
  guideCatch: ['ねえ、おそとでキャッチボールしよ！テーブルのボール、もってきて！', 'おにわでキャッチボールしよ！ボールはテーブルのうえだよ！'],
  guideSit: ['いっぱいうごいたね。すわって、すこしおはなししよ？', 'ちょっとひとやすみしよ？ベンチにすわろ！'],
  guideNext: ['つぎはなにしてあそぶ？テニスもカートもあるよ！', 'こんどはどこいく？がけのしたには、うみもあるよ！'],
  tennisInvite: ['テニスしよ！', 'わたしもラケットとってくるね！', 'テニス？やるやる！'],
  kartInvite: ['わたしもカートにのるね！', 'カート？まけないよー！', 'よーし、きょうそうだ！'],
  /** 夜の花火：はじめて開いた / 開くたびに（ときどき） */
  fireworksStart: ['わあ、はなびだ！', 'みてみて、はなび！'],
  fireworksBurst: ['たまやー！', 'きれい！', 'おっきいね！', 'わぁ…', 'かぎやー！'],
  /** コーギー（こむぎ）：なでられた / 走りまわりはじめた */
  corgiPet: ['よしよし、こむぎ！', 'こむぎ、かわいいね！', 'なでてもらって、よかったね'],
  corgiZoom: ['こむぎ、はしりまわってる！', 'こむぎー！まってー！', 'げんきだねー！'],
  corgiFetch: ['こむぎ、とってきてー！', 'あ、こむぎがはしっていった！', 'こむぎ、がんばれー！'],
  corgiBring: ['こむぎ、えらいねー！', 'もってきてくれたね！', 'こむぎ、ありがとう！'],
  /** GT3：サーキットへ / グリッド / スタート / 抜いた・抜かれた / 最後の周 / 勝ち・負け / もう一回 */
  gt3Invite: ['サーキット！わたしも GTカーでいくね！', 'きょうそうしよ！まけないよ！'],
  gt3Grid: ['シグナル、よくみててね', 'じゅんびはいい？'],
  gt3Go: ['スタート！', 'いっくよー！'],
  gt3Pass: ['おさきにー！', 'ぬいちゃった！'],
  gt3Overtaken: ['あっ、ぬかれた！', 'はやーい！まってー！'],
  gt3LastLap: ['ラストいっしゅう！', 'さいごのいっしゅうだよ！'],
  gt3Win: ['やったー！わたしのかち！', 'いちばんだー！'],
  gt3Lose: ['まけちゃった…はやいね！', 'すごーい！いちばんだね！'],
  gt3Again: ['もういっかい？いいよ！', 'つぎはまけないよ！'],
  gt3Bump: ['きゃっ！あたったー！', 'もう、ぶつけないでー！'],
  /** メリーゴーランド：乗りにいく / 座った / 回りはじめた / 回っているあいだ */
  carouselInvite: ['メリーゴーランド？わたしものる！', 'まってー、いっしょにのろ！'],
  carouselReady: ['まえ、すわるね', 'たかくて、けしきがいいね'],
  carouselStart: ['うごいたー！', 'まわるよー！'],
  carouselFun: ['たのしいね！', 'くるくるー！', 'おうまさん、かっこいいね！', 'おうじさまみたい！', 'ずっとのってたいな'],
  beachArrive: ['うみだー！', 'すなはま、きもちいいね！'],
  beachServe: ['いくよー！', 'それー！'],
  beachHit: ['えいっ！', 'それっ！', 'はいっ！'],
  beachRally: ['つづいてるね！', 'すごいすごい！'],
  beachMiss: ['あー、おちちゃった', 'ざんねーん'],
  beachPointGirl: ['やったー！', 'いまの、とれた？', 'えへへ、わたしのてん！'],
  beachPointPlayer: ['あー、とれなかった', 'やられたー', 'じょうずー！'],
  beachWin: ['わたしのかち！もういっかいやる？'],
  beachLose: ['まけちゃった…つよいね！'],
  beachWait: ['うってー！', 'こっちこっち！'],
  beachWater: ['つめたーい！', 'きゃっ、なみ！'],
  beachShellFirst: ['かいがら、みつけたね！', 'きれいなかいがら！'],
  beachShell: ['また、みつけた！', 'いっぱいみつかるね！'],
  beachShellAll: ['ぜんぶあつめたね！すごい！'],
  beachLeave: ['またこようね', 'たのしかったね、うみ'],
  /** パットゴルフ：来る / 番 / 入った / ホールインワン / おしい / 次のホール / 勝ち負け / もう一度 */
  /** ビリヤード：来る / 番 / 入った / はずれ / スクラッチ / 勝ち負け / もう一回 */
  billiardInvite: ['ビリヤード！わたしもやる！', 'まってー、キューとってくるね！'],
  billiardMyTurn: ['わたしのばんだね', 'よーし、ねらうよ'],
  billiardYourTurn: ['あなたのばんだよ', 'どうぞー'],
  billiardPot: ['はいった！', 'やったー、はいった！'],
  billiardNice: ['ナイスショット！', 'じょうずー！'],
  billiardMiss: ['あー、はずれちゃった', 'むずかしいね…'],
  billiardScratch: ['あっ、てだまがおちちゃった', 'ファウルだよー'],
  // ファウル（手球が落ちた以外）。プレイヤーのファウル / 女の子のファウル
  billiardFoul: ['ファウルだよ。わたしのフリーボールね', 'あっ、ファウル！てだま、すきなところにおくね'],
  billiardFoulMine: ['あっ、ファウルしちゃった。フリーボールどうぞ', 'ごめん、ファウル！すきなところにおいていいよ'],
  billiardWin: ['やったー！わたしのかち！', 'ナインボール、はいったー！'],
  billiardLose: ['まけちゃった…つよいね！', 'くやしいー！'],
  billiardAgain: ['もういっかいやろ！', 'つぎはまけないよ！'],
  golfInvite: ['パットゴルフ！やるやる！', 'まってー、わたしもやる！'],
  golfYourTurn: ['あなたのばんだよ', 'どうぞー'],
  golfMyTurn: ['つぎ、わたし！', 'いくよー'],
  golfPlayerIn: ['ナイスイン！', 'はいったー！', 'じょうず！'],
  golfPlayerAce: ['ホールインワン！すごーい！'],
  golfGirlIn: ['はいった！やったー！', 'えへへ、はいった！'],
  golfGirlAce: ['ホールインワン！みてたー？'],
  golfClose: ['おしい！', 'あとちょっと！'],
  golfNext: ['つぎのホールいこ！', 'つぎ、いこいこ！'],
  golfWin: ['わたしのかちー！', 'やったー、かっちゃった！'],
  golfLose: ['まけちゃった…じょうずだね！', 'くやしいー！'],
  golfDraw: ['ひきわけだね！'],
  golfAgain: ['もういっかい、まわろ？'],
  /** ジェットコースター：乗りにいく / 座った / リフト / 頂上 / 落下 / 宙返り / 走っているあいだ / 駅に着いた */
  coasterInvite: ['ジェットコースター！のるのる！', 'まってー、いっしょにのろ！'],
  coasterReady: ['ドキドキするね…', 'バー、しっかりにぎってね！'],
  coasterLift: ['カタカタいってる…', 'たかーい！うみがみえる！', 'どんどんのぼるね…'],
  coasterTop: ['くるよ、くるよ…！', 'てっぺんだ…！'],
  coasterDrop: ['きゃーーっ！', 'わあああああ！'],
  coasterLoop: ['まわったー！', 'さかさまー！'],
  coasterFun: ['はやいはやい！', 'たのしー！', 'ひゃあ！', 'かぜがすごい！'],
  coasterEnd: ['はぁ…たのしかった！', 'もういっかい、のる？', 'どきどきしたー！'],
  cruiseInvite: ['おふね！まってー、いまいくね！', 'しまめぐり？いくいく！'],
  cruiseReady: ['おじゃましまーす！', 'よいしょっと…しゅっぱーつ！'],
  cruiseLighthouse: ['とうだいだ！ちかくでみると、おおきいね', 'あのとうだい、よるはひかるんだよ'],
  cruiseIsland: ['しまだー！みどりがきれい！', 'あのしま、だれかすんでるのかな？'],
  cruiseFun: ['かぜがきもちいいね！', 'うみ、キラキラしてる！', 'ずっとこうしてたいな…', 'いるか、いないかなー？'],
  cruiseBack: ['もうすぐ、さんばしだね', 'あっというまだったね'],
  cruiseEnd: ['ついたー！たのしかったね！', 'またのせてね！'],
  cruiseTurn: ['わあ、ぐーんとまがるね！', 'ふねがかたむいたー！'],
  cruiseWait: ['どこへいく？', 'しゅっぱつしよ！'],
  cruiseDolphin: ['あっ、イルカだ！みてみて！', 'イルカさんがいっしょにおよいでる！'],
  flyingFish: ['あっ、トビウオ！', 'みてみて、さかながとんでる！', 'トビウオだ！すごーい、とおくまでとぶね！'],
  cruiseDolphinJump: ['ジャンプしたー！すごーい！', 'わあ、たかーい！'],
  cruiseWhaleHint: ['とうだいのみなみのおきで、クジラがみられるんだって！いってみよ！', 'とうだいのむこうに、マッコウクジラがいるんだって！'],
  whaleFound: ['あっ、クジラ！おおきーい！', 'みてみて、クジラがいる！', 'マッコウクジラだ！ほんとにいたね！'],
  whaleBlow: ['しお、ふいた！', 'わあ、しおふきだー！', 'プシューって！すごーい！', 'しおふき、ななめにでるんだね！'],
  diveStart: ['いくよー、もぐろ！', 'ぶくぶく…わくわくするね！', 'サンゴ、みにいこ！'],
  diveFun: ['（ぶくぶく）…きれい！', '（ぶくぶく）…みてみて、おさかな！', '（ぶくぶく）…サンゴ、すごいね！', '（ぶくぶく）…きいろいおさかな、かわいい！', '（ぶくぶく）…あおいおさかなのむれ！'],
  diveClown: ['（ぶくぶく）…クマノミだ！かわいい！', '（ぶくぶく）…イソギンチャクに、クマノミがいる！'],
  diveEnd: ['ぷはーっ！たのしかったー！', 'またもぐろうね！'],
  whaleJump: ['ジャンプしたー！おおきーい！', 'わあっ、クジラがとんだ！', 'すっごいしぶき！', 'せなかから、ドッボーン！'],
  whaleDive: ['しっぽ！しっぽがでたよ！', 'もぐっちゃった…またでてくるかな？', 'バイバーイ、またあとでね！'],
  cruiseBump: ['きゃっ！ぶつかったー！', 'わわっ、きをつけてー！'],
  jetInvite: ['ジェットスキー！うしろにのせて！', 'まってまってー、いまいく！'],
  jetReady: ['よいしょ…しっかりつかまってるね', 'おじゃましまーす！'],
  jetGo: ['しゅっぱーつ！', 'いけいけー！'],
  jetFast: ['はやーい！しぶきがすごい！', 'きゃー！とばしすぎー！', 'かぜがきもちいい！'],
  jetTurn: ['わわっ、かたむくー！', 'きゃっ、おちちゃうー！'],
  jetBump: ['きゃっ！ぶつかったー！', 'いたた…きをつけてね！'],
  jetBumpSoft: ['あっ、ごつん', 'ちょっとあたったね'],
  jetFun: ['うみのうえ、さいこう！', 'あのしままでいってみよ！', 'みずしぶき、つめたーい！'],
  jetStop: ['ぷかぷか…', 'ここ、しずかでいいね'],
  jetBye: ['たのしかったー！', 'またのせてね！'],
  airfieldArrive: ['ひこうじょうだー！セスナ、のせてくれるの？', 'わあ、ひこうきがある！'],
  airfieldLeave: ['おかのうえに、もどろっか', 'またとぼうね！'],
  cessnaInvite: ['まってー、となりにのる！', 'わたしもいく！'],
  cessnaReady: ['シートベルト、よし！', 'ドキドキする…'],
  cessnaRoll: ['はしりだした！', 'はやくなってきたよ！'],
  cessnaLiftoff: ['うかんだー！', 'とんでる、とんでるよ！'],
  cessnaHigh: ['たかーい！くもにとどきそう！', 'みんなちいさく見えるね'],
  cessnaHouse: ['あっ、おうちだ！', 'かんらんしゃとコースターが見える！'],
  cessnaSea: ['うみがキラキラしてる！', 'しまがいっぱい見えるね'],
  cessnaCircuit: ['サーキットだ！レースしたところ！', 'コースがぜんぶ見える！'],
  cessnaTurn: ['わわっ、かたむいてる！', 'ぐるーんってなった！'],
  cessnaFun: ['そらのおさんぽ、たのしいね', 'かぜになったみたい！', 'ずっととんでいたいな…'],
  cessnaWait: ['いつでもいいよ！', 'しゅっぱつしよ！'],
  cessnaLanding: ['おりたー！じょうず！', 'ふう…ぶじについたね'],
  cessnaCrash: ['びっくりした…！', 'あぶなかったね…'],
  cessnaBye: ['たのしかったー！', 'またとぼうね！'],
  f40Invite: ['あかいくるま！となりにのっていい？', 'ドライブ？いくいく！'],
  f40Ready: ['よいしょ…ひくいね、このくるま', 'シートベルト、よし！'],
  f40Start: ['しゅっぱーつ！', 'ガレージから、でたー！'],
  f40Highway: ['こうそくどうろだ！', 'ひろーい！どこまでいく？'],
  f40Ramp: ['ぐるぐるー！めがまわるー！', 'ループばしだ！おうちまで、もうすぐだね'],
  f40Night: ['よるのこうそくどうろ、ライトがきれい…', 'あかりがずーっとつづいてるね！'],
  f40Fast: ['はやーい！', 'けしきがとんでいくみたい！'],
  f40VeryFast: ['はやすぎー！こわいよー！', 'きゃー！スピードだしすぎ！'],
  f40Sea: ['うみのうえをはしってる！', 'しまがみえるね！'],
  f40Airfield: ['あっ、ひこうじょう！', 'セスナがとまってる！'],
  f40Corner: ['わわっ、まがるー！', 'からだがもってかれるー！'],
  f40Fun: ['ドライブ、たのしいね', 'このまま、どこまでもいきたいな', 'エンジンのおと、かっこいい！'],
  f40Wait: ['いつでもいいよ！', 'しゅっぱつしよ？'],
  f40Home: ['ただいまー！', 'ガレージについたね'],
  f40Bye: ['たのしかったー！', 'またドライブしようね！'],
  /** 座って話す（seatgame.js・talk.js）：座ったとき（場所ごと）/ 立つとき / だまっているとき */
  seatSitHouse: ['となり、いい？', 'ふふ、ゆっくりしよ', 'ソファ、ふかふかだね'],
  seatSitTable: ['おちゃにしよっか', 'むかいあわせだね', 'なにはなそっか？'],
  seatSitGarden: ['いいながめだね', 'ひとやすみ、ひとやすみ', 'かぜがきもちいいね'],
  seatSitBeach: ['うみ、きらきらしてるね', 'ぼーっとするの、いいね', 'なみのおと、きこえる？'],
  seatBye: ['またおはなししようね', 'たのしかった！', 'よいしょっと'],
  talkIdle: ['…えへへ、なんでもない', 'のんびりだね', 'ふわぁ…', 'しずかだね'],
  talkIdleBeach: ['なみのおと、きもちいいね', '…ずっとこうしていたいな', 'かぜがしおのにおい', 'とおくに、ふねがみえるね'],
  talkToday: ['キャッチボールしたり、おさんぽしたり！', 'こむぎとあそんでたよ', 'おにわで、ちょうちょをおいかけてた'],
  talkFood: ['いちごのケーキ！', 'おにぎりかなあ、うめぼしの！', 'オムライス！ケチャップでえをかくの'],
  talkPlay: ['テニス！まけないよ？', 'カートレース！はやいの、すき', 'きみとあそぶの、ぜんぶすき'],
  talkCorgi: ['でしょ！おしり、ふりふりするの', 'こむぎ、きみのことすきみたい', 'もふもふで、あったかいんだよ'],
  talkThanks: ['えへへ、こちらこそ！', 'どういたしまして…てれるね', 'わたしも、ありがとう'],
  talkSleepy: ['ちょっとだけ…ふぁ', 'だいじょうぶ！まだあそべるよ', 'ねむくなったら、ソファでおひるねする'],
  talkDream: ['いつか、うみのむこうのしまにいきたいな', 'おはなやさん、やってみたい', 'ないしょ！…でも、いつかおしえるね'],
  talkStory: ['このまえね、にわにちょうちょがきたの', 'かんらんしゃのてっぺん、すごくたかいんだよ', 'いけに、おっきいコイがいるの。つれるかな？'],
  talkHungry: ['すこし！あとでおやつにしよ', 'ホットケーキ、たべたいな', 'おなか、なっちゃった…きこえた？'],
  talkRoom: ['うん、ひなたがきもちいいの', 'ソファ、ふかふかでしょ', 'まどから、にわがみえるのがすき'],
  talkGarden: ['テニスコートもあるしね！', 'おはな、もっとうえたいな', 'こむぎも、ここがすきなんだって'],
  talkSea: ['うん…ずっとみていられるね', 'なみのおと、すき', 'きみといっしょだから、もっときれい'],
  talkSwim: ['つめたそう…あしだけにする！', 'うきわがあったらね', 'きみがおよぐなら、みてる！'],
  talkStars: ['ほんとだ…ながれぼし、みえるかな', 'あのほし、いちばんひかってる', 'よぞらって、しずかでいいね'],
  talkAskSeaMountain: ['ねえ、うみとやま、どっちがすき？'],
  talkLikeSea: ['わたしも！なみのおと、いいよね'],
  talkLikeMountain: ['やまもいいね！こんど、のぼってみよっか'],
  talkLikeBoth: ['よくばりさんだ！えへへ'],
  talkAskNext: ['つぎは、なにしてあそぶ？'],
  talkNextTennis: ['よーし、まけないからね！'],
  talkNextKart: ['カート！こんどはわたしがかつよ！'],
  talkNextFerris: ['てっぺんで、いっしょにうみみよ！'],
  talkAskMe: ['ねえねえ、わたしのこと、どうおもう？'],
  talkMeCute: ['えっ…えへへ、ありがと'],
  talkMeFun: ['わたしも、いっしょだとたのしい！'],
  talkMeSecret: ['えー、きになるー！'],
  talkAskFun: ['きょう、たのしかった？'],
  talkFunYes: ['よかった！またあそぼうね'],
  talkFunSoSo: ['つぎは、もっとたのしくするね！'],
  talkFunLater: ['そっか、これからだね！なにしよっか'],
  talkAskSweet: ['あまいものと、しょっぱいもの、どっちがすき？'],
  talkSweetYes: ['いっしょだね！こんど、ケーキたべよ'],
  talkSweetNo: ['ポテトチップス、おいしいよね'],
  talkSweetBoth: ['あまいのとしょっぱいの、こうごにたべるとね、とまらないの'],
  ferrisInvite: ['かんらんしゃ？のるのる！', 'まってー、いっしょにのろ！'],
  ferrisReady: ['まえ、すわるね', 'むかいあわせだね、えへへ'],
  ferrisUp: ['あがってきたね', 'ゆっくりだね'],
  ferrisSea: ['みて、うみがみえるよ！', 'しまもみえるね！'],
  ferrisAsk: ['どうしたの？'],
  ferrisWhat: ['なあに？'],
  ferrisTop: ['てっぺんだよ！', 'たかーい！'],
  ferrisDown: ['もうおりちゃうね', 'あっというまだったね'],
  ferrisEnd: ['ついたね、たのしかった！', 'またのろうね'],
  ferrisFun: ['おうち、ちいさくみえるね', 'かぜ、きもちいいね', 'ふたりきりだね', 'ちょっとこわいかも', 'うしろ、うみきれい？', 'ゆっくりで、いいね', 'ジェットコースター、あそこにみえるよ'],
  /** 乗馬：引きにいく / 見にいく / 引き馬を始める / 引きながら / 放す / 急かされて放す / 速歩 / 駈歩 / 止まる / 応援 */
  horseInvite: ['うまにのるの？わたしものせてー！', 'まっててね、いまいくね！'],
  /** 二人乗り：乗るとき / 乗った / 走っているあいだ / 止まっているあいだ / 降りるとき */
  horseMount: ['よいしょっと…', 'まえ、すわるね'],
  horseRideStart: ['ふたりのりだね！', 'しっかりつかまってるね。いこっ！'],
  horseTandem: ['たかくて、けしきがいいね', 'ぱかぱか、たのしいね', 'かぜがきもちいい！', 'このまま、おかのうえまでいこ？'],
  horseTandemStop: ['うま、あったかいね', 'つぎはどこいく？', 'もっとはやくはしれる？'],
  horseDismount: ['たのしかった！', 'ありがとう、うまさん'],
  horseWatchInvite: ['みててあげるね！', 'がんばってー！'],
  horseLeadStart: ['ゆっくりいくよー', 'じゃあ、あるくよ。いいこいいこ'],
  horseLeadTalk: ['せなかをまっすぐにね', 'たづなはやさしくね', 'いいかんじ！', 'うま、おとなしいでしょ？', 'たかくてけしきがいいね'],
  horseRelease: ['こんどはひとりでのってみて！', 'じょうず！ひとりでもだいじょうぶだね'],
  horseSkip: ['じゃあ、ひとりでどうぞ！', 'はやくはしりたいんだね！'],
  horseTrot: ['はやあし！じょうず！', 'ぱかぱか、いいかんじ！'],
  horseCanter: ['かけあしだ！かっこいい！', 'はやーい！'],
  horseHalt: ['どうどう、いいこ', 'じょうずにとまれたね'],
  horseCheer: ['のりこなしてる！', 'かっこいいよー！', 'うまもたのしそう！'],
  /** 釣り：座りにいく / 座った / 浮きがしずんだ / 釣れた（{n} は魚と大きさ）/ 逃げた / 自分が釣れた / 待つあいだ */
  fishingInvite: ['つり？わたしもやる！', 'となりでつるね！'],
  fishingReady: ['どっちがたくさんつれるかな', 'しずかにね…'],
  fishingBite: ['ひいてる！', 'いまだよ！', 'うきがしずんだ！'],
  fishingCaught: ['やったー！{n}だ！', 'すごい！{n}！', '{n}つれたね！'],
  fishingEscaped: ['あー、にげられた…', 'ざんねーん', 'おしい！'],
  fishingGirlCaught: ['つれたー！{n}！', 'みてみて、{n}！'],
  fishingChat: ['なかなかつれないね', 'さかな、いるかなあ', 'のんびりだね'],
  /** ブランコ：乗りにいく / 座った / そろった / 高い / こいでと言う */
  burankoInvite: ['ブランコのろ！', 'となりにのるね！'],
  burankoReady: ['いっしょにこごう！', 'せーの！'],
  burankoSync: ['そろったね！', 'ぴったり！', 'いっしょだね！'],
  burankoHigh: ['たかーい！', 'そらまでいけそう！', 'きもちいいー！'],
  burankoPump: ['こいでこいで！', 'もっとこごうよ！'],
  /** シーソー：乗りにいく / 座った / 自分の側が下りた・上がった / 高い / けってと言う */
  seesawInvite: ['シーソーしよ！', 'わたし、あっちにすわるね！'],
  seesawReady: ['いくよー！', 'せーの！'],
  seesawDown: ['ギッコン！', 'よいしょ！'],
  seesawUp: ['バッタン！', 'わーい！'],
  seesawHigh: ['たかーい！', 'きゃー、たのしい！'],
  seesawKick: ['じめんをけって！', 'そっちもけってー！'],
  /** ポケバイ：見にいく / ラップ / ベスト / 応援 */
  bikeInvite: ['ポケバイ？みててあげる！', 'タイムはかってあげるね！', 'がんばってー！'],
  bikeLap: ['いいペース！', 'そのちょうし！'],
  bikeBest: ['ベストタイム！', 'はやーい！', 'きろくこうしん！'],
  bikeCheer: ['がんばれー！', 'かっこいい！', 'はやいはやい！', 'きをつけてねー！'],
  /** レース：スタートの枠に並んだ / 合図 / 抜いた・抜かれた / 最後の周 / 結果 */
  raceGrid: ['スタートのところにならんでね！', 'はやくならんで！レースしよ！'],
  raceReady: ['いくよー！', 'じゅんびはいい？', 'よーい…'],
  raceGo: ['スタート！', 'それーっ！', 'いっくよー！'],
  racePass: ['おさきにー！', 'ぬいちゃった！', 'えへへ、まえにでたよ！'],
  raceOvertaken: ['あっ、ぬかれた！', 'まってー！', 'はやーい！'],
  raceLastLap: ['ラストいっしゅう！', 'あといっしゅうだよ！'],
  raceHerWin: ['やったー！わたしのかち！', 'いちばんだー！', 'かっちゃった！えへへ'],
  racePlayerWin: ['まけちゃった…つぎはまけないよ！', 'はやいねー！くやしい！', 'すごーい！いちばんだね！'],
  /** プレイヤーのいい球が入った */
  tennisNice: ['ナイスショット！', 'いいたま！', 'うまーい！', 'はやーい！'],
  /** 自分が打った（たまに） */
  tennisHit: ['えいっ！', 'それっ！', 'よいしょ！'],
  tennisRally: ['つづいてるね！', 'ラリー、たのしいね！', 'すごいすごい！'],
  /** プレイヤーの球がネット / アウト */
  tennisNet: ['あー、ネット！', 'おしいっ！', 'ネットだー'],
  tennisOut: ['アウトー！', 'ちょっとながかったね', 'おそとだよー'],
  /** 自分の球がネット / アウト */
  tennisMyNet: ['ごめん、ネットだー', 'あちゃー、かかっちゃった'],
  tennisMyOut: ['あっ、アウトだ…', 'ごめん、ながすぎた！'],
  /** 自分が届かなかった / プレイヤーが返せなかった */
  tennisMiss: ['とどかなかったー！', 'はやすぎるよー！', 'あーん、まけた！'],
  tennisPlayerMiss: ['ドンマイ！', 'もういっかい！', 'いまのはむずかしかったね'],
};

// --- 仮名 → 母音 -----------------------------------------------------------

const VOWEL_ROWS = {
  a: 'あかさたなはまやらわがざだばぱぁゃ',
  i: 'いきしちにひみりぎじぢびぴぃ',
  u: 'うくすつぬふむゆるぐずづぶぷぅゅゔ',
  e: 'えけせてねへめれげぜでべぺぇ',
  o: 'おこそとのほもよろをごぞどぼぽぉょ',
};
const VOWEL_OF = new Map();
for (const [v, chars] of Object.entries(VOWEL_ROWS)) for (const c of chars) VOWEL_OF.set(c, v);
const SMALL = new Set(['ゃ', 'ゅ', 'ょ', 'ぁ', 'ぃ', 'ぅ', 'ぇ', 'ぉ']);

/** カタカナをひらがなへ */
const toHiragana = (c) => {
  const code = c.charCodeAt(0);
  return code >= 0x30a1 && code <= 0x30f6 ? String.fromCharCode(code - 0x60) : c;
};

/** 口の形の重み。o や a は大きく、i や e は横に開く */
const SHAPE = {
  a: { aa: 0.85 },
  i: { ih: 0.7 },
  u: { ou: 0.7 },
  e: { ee: 0.7 },
  o: { oh: 0.8 },
  n: { ou: 0.18 },
};

/**
 * 台詞を拍（モーラ）の並びにする。1 拍 = { shape, length（拍の数） }。
 * 小さい ゃゅょ は前の拍にくっつけて母音だけ差し替える。ー は前の母音を伸ばす。
 * っ と句読点は口を閉じた間にする。
 */
export function toMorae(text) {
  const morae = [];
  for (const raw of text) {
    const c = toHiragana(raw);
    if (SMALL.has(c) && morae.length) {
      const last = morae[morae.length - 1];
      if (last.vowel) last.vowel = VOWEL_OF.get(c) ?? last.vowel;
      continue;
    }
    if (c === 'ー' && morae.length) { morae[morae.length - 1].length += 1; continue; }
    if (c === 'ん') { morae.push({ vowel: 'n', length: 1 }); continue; }
    if (c === 'っ') { morae.push({ vowel: null, length: 0.7 }); continue; }
    if ('、。！？!?…,. 　'.includes(c)) { morae.push({ vowel: null, length: c === '…' ? 2.2 : 1.4 }); continue; }
    const v = VOWEL_OF.get(c);
    // 漢字や記号は読みが分からないので「あ」の口にしておく
    morae.push({ vowel: v ?? 'a', length: 1 });
  }
  return morae;
}

// --- 吹き出し ----------------------------------------------------------------

const BUBBLE = { width: 512, line1: 160, height: 300, textWidth: 430 };
/** 行の数ごとの字の大きさ（いちばん大きい / これより小さくなるなら行を増やす） */
const BUBBLE_ROWS = [{ max: 60, min: 44 }, { max: 50, min: 36 }, { max: 44, min: 0 }];
/** 行の頭に来てはいけない字 */
const NO_LINE_START = '、。！？!?…）)」』ーぁぃぅぇぉっゃゅょァィゥェォッャュョ';
/** 行の頭に来ると読みにくい助詞 */
const PARTICLES = 'をにがはのともへでてねよ';
const segmenter = typeof Intl !== 'undefined' && Intl.Segmenter ? new Intl.Segmenter('ja', { granularity: 'word' }) : null;

/**
 * 台詞を吹き出しの幅に収まる行に分ける。{ rows, size } を返す。
 * 句読点のうしろを優先して、なければ言葉の切れ目で、長さがそろうように分ける
 */
function layoutBubble(ctx, text) {
  const widthOf = (s) => { ctx.font = 'bold 100px sans-serif'; return ctx.measureText(s).width / 100; };
  const total = widthOf(text);
  const words = new Set(segmenter ? [...segmenter.segment(text)].map((w) => w.index) : []);
  const cuts = [];
  for (let i = 1; i < text.length; i++) {
    if (NO_LINE_START.includes(text[i]) || '（(「『'.includes(text[i - 1])) continue;
    const cost = /[、。！？!?…　 ]/.test(text[i - 1]) ? 0 : words.has(i) || !segmenter ? (PARTICLES.includes(text[i]) ? 0.4 : 0.22) : 0.8;
    cuts.push({ i, cost });
  }
  const measure = (rows, cost) => {
    const widths = rows.map(widthOf);
    const widest = Math.max(...widths);
    // 1〜2 文字だけの行を作らない
    const orphan = Math.min(...widths) < widest * 0.3 ? 0.4 : 0;
    return { rows, widest, score: widest / total + cost + orphan };
  };
  let best = null;
  for (let n = 1; n <= BUBBLE_ROWS.length; n++) {
    let options = [];
    if (n === 1) options = [measure([text], 0)];
    else if (n === 2) options = cuts.map((a) => measure([text.slice(0, a.i), text.slice(a.i)], a.cost));
    else {
      cuts.forEach((a, k) => cuts.slice(k + 1).forEach((b) => {
        options.push(measure([text.slice(0, a.i), text.slice(a.i, b.i), text.slice(b.i)], a.cost + b.cost));
      }));
    }
    if (!options.length) break;
    const pick = options.reduce((a, b) => (b.score < a.score ? b : a));
    const size = Math.min(BUBBLE_ROWS[n - 1].max, Math.floor(BUBBLE.textWidth / pick.widest));
    // 行を増やしても字があまり大きくならなければ、少ない行のままにする
    if (best && size < best.size * 1.15) break;
    best = { rows: pick.rows.map((r) => r.trim()), size };
    if (size >= BUBBLE_ROWS[n - 1].min) break;
  }
  return best;
}

function createBubble() {
  const canvas = document.createElement('canvas');
  canvas.width = BUBBLE.width;
  canvas.height = BUBBLE.height;
  const ctx = canvas.getContext('2d');
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  const material = new THREE.SpriteMaterial({ map: texture, transparent: true, depthWrite: false, toneMapped: false });
  const sprite = new THREE.Sprite(material);
  sprite.scale.set(0.72, 0.72 * BUBBLE.height / BUBBLE.width, 1);
  // 1 行のときの吹き出しのまん中を基準の点にする。行が増えたら上へ伸ばす（しっぽの位置は変わらない）
  sprite.center.set(0.5, BUBBLE.line1 / 2 / BUBBLE.height);
  sprite.visible = false;
  sprite.renderOrder = 4;

  function draw(text) {
    const { rows, size } = layoutBubble(ctx, text);
    const lineHeight = size * 1.25;
    const boxHeight = Math.max(BUBBLE.line1 - 44, rows.length * lineHeight + 40);
    const top = canvas.height - 34 - boxHeight;
    ctx.clearRect(0, 0, canvas.width, canvas.height);
    ctx.fillStyle = 'rgba(255, 255, 255, 0.92)';
    ctx.strokeStyle = 'rgba(40, 40, 60, 0.35)';
    ctx.lineWidth = 4;
    ctx.beginPath();
    ctx.roundRect(10, top, canvas.width - 20, boxHeight, 40);
    ctx.fill();
    ctx.stroke();
    // しっぽ（左下、女の子の顔のほうへ）
    ctx.beginPath();
    ctx.moveTo(70, canvas.height - 36);
    ctx.lineTo(44, canvas.height - 8);
    ctx.lineTo(110, canvas.height - 36);
    ctx.closePath();
    ctx.fill();
    ctx.fillStyle = '#34303a';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.font = `bold ${size}px sans-serif`;
    const middle = top + boxHeight / 2 + 2;
    rows.forEach((row, k) => ctx.fillText(row, canvas.width / 2, middle + (k - (rows.length - 1) / 2) * lineHeight, BUBBLE.textWidth));
    texture.needsUpdate = true;
  }

  return { sprite, material, draw };
}

// --- VOICEVOX の音声ファイル --------------------------------------------------

const CLIPS_URL = 'voices/voicevox/manifest.json';
const ENGINE_KEY = 'vrsample.voiceEngine';
function readEngine() {
  try { return localStorage.getItem(ENGINE_KEY); } catch { return null; }
}
function saveEngine(value) {
  try { localStorage.setItem(ENGINE_KEY, value); } catch { /* 覚えられなくても続ける */ }
}

/**
 * 前もって作った声（manifest.json とファイル）。AudioContext はユーザーの操作のあとに作る
 * （操作の前に作ると、止まったままの AudioContext ができて警告が出る）。
 * ファイルは圧縮したまま持っておき、鳴らすときに decode する（全部 decode しておくと、
 * 450 本 × 1.5 秒で 100MB を超える）
 */
function createClips(url, tone, onLoad) {
  let manifest = null;
  let base = '';
  let context = null;
  let panner = null;
  const raw = new Map();      // ファイル → Promise<ArrayBuffer>
  let current = null;         // { source, start, entry, failed }
  let token = 0;

  (async () => {
    try {
      const res = await fetch(url, { cache: 'no-cache' });
      if (!res.ok) return;
      const json = await res.json();
      if (json?.lines && Object.keys(json.lines).length) {
        manifest = json;
        base = new URL('.', new URL(url, location.href)).href;
      }
    } catch {
      // 無ければブラウザの音声合成だけで続ける
    } finally {
      onLoad?.();
    }
  })();

  function ensure() {
    if (context) return context;
    context = audioContext();
    if (!context) return null;
    panner = context.createPanner();
    panner.panningModel = 'HRTF';
    // 近くでは普通の大きさ、テニスのネットの向こう（12m）でも聞こえるくらいに落とす
    panner.distanceModel = 'inverse';
    panner.refDistance = 1.5;
    panner.rolloffFactor = 0.6;
    panner.maxDistance = 60;
    const gain = context.createGain();
    gain.gain.value = 1.1;
    panner.connect(gain).connect(bus('voice'));
    prefetch();
    return context;
  }

  function fetchRaw(file) {
    if (!raw.has(file)) {
      const p = fetch(base + file).then((r) => { if (!r.ok) throw new Error(`${r.status}`); return r.arrayBuffer(); });
      p.catch(() => raw.delete(file));
      raw.set(file, p);
    }
    return raw.get(file);
  }
  /** 圧縮したままのファイルを、少しずつ先に読んでおく（合わせて 4MB ほど） */
  let prefetched = false;
  function prefetch() {
    if (prefetched || !manifest) return;
    prefetched = true;
    const files = [...new Set(Object.values(manifest.lines).map((v) => v.f))];
    let i = 0;
    const next = () => {
      if (i >= files.length) return;
      fetchRaw(files[i++]).catch(() => {}).finally(() => setTimeout(next, 40));
    };
    setTimeout(next, 1500);
  }

  function setPosition(node, x, y, z) {
    if (node.positionX) { node.positionX.value = x; node.positionY.value = y; node.positionZ.value = z; } else node.setPosition(x, y, z);
  }

  return {
    get ready() { return Boolean(manifest); },
    get credit() { return manifest?.credit ?? null; },
    get speaker() { return manifest?.speaker ?? null; },
    entry(text) { return manifest?.lines?.[text] ?? null; },
    /** 鳴らす。鳴らせなければ false（AudioContext がまだ無いなど）。途中で失敗したら onFail */
    play(text, onFail) {
      const entry = manifest?.lines?.[text];
      if (!entry || !ensure()) return false;
      if (context.state === 'suspended') context.resume().catch(() => {});
      this.stop();
      const my = ++token;
      current = { source: null, start: Infinity, entry };
      fetchRaw(entry.f)
        .then((buf) => context.decodeAudioData(buf.slice(0)))
        .then((audio) => {
          if (my !== token) return;
          const source = context.createBufferSource();
          source.buffer = audio;
          source.playbackRate.value = tone;
          source.connect(panner);
          const start = context.currentTime + 0.03;
          source.start(start);
          current.source = source;
          current.start = start;
        })
        .catch(() => {
          if (my !== token) return;
          current = null;
          onFail?.();
        });
      return true;
    },
    stop() {
      token++;
      try { current?.source?.stop(); } catch { /* 止まっている */ }
      current = null;
    },
    /** いま鳴っている台詞の、始まりからの時間（秒。口の表と同じ、倍率 1 での時間）。まだ鳴っていなければ負、鳴っていなければ null */
    get elapsed() {
      if (!current || !context) return null;
      return (context.currentTime - current.start) * tone;
    },
    /** 鳴らしている（鳴らす準備をしている）台詞。鳴り終わったら null */
    get playing() {
      if (!current || !context) return null;
      return (context.currentTime - current.start) * tone > current.entry.d + 0.2 ? null : current.entry;
    },
    /** 聞く人（カメラ）と、声の出る所（女の子の頭）を合わせる */
    place(listenerPos, forward, up, source) {
      if (!context) return;
      const l = context.listener;
      if (l.positionX) {
        l.positionX.value = listenerPos.x; l.positionY.value = listenerPos.y; l.positionZ.value = listenerPos.z;
        l.forwardX.value = forward.x; l.forwardY.value = forward.y; l.forwardZ.value = forward.z;
        l.upX.value = up.x; l.upY.value = up.y; l.upZ.value = up.z;
      } else {
        l.setPosition(listenerPos.x, listenerPos.y, listenerPos.z);
        l.setOrientation(forward.x, forward.y, forward.z, up.x, up.y, up.z);
      }
      setPosition(panner, source.x, source.y, source.z);
    },
  };
}

// --- 本体 --------------------------------------------------------------------

/** 離れていても近くの大きさで聞かせる場面（カート・GT3 のレース、ポケバイの応援）と、その距離（m） */
const RADIO = /^(gt3|race|kart|bike)/;
const RADIO_NEAR = 2;

/** 1 拍の長さ（秒）。日本語の会話は 1 秒に 7〜8 拍 */
const MORA = 0.13;
/** 同じ場面の台詞を続けて言わない間（秒） */
const COOLDOWN = { default: 3, diveFun: 15, diveClown: 30, cruiseWhaleHint: 120, whaleFound: 60, whaleBlow: 10, whaleDive: 20, whaleJump: 12, corgiPet: 6, corgiZoom: 30, corgiFetch: 12, flyingFish: 25, corgiBring: 12, gt3Pass: 6, gt3Overtaken: 6, carouselFun: 10, ferrisFun: 12, beachHit: 4, beachRally: 1, beachWait: 10, beachShell: 3, beachServe: 2, horseLeadTalk: 8, horseTrot: 6, horseCanter: 6, horseHalt: 8, horseCheer: 12, fishingBite: 4, fishingEscaped: 6, fishingChat: 20, fireworksBurst: 7, burankoHigh: 12, burankoPump: 10, seesawDown: 5, seesawUp: 5, seesawHigh: 9, seesawKick: 8, bikeLap: 1, bikeBest: 1, racePass: 6, raceOvertaken: 6, raceGrid: 20, greet: 25, herCatch: 6, rally: 1, tennisHit: 8, tennisRally: 1, tennisNice: 5 };

/**
 * 声の選び方。名前に含まれる語で点をつける。
 *   自然な声（Natural / Online / Neural / Enhanced / Premium）を優先
 *   若い女性の声（Aoi / Mayu / Shiori / Nanami）を優先
 *   男性の声（Ichiro / Keita / Otoya / Hattori / Daichi / Naoki）は使わない
 */
function voiceScore(name) {
  let score = 0;
  if (/natural|online|neural|enhanced|premium/i.test(name)) score += 3;
  if (/aoi|mayu|shiori/i.test(name)) score += 3;
  if (/nanami/i.test(name)) score += 2;
  if (/haruka|ayumi|sayaka|kyoko|o-ren|mizuki|female|女性/i.test(name)) score += 1;
  if (/google/i.test(name)) score += 1.5;
  if (/ichiro|keita|otoya|hattori|daichi|naoki|male|男性/i.test(name) && !/female/i.test(name)) score -= 10;
  return score;
}

/**
 * 声ごとの高さ（pitch）と速さ（rate）。音声合成の pitch は 1 が既定で、上げすぎると
 * 声が割れて機械っぽくなる。自然な声は控えめに、昔からの合成音声は少し多めに上げる。
 * 子どもらしさは高さより、少し速めの話し方のほうが効く
 */
const VOICE_TUNING = {
  natural: { pitch: 1.18, rate: 1.1 },
  google: { pitch: 1.3, rate: 1.12 },
  classic: { pitch: 1.35, rate: 1.08 },
  default: { pitch: 1.3, rate: 1.08 },
};
function tuningFor(name) {
  const base = /natural|online|neural|enhanced|premium/i.test(name) ? VOICE_TUNING.natural
    : /google/i.test(name) ? VOICE_TUNING.google
      : /haruka|ayumi|sayaka|kyoko|o-ren|mizuki/i.test(name) ? VOICE_TUNING.classic
        : VOICE_TUNING.default;
  // URL で試せるように（?voicepitch=1.4&voicerate=1.1）
  const params = typeof location !== 'undefined' ? new URLSearchParams(location.search) : null;
  const pitch = Number(params?.get('voicepitch'));
  const rate = Number(params?.get('voicerate'));
  return { pitch: pitch > 0 ? pitch : base.pitch, rate: rate > 0 ? rate : base.rate };
}

const clampNumber = (v, lo, hi) => Math.min(hi, Math.max(lo, v));
const VOICE_KEY = 'vrsample.voice';
function readSavedVoice() {
  try { return localStorage.getItem(VOICE_KEY); } catch { return null; }
}
function saveVoice(name) {
  try { localStorage.setItem(VOICE_KEY, name); } catch { /* 覚えられなくても続ける */ }
}

/**
 * @param {object} options
 * @param {ReturnType<import('./character.js').createCharacter>} options.character
 * @param {THREE.Scene} options.scene
 * @param {THREE.Camera} options.camera
 * @param {boolean} [options.muted] 声を出さない（吹き出しと口だけ）
 * @param {number} [options.tone] 声の高さと速さの倍率（src/girlchoice.js の girlVoice）
 * @param {object|null} [options.personality] 女の子の性格（せりふの選び方。src/girlpersonality.js）
 * @param {() => number} [options.bondLevel] 仲の良さの段階（1〜5。friendship.js）。personality の bond と from が効く
 * @param {string|null} [options.clips] VOICEVOX の声の manifest.json（null で使わない。?voice=tts でも使わない）
 */
export function createVoice({ character, scene, camera, muted = false, onLine = null, personality = null, clips: clipsUrl = CLIPS_URL, tone = 1, bondLevel = () => 1 }) {
  const body = character.body;
  const synth = !muted && typeof window !== 'undefined' ? window.speechSynthesis ?? null : null;
  const bubble = createBubble();
  scene.add(bubble.sprite);
  const forceTts = typeof location !== 'undefined' && new URLSearchParams(location.search).get('voice') === 'tts';
  /** いまの声：'voicevox'（前もって作った声）/ 'tts'（ブラウザの音声合成） */
  let engineKind = 'tts';
  const clips = !muted && !forceTts && clipsUrl && typeof fetch !== 'undefined'
    ? createClips(clipsUrl, tone, () => {
      if (clips.ready && readEngine() !== 'tts') engineKind = 'voicevox';
      notify();
    })
    : null;

  let voice = null;
  let tuning = VOICE_TUNING.default;
  /** 日本語の声を、かわいく聞こえそうな順に並べたもの（男性の声は後ろへ） */
  function rankedVoices() {
    if (!synth) return [];
    const ja = synth.getVoices().filter((v) => /^ja/i.test(v.lang));
    return ja.map((v, i) => ({ v, score: voiceScore(v.name) - i * 0.01 }))
      .sort((a, b) => b.score - a.score)
      .map((e) => e.v);
  }
  function useVoice(v) {
    voice = v;
    tuning = tuningFor(v?.name ?? '');
  }
  /**
   * 声の状態。日本語の声が端末に無いときに、日本語以外の声（英語の声など）で
   * 読ませると、片言の外国語のように聞こえた。日本語の声が無ければ読み上げず、
   * 吹き出しと口の動きだけにして、開始画面で声の入れ方を知らせる（main.js）
   */
  let searched = false;       // 探し終えた（見つかった / 見つからないまま時間切れ）
  const statusListeners = [];
  const status = () => {
    const vv = engineKind === 'voicevox';
    return {
      enabled: Boolean(synth) || Boolean(clips?.ready),
      searching: !vv && Boolean(synth) && !voice && !searched,
      name: vv ? clips.credit : voice?.name ?? null,
      japanese: vv || Boolean(voice),
      /** 'voicevox' か 'tts' */
      engine: engineKind,
      /** VOICEVOX の表記（「VOICEVOX:春日部つむぎ」）。VOICEVOX の声を使っているときだけ */
      credit: vv ? clips.credit : null,
    };
  };
  const notify = () => { for (const fn of statusListeners) fn(status()); };
  function pickVoice() {
    const had = voice;
    const ranked = rankedVoices();
    const saved = readSavedVoice();
    useVoice(ranked.find((v) => v.name === saved) ?? ranked[0] ?? had ?? null);
    if (voice) searched = true;
    if (voice !== had) notify();
  }
  pickVoice();
  synth?.addEventListener?.('voiceschanged', pickVoice);
  // ブラウザは声の一覧をあとから読み込む（Chrome のネットの声、Edge の Natural など）。
  // voiceschanged が来ない端末もあるので、20 秒は 0.5 秒おきに見直す
  if (synth && !voice) {
    // 回数ではなく経過時間で区切る（重い端末ではタイマーが間引かれて、いつまでも終わらなかった）
    const started = performance.now();
    const timer = setInterval(() => {
      pickVoice();
      if (voice || performance.now() - started > 20000) {
        clearInterval(timer);
        searched = true;
        notify();
      }
    }, 500);
  }

  let morae = [];
  /** VOICEVOX の声でしゃべっているときの口の表（[母音の始まり, 長さ, 母音]）。ブラウザの音声合成なら null */
  let clipMorae = null;
  let clipDuration = 0;
  let moraIndex = 0;
  let moraTime = 0;
  let speaking = false;
  let showFor = 0;
  let clock = 0;
  let spokeAt = -Infinity;    // 最後にしゃべっていた時刻
  let lineAt = -Infinity;     // いまの台詞を言い始めた時刻
  /** 言い終わってから、次の台詞までにおく間（秒） */
  const BREATH = 0.6;
  /**
   * しゃべっている最中か、言い終わったばかり。ブラウザの音声合成は、口の動き（見積もり）より声が長いことがあるので、
   * 実際に鳴っているかも見る（鳴り終わりを知らせない端末があるので、言い始めから 12 秒まで）
   */
  function busy() {
    if (speaking || (engineKind !== 'voicevox' && synth?.speaking && clock - lineAt < 12)) spokeAt = clock;
    return clock - spokeAt < BREATH;
  }
  const lastSaid = {};        // 場面ごとに最後にしゃべった時刻
  const lastLine = {};        // 場面ごとに最後の台詞（続けて同じのを選ばない）
  const usedLines = {};       // 場面ごとに、もう言った台詞（全部言い終わるまで、同じのを選ばない）
  let prevState = '';
  let greetNear = false;
  let radio = false;          // いまの台詞は、レース中のもの（遠くても近くの大きさで聞かせる）

  /**
   * 台詞を 1 つ言う。text は吹き出しに出す文、voiceText は声で読む文（数を丸めたものなど）。
   * VOICEVOX の声があればそれで、無ければブラウザの音声合成で読む
   */
  function speak(text, { voiceText = text } = {}) {
    if (engineKind === 'voicevox' && clips?.entry(voiceText)) {
      const entry = clips.entry(voiceText);
      const started = clips.play(voiceText, () => { clipMorae = null; speakTts(text, voiceText); });
      if (started) {
        try { synth?.cancel(); } catch { /* 止まっている */ }
        clipMorae = entry.m;
        clipDuration = entry.d;
        speaking = true;
        showFor = entry.d / tone + 1.4;
        bubble.draw(text);
        bubble.sprite.visible = true;
        return;
      }
    }
    // 仲良くなると増えるせりふは、声のファイルができるまで、吹き出しと口の動きだけにする（そこだけ別の声にしない）
    speakTts(text, voiceText, engineKind === 'voicevox' && bondTexts.has(text));
  }

  function speakTts(text, voiceText = text, silent = false) {
    clips?.stop();
    clipMorae = null;
    morae = toMorae(voiceText);
    moraIndex = 0;
    moraTime = 0;
    speaking = true;
    const duration = morae.reduce((t, m) => t + m.length * MORA, 0);
    showFor = duration + 1.4;
    bubble.draw(text);
    bubble.sprite.visible = true;

    // 日本語の声が無ければ読み上げない（外国語の声の片言になる）。吹き出しと口だけ
    if (!silent && synth && voice && typeof SpeechSynthesisUtterance !== 'undefined') {
      try {
        synth.cancel();
        const u = new SpeechSynthesisUtterance(voiceText);
        u.lang = 'ja-JP';
        // 声の指定だけ失敗しても（型の合わない声オブジェクトなど）、発声は続ける
        try { if (voice) u.voice = voice; } catch { /* 既定の声でしゃべる */ }
        // 声ごとの高さと速さに、台詞の気分をのせる。はずんだ台詞（！）は少し高く速く、
        // しょんぼりした台詞（…）は少し低くゆっくり
        const mood = /…|ごめん|あーん|まけた|おとしちゃった/.test(text) ? -1 : /！/.test(text) ? 1 : 0;
        u.pitch = clampNumber((tuning.pitch + mood * 0.06) * tone, 0.5, 2);
        u.rate = clampNumber(tuning.rate + mood * 0.04, 0.5, 2);
        // ブラウザの音声合成は音のまとめ役（mixer.js）を通らないので、声の音量の設定をここで効かせる
        u.volume = busLevel('voice');
        synth.speak(u);
      } catch {
        // 音声合成が使えなくても、吹き出しと口の動きは続ける
      }
    }
  }

  /**
   * 場面に合った台詞を言う。直前に同じ場面でしゃべっていたら言わない。
   * spoken は声で読むときの数（ポケバイの秒を整数に丸める、釣りの魚は名前だけ、など）。
   * 省けば n と同じ
   * @param {keyof typeof LINES} kind
   * @param {{ n?: number|string, spoken?: number|string, chance?: number, skip?: Set<string> }} [options]
   *   skip は、もう言った台詞の控え（呼ぶ側が持つ）。入っている台詞は選ばず、言った台詞を足す。残りが無ければ言わない
   */
  function say(kind, opts) {
    // 声は遊びに要らないので、声の中の例外（端末の音声合成・音の再生など）は外へ出さない。
    // 外へ出すと、呼んだ側（ゲームの 1 フレーム）がそこで止まった
    try { return sayLine(kind, opts); } catch (e) { console.warn('[voice]', kind, e); return false; }
  }
  /** その子の、場面のせりふ：その子だけのもの（声があれば）→ 好みのもの → みんなと同じもの */
  function linesFor(kind) {
    const level = bondLevel();
    // とても親しいせりふは、その段階（from）になってから言う
    const open = (l) => (personality?.from?.[l] ?? 1) <= level;
    // VOICEVOX の声で話しているときに、声のファイルが無いせりふを言うと、そこだけ別の声になる
    const own = personality?.own?.[kind]?.filter((l) => open(l) && (engineKind !== 'voicevox' || clips?.entry(l))) ?? [];
    const bond = Object.entries(personality?.bond ?? {}).flatMap(([at, kinds]) => (at <= level ? kinds[kind] ?? [] : []));
    if (own.length + bond.length) return [...own, ...bond];
    return personality?.lines?.[kind] ?? LINES[kind];
  }
  /** 仲良くなると増えるせりふ → その段階 */
  const bondTexts = new Map(Object.entries(personality?.bond ?? {}).flatMap(([at, kinds]) => Object.values(kinds).flat().map((l) => [l, Number(at)])));
  /** 元気な子は「！」のせりふを、静かな子は落ちついたせりふを選びやすい */
  function pickBySpirit(choices) {
    const spirit = personality?.spirit ?? 0;
    const weight = choices.map((l) => Math.exp(spirit * ((/！/.test(l) ? 0.7 : -0.7) - (/…/.test(l) ? 0.5 : 0)))
      // いまの段階のせりふを選びやすく（変わったことに気づけるように）
      * (bondTexts.has(l) && bondTexts.get(l) >= Math.max(2, bondLevel()) ? 3 : 1));
    let r = Math.random() * weight.reduce((a, b) => a + b, 0);
    return choices.find((_, i) => (r -= weight[i]) <= 0) ?? choices[choices.length - 1];
  }
  function sayLine(kind, { n, spoken, chance = 1, skip = null, level = null } = {}) {
    // level：その段階のせりふだけから選ぶ（段階が上がったときのひとこと）
    const lines = level ? personality?.bond?.[level]?.[kind] : linesFor(kind);
    if (!lines || Math.random() > chance) return false;
    const wait = COOLDOWN[kind] ?? COOLDOWN.default;
    if (clock - (lastSaid[kind] ?? -Infinity) < wait) return false;
    // ほかの台詞をしゃべっている最中は、大事でない台詞は割り込まない
    // （chance を 1 より小さくしている台詞は、言わなくてもよいもの。前の台詞を途中で切っていた）
    if ((chance < 1 || kind === 'greet' || kind === 'herCatch' || kind.startsWith('corgi')) && busy()) return false;
    const open = skip ? lines.filter((l) => !skip.has(l)) : lines;
    if (!open.length) return false;
    const used = usedLines[kind] ??= new Set();
    let choices = open.filter((l) => !used.has(l));
    if (!choices.length) {
      used.clear();
      choices = open.length > 1 ? open.filter((l) => l !== lastLine[kind]) : open;
    }
    lineAt = clock;
    const line = pickBySpirit(choices);
    used.add(line);
    skip?.add(line);
    lastLine[kind] = line;
    lastSaid[kind] = clock;
    onLine?.(kind, line);
    radio = RADIO.test(kind);
    speak(spokenLine(line, n), { voiceText: spokenLine(line, spoken ?? n) });
    return true;
  }

  const head = new THREE.Vector3();
  const eye = new THREE.Vector3();
  const forward = new THREE.Vector3();
  const up = new THREE.Vector3();
  const camQ = new THREE.Quaternion();
  function headPosition(out) {
    const node = character.vrm?.humanoid?.getNormalizedBoneNode('head');
    if (node) node.getWorldPosition(out);
    else out.copy(body.position).setY(body.headHeight);
    return out;
  }

  /** VOICEVOX の声の口：いまの時間の拍の母音で開き、拍の終わりで閉じる */
  function clipMouth() {
    const t = clips.elapsed;
    if (t === null) { speaking = false; clipMorae = null; body.setMouth(null); return; }
    if (t > clipDuration + 0.05) { speaking = false; clipMorae = null; body.setMouth(null); return; }
    let shape = null;
    for (const [start, length, vowel] of clipMorae) {
      if (t < start) break;
      if (t < start + length) {
        const u = (t - start) / Math.max(length, 0.03);
        // すばやく開いて、終わりで閉じる（長く伸ばす音は開いたまま）
        const open = Math.min(1, u * 5) * (length > 0.2 ? 1 - Math.max(0, (u - 0.85) / 0.15) : Math.sin(Math.PI * Math.min(1, u * 0.95 + 0.05)));
        const lower = vowel.toLowerCase();
        const k = vowel === lower ? 1 : 0.35;   // 無声化した母音（大文字）は小さく
        const base = SHAPE[lower];
        if (base) shape = Object.fromEntries(Object.entries(base).map(([key, v]) => [key, v * k * (0.35 + 0.65 * open)]));
        break;
      }
    }
    body.setMouth(shape);
  }

  function update(dt) {
    clock += dt;
    if (speaking) spokeAt = clock;

    // VOICEVOX の声：声の出る所を女の子の頭に、聞く所をカメラに
    if (clips?.playing) {
      camera.getWorldPosition(eye);
      camera.getWorldQuaternion(camQ);
      forward.set(0, 0, -1).applyQuaternion(camQ);
      up.set(0, 1, 0).applyQuaternion(camQ);
      headPosition(head);
      // レースでは 100m 以上離れるので、無線のように、女の子のいる向きの近くから聞かせる
      if (radio) { const d = head.distanceTo(eye); if (d > RADIO_NEAR) head.sub(eye).multiplyScalar(RADIO_NEAR / d).add(eye); }
      clips.place(eye, forward, up, head);
    }
    // 口の動き。VOICEVOX の声なら添えてある拍の表で、ブラウザの音声合成なら仮名から見積もった拍で
    if (speaking && clipMorae) {
      clipMouth();
    } else if (speaking) {
      moraTime += dt;
      while (moraIndex < morae.length && moraTime >= morae[moraIndex].length * MORA) {
        moraTime -= morae[moraIndex].length * MORA;
        moraIndex++;
      }
      if (moraIndex >= morae.length) {
        speaking = false;
        body.setMouth(null);
      } else {
        const m = morae[moraIndex];
        const u = moraTime / (m.length * MORA);
        // 1 拍のなかで開いて閉じる。伸ばす音（ー）は開いたまま
        const open = m.length > 1 ? Math.min(1, u * 4) : Math.sin(Math.PI * Math.min(1, u * 1.15));
        const shape = m.vowel ? SHAPE[m.vowel] : null;
        body.setMouth(shape ? Object.fromEntries(Object.entries(shape).map(([k, v]) => [k, v * (0.35 + 0.65 * open)])) : null);
      }
    }

    // 吹き出しは顔の横、少し上
    if (bubble.sprite.visible) {
      showFor -= dt;
      if (showFor <= 0) {
        bubble.sprite.visible = false;
      } else {
        bubble.material.opacity = Math.min(1, showFor / 0.4);
        headPosition(head);
        // 見ている人から見て右上に出す（顔に重ならないように）。遠いと読めないので、
        // 1.8m より遠ければ距離に合わせて大きくする（最大 4 倍。テニスではネットの
        // 向こう 12m 先にいる）。ずらす量も同じだけ広げて、頭の上のラリー表示と重ならないようにする
        camera.getWorldPosition(eye);
        const dx = head.x - eye.x;
        const dz = head.z - eye.z;
        const d = Math.hypot(dx, dz) || 1;
        const k = Math.min(4, Math.max(1, d / 1.8));
        bubble.sprite.scale.set(0.72 * k, 0.72 * k * BUBBLE.height / BUBBLE.width, 1);
        const side = 0.38 * k;
        bubble.sprite.position.set(head.x - (dz / d) * side, head.y + 0.05 + 0.1 * k, head.z + (dx / d) * side);
      }
    }

    // 室内の場面：昼寝から起きたとき、近くへ来て顔を見たとき
    const state = character.state;
    if (prevState === 'getUp' && state === 'sit') say('wake');
    prevState = state;
    if (!body.driven && body.loaded && state !== 'nap' && state !== 'lieDown') {
      camera.getWorldPosition(eye);
      const near = Math.hypot(eye.x - body.position.x, eye.z - body.position.z) < 1.3;
      if (near && !greetNear) say('greet', { chance: personality?.chat.greet ?? 0.7 });
      greetNear = near;
    }
  }

  return {
    say,
    speak,
    update,
    get speaking() { return speaking; },
    /** しゃべっている最中か、言い終わったばかり（次の台詞は、これが false になるのを待つと、途中で切らない） */
    get busy() { return busy(); },
    /**
     * 次の声に替えて、ひとこと言う（PC の V キー）。選んだ声は覚えておき、次に開いたときも使う。
     * 替えた声の名前を返す（声が 1 つも無ければ null）
     */
    cycleVoice() {
      // VOICEVOX の声 → ブラウザの日本語の声 1 → 2 → … → VOICEVOX の声
      const ranked = rankedVoices().filter((v) => voiceScore(v.name) > -5);
      const options = [...(clips?.ready ? ['voicevox'] : []), ...ranked];
      if (options.length === 0) return null;
      const now = engineKind === 'voicevox' ? 'voicevox' : voice;
      const next = options[(options.indexOf(now) + 1) % options.length];
      if (next === 'voicevox') {
        engineKind = 'voicevox';
        saveEngine('voicevox');
        notify();
        speak('このこえ、どうかな？');
        bubble.draw(`このこえ、どうかな？（${clips.speaker?.name ?? 'VOICEVOX'}）`);
        return clips.credit;
      }
      engineKind = 'tts';
      if (clips?.ready) saveEngine('tts');
      useVoice(next);
      saveVoice(next.name);
      notify();
      speak('このこえ、どうかな？');
      // 吹き出しには声の名前も出す（「Microsoft Nanami Online (Natural) - Japanese」なら Nanami）
      const short = next.name.replace(/^(Microsoft|Google|Apple)\s+/i, '').split(/[\s(-]/)[0] || next.name;
      bubble.draw(`このこえ、どうかな？（${short}）`);
      return next.name;
    },
    /** 声の状態（{ enabled, searching, name, japanese }） */
    get status() { return status(); },
    /** 声の状態が変わったら呼ぶ（見つかった / 替えた / 探し終えた） */
    onStatus(fn) { statusListeners.push(fn); fn(status()); },
    /** 検証用 */
    get voiceName() { return engineKind === 'voicevox' ? clips.credit : voice?.name ?? null; },
    get engine() { return engineKind; },
    /** 検証用：場面ごとに、最後に言ったせりふ */
    lastLineOf: (kind) => lastLine[kind] ?? null,
    /** 検証用：VOICEVOX の声の再生 */
    get clips() { return clips; },
    get voiceTuning() { return { ...tuning }; },
    bubble: bubble.sprite,
  };
}
