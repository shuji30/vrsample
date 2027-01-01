# ドレスコーデ（6 人目の女の子）

深い紫のカシュクールのミニドレス、レースの袖、波打つダークブラウンのロング、紫の花の髪飾り、金のネックレス。
土台は、軽くする前の黒い花柄の子（`blender/girl-onepiece/export/girl-onepiece-before-light.vrm`。いまの `models/girl-onepiece.vrm` は部品をまとめてあるので、土台には使えない）。特定の人には似せていない。

## 作り直し方

1. Blender 5.3（VRM アドオン入り）で `girl-dress.blend` を開く。
2. Python コンソールで、服 → 頭の順に流す。どちらも元の形から作り直すので、何度流してもよい。
   ```python
   for f in ("make_dress.py", "make_head.py"):
       p = bpy.path.abspath("//scripts/" + f); exec(compile(open(p, encoding="utf-8").read(), p, "exec"), {"__name__": "x"})
   ```
3. VRM を `export/girl-dress.vrm` に書き出す。
4. 小鼻の横と目頭の下の段をならし、舌と口の内張りを足し、軽くして頭を 7.5 頭身にし、スカートを前後の 2 本の骨へ付け替え、胸元の髪を頭につながる毛束の骨（`hairLock_*`）へ付け替えて `models/` へ置く。数字は順に、骨格の 5 つの値と頭身。
   ```
   python -I blender/girl-dress/scripts/smooth_face.py blender/girl-dress/export/girl-dress.vrm smooth.vrm
   python -I blender/common/add_tongue.py smooth.vrm tongue.vrm
   python -I blender/girl-dress/scripts/pack_vrm.py tongue.vrm packed.vrm "Girl (dress)" .012 .007 .10 .07 .06 7.5
   python -I blender/girl-dress/scripts/skirt_bones.py packed.vrm blender/girl-dress/export/girl-dress-before-hairsway.vrm
   python -I blender/common/hair_sway.py blender/girl-dress/export/girl-dress-before-hairsway.vrm hairsway.vrm X_Hair X_Body,X_Dress,X_Bodice,X_Wrap 1.44 1.13
   python -I blender/common/close_mouth.py hairsway.vrm blender/girl-dress/export/girl-dress-before-light.vrm      # 無表情のとき、唇のあいだが 0.7mm 開いていたのを閉じる
   ```
5. 素材をまとめ、三角形を減らして `models/` へ置く（19MB → 10.4MB、三角形 18.4 万 → 7.2 万、素材 21 → 6）。レースの袖は、透ける見た目を保つため、まとめずに残す。
   ```
   python -I blender/common/skirt_sway.py blender/girl-dress/export/girl-dress-before-light.vrm sway.vrm X_Skirt .98 .82 .28 X_Belt
   blender -b --factory-startup -P blender/common/light_merge.py -- sway.vrm merged.vrm
   node blender/common/light_simplify.mjs merged.vrm simp.vrm outfit=4500 face=12000 face-normal=1.5      # face-normal が小さいと、目頭と鼻の横の陰影が乱れる
   python -I blender/common/slim_vrm.py simp.vrm models/girl-dress.vrm
   ```

`models/girl-dress.vrm` は軽くした後の物なので、直接は直さない。直すときは控え（`export/girl-dress-before-light.vrm`。`export/` はコミットに入らない）に掛けてから、手順 5 をやり直す。

髪は服の面に沿わせて置くので、服を変えたら頭も流し直す。

## よく変える所

| 変えたいこと | 場所 |
| --- | --- |
| スカートの丈 | `make_dress.py` の `MINI`（すその高さ m。ひざは .498）。下の短いパンツは `SHORTS` |
| ドレス・レースの色 | `colors()` の `X_Satin`、`lace_image()` |
| V ネックの位置 | `VZ`（下の端の高さ）、`VS`（肩への傾き） |
| 髪の波・長さ・色 | `make_head.py` の `hair()`。色は `tint` の数字 |
| 目のつり上がり | `make_head.py` の先頭の `ANG`（回す角度）、`INNER`（目頭を上げる量）、`FLICK`（目尻）、`LOW`（下まぶた）。`ANG` を先に決める |
| 小鼻の横・目頭の下のなめらかさ | `smooth_face.py` の `SPOT`・`SIZE`（ならす範囲）、`ITER`（強さ） |
| 眉の太さ・弧 | `shape()`、色は `eyeline()` の終わり |
| 鼻・唇の形 | `mouth()`。口紅の色は `makeup()` |
| 骨格（肩幅・なで肩・腕・ウエスト・脚の細さ） | `pack_vrm.py` の `SHOULDER`・`DROP`・`ARM`・`WAIST`・`LEG`。Blender は要らず、4 の手順だけ流し直す |
| 歩くときのスカート | `skirt_bones.py` の `TOP`・`BOTTOM`・`OWN`。骨を回すのは `src/character.js` の `followHem()` |
| スカートの裾の揺れ | `blender/common/skirt_sway.py`（値は `blender/common/README-real.md`。足す前の控えは `export/girl-dress-before-skirtsway.vrm`） |
| 座る・馬に乗るときの裾 | `src/character.js` の `HEM_DROP`（下ろす量）、`HEM_SLIDE`（膝のほうへ送る量） |
| 胸元の髪の揺れ | `blender/common/hair_sway.py` の `STIFF`・`DRAG`・`GRAV`（長い髪の値は `if LONG:` の中）。胸の骨に付けると、顔を回しても髪が服に貼りつく |
| 頭の大きさ | `pack_vrm.py` に渡す最後の数字（頭身） |
| 泣きぼくろ（右目の下） | `mole()` の `x`（正が本人の左）、`z`、`dia`（直径 m） |

## ゲーム側の決まり

- 寝姿は、膝をそろえて重ねる（`src/character.js` の `NAP_KNEES_TOGETHER`）。ファイル名の `girl-dress` で見分ける。
- 猫背の直しは、土台と同じ強さ（`postureStrength` が 1）。

## 残っている課題

三角形は 7.2 万・素材は 6 で、目安（5 万・5）を少し超えている。これより減らすと髪と顔が崩れるので、手前で止めた。軽くした後の見え方は、VR では未確認。