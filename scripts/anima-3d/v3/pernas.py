"""Etapa 8 — calça de couro com vivos e amarração lateral, cinto com argola, correntes e botas de plataforma."""
import sys
from pathlib import Path
sys.path.insert(0, str(Path(__file__).parent))
from pecas import *
abrir(args()[0] if args() else '05-olhos.blend')
C = Corpo(2); COL = colecao('02 · Roupa'); pi = math.pi; rng = np.random.default_rng(9)
PR = couro('Couro preto', (.0105, .0095, .0110), .42, 10, .00032, .14, .05); BT = couro('Couro das botas', (.0085, .0078, .0088), .34, 8, .00026, .13, .12)
VV = couro('Vivo rubi', (.085, .006, .014), .36, 16, .0002, .1, .1); OX = couro('Couro oxblood', (.040, .0055, .0095), .47, 11, .00026, .12, .0)
MT = metal(); LINHA = material('Linha vinho', (.10, .012, .022), .6); LP = material('Linha preta', (.03, .028, .03), .6); CORD = material('Cordão', (.012, .010, .012), .5); CV = material('Cordão vinho', (.055, .004, .010), .5)
BOR = material('Borracha', (.0065, .006, .007), .55)
bones = bpy.data.objects['Ânima · XP32'].data.bones
osso = lambda ini: np.array(next(b for b in bones if b.name.startswith(ini)).head_local)
# ============================================================ calça: superfície do corpo sob tensão
arm = [m for m in C.o.modifiers if m.type == 'ARMATURE'][0]; ss = [m for m in C.o.modifiers if m.type == 'SUBSURF'][0]; arm.show_viewport = False; l0 = ss.levels; ss.levels = 2
for m in C.o.modifiers:
    if m.type == 'MASK': m.show_viewport = False
dg = bpy.context.evaluated_depsgraph_get(); dg.update(); me = C.o.evaluated_get(dg).to_mesh(); F = [tuple(p.vertices) for p in me.polygons]; arm.show_viewport = True; ss.levels = l0
for m in C.o.modifiers:
    if m.type == 'MASK': m.show_viewport = True
V = C.V.copy(); braco = C.pesos  # noqa
Zt = lambda x, y: 1.028-.016*np.exp(-(x/.07)**2)*(y < 0)
mao = np.abs(V[:, 0]) > .245
dentro = (V[:, 2] > .062) & (V[:, 2] < Zt(V[:, 0], V[:, 1])) & ~mao
Fk = [f for f in F if all(dentro[i] for i in f)]; us = np.unique(np.concatenate([np.array(f) for f in Fk])); mp = -np.ones(len(V), int); mp[us] = np.arange(len(us)); Fk = [tuple(mp[i] for i in f) for f in Fk]; P = V[us].copy(); N = C.N[us].copy()
E = np.array(sorted({tuple(sorted((f[i], f[(i+1) % len(f)]))) for f in Fk for i in range(len(f))})); gr = np.bincount(E.ravel(), minlength=len(P))[:, None]
cnt = {}
for f in Fk:
    for i in range(len(f)): k = tuple(sorted((f[i], f[(i+1) % len(f)]))); cnt[k] = cnt.get(k, 0)+1
bd = np.zeros(len(P), bool); bd[[i for k, c in cnt.items() if c == 1 for i in k]] = True


def lap(X):
    S = np.zeros_like(X); np.add.at(S, E[:, 0], X[E[:, 1]]); np.add.at(S, E[:, 1], X[E[:, 0]]); return S/gr


B0 = P.copy(); X = P+N*.0032
conc = (np.abs(P[:, 0]) < .030) & (P[:, 2] > .835) & (P[:, 2] < .99)      # só no encontro das pernas e entre os glúteos: mais largo que isto vira um arco
ponte = sstep(.838, .868, P[:, 2])*(1-sstep(.945, .985, P[:, 2]))*(1-sstep(.085, .135, np.abs(P[:, 0])))*(1-sstep(-.045, -.005, P[:, 1]))      # frente: o couro passa reto sobre a dobra da coxa
for it in range(150):
    L_ = lap(X); w = np.maximum(np.where(conc, .55, .30), .92*ponte)[:, None]; w[bd] = 0; X = X+(L_-X)*w
    if it % 3 == 2:
        d = ((X-B0)*N).sum(1); falta = np.maximum(0, np.where(conc, .0012, .0028)-d); X += N*(falta*(1-.45*ponte))[:, None]*.9
sg = np.where(P[:, 0] < 0, -1., 1.); KN, TH_, AN = osso('NPC L Calf'), osso('NPC L Thigh'), osso('NPC L Foot')
eixo_x = lambda z: np.interp(z, [AN[2], KN[2], TH_[2]], [AN[0], KN[0], TH_[0]]); eixo_y = lambda z: np.interp(z, [AN[2], KN[2], TH_[2]], [AN[1], KN[1]+.0, TH_[1]-.005])
z = P[:, 2]; ang = np.arctan2(sg*P[:, 0]-eixo_x(z), -(P[:, 1]-eixo_y(z)))       # 0 frente, + para fora
crista = lambda t: 1-2*np.abs(np.sin(t))**.75
h = np.zeros(len(P)); h += .0016*crista(z*52+2.2*np.sin(ang*.9+sg*.7)+ang*1.7)*np.exp(-((z-.60)/.055)**2)*sstep(.2, 1.2, np.abs(ang))
at = 1-sstep(.4, 1.6, np.abs(np.abs(ang)-pi)); h += .0021*crista(z*105+1.6*np.cos(ang*1.5+sg)+.6*np.sin(ang*3))*np.exp(-((z-KN[2])/.050)**2)*(.35+.65*at)       # atrás do joelho
h += .0016*crista(z*88+ang*1.3*1+.5*np.sin(z*40+sg*2))*np.exp(-((z-.405)/.032)**2)                                                                              # acúmulo sobre a bota
r2 = np.hypot((np.abs(P[:, 0])-.055)/.075, (z-.875)/.055); h += .0005*crista((z-.86)*62+np.abs(P[:, 0])*58+sg*.6)*np.exp(-r2**2)*(P[:, 1] < -.02)                 # virilha: dobras em leque
h += .0013*crista((z-.80)*70-np.abs(P[:, 0])*35)*np.exp(-((z-.800)/.028)**2)*(P[:, 1] > .0)                                                                      # abaixo do glúteo
h += .0007*np.sin(z*46+3*np.sin(ang+sg))*np.sin(ang*2+z*11)
Nn = lap(N); Nn /= np.linalg.norm(Nn, axis=1)[:, None]; X = X+Nn*h[:, None]; X[~bd] = (X*.6+lap(X)*.4)[~bd]
X = X-Nn*(.0045*sstep(1.000, 1.012, z))[:, None]      # o cós some sob o espartilho
X[X[:, 2] < .074, 2] = .074      # barra reta no tornozelo (aparece com os pés descalços)
cal = malha('Calça · couro', X, Fk, COL); cal.data.materials.append(PR); C.prender(cal)
sb = cal.modifiers.new('Superfície', 'SUBSURF'); sb.levels = 0; sb.render_levels = 1
so = cal.modifiers.new('Espessura', 'SOLIDIFY'); so.thickness = .0018; so.offset = -1
bv = BVHTree.FromPolygons([tuple(v) for v in X], [t for f in Fk for t in ((f[0], f[1], f[2]), (f[0], f[2], f[3]))] if all(len(f) == 4 for f in Fk) else Fk)


def sup(s, a, z, e=0.):
    """ponto da calça na perna s, ângulo a (0 frente, + fora) e altura z"""
    a, z = np.broadcast_arrays(np.asarray(a, float), np.asarray(z, float)); out, no = [], []
    for ai, zi in zip(a.ravel(), z.ravel()):
        o = np.array([s*eixo_x(zi), eixo_y(zi), zi]); d = np.array([s*math.sin(ai), -math.cos(ai), 0]); far = o+d*.30
        hit = bv.ray_cast(Vector(o), Vector(d), .3); p, n = (np.array(hit[0]), np.array(hit[1])) if hit[0] is not None else (o+d*.09, d)
        if n@d < 0: n = -n
        out.append(p+n*e); no.append(n)
    return np.array(out), np.array(no)


mac, dur = Lote(), Lote()


def linha(s, pts, r=.0016, vivo=True, pesp=True, n=16):
    q = bezier(np.array(pts), n); c, no = sup(s, q[:, 0], q[:, 1], .0004); c[1:-1] = c[1:-1]*.5+(c[:-2]+c[2:])*.25
    if vivo: mac.add(*tubo(c, r, 8), mi=0)
    if pesp:
        t = np.gradient(c, axis=0); t /= np.linalg.norm(t, axis=1)[:, None]; b = np.cross(t, no)
        for k in ((-.0045, .0045) if vivo else (-.0022, .0022)):
            cc = np.array([(lambda h_: np.array(h_[0])+nn*.0003)(bv.find_nearest(Vector(p))) for p, nn in zip(c+b*k, no)]); v, f = pontos(cc, no, mi := .0036); mac.add(v, f, mi=1 if vivo else 2)


for s in (-1, 1):
    linha(s, [(-.28, 1.000), (-.18, .93), (-.10, .84), (-.02, .74), (.20, .672), (.60, .622), (1.02, .594), (1.34, .586)])                  # frente → lateral
    linha(s, [(.46, 1.003), (.49, .955), (.57, .910), (.80, .872), (1.27, .858)])                                                                         # bolso
    linha(s, [(-1.42, .566), (-.95, .556), (-.40, .546), (.20, .546), (.80, .562), (1.34, .586), (1.66, .592), (1.95, .600)], r=.0014, n=26); linha(s, [(-1.42, .428), (-.55, .438), (.0, .444), (.6, .440), (1.3, .432), (2.38, .430)], vivo=False)
    linha(s, [(1.95, .60), (2.2, .52), (2.35, .45), (2.4, .385)]); linha(s, [(2.05, 1.004), (2.35, .93), (2.62, .84), (2.75, .74), (2.6, .64), (2.2, .60), (1.95, .60)])
    linha(s, [(-1.45, .80), (-1.40, .66), (-1.42, .52), (-1.45, .39)], vivo=False)
    linha(s, [(-3.14, .0765), (-1.6, .0765), (0, .0765), (1.6, .0765), (3.14, .0765)], r=.0015, pesp=False, n=40); linha(s, [(-3.14, .092), (-1.6, .092), (0, .092), (1.6, .092), (3.14, .092)], vivo=False, n=40)      # barra
    # amarração lateral: painel vinho, ilhoses e cordão em X
    zz = np.linspace(.935, .640, 40); cen, no = sup(s, np.full(40, 1.52), zz, .0002); t = np.gradient(cen, axis=0); t /= np.linalg.norm(t, axis=1)[:, None]; b = np.cross(t, no)
    cola = lambda p, n_, e: np.array([(lambda h_: np.array(h_[0])+nn*e)(bv.find_nearest(Vector(q))) for q, nn in zip(p, n_)])
    lg = .021*np.sin(np.clip(np.linspace(0, pi, 40), .28, pi-.28))**.35
    gridp = np.stack([cola(cen+b*(lg*k)[:, None], no, .0010) for k in np.linspace(-1, 1, 9)], 1); f = [(i*9+j, i*9+j+1, (i+1)*9+j+1, (i+1)*9+j) for i in range(39) for j in range(8)]; mac.add(gridp.reshape(-1, 3), f, mi=3)
    for k in (-1, 1):
        c = cola(cen+b*(lg*k)[:, None], no, .0014); mac.add(*tubo(c, .0018, 8), mi=0); v, f = pontos(cola(cen+b*((lg+.0125)*k)[:, None], no, .0003), no); mac.add(v, f, mi=1)
    ii = np.linspace(2, 37, 9).astype(int); pt = {}
    for k in (-1, 1):
        q = cola(cen[ii]+b[ii]*((lg[ii]+.0068)*k)[:, None], no[ii], .0006)
        for j in range(9): dur.add(*ilhos(q[j], no[ii[j]], .0036)); pt[k, j] = q[j]+no[ii[j]]*.0013
    for j in range(8):
        for k in (-1, 1):
            x = np.linspace(0, 1, 12)[:, None]; c = pt[k, j]*(1-x)+pt[-k, j+1]*x+no[ii[j]]*((.0022+.0014*(k > 0))*np.sin(x*pi)**.6); mac.add(*tubo(c, .00145, 7), mi=4)
    p0 = (pt[1, 8]+pt[-1, 8])/2+no[-1]*.003
    for k in (-1, 1):
        mac.add(*tubo(bezier([pt[k, 8], p0], 8), .00145, 7), mi=4); q = p0+np.array([0, k*.010, -.05]); q2 = p0+np.array([0, k*.013, -.085]); mac.add(*tubo(bezier([p0, (p0+q)/2+no[-1]*.002+np.array([0, k*.004, 0]), q+no[-1]*.001, q2], 10), .00145, 7), mi=4); mac.add(*tubo(np.linspace(q2, q2+[0, 0, -.012], 5), .0019, 7), mi=5)
# braguilha
zz = np.linspace(.992, .848, 48); fr = np.array([np.array(bv.ray_cast(Vector((.0, -1, a)), Vector((0, 1, 0)))[0]) for a in zz]); nf = np.tile([0, -1., 0], (48, 1)); v, f = pontos(fr+[.0, -.0004, 0], nf); mac.add(v, f, mi=2)
q = bezier([(.020, .992), (.021, .94), (.018, .905), (.002, .880)], 14); c = np.array([np.array(bv.ray_cast(Vector((a, -1, b_)), Vector((0, 1, 0)))[0]) for a, b_ in q]); v, f = pontos(c+[0, -.0004, 0], np.tile([0, -1., 0], (len(c), 1))); mac.add(v, f, mi=2)
mac.objeto('Calça · vivos e costuras', [VV, LINHA, LP, OX, CV, MT], COL, C, True); dur.objeto('Calça · ilhoses', [MT], COL, C)
# ============================================================ cinto
cin, cm = Lote(), Lote(); T = np.linspace(-pi, pi, 220, endpoint=False)
yc_ = -.030; zc = lambda t: .992-.017*np.cos(t)*0-.013*np.exp(-(t/.55)**2)


def volta(t, z, e):
    out = []
    for a, zi in zip(np.atleast_1d(t), np.broadcast_to(z, np.shape(np.atleast_1d(t)))):
        o = np.array([0, yc_, zi]); d = np.array([math.sin(a), -math.cos(a), 0]); hh = bv.ray_cast(Vector(o+d*.5), Vector(-d), .5); r = .5-np.linalg.norm(np.array(hh[0])-(o+d*.5)) if False else (np.linalg.norm(np.array(hh[0])-o) if hh[0] is not None else .17); out.append(r)
    return np.array(out)


Rm = np.maximum(volta(T, zc(T)+.012, 0), volta(T, zc(T)-.014, 0)); k = np.exp(-.5*(np.arange(-9, 10)/3.5)**2); k /= k.sum(); Rm = np.convolve(np.concatenate((Rm[-9:], Rm, Rm[:9])), k, 'valid')
pc = lambda t, e=0., dz=0.: (lambda r: np.column_stack((np.sin(t)*r, yc_-np.cos(t)*r, zc(t)+dz)))(np.interp(t, np.append(T, pi), np.append(Rm, Rm[0]))+e)
nc = lambda t: np.column_stack((np.sin(t), -np.cos(t), np.zeros(len(t))))
cin.add(*fita(pc(T, .0016), nc(T), .038, .0036, True), mi=0)
for dz in (-.0155, .0155): c = pc(np.append(T, T[0]+2*pi*0), .0054, dz); v, f = pontos(c, nc(np.append(T, T[0]))); cin.add(v, f, mi=1)
for a in (-2.6, -1.75, -.85, .85, 1.75, 2.6):       # passadores
    zz = np.linspace(-.026, .026, 15); c = np.array([pc(np.array([a]), .0062-.0052*(abs(q)/.026)**4, q)[0] for q in zz]); cin.add(*fita(c, np.tile(nc(np.array([a])), (15, 1)), .011, .0020), mi=0)
f0 = pc(np.array([0.]), .0072)[0]; n0 = np.array([0, -1., 0])
rr = 9001; cm.add(*toro(f0+[0, -.0012, 0], n0, .0245, .0030, 48, 12), rot=rr); cm.add(*toro(f0+[0, -.0012, 0], n0, .0198, .0009, 48, 8), rot=rr); cm.add(*tubo(np.linspace(f0+[-.027, -.004, 0], f0+[.026, -.004, 0], 10), .0021, 8), rot=rr)
for x in (.040, .056, .072): cm.add(*ilhos(pc(np.array([x/.13]), .0052)[0], nc(np.array([x/.13]))[0], .0033))
for a in (-.36, -.52): cm.add(*rebite(pc(np.array([a]), .0052)[0], nc(np.array([a]))[0], .0036))
for a in np.concatenate((np.linspace(1.05, 1.6, 4), np.linspace(1.95, 2.45, 4))):
    for s in (-1, 1): cm.add(*rebite(pc(np.array([s*a]), .0052)[0], nc(np.array([s*a]))[0], .0030))
# correntes: duas quedas no quadril direito dela
A_, B_ = pc(np.array([-.62]), .0075, -.021)[0], pc(np.array([-1.92]), .0075, -.021)[0]
for p, a in ((A_, -.62), (B_, -1.92)): cm.add(*toro(p+[0, 0, -.004], nc(np.array([a]))[0], .0085, .0015, 28, 8))
for q_, (qd, fora_) in enumerate(((.055, .004), (.098, .006))):
    x = np.linspace(0, 1, 60); aa = -.62+(-1.92+.62)*x; zz = A_[2]-.012-qd*(1-(np.cosh((x-.5)*3.2)-1)/(math.cosh(1.6)-1)); pt = np.array([(lambda o, d: (np.array(h_[0]) if (h_ := bv.ray_cast(Vector(o+d*.4), Vector(-d), .4))[0] is not None else o+d*.17)+d*(.0052+fora_*.4))(np.array([0, yc_, zi]), np.array([math.sin(ai), -math.cos(ai), 0])) for ai, zi in zip(aa, zz)])
    d_ = nc(aa); r_ = ((pt-[0, yc_, 0])*d_).sum(1); r_ = np.maximum(r_, np.convolve(np.pad(r_, 6, 'edge'), np.ones(13)/13, 'valid')); pt[:, :2] = (np.array([0, yc_])+d_[:, :2]*r_[:, None]); corrente(cm, pt, .0074, L=.0102, W=.0068, r=.00115)
cin.objeto('Cinto · couro', [PR, LP], COL, C, True); cm.objeto('Cinto · metais e correntes', [MT], COL, C)
# ============================================================ botas
def prof(p, pts): pts = np.array(pts, float); q = np.linspace(0, 1, len(pts)); return np.column_stack([np.interp(p, np.linspace(0, 1, len(b_)), b_) for b_ in bezier(pts, 20).T])


ZG = -.094         # chão
for s, L in ((1, 'L'), (-1, 'R')):
    bm, bd_ = Lote(), Lote(); ax_ = lambda z: s*eixo_x(z)
    ZS = np.linspace(.402, .100, 46); fr_, tr_, me_ = [], [], []
    for z_ in ZS:
        o = np.array([ax_(z_), eixo_y(z_)+.006, z_]); g = lambda d: np.array((C.raio(o, d, .2)[0]))
        a_, b_, c_, d_ = g((0, -1, 0)), g((0, 1, 0)), g((1, 0, 0)), g((-1, 0, 0)); fr_.append(a_[1]); tr_.append(b_[1]); me_.append((c_[0], d_[0]))
    fr_, tr_, me_ = np.array(fr_), np.array(tr_), np.array(me_); sua = lambda v: np.convolve(np.pad(v, 5, 'edge'), np.ones(11)/11, 'valid')
    fr_, tr_ = sua(fr_)-.0085, sua(tr_)+.0085; lx, rx = sua(me_[:, 0])+.0085, sua(me_[:, 1])-.0085; meia = np.maximum((lx-rx)/2, .040); cx = (lx+rx)/2
    ya, yb = fr_[-1], tr_[-1]; NF = 74; p = np.linspace(0, 1, NF)
    topo_p = prof(p, [(ya, .100), (ya-.006, .078), (ya-.030, .056), (ya-.062, .038), (ya-.094, .025), (ya-.122, .018), (ya-.146, .006), (ya-.1605, -.006)])
    base_p = prof(p, [(yb, .100), (yb+.010, .060), (yb+.012, .012), (yb-.012, -.012), (yb-.055, -.020), (yb-.105, -.032), (yb-.160, -.036), (ya-.1605, -.036)])
    # bico: calota — altura e largura fecham juntas no mesmo arco
    pb = .72; ib = int(round(pb*(NF-1))); xb = np.clip((p-p[ib])/(1-p[ib]), 0, .992); ang_b = xb*pi/2; esc_b = np.cos(ang_b)**.62; ponta_y = ya-.1605; zb = base_p[ib, 1]; inc = (topo_p[ib, 1]-topo_p[ib-4, 1])/(topo_p[ib, 0]-topo_p[ib-4, 0])
    for P_, topo_ in ((topo_p, True), (base_p, False)):
        y_ = P_[ib, 0]+(ponta_y-P_[ib, 0])*np.sin(ang_b); alt_ = topo_p[ib, 1]-zb+inc*(y_-P_[ib, 0])*.8; k_ = p > p[ib]; z_ = zb+(alt_*esc_b if topo_ else .010*(1-esc_b)); P_[k_] = np.column_stack((y_, z_))[k_]
    larg = np.interp(p, [0, .12, .28, .45, .62, .78, .88, 1.], [meia[-1], .040, .0395, .0415, .0480, .0492, .0478, .0450]); kg = np.exp(-.5*(np.arange(-9, 10)/3.5)**2); kg /= kg.sum(); larg = np.convolve(np.pad(larg, 9, 'edge'), kg, 'valid'); larg = np.where(p > p[ib], larg[ib]*np.cos(ang_b)**.60, larg); cxf = cx[-1]+s*np.interp(p, [0, .3, .7, 1], [0, .001, .006, .004])
    Tp = np.vstack((np.column_stack((fr_, ZS)), topo_p[1:])); Bp = np.vstack((np.column_stack((tr_, ZS)), base_p[1:])); Wd = np.concatenate((meia, larg[1:])); Cx = np.concatenate((cx, cxf[1:])); NR = len(Tp); NA = 128; an = np.arange(NA)*2*pi/NA
    pe = np.clip((np.arange(NR)-46)/(NF-1), 0, 1); G = np.empty((NR, NA, 3)); q = 2.25+.35*pe
    for i in range(NR):
        ca, sa = np.cos(an), np.sin(an); se = lambda x: np.sign(x)*np.abs(x)**(2/q[i]); m_ = (Tp[i]+Bp[i])/2; hv = (Tp[i]-Bp[i])/2; yz = m_+hv*se(ca)[:, None]
        w_ = Wd[i]*(1+.10*pe[i]*np.clip(-ca, 0, 1)*(1-pe[i]**6)); G[i, :, 0] = Cx[i]+w_*se(sa); G[i, :, 1:] = yz
    # rugas do tornozelo e costura da biqueira
    c0 = G.mean(1, keepdims=True); dr = G-c0; dr /= np.linalg.norm(dr, axis=2, keepdims=True)+1e-9; ii = np.arange(NR)[:, None]; zmed = (Tp[:, 1]+Bp[:, 1])[:, None]/2
    ru = .0021*crista(ii*.62+1.2*np.sin(an*2+s)+.5*np.sin(an*3))*np.exp(-((ii-45)/9.)**2)+.0009*crista(ii*.42+np.cos(an))*np.exp(-((ii-28)/10.)**2); biq = np.exp(-((pe[:, None]-.665-.02*np.cos(an))/.006)**2); G = G+dr*(ru-.0011*biq+.0011*(pe[:, None] > .672))[..., None]
    # mais anéis: interpola para superfície lisa
    o = grade(G, NA, NR, True, None, f'Bota · cano {L}', COL); o.data.materials.append(BT); x = o.modifiers.new('Sup', 'SUBSURF'); x.levels = 1; x.render_levels = 2; C.prender(o)
    bvb = BVHTree.FromPolygons([tuple(v) for v in G.reshape(-1, 3)], [(i*NA+k, i*NA+(k+1) % NA, (i+1)*NA+(k+1) % NA, (i+1)*NA+k) for i in range(NR-1) for k in range(NA)])
    def anel(i, e=0., n=120):
        x = np.linspace(0, NA, n, endpoint=False); j = np.floor(x).astype(int); f_ = (x-j)[:, None]; i0 = int(i); fi = i-i0; g_ = G[i0]*(1-fi)+G[min(i0+1, NR-1)]*fi; c = g_[j % NA]*(1-f_)+g_[(j+1) % NA]*f_; n_ = c-c.mean(0); n_ -= 0; n_ /= np.linalg.norm(n_, axis=1)[:, None]; return c+n_*e, n_
    c, n_ = anel(0.2); bm.add(*tubo(c, .0034, 10, True), mi=1)
    # tiras com fivela: duas no alto, uma no tornozelo
    for i, lg in ((3.5, .024), (10.5, .024), (47., .021)):
        c, n_ = anel(i, .0008, 160); cs = np.stack([np.convolve(np.pad(c[:, k_], 5, 'wrap'), np.ones(11)/11, 'valid') for k_ in range(3)], 1); r0 = np.linalg.norm(c-c.mean(0), axis=1); cs = cs+n_*np.maximum(0, ((c-cs)*n_).sum(1))[:, None]; bm.add(*fita(cs, n_, lg, .0032, True), mi=0)
        k_ = int(np.argmin(np.linalg.norm(n_-np.array([s*.80, -.60, 0]), axis=1))); t = cs[(k_+1) % 160]-cs[k_-1]; bd_.add(*fivela(cs[k_]+n_[k_]*.0034, n_[k_], t, .026, lg+.013, .0024))
        for dd in (9, 14): bd_.add(*ilhos(cs[(k_+dd) % 160]+n_[(k_+dd) % 160]*.0032, n_[(k_+dd) % 160], .0026))
        for dk in (-6,): bm.add(*fita(np.array([cs[(k_+dk) % 160]+n_[(k_+dk) % 160]*(.0036)+np.array([0, 0, z_]) for z_ in np.linspace(-lg/2-.001, lg/2+.001, 7)]), np.tile(n_[(k_+dk) % 160], (7, 1)), .008, .0016), mi=0)
    # cadarço frontal: língua, ilhoses e cordão
    idx = np.array([i for i in np.linspace(15.5, 43, 9)]+[i for i in np.linspace(50, 82, 7)]); pts_ = {}
    for j, i in enumerate(idx):
        c, n_ = anel(i, 0, 256)
        for k_ in (-1, 1):
            w = .0125 if i < 46 else .0125+.003*(i-50)/30; sel = int(np.argmin(np.abs((c[:, 0]-c[0, 0])-k_*w)+10*(n_[:, 1] > .2)*(i < 46)+((c[:, 2] < c[:, 2].mean())*10 if i >= 46 else 0))); p_ = c[sel]; l_, nn, _, _ = bvb.find_nearest(Vector(p_)); nn = np.array(nn); nn *= np.sign(nn@n_[sel]) or 1; bd_.add(*ilhos(p_+nn*.0006, nn, .0034)); pts_[k_, j] = p_+nn*.0018; pts_['n', j] = nn*[0, 1, 1]
    for j in range(len(idx)-1):
        if j == 8: continue
        for k_ in (-1, 1): x = np.linspace(0, 1, 10)[:, None]; bm.add(*tubo(pts_[k_, j]*(1-x)+pts_[-k_, j+1]*x+pts_['n', j]*((.0024+.0014*(k_ > 0))*np.sin(x*pi)**.6), .0016, 7), mi=2)
    for j in (0, 8, 9, len(idx)-1): x = np.linspace(0, 1, 8)[:, None]; bm.add(*tubo(pts_[1, j]*(1-x)+pts_[-1, j]*x+pts_['n', j]*(.002*np.sin(x*pi)), .0016, 7), mi=2)
    for k_ in (-1, 1):      # pespontos ao lado dos ilhoses, traseira e biqueira
        for faixa_ in (np.linspace(14.5, 44, 60), np.linspace(49, 83, 50)):
            cc, nn_ = [], []
            for i in faixa_:
                c, n_ = anel(i, .0003, 256); w = .0200 if i < 46 else .020+.003*(i-50)/30; sel = int(np.argmin(np.abs((c[:, 0]-c[0, 0])-k_*w)+10*(n_[:, 1] > .2)*(i < 46)+((c[:, 2] < c[:, 2].mean())*10 if i >= 46 else 0))); cc.append(c[sel]); nn_.append(n_[sel])
            v, f = pontos(np.array(cc), np.array(nn_), .004, .0025, .00034); bm.add(v, f, mi=3)
    for pp in (.655, .683):
        i = 46+pp*(NF-1); c, n_ = anel(i, .0008, 200); m_ = c[:, 2] > -.026; v, f = pontos(np.roll(c, -int(np.argmin(m_)), 0)[~np.roll(~m_, -int(np.argmin(m_)))], np.roll(n_, -int(np.argmin(m_)), 0)[~np.roll(~m_, -int(np.argmin(m_)))], .004, .0025, .00034); bm.add(v, f, mi=3)
    c = np.array([anel(i, .0010, 128)[0][64] for i in np.linspace(.5, 62, 60)]); bm.add(*fita(c, np.array([anel(i, 0, 128)[1][64] for i in np.linspace(.5, 62, 60)]), .012, .0014), mi=0)
    # ---- sola: vira, plataforma dianteira e salto, com sulcos
    fz = lambda y: np.interp(-y, -Bp[46+14:, 0][np.argsort(-Bp[46+14:, 0])], np.minimum.accumulate(Bp[46+14:, 1][np.argsort(-Bp[46+14:, 0])]))
    y1, y0 = Bp[46:, 0].max()+.004, Tp[-1, 0]-.007; yy = (y0+y1)/2; CL = (y1-y0)
    ug = np.linspace(0, 1, 4001); bg = np.interp(ug, [0, .14, .30, .45, .62, .76, .87, 1], [.0360, .0366, .0368, .0394, .0486, .0512, .0500, .0465]); kg = np.exp(-.5*(np.arange(-400, 401)/140)**2); kg /= kg.sum(); bg = np.convolve(np.pad(bg, 400, 'edge'), kg, 'valid')
    bg *= np.sqrt(np.clip(1-np.clip((.11-ug)/.11, 0, 1)**2, 0, 1))*np.sqrt(np.clip(1-np.clip((ug-.75)/.25, 0, 1)**2.2, 0, 1))      # calcanhar e bico arredondados
    def meia_l(y): return np.interp(np.clip((y1-y)/CL, 0, 1), ug, bg)
    cxs = lambda y: np.interp(-y, [-y1, -(y1-.10), -(y1-.18), -y0], [Cx[50], Cx[60], Cx[95], Cx[-1]])
    def contorno(ya_, yb_, e, n=220):
        """contorno fechado entre ya_ (trás) e yb_ (frente)"""
        t = np.linspace(0, 1, n//2); y = ya_+(yb_-ya_)*(1-np.cos(t*pi))/2; w = meia_l(y)+e; ex = 1-np.maximum(0, 1-np.minimum(y-yb_, ya_-y)/-.006)**2*0; return np.vstack((np.column_stack((cxs(y)+w, y)), np.column_stack((cxs(y)-w, y))[::-1]))
    for nome_, ya_, yb_, sub in (('vira', y1, y0, None), ('frente', y1-CL*.47, y0, 1), ('salto', y1, y1-CL*.355, 2)):
        ct = contorno(ya_, yb_, .0028 if nome_ == 'vira' else .0010); n = len(ct); cen = ct.mean(0); s_ = np.concatenate(([0], np.cumsum(np.linalg.norm(np.diff(ct, axis=0), axis=1)))); ztop = np.array([fz(y) for y in ct[:, 1]])
        if nome_ == 'vira': niv = [(.0094, .70), (.0098, .90), (.0098, .97), (.0092, .990), (.0078, 1.0), (-.0040, 1.0), (-.0043, .985)]; Zl = [ztop+a_ for a_, _ in niv]; es = [b_ for _, b_ in niv]; den = [0]*7
        else:
            zt = ztop-.0036; f_ = np.array([0, .03, .10, .13, .16, .30, .33, .36, .56, .62, .64, .97, 1.]); Zl = [zt+(ZG-zt)*a_ for a_ in f_]; es = [.985, 1., 1., .985, 1., 1., .985, 1., 1., 1., 1.015, 1.015, 1.0]; den = [0]*9+[0, 1, 1, 1]
        VV_ = []; sulco = (((s_/.0125) % 1) < .34).astype(float); nrm = ct-cen; nrm /= np.linalg.norm(nrm, axis=1)[:, None]+1e-9
        for zl, e_, d_ in zip(Zl, es, den): r_ = cen+(ct-cen)*e_-nrm*(.0050*sulco*d_)[:, None]; VV_.append(np.column_stack((r_, zl)))
        m_ = len(VV_); f = [(i*n+k, i*n+(k+1) % n, (i+1)*n+(k+1) % n, (i+1)*n+k) for i in range(m_-1) for k in range(n)]
        h2 = n//2; f += [(k, k+1, n-2-k, n-1-k) for k in range(h2-1)]+[((m_-1)*n+k+1, (m_-1)*n+k, (m_-1)*n+n-1-k, (m_-1)*n+n-2-k) for k in range(h2-1)]; bd_.add(np.vstack(VV_), f, rot=777, mi=1)
        if nome_ == 'vira': cc = np.column_stack((cen+(ct-cen)*1.0+nrm*-.0018, ztop+.0101)); v, f = pontos(cc[2:-2], np.tile([0, 0, 1.], (n-4, 1)), .0045, .0030, .00042); bm.add(v, f, mi=3)
    bm.objeto(f'Bota · tiras e cadarço {L}', [BT, BT, CORD, LP], COL, C, True); bd_.objeto(f'Bota · metais e sola {L}', [MT, BOR], COL, C)
bpy.context.scene['chao'] = ZG
salvar(args()[1] if len(args()) > 1 else '08-pernas.blend')
