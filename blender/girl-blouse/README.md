# ブラウスコーデ

白いレース柄のハイネックのノースリーブ（裏地付きで透けない）、グレーのサテンのラップ風ミニ、薄手の黒いストッキング、低い位置のおだんごと後れ毛。
土台はドレスコーデ（`blender/girl-dress/`）。特定の人には似せていない。

## 作り直し方

1. Blender 5.3（VRM アドオン入り）で `girl-blouse.blend` を開く。
2. Python コンソールで流す。元の形から作り直すので、何度流してもよい。`blender/girl-dress/scripts/` の `make_dress.py` と `make_head.py` の道具を借りるので、消さない（読み込む場所は `make_blouse.py` の `DS`）。
   ```python
   p = bpy.path.abspath("//scripts/make_blouse.py"); exec(compile(open(p, encoding="utf-8").read(), p, "exec"), {"__name__": "x"})
   ```
3. VRM を `export/girl-blouse.vrm` に書き出す。
4. 軽くして `models/` へ置く（約 41MB → 25MB）。数字は順に、骨格の 5 つの値（肩幅・なで肩・腕・ウエスト・脚）、頭身、表情のしわの濃さ。
   ```
   python -I blender/girl-dress/scripts/pack_vrm.py blender/girl-blouse/export/girl-blouse.vrm models/girl-blouse.vrm "Girl (blouse)" .014 .007 .15 .09 .08 7.5 .4
   ```

## よく変える所（`make_blouse.py`）

| 変えたいこと | 場所 |
| --- | --- |
| レースの柄・色 | `lace()` |
| スカートの折り重なり | `wrap_skirt()` の `(.930, .30, .0042)` の並び（高さ、傾き、段の深さ） |
| ストッキングの濃さ | `stockings()` の色の 2 組（1 つ目が全体、2 つ目がすねと腿の前に足す明るさ） |
| 生えぎわ | 額から耳の後ろまでは `LINE`、うなじは `updo()` の 1b の `z0` |
| 耳を避ける範囲 | `EAR` |
| 前髪 | `updo()` の `A0`（顔の側の毛が通る点）と `A1`（後ろの側）。本数は `range(92)` |
| 髪の色 | `HAIR` |
| 黒目の大きさ | 終わりの `HEAD['iris'](.90, …)` の 1 つ目 |
| 横顔（鼻先・唇・あご先） | `profile()` |
| 鼻筋・鼻先・小鼻・下唇の形 | `nose_mouth()` |
| 鼻の穴の影 | `nostrils()`（`r` が大きさ） |
| 唇の色のぼかし（内側・外側・ふち） | `lip_tint()` の `inner`・`outer`・`edge` |
| 分け目の地肌の筋 | `updo()` の 3b)（`X_HairPart`） |
| 目尻の外を通って頬へ落ちる後れ毛 | `updo()` の `fall(...)`（顔の側・まん中・耳の側の 3 か所） |
| 首の細さ | `slim_neck()` の `back`・`side` |
| しわをならす範囲 | `smooth_skin()` |

素足に戻すときは、`X_Body` の脚の面の材質を `X_Skin` に戻し、属性 `legU`・`legV` に控えた値を UV に書き戻して、`X_StockingToe` を消す。

## ゲーム側の決まり

ファイル名の `girl-blouse` で見分けて、寝姿と猫背の直しをドレスコーデと同じにする（`src/character.js`）。

## 残っている課題

容量が約 25MB で、検査の目安（15MB）を超えている。三角形の数も目安（5 万）を超えている。