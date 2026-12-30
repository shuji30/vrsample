# ドレスコーデ（6 人目の女の子）

深い紫のカシュクールのミニドレス、レースの袖、波打つダークブラウンのロング、紫の花の髪飾り、金のネックレス。
土台は完成済みの `models/girl-onepiece.vrm`（黒い花柄の子）。特定の人には似せていない。

## 作り直し方

1. Blender 5.3（VRM アドオン入り）で `girl-dress.blend` を開く。
2. Python コンソールで、服 → 頭の順に流す。どちらも元の形から作り直すので、何度流してもよい。
   ```python
   for f in ("make_dress.py", "make_head.py"):
       p = bpy.path.abspath("//scripts/" + f); exec(compile(open(p, encoding="utf-8").read(), p, "exec"), {"__name__": "x"})
   ```
3. VRM を `export/girl-dress.vrm` に書き出す。
4. 軽くして `models/` へ置く（表情で動かない点を省く。約 35MB → 19MB。見た目は変わらない）。
   ```
   python -I blender/girl-dress/scripts/pack_vrm.py blender/girl-dress/export/girl-dress.vrm models/girl-dress.vrm
   ```

髪は服の面に沿わせて置くので、服を変えたら頭も流し直す。

## よく変える所

| 変えたいこと | 場所 |
| --- | --- |
| スカートの丈 | `make_dress.py` の `MINI`（すその高さ m。ひざは .498）。下の短いパンツは `SHORTS` |
| ドレス・レースの色 | `colors()` の `X_Satin`、`lace_image()` |
| V ネックの位置 | `VZ`（下の端の高さ）、`VS`（肩への傾き） |
| 髪の波・長さ・色 | `make_head.py` の `hair()`。色は `tint` の数字 |
| 目のつり上がり | `make_head.py` の先頭の `ANG`（回す角度）、`FLICK`（目尻）、`LOW`（下まぶた） |
| 眉の太さ・弧 | `shape()`、色は `eyeline()` の終わり |
| 鼻・唇の形 | `mouth()`。口紅の色は `makeup()` |
| 骨格（肩幅・なで肩・腕・ウエスト・脚の細さ） | `pack_vrm.py` の `SHOULDER`・`DROP`・`ARM`・`WAIST`・`LEG`。Blender は要らず、4 の手順だけ流し直す |
| ほくろ | `mole()` の `x`（正が本人の左）、`z`、`dia`（直径 m） |

## ゲーム側の決まり

- 寝姿は、膝をそろえて重ねる（`src/character.js` の `NAP_KNEES_TOGETHER`）。ファイル名の `girl-dress` で見分ける。
- 猫背の直しは、土台と同じ強さ（`postureStrength` が 1）。

## 残っている課題

三角形が約 18.3 万、18.6MB で、検査の目安（5 万・15MB）を超えている。髪の揺れ物は 1 本だけ。