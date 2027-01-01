# 女の子の実写寄り仕上げ（花柄ワンピース・白ワンピース・水着・ストリート）

書き出し済みの VRM を直接読み、肌・目・髪・顔・肩幅を直して書き出す。`.blend` は使わない（変えない）。

```
blender -b --factory-startup -P blender/common/real_vrm.py -- onepiece     # onepiece2 / swim / street も同じ
```

- 元：`blender/girl-<名前>/export/girl-<名前>-before-real.vrm`（仕上げ前の控え。git に入らないので消さない。水着の控えは、花柄ワンピースと白ワンピースの 2 人の顔の手本にも使う）
- 出力：`blender/girl-<名前>/export/real/girl-<名前>-real.vrm`。確かめてから `models/girl-<名前>.vrm` に写す
- 元に戻す：控えを `models/girl-<名前>.vrm` に写す
- 注意：Blender から書き出し直した VRM に仕上げをかけるときは、控えも新しいものに替える

| ファイル | 役目 |
| --- | --- |
| `real_vrm.py` | 本体。子ごとの設定（`CFG`）、肌・目・髪の画像、髪の土台、書き出し |
| `real_face.py` | 顔の形、しわ取り、耳、眉、まつ毛、二重、まばたき、後頭部、髪の厚み |
| `real_hair.py` | 髪の毛束（`seiko`＝80 年代風のレイヤー、`short`＝ショートカット、`long`＝カーテンバングのロング） |
| `real_body.py` | 肩幅（腕の骨・体・服をいっしょに寄せる） |

症状ごとの直し方・確かめ方・失敗例は、`docs/整形.md` にまとめてある。

よく変える設定：`trim`（前髪の長さ）、`fit`（髪の厚み）、`shoulder`（片側で寄せる量 m）、`face.brow`（眉の高さ）、`face.jaw`・`temple`（顔の横の細さ）、`bob.color`（髪の色）。

ニットの子は別の手順（`blender/girl-knit/README.md`）。もとの女の子（`character.vrm`）は改変が許可されていないので対象外。

水着の子は、`real_vrm.py` のあとに `python -I blender/common/fix_eye_weights.py <元.vrm> <出力.vrm>` を掛ける。顔の肌と唇が、目の骨と髪の揺れ骨に付いていて、目線や髪が動くと顔が崩れるため。
続けて `python -I blender/common/refine_face.py swim <元.vrm> <出力.vrm>`（目尻の筋と、唇の黒い跡を消す）、`slim_vrm.py`（容量を減らす）を掛ける。`refine_face.py` の元は控え `blender/girl-swim/export/girl-swim-before-corner.vrm`（`fix_eye_weights.py` まで済んだもの）。

ストリートの子は、`real_vrm.py` のあとに次の順で掛ける（Blender 付属の Python で動く）。

1. `python -I blender/girl-street/scripts/mouth_street.py <元.vrm> <出力.vrm>`：口の開き、口のまわりのしわ、歯、舌
2. `python -I blender/girl-street/scripts/hair_street.py <元.vrm> <出力.vrm>`：耳、頬、頭の丸み、髪、もみ上げ、生え際（主な設定は `SH`・`CHEEK`・`NARROW`・`SKULL`・`HAIRLINE`・`POLE`）
3. `python -I blender/girl-street/scripts/body_street.py <元.vrm> <出力.vrm> [頭身 [肩を寄せる量]]`：肩幅、頭の大きさ（既定は `7.5`・`.026`）
4. `python -I blender/girl-street/scripts/eye_street.py <元.vrm> <出力.vrm> [倍率 [まぶた [内へ寄せる量 [目尻を下げる角度 [頬の量]]]]]`：目の大きさ・開き・間隔・目尻の角度・頬（既定は `.95`・`.09`・`.0038`・`-3`・`0`。角度はマイナスで目尻が上がる）
5. `blender -b --factory-startup -P blender/girl-street/scripts/cute_street.py -- <元.vrm> <出力.vrm>`：かわいい系の顔立ち（口・鼻・眉・黒目・唇と頬の色・頬骨と頬の下・前髪の長さとカール。値は先頭の `C`）
6. `python -I blender/girl-street/scripts/form_street.py <元.vrm> <出力.vrm>`：目・鼻・口の形、あご、こめかみ、耳の位置、上下のまつ毛（値は先頭の `C`）
7. `slim_vrm.py`：容量を減らす

`street` だけの設定：`brow`（眉の位置・幅・色）、`specks=True`（口のまわりとあごの下に焼き付いた暗い点を消す）。`iron` の `None` は、そこを張り直さない指定。
## 水着の子の目元（`swim` の設定）

目のまわりの肌は、元の形だと縁がでこぼこで、目尻の外の面が畳み込まれていた（しわに見える）。`corner=True` のとき、`real_face.py` の `flat_corner` が下まぶたと目尻を張り直す。

| 設定 | 意味 |
| --- | --- |
| `corner=True` | 下まぶた・目尻の張り直し、目尻の角まで届くまつ毛、二重の線を細い帯（材質 `LidCrease`）で作る |
| `canthus=-.0022` | 目頭の切れ込みを寄せる量（m）。＋は鼻のほう、−は目のほう |
| `bend=(.040, .016)` | 顔の横を細くするときの、曲がり始めの位置とゆるやかさ。急だと目尻の外に縦の折れ線が出る |

- 下まぶたの縁の形は、`flat_corner` の中の `y1`・`z1` の表（目の中心からの mm）で決まる。
- 二重を画像に描くと、まばたきで画素が引きのばされて、ひきつれて見える。そのため帯にしてある。

## 白ワンピースの耳・髪・眉（`onepiece2` の設定）

| 設定 | 意味 |
| --- | --- |
| `ear=(.0070, 1.15)` | 耳の縁を外へ出す量（m）と、耳の凹凸の倍率。`shape_ear` が、頬から耳の付け根までを 1 枚の面に張り直してから耳を載せる（すじが出ない） |
| `bob.vol`・`bangvol`・`loft` | 横と後ろの厚み、前髪の厚み、毛束の浮き。小さいほど頭に沿う |
| `bob.bang=(.0108, .0060)` | 前髪の先の高さ（目の中心から m。中央、両脇） |
| `wisp_from` | 前髪の切れ目が始まる位置（1 が毛先） |
| `face.brow_in` | 眉頭の位置（顔の中心から m） |
| `face.brow_up=0` | うれしい・驚きで眉を動かさない（上がると前髪を突き抜ける） |

表情の一覧画像は `docs/expressions/`。作り方は `docs/整形.md` の 5.5。

## 怒り・悲しみの表情（`add_moods.py`）

完成した VRM に `angry`・`sad` の動きだけを足す。花柄ワンピース・水着・ストリートは `real_vrm.py` の最後に自動で入る。ニットは、書き出したあとに手で流す：

```
blender -b --factory-startup -P blender/common/add_moods.py -- knit <元.vrm> <出力.vrm>
```

- 強さは `MOODS`（まぶた・眉・口角）、子ごとの違いは `PER` で変える
- `overrideBlink` は `blend`：怒り・悲しみが強いほど、まばたきは小さくなる（重ねると、まぶたが閉じすぎて崩れる）
- 足す前のモデル：`blender/girl-<名前>/export/girl-<名前>-before-moods.vrm`

## 口を閉じる（`close_mouth.py`）

無表情のとき、唇のあいだが 0.5〜0.8mm 開いていて、奥の暗い所や歯が線になって見えた。ドレス・花柄ワンピース・白ワンピース・水着・ストリートに掛けてある（ブラウスとニットは、もともと閉じている）。
モデルを作り直したら、最後（軽くする前）に掛け直す。

```
python -I blender/common/close_mouth.py --check models/girl-swim.vrm      # すき間を測るだけ（まとめる前のモデルで）
python -I blender/common/close_mouth.py <元.vrm> <出力.vrm>
```

上下の唇の合わせ目を半分ずつ寄せる。話す・笑う・驚くの口は、寄せたぶんを足し戻すので、開き方は変わらない。
掛ける前のモデルは `blender/girl-<名前>/export/girl-<名前>-before-shut.vrm`（コミットに入らない）。

## スカートの揺れ（`skirt_sway.py`）と軽量化（2027-01-01）

形や表情を直すときは、軽くする前の控えに掛けてから、揺れ → まとめる → 間引く → 容量を減らす、の順でやり直す。`<控え>` などは `blender/girl-<名前>/export/` の中（コミットに入らない）。

```
python -I blender/common/skirt_sway.py <控え> sway.vrm <下の表の値>          # 揺れのある子だけ
blender -b --factory-startup -P blender/common/light_merge.py -- sway.vrm m.vrm
node blender/common/light_simplify.mjs m.vrm s.vrm <下の表の値>
python -I blender/common/slim_vrm.py s.vrm <出力.vrm>
```

| 子 | 控え | `skirt_sway.py` の値 | `light_simplify.mjs` の値 |
| --- | --- | --- | --- |
| ストリート | `girl-street-before-light.vrm` | 掛けない | `outfit=11000 parts=4500 face-normal=1.5 hair=30000` |
| 水着（先に `skirt_fit.py`） | `girl-swim-before-light.vrm` | `X_Skirt .92 .78 .28 - - legs` | `outfit=11000 face-normal=1.5 body=4500` |
| ドレス | `girl-dress-before-light.vrm` | `X_Skirt .98 .82 .28 X_Belt` | `outfit=4500 face=12000 face-normal=1.5` |
| 白ワンピース | `girl-onepiece2-seiko.vrm` | `X_Skirt 1.0 .80 .28 X_Belt X_Bow` | `outfit=6500 parts=2840 face=12000 face-normal=1.5 hair=25000` |

ニットは肌や髪の材質が細かく分かれていて、まとめると見た目が変わるので、`light_merge.py` の代わりに `light_unpack.py` を使う（`blender/girl-knit/README.md`）。

- `legs`：短いスカート用。左右の腿の骨の先に揺れる骨を足す。裾を 1 つの骨で動かす方式だと、座ったとき布が腿に沈むため。座り姿は元のまま。
- ストリートとブラウスは、服が脚に密着していて、揺らすと腿にめり込むので掛けない。ニットは元から揺れる骨が 6 本ある。
- 揺れる骨の名前は `hemSway_*`。`src/character.js` がこの名前で布と見分ける。
- 水着は、`skirt_sway.py` の前に `python -I blender/common/skirt_fit.py <控え> fit.vrm X_Skirt X_Shorts,X_Top .15 X_Top X_Body` を掛ける。スカートを下の服と一緒に曲げ、上着に隠れる布と肌を内側へしまう。掛けないと、座ったとき下の服がスカートを突き抜ける。
- ブラウスは、`light_merge.py` の前に `tuck_under.py` を掛ける（`blender/girl-blouse/README.md`）。スカートの下の服を 8mm しまう。
- `X_Belt` を付けると、ベルトの下に隠れるスカートの上端がベルトと一緒に動く。付けないと、座ったときベルトの縁がギザギザに見える。
- `skin-border=1`（`light_simplify.mjs`）：服の下で切ってある肌の切り口を動かさない。襟の近くで切ってある子は、付けないと襟の上に欠けが見える。

## 水着の子の口・笑顔・髪（`mouth_swim.py`・`hair_swim.py`、2027-01-02）

まとめ終わった VRM に掛ける後処理。2 回かけず、いつも控え `blender/girl-swim/export/girl-swim-before-mouth.vrm` から作り直す。

```
python -I blender/girl-swim/scripts/mouth_swim.py blender/girl-swim/export/girl-swim-before-mouth.vrm <途中.vrm> blender/girl-swim/outfit-mouth.jpg
blender -b --factory-startup -P blender/girl-swim/scripts/hair_swim.py -- <途中.vrm> models/girl-swim.vrm
```

- 口：上の歯を表情ごとに上唇の下からのぞかせ、舌を足し、上唇のふちの段（白い線に見えた）をならす。`outfit-mouth.jpg` は、服の絵に舌の色の升を足したもの
- 笑顔は 2 つ：`grin`（歯を見せる。「にっこり」「大よろこび」など）と、`happy`（口を閉じて口角だけ上げる。「うれしい」）。`src/character.js` は、`grin` を持たない子では `happy` にまとめる
- 髪：細い筋の絵に替え、毛束を 480 本足す
