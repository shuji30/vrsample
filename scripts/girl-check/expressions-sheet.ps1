# 表情の一覧画像を作る。先に expressions.cjs で <画像の場所>\<モデル名>-<表情>.jpg を撮っておく
# 使い方: powershell -File scripts\girl-check\expressions-sheet.ps1 <画像の場所> [出力先]
param([Parameter(Mandatory)][string]$src, [string]$out = "$PSScriptRoot\..\..\docs\expressions")
Add-Type -AssemblyName System.Drawing
$out = (Resolve-Path $out).Path
$girls = @(
  @('girl-knit','knit','ニット'), @('girl-onepiece','onepiece','ワンピース（黒い花柄）'), @('girl-onepiece2','onepiece2','ワンピース2（白）'), @('girl-swim','swim','水着'),
  @('girl-street','street','ストリート'), @('girl-dress','dress','ドレス（深い紫）'), @('girl-blouse','blouse','ブラウスコーデ'), @('character','classic','もとの女の子'))
$faces = @(@('neutral','無表情'),@('happy','うれしい'),@('angry','怒り'),@('sad','悲しい'),@('relaxed','くつろぎ'),@('surprised','驚き'),@('blink','両目を閉じる'),@('blinkLeft','左目を閉じる'),@('blinkRight','右目を閉じる'),
  @('aa','口「あ」'),@('ih','口「い」'),@('ou','口「う」'),@('ee','口「え」'),@('oh','口「お」'),@('lookUp','上を見る'),@('lookDown','下を見る'),@('lookLeft','左を見る'),@('lookRight','右を見る'))
$mid = New-Object Drawing.StringFormat; $mid.Alignment = 'Center'; $mid.LineAlignment = 'Center'
function New-Sheet($w, $h) { $b = New-Object Drawing.Bitmap $w, $h; $g = [Drawing.Graphics]::FromImage($b); $g.Clear([Drawing.Color]::White); $g.InterpolationMode = 'HighQualityBicubic'; $g.TextRenderingHint = 'AntiAlias'; $b; $g }
function Add-Shot($g, $girl, $face, $x, $y, $size) { $i = [Drawing.Image]::FromFile("$src\$girl-$face.jpg"); $g.DrawImage($i, $x, $y, $size, $size); $i.Dispose() }
$f = New-Object Drawing.Font 'Meiryo UI', 18; $title = New-Object Drawing.Font 'Meiryo UI', 25, ([Drawing.FontStyle]::Bold); $small = New-Object Drawing.Font 'Meiryo UI', 11
$black = [Drawing.Brushes]::Black
foreach ($p in $girls) {
  $b, $g = New-Sheet 2400 1404; $g.DrawString("$($p[2])　表情一覧", $title, $black, 14, 12)
  for ($i = 0; $i -lt 18; $i++) { $x = 400 * ($i % 6); $y = 72 + 444 * [Math]::Floor($i / 6); Add-Shot $g $p[0] $faces[$i][0] ($x + 2) $y 396
    $g.DrawString("$($faces[$i][1])（$($faces[$i][0])）", $f, $black, (New-Object Drawing.RectangleF $x, ($y + 397), 400, 42), $mid) }
  $b.Save("$out\expressions-$($p[1]).png", [Drawing.Imaging.ImageFormat]::Png); $g.Dispose(); $b.Dispose()
}
$n = $girls.Count; $b, $g = New-Sheet (150 + 200 * $n) (40 + 200 * 18)
for ($j = 0; $j -lt $n; $j++) { $g.DrawString($girls[$j][2], $small, $black, (New-Object Drawing.RectangleF (150 + 200 * $j), 0, 200, 40), $mid)
  for ($i = 0; $i -lt 18; $i++) { Add-Shot $g $girls[$j][0] $faces[$i][0] (151 + 200 * $j) (40 + 200 * $i) 198 } }
for ($i = 0; $i -lt 18; $i++) { $g.DrawString("$($faces[$i][1])`n$($faces[$i][0])", $small, $black, (New-Object Drawing.RectangleF 0, (40 + 200 * $i), 150, 200), $mid) }
$b.Save("$out\expressions-all.png", [Drawing.Imaging.ImageFormat]::Png); $g.Dispose(); $b.Dispose()