"""Etapa 4 — pele: projeções frontal/lateral alinhadas por marcos, tatuagens, costuras, relevo; olhos, cílios e sobrancelhas."""
import sys, json
from pathlib import Path
sys.path.insert(0, str(Path(__file__).parent))
from comum import *
marcos = args()[0]
abrir('03-anatomia.blend')
sc = bpy.context.scene; topo = sc['topo']; cz = topo-.135; ESC = .36
body = bpy.data.objects['Ânima · corpo']; rig = bpy.data.objects['Ânima · XP32']
co = coords(body); no = np.empty(len(co)*3); body.data.vertices.foreach_get('normal', no); no = no.reshape(-1, 3)
M = json.loads(Path(marcos).read_text())
W, H = 1199, 1312


def tps(P, V, lam=.0, U=.1):
    _, u = np.unique(np.round(P/U, 3), axis=0, return_index=True); P, V = P[u]/U, V[u]; n = len(P)
    nuc = lambda a, b: (lambda r2: .5*r2*np.log(r2+1e-12))(((a[:, None]-b[None])**2).sum(2))
    Q = np.column_stack((np.ones(n), P))
    s = np.linalg.solve(np.block([[nuc(P, P)+lam*np.eye(n), Q], [Q.T, np.zeros((3, 3))]]), np.vstack((V, np.zeros((3, V.shape[1])))))
    return lambda q: np.vstack([nuc(q[i:i+4096]/U, P)@s[:n]+np.column_stack((np.ones(len(q[i:i+4096])), q[i:i+4096]/U))@s[n:] for i in range(0, len(q), 4096)])


b, p = M['base'], M['placa']
B = np.array(b['points']); P = np.array(p['points'])
bx = (B[:468, 0]-.5)*ESC; bz = cz-(B[:468, 1]-.5)*ESC
Ppx = P[:468, :2]*[W, H]
# transformação de semelhança global + correção local suave que some fora do rosto
A = np.column_stack((bx, bz)); G = np.column_stack((A, np.ones(468)))
sx = np.linalg.lstsq(G[:, [0, 2]], Ppx[:, 0], rcond=None)[0]; sy = np.linalg.lstsq(G[:, [1, 2]], Ppx[:, 1], rcond=None)[0]
lin = lambda q: np.column_stack((q[:, 0]*sx[0]+sx[1], q[:, 1]*sy[0]+sy[1]))
res = Ppx-lin(A); print('escala px/m', sx[0], sy[0], 'resíduo px', np.abs(res).mean(0), np.abs(res).max(0))
borda = np.array([[x, z] for x in (-.11, -.05, 0, .05, .11) for z in (cz+.09, cz-.15)]+[[s*.10, z] for s in (-1, 1) for z in (cz-.09, cz-.04, cz, cz+.05)])
local = tps(np.vstack((A, borda)), np.vstack((res, np.zeros((len(borda), 2)))), .003)
q = co[:, [0, 2]]; perto = np.exp(-(np.maximum(0, np.linalg.norm((q-[0, cz-.03])/[.085, .125], axis=1)-1)/.25)**2)
fpx = lin(q); zr = co[:, 2] > cz-.25; fpx[zr] += local(q[zr])*perto[zr][:, None]

# perfil: (y,z) → placa lateral por pontos de controle; medidas da placa em px
base = lambda px, py: ((px-600)*.0003, cz-(py-600)*.0003)     # px do render técnico 1200²
pares = [((41, 655), (23, 775)), ((100, 540), (117, 600)), ((170, 888), (190, 1120)), ((108, 842), (127, 1055)), ((90, 703), (97, 838)), ((79, 740), (83, 888)),
         ((143, 757), (187, 927)), ((93, 780), (97, 965)), ((474, 511), (700, 545)), ((452, 672), (628, 815)), ((520, 588), (778, 640)), ((433, 598), (632, 690)),
         ((140, 300), (165, 280)), ((105, 420), (105, 470)), ((330, 890), (365, 1108)), ((385, 1000), (412, 1250)), ((640, 850), (832, 1060)), ((660, 1000), (872, 1290))]
Ps = np.array([base(*a) for a, _ in pares]); Pv = np.array([c for _, c in pares], float)
lado = tps(Ps, Pv, .02)
lpx = lin(co[:, [1, 2]])*0; lpx[zr] = lado(co[zr][:, [1, 2]])

me = body.data


def uv(nome, val):
    l = me.uv_layers.get(nome) or me.uv_layers.new(name=nome)
    idx = np.empty(len(me.loops), int); me.loops.foreach_get('vertex_index', idx)
    l.data.foreach_set('uv', val[idx].astype(np.float32).ravel())


uv('Frente', np.column_stack((fpx[:, 0]/W, 1-fpx[:, 1]/H)))
uv('Lado', np.column_stack((lpx[:, 0]/1024, 1-lpx[:, 1]/1536)))
# tatuagem do pescoço/colo: enrolada no cilindro do pescoço e abrindo no colo
yc = -.012                                    # eixo do pescoço
ang = np.arctan2(co[:, 0], -(co[:, 1]-yc)); raio = .053
pesc = sstep(cz-.205, cz-.150, co[:, 2])
arco = np.where(np.abs(ang) < 2.2, ang*raio, np.sign(ang)*9)
hx = arco*pesc+co[:, 0]*(1-pesc)
vt = (fpx[:, 1]-902)/.70+248; ut = 512+hx*sx[0]/(.80*pesc+.86*(1-pesc))
uv('Tatuagem', np.column_stack((ut/1024, 1-vt/1024)))
# tatuagem dos braços: eixo cotovelo → dedos, centrada no dorso
ossos = rig.data.bones
tb = np.full((len(co), 2), -1.); mb = np.zeros(len(co))
for s, L in ((1, 'L'), (-1, 'R')):
    nomes = [n.name for n in ossos if n.name.startswith(f'NPC {L} ')]
    c0 = np.array(next(n for n in ossos if n.name.startswith(f'NPC {L} Forearm')).head_local); h0 = np.array(next(n for n in ossos if n.name.startswith(f'NPC {L} Hand')).head_local)
    f0 = np.array(next(n for n in ossos if n.name.startswith(f'NPC {L} Finger20')).head_local)
    k = np.where(co[:, 0]*s > .20)[0]; ax = (f0-c0); comp = np.linalg.norm(ax); ax /= comp
    # normal do dorso da mão: média das normais voltadas para fora/cima
    pol = np.array(next(n for n in ossos if n.name.startswith(f'NPC {L} Finger10')).head_local)-np.array(next(n for n in ossos if n.name.startswith(f'NPC {L} Finger40')).head_local)
    dor = np.cross(ax, pol); dor /= np.linalg.norm(dor); dor *= np.sign(dor@np.array([s*.6, 0, .8]))
    lat = np.cross(dor, ax); d = co[k]-c0; t = d@ax/comp
    linha = np.where(t[:, None] < 1, 0, 0)
    a = d@lat; e = d@dor; esp = np.arctan2(a, e)          # ângulo em torno do eixo
    larg = .036*(1-.25*np.clip(t, 0, 1.2))
    tb[k, 0] = .5+np.where(t > .72, a/.100, esp*larg/.115); tb[k, 1] = 1-(t+.02)/1.24
    mb[k] = np.where(t > .72, sstep(.1, .45, no[k]@dor), sstep(1.7, 1.3, np.abs(esp)) if False else (1-sstep(1.2, 1.7, np.abs(esp))))*(1-sstep(1.12, 1.2, t))*sstep(.0, .06, t)
uv('Braço', tb)
# tatuagem das costas: projeção plana por trás, entre a nuca e o barrado de renda
LC = .335; uv('Costas', np.column_stack((.5-co[:, 0]/LC, 1-(.045+(cz-.128-co[:, 2])/LC))))


def attr(nome, v):
    a = me.color_attributes.get(nome) or me.color_attributes.new(name=nome, type='FLOAT_COLOR', domain='POINT')
    a.data.foreach_set('color', np.column_stack((v, v, v, np.ones(len(v)))).astype(np.float32).ravel())


# máscaras de mistura
import gzip
orelha = np.zeros(len(co))
for l_ in 'lr':
    with gzip.open(TARGETS/f'ears/{l_}-ear-scale-decr.target.gz', 'rt') as h:
        for ln in h:
            pp = ln.split()
            if len(pp) == 4 and int(pp[0]) < len(co): orelha[int(pp[0])] = min(1, np.linalg.norm([float(t) for t in pp[1:]])/.03)
orelha = sstep(.25, .8, orelha)
u, v = fpx[:, 0]/W, fpx[:, 1]/H
nf = -no[:, 1]
mf = sstep(.10, .55, nf+.25*np.exp(-(co[:, 0]/.035)**2))*sstep(.02, .10, u)*(1-sstep(.90, .98, u))*(1-sstep(.86, .96, v))*sstep(.10, .16, v)
mf = np.where(co[:, 2] < cz-.35, 0, mf)
centro = (np.abs(co[:, 0]) < .052) & (co[:, 2] < cz+.05) & (co[:, 2] > cz-.09) & (co[:, 1] < co[zr][:, 1].min()+.05); mf[centro] = np.maximum(mf[centro], .999)
ml = sstep(.25, .6, np.abs(no[:, 0]))*sstep(cz-.135, cz-.095, co[:, 2])*(1-sstep(.75, .86, lpx[:, 0]/1024))*(lpx[:, 0] > 0)
mf = mf*(1-orelha); ml = np.maximum(ml, orelha*(lpx[:, 0] > 0))
attr('Máscara frente', mf); attr('Máscara lado', ml); attr('Máscara braço', mb)
mt = (np.abs(ang) < 1.9)*(co[:, 2] > cz-.36)*np.where(pesc > .5, 1, sstep(-.1, .25, nf)); attr('Máscara tatuagem', mt.astype(float))
attr('Máscara costas', sstep(.05, .35, no[:, 1])*(np.abs(co[:, 0]) < .185)*(co[:, 2] < cz-.10)*(co[:, 2] > cz-.50))
# couro cabeludo: escuro sob os fios
cab = sstep(cz+.052, cz+.066, co[:, 2]-0*(co[:, 1])+np.clip((co[:, 1]+.10)*.9, -.02, .11)); 
attr('Couro cabeludo', cab*(co[:, 2] > cz-.10)*(1-orelha))

# ================================================================ material
m = bpy.data.materials.new('Ânima · pele'); m.use_nodes = True; nt = m.node_tree; N, L = nt.nodes, nt.links
bs = N['Principled BSDF']


def no_(tipo, **kw):
    n = N.new(tipo)
    for k, v in kw.items(): setattr(n, k, v)
    return n


def img(nome, uvn, cor=True, ext='CLIP'):
    t = no_('ShaderNodeTexImage', extension=ext, interpolation='Cubic'); t.image = bpy.data.images.load(str(TEX/nome), check_existing=True)
    if not cor: t.image.colorspace_settings.name = 'Non-Color'
    g = no_('ShaderNodeUVMap', uv_map=uvn); L.new(g.outputs[0], t.inputs[0]); return t.outputs[0]


def masc(nome):
    a = no_('ShaderNodeVertexColor', layer_name=nome); s = no_('ShaderNodeSeparateColor'); L.new(a.outputs[0], s.inputs[0]); return s.outputs[0]


def mix(f, a, b, modo='MIX'):
    n = no_('ShaderNodeMix', data_type='RGBA', blend_type=modo)
    for i, x in ((0, f), (6, a), (7, b)):
        if isinstance(x, (int, float)): n.inputs[i].default_value = x
        elif isinstance(x, tuple): n.inputs[i].default_value = x
        else: L.new(x, n.inputs[i])
    return n.outputs[2]


def mat(op, a, b=0., c=None, clamp=False):
    n = no_('ShaderNodeMath', operation=op, use_clamp=clamp)
    for i, x in enumerate((a, b, c)):
        if x is None: continue
        if isinstance(x, (int, float)): n.inputs[i].default_value = x
        else: L.new(x, n.inputs[i])
    return n.outputs[0]


def ruido(esc, det=3, rug=.55):
    n = no_('ShaderNodeTexNoise'); n.inputs['Scale'].default_value = esc; n.inputs['Detail'].default_value = det; n.inputs['Roughness'].default_value = rug
    g = no_('ShaderNodeNewGeometry') if False else no_('ShaderNodeTexCoord'); L.new(g.outputs['Object'], n.inputs['Vector']); return n.outputs[0]


def faixa(x, a, b, c=0., d=1.):
    n = no_('ShaderNodeMapRange', clamp=True)
    for i, y in enumerate((x, a, b, c, d)):
        if isinstance(y, (int, float)): n.inputs[i].default_value = y
        else: L.new(y, n.inputs[i])
    return n.outputs[0]


corpo = img('fonte-corpo.png', 'UVMap')
mancha = faixa(ruido(14, 4), .35, .68); corpo = mix(mat('MULTIPLY', mancha, .12), corpo, (.70, .45, .40, 1), 'SOFT_LIGHT')
sarda = faixa(ruido(420, 2, .4), .70, .80); corpo = mix(mat('MULTIPLY', sarda, .30), corpo, (.36, .17, .11, 1)); s2 = faixa(ruido(170, 3, .5), .68, .76); corpo = mix(mat('MULTIPLY', s2, .22), corpo, (.42, .17, .12, 1))
lt = img('fonte-perfil.png', 'Lado', ext='EXTEND'); ft = img('fonte-frente.png', 'Frente', ext='EXTEND')
Mf, Ml = masc('Máscara frente'), masc('Máscara lado')
cor = mix(Ml, corpo, lt); cor = mix(Mf, cor, ft)
osso_ = masc('Relevo osso'); cor = mix(mat('MULTIPLY', faixa(osso_, -1., -.05, 1, 0), .52), cor, (.42, .27, .25, 1), 'MULTIPLY'); cor = mix(mat('MULTIPLY', faixa(osso_, .15, 1., 0, 1), .20), cor, (.93, .78, .72, 1))      # fossas e cristas do colo
cor = mix(masc('Couro cabeludo'), cor, (.0055, .0038, .0046, 1))
# tinta: ligeiramente difundida na pele, azulada
tn = mat('MULTIPLY', img('tatuagem-pescoco.png', 'Tatuagem', False), masc('Máscara tatuagem'))
tb_ = mat('MULTIPLY', img('tatuagem-braco.png', 'Braço', False), masc('Máscara braço'))
tc2 = mat('MULTIPLY', img('tatuagem-costas.png', 'Costas', False), masc('Máscara costas'))
tinta = mat('MAXIMUM', mat('MAXIMUM', tn, tb_), tc2); tinta = mat('POWER', tinta, .62); tinta = mat('MULTIPLY', tinta, faixa(ruido(260, 3), .2, .8, .90, .99))
cor = mix(tinta, cor, mix(.05, (.0085, .0075, .0115, 1), cor))
cost = mat('MULTIPLY', img('costuras.png', 'Frente', False), Mf)
cor = mix(mat('MULTIPLY', cost, .85), cor, (.035, .012, .014, 1))
# batom ameixa quase preto: só a região escura da boca na placa
tc_ = no_('ShaderNodeTexCoord'); sz = no_('ShaderNodeSeparateXYZ'); L.new(tc_.outputs['Object'], sz.inputs[0]); lum = no_('ShaderNodeRGBToBW'); L.new(ft, lum.inputs[0])
zb = sc['olho_z']-.0665; boca = mat('MULTIPLY', faixa(sz.outputs[2], zb-.020, zb-.016), faixa(sz.outputs[2], zb+.013, zb+.017, 1, 0)); boca = mat('MULTIPLY', mat('MULTIPLY', boca, Mf), faixa(lum.outputs[0], .07, .15, 1, 0))
cor = mix(mat('MULTIPLY', boca, .80), cor, mix(.65, cor, (.034, .0072, .0125, 1)))
L.new(cor, bs.inputs['Base Color'])
# rugosidade: lábios acetinados, zona T mais oleosa
escuro = mat('MULTIPLY', faixa(lum.outputs[0], .05, .13, 1, 0), Mf)
rg = faixa(ruido(90, 4), .3, .7, .40, .54); rg = mat('ADD', rg, mat('MULTIPLY', escuro, -.06)); rg = mat('ADD', rg, mat('MULTIPLY', masc('Couro cabeludo'), .40), clamp=True); L.new(rg, bs.inputs['Roughness'])
bs.inputs['Subsurface Weight'].default_value = .16; bs.inputs['Subsurface Radius'].default_value = (1, .32, .16); bs.inputs['Subsurface Scale'].default_value = .0045
bs.inputs['Specular IOR Level'].default_value = .42
bs.inputs['Coat Weight'].default_value = .04; bs.inputs['Coat Roughness'].default_value = .28
# relevo: poros (células), linhas finas, detalhe da placa e sulco das costuras
vor = no_('ShaderNodeTexVoronoi', feature='F1'); vor.inputs['Scale'].default_value = 1500; g = no_('ShaderNodeTexCoord'); L.new(g.outputs['Object'], vor.inputs['Vector'])
poro = faixa(vor.outputs['Distance'], 0, .55, -1, 0)
fino = mat('ADD', mat('MULTIPLY', poro, .55), mat('MULTIPLY', ruido(700, 4), .8))
rel = mix(Mf, mix(Ml, (.5, .5, .5, 1), img('relevo-perfil.png', 'Lado', False, 'EXTEND')), img('relevo-frente.png', 'Frente', False, 'EXTEND'))
rb = no_('ShaderNodeRGBToBW'); L.new(rel, rb.inputs[0])
alt = mat('ADD', mat('MULTIPLY', fino, .17), mat('MULTIPLY', rb.outputs[0], .85))
b1 = no_('ShaderNodeBump'); b1.inputs['Strength'].default_value = .40; b1.inputs['Distance'].default_value = .00055; L.new(alt, b1.inputs['Height'])
b2 = no_('ShaderNodeBump', invert=True); b2.inputs['Strength'].default_value = .9; b2.inputs['Distance'].default_value = .0008; L.new(cost, b2.inputs['Height']); L.new(b1.outputs[0], b2.inputs['Normal'])
L.new(b2.outputs[0], bs.inputs['Normal'])
me.materials.clear(); me.materials.append(m); me.polygons.foreach_set('material_index', [0]*len(me.polygons))
me.uv_layers.active_index = 0; me.uv_layers['UVMap'].active_render = True
if not any(x.type == 'SUBSURF' for x in body.modifiers):
    s = body.modifiers.new('Superfície', 'SUBSURF'); s.levels = 1; s.render_levels = 3
sc['px_x'] = list(map(float, sx)); sc['px_y'] = list(map(float, sy))
np.savez(REF/'projecao.npz', A=A, res=res, borda=borda, sx=sx, sy=sy)
salvar('04-pele.blend')
