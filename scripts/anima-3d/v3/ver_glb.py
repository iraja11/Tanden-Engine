"""Reimporta o GLB numa cena vazia e renderiza: prova de que o arquivo se sustenta sozinho.
uso: ver_glb.py -- prefixo samples vistas [ação] [quadro] [--dobra]"""
import sys
from pathlib import Path
sys.path.insert(0, str(Path(__file__).parent))
from comum import *
a = [x for x in args() if not x.startswith('--')]; pre, sm, nomes = a[:3]; limpar(); bpy.ops.import_scene.gltf(filepath=str(OUT/'anima-v3.glb')); gpu(int(sm)); sc = bpy.context.scene; sc.cycles.transparent_max_bounces = 32
rig = next(o for o in bpy.data.objects if o.type == 'ARMATURE' ); ad = rig.animation_data
if ad:
    for t in ad.nla_tracks: t.mute = True
    ad.action = None
for b in rig.pose.bones: b.matrix_basis = Matrix()
if len(a) > 3:
    ac = next(x for x in bpy.data.actions if a[3] in x.name); ad.action = ac
    if hasattr(ad, 'action_slot') and ac.slots: ad.action_slot = ac.slots[0]
    sc.frame_set(int(a[4]) if len(a) > 4 else 1)
if '--dobra' in args():      # teste de deformação: braço erguido, cotovelo, joelho e tronco
    B = lambda n: next(b for b in rig.pose.bones if b.name.startswith(n))
    def gira(n, e, g):
        b = B(n); p = b.matrix.translation.copy(); b.matrix = Matrix.Translation(p) @ Matrix.Rotation(math.radians(g), 4, e) @ Matrix.Translation(-p) @ b.matrix; bpy.context.view_layer.update()
    gira('NPC Spine1', 'Z', 14); gira('NPC Spine2', 'X', 8); gira('NPC Head', 'Z', 18); gira('NPC L UpperArm', 'Y', -62); gira('NPC L Forearm', 'X', -75); gira('NPC R UpperArm', 'X', -55); gira('NPC R Forearm', 'X', -60); gira('NPC L Thigh', 'X', -58); gira('NPC L Calf', 'X', 72)
z = {'corpo': ((-.55, -5.2, 1.05), (0, 0, .84), 80, 900, 1350), 'costas': ((.75, 5.2, 1.15), (0, 0, .84), 80, 900, 1350), 'rosto': ((.05, -1.55, 1.60), (0, -.03, 1.555), 100, 1000, 1000), 'tres': ((1.0, -1.3, 1.62), (0, -.03, 1.53), 90, 1000, 1000)}
# estado padrão: botas à mostra, pés escondidos
for o in bpy.data.objects:
    if o.name.startswith('Pés'): o.hide_render = True
estudio_neutro((0, 0, 1.3), .9); sc.world.node_tree.nodes['Background'].inputs[0].default_value = (.12, .12, .13, 1)
for n in nomes.split(','): p, al, l, W, H = z[n]; render(camera(n, p, al, l), f'{pre}{n}.png', W, H)
