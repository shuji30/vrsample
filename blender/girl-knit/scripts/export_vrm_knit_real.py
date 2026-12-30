# 実写寄りのニットの子を VRM で書き出す。girl-knit-real.blend を開いて流す。出力は export/real/vrm/girl-knit-real.vrm。
#   export_vrm_knit.py をもとに、毛束を髪へまとめ、色・法線・粗さの画像（real_maps_knit.py が作る）に差し替える。
#   書き出しは骨や形を一時的に変えるので、流したあと .blend は保存しない（ヘッドレスで流すと安全）。
import bpy
assert "girl-knit-real" in bpy.data.filepath
S = "C:\\Users\\shuji\\vrsample\\blender\\girl-knit\\"
src = open(S+"scripts\\export_vrm_knit.py", encoding="utf-8").read()
def swap(a, b):
    global src
    assert src.count(a) == 1, ("元のスクリプトが変わった", a); src = src.replace(a, b)
swap('girl-knit\\\\export\\\\"; os.makedirs', 'girl-knit\\\\export\\\\real\\\\vrm\\\\"; os.makedirs')
swap('"NAME", "girl-knit")', '"NAME", "girl-knit-real")')
swap('if LIGHT:\n    _wear', 'if "Girl_HairStrands" in others: others["Girl_Hair"] = join([others["Girl_Hair"], others.pop("Girl_HairStrands")], "X_Hair")\nif LIGHT:\n    _wear')
swap('# ── 3) VRM の設定 ──', '''REAL = "C:\\\\Users\\\\shuji\\\\vrsample\\\\blender\\\\girl-knit\\\\export\\\\real\\\\"
def real_tex(mn, color, normal, rough, strength):
    nt = bpy.data.materials[mn].node_tree; b = next(x for x in nt.nodes if x.type == "BSDF_PRINCIPLED"); t = next(x for x in nt.nodes if x.type == "TEX_IMAGE")
    im = bpy.data.images.load(REAL+color); im.alpha_mode = 'CHANNEL_PACKED'; t.image = im
    def data(f):
        x = nt.nodes.new("ShaderNodeTexImage"); x.image = bpy.data.images.load(REAL+f); x.image.colorspace_settings.name = 'Non-Color'; return x
    s = nt.nodes.new("ShaderNodeSeparateColor"); nt.links.new(data(rough).outputs["Color"], s.inputs[0]); nt.links.new(s.outputs[1], b.inputs["Roughness"])
    if normal:
        n = nt.nodes.new("ShaderNodeNormalMap"); n.inputs["Strength"].default_value = strength
        nt.links.new(data(normal).outputs["Color"], n.inputs["Color"]); nt.links.new(n.outputs[0], b.inputs["Normal"])
real_tex("X_Skin", "skin.png", "skin_n.png", "skin_r.png", 0.8)
real_tex("X_EyeLash_M", "a_eyelash.png", None, "a_eyelash_r.png", 1)
real_tex("X_HairBrows_M", "a_hair.png", "a_hair_n.png", "a_hair_r.png", 1)

# ── 3) VRM の設定 ──''')
swap('image("bake_skin", 2048)', 'image("bake_skin", 64)')            # 肌はあとで差し替えるので、ここでは小さく焼いて時間を省く
# 名前は「Girl (knit)」のまま（ゲームの標準モデルとして使う）
# スカート：揺れ骨が腰の子だと、座って腿を上げても布の 3 割が立ち姿の位置へ引き戻され、腿が突き抜けた。揺れ骨を左右の腿の子にし、
#   布も腿の付け根のすぐ下から腿に付ける
swap('par = arm.edit_bones["hips"]\n', 'par = arm.edit_bones["leftUpperLeg" if nm.endswith("_L") else "rightUpperLeg"]\n')
swap('L = 0.96*_ss(t); u', 'L = 0.98*_ss((0.965-p.z)/0.19); u')
swap('(g_legs,), 1.2, 0.05', '(g_legs,), 2.6, 0.05')            # 歩くとき布が脚に遅れて、脚が出るのを防ぐ
exec(compile(src, "export_vrm_knit.py (real)", "exec"), {"__name__": "__main__"})
