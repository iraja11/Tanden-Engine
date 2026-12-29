"""Etapa 11 — luz de estúdio do retrato (chave frontal macia, recorte rubi, brilho frio no topo, fundo vinho) e enquadramentos.
uso: estudio.py -- arq prefixo samples escala% nome[,nome…] [salvar.blend] [--garras] [--descalca] [--olhos_emissivos]
O estúdio inteiro (luzes e ciclorama) pende de um vazio, que gira com a câmera nas vistas de costas e de perfil."""
import sys
from pathlib import Path
sys.path.insert(0, str(Path(__file__).parent))
from comum import *
A_ = [x for x in args() if not x.startswith('--')]; arq, pre, sm, pc, nomes = A_[:5]; abrir(arq); sc = bpy.context.scene; gpu(int(sm)); sc.render.use_persistent_data = True; sc.cycles.max_bounces = 8; sc.cycles.transparent_max_bounces = 24; sc.cycles.transmission_bounces = 6
sc.view_settings.look = 'AgX - Medium High Contrast'
for o in list(bpy.data.objects):
    if o.type in ('LIGHT', 'CAMERA'): bpy.data.objects.remove(o)
rig = bpy.data.objects['Ânima · XP32']
for k_, v_ in (('garras', 1.), ('descalca', 1), ('olhos_emissivos', 1.)):
    if '--'+k_ in args(): rig[k_] = v_
rig.update_tag(); bpy.context.view_layer.update(); pbh = next(b for b in rig.pose.bones if b.name.startswith('NPC Head')); cab = rig.matrix_world @ pbh.matrix.translation; hx, hy, hz = cab; chao = sc.get('chao', -.094)
ME = rig.matrix_world @ pbh.matrix @ pbh.bone.matrix_local.inverted(); olho = ME @ Vector((0, -.125, sc['olho_z'])); frente = (ME.to_3x3() @ Vector((0, -1, 0))).normalized()     # olhar e direção do rosto na pose
giro = bpy.data.objects.new('Estúdio', None); sc.collection.objects.link(giro)
pf = [(-7, chao), (1.9, chao)]+[(1.9+1.4*math.sin(t), chao+1.4-1.4*math.cos(t)) for t in np.linspace(.1, math.pi/2, 14)]+[(3.3, 7)]
v = [(x, y, z) for y, z in pf for x in (-8, 8)]; o = malha('Ciclorama', v, [(2*i, 2*i+1, 2*i+3, 2*i+2) for i in range(len(pf)-1)]); o.data.materials.append(material('Fundo vinho', (.022, .0022, .0080), .70)); o.parent = giro
w = bpy.data.worlds.new('Ambiente'); sc.world = w; w.use_nodes = True; w.node_tree.nodes['Background'].inputs[0].default_value = (.050, .034, .050, 1); w.node_tree.nodes['Background'].inputs[1].default_value = .22
neutra, fria, rubi, viol = (1., .945, .92), (.80, .88, 1.), (1., .045, .13), (.40, .30, 1.)
def L_(*a, **k):
    q = luz(*a, **k); q.parent = giro; return q
L_('Chave', (.44, -1.72, hz+.72), (0, -.05, hz-.02), 15.5, .42, neutra); L_('Chave corpo', (-1.5, -3.0, 1.85), (0, 0, .72), 50, 1.0, neutra)
L_('Preenchimento', (-1.2, -2.3, hz-.35), (0, 0, hz-.2), 3.0, 1.2, (1, .72, .72)); L_('Preenchimento baixo', (1.9, -2.6, .8), (0, 0, .7), 13, 1.6, (.95, .84, .96))
# o recorte forte só atinge cabelo, roupa e metais; a pele recebe uma versão fraca, para a cor não invadir a maquiagem
rec = colecao('Estúdio · recebe recorte')
for q in bpy.data.objects:
    if q.type in ('MESH', 'CURVES') and not any(k in q.name for k in ('corpo', 'córnea', 'esclera', 'íris', 'cílios', 'sobranc', "linha d'água", 'dentes', 'língua')) or q.name == 'Espartilho · corpo': rec.objects.link(q)
def recorte(nome, pos, alvo, e, tam, cor, ty, pele):
    L_(nome, pos, alvo, e*(1-pele), tam, cor, ty).light_linking.receiver_collection = rec; L_(nome+' · pele', pos, alvo, e*pele, tam, cor, ty)
recorte('Recorte rubi', (-1.35, 1.10, hz+.12), (-.10, .04, hz-.22), 66, .40, rubi, 1.5, .10); recorte('Recorte rubi baixo', (-1.6, 1.3, .7), (0, 0, .6), 58, .45, rubi, 1.6, .5)
recorte('Recorte frio', (1.30, 1.30, hz+.30), (.10, .04, hz-.25), 19, .40, fria, 1.2, .16); L_('Recorte violeta', (1.7, 1.3, .9), (0, 0, .85), 9, .4, viol, 1.4)
L_('Topo', (.42, -.42, hz+1.15), (.04, -.06, hz+.1), 13, .20, fria); L_('Fundo', (0, 1.5, chao+.2), (0, 3.3, 1.4), 60, 2.0, (1, .04, .12))
esc = float(pc)/100; V3 = Vector; rosto = lambda dist, lado, alto: olho+(Matrix.Rotation(math.radians(lado), 3, 'Z') @ frente)*dist+V3((0, 0, alto))
vis = {'retrato': (rosto(1.62, 0, -.005), olho+V3((0, .04, -.036)), 150, 1600, 1600, 0), 'close': (rosto(1.15, 14, .0), olho+V3((0, .03, -.012)), 124, 1600, 1600, 0),
       'tresquartos': (rosto(1.62, 42, .02), olho+V3((0, .05, -.065)), 88, 1400, 1700, 25), 'lado': (rosto(1.7, 88, .02), olho+V3((0, .07, -.07)), 85, 1400, 1700, 58),
       'corpo': (V3((-.55, -5.2, 1.05)), V3((0, 0, .84)), 85, 1300, 2000, 0), 'frente': (V3((0, -5.4, .95)), V3((0, 0, .84)), 88, 1300, 2000, 0), 'costas': (V3((.75, 5.2, 1.15)), V3((0, 0, .84)), 85, 1300, 2000, 180),
       'perfil': (V3((-5.2, -.7, 1.05)), V3((0, 0, .84)), 85, 1300, 2000, -80), 'tronco': (V3((.55, -2.7, 1.32)), V3((.02, 0, 1.18)), 85, 1500, 1700, 0), 'botas': (V3((-1.35, -2.4, .55)), V3((0, -.05, .17)), 80, 1600, 1300, 0), 'dorso': (V3((.35, 1.75, 1.48)), V3((0, 0, 1.235)), 85, 1500, 1500, 168), 'mao': (V3((1.3, -1.7, 1.15)), V3((.22, -.06, .98)), 110, 1400, 1300, 0)}
cab_ = lambda n: rig.matrix_world @ next(b for b in rig.pose.bones if b.name.startswith(n)).matrix.translation
mE, mD, pe_ = cab_('NPC L Finger20'), cab_('NPC R Finger20'), (cab_('NPC L Toe0')+cab_('NPC R Toe0'))/2
vis.update({'garras': (mD+V3((-.42, -1.05, .16)), mD+V3((.02, .01, -.015)), 118, 1500, 1500, 0), 'garras_alto': (V3((-.10, -2.5, hz-.05)), V3((-.10, 0, hz-.17)), 100, 1500, 1800, 0), 'calca': (V3((-.10, -2.2, .95)), V3((0, 0, .84)), 110, 1400, 1400, 0), 'garras2': (mE+V3((.40, -1.0, .22)), mE+V3((-.01, 0, -.01)), 118, 1500, 1500, 0), 'pes': (pe_+V3((-.55, -1.35, .62)), pe_+V3((0, .05, .055)), 95, 1700, 1400, 0), 'colo': (V3((.30, -1.25, hz+.02)), V3((.0, -.03, hz-.115)), 120, 1700, 1300, 0), 'olhos': (rosto(.95, 6, .0), olho+V3((0, .02, -.006)), 175, 1900, 1200, 0)})
for n in nomes.split(','):
    p, a, l, W, H, g = vis[n]; bpy.data.objects['Ânima · cabelo'].hide_render = n == 'dorso'; giro.rotation_euler = (0, 0, math.radians(g)); cam = camera(n, p, a, l); perto = n in ('retrato', 'close', 'tresquartos', 'lado')
    cam.data.dof.use_dof = perto; cam.data.dof.focus_distance = (p-olho).length-.018; cam.data.dof.aperture_fstop = 18 if n != 'close' else 22; render(cam, f'{pre}{n}.png', int(W*esc), int(H*esc))
bpy.data.objects['Ânima · cabelo'].hide_render = False
if len(A_) > 5: giro.rotation_euler = (0, 0, 0); sc.camera = bpy.data.objects[nomes.split(',')[0]]; salvar(A_[5])
