import { DEFAULT_GIRL_MODEL, girlModelId } from './girlchoice.js';

/**
 * 女の子ごとの性格（顔の雰囲気に合わせた）。カート・GT3 の走り方、せりふ、会話のしかたに出る。
 *
 *   name・about：説明画面に出す、性格の名前とひとこと
 *   kart：ピンクのカートの走り
 *     attack：攻め具合。カーブでタイヤの限界の何割まで使うか（高いほど速く入り、お尻が流れる。0.5〜0.9）
 *     skill ：腕前（直線でどこまで踏むか、内側へどれだけ寄せるか。0〜1）
 *     perf  ：カートの速さ。青いカート（プレイヤー）に対する、最高速・加速・踏ん張りの倍率
 *     chase ：離されたときに追い上げる強さ（1 = ふつう、0 = 自分のペースのまま）
 *   gt3：GT3 のレースの走り（gt3race.js）。車はプレイヤーの GT3 と同じ性能
 *     corner・brake・accel：車の限界の何割まで使うか（1 = 限界）。カーブの踏ん張り、ブレーキ（弱いほど手前から減速する）、加速
 *     chase：離されたときに、車の限界へどこまで近づくか（2 で限界いっぱい）　wait：大きく離したときに待ってくれる度合い（0 = 待たない）
 *     pass ：前の車を抜きにかかる積極さ（近づいて動きだす距離と、横へ動く速さ）
 *     drift：カーブで車の向きを内側へ向ける度合い（お尻を流して走る見た目。0 = なし）
 *   spirit：せりふの元気さ（-1.5〜1.5）。元気な子は「！」のせりふを、静かな子は落ちついたせりふを選びやすい。すべての遊びに効く
 *   chat ：座って話すとき。ask 女の子から聞いてくる割合、idle だまっていて、ひとりごとを言うまでの秒、greet 近づいたときに声をかける割合
 *   lines：せりふの好み（voice.js の LINES の中から選ぶ。声のファイルがもうあるもの）
 *   own  ：その子だけのせりふ。声のファイルがあるものだけ使う（無いあいだは lines から選ぶ。ほかの声が混ざらないように）。
 *          声は、VOICEVOX を起動して node scripts/voicevox.mjs --girl all で作る（変わったせりふだけ作る）。仮名で書く
 *
 * 直したら node scripts/kartgirls.mjs --check で、走りの時間・コースを外れないか・せりふの間違いを確かめる
 */
export const GIRL_PERSONALITIES = {
  onepiece: {
    name: 'やさしいしっかり者', about: 'おだやかで、走りも安定。むりはせず、きれいにまとめる',
    kart: { attack: 0.68, skill: 0.9, chase: 1, perf: { top: 1.41, accel: 2.0, grip: 1.38 } },
    gt3: { corner: 0.86, brake: 0.86, accel: 0.95, chase: 1, wait: 1, pass: 1, drift: 0 },
    spirit: 0,
    chat: { ask: 0.45, idle: 30, greet: 0.7 },
    lines: {
      kartInvite: ['わたしもカートにのるね！'], racePlayerWin: ['すごーい！いちばんだね！', 'まけちゃった…つぎはまけないよ！'],
      gt3Invite: ['サーキット！わたしも GT3 でいくね！'], gt3Grid: ['じゅんびはいい？'], gt3Lose: ['すごーい！いちばんだね！'], gt3Again: ['もういっかい？いいよ！'],
      talkToday: ['こむぎとあそんでたよ'], talkFood: ['オムライス！ケチャップでえをかくの'], talkPlay: ['きみとあそぶの、ぜんぶすき'], talkDream: ['おはなやさん、やってみたい'], talkThanks: ['えへへ、こちらこそ！', 'わたしも、ありがとう'],
    },
    own: {
      greet: ['ふふ、どうしたの？', 'つかれてない？'],
      gt3Go: ['いこっか！', 'あんぜんうんてんでね！'], gt3Pass: ['ごめんね、おさきに！'], gt3Overtaken: ['わあ、じょうず！'], gt3Win: ['かっちゃった。いいしょうぶだったね！'], gt3Bump: ['きゃっ！だいじょうぶ？'],
      seatSitHouse: ['おつかれさま。ゆっくりしよ？'], talkToday: ['おせんたくして、こむぎとおさんぽしたよ'], talkStory: ['クッキーをやいたの。あとで、いっしょにたべよ？'], talkIdle: ['おちゃ、いれよっか？'], talkMeCute: ['もう…てれちゃうよ。ありがとう'], seatBye: ['またゆっくり、おはなししようね'],
    },
  },
  onepiece2: {
    name: 'おっとりさん', about: 'のんびり屋さん。景色を楽しみながら、ゆっくり走る',
    kart: { attack: 0.58, skill: 0.8, chase: 0.4, perf: { top: 1.25, accel: 1.6, grip: 1.27 } },
    gt3: { corner: 0.78, brake: 0.62, accel: 0.85, chase: 0.3, wait: 1.6, pass: 0.6, drift: 0 },
    spirit: -0.8,
    chat: { ask: 0.35, idle: 22, greet: 0.6 },
    lines: {
      kartInvite: ['わたしもカートにのるね！'], raceGo: ['スタート！'], raceOvertaken: ['まってー！', 'はやーい！'], raceHerWin: ['かっちゃった！えへへ'], racePlayerWin: ['すごーい！いちばんだね！'],
      gt3Invite: ['サーキット！わたしも GT3 でいくね！'], gt3Grid: ['シグナル、よくみててね'], gt3Go: ['スタート！'], gt3Overtaken: ['はやーい！まってー！'], gt3Lose: ['まけちゃった…はやいね！', 'すごーい！いちばんだね！'], gt3Again: ['もういっかい？いいよ！'],
      talkToday: ['おにわで、ちょうちょをおいかけてた'], talkFood: ['いちごのケーキ！'], talkPlay: ['きみとあそぶの、ぜんぶすき'], talkDream: ['おはなやさん、やってみたい'], talkSleepy: ['ちょっとだけ…ふぁ', 'ねむくなったら、ソファでおひるねする'], talkIdle: ['ふわぁ…', 'のんびりだね'],
    },
    own: {
      greet: ['あ…きてくれたの？', 'ふわふわするねえ'],
      gt3Go: ['ゆっくり、いこうねえ'], gt3Pass: ['あれ？ぬいちゃったみたい'], gt3Overtaken: ['いってらっしゃーい'], gt3Win: ['え？わたし、かったの？'], gt3Lose: ['はやかったねえ。けしき、みてた？'], gt3Bump: ['あら…？ごつんって、いったね'],
      seatSitHouse: ['ここ、ねむくなっちゃうね…'], talkToday: ['くもをね、ずーっとみてたの'], talkFood: ['ふわふわの、シフォンケーキ'], talkStory: ['くもがね、こむぎのかたちだったの。ほんとだよ'], talkIdle: ['…あ、いま、ちょっとねてた'], talkMeCute: ['えへへ…ふわふわするねえ'], seatBye: ['もういくの？…じゃあ、またあとでね'],
    },
  },
  dress: {
    name: '勝ち気な女王さま', about: '負けずぎらい。いちばん速く、離されるとむきになって追ってくる',
    kart: { attack: 0.8, skill: 1, chase: 1.6, perf: { top: 1.5, accel: 2.3, grip: 1.4 } },
    gt3: { corner: 0.94, brake: 0.94, accel: 1, chase: 2, wait: 0, pass: 1.5, drift: 0.05 },
    spirit: 0.5,
    chat: { ask: 0.6, idle: 26, greet: 0.8 },
    lines: {
      kartInvite: ['カート？まけないよー！'], racePass: ['おさきにー！'], raceOvertaken: ['あっ、ぬかれた！'], raceHerWin: ['やったー！わたしのかち！', 'いちばんだー！'], racePlayerWin: ['まけちゃった…つぎはまけないよ！', 'はやいねー！くやしい！'],
      gt3Invite: ['きょうそうしよ！まけないよ！'], gt3Pass: ['おさきにー！'], gt3Overtaken: ['あっ、ぬかれた！'], gt3Lose: ['まけちゃった…はやいね！'], gt3Again: ['つぎはまけないよ！'], gt3Bump: ['もう、ぶつけないでー！'],
      billiardLose: ['くやしいー！'], golfLose: ['くやしいー！'], billiardAgain: ['つぎはまけないよ！'],
      talkToday: ['キャッチボールしたり、おさんぽしたり！'], talkFood: ['いちごのケーキ！'], talkPlay: ['テニス！まけないよ？'], talkDream: ['ないしょ！…でも、いつかおしえるね'], talkThanks: ['どういたしまして…てれるね'],
    },
    own: {
      greet: ['なあに？わたしに、みとれてた？', 'おそいよ。まってたんだから'],
      gt3Go: ['わたしに、ついてこられる？'], gt3Pass: ['うしろすがた、よくみててね！'], gt3Overtaken: ['ちょっと！わたしのまえを、はしらないで！'], gt3Win: ['とうぜん、わたしがいちばん！'], gt3Lose: ['…もういっかい！いまのは、れんしゅうだから！'], gt3Bump: ['ちょっと！きずがついたら、どうするの！'],
      seatSitHouse: ['とくべつに、となりにすわらせてあげる'], talkToday: ['うんてんの、とっくん。まけたくないもん'], talkStory: ['わたし、じつはね…まけたひは、ねむれないの'], talkIdle: ['ねえ、わたしのはなし、きいてる？'], talkMeCute: ['しってる。…でも、もういっかいいって'], seatBye: ['またさそってくれても、いいよ？'],
    },
  },
  blouse: {
    name: 'クールな理論派', about: '落ちついて、むだのない走り。ほとんど滑らずに速い',
    kart: { attack: 0.6, skill: 1, chase: 0.8, perf: { top: 1.48, accel: 2.1, grip: 1.52 } },
    gt3: { corner: 0.92, brake: 0.88, accel: 1, chase: 0.8, wait: 0.4, pass: 1.1, drift: 0 },
    spirit: -1.2,
    chat: { ask: 0.3, idle: 45, greet: 0.45 },
    lines: {
      kartInvite: ['わたしもカートにのるね！'], raceGo: ['スタート！'], racePass: ['おさきにー！'], raceOvertaken: ['はやーい！'], racePlayerWin: ['すごーい！いちばんだね！', 'まけちゃった…つぎはまけないよ！'],
      gt3Invite: ['サーキット！わたしも GT3 でいくね！'], gt3Grid: ['シグナル、よくみててね'], gt3Go: ['スタート！'], gt3Pass: ['おさきにー！'], gt3LastLap: ['ラストいっしゅう！'], gt3Lose: ['まけちゃった…はやいね！'],
      talkToday: ['こむぎとあそんでたよ'], talkFood: ['おにぎりかなあ、うめぼしの！'], talkPlay: ['テニス！まけないよ？'], talkDream: ['いつか、うみのむこうのしまにいきたいな'], talkThanks: ['どういたしまして…てれるね'], talkIdle: ['しずかだね'],
    },
    own: {
      greet: ['なに？', '…きづいてたよ'],
      gt3Go: ['けいさんどおりに、いくよ'], gt3Pass: ['ブレーキが、すこしはやかったね'], gt3Overtaken: ['…いまのライン、いいね'], gt3Win: ['むだのないほうが、はやい。それだけ'], gt3Lose: ['まけた。…どこでつめたのか、おしえて'], gt3Bump: ['…しゃかんきょり'],
      seatSitHouse: ['ここ、おちつくね'], talkToday: ['ほんをよんでた。つづきが、きになってる'], talkFood: ['ブラックコーヒーと、チョコをひとつ'], talkStory: ['カーブは、でぐちからかんがえるの。…あ、うんてんのはなし'], talkIdle: ['…だまってても、きまずくないね'], talkMeCute: ['…きゅうに、いわないで'], seatBye: ['わるくない、じかんだった'],
    },
  },
  knit: {
    name: 'ものしずかな慎重派', about: 'ひかえめで、カーブの手前でしっかり減速。最後までていねい',
    kart: { attack: 0.54, skill: 0.85, chase: 0.6, perf: { top: 1.32, accel: 1.7, grip: 1.38 } },
    gt3: { corner: 0.82, brake: 0.58, accel: 0.9, chase: 0.5, wait: 1.3, pass: 0.5, drift: 0 },
    spirit: -1.4,
    chat: { ask: 0.25, idle: 40, greet: 0.35 },
    lines: {
      kartInvite: ['わたしもカートにのるね！'], raceGo: ['スタート！'], racePass: ['えへへ、まえにでたよ！'], raceOvertaken: ['あっ、ぬかれた！', 'まってー！'], raceHerWin: ['かっちゃった！えへへ'], racePlayerWin: ['すごーい！いちばんだね！'],
      gt3Invite: ['サーキット！わたしも GT3 でいくね！'], gt3Grid: ['じゅんびはいい？'], gt3Go: ['スタート！'], gt3Lose: ['すごーい！いちばんだね！'], gt3Again: ['もういっかい？いいよ！'], gt3Bump: ['きゃっ！あたったー！'],
      talkToday: ['おにわで、ちょうちょをおいかけてた', 'こむぎとあそんでたよ'], talkFood: ['おにぎりかなあ、うめぼしの！'], talkPlay: ['きみとあそぶの、ぜんぶすき'], talkDream: ['ないしょ！…でも、いつかおしえるね'], talkThanks: ['わたしも、ありがとう'], talkIdle: ['…えへへ、なんでもない', 'しずかだね'],
    },
    own: {
      greet: ['あ…こんにちは', '…いま、よんだ？'],
      gt3Go: ['しんこきゅう…よし'], gt3Pass: ['し、しつれいします…！'], gt3Overtaken: ['どうぞ…おさきに'], gt3Win: ['かてた…。ゆめみたい'], gt3Lose: ['やっぱり、はやいなあ…。かっこよかった'], gt3Bump: ['ひゃっ…！ごめんなさい！'],
      seatSitHouse: ['…となり、すわってもいい？'], talkToday: ['あみもの、してたの。まだ、とちゅうだけど'], talkFood: ['あったかい、ココア…'], talkStory: ['あのね…よるのうみって、ちいさいこえで、はなしてるみたいなの'], talkIdle: ['…このじかん、すき'], talkMeCute: ['え…。…どうしよう、うれしい'], seatBye: ['…また、となりにすわってね'],
    },
  },
  swim: {
    name: '元気いっぱい', about: '思いきりがよくて、カーブにも勢いよく飛びこむ。ときどき滑りすぎる',
    kart: { attack: 0.85, skill: 0.9, chase: 1.2, perf: { top: 1.38, accel: 2.0, grip: 1.24 } },
    gt3: { corner: 0.84, brake: 0.97, accel: 1, chase: 1.4, wait: 0.7, pass: 1.4, drift: 0.12 },
    spirit: 1.4,
    chat: { ask: 0.6, idle: 18, greet: 0.9 },
    lines: {
      kartInvite: ['よーし、きょうそうだ！', 'カート？まけないよー！'], raceGo: ['それーっ！', 'いっくよー！'], raceHerWin: ['やったー！わたしのかち！', 'いちばんだー！'],
      gt3Invite: ['きょうそうしよ！まけないよ！'], gt3Go: ['いっくよー！'], gt3Overtaken: ['はやーい！まってー！'], gt3Win: ['やったー！わたしのかち！', 'いちばんだー！'], gt3Bump: ['きゃっ！あたったー！'],
      talkToday: ['キャッチボールしたり、おさんぽしたり！'], talkFood: ['オムライス！ケチャップでえをかくの'], talkPlay: ['テニス！まけないよ？', 'カートレース！はやいの、すき'], talkDream: ['いつか、うみのむこうのしまにいきたいな'], talkSleepy: ['だいじょうぶ！まだあそべるよ'], talkThanks: ['えへへ、こちらこそ！'],
    },
    own: {
      greet: ['やっほー！あそぼ！', 'ねえねえ、うみいこ！'],
      gt3Go: ['ぜんりょくで、いっくよー！'], gt3Pass: ['びゅーん！おっさきー！'], gt3Overtaken: ['うわっ、はやっ！まてまてー！'], gt3Win: ['いっちばーん！もういっかいやろ！'], gt3Lose: ['まけたー！でも、たのしかったー！'], gt3Bump: ['わーっ！ごつんした！'],
      seatSitHouse: ['よーし、きゅうけい！…ごふんだけね！'], talkToday: ['およいで、はしって、またおよいだ！'], talkFood: ['スイカ！まるごといける！'], talkStory: ['このまえね、カニとにらめっこして、かったんだよ！'], talkIdle: ['ねえねえ、つぎなにする？'], talkMeCute: ['ほんと！？やったー！'], seatBye: ['よし、じゅうでんかんりょう！いこっ！'],
    },
  },
  street: {
    name: 'やんちゃな走り屋', about: 'いたずら好き。お尻を流して走るのが大好きで、すきを見て抜いてくる',
    kart: { attack: 0.9, skill: 0.97, chase: 1.3, perf: { top: 1.46, accel: 2.2, grip: 1.26 } },
    gt3: { corner: 0.9, brake: 0.96, accel: 1, chase: 1.6, wait: 0.3, pass: 1.8, drift: 0.22 },
    spirit: 0.9,
    chat: { ask: 0.65, idle: 22, greet: 0.8 },
    lines: {
      kartInvite: ['カート？まけないよー！', 'よーし、きょうそうだ！'], raceGo: ['いっくよー！', 'それーっ！'], racePass: ['おさきにー！', 'ぬいちゃった！'], raceHerWin: ['いちばんだー！', 'かっちゃった！えへへ'], racePlayerWin: ['はやいねー！くやしい！'],
      gt3Invite: ['きょうそうしよ！まけないよ！'], gt3Go: ['いっくよー！'], gt3Pass: ['ぬいちゃった！', 'おさきにー！'], gt3Win: ['いちばんだー！'], gt3Again: ['つぎはまけないよ！'], gt3Bump: ['もう、ぶつけないでー！'],
      talkToday: ['おにわで、ちょうちょをおいかけてた', 'キャッチボールしたり、おさんぽしたり！'], talkFood: ['オムライス！ケチャップでえをかくの'], talkPlay: ['カートレース！はやいの、すき'], talkDream: ['ないしょ！…でも、いつかおしえるね'], talkThanks: ['どういたしまして…てれるね'], talkSleepy: ['だいじょうぶ！まだあそべるよ'],
    },
    own: {
      greet: ['おっ、きたきた！', 'ねえ、いいことおもいついた！'],
      gt3Go: ['ドリフト、みせてあげる！'], gt3Pass: ['すきあり！'], gt3Overtaken: ['おっ、やるじゃん！'], gt3Win: ['へへーん、あたしのかち！'], gt3Lose: ['くーっ、つぎはタイヤをけむりだらけにしてやる！'], gt3Bump: ['おっと！やったなー？'],
      seatSitHouse: ['となり、もーらい！'], talkToday: ['カートのタイヤ、ぴかぴかにしてた！'], talkFood: ['ハンバーガー！ポテトおおもりで！'], talkStory: ['こむぎのボール、かくしたらね、すぐみつかっちゃった'], talkIdle: ['…わっ！…びっくりした？'], talkMeCute: ['えー？もっといって、もっと！'], seatBye: ['じゃ、つぎはひとっぱしり、いこ！'],
    },
  },
};

export const girlPersonality = (id = girlModelId()) => GIRL_PERSONALITIES[id] ?? GIRL_PERSONALITIES[DEFAULT_GIRL_MODEL];
