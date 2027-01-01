# 4 人目の女の子・花柄ワンピース（Blender）

`girl-onepiece.blend` は、4 人目の女の子の元データです（3 人目の `girl-knit.blend` を写して作った）。
黒地にピンクの大きな花と金・くすんだ緑の葉を織り出したジャカードのワンピース（スタンドカラー・パフスリーブ・ひざ丈のフレア）、
ベリー色の太いベルト、黒のストラップサンダル（ベージュのブロックヒール）。
髪は濃いこげ茶のゆるふわセミロングボブ（`scripts/make_hair_onepiece_bob.py`。値は `Girl_Body` の `hair_params`）。
前髪は眉にかかる長さで切りそろえ、細い毛束のすき間から額が透ける薄めの前髪（髪の材質で、頂点の属性 `bang` の所だけ透かす）。
毛先は肩の上で、ゆるい S 字の波とふくらみを付ける（`WAVE`・`WAVE_LEN`・`FLUFF`）。前のまとめ髪は `make_hair_onepiece.py` に残してあるが、使っていない。
髪を作り直したら、骨の重み（上は頭、耳から下は `hairSwing`）を付け直す（共通の `bind_rig.py`。付けないと頭を動かしても髪がついてこない）。

### Blender の中で手で直したところ（スクリプトにはまだ入っていない）

顔は `make_face_onepiece.py` で作ったあと、Blender の中で多くのシェイプキー（`custom-*`）を足して直してある（卵型の輪郭・丸いあご・目の形・口元・首の付け根など）。`make_face_onepiece.py` を流し直すと、この直しは消える。

- まつ毛：体のメッシュの板のまつ毛は隠し、1 本ずつの毛のまつ毛を別のオブジェクトにした（`Girl_LashStrands`・`Girl_LashLowerStrands`。頭の骨に付ける）
- アイライン・二重の線・下まぶたのピンク：今のまぶたの線から頂点の属性（`mk_liner`・`mk_lid_dz` など）に書き、肌の材質で描く
- 表情：口は `make_expressions_onepiece.py` と `make_face_onepiece.py` の表情の部分で作り、目（まばたき・ウインク・くつろぎ・驚き）は今のまぶたの線から作り直した。まつ毛・歯・眉の表情キーは、体の表情キーの値で動く（ドライバー）。書き出しでは同じ名前の表情キーとして VRM の表情に入る

- 身長：はだしで 160cm。頭の高さ（あご先〜てっぺん）22.2cm、7.2 頭身（`make_face_onepiece.py` の `HEIGHT`・`HEAD_H`）
- 体型は 3 人目と同じ細め・ヒール。肩幅は約 36cm（頭の高さの約 1.6 倍。`measure-shoulder-dist-decr` 1.25）。首は短め（あご先〜のどのくぼみが頭の高さの約 0.3 倍。`NECK_D`）で、えりの高さはあご先から決める（`COLLAR_GAP`）。肩はなで肩（首の横からすぐになだらかに下がる。`custom-shoulder-slope`・`SLOPE_X`/`SLOPE_DZ`）
- 首と顔の下半分の幅は両方から寄せてある：顔の下半分（えら・あご）を横に 0.88 倍（`custom-face-narrow`・`JAW_W`）、
  首はどの高さでも幅 10cm のまっすぐな筒（`custom-neck-thick`・`NECK_W`）
- 頭（額・てっぺん・こめかみ・後頭部）の横幅は 0.86 倍に細くしてある（`custom-skull-narrow`・`SKULL_K`）。目・ほお・口のある顔の前は動かさない
- 横から見た頭の長さ（額〜後頭部）は約 19.7cm。耳より後ろを前後に 0.76 倍に縮めてある（`custom-skull-short`・`SKULL_BACK_K`）
- 目元はきりっと：目じりを上げ（`l/r-eye-corner2-up` 0.8・`EYE_TILT` 6）、目じりのラインは濃く。眉は黒に近いこげ茶で、眉尻を少し上げる（`BROW_TAIL_UP`）。口を閉じた控えめなほほえみ（`custom-soft-smile`・`SOFT_SMILE` 0.15）。鼻は低め

体・骨組み・共通の顔のスクリプトは、ほかの子と同じものを使います
（`C:\Users\shuji\Documents\girl-blender\scripts\`。写しは vrgame2 の `blender/girl/scripts/`）。
ここの `scripts/` は、この子だけの値と追加の形です。

## 作り直し方（Blender の中で、この順に exec する）

| ファイル | すること |
| --- | --- |
| `scripts/make_face_onepiece.py` | 身長と頭身、体型（細め・ヒール・胸・肩幅）、首・頭の大きさ・額、顔立ち、メイク、表情（笑顔・あいうえお）、ふだんのほほえみ、髪（`make_hair_onepiece.py` を呼ぶ）、眉（`make_brows_onepiece.py` を呼ぶ）。頭身を合わせる倍率は今の形を測って決めるので、値を変えたら 2〜3 回続けて実行し、`height:`・`head:` の表示が変わらなくなるまで流す |
| `scripts/make_outfit_onepiece.py` | 服と靴を作り、骨組みに付ける。服の寸法は 3 人目の体の値で書いてあり、身長の倍率で割って作ってから掛け戻す |
| `scripts/export_vrm_onepiece.py` | VRM 1.0 で `export/girl-onepiece.vrm` に書き出す |

服の柄（`OP_Floral`）は計算で描いていて、上身ごろは前・後ろ・横・袖で貼り方を変えています。
貼り方の継ぎ目の近く（頂点の属性 `NoSeam` が 0 の所）には花と葉を置きません（継ぎ目で柄が細切れになるため）。
`export/` と `*.blend1` はリポジトリに入れません。

## 頭の大きさと舌（2026-12-31）

いまの `models/girl-onepiece.vrm` は、`blender/common/real_vrm.py` で作ったモデル（頭を大きくして約 7.5 頭身）に、舌を足したものです。`real_vrm.py` で作り直したら、舌も足し直します。
`python blender/common/add_tongue.py <舌のないモデル.vrm> <出力.vrm>`  
最後に `slim_vrm.py`（容量を減らす）と `fix_eye_weights.py`（下まつ毛を頭の骨へ移す）を、同じ書き方で順に掛けます。

- 控え：`export/girl-onepiece-before-headsize.vrm`（頭を大きくする前）、`export/girl-onepiece-before-tongue.vrm`（舌を足す前）
- 同じスクリプトが、唇の裏から口の奥までの内張り（`lining`。口の端に頬の裏の肌色が見えるのを防ぐ）も足し、半開きでも上の歯が見えるように、いつもの歯の位置を 3.2mm 下げる（`C` の `upper`）
- 舌は歯のメッシュに足してあり、口の表情では下の歯といっしょに動く。大きさ・高さ・色は、スクリプトの先頭の `C`。上の歯が唇の下からのぞく高さは `SHOW`（半開きの口でも歯が見えるよう、唇の高さから計算して合わせる）

## 髪の揺れ（2026-12-31）

胸元の髪は 9 割が胸の骨に付いていて、顔を左右に回しても服に貼りついたまま動かなかった。`blender/common/hair_sway.py` で、頭につながる毛束の骨 6 本（`hairLock_*`。前 4・後ろ 2）に付け直した。`real_vrm.py` で作り直したら、舌・`slim_vrm.py`・`fix_eye_weights.py`・下の `skirt_sway.py` のあと、最後に掛け直す。
`python -I blender/common/hair_sway.py <元.vrm> <出力.vrm> X_Hair X_Body,X_Dress 1.44 1.285`

- 控え：`export/girl-onepiece-before-hairsway.vrm`
- 座っているあいだ、ゲームは服の揺れを止めるが、`hairLock_` の骨だけは動かし続ける（`src/character.js`）

## スカートの揺れ（2026-12-31）

`blender/common/skirt_sway.py` で、脚に合わせて動く布の骨（`hemFront`・`hemBack`）と、その先で揺れる骨 4 本（`hemSway_*`）を足した。歩くと裾が 4〜10cm 遅れて揺れ、座ると布が膝の近くまで届く。座っているあいだ、裾の揺れは止まる。
`python -I blender/common/skirt_sway.py <元.vrm> <出力.vrm> X_Skirt 1.0 .82 .28 X_Belt`

- 掛ける順番：`skirt_sway.py` → `hair_sway.py` → `blender/common/close_mouth.py`（口を閉じる）→ 下の軽量化
- 控え：`export/girl-onepiece-before-skirtsway.vrm`（髪の直しだけ入ったもの）

## 軽くする（2026-12-31）

ほかの直しをすべて掛けたあと、最後に掛ける。素材 19 → 5、三角形 160,442 → 61,756、16.6MB → 8.7MB。

```
blender -b --factory-startup -P blender/common/light_merge.py -- <元.vrm> merged.vrm     # 素材とメッシュをまとめる
node blender/common/light_simplify.mjs merged.vrm simp.vrm                               # 三角形を間引く
python -I blender/common/slim_vrm.py simp.vrm models/girl-onepiece.vrm                   # 容量を減らす
```

- 控え：`export/girl-onepiece-before-light.vrm`。**直しは必ずこの控えに掛け、そのあと軽くし直す**（軽くしたモデルは、`X_Skirt` などの部品の名前が残っていない）
- 三角形は目安の 5 万まで減らさない。髪を 2.5 万より減らすと、後頭部がまだらになり、顔の横の毛束に白い筋が出る。唇を間引くと、下の歯が唇からのぞく
