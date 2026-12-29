"""Etapa 12 — versão para tempo real: malhas por peça, texturas assadas, cabelo em cartões, animações e GLB.
uso: exportar.py -- [tamanho das texturas] [reusar]      (antes: texturas_jogo.py)
A forma de repouso já sai com a cabeça na proporção final; as poses e a respiração vão como animações.
Opções no GLB: chave de forma "Garras" (malhas Garras e Unhas), malhas Pés e Botas para alternar, emissão nos materiais dos olhos."""
import sys, time
from pathlib import Path
sys.path.insert(0, str(Path(__file__).parent))
from comum import *
REUSA = 'reusar' in args(); TAM = int(args()[0]) if args() and args()[0].isdigit() else 4096; J = OUT/'texturas-jogo'; J.mkdir(exist_ok=True); t0 = time.time(); fala = lambda *a: print(f'[{time.time()-t0:5.1f}s]', *a, flush=True)
# ------------------------------------------------ pose de estúdio, lida do arquivo posado
abrir('11-pose.blend'); POSE = {b.name: b.matrix_basis.copy() for b in bpy.data.objects['Ânima · XP32'].pose.bones}
abrir('11-pose-garras.blend'); POSE_G = {b.name: b.matrix_basis.copy() for b in bpy.data.objects['Ânima · XP32'].pose.bones}
abrir('10-cabelo.blend'); sc = bpy.context.scene; vl = bpy.context.view_layer; rig = bpy.data.objects['Ânima · XP32']; cz = sc['topo']-.135
# os controles viram estrutura simples: sem drivers, tudo visível e recolhido
for o in bpy.data.objects:
    for dono in (o, getattr(o.data, 'shape_keys', None)):
        if dono and dono.animation_data: [dono.driver_remove(d.data_path, d.array_index) if d.data_path == 'location' else dono.driver_remove(d.data_path) for d in list(dono.animation_data.drivers)]
    if o.type != 'EMPTY': o.hide_render = o.hide_viewport = False
for m in bpy.data.materials:
    if m.node_tree and m.node_tree.animation_data: [m.node_tree.driver_remove(d.data_path) for d in list(m.node_tree.animation_data.drivers)]
rig.location = (0, 0, 0); [sc.pop(k, None) for k in ('px_x', 'px_y')]; EMI = {'prata': (.05, 1.95), 'rubi': (1.05, 5.65)}      # emissão: apagado, aceso
for n in ("Ânima · linha d'água", 'Ânima · cabelo', 'XP32 · referência original'):
    o = bpy.data.objects.get(n)
    if o: bpy.data.objects.remove(o, do_unlink=True)
pecas = [o for o in bpy.data.objects if o.type == 'MESH']
# ------------------------------------------------ cabeça 6% maior vira repouso
hb = next(b for b in rig.pose.bones if b.name.startswith('NPC Head')); piv = Vector((0, -.030, 1.500)); ESC = Matrix.Translation(piv) @ Matrix.Scale(1.06, 4) @ Matrix.Translation(-piv); hb.matrix = ESC @ hb.matrix; vl.update()
# malhas finais: máscara, subdivisão leve do corpo e forma já com a cabeça ajustada
NIV = {'Ânima · corpo': 1, 'Pés · pele': 1}; CHAVE = [o for o in pecas if o.data.shape_keys]
for o in pecas:
    for m in list(o.modifiers):
        if m.type == 'SOLIDIFY': o.modifiers.remove(m)
        elif m.type == 'SUBSURF': m.levels = m.render_levels = NIV.get(o.name, 0)
        else: m.show_viewport = True
dg = bpy.context.evaluated_depsgraph_get(); dg.update()
novas = {o.name: bpy.data.meshes.new_from_object(o.evaluated_get(dg), preserve_all_data_layers=True, depsgraph=dg) for o in pecas if o not in CHAVE}
for o in pecas:
    if o not in CHAVE: o.data = novas[o.name]
    o.modifiers.clear(); m = o.modifiers.new('Esqueleto', 'ARMATURE'); m.object = rig
vl.objects.active = rig; rig.hide_set(False); bpy.ops.object.mode_set(mode='POSE'); bpy.ops.pose.armature_apply(selected=False); bpy.ops.object.mode_set(mode='OBJECT'); fala('repouso aplicado')


def so(objs):
    bpy.ops.object.select_all(action='DESELECT')
    for o in objs: o.hide_set(False); o.select_set(True)
    vl.objects.active = objs[0]


def separar(o, mats, nome):
    """separa em outro objeto as faces dos materiais pedidos"""
    ids = [i for i, m in enumerate(o.data.materials) if m and m.name in mats]; mi = np.empty(len(o.data.polygons), int); o.data.polygons.foreach_get('material_index', mi); sel = np.isin(mi, ids)
    if sel.all(): return o, None
    if not sel.any(): return None, o
    so([o]); bpy.ops.object.mode_set(mode='EDIT'); bpy.ops.mesh.select_mode(type='FACE'); bpy.ops.mesh.select_all(action='DESELECT'); bpy.ops.object.mode_set(mode='OBJECT'); o.data.polygons.foreach_set('select', sel); bpy.ops.object.mode_set(mode='EDIT'); bpy.ops.mesh.separate(type='SELECTED'); bpy.ops.object.mode_set(mode='OBJECT')
    q = next(x for x in bpy.context.selected_objects if x != o); q.name = nome
    for x in (o, q): so([x]); bpy.ops.object.material_slot_remove_unused()
    return q, o


def reduzir(o, r, grupo=None):
    if r >= 1: return
    if o.data.shape_keys:      # leva a forma estendida como atributo pela redução e refaz a chave depois
        n = len(o.data.vertices); est = np.empty(n*3, np.float32); o.data.shape_keys.key_blocks['Garras'].data.foreach_get('co', est); rec = np.empty(n*3, np.float32); o.data.shape_keys.key_blocks[0].data.foreach_get('co', rec); o.shape_key_clear(); o.data.vertices.foreach_set('co', est); a = o.data.attributes.new('recolhida', 'FLOAT_VECTOR', 'POINT'); a.data.foreach_set('vector', rec); reduzir(o, r)
        n = len(o.data.vertices); est = coords(o).astype(np.float32); rec = np.empty(n*3, np.float32); o.data.attributes['recolhida'].data.foreach_get('vector', rec); o.data.attributes.remove(o.data.attributes['recolhida']); o.data.vertices.foreach_set('co', rec); o.data.update(); o.shape_key_add(name='Recolhidas', from_mix=False); k = o.shape_key_add(name='Garras', from_mix=False); k.data.foreach_set('co', est.ravel()); return
    m = o.modifiers.new('Reduz', 'DECIMATE'); m.ratio = r; m.vertex_group = grupo or ''; so([o]); bpy.ops.object.modifier_move_to_index(modifier='Reduz', index=0); bpy.ops.object.modifier_apply(modifier='Reduz')


tris = lambda o: sum(len(p.vertices)-2 for p in o.data.polygons)
# ------------------------------------------------ couro e cetim: atlas único
COURO = {'Couro oxblood', 'Couro preto', 'Couro das botas', 'Cetim vinho'}; couro, resto = [], []
for o in list(pecas):
    if o.name.startswith('Ânima'): continue
    a, b = separar(o, COURO, o.name+' (couro)')
    if a: couro.append(a)
    if b: resto.append(b)
gpu(8); sc.cycles.samples = 8; sc.cycles.use_denoising = False; sc.render.bake.margin = 6; sc.render.bake.use_clear = False


def desdobrar(objs, ang=62, peso=None, reusa=None):
    for o in objs:
        for u in [u for u in o.data.uv_layers if u.name == 'Final']: o.data.uv_layers.remove(u)
        u = o.data.uv_layers.new(name='Final'); 
        if reusa: a = np.empty(len(o.data.loops)*2, np.float32); o.data.uv_layers[reusa].uv.foreach_get('vector', a); u.uv.foreach_set('vector', a)
        o.data.uv_layers.active = u; u.active_render = False
    so(objs); bpy.ops.object.mode_set(mode='EDIT'); bpy.ops.mesh.select_all(action='SELECT')
    if not reusa: bpy.ops.uv.smart_project(angle_limit=math.radians(ang), island_margin=.0, area_weight=.4, correct_aspect=True, scale_to_bounds=False)
    bpy.ops.uv.select_all(action='SELECT'); bpy.ops.uv.average_islands_scale(); bpy.ops.object.mode_set(mode='OBJECT')
    if peso:
        for o in objs: peso(o)
    bpy.ops.object.mode_set(mode='EDIT'); bpy.ops.uv.select_all(action='SELECT'); bpy.ops.uv.pack_islands(rotate=True, scale=True, margin_method='FRACTION', margin=.0022); bpy.ops.object.mode_set(mode='OBJECT')


def assar(objs, nome, tam, tipos=('cor', 'rugosidade', 'normal')):
    """assa os materiais procedurais nas UVs Final"""
    if REUSA and all((J/f'{nome}-{tp}.jpg').exists() for tp in tipos): return {tp: J/f'{nome}-{tp}.jpg' for tp in tipos}
    saida = {}; ms = {m for o in objs for m in o.data.materials if m}
    for m in ms:
        bs = m.node_tree.nodes.get('Principled BSDF')
        if bs:
            for k in ('Subsurface Weight', 'Coat Weight', 'Sheen Weight'): bs.inputs[k].default_value = 0
    for tp in tipos:
        im = bpy.data.images.new(f'{nome}-{tp}', tam, tam, alpha=False, float_buffer=False); im.colorspace_settings.name = 'sRGB' if tp in ('cor', 'emissao') else 'Non-Color'; im.generated_color = (.5, .5, 1, 1) if tp == 'normal' else (0, 0, 0, 1) if tp == 'emissao' else (.3, .3, .3, 1)
        for m in ms:
            t = m.node_tree.nodes.get('ALVO') or m.node_tree.nodes.new('ShaderNodeTexImage'); t.name = 'ALVO'; t.image = im; m.node_tree.nodes.active = t
        for o in objs:
            o.data.uv_layers.active = o.data.uv_layers['Final']; so([o]); kw = dict(margin=6, use_clear=False)
            if tp == 'cor': bpy.ops.object.bake(type='DIFFUSE', pass_filter={'COLOR'}, **kw)
            elif tp == 'normal': bpy.ops.object.bake(type='NORMAL', normal_space='TANGENT', **kw)
            elif tp == 'emissao': bpy.ops.object.bake(type='EMIT', **kw)
            else: bpy.ops.object.bake(type='ROUGHNESS', **kw)
        arq = J/f'{nome}-{tp}.jpg'; im.filepath_raw = str(arq); im.file_format = 'JPEG'; sc.render.image_settings.file_format = 'JPEG'; sc.render.image_settings.quality = 93; im.save(quality=93); saida[tp] = arq; bpy.data.images.remove(im); fala('assado', arq.name)
    for m in ms:
        t = m.node_tree.nodes.get('ALVO')
        if t: m.node_tree.nodes.remove(t)
    return saida


def limpo(nome, cor=None, rug=.5, metal=0., cor_tex=None, rug_tex=None, nor_tex=None, emi_tex=None, forca=1., corte=None, alfa=None, uv='Final', dupla=False, **kw):
    """material só com o que o glTF entende"""
    m = bpy.data.materials.new(nome); m.use_nodes = True; N, L = m.node_tree.nodes, m.node_tree.links; bs = N['Principled BSDF']; bs.inputs['Roughness'].default_value = rug; bs.inputs['Metallic'].default_value = metal
    if cor is not None: bs.inputs['Base Color'].default_value = (*cor[:3], 1); m.diffuse_color = (*cor[:3], 1)
    for k, v in kw.items(): bs.inputs[k.replace('_', ' ')].default_value = v
    un = N.new('ShaderNodeUVMap'); un.uv_map = uv

    def tex(p, nc=False):
        t = N.new('ShaderNodeTexImage'); t.image = bpy.data.images.load(str(p), check_existing=True)
        if nc: t.image.colorspace_settings.name = 'Non-Color'
        L.new(un.outputs[0], t.inputs[0]); return t
    if cor_tex:
        t = tex(cor_tex); L.new(t.outputs[0], bs.inputs['Base Color'])
        if corte: g = N.new('ShaderNodeMath'); g.operation = 'GREATER_THAN'; g.inputs[1].default_value = corte; L.new(t.outputs[1], g.inputs[0]); L.new(g.outputs[0], bs.inputs['Alpha'])
    if rug_tex: s = N.new('ShaderNodeSeparateColor'); L.new(tex(rug_tex, True).outputs[0], s.inputs[0]); L.new(s.outputs[1], bs.inputs['Roughness'])
    if nor_tex: q = N.new('ShaderNodeNormalMap'); q.uv_map = uv; q.inputs[0].default_value = forca; L.new(tex(nor_tex, True).outputs[0], q.inputs[1]); L.new(q.outputs[0], bs.inputs['Normal'])
    if emi_tex: L.new(tex(emi_tex).outputs[0], bs.inputs['Emission Color']); bs.inputs['Emission Strength'].default_value = forca
    if alfa is not None: bs.inputs['Alpha'].default_value = alfa
    m.use_backface_culling = not dupla; return m


def trocar(o, mat):
    o.data.materials.clear(); o.data.materials.append(mat); o.data.polygons.foreach_set('material_index', [0]*len(o.data.polygons))


def uv_so(o, nomes):
    for u in [u.name for u in o.data.uv_layers]:
        if u not in nomes: o.data.uv_layers.remove(o.data.uv_layers[u])


for o in couro:
    n = tris(o); ALVO = {'Espartilho · corpo': 38000, 'Bojo · cetim': 9000, 'Bota · cano': 10000, 'Calça · couro': 26000, 'Cinto · couro': 7000}; al = next((v for k, v in ALVO.items() if o.name.startswith(k)), n*.40); reduzir(o, min(1., al/n))
desdobrar(couro); 
for m in bpy.data.materials: m.name = m.name.replace('Ânima · pele', 'orig · pele') if m.name == 'Ânima · pele' else m.name
tx = assar(couro, 'roupa', TAM); m_couro = limpo('Ânima · couro e cetim', cor_tex=tx['cor'], rug_tex=tx['rugosidade'], nor_tex=tx['normal'], dupla=True)
for o in couro: trocar(o, m_couro); uv_so(o, ('Final',))
# ------------------------------------------------ pele: o rosto ganha metade do atlas
corpo = bpy.data.objects['Ânima · corpo']


def rosto_maior(o):
    me = o.data; co = coords(o); lv = np.empty(len(me.loops), int); me.loops.foreach_get('vertex_index', lv); u = np.empty(len(me.loops)*2, np.float32); me.uv_layers['Final'].uv.foreach_get('vector', u); u = u.reshape(-1, 2)
    # ilhas: união por vértice + coordenada UV igual
    chave = {}; pai = np.arange(len(lv))
    def raiz(i):
        while pai[i] != i: pai[i] = pai[pai[i]]; i = pai[i]
        return i
    for i, (v, a, b) in enumerate(zip(lv, np.round(u[:, 0], 5), np.round(u[:, 1], 5))):
        j = chave.setdefault((v, a, b), i)
        if j != i: pai[raiz(i)] = raiz(j)
    for p in me.polygons:
        r = raiz(p.loop_start)
        for l in range(p.loop_start+1, p.loop_start+p.loop_total): pai[raiz(l)] = r
    il = np.array([raiz(i) for i in range(len(lv))]); z = co[lv, 2]; n = 0
    for k in np.unique(il):
        s = il == k; zm = np.median(z[s]); x = np.abs(co[lv[s], 0]).max(); f = 2.3 if zm > cz-.13 and x < .12 else 1.; n += f > 1; c = u[s].mean(0); u[s] = c+(u[s]-c)*f
    me.uv_layers['Final'].uv.foreach_set('vector', u.ravel()); fala('ilhas da pele', len(np.unique(il)), 'ampliadas', n)


pe = bpy.data.objects['Pés · pele']; desdobrar([corpo, pe], reusa='UVMap', peso=rosto_maior); tx = assar([corpo, pe], 'pele', TAM); m_pele = limpo('Ânima · pele', cor_tex=tx['cor'], rug_tex=tx['rugosidade'], nor_tex=tx['normal'], Specular_IOR_Level=.42)
for o in (corpo, pe): trocar(o, m_pele); uv_so(o, ('Final',)); [o.data.color_attributes.remove(a) for a in list(o.data.color_attributes)]
# o colo foi adensado para esculpir; o relevo já está no mapa de normais, então a malha dali pode afinar
zv = coords(corpo)[:, 2]; g_ = corpo.vertex_groups.new(name='afina'); g_.add([int(i) for i in np.where(zv < cz-.075)[0]], 1, 'REPLACE'); reduzir(corpo, min(1., 84000/tris(corpo)), 'afina'); corpo.vertex_groups.remove(corpo.vertex_groups['afina'])
# ------------------------------------------------ olhos: quatro quadrantes, projeção pelo eixo do olhar
olhos = [bpy.data.objects[f'Ânima · {p} {l}'] for p in ('esclera', 'íris') for l in ('prata', 'rubi')]
for i, o in enumerate(olhos):
    c = coords(o); cen = (c.min(0)+c.max(0))/2; r = np.hypot(c[:, 0]-cen[0], c[:, 2]-cen[2]).max()*1.03; lv = np.empty(len(o.data.loops), int); o.data.loops.foreach_get('vertex_index', lv); q = np.column_stack(((c[lv, 0]-cen[0])/r, (c[lv, 2]-cen[2])/r))*.5+.5
    u = o.data.uv_layers.new(name='Final'); u.uv.foreach_set('vector', ((q+[i % 2, i//2])/2).astype(np.float32).ravel())
for l_ in EMI: 
    for m in bpy.data.objects[f'Ânima · íris {l_}'].data.materials: m.node_tree.nodes['Principled BSDF'].inputs['Emission Strength'].default_value = 1.
tx = assar(olhos, 'olhos', 2048, ('cor', 'emissao')); m_olho = {l_: limpo(f'Ânima · olho {l_}', rug=.14, cor_tex=tx['cor'], emi_tex=tx['emissao'], forca=EMI[l_][0]) for l_ in EMI}
for o in olhos: trocar(o, m_olho[o.name.split()[-1]]); uv_so(o, ('Final',)); reduzir(o, .5)
m_cor = limpo('Ânima · córnea', (0, 0, 0), rug=.03, alfa=.10); cornea = [bpy.data.objects[f'Ânima · córnea {l}'] for l in ('prata', 'rubi')]
for o in cornea: trocar(o, m_cor); reduzir(o, .4)
# ------------------------------------------------ renda, metais, linhas e o resto: materiais simples
sub = {}
for a, n in (('Renda guipure', 'tile'), ('Renda barrado', 'barra')): sub[a] = limpo('Ânima · renda '+n, rug=.58, cor_tex=J/f'renda-{n}-cor.png', nor_tex=J/f'renda-{n}-normal.png', corte=.42, uv='Final', dupla=True)
CTE = {'Prata envelhecida': ((.58, .57, .58), .30, 1.), 'Prata polida': ((.74, .73, .74), .15, 1.), 'Cílios e sobrancelhas': ((.004, .003, .004), .85, 0.)}
for o in [o for o in bpy.data.objects if o.type == 'MESH']:
    for i, m in enumerate(o.data.materials):
        if m is None or m.name.startswith('Ânima · ') and 'corpo.' not in m.name: continue
        if m.name not in sub:
            bs = m.node_tree.nodes.get('Principled BSDF'); im = next((x.image for x in m.node_tree.nodes if x.type == 'TEX_IMAGE' and x.image and 'normal' not in x.image.name.lower()), None)
            if 'corpo.' in m.name and im: 
                p = J/('boca-'+('dentes' if 'teeth' in m.name else 'lingua')+'.png'); im.save(filepath=str(p)) if hasattr(im, 'save') else None; sub[m.name] = limpo('Ânima · '+p.stem, rug=.28, cor_tex=p, uv='Final')
            else:
                c, r, mt = CTE.get(m.name, (tuple(bs.inputs['Base Color'].default_value[:3]) if bs and not bs.inputs['Base Color'].links else tuple(m.diffuse_color[:3]), bs.inputs['Roughness'].default_value if bs else .5, bs.inputs['Metallic'].default_value if bs else 0.)); kw = {}
                if m.name == 'Rubi aceso': kw = dict(Emission_Color=(1., .012, .045, 1), Emission_Strength=5.)
                if m.name == 'Rubi': kw = dict(Emission_Color=(.5, .005, .02, 1), Emission_Strength=.4)
                sub[m.name] = limpo('Ânima · '+m.name.lower(), c, r, mt, dupla=True, **kw)
        o.data.materials[i] = sub[m.name]
    u = o.data.uv_layers
    if 'Final' not in u and 'UVMap' in u: u['UVMap'].name = 'Final'
for o in resto:
    n = tris(o); so([o]); 
    reduzir(o, .24 if n > 90000 else .22 if n > 40000 else .42 if n > 9000 else .60 if n > 4000 else 1.)
for n, r in (('Ânima · cílios', .42), ('Ânima · sobrancelhas', .42), ('Ânima · dentes', .5)): reduzir(bpy.data.objects[n], r)
fala('materiais prontos')
# ------------------------------------------------ cabelo em cartões a partir dos fios
from mathutils.bvhtree import BVHTree
z_ = np.load(OUT/'cabelo-fios.npz'); F, gr, ld = z_['P'].astype(float), z_['grupo'], z_['lado']; rng = np.random.default_rng(3); V_, Fa, UV_, NC = [], [], [], 0
O = np.array([0, -.045, cz+.028]); SEG = {0: 12, 1: 18, 2: 18, 3: 18}
for g, nc, larg in ((0, 420, .0085), (1, 720, .0145), (2, 150, .0070), (3, 380, .0125)):
    ids = np.where(gr == g)[0]; k = np.column_stack((F[ids, 13]*1.2, F[ids, 26], F[ids, -1]*[1, 1, .35], F[ids, 5]*1.2)); d = np.full(len(ids), 9.); esc = [int(rng.integers(len(ids)))]
    for _ in range(nc-1): d = np.minimum(d, ((k-k[esc[-1]])**2).sum(1)); esc.append(int(np.argmax(d*rng.uniform(.75, 1, len(d)))))
    alto_ = np.where(F[ids, 0, 2] > cz+.098)[0]; esc += list(rng.choice(alto_, min(len(alto_), {0: 60, 1: 190, 2: 0, 3: 70}[g]), replace=False))      # reforço no topo, para a silhueta não ter degrau
    for e in esc:
        c = F[ids[e]]; s = np.concatenate(([0], np.cumsum(np.linalg.norm(np.diff(c, axis=0), axis=1)))); q = np.linspace(0, 1, SEG[g])**(1.05 if g == 0 else 1.32)*s[-1]*(1.06 if g == 0 else 1.05); c = np.column_stack([np.interp(q, s, c[:, a]) for a in range(3)]); ex = q > s[-1]; dr = F[ids[e], -1]-F[ids[e], -4]; dr /= np.linalg.norm(dr)+1e-9; c[ex] = F[ids[e], -1]+dr*(q[ex]-s[-1])[:, None]
        for _ in range(2): c[1:-1] = c[1:-1]*.5+(c[:-2]+c[2:])*.25
        t = np.gradient(c, axis=0); t /= np.linalg.norm(t, axis=1)[:, None]; n1 = c-O; n2 = c-np.array([0, -.03, 0]); n2[:, 2] = 0; w = sstep(cz-.06, cz+.03, c[:, 2])[:, None]; n = n1/np.linalg.norm(n1, axis=1)[:, None]*w+n2/np.linalg.norm(n2, axis=1)[:, None]*(1-w); n -= t*(n*t).sum(1)[:, None]; n /= np.linalg.norm(n, axis=1)[:, None]
        gi = rng.normal(0, .22); b = np.cross(t, n); b, n = b*math.cos(gi)+n*math.sin(gi), n*math.cos(gi)-b*math.sin(gi); u = np.linspace(0, 1, len(c)); L_ = larg*rng.uniform(.75, 1.25)*(.55+.45*sstep(0, .18, u))*(1-.30*sstep(.7, 1, u)); var = int(rng.integers(5)) if rng.random() < .80 else 5+int(rng.integers(3)); esp = rng.random() < .5; m = len(c)
        for j, x in enumerate((-1, 0, 1)): V_.append(c+b*(x*L_/2)[:, None]+n*((1-abs(x))*L_*.16)[:, None]); uu = (var+.04+.92*((x if not esp else -x)*.5+.5))/8; UV_.append(np.column_stack((np.full(m, uu), 1-u*.985)))
        for j in range(2): Fa += [(NC+j*m+i, NC+(j+1)*m+i, NC+(j+1)*m+i+1, NC+j*m+i+1) for i in range(m-1)]      # face para fora
        NC += 3*m
V_, UV_ = np.vstack(V_), np.vstack(UV_)
MH = np.array(ESC); V_ = np.where((V_[:, 2] > cz-.215)[:, None], V_+((V_@MH[:3, :3].T+MH[:3, 3])-V_)*sstep(cz-.215, cz-.055, V_[:, 2])[:, None], V_)      # acompanha a cabeça ajustada
cab = malha('Ânima · cabelo', V_, Fa); u = cab.data.uv_layers.new(name='Final'); lv = np.empty(len(cab.data.loops), int); cab.data.loops.foreach_get('vertex_index', lv); u.uv.foreach_set('vector', UV_[lv].astype(np.float32).ravel())
# normais macias, como se a cabeleira fosse uma só superfície
nn = V_-O; low = V_-np.array([0, -.03, 0]); low[:, 2] = 0; w = sstep(cz-.06, cz+.03, V_[:, 2])[:, None]; nn = nn/np.linalg.norm(nn, axis=1)[:, None]*w+low/np.linalg.norm(low, axis=1)[:, None]*(1-w); fn = np.empty(len(V_)*3); cab.data.vertices.foreach_get('normal', fn); fn = fn.reshape(-1, 3); fn *= np.where((fn*nn).sum(1) < 0, -1, 1)[:, None]; mx = (.28*(1-sstep(cz+.075, cz+.110, V_[:, 2])))[:, None]; nn = nn*(1-mx)+fn*mx; nn /= np.linalg.norm(nn, axis=1)[:, None]; cab.data.normals_split_custom_set_from_vertices(nn.tolist())
cab.data.materials.append(limpo('Ânima · cabelo', rug=.36, cor_tex=J/'cabelo-cor.png', nor_tex=J/'cabelo-normal.png', forca=.7, corte=.30, dupla=True)); cab.parent = rig; cab.modifiers.new('Esqueleto', 'ARMATURE').object = rig
wh = sstep(cz-.215, cz-.055, V_[:, 2]); w2 = 1-sstep(1.05, 1.25, V_[:, 2]); nomes = {k: next(b.name for b in rig.data.bones if b.name.startswith(k)) for k in ('NPC Head', 'NPC Spine2', 'NPC Spine1')}
for k, p in (('NPC Head', wh), ('NPC Spine2', (1-wh)*(1-w2)), ('NPC Spine1', (1-wh)*w2)):
    g_ = cab.vertex_groups.new(name=nomes[k])
    for i in np.where(p > .002)[0]: g_.add([int(i)], float(p[i]), 'REPLACE')
fala('cabelo', tris(cab), 'triângulos')
# ------------------------------------------------ junta por peça de roupa
GR = {'Espartilho': 'Espartilho', 'Bojo': 'Bojo', 'Barrado · decote': 'Bojo', 'Manga': 'Mangas', 'Mangas': 'Mangas', 'Barrado · ombro': 'Mangas', 'Barrado · punho': 'Mangas', 'Calça': 'Calça', 'Cinto': 'Cinto', 'Bota': 'Botas', 'Joias': 'Joias', 'Unhas': 'Unhas', 'Garras': 'Garras', 'Pés': 'Pés', 'Ânima · esclera': 'Olhos', 'Ânima · íris': 'Olhos', 'Ânima · córnea': 'Córneas', 'Ânima · cílios': 'Pelos do rosto', 'Ânima · sobrancelhas': 'Pelos do rosto', 'Ânima · dentes': 'Boca', 'Ânima · língua': 'Boca', 'Ânima · corpo': 'Corpo', 'Ânima · cabelo': 'Cabelo'}
col = colecao('Ânima · tempo real'); juntos = {}
ossos = {b.name for b in rig.data.bones}
for o in [o for o in bpy.data.objects if o.type == 'MESH']:
    if 'Final' not in o.data.uv_layers: o.data.uv_layers.new(name='Final')
    uv_so(o, ('Final',)); [o.vertex_groups.remove(v) for v in list(o.vertex_groups) if v.name not in ossos]
    juntos.setdefault(GR[max((k for k in GR if o.name.startswith(k)), key=len)], []).append(o)
rel = {}
for n, l in juntos.items():
    so(l)
    if len(l) > 1: bpy.ops.object.join()
    o = vl.objects.active; o.name = o.data.name = n; mover(o, col); o.parent = rig; so([o]); bpy.ops.object.vertex_group_limit_total(group_select_mode='ALL', limit=4); bpy.ops.object.vertex_group_normalize_all(group_select_mode='ALL', lock_active=False); rel[n] = tris(o)
mover(rig, col); fala('peças', rel, 'total', sum(rel.values()))
# ------------------------------------------------ animações
rig.animation_data_clear(); pb = rig.pose.bones
for b in pb: b.rotation_mode = 'QUATERNION'; b.matrix_basis = Matrix()
mexe = {n for n, M in POSE.items() if max(abs(M[i][j]-(i == j)) for i in range(4) for j in range(4)) > 1e-4 and not n.startswith('NPC Head')}; BC = next(b.name for b in pb if b.name.startswith('NPC Head')); Mh = POSE[BC].copy(); lh, qh, _ = Mh.decompose(); POSE[BC] = qh.to_matrix().to_4x4(); mexe.add(BC); Mg = POSE_G[BC].decompose()[1]; POSE_G[BC] = Mg.to_matrix().to_4x4(); mexe |= {n for n, M in POSE_G.items() if n != BC and max(abs(M[i][j]-(i == j)) for i in range(4) for j in range(4)) > 1e-4}
resp = {next(b.name for b in pb if b.name.startswith(k)): v for k, v in {'NPC Spine1': (1.0, 0.), 'NPC Spine2': (1.1, .3), 'NPC Neck': (-.7, .6), 'NPC Head': (-.6, 1.1), 'NPC L Clavicle': (.7, .2), 'NPC R Clavicle': (.7, .2)}.items()}


def acao(nome, quadros, fn):
    a = bpy.data.actions.new(nome); a.use_fake_user = True; rig.animation_data_create(); rig.animation_data.action = a
    for q in quadros:
        for n in sorted(mexe | set(resp)):
            M = fn(n, q); l, r, _ = M.decompose(); b = pb[n]; b.location = l; b.rotation_quaternion = r; b.keyframe_insert('rotation_quaternion', frame=q)
            if l.length > 1e-5: b.keyframe_insert('location', frame=q)
    tr = rig.animation_data.nla_tracks.new(); tr.name = nome; tr.strips.new(nome, 1, a); tr.mute = True; rig.animation_data.action = None


def respirar(n, q):
    M = POSE.get(n, Matrix()); 
    if n not in resp: return M
    amp, fs = resp[n]; ang = math.sin((q-1)/120*2*math.pi+fs)*math.radians(amp); eixo = pb[n].bone.matrix_local.to_3x3().inverted() @ Vector((1, 0, 0)); return M @ Matrix.Rotation(ang, 4, eixo)


sc.render.fps = 30; sc.frame_start, sc.frame_end = 1, 121
acao('Pose de estúdio', (1, 2), lambda n, q: POSE.get(n, Matrix())); acao('Respirar', range(1, 122, 8), respirar); acao('Pose das garras', (1, 2), lambda n, q: POSE_G.get(n, Matrix()))
for b in pb: b.matrix_basis = Matrix()
rig['emissao_olho_prata'], rig['emissao_olho_rubi'] = EMI['prata'], EMI['rubi']
for tr in rig.animation_data.nla_tracks: tr.mute = False
for x in list(bpy.data.objects):
    if x.type in ('LIGHT', 'CAMERA', 'EMPTY'): bpy.data.objects.remove(x)
for o in col.objects:      # o arquivo abre com tudo recolhido
    if o.type == 'MESH' and o.data.shape_keys:
        for k in o.data.shape_keys.key_blocks[1:]: k.value = 0.
salvar('13-tempo-real.blend')
so([rig]+[o for o in col.objects if o.type == 'MESH']); alvo = OUT/'anima-v3.glb'
bpy.ops.export_scene.gltf(filepath=str(alvo), export_format='GLB', use_selection=True, export_yup=True, export_apply=False, export_texcoords=True, export_normals=True, export_tangents=False, export_materials='EXPORT', export_image_format='AUTO', export_skins=True, export_influence_nb=4, export_animations=True, export_animation_mode='NLA_TRACKS', export_force_sampling=True, export_def_bones=False, export_rest_position_armature=True, export_morph=True, export_morph_normal=False, export_morph_animation=False, export_extras=True, export_cameras=False, export_lights=False)
fala('GLB', round(alvo.stat().st_size/1e6, 1), 'MB')
