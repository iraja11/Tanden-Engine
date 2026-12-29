"""Prévia de silhueta com macacão neutro (frente, 3/4, lado, costas)."""
import sys
from pathlib import Path
sys.path.insert(0, str(Path(__file__).parent))
from comum import *
arq, saida = args()[:2]
abrir(arq)
body = bpy.data.objects['Ânima · corpo']
pele = material('Prévia pele', (.62, .45, .39), .5); mac = material('Prévia macacão', (.035, .03, .038), .55)
body.data.materials.clear(); body.data.materials.append(pele); body.data.materials.append(mac)
co = coords(body); H = co[:, 2].max()
for p in body.data.polygons:
    c = p.center
    p.material_index = int(c.z > .06*H and c.z < .815*H and abs(c.x) < .60)
for o in bpy.data.objects:
    if o.type == 'MESH' and not any(m.type == 'SUBSURF' for m in o.modifiers) and o == body:
        m = o.modifiers.new('s', 'SUBSURF'); m.levels = m.render_levels = 2
gpu(40); estudio_neutro((0, 0, 1.0), 1.4)
import math, subprocess
fs = []
for i, a in enumerate((0, 40, 90, 180)):
    r = 6; an = math.radians(a)
    cam = camera(f'c{a}', (r*math.sin(an), -r*math.cos(an), .95), (0, 0, H*.5), orto=H*1.07)
    f = f'{saida}-{i}.png'; render(cam, f, 620, 1100); fs.append(f)
subprocess.run(['magick', 'montage', *fs, '-tile', '4x1', '-geometry', '+2+2', saida+'.png'])
