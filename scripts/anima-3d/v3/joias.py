"""Etapa 9 — argolas e punhais das orelhas, septo, ponte, conectores das costuras, anéis e unhas."""
import sys, json
from pathlib import Path
sys.path.insert(0, str(Path(__file__).parent))
from pecas import *
abrir(args()[0] if args() else '08-pernas.blend')
C = Corpo(3); COL = colecao('03 · Joias e unhas'); pi = math.pi; sc = bpy.context.scene; cz = sc['topo']-.135; oz = sc['olho_z']
MT = metal(); BR = metal('Prata polida', (.74, .73, .74), .13); GEM = material('Rubi', (.16, .002, .008), .06, Coat_Weight=1., Emission_Color=(.5, .005, .02, 1), Emission_Strength=.25)
UN = material('Esmalte preto', (.004, .0035, .0045), .16, Coat_Weight=1., Coat_Roughness=.03)
proj = np.load(REF/'projecao.npz'); sx, sy, A, res = proj['sx'], proj['sy'], proj['A'], proj['res']
L = Lote(); novo = lambda: (setattr(L, 'r', L.r+1), L.r)[1]
esf = lambda c, r, n=14: revolver(c, (0, 0, 1), [(r*math.sin(t), -r*math.cos(t)) for t in np.linspace(0, pi, 11)], n)


def mundo(u, v):
    x, z = (u-sx[1])/sx[0], (v-sy[1])/sy[0]
    for _ in range(4):
        w = 1/(((A-[x, z])**2).sum(1)+1e-6)**2; r = (res*w[:, None]).sum(0)/w.sum(); x, z = (u-r[0]-sx[1])/sx[0], (v-r[1]-sy[1])/sy[0]
    return x, z


def pele(x, z): p, n = C.raio((x, -1, z), (0, 1, 0)); return p, n


def halter(pts, rb, re):
    """haste curva com esferas nas pontas"""
    k = novo(); L.add(*tubo(np.array(pts), rb, 9), rot=k, mi=1)
    for p in (pts[0], pts[-1]): L.add(*esf(p, re), rot=k, mi=1)


# ponte do nariz: dois halteres curtos, um de cada lado
for s in (-1, 1):
    ps = [(lambda q: q[0]+q[1]*.0013)(pele(s*x, oz-.0074+.0004*(x-.006)/.006)) for x in np.linspace(.0030, .0088, 6)]; halter(ps, .00075, .00155)
# septo: argola com conta e gota
xz = mundo(599.5, 612); q, n = pele(0., xz[1]-.0005); zc_ = None
for z in np.linspace(xz[1]+.004, xz[1]-.012, 60):
    p_, n_ = pele(0., z)
    if n_[2] < -.80: zc_ = p_; break
zc_ = q if zc_ is None else zc_; c0 = zc_+np.array([0, -.0030, -.0040]); eix = np.array([0, -1., .22]); k = novo()
L.add(*toro(c0, eix, .0066, .00072, 48, 9), rot=k, mi=1); L.add(*toro(c0, eix, .0066, .00098, 48, 6), rot=k, mi=0) if False else None
bx = c0+np.array([0, -.0012, -.0066]); L.add(*esf(bx, .00150), rot=k, mi=1); L.add(*revolver(bx+[0, 0, -.0012], (0, 0, -1), [(.0004, 0), (.0008, .0006), (.0012, .0020), (.0009, .0032), (0, .0046)], 12), rot=k, mi=1)
for s in (-1, 1):
    for a in (.55, .80, 1.05): L.add(*esf(c0+np.array([s*math.sin(a)*.0066, -.0002-.0012*math.cos(a), -math.cos(a)*.0066]), .00095, 10), rot=k, mi=1)
# conectores nas costuras das bochechas (posições da placa)
W = 1199
for m in (0, 1):
    f = lambda u, v: (lambda q: q[0]+q[1]*.0010)(pele(*mundo(W-1-u if m else u, v)))
    halter([f(346, 432), f(349, 446), f(353, 462)], .00042, .00078); halter([f(361, 486), f(357, 497)], .00042, .00074); halter([f(405, 541), f(406.5, 560)], .00040, .00070); halter([f(397, 612), f(403, 630)], .00040, .00070)
# orelhas
import gzip
ids = []
for l_ in 'lr':
    with gzip.open(TARGETS/f'ears/{l_}-ear-scale-decr.target.gz', 'rt') as h: ids += [int(p[0]) for p in (ln.split() for ln in h) if len(p) == 4 and int(p[0]) < len(C.base) and max(abs(float(t)) for t in p[1:]) > .025]
ore = C.base[ids]
for s in (-1, 1):
    e = ore[ore[:, 0]*s > .070]; cen = np.array([np.median(e[:, 1]), (e[:, 2].min()+e[:, 2].max())/2]); d = e[:, 1:]-cen; an = np.degrees(np.arctan2(d[:, 1], d[:, 0])); rr = np.hypot(*d.T)      # 0 = trás, 90 = topo
    def borda(a):
        k = np.abs((an-a+180) % 360-180) < 13; i = np.where(k)[0]; j = i[np.argmax(rr[i])]; return e[j]
    for a, R, r, tam in ((62, .0058, .00085, 0), (26, .0068, .00095, 0), (-14, .0072, .0010, 0), (-50, .0078, .0011, 1), (-82, .0094, .00125, 2)):
        p = borda(a); rad = np.array([0, *(p[1:]-cen)]); rad /= np.linalg.norm(rad); k = novo()
        if tam == 0:
            ax = np.array([s*.30, -1., .12]); c = p+np.array([s*R*.62, -.0008, -R*.45]); L.add(*toro(c, ax, R, r, 44, 9), rot=k, mi=1)
            L.add(*esf(c+np.array([s*R*.62, -.0002, -R*.78]), r*1.75), rot=k, mi=1)
        else:
            c = p+np.array([s*.0015, 0, -R*.78]); ax = np.array([s*.35, -1., 0]); L.add(*toro(c, ax, R, r, 52, 10), rot=k, mi=1)
            for q_ in (-.35, 0, .35): L.add(*toro(c+np.array([math.sin(q_)*R, 0, -math.cos(q_)*R]), np.array([math.cos(q_), 0, math.sin(q_)]), r*1.45, r*.45, 16, 6), rot=k, mi=0)
            b = c+np.array([0, 0, -R]); nl = 2 if tam == 1 else 3; esc = .72 if tam == 1 else 1.
            for i in range(nl): L.add(*elo(b+[0, 0, -.0022-.0042*i], (0, 0, 1), (1, 0, 0) if i % 2 else (0, 1, 0), .0058, .0036, .0006), rot=k, mi=1)
            t0 = b+np.array([0, 0, -.0030-.0042*nl])
            L.add(*revolver(t0, (0, 0, -1), [(.0004, 0), (.0016*esc, .0006), (.0022*esc, .0020), (.0014*esc, .0036), (.0026*esc, .0046), (.0030*esc, .0060), (.0016*esc, .0074)], 16), rot=k, mi=0); L.add(*esf(t0+[0, -.0021*esc, -.0021], .0013*esc, 10), rot=k, mi=2)
            g = t0+np.array([0, 0, -.0072]); x = np.linspace(-.0072, .0072, 13)*esc; L.add(*tubo(np.column_stack((g[0]+x, np.full(13, g[1]), g[2]-.0016*np.abs(x/.0072/esc)**2+.0004)), .0011*esc*(1.35-.7*np.cos(x/.0072/esc*pi*.5)), 8), rot=k, mi=0)     # guarda
            lam = [(0, .0011), (.004, .0030), (.010, .0034), (.018, .0027), (.027, .0014), (.033, .0002)]; Vv = []
            for h, w in lam:
                for dx, dy in ((w, 0), (0, w*.42), (-w, 0), (0, -w*.42)): Vv.append(g+np.array([dx*esc, dy*esc, -h*esc-.0008]))
            Ff = [(i*4+j, i*4+(j+1) % 4, (i+1)*4+(j+1) % 4, (i+1)*4+j) for i in range(5) for j in range(4)]+[(3, 2, 1, 0), (20, 21, 22, 23)]; L.add(np.array(Vv), Ff, rot=k, mi=1)
o = L.objeto('Joias · rosto e orelhas', [MT, BR, GEM], COL, C)
# ------------------------------------------------------------ mãos
U, A2 = Lote(), Lote(); bones = bpy.data.objects['Ânima · XP32'].data.bones; osso = lambda n: np.array(next(b for b in bones if b.name.startswith(n)).head_local); nomes = C.nomes
for l_, s in (('L', 1), ('R', -1)):
    mao = osso(f'NPC {l_} Hand')
    for d in range(5):
        j = [osso(f'NPC {l_} Finger{d}{q}') for q in range(3)]; ib = [i for i, n in enumerate(nomes) if n.startswith(f'NPC {l_} Finger{d}2')][0]; idx = np.where(C.M[:, ib] > .5)[0]; vv = C.base[idx]
        dr = j[2]-j[1]; dr /= np.linalg.norm(dr); ponta = vv[np.argmax((vv-j[2])@dr)]; dr = ponta-j[2]; comp = np.linalg.norm(dr); dr /= comp
        flex = np.cross(j[1]-j[0], j[2]-j[1])
        if d == 0: lat = np.cross(j[2]-j[0], osso(f'NPC {l_} Finger10')-j[0]); dor = np.cross(lat, dr) if False else None
        ax = osso(f'NPC {l_} Finger10')-osso(f'NPC {l_} Finger40'); dm = np.cross(osso(f'NPC {l_} Finger20')-mao, ax); dm /= np.linalg.norm(dm); dm *= np.sign(dm@np.array([s*.6, 0, .8]))
        if d == 0:      # polegar: dorso aponta para longe da palma e do indicador
            f1 = np.cross(j[1]-j[0], ponta-j[1]); f1 /= np.linalg.norm(f1)+1e-9; n0 = np.cross(dr, f1); n0 *= np.sign(n0@(j[2]-(osso(f'NPC {l_} Finger20')+mao)/2)); n0 = n0*.75+dm*.45
        else: n0 = dm
        n0 = n0-dr*(n0@dr); n0 /= np.linalg.norm(n0); b = np.cross(dr, n0); meia = np.abs((vv-j[2])@b).max()*(.80 if d else .74)
        c0 = comp*.50; ext = comp+(.0135 if d else .0095); NV, NU = 22, 13; P = np.empty((NV, NU, 3)); hb = None
        base_h = []
        for i, v in enumerate(np.linspace(0, 1, NV)):
            t = c0+(ext-c0)*v; o_ = j[2]+dr*t; h = C.raio(o_+n0*.03, -n0, .035)[0]; base_h.append((h-j[2])@n0 if h is not None and t < comp*.90 else np.nan)
        bh = np.array(base_h); ok = ~np.isnan(bh); vv_ = np.linspace(0, 1, NV); cf = np.polyfit(vv_[ok], bh[ok], 1); bh = np.where(ok, bh, 0); hline = np.polyval(cf, vv_)-.0020*np.clip(vv_-.55, 0, 1)**2*4
        for i, v in enumerate(vv_):
            t = c0+(ext-c0)*v; w = meia*(1-.16*(1-min(1, v/.12))**2)*(1-sstep(.48, 1.0, v)*.86) if v < 1 else meia*.10
            for k, u in enumerate(np.linspace(-1, 1, NU)):
                rec = .0016*(u*u)*(1-min(1, v/.10)); P[i, k] = j[2]+dr*(t+rec*0-.0012*(1-u*u)*(1-min(1, v/.12)))+b*u*w+n0*(hline[i]+.0011-(.46*w*u*u))
        Nn = np.cross(np.gradient(P, axis=1), np.gradient(P, axis=0)); Nn /= np.linalg.norm(Nn, axis=2, keepdims=True)+1e-12; Nn *= np.sign((Nn*n0).sum(2, keepdims=True)); Q = P-Nn*.0007; n_ = NV*NU
        F = [(i*NU+k, i*NU+k+1, (i+1)*NU+k+1, (i+1)*NU+k) for i in range(NV-1) for k in range(NU-1)]; F += [tuple(q+n_ for q in f[::-1]) for f in F]
        bd = [k for k in range(NU)]+[i*NU+NU-1 for i in range(1, NV)]+[(NV-1)*NU+k for k in range(NU-2, -1, -1)]+[i*NU for i in range(NV-2, 0, -1)]; F += [(bd[(q+1) % len(bd)], bd[q], bd[q]+n_, bd[(q+1) % len(bd)]+n_) for q in range(len(bd))]
        U.add(np.vstack((P.reshape(-1, 3), Q.reshape(-1, 3))), F)
        # anéis
        tipo = {('L', 1): 'largo', ('L', 3): 'rubi', ('L', 2): 'fino', ('R', 2): 'largo', ('R', 3): 'fino', ('R', 1): 'rubi', ('R', 4): 'fino', ('L', 0): 'largo'}.get((l_, d))
        if not tipo: continue
        dq = j[1]-j[0]; dq /= np.linalg.norm(dq); c = j[0]*.40+j[1]*.60 if d else j[1]*.62+j[2]*.38; dq = dq if d else (j[2]-j[1])/np.linalg.norm(j[2]-j[1]); u0 = dm-dq*(dm@dq); u0 /= np.linalg.norm(u0); w0 = np.cross(dq, u0); aa = np.arange(40)*2*pi/40; ds = u0*np.cos(aa)[:, None]+w0*np.sin(aa)[:, None]
        rs = np.array([(lambda h: np.linalg.norm(h-c) if h is not None else .009)(C.raio(c, q, .013)[0]) for q in ds]); rs = np.minimum(rs, np.median(rs)*1.25); kk = np.ones(9)/9; rs = np.convolve(np.concatenate((rs[-4:], rs, rs[:4])), kk, 'valid')+.0005; an_ = c+ds*rs[:, None]; k = 5000+d+(10 if s > 0 else 0)
        if tipo == 'fino': A2.add(*fita(an_, ds, .0026, .0012, True), rot=k, mi=0); A2.add(*fita(an_+dq*.0042, ds, .0016, .0011, True), rot=k, mi=0)
        elif tipo == 'largo':
            A2.add(*fita(an_, ds, .0072, .0014, True), rot=k, mi=0)
            for e_ in (-.0031, .0031): A2.add(*tubo(an_+dq*e_+ds*.0013, .00062, 7, True, ref=tuple(dq)), rot=k, mi=0)
            for q in range(0, 40, 4): A2.add(*esf(an_[q]+ds[q]*.0014, .0009, 8), rot=k, mi=0)
        else:
            A2.add(*fita(an_, ds, .0032, .0013, True), rot=k, mi=0); g = an_[0]+u0*.0016; A2.add(*revolver(g-u0*.0008, u0, [(.0034, 0), (.0046, .0012), (.0044, .0020)], 20), rot=k, mi=0); A2.add(*revolver(g, u0, [(.0040, .0008), (.0038, .0020), (.0024, .0036), (0, .0040)], 8), rot=k, mi=1)
            for q in range(4): a = pi/4+q*pi/2; A2.add(*tubo(np.array([g+(dq*math.cos(a)+w0*math.sin(a))*.0044, g+(dq*math.cos(a)+w0*math.sin(a))*.0040+u0*.0026, g+(dq*math.cos(a)+w0*math.sin(a))*.0030+u0*.0034]), .0006, 6), rot=k, mi=0)
U.objeto('Unhas · esmalte preto', [UN], COL, C); A2.objeto('Joias · anéis', [MT, GEM], COL, C)
salvar('09-joias.blend')
