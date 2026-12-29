"""Etapa 2a — render técnico ortográfico da cabeça base (para detectar os marcos) e raio de cada marco."""
import sys
from pathlib import Path
sys.path.insert(0, str(Path(__file__).parent))
from comum import *
arq, saida = args()[:2]
abrir(arq)
body = bpy.data.objects['Ânima · corpo']
co = coords(body); topo = float(bpy.context.scene.get('topo', co[:, 2].max()))
pele = material('Prévia pele', (.60, .42, .36), .55)
body.data.materials.clear(); body.data.materials.append(pele)
for p in body.data.polygons: p.material_index = 0
# lábios escuros ajudam o detector
m = body.modifiers.new('s', 'SUBSURF'); m.levels = m.render_levels = 2
gpu(48); cz = topo-.135
s = bpy.context.scene
w = bpy.data.worlds.new('n'); s.world = w; w.use_nodes = True; w.node_tree.nodes['Background'].inputs[0].default_value = (.3, .3, .3, 1)
luz('a', (-.9, -2, cz+.5), (0, 0, cz), 30, 1); luz('b', (.9, -2, cz+.3), (0, 0, cz), 22, 1)
cam = camera('f', (0, -3, cz), (0, 0, cz), orto=.36)
render(cam, saida+'-frente.png', 1200, 1200)
cam = camera('p', (3, 0, cz), (0, 0, cz), orto=.36)   # perfil olhando para a esquerda da imagem
render(cam, saida+'-perfil.png', 1200, 1200)
print('CZ', cz, 'TOPO', topo)
