# 女の子の実写寄り仕上げ（ワンピース・ワンピース 2・水着・ストリート）

書き出し済みの VRM を直接読み、肌・目・髪・顔・肩幅を直して書き出す。`.blend` は使わない（変えない）。

```
blender -b --factory-startup -P blender/common/real_vrm.py -- onepiece     # onepiece2 / swim / street も同じ
```

- 元：`blender/girl-<名前>/export/girl-<名前>-before-real.vrm`（仕上げ前の控え。git に入らないので消さない。水着の控えは、ワンピース 2 人の顔の手本にも使う）
- 出力：`blender/girl-<名前>/export/real/girl-<名前>-real.vrm`。確かめてから `models/girl-<名前>.vrm` に写す
- 元に戻す：控えを `models/girl-<名前>.vrm` に写す
- 注意：Blender から書き出し直した VRM に仕上げをかけるときは、控えも新しいものに替える

| ファイル | 役目 |
| --- | --- |
| `real_vrm.py` | 本体。子ごとの設定（`CFG`）、肌・目・髪の画像、髪の土台、書き出し |
| `real_face.py` | 顔の形、しわ取り、耳、眉、まつ毛、二重、まばたき、後頭部、髪の厚み |
| `real_hair.py` | 髪の毛束（`seiko`＝80 年代風のレイヤー、`short`＝ショートカット、`long`＝カーテンバングのロング） |
| `real_body.py` | 肩幅（腕の骨・体・服をいっしょに寄せる） |

症状ごとの直し方・確かめ方・失敗例は、プロジェクト直下の `整形.md` にまとめてある。

よく変える設定：`trim`（前髪の長さ）、`fit`（髪の厚み）、`shoulder`（片側で寄せる量 m）、`face.brow`（眉の高さ）、`face.jaw`・`temple`（顔の横の細さ）、`bob.color`（髪の色）。

ニットの子は別の手順（`blender/girl-knit/README.md`）。もとの女の子（`character.vrm`）は改変が許可されていないので対象外。

## 水着の子の目元（`swim` の設定）

目のまわりの肌は、元の形だと縁がでこぼこで、目尻の外の面が畳み込まれていた（しわに見える）。`corner=True` のとき、`real_face.py` の `flat_corner` が下まぶたと目尻を張り直す。

| 設定 | 意味 |
| --- | --- |
| `corner=True` | 下まぶた・目尻の張り直し、目尻の角まで届くまつ毛、二重の線を細い帯（材質 `LidCrease`）で作る |
| `canthus=-.0022` | 目頭の切れ込みを寄せる量（m）。＋は鼻のほう、−は目のほう |
| `bend=(.040, .016)` | 顔の横を細くするときの、曲がり始めの位置とゆるやかさ。急だと目尻の外に縦の折れ線が出る |

- 下まぶたの縁の形は、`flat_corner` の中の `y1`・`z1` の表（目の中心からの mm）で決まる。
- 二重を画像に描くと、まばたきで画素が引きのばされて、ひきつれて見える。そのため帯にしてある。

## ワンピース 2（白）の耳・髪・眉（`onepiece2` の設定）

| 設定 | 意味 |
| --- | --- |
| `ear=(.0070, 1.15)` | 耳の縁を外へ出す量（m）と、耳の凹凸の倍率。`shape_ear` が、頬から耳の付け根までを 1 枚の面に張り直してから耳を載せる（すじが出ない） |
| `bob.vol`・`bangvol`・`loft` | 横と後ろの厚み、前髪の厚み、毛束の浮き。小さいほど頭に沿う |
| `bob.bang=(.0108, .0060)` | 前髪の先の高さ（目の中心から m。中央、両脇） |
| `wisp_from` | 前髪の切れ目が始まる位置（1 が毛先） |
| `face.brow_in` | 眉頭の位置（顔の中心から m） |
| `face.brow_up=0` | うれしい・驚きで眉を動かさない（上がると前髪を突き抜ける） |

表情の一覧画像は `docs/expressions/`。

## 怒り・悲しみの表情（`add_moods.py`）

完成した VRM に `angry`・`sad` の動きだけを足す。ワンピース・水着・ストリートは `real_vrm.py` の最後に自動で入る。ニットは、書き出したあとに手で流す：

```
blender -b --factory-startup -P blender/common/add_moods.py -- knit <元.vrm> <出力.vrm>
```

- 強さは `MOODS`（まぶた・眉・口角）、子ごとの違いは `PER` で変える
- `overrideBlink` は `blend`：怒り・悲しみが強いほど、まばたきは小さくなる（重ねると、まぶたが閉じすぎて崩れる）
- 足す前のモデル：`blender/girl-<名前>/export/girl-<名前>-before-moods.vrm`
