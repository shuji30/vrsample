# 車のモデル（GLB）の作り方

`src/carmodel.js`・`src/kart.js` が読む車の GLB を、Blender 5.3 をバックグラウンドで動かして作ります（開いている Blender には触りません）。

```
# サーキットの GT3 風レースカー（架空の車。元データは要らない）
blender -b --factory-startup --python blender/cars/build_gt3.py -- models/gt3.glb

# ガレージの赤いカブリオレ（架空の車。元データは要らない）
blender -b --factory-startup --python blender/cars/build_cabriolet.py -- models/cabriolet.glb

# カート（"Modular Go-kart" by Jungle Jim、CC BY 4.0。最後の数字はポリゴンを減らす割合）
blender -b --factory-startup --python blender/cars/build_kart.py -- models/modular_go-kart.glb models/kart.glb 0.25
```

GT3 風レースカーとカブリオレは、実在の車の形・名前・マークを使わず、配布データも画像も使っていません。形と材質だけで、1 台 3MB ほど・約 10 万面です。
うしろに 2 つめのファイル名（.blend）を足すと、確かめる用の Blender ファイルも書き出します。

- `carkit.py`：2 台で使う道具（なめらかな面・管・くり抜き・鏡・暗がりの焼き込み・書き出し）
- 車体は、前後に並べた断面をつないだ 1 枚のなめらかな面。タイヤハウス・窓・空気口は、そこからくり抜く。塗装の陰影は
  くり抜く前の面から写すので、切り口のまわりが凸凹に光らない
- 部品は Body・Wheel_LF/RF/LR/RR（原点が車輪の中心）・Caliper_*・Steer（原点が輪の中心。extras の `axis` が回る軸）
- ゲームが名前で見る材質：`Paint`（塗装。GT3 は青・ピンクに塗る）、`CabHead`・`CabTail`（夜・ブレーキで光る）、`Mirror`（ルームミラー）
- 運転席の目は (0.38, 1.12, -0.35)。メーター・地図・鏡の位置は `src/carmodel.js` の `CAR_MODELS`
