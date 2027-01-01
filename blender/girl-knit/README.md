# 3 人目の女の子・ニットコーデ（Blender）

**ゲームに入っている（説明画面の「女の子の見た目」→ ニットコーデ）。** 2026-12-31 に一度外したが、顔と髪を作り直して、同じ日に戻した。既定は花柄ワンピースのまま。
いまの `models/girl-knit.vrm` は、下の「作り直し：ぱっつん前髪とクールな顔」まで掛けたもの（`export/real/girl-knit-real.vrm` と同じ。約 17MB、三角形 約 9.9 万、材質 11）。確認用の画像は `docs/`。
観覧車では、風で前髪がめくれて眉が見える（`src/hairwind.js`。前髪の材質名 `FringeHair` を使うので、名前を変えない）。
`scripts/reshape_face_knit.py` は、`blender/common/refine_face.py`（水着の子の直しでも使う）も読む。

体・服・骨組みの元データは `girl-knit-real.blend`（下の「実写寄りのモデル」）です。`girl-knit.blend` は、その前のモデルの元データです。
黒のハイネックニット、リボン柄のフレアスカート（ちょう結びのリボン付き）、白のインナー、黒のパンプス（ブロックヒール）。
髪は黒のストレートで、眉ぎりのぱっつん前髪、長さは胸の上まで。

体・骨組み・共通の顔のスクリプトは、ほかの 2 人（水着・ストリート）と同じものを使います
（`C:\Users\shuji\Documents\girl-blender\scripts\`。写しは vrgame2 の `blender/girl/scripts/`）。
ここの `scripts/` は、この子だけの値と追加の形です。

## 作り直し方（Blender の中で、この順に exec する）

| ファイル | すること |
| --- | --- |
| `scripts/make_face_knit.py` | 体型（細め・ヒール・胸）、首・小顔・額、顔立ち、メイク、表情（笑顔・あいうえお）、髪（`make_hair_knit.py` を呼ぶ）、眉（`make_brows_knit.py` を呼ぶ） |
| `scripts/make_outfit_knit.py` | 服と靴を作り、骨組みに付ける |
| `scripts/export_vrm_knit.py` | VRM 1.0 で `export/girl-knit.vrm` に書き出す（切り替え前のモデル。`models/` には写さない）。書き出しのときに、材質を 4 つにまとめ（`LIGHT`）、スカートの骨 6 本（`Skirt_*`）と揺れ物・コライダーを足す（.blend は変えない） |

Blender を開かずに書き出すこともできる：
`blender -b blender/girl-knit/girl-knit.blend --python-expr "exec(open(r'…/scripts/export_vrm_knit.py', encoding='utf-8').read())"`

`make_hair_knit2.py`（横分けのウェーブ）は試作で、いまは使っていません。
`export/` と `*.blend1` はリポジトリに入れません。

## 実写寄りのモデル（2026-12-30 から標準）

`girl-knit-real.blend` は、`girl-knit.blend` を写して実写寄りに直したものです。元のファイルは変えていません。書き出したものを `models/girl-knit.vrm` に写して使います。切り替え前のモデルは `export/girl-knit-before-real.vrm` に控えてあります（リポジトリには入らない）。
顔の形は元のままです。眉を上げた量は `Girl_Brows` の `real_up` に残してあります。`girl-knit-real.blend` を開いて、この順に exec します。

| ファイル | すること |
| --- | --- |
| `scripts/real_maps_knit.py` | 肌・目・髪の、色・凹凸・つやの画像を `export/real/` に作る（先に `export_vrm_knit.py` で作った `export/` の画像が要る） |
| `scripts/set_body_real_knit.py` | 肩幅を片側 1.8cm ずつ狭め、胸の位置を 2.2cm 上げる（体・ニット・腕の骨）。胸の線は、頂点を毛先のすぐ下（高さ 1.27m）に置き、首からもおなかへもまっすぐつなぐ（寸法は `BOWL`。`depth` が張り出し）。流したら下の 2 つも流し直す |
| `scripts/fit_back_hair_real_knit.py` | 髪に隠れる頭（後頭部・てっぺん）を少し小さくし（`custom-real-skull`。顔と耳は動かさない）、頭まわりの髪を細くし（肌から約 7mm）、後ろ髪を首から背中の線に沿わせる（すき間 9mm）。前の髪はニットのすぐ外側に置く。肩より下の髪は胸の骨にも付け、動いても体に入らないようにする |
| `scripts/make_hair_strands_real_knit.py` | 髪に細い毛束（150 本）を重ねる。後ろ髪を直したら流し直す |
| `scripts/export_vrm_knit_real.py` | `export/real/vrm/girl-knit-real.vrm` に書き出す。スカートの揺れ骨は左右の腿の子にする（腰の子だと、座ったとき腿が布を突き抜ける）。ゲーム側は `src/character.js` の `SKIRT_DRAPE_LAP`・`LAP_HAND_LIFT` が対になる。流したあと .blend は保存しない |

書き出しは、VRM アドオン（VRM format）を入れてから、Blender を開かずにできます（約 1 分）：
`blender -b --addons bl_ext.blender_org.vrm girl-knit-real.blend -P scripts/export_vrm_knit_real.py`
、`blender/common/add_moods.py`（怒り・悲しみ）、`blender/common/slim_back_vrm.py`（後頭部を約 2cm 薄くする。割合 `.24`）の順に掛けたものが、次の「顔」の直しの元です。

## 顔の手直し（2026-12-31）

上の手順でできたモデルに、`scripts/reshape_face_knit.py` を掛けます（このあと、下の「鼻・まぶた・口の仕上げ」も掛けます）。Blender は開かず、Python（numpy）だけで動きます。
`python blender/girl-knit/scripts/reshape_face_knit.py blender/girl-knit/export/girl-knit-before-face.vrm <出力.vrm>`

- 元は必ず控え `export/girl-knit-before-face.vrm` を使う（直したものに掛け直すと、直しが 2 倍かかるので止まるようにしてある）。
- 直した所：顔の輪郭・鼻・目の形（アーモンド形）・目元のしわ・上下のまつ毛・二重の線・舌と口の中・口を大きく開けたときのしわ・ほおに埋まっていた髪。
- 値は、スクリプトの先頭の `C` にまとめてある。
- 驚きの口の開きは設定の `gasp`、ウインクの閉じた線の高さは `wink`（どちらも `reshape_face_knit.py`）。
- まつ毛・二重の線・舌・口の中は、材質 `X_FaceParts`（つやなし、色は頂点に持つ）。材質は 5 つになる。
- 目尻は、折れ込んだ元の肌の上に、なめらかな面をかぶせている（`outer_corner`。表情ごとに形を合わせる）。面を細かくしすぎると三角形が 5 万を超える。
- 骨と表情の名前、体、服は変えていない。

## 鼻・まぶた・口の仕上げ（2026-12-31）

上のモデルに `refine_face.py` と `slim_vrm.py` を続けて掛けたものが、次の「顔立ちと前髪の仕上げ」の元（`export/girl-knit-before-glam.vrm`）です。`<途中.vrm>` は途中のファイルです。
```
python -I blender/common/refine_face.py knit blender/girl-knit/export/girl-knit-before-nose.vrm <途中.vrm>
python -I blender/common/slim_vrm.py <途中.vrm> <出力.vrm>
```

- 元は必ず控え `export/girl-knit-before-nose.vrm`（`reshape_face_knit.py` まで済んだもの）を使う。二度掛けすると直しが 2 倍になる。
- 直した所：横顔で出ていたまぶた、広く見えた額の横、鼻先・小鼻・鼻の穴、口角の外のしわ、唇の輪郭。
- 値は `refine_face.py` の先頭の `K` にまとめてある。
- `fix_eye_weights.py` は、この子には使わない（目玉がまつ毛と同じ材質 `X_EyeLash_M` に入っていて、目が動かなくなる）。

## 顔立ち・髪・頭の大きさの仕上げ（2026-12-31）

上のモデルに、次の 4 つを順に掛けたものが、作り直す前のモデル（約 13MB）です。
```
python -I blender/girl-knit/scripts/glam_knit.py blender/girl-knit/export/girl-knit-before-glam.vrm <途中1.vrm>
python -I blender/girl-knit/scripts/hair_long_knit.py <途中1.vrm> <途中2.vrm>
python -I blender/girl-knit/scripts/head_knit.py <途中2.vrm> <途中3.vrm>
python -I blender/common/slim_vrm.py <途中3.vrm> <出力.vrm>
```

- 元は必ず控え `export/girl-knit-before-glam.vrm` を使う。
- `glam_knit.py`：目の大きさ・目頭・目尻・黒目・まつ毛・二重の線、目から口までの長さ、頬とあご、鼻筋、あごの裏、目の下、頭の横幅、耳、前髪、肌のなめらかさ（`skin_smooth.py` を使う）、眉、唇と目元の色。値は先頭の `K`。
- `hair_long_knit.py`：まっすぐな長い髪。頬に沿わせて輪郭を隠し、胸の下まで伸ばす。色は濃い茶。毛先の高さは `BOTTOM`、頬へかぶせる量は `INNER`。
- `head_knit.py`：7.5 頭身にする（直す前は約 9.7 頭身。頭を 1.35 倍）。身長は靴を含めて測る。
- 眉は上の半分ほどが前髪にかかる。驚きのときは上がって前髪に隠れる。
- この段階で三角形は約 9.3 万、材質は 8 つ（目安は 5 万・5 つ）。減らすときは `hair_long_knit.py` の `N_SIDE`・`N_BACK` を下げる。

## Blender で見ながら直す

`blender.exe --python blender/common/watch_vrm.py -- models/girl-knit.vrm` で開くと、モデルが新しくなるたびに自動で読み直す（見る向きはそのまま）。読み込んだ物を画面で直しても、次の読み直しで消える。

## 作り直し：ぱっつん前髪とクールな顔（2026-12-31）

- 目の横幅は `retry_knit.py` の `short` で目尻側から縮める。白目は `tuck()` で奥へ下げ、目尻の皮膚から突き出ないようにする。
- 目尻だけ縮めると黒目が外へ寄って見える。`iris`（倍率、鼻のほうへ寄せる量、下げる量）で目の中央へ戻す。目玉の形は変えず、絵の貼り方だけを変える。
- まつ毛の根元は `form_knit.py` が、仕上がった目のふちを測って合わせる。まぶたの形を変えたあとも、流し直せば付いてくる。
- 受け口は `form_knit.py` の `bite`（上唇を前へ、下唇を奥へ、下唇の下の段を埋める）で直す。量は閉じた口の位置で決め、どの表情でも同じだけ動かす。
- 横と後ろの髪は `retry_knit.py` の `flow()`。`wave` が揺れと毛先のまとまり、`fill` が前と背中の束の境目を埋める帯、`roll` が髪の層をつなぐ立てた帯（ふちを真横から見たときの透けを防ぐ。外の髪より内に収め、光を反射しない材質 `InnerHair` に分ける。反射させると青白く見える）。
- 表情の手直しは `form_knit.py` の `tune()` と `mood`。片目つぶりは両目のまばたきの片側を使い、驚きは目の開きを抑え、悲しみは目尻側のまぶたを伏せて口角を下げる。

一度ゲームから外したあとに直した、いまのモデルです。できたもの（`export/real/girl-knit-real.vrm`）を `models/girl-knit.vrm` に写して使います。
```
python -I blender/girl-knit/scripts/retry_knit.py blender/girl-knit/export/girl-knit-before-retry.vrm <途中1.vrm>
python -I blender/girl-knit/scripts/form_knit.py <途中1.vrm> <途中2.vrm>
python -I blender/common/slim_vrm.py <途中2.vrm> <出力.vrm>
```

- 元は必ず控え `export/girl-knit-before-retry.vrm` を使う。値はどちらも先頭の `C`。
- `retry_knit.py`：目の大きさ・間隔・切れ長（`lid`、`slant`）、上下のまつ毛、ぱっつん前髪（毛先の高さは `hem`）、髪の色と絵。
- `form_knit.py`：鼻、口と唇の色、あごの長さ、頬からあごの幅（`jaw`）、頭と髪の横幅（`head`、`hair`）、眉（`brows`。5 番目の値が内の端で、小さいほど左右が近い）、眉間・頬・まぶたのならし。
- 髪が木目に見えたのは、絵の毛の明暗差が大きかったため。差を小さくし、横のつやの帯（`gloss`）で立体感を出す。
- まぶたは奥行きだけをならす（`flat`）。横へも動かすと、閉じたときに二重の線がぎざぎざになる。
- まつ毛は、根元の動きを 1 本ごとに写す。点ごとに写すと縮れる。

### 鼻と口の形（2026-12-31、`form_knit.py` の `refine()`）

- 鼻：目から鼻の下までが 47mm（ブラウスの子は 32mm）と長く、太かった。`nose2` で鼻先と小鼻を上げ、中心の丸みを残して両わきだけを細くする。全体を一律に縮めると、鼻筋が尖って縦の線が出る。
- 口：合わせ目がまん中で 3.5mm 垂れ、下唇が同じ厚みの板のようだった。`mouth2` で合わせ目を平らにし、下唇を口角へ向けて細くし、下の縁の段をならす。
- 怒りと悲しみは、口の動きを `frown` の割合に弱める（強いと口が三角に見える）。
- ゲームの部屋の光だけでは太さが分かりにくい。ほかの子と同じ明るい光で並べて比べる。
- 直す前のモデル：`export/girl-knit-before-nosemouth.vrm`

### 写真に寄せた仕上げ（2026-12-31、`retry_knit.py` と `form_knit.py`）

- 目：`lid` が小さい（マイナスが大きい）と、まぶたが瞳孔にかかって眠そうに見える（-.15 でも眠く見えた）。いまは -.06。`slant` の 1 つ目がプラスで目尻が上がる。
- 二重の線は、開いた目でも測った肌のすぐ外へ置き直す。目の形を変えると、肌に埋もれて途切れるため。
- まつ毛の根元は、測った目のふちに合わせる。生える範囲は `hem`（`form_knit.py`）。
- 鼻：`bridge` で目の間から鼻先までをまっすぐにする。高さごとの、前へ出す量。鼻先は低く丸くする。
- 口：幅は `narrow`、位置は `rise`、口角は `corner` と `mouth2`。`bite` などの式は幅を .71 に縮めた形で合わせてあるので、`SC` で換算する。`rise` は最後に掛ける。
- 唇の輪郭（`bow`）は、測った合わせ目の曲線 `seam()` に沿わせる。まっすぐな線で描くと、口角で肌色と唇の色がずれる。
- 唇のまわりは、専用の絵（832×520）と材質 `X_LipSkin` に分ける（`lip_patch()`）。肌の絵の中では縦が約 20 画素しかなく、輪郭が毛羽立つ。反射は切る（下唇に白い点が出る）。
- 口まわりのしわ：`around()` の範囲の形・表情の動き・陰影をならす（`calm`）。唇の下の形を強くならすと、あごがえぐれて、笑顔で下の歯が突き抜ける。肌の細かい模様は `fuzz()` と、凹凸の絵の両方で抜く。
- 目を閉じた目尻のくぼみは `fill_pit()`（範囲は `pit`）で、閉じた形だけを埋める。陰影はまわりから引き継ぐ（`carry()`）。目を閉じると裏返る面は外す（影のかけらに見える）。目玉の外側は、閉じるときに奥へ下げる。
- 頬紅は `blush`、肌の明るさは `pale`、黒目の濃さは `iris`。`pale` を変えると、目尻の覆いの色も同じだけ変わる。
- 前髪：ふくらみは `puff`。帯の先は毛先の線に合わせて傾ける（傾けないと、両端が階段状になる）。帯の面の向きの丸みは小さくする（大きいと、縦の筋が並んで見える）。
- 前髪を変えたら、`scripts/girl-check/wind.cjs` で風の動きを見る。
- 直す前の控え：`export/girl-knit-before-lipeye.vrm`

### あごの段とまぶたの筋（2026-12-31、`form_knit.py`）

- `open_`：口を開けるとあごの横に段ができていた。形ではなく、表情の動く量のほうをならす
- `uncrease()`：肌の絵に描かれた二重の線は、目を閉じると引き伸ばされてぎざぎざの筋になる。閉じた位置で決まる濃淡で塗り直し、二重は重ねた帯（80 点）だけで表す。帯は閉じた形をなめらかな弧に置き直し、目尻の覆い（155 点）は閉じたとき肌の下へ収める
- 直す前の控え：`export/girl-knit-before-lidjaw.vrm`

### 首の長さと軽量化（2027-01-01）

首が長く見えたので 4cm 短くし（`shorten_neck.py` の 18 と 22。mm）、そのあと軽くした。元は控え `export/girl-knit-before-neck.vrm`。

```
python -I blender/common/shorten_neck.py blender/girl-knit/export/girl-knit-before-neck.vrm neck.vrm 18 22
blender -b --factory-startup -P blender/common/light_unpack.py -- neck.vrm m.vrm a_eyelash=2048x1024 a_hair=2048x512 a_hair_n=2048x512
node blender/common/light_simplify.mjs m.vrm s.vrm face=12000 face-normal=1.5 hair=25000 eye=4000 body=5350 knitwear=14000 skin-border=1
python -I blender/common/slim_vrm.py s.vrm <出力.vrm>
```

- 三角形 9.9 万 → 8.2 万、17.1 → 13.7MB。素材は 10 のままで、描画の時間はほとんど変わらない。
- 服は間引かない（`knitwear=14000` は元の数より多いので、そのまま残る）。11500 に減らすと、座ったとき腰に小さな明るい三角が出た。もっと減らすと襟も角ばる。`skin-border=1` を外すと、襟の上に小さな欠けが出る。
- 夕方・夜の顔は、室内と庭で読み取れることを確かめた（`?safe` で月を背にしたときだけ暗い）。VR では未確認。
