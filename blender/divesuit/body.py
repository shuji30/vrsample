import bpy, json, sys
out = sys.argv[sys.argv.index('--')+1]
ob = bpy.data.objects['Girl_Body']; rig = bpy.data.objects['Girl_Rig']
rig.data.pose_position = 'REST'
for m in ob.modifiers: m.show_viewport = False
ob.hide_viewport = False
bpy.context.view_layer.update()
ev = ob.evaluated_get(bpy.context.evaluated_depsgraph_get()); me = ev.to_mesh()
M = ob.matrix_world
g = ob.vertex_groups['body'].index
names = [x.name for x in ob.vertex_groups]
bones = {b.name: [*(rig.matrix_world @ b.head_local)] for b in rig.data.bones}
V = []; W = []; B = []
for v, o in zip(me.vertices, ob.data.vertices):
    p = M @ v.co; V.append([round(p.x,5), round(p.z,5), round(-p.y,5)])
    d = {names[e.group]: e.weight for e in o.groups}
    B.append(1 if d.get('body',0) > .5 else 0)
    W.append({k: round(x,4) for k, x in d.items() if k in bones and x > .002})
F = [list(p.vertices) for p in ob.data.polygons]
json.dump(dict(V=V, W=W, B=B, F=F, bones={k:[v[0],v[2],-v[1]] for k,v in bones.items()}), open(out,'w'))
print('OK', len(V), sum(B), len(F))
