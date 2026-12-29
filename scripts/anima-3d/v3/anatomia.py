"""Etapa 3 — anatomia fina: relevo neutro sob a roupa, orelhas, lábios, mandíbula e olhos novos."""
import sys, gzip, json
from pathlib import Path
sys.path.insert(0, str(Path(__file__).parent))
from comum import *
import bmesh
abrir('02-rosto.blend')
sc = bpy.context.scene
body = bpy.data.objects['Ânima · corpo']; co = coords(body)
topo = sc['topo']; cz = topo-.135; olho_z = float(coords(bpy.data.objects['Ânima · olhos'])[:, 2].mean())
sc['olho_z'] = olho_z


def alvo(nome):
    d = np.zeros_like(co)
    with gzip.open(TARGETS/(nome+'.target.gz'), 'rt') as h:
        for l in h:
            p = l.split()
            if len(p) == 4 and not l.startswith('#') and int(p[0]) < len(co):
                x, y, z = map(float, p[1:]); d[int(p[0])] = (x*.1, -z*.1, y*.1)
    return d


def soma(nome, w):
    global co
    d = alvo(nome); co = co+d*w
    print(nome, 'mm', (np.abs(d).max(0)*1000*w).round(1))


viz = [[] for _ in co]
for e in body.data.edges:
    a, b = e.vertices; viz[a].append(b); viz[b].append(a)


def alisar(peso, n):
    global co
    idx = np.where(peso > .001)[0]
    for _ in range(n):
        m = np.array([co[viz[i]].mean(0) for i in idx]); co[idx] += (m-co[idx])*peso[idx][:, None]*.6


# --- busto e quadril sem detalhe anatômico (ficam sob a roupa)
for s in (-1, 1):
    k = np.where((co[:, 0]*s > .03) & (co[:, 0]*s < .16) & (co[:, 2] > 1.08) & (co[:, 2] < 1.36))[0]
    ap = co[k[np.argmin(co[k, 1])]]
    r = np.linalg.norm(co-ap, axis=1); alisar(1-sstep(.022, .045, r), 40)
vir = co[(np.abs(co[:, 0]) < .012) & (co[:, 2] > .70) & (co[:, 2] < 1.0)]
zc = vir[:, 2].min(); print('entrepernas z', zc)
r = np.sqrt((co[:, 0]/.026)**2+((co[:, 2]-zc-.022)/.045)**2); alisar((1-sstep(.6, 1.2, r)), 40)
# sulco do bumbum menos fundo: o couro da calça faz ponte ali
r = np.sqrt((co[:, 0]/.03)**2+((co[:, 2]-zc-.07)/.10)**2); alisar((1-sstep(.5, 1.2, r))*(co[:, 1] > 0), 30)
# --- orelhas: 8 mm para trás, 3 mm acima, mais coladas (placa de perfil)
for s in 'lr':
    for n, w, eixo in (('trans-backward', .0055, 1), ('trans-up', .0030, 2)):
        d = alvo(f'ears/{s}-ear-{n}'); soma(f'ears/{s}-ear-{n}', w/np.abs(d[:, eixo]).max())
    soma(f'ears/{s}-ear-wing-decr', .45); soma(f'ears/{s}-ear-lobe-decr', .3)
# --- lábios mais cheios e fechados
soma('mouth/mouth-upperlip-volume-incr', .30); soma('mouth/mouth-lowerlip-volume-incr', .35); soma('mouth/mouth-cupidsbow-incr', .25)
# --- mandíbula: canto definido e pescoço mais fino logo abaixo
for s in (-1, 1):
    c = np.array([s*.056, -.054, cz-.054]); r = np.linalg.norm((co-c)/np.array([.035, .032, .026]), axis=1)
    co[:, 0] += s*.0034*np.exp(-r**2)
zp = cz-.135
w = np.exp(-((co[:, 2]-zp)/.032)**2)*sstep(-.10, -.06, co[:, 1])
co[:, 0] *= 1-.07*w
# --- silhueta mais cheia: coxas, quadril, glúteos, busto e braços ganham volume; a cintura fica como está
TH_, KN, AN = np.array([.105, -.017, .908]), np.array([.145, -.049, .479]), np.array([.177, -.023, .041]); sg = np.where(co[:, 0] < 0, -1., 1.); z = co[:, 2]; ax_ = np.abs(co[:, 0]); perna = (z < .905) & (ax_ < .30)
ex = np.interp(z, [AN[2], KN[2], TH_[2]], [AN[0], KN[0], TH_[0]]); ey = np.interp(z, [AN[2], KN[2], TH_[2]], [AN[1], KN[1], TH_[1]]); rx, ry = ax_-ex, co[:, 1]-ey; rr = np.hypot(rx, ry)+1e-6
dentro_, tras = np.clip(-rx/rr, 0, 1), np.clip(ry/rr, 0, 1); q_ = sstep(.50, .70, z)*perna*(.0078+.0062*dentro_**1.5*sstep(.60, .78, z)+.0030*tras)*(1-sstep(.86, .905, z)*(1-dentro_)*.6)
q_ += .0028*np.exp(-((z-.335)/.075)**2)*perna*(.5+.5*tras)          # panturrilha
dx = rx/rr*q_; novo_x = np.where(perna, np.maximum(ax_+dx, np.minimum(ax_, .0045)), ax_); co[:, 0] = sg*novo_x; co[:, 1] += ry/rr*q_
tronco_ = (ax_ < .24) & (z > .80) & (z < 1.06); rh = np.hypot(co[:, 0], co[:, 1]+.022)+1e-6; lat, tr2 = np.abs(co[:, 0])/rh, np.clip((co[:, 1]+.022)/rh, 0, 1); q_ = tronco_*sstep(.82, .895, z)*(1-sstep(.945, 1.035, z))*(.0098*lat**1.4+.0105*tr2**1.2+.0012)
co[:, 0] += co[:, 0]/rh*q_; co[:, 1] += (co[:, 1]+.022)/rh*q_
for s in (-1, 1):
    k = np.where((co[:, 0]*s > .03) & (co[:, 0]*s < .16) & (co[:, 2] > 1.08) & (co[:, 2] < 1.36))[0]; ap = co[k[np.argmin(co[k, 1])]]; cb = ap+np.array([0, .055, .004]); v_ = co-cb; r = np.linalg.norm(co-ap, axis=1); co += v_/(np.linalg.norm(v_, axis=1)[:, None]+1e-6)*(.0085*(1-sstep(.045, .125, r))*(co[:, 1] < 0))[:, None]
por(body, co)

# --- malha mais densa no colo e no pescoço: arestas de 14 mm não guardam osso; aqui elas caem para ~3,5 mm
zcl = olho_z-.194; bm = bmesh.new(); arm0 = [m for m in body.modifiers if m.type == 'ARMATURE'][0]; arm0.show_viewport = False; ss_ = body.modifiers.new('tmp', 'SUBSURF'); ss_.levels = 3
from mathutils.bvhtree import BVHTree
dg_ = bpy.context.evaluated_depsgraph_get(); dg_.update(); liso = BVHTree.FromObject(body, dg_); body.modifiers.remove(ss_); arm0.show_viewport = True
bm.from_mesh(body.data); antes = len(bm.verts); reg = []
for xm, zb, zt in ((.262, 1.275, cz-.060), (.240, 1.300, cz-.078)):      # dois passos: a borda de cada um tem só um vértice a mais por aresta
    bm.verts.ensure_lookup_table(); bm.verts.index_update(); n0 = len(bm.verts); reg = [f for f in bm.faces if all(abs(v.co.x) < xm and zb < v.co.z < zt+.030*float(sstep(-.02, .05, v.co.y)) for v in f.verts)]; rs_ = set(reg)
    dens = {v.index for f in reg for v in f.verts if all(g in rs_ for g in v.link_faces)}
    bmesh.ops.subdivide_edges(bm, edges=list({e for f in reg for e in f.edges}), cuts=1, use_grid_fill=True); bm.verts.ensure_lookup_table(); bm.verts.index_update()
    for v in bm.verts:
        if v.index >= n0 or v.index in dens:
            l, _, _, d = liso.find_nearest(v.co)
            if l is not None and d < .006: v.co = l
bm.to_mesh(body.data); bm.free(); body.data.polygons.foreach_set('use_smooth', [True]*len(body.data.polygons)); body.data.update(); co = coords(body); print('malha densa', antes, '->', len(co), 'faces na região', len(reg))
viz = [[] for _ in co]
for e in body.data.edges:
    a, b = e.vertices; viz[a].append(b); viz[b].append(a)
# --- ossos e tendões do colo: clavícula em S, fossas acima e abaixo, incisura, esternocleidomastoideo de duas cabeças e trapézio
nn = np.empty(len(co)*3); body.data.vertices.foreach_get('normal', nn); nn = nn.reshape(-1, 3); antes_ = co.copy(); ax_ = np.abs(co[:, 0]); frente = sstep(.55, .05, nn[:, 1]) if False else 1-sstep(.05, .55, nn[:, 1]); z = co[:, 2]
CX, CZ = np.array([.012, .030, .055, .085, .115, .145, .165]), zcl+np.array([0, .0008, .0018, .0045, .0075, .0085, .0080]); linha = np.interp(ax_, CX, CZ); dv = z-linha; cl = frente*sstep(.009, .017, ax_)*(1-sstep(.140, .168, ax_))
d_ = cl*(.0074*np.exp(-(dv/.0052)**2)*(1-.25*np.exp(-((ax_-.10)/.02)**2))+.0022*np.exp(-((ax_-.019)/.007)**2-(dv/.0075)**2))
d_ -= cl*(.0112*np.exp(-((dv-.0165)/.0095)**2)*np.exp(-((ax_-.066)/.034)**2)+.0056*np.exp(-((dv+.0145)/.0085)**2)*sstep(.030, .075, ax_))
d_ -= .0060*np.exp(-((co[:, 0]/.0125)**2+((z-zcl-.0075)/.0125)**2))*frente                                                                # incisura entre as clavículas
co += nn*d_[:, None]


def tendao(pts, amp, larg, ini=.14, fim=.25):
    """corda sob a pele ao longo de uma curva de Bézier; engrossa e se perde aos poucos até a ponta"""
    global co
    p = np.array(pts, float); q = np.linspace(0, 1, 80)[:, None]; c = (1-q)*p[0]+q*p[1] if len(p) == 2 else (1-q)**2*p[0]+2*q*(1-q)*p[1]+q*q*p[2]; perto_ = np.where(np.linalg.norm(co-c.mean(0), axis=1) < .16)[0]
    d = np.linalg.norm(co[perto_][:, None]-c[None], axis=2); k = d.argmin(1); t_ = k/79; dd_ = d.min(1); co[perto_] += nn[perto_]*(amp*np.exp(-(dd_/(larg*(1+.45*t_)))**2)*sstep(-.02, ini, t_)*(1-sstep(1-fim, 1., t_)))[:, None]


sup_y = lambda x, z_: float((lambda h: h[0].y if h[0] else -.06)(liso.ray_cast(Vector((x, -1, z_)), Vector((0, 1, 0)))))
for s in (-1, 1):
    base1, base2, alto_ = np.array([s*.0125, sup_y(s*.0125, zcl+.016), zcl+.013]), np.array([s*.047, sup_y(s*.047, zcl+.018), zcl+.014]), np.array([s*.061, -.010, cz-.058]); meio_ = np.array([s*.033, 0, zcl+.062]); meio_[1] = sup_y(meio_[0], meio_[2])-.002
    tendao((base1, meio_, alto_), .0052, .0066, .16, .45); tendao((base2, base2*.5+(meio_*.5+alto_*.5)*.5, meio_*.45+alto_*.55), .0021, .0065, .15, .55)
    vao = (base1+base2)/2+np.array([0, 0, .010]); co -= nn*(.0020*np.exp(-(np.linalg.norm(co-vao, axis=1)/.0095)**2))[:, None]
    tendao((np.array([s*.128, .000, zcl+.026]), np.array([s*.056, .012, cz-.115])), .0030, .0100)                                            # borda do trapézio
w = frente*(z > zcl-.06)*(z < cz-.085)*(ax_ < .175); alisar(.30*w, 2)
at_ = body.data.attributes.new('Relevo osso', 'FLOAT', 'POINT'); at_.data.foreach_set('value', np.clip(((co-antes_)*nn).sum(1)/.0062, -1, 1).astype(np.float32))      # a pele usa para pintar fossas e cristas
por(body, co)

# ================================================================= olhos novos
antigo = bpy.data.objects['Ânima · olhos']; ce = coords(antigo)
rig = bpy.data.objects['Ânima · XP32']
sub = body.modifiers.new('tmp', 'SUBSURF'); sub.levels = 3
arm = [m for m in body.modifiers if m.type == 'ARMATURE'][0]; arm.show_viewport = False
from mathutils.bvhtree import BVHTree
deps = bpy.context.evaluated_depsgraph_get(); ev = body.evaluated_get(deps); bv = BVHTree.FromObject(body, deps)
sco = np.empty(len(ev.data.vertices)*3); ev.data.vertices.foreach_get('co', sco); sco = sco.reshape(-1, 3)
info = {}
for s, lado in ((-1, 'prata'), (1, 'rubi')):
    k = ce[ce[:, 0]*s > 0]; A = np.column_stack((2*k, np.ones(len(k)))); q = np.linalg.lstsq(A, (k**2).sum(1), rcond=None)[0]
    cen = q[:3]; R0 = float(np.sqrt(q[3]+(cen**2).sum()))
    # borda das pálpebras: vértices mais internos ao redor da abertura, medidos no plano frontal
    d = sco-cen; frente = d[:, 1] < -.004
    perto = frente & (np.hypot(d[:, 0], d[:, 2]) < .017)
    dist = np.linalg.norm(d[perto], axis=1)
    # abertura por varredura: em cada coluna x, onde o raio não encontra pele à frente do globo
    xs = np.linspace(cen[0]-.018, cen[0]+.018, 181); sup, inf = [], []
    for x in xs:
        zs = np.linspace(cen[2]-.012, cen[2]+.012, 241); ab = []
        for z in zs:
            h = bv.ray_cast(Vector((x, -1, z)), Vector((0, 1, 0)))[0]
            r2 = R0**2-(x-cen[0])**2-(z-cen[2])**2
            yo = cen[1]-math.sqrt(r2) if r2 > 0 else 9
            ab.append(h is None or h.y > yo+.0002)
        ab = np.where(ab)[0]
        if len(ab) > 2:
            for lst, z in ((sup, zs[ab[-1]]), (inf, zs[ab[0]])):
                zz = z+(.0003 if lst is sup else -.0003); h = bv.ray_cast(Vector((x, -1, zz)), Vector((0, 1, 0)))[0]
                lst.append((x, h.y if h else 0, zz))
    sup, inf = np.array(sup), np.array(inf)
    print(lado, 'centro', cen.round(4), 'R', round(R0, 5), 'abertura', len(sup), 'larg mm', round(np.ptp(sup[:, 0])*1000, 1) if len(sup) else None, 'alt mm', round((sup[:, 2]-inf[:, 2]).max()*1000, 1) if len(sup) else None, 'folga pálpebra-globo mm', round((dist.min()-R0)*1000, 2))
    info[lado] = {'centro': cen.tolist(), 'R': R0, 'sup': sup.tolist(), 'inf': inf.tolist()}
(REF/'olhos.json').write_text(json.dumps(info))
body.modifiers.remove(sub); arm.show_viewport = True
salvar('03-anatomia.blend')
