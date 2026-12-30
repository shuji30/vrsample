# 5 人目（ワンピース 2）を MPFB で一から作り直す（その 1：新しい人 MP_Girl を作る。Blender の中で exec する。何度流してもよい）。
#   2026-11-28：今の Girl_Body は MakeHuman の体に手直しのキー（custom-*）を 160 個以上重ねていて、顔だけ MPFB に入れ替えると
#   頭の大きさのキーとかみ合わず崩れた。体ごと MPFB の設定（年齢・性別・人種・身長など＝マクロ）と部品のスライダー（ターゲット）だけで作る。
#   写実寄りの 10 代の女の子。顔立ちは参考の写真の雰囲気に寄せる（特定の人に似せるのではない）。
#   材質・UV・頂点の属性（メイク）は Girl_Body と同じ作りのメッシュなので、頂点・面の番号でそのまま写す（目・肌・唇）。
#   顔を決めてから、服・髪・骨組み・表情を合わせ直す（その 2 以降）
import bpy
import numpy as np
from bl_ext.user_default.mpfb.services.humanservice import HumanService
from bl_ext.user_default.mpfb.services.targetservice import TargetService

MACRO = globals().get("MACRO", {"gender": 0.0, "age": 0.32, "muscle": 0.42, "weight": 0.42, "proportions": 0.7, "height": 0.62,
                                "cupsize": 0.6, "firmness": 0.6, "race": {"asian": 0.85, "caucasian": 0.15, "african": 0.0}})
TARGETS = globals().get("TARGETS", {
    # 輪郭：卵形、あごは小さく少し前へ、えらを張らせない、ほおはふっくら
    "head-oval": 0.35, "chin-width-decr": 0.3, "chin-prominent-incr": 0.2, "chin-bones-decr": 0.3, "cheek-bones-decr": 0.2, "cheek-volume-incr": 0.2,
    # 目：自然なアーモンド形を少し大きく、二重のふち
    "eye-scale-incr": 0.3, "eye-height2-incr": 0.2, "eye-corner2-up": 0.1,
    # 鼻：小さく、鼻すじは細め、鼻先は丸く少し上向き、小鼻は小さめ
    "nose-scale-horiz-decr": 0.25, "nose-width1-decr": 0.2, "nose-point-width-decr": 0.2, "nose-point-up": 0.2, "nose-nostrils-width-decr": 0.2, "nose-hump-decr": 0.3,
    # 口：少し小さく、下唇をふっくら、上唇の山を少し
    "mouth-scale-horiz-decr": 0.1, "mouth-lowerlip-volume-incr": 0.3, "mouth-upperlip-volume-incr": 0.1, "mouth-cupidsbow-incr": 0.3,
})
OBJ = "MP_Girl"; X = -1.0
SIDED = ("eye-", "cheek-", "ear-")

old = bpy.data.objects.get(OBJ)
if old is not None:
    m_ = old.data; bpy.data.objects.remove(old, do_unlink=True)
    if m_.users == 0: bpy.data.meshes.remove(m_)
h = HumanService.create_human(mask_helpers=True, detailed_helpers=True, extra_vertex_groups=True, feet_on_ground=True, scale=0.1, macro_detail_dict=MACRO)
h.name = OBJ; h.data.name = OBJ; h.location.x = X
for k, v in TARGETS.items():
    for nm in (["l-"+k, "r-"+k] if k.startswith(SIDED) else [k]): TargetService.set_target_value(h, nm, v)
# 材質・UV・属性を Girl_Body から写す
src = bpy.data.objects["Girl_Body"]; sm = src.data; hm = h.data
assert len(sm.vertices) == len(hm.vertices) and len(sm.polygons) == len(hm.polygons)
hm.materials.clear()
for mt in sm.materials: hm.materials.append(mt)
idx = np.zeros(len(sm.polygons), int); sm.polygons.foreach_get("material_index", idx); hm.polygons.foreach_set("material_index", idx)
for uvl in sm.uv_layers:
    t = hm.uv_layers.get(uvl.name) or hm.uv_layers.new(name=uvl.name)
    a = np.zeros(len(sm.loops)*2); uvl.data.foreach_get("uv", a); t.data.foreach_set("uv", a)
for at in sm.attributes:
    if not at.name.startswith("mk_") or at.domain != "POINT": continue
    t = hm.attributes.get(at.name) or hm.attributes.new(at.name, at.data_type, "POINT")
    w = 3 if at.data_type == "FLOAT_VECTOR" else 1; a = np.zeros(len(sm.vertices)*w)
    at.data.foreach_get("vector" if w == 3 else "value", a); t.data.foreach_set("vector" if w == 3 else "value", a)
for p in hm.polygons: p.use_smooth = True
if not any(m.type == "SUBSURF" for m in h.modifiers):
    md = h.modifiers.new("Subdivision", "SUBSURF"); md.levels = 1; md.render_levels = 1
hm.update()
print("MP_Girl built. height %.3f m" % h.dimensions.z)
