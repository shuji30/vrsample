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
 *   likes：好きな遊び（plays.js の名前）。いっしょに遊ぶと、早く仲良くなる（friendship.js）
 *   agree：会話で気の合う返事（女の子の答えの種類）。無ければ、女の子が笑う返事
 *   bond ：仲良くなると増えるせりふ（段階 → 場面 → せりふ）。bondUp は、その段階に上がったときのひとこと。これを持つ子だけ、しぐさも変わる（gestures.js）
 *   from ：この段階になるまで言わない、own のせりふ（とても親しいもの）
 *   feel ：場面ごとの顔（emotions.js の FEELINGS の名前）。書かない場面は、みんなと同じ決め方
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
      gt3Invite: ['サーキット！わたしも GTカーでいくね！'], gt3Grid: ['じゅんびはいい？'], gt3Lose: ['すごーい！いちばんだね！'], gt3Again: ['もういっかい？いいよ！'],
      talkToday: ['こむぎとあそんでたよ'], talkFood: ['オムライス！ケチャップでえをかくの'], talkPlay: ['きみとあそぶの、ぜんぶすき'], talkDream: ['おはなやさん、やってみたい'], talkThanks: ['えへへ、こちらこそ！', 'わたしも、ありがとう'],
    },
    own: {
      greet: ['ふふ、どうしたの？', 'つかれてない？'],
      gt3Go: ['いこっか！', 'あんぜんうんてんでね！'], gt3Pass: ['ごめんね、おさきに！'], gt3Overtaken: ['わあ、じょうず！'], gt3Win: ['かっちゃった。いいしょうぶだったね！'], gt3Bump: ['きゃっ！だいじょうぶ？'],
      seatSitHouse: ['おつかれさま。ゆっくりしよ？'], talkToday: ['おせんたくして、こむぎとおさんぽしたよ'], talkStory: ['クッキーをやいたの。あとで、いっしょにたべよ？'], talkIdle: ['おちゃ、いれよっか？'], talkMeCute: ['もう…てれちゃうよ。ありがとう'], seatBye: ['またゆっくり、おはなししようね'],
      // キャッチボール
      playerCatch: ['ふふ、じょうずだね', 'ナイスキャッチ。かっこよかったよ', 'すごい、ちゃんととれたね！'], herCatch: ['とれた！やさしいボール、ありがとう', 'うん、いいボールだよ'], fumble: ['ごめんね、いまひろうね', 'あっ、おとしちゃった。まっててね'], playerMiss: ['だいじょうぶ、ゆっくりいこうね'], rally: ['いきがぴったりだね！', 'こんなにつづくと、うれしいな'], unreachable: ['そのボール、とってもらえる？'], invite: ['ねえ、すこしからだ、うごかそっか？'], goIn: ['いいあせ、かいたね。おみず、ちゃんとのんでね'],
      // 花火
      fireworksStart: ['わあ…！ねえ、いっしょにみよ？'], fireworksBurst: ['きれい…。きょう、いっしょでよかった', 'おおきいね。おとまで、からだにひびくね', 'しゃしんより、めにやきつけておこうね'],
      // 観覧車
      ferrisInvite: ['かんらんしゃ、いいね。ゆっくりおはなししよ？'], ferrisReady: ['ここからは、ふたりだけのじかんだね', 'むかいにきみがいると、それだけでほっとする'], ferrisUp: ['すこしずつ、たかくなってきたね'], ferrisSea: ['ほら、うみ。ひろいねえ'], ferrisAsk: ['どうしたの？なんでも、きくよ'], ferrisWhat: ['なあに？ふふ、ちゃんときいてるよ'], ferrisTop: ['てっぺんだね。…このけしき、わすれないでいよ？'], ferrisDown: ['もうはんぶん、すぎちゃったね'], ferrisEnd: ['ついちゃったね。…もうすこしだけ、そばにいてもいい？', 'きょうのけしき、ずっとわすれない。きみと、みたから'], ferrisFun: ['あとで、あったかいおちゃ、のもうね', 'こうしてると、じかんがゆっくりだね', 'さむくない？', 'こむぎ、いいこでおるすばんしてるかな'],
      // ドライブ
      f40Invite: ['ドライブ？うれしい。おやつ、もっていこうね'], f40Ready: ['シートベルト、きみもちゃんとしてね'], f40Start: ['いってきます、だね。あんぜんうんてんで！'], f40Highway: ['こうそくどうろだね。おちついていこうね'], f40Night: ['よるのあかり、きれい…。ねむくなったら、いってね'], f40Fast: ['わあ、はやい！まえ、ちゃんとみててね'], f40VeryFast: ['ちょっと、こわいかも…。すこし、ゆっくりにしよ？'], f40Ramp: ['ぐるっとまわるよ。あわてないで、ゆっくりね'], f40Sea: ['うみのうえだね。かぜが、しおのにおい'], f40Corner: ['おっとっと…。うん、じょうず、じょうず'], f40Fun: ['うんてんしてるよこがお、いいね', 'つかれたら、すぐきゅうけいしようね', 'つぎは、おべんとうつくってくるね'], f40Wait: ['あわてなくていいよ。じゅんびができたら、いこうね'], f40Home: ['おかえりなさい。うんてん、おつかれさま'], f40Bye: ['つれていってくれて、ありがとう'],
    },
    likes: ['seat', 'catch', 'ferris'],
    agree: ['talkThanks', 'talkCorgi', 'talkGarden', 'talkRoom', 'talkSleepy', 'talkHungry', 'talkStory', 'talkPlay', 'talkMeFun', 'talkFunYes', 'talkLikeBoth', 'talkSweetBoth', 'talkNextFerris'],
    bond: {
      1: { talkPlay: ['キャッチボールと、かんらんしゃ。こうしておはなしするのも、だいすき'] },
      2: {
        bondUp: ['ふふ。いっしょにいると、たのしいね'],
        greet: ['あ、きてくれたんだ。まってたよ', 'おかえりなさい。つぎは、なにしよっか？'],
        talkIdle: ['ここにいるの、すっかりなれたね'], seatBye: ['つぎも、となりにすわってね'],
      },
      3: {
        bondUp: ['わたしたち、もうすっかり、おともだちだね'],
        greet: ['ちょうど、きみのことかんがえてたの', 'きみのあしおと、もうわかるようになっちゃった'],
        talkIdle: ['このまえのこと、おもいだしてたの。たのしかったなあ'], seatBye: ['もうちょっと、おはなししたかったな'],
      },
      4: {
        bondUp: ['きみのまえだと、がんばらなくていいみたい'],
        greet: ['よかった。かおをみたら、ほっとした', 'きょうは、わたしがたよっても、いい？'],
        talkIdle: ['しっかりしてるって、いわれるけど…ほんとは、ちょっとつかれるの'], seatBye: ['またきいてね。きみにしか、いわないから'],
      },
      5: {
        bondUp: ['きみは、わたしの、いちばんのともだちだよ'],
        greet: ['おかえり。ここが、きみのばしょだよ', 'きてくれるって、しんじてた'],
        talkIdle: ['なにもはなさなくても、へいきだね。…それが、いちばんうれしい'], seatBye: ['いってらっしゃい。ずっと、ここでまってるからね'],
      },
    },
    from: { 'きれい…。きょう、いっしょでよかった': 3, 'むかいにきみがいると、それだけでほっとする': 4, 'ついちゃったね。…もうすこしだけ、そばにいてもいい？': 4, 'きょうのけしき、ずっとわすれない。きみと、みたから': 5 },
    feel: { f40Ramp: 'nikoniko', f40Corner: 'nikoniko', f40Sea: 'uttori' },
  },
  onepiece2: {
    name: 'おっとりさん', about: 'のんびり屋さん。景色を楽しみながら、ゆっくり走る',
    kart: { attack: 0.58, skill: 0.8, chase: 0.4, perf: { top: 1.25, accel: 1.6, grip: 1.27 } },
    gt3: { corner: 0.78, brake: 0.62, accel: 0.85, chase: 0.3, wait: 1.6, pass: 0.6, drift: 0 },
    spirit: -0.8,
    chat: { ask: 0.35, idle: 22, greet: 0.6 },
    lines: {
      kartInvite: ['わたしもカートにのるね！'], raceGo: ['スタート！'], raceOvertaken: ['まってー！', 'はやーい！'], raceHerWin: ['かっちゃった！えへへ'], racePlayerWin: ['すごーい！いちばんだね！'],
      gt3Invite: ['サーキット！わたしも GTカーでいくね！'], gt3Grid: ['シグナル、よくみててね'], gt3Go: ['スタート！'], gt3Overtaken: ['はやーい！まってー！'], gt3Lose: ['まけちゃった…はやいね！', 'すごーい！いちばんだね！'], gt3Again: ['もういっかい？いいよ！'],
      talkToday: ['おにわで、ちょうちょをおいかけてた'], talkFood: ['いちごのケーキ！'], talkPlay: ['きみとあそぶの、ぜんぶすき'], talkDream: ['おはなやさん、やってみたい'], talkSleepy: ['ちょっとだけ…ふぁ', 'ねむくなったら、ソファでおひるねする'], talkIdle: ['ふわぁ…', 'のんびりだね'],
    },
    own: {
      greet: ['あ…きてくれたの？', 'ふわふわするねえ'],
      gt3Go: ['ゆっくり、いこうねえ'], gt3Pass: ['あれ？ぬいちゃったみたい'], gt3Overtaken: ['いってらっしゃーい'], gt3Win: ['え？わたし、かったの？'], gt3Lose: ['はやかったねえ。けしき、みてた？'], gt3Bump: ['あら…？ごつんって、いったね'],
      seatSitHouse: ['ここ、ねむくなっちゃうね…'], talkToday: ['くもをね、ずーっとみてたの'], talkFood: ['ふわふわの、シフォンケーキ'], talkStory: ['くもがね、こむぎのかたちだったの。ほんとだよ'], talkIdle: ['…あ、いま、ちょっとねてた'], talkMeCute: ['えへへ…ふわふわするねえ'], seatBye: ['もういくの？…じゃあ、またあとでね'],
      // キャッチボール
      playerCatch: ['とれたねえ、すごいねえ', 'ボールがね、きみのところに、いきたかったみたい', 'じょうずだねえ'], herCatch: ['あ…とれちゃった', 'ぽふって、いったねえ'], fumble: ['あれ…？どこいったかな', 'あ…ころころ、いっちゃった'], playerMiss: ['ボールも、おさんぽしたかったのかな'], rally: ['いったりきたり、たのしいねえ', 'ずーっと、つづいてるねえ'], unreachable: ['あんなところで、おやすみしてる…'], invite: ['ボールなげ、するの？…うん、いくねえ'], goIn: ['ふう…。ちょっと、ねむくなってきたかも'],
      // 花火
      fireworksStart: ['あ…おそらに、おはながさいたよ'], fireworksBurst: ['ふわーって、ひらいたねえ', 'きらきらが、おちてくるみたい…', 'たんぽぽの、わたげみたいだねえ'],
      // 観覧車
      ferrisInvite: ['おそらまで、ゆっくりいくやつだねえ。のるー'], ferrisReady: ['きみのまえのせき、いちばんおちつくなあ', 'ゆっくりでいいよ。きみといるじかんは、ながいほうがすき'], ferrisUp: ['じめんが、ばいばいって、してるよ'], ferrisSea: ['うみ、おおきいおふろみたい'], ferrisAsk: ['ん…？どうしたのかなあ'], ferrisWhat: ['なあに…？いま、くもをみてたの'], ferrisTop: ['くもに、さわれそうだねえ'], ferrisDown: ['おそらと、ばいばいのじかんだねえ'], ferrisEnd: ['ゆめかとおもった…。でも、きみがいるから、ほんとだねえ', 'もう、ついちゃったの？…まだ、かえりたくないなあ'], ferrisFun: ['このまま、もういっしゅう、ねててもいい？', 'とりさんって、いつもこんなけしきなのかなあ', 'ふわふわして、ゆめのなかみたい', 'おうちが、クッキーみたいにちいさいよ'],
      // ドライブ
      f40Invite: ['ドライブ…？ねちゃっても、おこらない？'], f40Ready: ['このいす、ふかふか…。ねむくなっちゃうねえ'], f40Start: ['しゅっぱつ、しんこうー…'], f40Highway: ['みち、ずーっとつづいてるねえ'], f40Night: ['あかりが、ながれぼしみたい…'], f40Fast: ['けしきが、とけてるみたいだねえ'], f40VeryFast: ['わ…わ…。けしきが、みえないよう'], f40Ramp: ['ぐーるぐる…。めが、まわるねえ'], f40Sea: ['うみのうえ、とんでるみたいだねえ'], f40Corner: ['おっとっと…かたむいたねえ'], f40Fun: ['おそらのかぜ、いいにおい', 'どこまでいくの？…どこでも、いいよ', 'エンジンのおと、こもりうたみたい'], f40Wait: ['いそがなくて、いいよう'], f40Home: ['おうちだ…。ただいまあ'], f40Bye: ['たのしかったあ。つぎは、もっとゆっくりね'],
    },
    feel: { rally: 'nikoniko', fumble: 'bikkuri2', fireworksStart: 'uttori', fireworksBurst: 'uttori', ferrisSea: 'uttori', ferrisTop: 'uttori', f40Start: 'nikoniko', f40Fast: 'uttori', f40VeryFast: 'dokidoki', f40Ramp: 'uttori', f40Sea: 'uttori', f40Corner: 'nikoniko' },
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
      // キャッチボール
      playerCatch: ['やるじゃない', 'わたしのボールをとるなんて、さすがね', 'いまのは、ほめてあげる'], herCatch: ['このくらい、よゆうよ', 'もっとつよくなげても、いいのよ？'], fumble: ['…いまのは、ボールがわるいの', 'ちょっと、いまのみてないよね？'], playerMiss: ['あら、わたしのボール、むずかしかった？'], rally: ['わたしたち、さいきょうじゃない？', 'まだまだ、とめさせないからね！'], unreachable: ['わたしに、あそこまでとりにいかせるつもり？'], invite: ['キャッチボール？いいよ、うけてたつ！'], goIn: ['きょうは、このくらいにしておいてあげる'],
      // 花火
      fireworksStart: ['みて、はなび！わたしのために、あがったみたい！'], fireworksBurst: ['わたしと、どっちがきれい？', 'いまのは、なかなかよかったね', 'もっとおおきいのを、あげてほしいな'],
      // 観覧車
      ferrisInvite: ['わたしを、いちばんたかいところへつれていってくれるの？'], ferrisReady: ['しょうめんのせきは、わたしのしていせきね', 'とくべつよ？こんなにちかくで、わたしをひとりじめできるの'], ferrisUp: ['みんな、わたしのあしもとだね'], ferrisSea: ['うみも、わたしをみてるみたい'], ferrisAsk: ['なに？わたしのかおに、なにかついてる？'], ferrisWhat: ['なあに？いいたいことがあるなら、きいてあげる'], ferrisTop: ['いちばんたかいところ！わたしに、にあうでしょ？'], ferrisDown: ['もうおりるの？まだ、みおろしたりないのに'], ferrisEnd: ['わるくなかった。またつれてきてね', 'つぎも、わたしをさそいなさい。…ほかのこじゃ、いやだからね'], ferrisFun: ['ふたりきりだからって、きんちょうしてる？', '…べつに、たかいのがこわいわけじゃないから', 'けしきより、わたしをみたら？', 'こういうじかんも、…きらいじゃない'],
      // ドライブ
      f40Invite: ['じょしゅせきは、わたしのとくとうせきだからね'], f40Ready: ['ちゃんと、エスコートしてね'], f40Start: ['さあ、だして！だれにも、ぬかせないで！'], f40Highway: ['こうそくどうろは、わたしたちのステージね！'], f40Night: ['よるのみちって、おとなのじかんってかんじ'], f40Fast: ['そう、このくらいじゃなきゃ！'], f40VeryFast: ['ちょ、ちょっと！…こわくなんか、ないからね！'], f40Ramp: ['おもいきりよく、まがって！わたしなら、そうする'], f40Sea: ['うみのうえのみち…わたしに、ぴったりね'], f40Corner: ['いまのカーブ、わたしのほうがうまいかも'], f40Fun: ['つぎは、わたしにうんてんさせて？', 'よこで、わたしがみてるんだから、しっかりね', 'このまま、とおくまでつれさって'], f40Wait: ['いつまで、わたしをまたせるの？'], f40Home: ['とうちゃく。ごうかくてん、あげる'], f40Bye: ['つぎのドライブも、となりはわたしだからね'],
    },
    feel: { playerCatch: 'tokui', herCatch: 'tokui', fumble: 'punpun', playerMiss: 'tokui', rally: 'tokui', unreachable: 'punpun', fireworksBurst: 'tokui', ferrisReady: 'tokui', ferrisUp: 'tokui', ferrisSea: 'tokui', ferrisTop: 'tokui', ferrisDown: 'punpun', f40Invite: 'tokui', f40Start: 'kiai', f40Highway: 'tokui', f40Fast: 'tokui', f40Ramp: 'kiai', f40Sea: 'tokui', f40Corner: 'tokui', f40Wait: 'punpun', f40Home: 'tokui', f40Bye: 'tokui' },
  },
  blouse: {
    name: 'クールな理論派', about: '落ちついて、むだのない走り。ほとんど滑らずに速い',
    kart: { attack: 0.6, skill: 1, chase: 0.8, perf: { top: 1.48, accel: 2.1, grip: 1.52 } },
    gt3: { corner: 0.92, brake: 0.88, accel: 1, chase: 0.8, wait: 0.4, pass: 1.1, drift: 0 },
    spirit: -1.2,
    chat: { ask: 0.3, idle: 45, greet: 0.45 },
    lines: {
      kartInvite: ['わたしもカートにのるね！'], raceGo: ['スタート！'], racePass: ['おさきにー！'], raceOvertaken: ['はやーい！'], racePlayerWin: ['すごーい！いちばんだね！', 'まけちゃった…つぎはまけないよ！'],
      gt3Invite: ['サーキット！わたしも GTカーでいくね！'], gt3Grid: ['シグナル、よくみててね'], gt3Go: ['スタート！'], gt3Pass: ['おさきにー！'], gt3LastLap: ['ラストいっしゅう！'], gt3Lose: ['まけちゃった…はやいね！'],
      talkToday: ['こむぎとあそんでたよ'], talkFood: ['おにぎりかなあ、うめぼしの！'], talkPlay: ['テニス！まけないよ？'], talkDream: ['いつか、うみのむこうのしまにいきたいな'], talkThanks: ['どういたしまして…てれるね'], talkIdle: ['しずかだね'],
    },
    own: {
      greet: ['なに？', '…きづいてたよ'],
      gt3Go: ['けいさんどおりに、いくよ'], gt3Pass: ['ブレーキが、すこしはやかったね'], gt3Overtaken: ['…いまのライン、いいね'], gt3Win: ['むだのないほうが、はやい。それだけ'], gt3Lose: ['まけた。…どこでつめたのか、おしえて'], gt3Bump: ['…しゃかんきょり'],
      seatSitHouse: ['ここ、おちつくね'], talkToday: ['ほんをよんでた。つづきが、きになってる'], talkFood: ['ブラックコーヒーと、チョコをひとつ'], talkStory: ['カーブは、でぐちからかんがえるの。…あ、うんてんのはなし'], talkIdle: ['…だまってても、きまずくないね'], talkMeCute: ['…きゅうに、いわないで'], seatBye: ['わるくない、じかんだった'],
      // キャッチボール
      playerCatch: ['…ナイスキャッチ', 'いいはんのう。よくみてる', 'いまのは、きれいだった'], herCatch: ['…とれた', 'きどうは、よめてた'], fumble: ['…よみちがえた', 'いまのは、わたしのミス'], playerMiss: ['…すこし、たかかったね'], rally: ['いいリズム。このままいこう', '…けっこう、いきがあうね'], unreachable: ['…あれは、わたしのてには、とどかない'], invite: ['キャッチボール。…いいよ、つきあう'], goIn: ['ここまでにしよう。…たのしかったよ'],
      // 花火
      fireworksStart: ['…はなび。いいタイミング'], fireworksBurst: ['…きれい', 'おとは、ひかりよりおくれてくる。…でも、きれい', 'きえるしゅんかんが、いちばんすき'],
      // 観覧車
      ferrisInvite: ['かんらんしゃ…。いいよ、のろう'], ferrisReady: ['…むかいあうと、すこしおちつかないね', '…むねが、はやい。たかさのせいじゃ、ないとおもう'], ferrisUp: ['ゆっくりだね。…わるくない'], ferrisSea: ['…すいへいせんが、まっすぐ'], ferrisAsk: ['…どうしたの。いいたいこと、ある？'], ferrisWhat: ['…なに？かおに、でてるよ'], ferrisTop: ['ここが、ちょうてん。…きれいだね'], ferrisDown: ['…あとは、おりるだけか'], ferrisEnd: ['ついたね。…もういっしゅうでも、よかったけど', 'けいさんがいだな。…こんなに、おりたくないなんて'], ferrisFun: ['…しずかで、いいね', 'ここなら、だれにもきかれないね', 'かぜが、すこしでてきた', '…けしき、みなよ。わたしじゃなくて'],
      // ドライブ
      f40Invite: ['ドライブ？…ナビは、まかせて'], f40Ready: ['シートベルト、よし。…いつでも'], f40Start: ['…じゃあ、いこうか'], f40Highway: ['ここからは、いっていのペースで'], f40Night: ['よるのどうろは、すき。…よけいなものが、みえないから'], f40Fast: ['…いいかそく'], f40VeryFast: ['…スピード、だしすぎ'], f40Ramp: ['でぐちをみて。…そう、そのライン'], f40Sea: ['…うみのうえ。しかいが、ひろい'], f40Corner: ['…いまの、すこしはいるのがはやい'], f40Fun: ['…きみのうんてん、きらいじゃない', 'このくるま、いいおとだね', 'ねむくはない。…けしきを、みてただけ'], f40Wait: ['…しんごうは、ないけど？'], f40Home: ['とうちゃく。…おつかれさま'], f40Bye: ['…また、よんで'],
    },
    feel: { playerCatch: 'nikoniko', herCatch: 'tokui', rally: 'nikoniko', invite: 'nikoniko', fireworksStart: 'uttori', fireworksBurst: 'uttori', ferrisInvite: 'nikoniko', ferrisSea: 'uttori', ferrisTop: 'uttori', f40Invite: 'nikoniko', f40Start: 'nikoniko', f40Highway: 'nikoniko', f40Fast: 'tokui', f40VeryFast: 'nikoniko', f40Ramp: 'nikoniko', f40Sea: 'uttori', f40Corner: 'nikoniko', f40Bye: 'tere' },
  },
  knit: {
    name: 'ものしずかな慎重派', about: 'ひかえめで、カーブの手前でしっかり減速。最後までていねい',
    kart: { attack: 0.54, skill: 0.85, chase: 0.6, perf: { top: 1.32, accel: 1.7, grip: 1.38 } },
    gt3: { corner: 0.82, brake: 0.58, accel: 0.9, chase: 0.5, wait: 1.3, pass: 0.5, drift: 0 },
    spirit: -1.4,
    chat: { ask: 0.25, idle: 40, greet: 0.35 },
    lines: {
      kartInvite: ['わたしもカートにのるね！'], raceGo: ['スタート！'], racePass: ['えへへ、まえにでたよ！'], raceOvertaken: ['あっ、ぬかれた！', 'まってー！'], raceHerWin: ['かっちゃった！えへへ'], racePlayerWin: ['すごーい！いちばんだね！'],
      gt3Invite: ['サーキット！わたしも GTカーでいくね！'], gt3Grid: ['じゅんびはいい？'], gt3Go: ['スタート！'], gt3Lose: ['すごーい！いちばんだね！'], gt3Again: ['もういっかい？いいよ！'], gt3Bump: ['きゃっ！あたったー！'],
      talkToday: ['おにわで、ちょうちょをおいかけてた', 'こむぎとあそんでたよ'], talkFood: ['おにぎりかなあ、うめぼしの！'], talkPlay: ['きみとあそぶの、ぜんぶすき'], talkDream: ['ないしょ！…でも、いつかおしえるね'], talkThanks: ['わたしも、ありがとう'], talkIdle: ['…えへへ、なんでもない', 'しずかだね'],
    },
    own: {
      greet: ['あ…こんにちは', '…いま、よんだ？'],
      gt3Go: ['しんこきゅう…よし'], gt3Pass: ['し、しつれいします…！'], gt3Overtaken: ['どうぞ…おさきに'], gt3Win: ['かてた…。ゆめみたい'], gt3Lose: ['やっぱり、はやいなあ…。かっこよかった'], gt3Bump: ['ひゃっ…！ごめんなさい！'],
      seatSitHouse: ['…となり、すわってもいい？'], talkToday: ['あみもの、してたの。まだ、とちゅうだけど'], talkFood: ['あったかい、ココア…'], talkStory: ['あのね…よるのうみって、ちいさいこえで、はなしてるみたいなの'], talkIdle: ['…このじかん、すき'], talkMeCute: ['え…。…どうしよう、うれしい'], seatBye: ['…また、となりにすわってね'],
      // キャッチボール
      playerCatch: ['すごい…。ちゃんと、とどいた', 'じょうず…だね', 'えっと…ナイス、キャッチ'], herCatch: ['と、とれた…！', '…よかった、とれて'], fumble: ['あ…ごめんなさい…', 'うう…とれなかった'], playerMiss: ['ご、ごめんね…なげるの、へたで'], rally: ['つづいてる…。なんだか、うれしい', '…おちたらどうしようって、ドキドキする'], unreachable: ['あの…ボール、とどかなくて…'], invite: ['キャッチボール…？うまくできるかな…'], goIn: ['…たのしかった。また、さそってくれる？'],
      // 花火
      fireworksStart: ['あ…はなび。…きれい'], fireworksBurst: ['…おと、ちょっとだけ、びっくりした', 'きえちゃうのが、もったいないね…', '…となりで、みててもいい？'],
      // 観覧車
      ferrisInvite: ['かんらんしゃ…。うん、いっしょなら'], ferrisReady: ['…ちかいね。ちょっと、きんちょうする', '…ここなら、きみのかお、ちゃんとみられるね'], ferrisUp: ['…ゆれないと、いいな'], ferrisSea: ['うみ…。しずかで、きれい'], ferrisAsk: ['どうしたの…？わたし、へんなことした？'], ferrisWhat: ['な、なあに…？'], ferrisTop: ['てっぺん…。したは、みないようにしてるの'], ferrisDown: ['…もうすこし、のっていたかったな'], ferrisEnd: ['…ついちゃったね。ありがとう', 'あのね…きょうのこと、だいじに、しまっておくね'], ferrisFun: ['…こえ、ちいさくてごめんね', 'ふたりだと、あんしんするね', '…いま、めがあったね', 'このけしき、あみものの、もようにしたいな'],
      // ドライブ
      f40Invite: ['ドライブ…わたしで、いいの？'], f40Ready: ['シートベルト…もういっかい、かくにんするね'], f40Start: ['…おねがいします'], f40Highway: ['ひろいみち…。ゆっくりで、いいからね'], f40Night: ['よるのドライブ…ちょっと、とくべつだね'], f40Fast: ['は、はやい…。シート、つかんでていい？'], f40VeryFast: ['こ、こわいです…！もうすこし、ゆっくり…！'], f40Ramp: ['ぐるぐる…。め、つぶっててもいい？'], f40Sea: ['うみのうえ…。ずっと、みてられる'], f40Corner: ['ひゃっ…。だ、だいじょうぶ'], f40Fun: ['…うんてんしてるとき、まじめなかおだね', 'ひざかけ、もってくればよかったな', '…となり、おちつくな'], f40Wait: ['…わたしは、いつでもだいじょうぶ'], f40Home: ['…ぶじに、ついたね。よかった'], f40Bye: ['となりにのせてくれて、ありがとう…'],
    },
    feel: { playerCatch: 'nikoniko', herCatch: 'ureshii', fumble: 'shonbori', rally: 'dokidoki', invite: 'dokidoki', fireworksStart: 'uttori', fireworksBurst: 'uttori', ferrisInvite: 'nikoniko', ferrisUp: 'dokidoki', ferrisSea: 'uttori', ferrisAsk: 'dokidoki', ferrisWhat: 'tere', ferrisTop: 'dokidoki', f40Invite: 'tere', f40Start: 'dokidoki', f40Highway: 'dokidoki', f40Fast: 'dokidoki', f40Ramp: 'kowai', f40Sea: 'uttori', f40Bye: 'tere' },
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
      // キャッチボール
      playerCatch: ['ナイスー！もういっちょ！', 'うまいうまーい！', 'やるー！つぎ、もっととおくなげるよ！'], herCatch: ['とったどー！', 'よっしゃー！どんどんこい！'], fumble: ['あちゃー！すべったー！', 'うわっ、まてー！ボールー！'], playerMiss: ['ドンマイドンマイ！つぎいこー！'], rally: ['すごいすごい！とまらないね！', 'このまま、あさまでやっちゃう？'], unreachable: ['うーん、ジャンプしてもとどかない！'], invite: ['キャッチボール！？やるやるー！'], goIn: ['あー、うごいたー！おなかすいたー！'],
      // 花火
      fireworksStart: ['はなびだー！もっとちかくでみよー！'], fireworksBurst: ['どっかーん！', 'うみにうつったら、もっときれいかも！', 'たーまやー！ほら、いっしょに！'],
      // 観覧車
      ferrisInvite: ['かんらんしゃ！いちばんうえまで、いこー！'], ferrisReady: ['いちばんうえのけしき、きみとみたかったんだ！', 'やったー！そらも、きみも、ひとりじめだー！'], ferrisUp: ['きたきたー！どんどんのぼるよ！'], ferrisSea: ['うみだー！ここからとびこみたーい！'], ferrisAsk: ['どしたの？おなかすいた？'], ferrisWhat: ['なになに？おもしろいはなし？'], ferrisTop: ['てっぺーん！やっほー！'], ferrisDown: ['えー！もうおりちゃうのー？'], ferrisEnd: ['もういっかい！…だって、まだきみといたいんだもん！', 'きょうがいちばんたのしい！きみといると、まいにちそうなっちゃう！'], ferrisFun: ['じっとしてるの、むずむずするー！', 'あのしままで、およげるかな？', 'あっちのはしまで、みえるよ！ほらほら！', 'たかいところって、おなかすくね！'],
      // ドライブ
      f40Invite: ['ドライブ！？いくいくー！うみがいい！'], f40Ready: ['じゅんびオッケー！とばしていこー！'], f40Start: ['しゅっぱーつ！どこまでもいくよー！'], f40Highway: ['ひろーい！かぜ、さいこー！'], f40Night: ['よるのドライブ、テンションあがるー！'], f40Fast: ['はやいはやーい！もっとー！'], f40VeryFast: ['ひゃっほー！とんでっちゃうー！'], f40Ramp: ['ぐるぐるー！ゆうえんちみたい！'], f40Sea: ['うみー！ここでおりて、およぎたい！'], f40Corner: ['うわー、たのしー！もういっかい！'], f40Fun: ['うた、うたっちゃおっか！', 'やねがないって、さいこー！', 'つぎのやすみも、ドライブしよ！ねっ！'], f40Wait: ['ねえねえ、まだー？はやくいこー！'], f40Home: ['ついたー！まだまだ、げんきだよ！'], f40Bye: ['さいっこうだった！またいこうね！'],
    },
    feel: { playerCatch: 'ooyorokobi', fireworksBurst: 'ooyorokobi', ferrisReady: 'ureshii', ferrisUp: 'ooyorokobi', ferrisSea: 'ooyorokobi', ferrisTop: 'ooyorokobi', ferrisFun: 'ureshii', f40Night: 'ooyorokobi', f40Fast: 'ooyorokobi', f40VeryFast: 'ooyorokobi', f40Ramp: 'ooyorokobi', f40Corner: 'ooyorokobi', f40Wait: 'punpun' },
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
      // キャッチボール
      playerCatch: ['おっ、いいねー！', 'やるじゃん！じゃあ、つぎはへんかきゅうね', 'ちぇっ、とられたか。ナイス！'], herCatch: ['もーらいっ！', 'あたしから、にげられるとおもった？'], fumble: ['うわ、やっちゃった！いまのナシ！', 'こらー、にげるなボール！'], playerMiss: ['ひっかかったー！'], rally: ['あたしたち、いいコンビじゃん！', 'そろそろ、わざとはずしちゃおっかなー？'], unreachable: ['あー、あれはムリ！パス！'], invite: ['おっ、しょうぶする？まけたらジュースね！'], goIn: ['にげるんじゃないよ、きゅうけいだからね！'],
      // 花火
      fireworksStart: ['おおっ、はなびじゃん！とくとうせき、いこ！'], fireworksBurst: ['いまの、ヤバくない？', 'どーん！…へへ、びっくりした？', 'くーっ、おなかにひびくー！'],
      // 観覧車
      ferrisInvite: ['かんらんしゃ？いいね、ゆらしちゃおっかなー'], ferrisReady: ['へへっ、もうにげられないよ？', 'いっしゅうぶん、きみのじかん、もらったからね'], ferrisUp: ['いいねいいね、あがってきた！'], ferrisSea: ['うみぞいのみち、はしったらきもちよさそー！'], ferrisAsk: ['どうした？たかいの、にがて？'], ferrisWhat: ['なになに？ないしょばなし？'], ferrisTop: ['てっぺん、いただきー！'], ferrisDown: ['えー、もうくだり？つまんなーい'], ferrisEnd: ['あーあ、ついちゃった。…とまっちゃえって、ちょっとおもってた', 'ふざけてばっかだけどさ。…きょうは、ほんとにたのしかった'], ferrisFun: ['ねえ、いまゆらしたら、おこる？', 'うしろに、おばけいるよ。…うそ！', 'ここからかみひこうき、とばしたいなー', 'たまには、ゆっくりもいいじゃん'],
      // ドライブ
      f40Invite: ['おっ、いいくるま！あたしもつれてって！'], f40Ready: ['くーっ、このシート、たまんない！'], f40Start: ['よーし、エンジンぜんかい！'], f40Highway: ['きたきた、こうそく！ふんでふんで！'], f40Night: ['よるのハイウェイ、さいこうにイケてる！'], f40Fast: ['いいよいいよー！そのちょうし！'], f40VeryFast: ['ひゃー！さすがのあたしも、ドキドキ！'], f40Ramp: ['ここで、おしりながしたら、かっこいいのに！'], f40Sea: ['みて、うみのうえ！ヤバい、きもちいー！'], f40Corner: ['おおっと！いまの、ちょっとすべった？'], f40Fun: ['ねえ、つぎうんてんかわって？いっしゅうだけ！', 'このおと、ずっときいてられるわー', 'よりみちしよ、よりみち！'], f40Wait: ['ねてるの？エンジン、かけちゃうよ？'], f40Home: ['とうちゃーく！タイヤ、まだあったかいよ'], f40Bye: ['つぎは、あたしのうんてんで！'],
    },
    feel: { herCatch: 'tokui', playerMiss: 'wink', fireworksBurst: 'ooyorokobi', ferrisReady: 'wink', ferrisUp: 'ureshii', ferrisSea: 'ureshii', ferrisWhat: 'wink', ferrisTop: 'tokui', ferrisDown: 'punpun', ferrisFun: 'nikoniko', f40Night: 'ureshii', f40Fast: 'ureshii', f40VeryFast: 'kyaa', f40Ramp: 'tokui', f40Sea: 'ooyorokobi', f40Corner: 'odoroki' },
  },
};

export const girlPersonality = (id = girlModelId()) => GIRL_PERSONALITIES[id] ?? GIRL_PERSONALITIES[DEFAULT_GIRL_MODEL];
