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
4. 画像を縮めて、軽くする前のモデル（控え）を作る（約 41MB → 25MB）。数字は順に、骨格の 5 つの値（肩幅・なで肩・腕・ウエスト・脚）、頭身、表情のしわの濃さ。
   ```
   python -I blender/girl-dress/scripts/pack_vrm.py blender/girl-blouse/export/girl-blouse.vrm blender/girl-blouse/export/girl-blouse-before-light.vrm "Girl (blouse)" .014 .007 .15 .09 .08 7.5 .4
   ```
5. 素材をまとめ、三角形を減らす（約 25MB → 7.4MB、三角形 30.2 万 → 6.6 万、素材 18 → 5）。`merged.vrm`・`simp.vrm`・`slim.vrm` は途中の物なので、どこに置いてもよい。
   ```
   python -I blender/common/tuck_under.py blender/girl-blouse/export/girl-blouse-before-light.vrm tuck.vrm X_Skirt X_Shorts,X_Inner .008 .84      # 座ったとき、下の服がスカートの表に斑に出るのを防ぐ
   blender -b --factory-startup -P blender/common/light_merge.py -- tuck.vrm merged.vrm
   node blender/common/light_simplify.mjs merged.vrm simp.vrm outfit=3200 body=3500 root=2500
   python -I blender/common/slim_vrm.py simp.vrm slim.vrm
   ```
6. 首を 3cm 短くして `models/` へ置く。数字は、首の付け根と頭の骨を下げる長さ（mm）。背も同じだけ低くなる。短くする前の控えは `export/girl-blouse-before-neck.vrm`。
   ```
   python -I blender/common/shorten_neck.py slim.vrm models/girl-blouse.vrm 14 16
   ```

`models/girl-blouse.vrm` は軽くした後の物なので、直接は直さない。直すときは控え（`export/girl-blouse-before-light.vrm`。`export/` はコミットに入らない）に掛けてから、手順 5 と 6 をやり直す。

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

三角形は 6.6 万で、目安（5 万）を少し超えている。これより減らすと髪と顔が崩れるので、手前で止めた。揺れ物とその当たり判定の数も目安を超えている。軽くした後の見え方は、VR では未確認。