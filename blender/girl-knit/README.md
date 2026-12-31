# 3 人目の女の子・ニットコーデ（Blender）

**没（2026-12-31）。ゲームには入っていない。** 最後に使っていたモデルは `export/real/girl-knit-real.vrm`、確認用の画像は `docs/`。
このフォルダは消さない：`blender/common/refine_face.py`（水着の子の直しでも使う）が `scripts/reshape_face_knit.py` を読む。
以下は当時の記録。

`models/girl-knit.vrm` の元データは `girl-knit-real.blend`（下の「実写寄りのモデル」）です。`girl-knit.blend` は、その前のモデルの元データです。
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
、`blender/common/add_moods.py`（怒り・悲しみ）、`blender/common/slim_back_vrm.py`（後頭部を約 2cm 薄くする。割合 `.24`）の順に掛けたものが、いまの `models/girl-knit.vrm` です。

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

上のモデルに、次の 4 つを順に掛けたものが、いまの `models/girl-knit.vrm`（約 13MB）です。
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
- 三角形は約 9.3 万、材質は 8 つ（目安は 5 万・5 つ）。減らすときは `hair_long_knit.py` の `N_SIDE`・`N_BACK` を下げる。

## Blender で見ながら直す

`blender.exe --python blender/common/watch_vrm.py -- models/girl-knit.vrm` で開くと、モデルが新しくなるたびに自動で読み直す（見る向きはそのまま）。読み込んだ物を画面で直しても、次の読み直しで消える。
