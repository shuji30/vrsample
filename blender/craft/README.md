# 乗り物と遊具のモデル（GLB）の作り方

`src/craftmodel.js` が読む GLB を、Blender 5.3 をバックグラウンドで動かして作ります（開いている Blender には触りません）。
どれも架空のもので、実在の会社の形・名前・マークは使っていません。配布データも画像も使わず、形と材質だけで組み立てます。

```
blender -b --factory-startup --python blender/craft/build_jetski.py   -- models/jetski.glb
blender -b --factory-startup --python blender/craft/build_cessna.py   -- models/cessna.glb
blender -b --factory-startup --python blender/craft/build_bike.py     -- models/bike.glb
blender -b --factory-startup --python blender/craft/build_kart.py     -- models/kart.glb
blender -b --factory-startup --python blender/craft/build_ferris.py   -- models/ferris.glb
blender -b --factory-startup --python blender/craft/build_carousel.py -- models/carousel.glb
blender -b --factory-startup --python blender/craft/build_seesaw.py   -- models/seesaw.glb
blender -b --factory-startup --python blender/craft/build_coaster.py  -- models/coaster.glb
blender -b --factory-startup --python blender/craft/build_cruiser.py  -- models/cruiser.glb
```

うしろに 2 つめのファイル名（.blend）を足すと、確かめる用の Blender ファイルも書き出します。

- `craftkit.py`：共通の道具。車の道具（`blender/cars/carkit.py`）に足す分
- `build_carousel.py` は、木馬の体つきに `models/horse.glb`（自作の馬）を使う
- 座標はゲームと同じ（+X 左・+Y 上・+Z 前、m）。座る所・握る所・車輪の中心など、ゲームと合わせる寸法は、各ファイルの先頭に書いてある
- 動く部品は別の名前（`Wheel_F`・`Steer`・`Beam`・`Gondola` など）で、原点が動く中心
- GLB が読めないときは、`src/` の各ファイルがコードで組む簡単な模型のまま遊べる
- 観覧車のゴンドラと木馬は、同じ形を並べてまとめて描く（`craftmodel.js` の `instances`）。ジェットコースターの 2 両目からと安全バーも同じ
- `coaster.glb` は車両（`Body` が先頭、`CarR` が 2 両目から）・安全バー（`Bar`）・駅（`Station`）。線路と支柱は、コースに沿って `src/coaster.js` が組む
