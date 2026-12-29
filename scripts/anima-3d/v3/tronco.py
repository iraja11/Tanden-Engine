"""Etapa 7 — tronco: espartilho de couro, bojo de cetim com renda, mangas e barrados de renda."""
import sys
from pathlib import Path
sys.path.insert(0, str(Path(__file__).parent))
from pecas import *
abrir(args()[0] if args() else '05-olhos.blend')
C = Corpo(2); COL = colecao('02 · Roupa'); pi = math.pi
OX = couro('Couro oxblood', (.040, .0055, .0095), .47, 11, .00026, .12, .0)
PR = couro('Couro preto', (.0105, .0095, .0110), .42, 10, .00032, .14, .05)
VV = couro('Vivo rubi', (.085, .006, .014), .36, 16, .0002, .1, .1)
MT = metal(); LINHA = material('Linha vinho', (.10, .012, .022), .6); CET = material('Cetim vinho', (.036, .0026, .0065), .52, Sheen_Weight=.10)
REN = renda('Renda guipure', 'renda-tile.png', (.060, .0032, .0095), claro=1.7); BAR = renda('Renda barrado', 'renda-barra.png', (.060, .0032, .0095), claro=1.7)
CORD = material('Cordão', (.012, .010, .012), .5)

zs_ = np.linspace(.94, 1.42, 97)
f_ = np.array([C.raio((1e-4, -1, z), (0, 1, 0))[0][1] for z in zs_]); k_ = np.array([C.raio((1e-4, 1, z), (0, -1, 0))[0][1] for z in zs_])
yc = lambda z: np.interp(z, zs_, (f_+k_)/2)


def raio_tronco(th, z):
    """raio do corpo a partir do eixo, por fora (pega o contorno externo sem entrar no braço)"""
    d = np.array([math.sin(th), -math.cos(th), 0.]); o = np.array([0, yc(z), z]); h = C.raio(o, d, .5)[0]
    r = np.linalg.norm(h-o) if h is not None else .13
    if z > 1.24 and abs(d[0]) > .55: r = min(r, (.150 if z > 1.30 else .146)/abs(d[0]))
    return r


NT = 240; TH = np.arange(NT)*2*pi/NT-pi; ZT = np.linspace(.95, 1.36, 104)
RT = np.array([[raio_tronco(t, z) for t in TH] for z in ZT])


def gauss(a, s, eixo, ciclo):
    k = int(3*s)+1; w = np.exp(-.5*(np.arange(-k, k+1)/s)**2); w /= w.sum(); p = np.take(a, np.arange(-k, a.shape[eixo]+k), eixo, mode='wrap' if ciclo else 'clip')
    return np.apply_along_axis(lambda v: np.convolve(v, w, 'valid'), eixo, p)


def campo(sth, sz):
    G = gauss(gauss(RT, sth, 1, True), sz, 0, False)

    def f(th, z):
        th = (np.asarray(th)+pi) % (2*pi); z = np.asarray(z); x = th/(2*pi)*NT; y = np.clip((z-ZT[0])/(ZT[-1]-ZT[0])*(len(ZT)-1), 0, len(ZT)-1.001)
        i, j = np.floor(x).astype(int), np.floor(y).astype(int); u, v = x-i, y-j; a = lambda p, q: G[q, p % NT]
        return (a(i, j)*(1-u)+a(i+1, j)*u)*(1-v)+(a(i, j+1)*(1-u)+a(i+1, j+1)*u)*v
    return f


rc_, rb_, rs_ = campo(4.5, 4.), campo(2.4, 1.2), campo(1., .6)
pos = lambda th, z, r: np.stack((np.sin(th)*r, yc(z)-np.cos(th)*r, np.broadcast_to(z, np.shape(r))), -1)
ab = lambda t: np.abs((np.asarray(t)+pi) % (2*pi)-pi)
# ===================================================== espartilho
topo_c = lambda th: 1.188+.014*np.exp(-(ab(th)/.12)**2)-.004*np.exp(-((ab(th)-.45)/.25)**2)+.050*sstep(.75, 1.45, ab(th))-.012*sstep(2.2, 3.1, ab(th))
base_c = lambda th: 1.012-.022*np.exp(-(ab(th)/.33)**2)-.016*sstep(.7, 1.5, ab(th))


def r_esp(th, z):
    k = sstep(.085, .02, topo_c(th)-z); r = rc_(th, z)*(1-k)+np.minimum(rc_(th, z), rb_(th, z)+.0015)*k; return r*(1-.075*np.exp(-((z-1.118)/.052)**2))+.0062


BARB = np.array([.20, .46, .78, 1.12, 1.50, 1.90, 2.32, 2.72]); COST = np.array([.33, .62, .95, 1.31, 1.70, 2.12, 2.53])
nu, nv = 1080, 120; th = np.arange(nu)*2*pi/nu-pi; tv = np.linspace(0, 1, nv)[:, None]; Z = base_c(th)[None]*(1-tv)+topo_c(th)[None]*tv; TH2 = np.broadcast_to(th, Z.shape)
R_ = r_esp(TH2, Z); arc = lambda t0: (ab(TH2)-t0)*R_           # distância em metros até a linha angular
# as linhas convergem levemente na cintura
rel = np.zeros_like(R_)
for b in BARB: rel += .0013*np.clip(1-(np.abs(arc(b))/.0046)**4, 0, 1)
for c in COST: rel -= .0011*np.exp(-(arc(c)/.0011)**2); rel += .0005*np.exp(-((np.abs(arc(c))-.0036)/.0018)**2)
rng = np.random.default_rng(5)
rug = sum(a*np.sin(Z*f+ab(TH2)*g+p) for a, f, g, p in ((.00035, 160, 9, 0), (.00028, 230, -14, 1.3), (.0002, 90, 21, 2.1)))*np.exp(-((Z-1.118)/.045)**2)*.35
vao = np.abs((pi-ab(TH2))*R_); R2 = R_+rel+rug-.0030*(1-sstep(.012, .015, vao))   # costas: vão da amarração mais fundo
P = pos(TH2, Z, R2); uv = np.stack((TH2/(2*pi)*6, (Z-1)*7), -1)
o = grade(P, nu, nv, True, uv, 'Espartilho · corpo', COL); o.data.materials.append(OX); o.data.materials.append(PR)
mi = np.array([1 if vao[i, k] < .012 else 0 for i in range(nv-1) for k in range(nu)]); o.data.polygons.foreach_set('material_index', mi)
m = o.modifiers.new('Espessura', 'SOLIDIFY'); m.thickness = .0024; m.offset = -1; C.prender(o)
SUP = lambda th, z, e=0.: pos(np.asarray(th, float), np.asarray(z, float), r_esp(np.asarray(th, float), np.asarray(z, float))+e)


def normais(c, z): n = c.copy(); n[:, 1] -= yc(z); n[:, 2] = 0; return n/np.linalg.norm(n, axis=1)[:, None]


macio, duro = Lote(), Lote()
t = np.linspace(-pi, pi, 420, endpoint=False)
for fz, s in ((topo_c, 0), (base_c, 0)):           # vivo nas duas bordas
    z = fz(t); macio.add(*tubo(SUP(t, z, -.0008), .0026, 10, True), mi=0)
for sg in (-1, 1):
    for b in BARB:
        for dx in (-.0056, .0056):
            z = np.linspace(base_c(b)+.007, topo_c(b)-.007, 90); tt = sg*(b+dx/r_esp(b, z)); c = SUP(tt, z, .0002); v, f = pontos(c, normais(c, z)); macio.add(v, f, mi=1)
    for i, c0 in enumerate(COST):
        z = np.linspace(base_c(c0)+.003, topo_c(c0)-.003, 90); c = SUP(np.full(90, sg*c0), z, .0000)
        if i % 2 == 0: macio.add(*tubo(c, .00115, 8), mi=0)
for dz in (.0065,):
    for fz, s in ((topo_c, -1), (base_c, 1)):
        z = fz(t)+s*dz; c = SUP(t, z, .0012); c = np.vstack((c, c[:1])); n = normais(c, np.append(z, z[0])); v, f = pontos(c, n); macio.add(v, f, mi=1)
# busk: duas tiras de couro e cinco fechos
for sg in (-1, 1):
    z = np.linspace(base_c(0)+.004, topo_c(0)-.004, 70); c = SUP(sg*.0092/r_esp(0, z), z, -.0002); macio.add(*fita(c, normais(c, z), .0165, .0021), mi=2)
    for dx in (.0022, .0162): c = SUP(sg*dx/r_esp(0, z[2:-2]), z[2:-2], .0021); v, f = pontos(c, normais(c, z[2:-2])); macio.add(v, f, mi=1)
for z0 in np.linspace(base_c(0)+.022, topo_c(0)-.020, 5):
    rr = duro.r+1; duro.r += 1; c0 = SUP(0., z0, .0022); n0 = normais(c0[None], np.array([z0]))[0]
    x = np.linspace(-.0175, .0175, 25); c = SUP(x/r_esp(0, z0), np.full(25, z0), .0020); n = normais(c, np.full(25, z0)); L_ = .0085*(1-.42*np.exp(-(x/.0042)**2))*(1-.55*sstep(.0125, .0175, np.abs(x)))
    duro.add(*fita(c, n, L_, .0019), rot=rr)
    for xx in (-.0122, .0122): p = SUP(xx/r_esp(0, z0), z0, .0038); duro.add(*rebite(p, n0, .0026), rot=rr)
    duro.add(*toro(c0+n0*.0036, n0, .0046, .0011, 28, 8), rot=rr); duro.add(*revolver(c0+n0*.0014, n0, [(.0030, 0), (.0030, .0022), (.0022, .0036), (0, .0041)], 16), rot=rr)
# amarração das costas
zz = np.linspace(base_c(pi)+.014, topo_c(pi)-.014, 10); il = {}
for sg in (-1, 1):
    for i, z in enumerate(zz):
        tt = pi-sg*.0205/r_esp(pi, z); p = SUP(tt, z, .0010); n = normais(p[None], np.array([z]))[0]; duro.add(*ilhos(p, n, .0038)); il[sg, i] = p+n*.0012
    z = np.linspace(base_c(pi)+.004, topo_c(pi)-.004, 60)
    for dx in (.0142, .0268): c = SUP(pi-sg*dx/r_esp(pi, z), z, .0002); v, f = pontos(c, normais(c, z)); macio.add(v, f, mi=1)
for i in range(9):
    for sg in (-1, 1):
        a, b = il[sg, i], il[-sg, i+1]; t_ = np.linspace(0, 1, 14); c = a+(b-a)*t_[:, None]; c[:, 1] += (.0022+.0016*(sg > 0))*np.sin(t_*pi)**.6; macio.add(*tubo(c, .00155, 7), mi=3)
a, b = il[-1, 9], il[1, 9]; macio.add(*tubo(bezier([a, (a+b)/2+[0, .002, 0], b], 8), .00155, 7), mi=3)
p0 = (il[1, 0]+il[-1, 0])/2+np.array([0, .004, -.004])      # laço
for sg in (-1, 1):
    macio.add(*tubo(bezier([il[sg, 0], p0+[sg*.006, .003, .001], p0], 8), .00155, 7), mi=3)
    macio.add(*tubo(bezier([p0, p0+[sg*.018, .007, .012], p0+[sg*.036, .008, .004], p0+[sg*.034, .008, -.012], p0+[sg*.014, .008, -.006], p0+[0, .003, 0]], 12), .00155, 7), mi=3)
    macio.add(*tubo(bezier([p0, p0+[sg*.008, .014, -.028], p0+[sg*.017, .032, -.060], p0+[sg*.015, .049, -.098]], 14), .00155, 7), mi=3)
    macio.add(*tubo(np.linspace(p0+[sg*.015, .049, -.098], p0+[sg*.0145, .052, -.112], 6), .0021, 8), mi=4)
macio.add(*tubo(np.linspace(p0+[-.004, .005, 0], p0+[.004, .005, 0], 6), .0036, 9), mi=3)
macio.objeto('Espartilho · vivos e costuras', [VV, LINHA, OX, CORD, MT], COL, C, True); duro.objeto('Espartilho · metais', [MT], COL, C)
# ===================================================== bojo de cetim + renda
dec = lambda th: 1.302+.022*np.exp(-((ab(th)-.62)/.34)**2)-.006*np.exp(-(ab(th)/.16)**2)+.006*sstep(1.2, 1.6, ab(th))-.022*sstep(1.9, 2.9, ab(th))
nu, nv = 480, 64; th = np.arange(nu)*2*pi/nu-pi; tv = np.linspace(0, 1, nv)[:, None]; Z = (topo_c(th)-.016)[None]*(1-tv)+dec(th)[None]*tv; TH2 = np.broadcast_to(th, Z.shape)
Rb = rb_(TH2, Z); mist = 1-sstep(0, .30, tv); Rb = Rb*(1-mist)+np.maximum(Rb, r_esp(TH2, Z)-.0062)*mist*0+Rb*mist
o = grade(pos(TH2, Z, Rb+.0022), nu, nv, True, None, 'Bojo · cetim', COL); o.data.materials.append(CET); C.prender(o)
circ = 2*pi*.135; uv = np.stack((TH2/(2*pi)*5, (Z-1.2)/(circ/5)), -1)
o = grade(pos(TH2, Z, Rb+.0040), nu, nv, True, uv, 'Bojo · renda', COL); o.data.materials.append(REN); C.prender(o)


def barrado(pts_fn, n, nv, rep, nome, fechado=True, vmax=.88, inv=False):
    """pts_fn(u[0..1], w[0..1]) → (n,3); w=0 na borda reta, 1 na ponta dos bicos"""
    u = np.arange(n)/n if fechado else np.linspace(0, 1, n); P = np.stack([pts_fn(u, w) for w in np.linspace(0, 1, nv)]); W = np.linspace(0, 1, nv)[:, None]
    uv = np.stack((np.broadcast_to(u*rep/3, (nv, n)), np.broadcast_to(1-W*vmax, (nv, n))), -1)
    o = grade(P, n, nv, fechado, uv, nome, COL); o.data.materials.append(BAR); C.prender(o); return o


alt_ = .046
def decote(u, w):
    th = u*2*pi-pi; z = dec(th)-.027+alt_*w*(1-.12*np.exp(-(ab(th)/.12)**2)); return pos(th, z, rs_(th, z)*(w > .55)+rb_(th, z)*(w <= .55)+.0056-.0030*w)
barrado(decote, 720, 14, 27, 'Barrado · decote')
cb = Lote()
for sg in (-1, 1):
    z = np.linspace(topo_c(.55)+.004, dec(.62)-.030, 50); tt = sg*np.linspace(.50, .64, 50); c = pos(tt, z, rb_(tt, z)+.0046); cb.add(*tubo(c, .0009, 7), mi=0)
    v, f = pontos(c+normais(c, z)*.0002, normais(c, z), r=.0002); cb.add(v, f, mi=1)
cb.objeto('Bojo · costuras', [CET, LINHA], COL, C, True)
# ===================================================== mangas
bones = bpy.data.objects['Ânima · XP32'].data.bones; H = lambda n: np.array(bones[n].head_local)
lotes_m = Lote()
for L, sg in (('L', 1), ('R', -1)):
    c = L.lower(); A, B, D = H(f'NPC {L} UpperArm [{c}Uar]') if f'NPC {L} UpperArm [{c}Uar]' in bones else H(f'NPC {L} UpperArm [{L}Uar]'), H(f'NPC {L} Forearm [{L}Lar]') if f'NPC {L} Forearm [{L}Lar]' in bones else H(f'NPC {L} Forearm [{c}Lar]'), H(f'NPC {L} Hand [{L}Hnd]') if f'NPC {L} Hand [{L}Hnd]' in bones else H(f'NPC {L} Hand [{c}Hnd]')
    eixo = bezier([A, A*.5+B*.5, B, B*.5+D*.5, D, D+(D-B)*.18], 40); s = np.concatenate(([0], np.cumsum(np.linalg.norm(np.diff(eixo, axis=0), axis=1))))
    t_, u_, w_ = quadro(eixo, ref=(sg*.75, 0, .66))    # u ≈ lado de fora do braço
    ate = lambda q, M: np.column_stack([np.interp(q, s, M[:, k]) for k in range(3)])
    fim = s[-1]-.028; NA, NS = 160, 150; ang = np.arange(NA)*2*pi/NA
    qs = np.linspace(.02, fim+.05, 130); O, U_, W_ = ate(qs, eixo), ate(qs, u_), ate(qs, w_); U_ /= np.linalg.norm(U_, axis=1)[:, None]; W_ /= np.linalg.norm(W_, axis=1)[:, None]
    RA = np.zeros((130, 72)); aa = np.arange(72)*2*pi/72
    for i in range(130):
        lim = .064-.022*sstep(.10, .34, qs[i])
        for k, a in enumerate(aa):
            d = U_[i]*math.cos(a)+W_[i]*math.sin(a); h = C.raio(O[i], d, .2)[0]; RA[i, k] = min(np.linalg.norm(h-O[i]) if h is not None else lim, lim)
    RA = gauss(gauss(RA, 1.0, 1, True), 1.4, 0, False)

    def braco(a, q, e):
        x = (a % (2*pi))/(2*pi)*72; y = np.clip((q-qs[0])/(qs[-1]-qs[0])*129, 0, 128.999); i, j = np.floor(x).astype(int), np.floor(y).astype(int); fx, fy = x-i, y-j
        r = (RA[j, i % 72]*(1-fx)+RA[j, (i+1) % 72]*fx)*(1-fy)+(RA[j+1, i % 72]*(1-fx)+RA[j+1, (i+1) % 72]*fx)*fy+e
        o_, uu, ww = ate(q, eixo), ate(q, u_), ate(q, w_); return o_+uu/np.linalg.norm(uu, axis=1)[:, None]*(np.cos(a)*r)[:, None]+ww/np.linalg.norm(ww, axis=1)[:, None]*(np.sin(a)*r)[:, None]

    ini = lambda a: .055-.026*np.cos(a)        # fora sobe no deltoide, dentro começa na axila
    raio_m = lambda q: np.interp(q, qs, RA.mean(1)); vq = np.concatenate(([0], np.cumsum(np.diff(qs)/(2*pi*(raio_m(qs[1:])+.002)))))
    P, UV = [], []
    for v in np.linspace(0, 1, NS):
        q = ini(ang)*(1-v)+fim*v
        dob = .0011*np.sin(q*210+np.cos(ang)*2.2+1.1*np.sin(ang*2))*np.exp(-((q-.258)/.030)**2)+.0009*np.sin(q*260+ang)*np.exp(-((q-fim+.02)/.03)**2)
        P.append(braco(ang, q, .0021+dob)); UV.append(np.column_stack((ang/(2*pi), np.interp(q, qs, vq))))
    o = grade(np.stack(P), NA, NS, True, np.stack(UV), f'Manga · renda {L}', COL); o.data.materials.append(REN); C.prender(o)
    tx = lambda q0, h, e0, e1, sobe: (lambda u, w: braco(u*2*pi, q0(u*2*pi)+(-h*w if sobe else h*w), e0+(e1-e0)*w))
    barrado(tx(lambda a: ini(a)+.026, .046, .0040, .0016, True), 360, 12, 9, f'Barrado · ombro alto {L}')
    barrado(tx(lambda a: ini(a)+.010, .052, .0044, .0066, False), 360, 12, 9, f'Barrado · ombro baixo {L}')
    barrado(tx(lambda a: np.full_like(a, fim-.020), .046, .0036, .0062, False), 260, 12, 6, f'Barrado · punho {L}')
    a = np.linspace(0, 2*pi, 90, endpoint=False)
    lotes_m.add(*tubo(braco(a, np.full(90, fim-.018), .0040), .0011, 7, True), mi=0)
lotes_m.objeto('Mangas · vivo de cetim', [CET], COL, C, True)
# corpo visível: cabeça, pescoço, colo acima do decote, ombros, braços e mãos. O que fica sob a roupa sai da malha.
b = C.base; r = np.hypot(b[:, 0], b[:, 1]-yc(b[:, 2])); tt = np.arctan2(b[:, 0], -(b[:, 1]-yc(b[:, 2])))
braco_ = C.M[:, [i for i, n in enumerate(C.nomes) if any(k in n for k in ('UpperArm', 'Forearm', 'Hand', 'Finger'))]].sum(1) > .5
ver = braco_ | (b[:, 2] > dec(tt)-.022)
g = C.o.vertex_groups.get('Visível') or C.o.vertex_groups.new(name='Visível'); g.add([int(i) for i in np.where(ver)[0]], 1, 'REPLACE')
mk = C.o.modifiers.new('Pele sob a roupa', 'MASK'); mk.vertex_group = 'Visível'; C.o.modifiers.move(len(C.o.modifiers)-1, 0)
salvar('07-tronco.blend')
