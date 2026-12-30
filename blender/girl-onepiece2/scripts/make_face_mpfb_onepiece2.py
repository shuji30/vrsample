# 5 人目（ワンピース 2）の顔を MPFB で一から作る（その 1：顔を作る。Blender の中で exec する。何度流してもよい）。
#   2026-11-28：MakeHuman の顔に手直しのキー（custom-*）を 160 個以上重ねてきたが、キーどうしがぶつかって思った形にならず、
#   ゲーム（VRM）で見ると老けて、鼻もかぎ鼻になった。MPFB の新しい人（MP_Face）を、年齢・性別・人種（マクロ）と
#   顔の部品のスライダー（ターゲット）だけで作り、その首から上の形を Girl_Body に移す（transfer_face_mpfb_onepiece2.py）。
#   顔立ちは参考の写真（写実寄りの 10 代の女の子）の雰囲気に寄せる。特定の人に似せるのではない。
#   MACRO … 年齢 0.3（16 歳くらい）・女性・アジア系。TARGETS … 顔の部品の値（l- / r- のあるものは両方に入れる）
import bpy
from bl_ext.user_default.mpfb.services.humanservice import HumanService
from bl_ext.user_default.mpfb.services.targetservice import TargetService

MACRO = globals().get("MACRO", {"gender": 0.0, "age": 0.3, "muscle": 0.4, "weight": 0.42, "proportions": 0.6, "height": 0.45,
                                "cupsize": 0.5, "firmness": 0.6, "race": {"asian": 1.0, "caucasian": 0.0, "african": 0.0}})
TARGETS = globals().get("TARGETS", {
    # 輪郭：卵形で、あごは小さく少し前へ。えらを張らせない
    "head-oval": 0.4, "chin-width-decr": 0.3, "chin-prominent-incr": 0.25, "chin-bones-decr": 0.3, "cheek-bones-decr": 0.2,
    # 目：自然な大きさのアーモンド形を少し大きく、目じりを少し上げる
    "eye-scale-incr": 0.3, "eye-height2-incr": 0.2, "eye-corner2-up": 0.15, "eye-epicanthus-out": 0.2,
    # 鼻：小さく、鼻すじは細め、鼻先は丸く少し上向き、小鼻は小さく。横から見て少し前に出す
    "nose-scale-horiz-decr": 0.3, "nose-width1-decr": 0.2, "nose-point-width-decr": 0.2, "nose-point-up": 0.2,
    "nose-nostrils-width-decr": 0.3, "nose-scale-depth-incr": 0.15, "nose-hump-decr": 0.3,
    # 口：小さめで、下唇をふっくら、上唇の山を少し
    "mouth-scale-horiz-decr": 0.15, "mouth-lowerlip-volume-incr": 0.35, "mouth-upperlip-volume-incr": 0.15, "mouth-cupidsbow-incr": 0.3,
})
OBJ = "MP_Face"

old = bpy.data.objects.get(OBJ)
if old is not None:
    me = old.data; bpy.data.objects.remove(old, do_unlink=True)
    if me.users == 0: bpy.data.meshes.remove(me)
h = HumanService.create_human(mask_helpers=True, detailed_helpers=True, extra_vertex_groups=True, feet_on_ground=True, scale=0.1, macro_detail_dict=MACRO)
h.name = OBJ; h.location.x = -0.8
for k, v in TARGETS.items():
    names = [k] if not k.startswith(("eye-", "cheek-")) else ["l-"+k, "r-"+k]
    for n in names: TargetService.set_target_value(h, n, v)
print("mpfb face built", OBJ)
