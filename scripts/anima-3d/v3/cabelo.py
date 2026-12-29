"""Etapa 6 — cabelo fio a fio: franja repicada, mecha diante da orelha, laterais presas atrás dela e comprimento até a cintura.
Toda a cabeleira nasce de uma casca contínua (raio suavizado do crânio + volume) percorrida em meridianos a partir do topo,
então franja, laterais e costas não têm degrau entre si.
Cada fio nasce no couro cabeludo e desce por pontos de passagem calculados sobre a casca e sobre o corpo vestido."""
import sys, json, time
from pathlib import Path
sys.path.insert(0, str(Path(__file__).parent))
from comum import *
from mathutils.bvhtree import BVHTree
a_ = args(); ent = a_[0] if a_ else '05-olhos.blend'; N_FIOS = int(a_[1]) if len(a_) > 1 else 90000
abrir(ent); t0 = time.time()


def objeto(P, esp):
    """cria as curvas de cabelo e o material"""
    for o in [o for o in bpy.data.objects if o.name.startswith('Ânima · cabelo')]: bpy.data.objects.remove(o, do_unlink=True)
    hc = bpy.data.hair_curves.new('Ânima · cabelo'); n, NP = P.shape[:2]; hc.add_curves([NP]*n)
    hc.attributes['position'].data.foreach_set('vector', P.astype(np.float32).ravel())
    rad = hc.attributes.get('radius') or hc.attributes.new('radius', 'FLOAT', 'POINT')
    rad.data.foreach_set('value', (esp*np.ones((n, NP))).astype(np.float32).ravel())
    o = bpy.data.objects.new('Ânima · cabelo', hc); o.parent = bpy.data.objects['Ânima · XP32']; colecao('01 · Cabeça').objects.link(o)
    m = bpy.data.materials.new('Cabelo preto-ameixa'); m.use_nodes = True; nt = m.node_tree; nt.nodes.remove(nt.nodes['Principled BSDF'])
    h = nt.nodes.new('ShaderNodeBsdfHairPrincipled'); h.parametrization = 'COLOR'
    h.inputs['Color'].default_value = (.0062, .0032, .0052, 1); h.inputs['Roughness'].default_value = .24; h.inputs['Radial Roughness'].default_value = .32
    h.inputs['Coat'].default_value = .0 if 'Coat' in h.inputs else 0; h.inputs['Random Roughness'].default_value = .5; h.inputs['IOR'].default_value = 1.55
    nt.links.new(h.outputs[0], nt.nodes['Material Output'].inputs[0]); hc.materials.append(m)


if 'reusar' in a_:      # só remonta o objeto com os fios já calculados
    z = np.load(OUT/'cabelo-fios.npz'); objeto(z['P'], z['raio']); salvar(a_[2]); sys.exit()
rng = np.random.default_rng(11)
sc = bpy.context.scene; topo = sc['topo']; cz = topo-.135
body = bpy.data.objects['Ânima · corpo']
from pecas import Corpo
C = Corpo(1); V, T = C.V, C.T
Vt, Tt = [V], [T]; nb = len(V)          # colisão: corpo + roupa em repouso
for ob in bpy.data.objects:
    if ob.type == 'MESH' and any(k in ob.name for k in ('Bojo · renda', 'Espartilho · corpo', 'Barrado', 'Manga · renda', 'Calça · couro', 'Cinto · couro')):
        vv = coords(ob); ob.data.calc_loop_triangles(); tt = np.empty(len(ob.data.loop_triangles)*3, int); ob.data.loop_triangles.foreach_get('vertices', tt); Vt.append(vv); Tt.append(tt.reshape(-1, 3)+nb); nb += len(vv)
Vt, Tt = np.vstack(Vt), np.vstack(Tt)
bv = BVHTree.FromPolygons([tuple(v) for v in Vt], [tuple(map(int, t)) for t in Tt])
O = np.array([0, -.045, cz+.028])
zf = json.load(open(REF/'olhos.json'))['prata']['centro'][2]+.0205      # barra da franja: roça as sobrancelhas

# --------------------------------------------------------------- casca: raio do crânio em grade (azimute × polar), sem orelhas e suavizado
PH, TH = np.arange(0, 360, 3.), np.arange(0, 121, 3.)
bc = BVHTree.FromPolygons([tuple(v) for v in V], [tuple(map(int, t)) for t in T])


def direcao(ph, th):
    a, b = np.radians(th), np.radians(ph); return np.stack((np.sin(a)*np.sin(b), -np.sin(a)*np.cos(b), np.cos(a)), -1)


G = np.empty((len(PH), len(TH)))
for i, p in enumerate(PH):
    for k, t in enumerate(TH):
        d = Vector(direcao(p, t)); h = bc.ray_cast(Vector(O)+d*.4, -d, .4); G[i, k] = (h[0]-Vector(O)).length if h[0] else .09
ap = np.where(PH > 180, 360-PH, PH)                       # azimute sem lado
for lad in (PH <= 180, PH > 180):                          # apaga a orelha: interpola entre têmpora e nuca
    idx = np.where(lad)[0]; idx = idx[np.argsort(ap[idx])]; x = ap[idx]; ore = (x > 76) & (x < 119)
    for k in np.where(TH > 66)[0]: G[idx[ore], k] = np.interp(x[ore], x[~ore], G[idx[~ore], k])
for _ in range(5):
    G = (np.roll(G, 1, 0)+2*G+np.roll(G, -1, 0))/4; H = np.pad(G, ((0, 0), (1, 1)), 'edge'); G = (H[:, :-2]+2*H[:, 1:-1]+H[:, 2:])/4
G[:, 0] = G[:, 0].mean()


def raio(ph, th):
    u = (ph % 360)/3; v = np.clip(th, 0, 119.9)/3; i = u.astype(int) % len(PH); k = v.astype(int); u = u-np.floor(u); v = v-k; i1 = (i+1) % len(PH)
    return (G[i, k]*(1-u)+G[i1, k]*u)*(1-v)+(G[i, k+1]*(1-u)+G[i1, k+1]*u)*v


# --------------------------------------------------------------- raízes
hy = np.array([-.17, -.125, -.110, -.092, -.075, -.060, -.045, -.022, -.012, .002, .03, .08])
hz = cz+np.array([.064, .063, .060, .046, .026, .016, .033, .026, -.004, -.028, -.044, -.046])
c = V[T].mean(1); area = np.linalg.norm(np.cross(V[T[:, 1]]-V[T[:, 0]], V[T[:, 2]]-V[T[:, 0]]), axis=1)
k = (c[:, 2] > np.interp(c[:, 1], hy, hz)-.004) & (c[:, 2] > cz-.055) & (np.abs(c[:, 0]) < .082)
k &= ~((c[:, 1] > -.058) & (c[:, 1] < -.016) & (c[:, 2] < cz+.030) & (np.abs(c[:, 0]) > .066))
peso = area[k]*(1+1.6*sstep(cz+.075, cz+.125, c[k][:, 2])+1.6*sstep(.052, .066, np.abs(c[k][:, 0]))*(c[k][:, 1] < -.02))  # o topo alimenta a camada de fora
T_, w = T[k], peso/peso.sum()
f = rng.choice(len(T_), int(N_FIOS*1.25), p=w); u, v = rng.random((2, len(f))); m = u+v > 1; u[m], v[m] = 1-u[m], 1-v[m]
R = V[T_[f, 0]]*(1-u-v)[:, None]+V[T_[f, 1]]*u[:, None]+V[T_[f, 2]]*v[:, None]
R = R[R[:, 2] > np.interp(R[:, 1], hy, hz)+rng.normal(0, .0016, len(R))][:N_FIOS]
n = len(R); lado = np.where(R[:, 0]+rng.normal(0, 1, n)*(.0028+.022*np.exp(-(np.hypot(R[:, 0], R[:, 1]+.034)/.026)**2)) < 0, -1., 1.)      # sem risca: perto do redemoinho os lados se misturam
# polo no topo, um pouco atrás: o azimute de cada raiz vem dele; perto do polo a direção é sorteada para fechar o redemoinho
polo = np.array([0, -.034]); dx, dy = R[:, 0]-polo[0], R[:, 1]-polo[1]; fi = np.degrees(np.arctan2(np.abs(dx), -dy)); perto = np.exp(-(np.hypot(dx, dy)/.022)**2)
fi = np.clip(fi+perto*rng.normal(0, 40, n), 0, 180); fi = np.where(fi > 180, 360-fi, np.abs(fi))
d0 = (R-O)/np.linalg.norm(R-O, axis=1)[:, None]; th0 = np.degrees(np.arccos(np.clip(d0[:, 2], -1, 1))); ph0 = np.degrees(np.arctan2(np.abs(d0[:, 0]), -d0[:, 1]))
print('raízes', n, round(time.time()-t0, 1), 's')


def frente_y(x, z):
    return np.array([(lambda h: h[0].y if h[0] else 0.)(bv.ray_cast(Vector((a, -1, b)), Vector((0, 1, 0)))) for a, b in zip(x, z)])


def costas_y(x, z):
    return np.array([(lambda h: h[0].y if h[0] else 0.)(bv.ray_cast(Vector((a, 1, b)), Vector((0, -1, 0)))) for a, b in zip(x, z)])


def slerp(a, b, t):
    om = np.arccos(np.clip((a*b).sum(1), -1, 1)); s = np.sin(om)+1e-9
    return a*(np.sin((1-t)*om)/s)[:, None]+b*(np.sin(t*om)/s)[:, None]


uni = lambda a: a/np.linalg.norm(a, axis=1)[:, None]
camada = np.clip(.62*(1-th0/95)+.52*rng.random(n), 0, 1)         # raiz alta = camada de fora
NP = 40


def spline(Ks, npt):
    """Catmull-Rom por fio, com parâmetro proporcional à distância média."""
    K = np.stack(Ks, 1); seg = np.linalg.norm(np.diff(K, axis=1), axis=2); s = np.concatenate((np.zeros((len(K), 1)), np.cumsum(seg, 1)), 1); s /= s[:, -1:]
    M = np.empty_like(K); M[:, 1:-1] = (K[:, 2:]-K[:, :-2])/np.maximum(s[:, 2:]-s[:, :-2], 1e-6)[..., None]
    M[:, 0] = (K[:, 1]-K[:, 0])/np.maximum(s[:, 1]-s[:, 0], 1e-6)[:, None]; M[:, -1] = (K[:, -1]-K[:, -2])/np.maximum(s[:, -1]-s[:, -2], 1e-6)[:, None]
    q = np.linspace(0, 1, npt); out = np.empty((len(K), npt, 3)); ii = np.arange(len(K))
    for j, t in enumerate(q):
        i = np.clip((s <= t).sum(1)-1, 0, K.shape[1]-2); a, b = s[ii, i], s[ii, i+1]; h = np.maximum(b-a, 1e-6); u = np.clip((t-a)/h, 0, 1)[:, None]; h = h[:, None]
        out[:, j] = (2*u**3-3*u**2+1)*K[ii, i]+(u**3-2*u**2+u)*h*M[ii, i]+(-2*u**3+3*u**2)*K[ii, i+1]+(u**3-u**2)*h*M[ii, i+1]
    return out


def volume(ph, th):
    """espessura da cabeleira sobre o crânio: baixa na testa, alta atrás da orelha"""
    lat = sstep(48, 112, ph); return .0118+.0054*sstep(0, 18, th)-.0027*sstep(26, 58, th)+.0115*lat*sstep(50, 95, th)-.0062*(1-sstep(38, 62, ph))*sstep(42, 78, th)


def casca(ph, th, L, s, ramp):
    r = raio(np.where(s > 0, ph, 360-ph), th)+(.0026+volume(ph, th)*L)*ramp; d = direcao(ph, th); d[:, 0] *= s; return O+d*r[:, None]


def cupula(ids, phf, thf, m=7, ta=28., tb=80.):
    """nós da raiz até (phf, thf): o azimute gira aos poucos entre ta e tb"""
    out = [R[ids]]; a, b = th0[ids], np.maximum(thf, th0[ids]+3)
    for t in np.linspace(0, 1, m)[1:]:
        th = a+(b-a)*t; g = sstep(ta, tb, th); base = ph0[ids]+(fi[ids]-ph0[ids])*sstep(0, .35, t); ph = base+(phf-base)*np.maximum(g, t**6)
        out.append(casca(ph, th, camada[ids], lado[ids], sstep(0, .26, t)*.95+.05))
    return out


P = np.empty((n, NP, 3)); grupo = np.where(fi < 43+rng.normal(0, 1.2, n), 0, np.where(fi < 56+rng.normal(0, 1.5, n), 2, 1))
baixa = (th0 > 74) & (grupo == 0); grupo[baixa] = np.where(ph0[baixa] > 46, 2, 0)
# --------------------------------------------------------------- franja: mechas em V de larguras diferentes, falhas entre elas, cantos que descem até as mechas laterais
i = np.where(grupo == 0)[0]; s = lado[i]; L = camada[i]; f0 = np.minimum(fi[i], 47.)
Ks = cupula(i, f0, np.full(len(i), 62.), 6); x0 = Ks[-1][:, 0]*1.045; NC = 19
cen = np.linspace(-.069, .069, NC)+rng.normal(0, .0019, NC); cid = np.abs(x0[:, None]-cen[None]).argmin(1); dc = (x0-cen[cid])/.0037
base = zf+.0034*rng.normal(0, 1, NC).clip(-1.4, 1.4); cant = -.030*sstep(.047, .070, np.abs(x0))**1.4
fim = base[cid]+cant+.0062*np.abs(dc)**1.6+rng.gamma(1.6, .0013, len(i)); curtos = rng.random(len(i)) < .10; fim[curtos] += .012*rng.random(curtos.sum())
z1 = Ks[-1][:, 2]; ap_ = rng.uniform(.52, .86, NC); xt = x0+(cen[cid]-x0)*ap_[cid]; yant = Ks[-1][:, 1]
for t, e0, e1 in ((.34, .0030, .0098), (.68, .0031, .0084), (1., .0032, .0068)):      # a espessura cai aos poucos, sem vinco
    z = z1+(fim-z1)*t; x = x0+(xt-x0)*t**2.2; y = frente_y(x*.98, z)-e0-e1*L-.0016*(1-np.minimum(np.abs(dc), 1)**2); y = np.minimum(y, yant+(.0006 if t < 1 else .0022)); yant = y; Ks.append(np.column_stack((x, y, z)))
P[i] = spline(Ks, NP)
# --------------------------------------------------------------- mecha que emoldura o rosto, diante da orelha
i = np.where(grupo == 2)[0]; s = lado[i]; L = camada[i]; ng = len(i); v_ = np.clip((fi[i]-43)/13, 0, 1); v_ = np.where(th0[i] > 74, np.clip((ph0[i]-46)/22, 0, 1), v_)
Ks = cupula(i, 46+15*v_, np.full(ng, 74.), 6)
for z, x, y in ((cz+.012, .0635, -.0905), (cz-.045, .0650, -.0920), (cz-.105, .0665, -.0905)):
    Ks.append(np.column_stack((s*(x+.0058*L+.0030*v_), y+.021*v_-.004*L, np.full(ng, z))))
fm = cz-.37-.030*v_+rng.normal(0, .012, ng)-.075*rng.random(ng)**2; yp = Ks[-1][:, 1]
for h, z in enumerate((np.full(ng, cz-.165), np.full(ng, cz-.225), np.full(ng, cz-.30), fm)):
    x = s*(.073+.018*v_+.010*L+.0085*h); y = np.minimum(frente_y(x, z)-.010-.009*L, yp+.008); yp = y; Ks.append(np.column_stack((x, y, z)))
P[i] = spline(Ks, NP)
# --------------------------------------------------------------- laterais (passam por cima e atrás da orelha) e costas
j = np.where(grupo == 1)[0]; s = lado[j]; L = camada[j]; nj = len(j); a = np.clip((np.where(th0[j] > 80, ph0[j], fi[j])-56)/124, 0, 1)
rk = np.empty(nj); rk[np.argsort(a+rng.normal(0, .015, nj))] = np.linspace(0, 1, nj); aa = .5*a+.5*rk
phf = 101+79*aa**1.05; Ks = cupula(j, phf, np.full(nj, 90.), 9, 62-27*aa, 91); E_ = Ks[-1]
frentec = rng.random(nj) < 1-sstep(.17, .34, aa); uu = np.clip(aa/.34, 0, 1); rn = rng.random(nj)**.8; sn = np.sin(np.radians(phf)); cs = -np.cos(np.radians(phf))
x1 = sn*(.0985+.012*L); y1 = -.045+cs*(.098+.012*L)
Ks.append(np.column_stack((s*np.where(frentec, x1*(.84+.21*rn), x1*1.03), y1+.002, np.full(nj, cz-.035))))
Ks.append(np.column_stack((s*np.where(frentec, .072+.050*rn+.008*L, x1*1.34), np.where(frentec, y1-.012, y1-.004), np.full(nj, cz-.095))))
Ks.append(np.column_stack((s*np.where(frentec, .080+.062*rn+.010*L, x1*1.70), np.where(frentec, y1-.040-.012*(1-uu), y1-.004), np.full(nj, cz-.150))))
xs = np.where(frentec, .086+.068*rn+.010*L, x1*2.0)
fim_f = cz-.40-.05*uu+rng.normal(0, .020, nj)-.130*rng.random(nj)**1.7; fim_c = cz-.585+.05*sn**2+rng.normal(0, .016, nj)-.120*rng.random(nj)**1.7
fim_ = np.where(frentec, fim_f, fim_c); yp = None
for h, z in enumerate((cz-.205, cz-.255, cz-.325, cz-.40, None)):
    zz = fim_ if z is None else np.where(frentec, z, z-.022*h); x = s*xs*(1+np.where(frentec, .012, .03)*h); y = np.empty(nj); q = frentec
    y[q] = frente_y(x[q], zz[q])-.011-.015*L[q]; y[~q] = costas_y(x[~q], zz[~q])+.009+.017*L[~q]
    if yp is not None: y[q] = np.minimum(y[q], yp[q]+.012); y[~q] = np.maximum(y[~q], yp[~q]-.014)
    yp = y; Ks.append(np.column_stack((x, y, zz)))
P[j] = spline(Ks, NP); grupo[j[frentec]] = 3
print('trajetos', round(time.time()-t0, 1), 's')
# --------------------------------------------------------------- mechas: três níveis (mecha larga, mecha, fio)
t = np.linspace(0, 1, NP); meio = P[:, NP//2]; pont = P[:, -1]
chave = np.column_stack((lado*.3, meio*8, pont*np.array([10, 6, 0]), P[:, NP//4]*4))


def agrupar(P, nc, forca, exp, ids, onda=0.):
    cen = rng.choice(ids, min(nc, len(ids)), replace=False); C_ = chave[cen]; out = P.copy(); m = len(cen)
    F, A = rng.uniform(0, 6.28, (m, 3)), rng.gamma(2., .5, (m, 3))*onda; Q = rng.uniform(1.0, 3.4, (m, 3))
    for a0 in range(0, len(ids), 3000):
        q = ids[a0:a0+3000]; d = ((chave[q][:, None]-C_[None])**2).sum(2); nn = d.argmin(1); near = cen[nn]
        f_ = forca*rng.uniform(.5, 1.1, len(q))[:, None]*(.05+.95*t[None]**exp); out[q] = P[q]+(P[near]-P[q])*f_[..., None]
        if onda:
            for e in range(2): out[q, :, e] += A[nn, e][:, None]*np.sin(Q[nn, e][:, None]*t[None]*6.28+F[nn, e][:, None])*sstep(.18, .75, t)[None]
    return out


for gid, n1, n2, n3, f1, f2, f3, on in ((1, 95, 620, 4200, .44, .56, .60, .0066), (2, 22, 150, 1200, .40, .56, .60, .0062), (3, 60, 420, 3000, .46, .58, .60, .0068)):
    ids = np.where(grupo == gid)[0]
    if len(ids) < 10: continue
    P = agrupar(P, n1, f1, 1.2, ids, on); P = agrupar(P, n2, f2, 1.0, ids, on*.35); P = agrupar(P, n3, f3, .7, ids)
ids = np.where(grupo == 0)[0]; P = agrupar(P, 260, .55, 1.4, ids); P = agrupar(P, 1700, .60, .8, ids)
# irregularidade de cada fio e fios rebeldes
fase = rng.uniform(0, 6.28, (n, 3)); fr_ = grupo == 0; amp = rng.gamma(2.0, .00052, n)*np.where(fr_, .40, 1.); reb = rng.random(n) < np.where(fr_, .003, .028); amp[reb] *= np.where(fr_[reb], 2.2, rng.uniform(3, 9, reb.sum()))
solto = np.where((grupo != 0) & (rng.random(n) < .034))[0]; ab = rng.gamma(2., .0105, (len(solto), 2))      # fios que abrem para fora da silhueta
P[solto, :, 0] += lado[solto][:, None]*ab[:, :1]*sstep(.22, 1., t)[None]; P[solto, :, 1] += np.where(grupo[solto] == 1, 1, -1)[:, None]*ab[:, 1:]*.7*sstep(.3, 1., t)[None]
frq = rng.uniform(.9, 3.0, (n, 3))
fina = rng.gamma(2., .00016, n)*np.where(fr_, .5, 1.); ff = rng.uniform(5, 11, (n, 2)); fg = rng.uniform(0, 6.28, (n, 2))      # tremor curto: quebra o brilho em estrias
for e in range(2): P[:, :, e] += fina[:, None]*np.sin(ff[:, e:e+1]*t[None]*6.28+fg[:, e:e+1])*sstep(.06, .3, t)[None]
for e in range(3): P[:, :, e] += amp[:, None]*np.sin(frq[:, e:e+1]*t[None]*6.28+fase[:, e:e+1])*t[None]**.8*(.35 if e == 2 else 1)
# teto da casca no alto da cabeça: nenhum fio fura a silhueta do redemoinho
Q = P-O; r = np.linalg.norm(Q, axis=2); th = np.degrees(np.arccos(np.clip(Q[..., 2]/np.maximum(r, 1e-6), -1, 1))); ph = np.degrees(np.arctan2(Q[..., 0], -Q[..., 1])) % 360
teto = raio(ph.ravel(), th.ravel()).reshape(r.shape)+.0032+volume(np.where(ph > 180, 360-ph, ph), th)*.96; alto_ = (th < 62) & (r > teto); f = np.where(alto_, (teto+(r-teto)*.12)/np.maximum(r, 1e-6), 1.); P = O+Q*f[..., None]
# --------------------------------------------------------------- colisão final
alvo = np.where(np.arange(NP) < 3, .0004, .0035); cont = 0
for q in range(n):
    for h in range(2, NP):
        p = P[q, h]
        if h > 12 and p[1] > .2: continue
        loc, nn, _, dist = bv.find_nearest(Vector(p), .02)
        if loc is None: continue
        sd = (p-np.array(loc))@np.array(nn)
        if sd < alvo[h]: P[q, h] = np.array(loc)+np.array(nn)*alvo[h]; cont += 1
P[:, 3:-1] = P[:, 3:-1]*.5+(P[:, 2:-2]+P[:, 4:])*.25
print('colisões', cont, round(time.time()-t0, 1), 's')
# --------------------------------------------------------------- objeto
esp = rng.uniform(.000052, .000085, n)[:, None]*(1-.72*np.clip((t-.72)/.28, 0, 1)**1.6)[None]*np.where(grupo == 0, 1.0, 1.0)[:, None]
objeto(P, esp)
np.savez_compressed(OUT/'cabelo-fios.npz', P=P.astype(np.float32), grupo=grupo.astype(np.int8), lado=lado.astype(np.int8), raio=esp.astype(np.float32))
salvar(a_[2] if len(a_) > 2 else '10-cabelo.blend'); print('grupos', np.bincount(grupo), round(time.time()-t0, 1), 's')
