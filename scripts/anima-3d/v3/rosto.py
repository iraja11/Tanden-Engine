"""Etapa 2 — leva a cabeça base às feições da Ânima em 3D.

Frente: 468 marcos (MediaPipe) da placa frontal. Profundidade: diferença de z entre os marcos
da base e da placa, com a linha média corrigida pela silhueta de perfil da prancha.
uso: rosto.py -- entrada.blend saída.blend marcos.json chave_da_base cz
"""
import sys, json
from pathlib import Path
sys.path.insert(0, str(Path(__file__).parent))
from comum import *
from mathutils.bvhtree import BVHTree
ent, sai, marcos, chave, forca = args()[:5]; forca = float(forca)
abrir(ent)
body = bpy.data.objects['Ânima · corpo']
co = coords(body); topo = float(bpy.context.scene.get('topo', co[:, 2].max())); bpy.context.scene['topo'] = topo
cz = topo-.135; ESC = .36
M = json.loads(Path(marcos).read_text())
b, p, f = M[chave], M['placa'], M['frente']


def xyz(m):
    a = np.array(m['points'])[:468]; w, h = m['width'], m['height']
    return np.column_stack((a[:, 0]*w, a[:, 1]*h, a[:, 2]*w))


B0 = xyz(b); P0 = xyz(p); F0 = xyz(f)
px = ESC/b['width']
base2 = np.column_stack(((B0[:, 0]-b['width']/2)*px, cz-(B0[:, 1]-b['height']/2)*px))
# simetriza a placa e a base para não importar assimetria do detector
MIR = None


def espelho(m2):
    """índice do marco simétrico pelo vizinho mais próximo do espelhamento"""
    cx = m2[[10, 152, 1, 168, 0, 17], 0].mean(); q = m2.copy(); q[:, 0] = 2*cx-q[:, 0]
    return np.array([np.argmin(((m2-r)**2).sum(1)) for r in q]), cx


MIR, _ = espelho(P0[:, :2])


def simet(a, cx):
    r = a.copy(); r[:, 0] -= cx
    m = r[MIR].copy(); m[:, 0] *= -1
    return (r+m)/2


cB = B0[[10, 152, 1, 168, 0, 17], 0].mean(); cP = P0[[10, 152, 1, 168, 0, 17], 0].mean(); cF = F0[[10, 152, 1, 168, 0, 17], 0].mean()
Bs, Ps, Fs = simet(B0, cB), simet(P0, cP), simet(F0, cF)
# escala: distância entre cantos externos dos olhos + altura do rosto, meio a meio
olho = lambda a: a[263, 0]-a[33, 0]
alt = lambda a: a[152, 1]-(a[33, 1]+a[263, 1])/2
kP = .5*(olho(Bs)/olho(Ps)+alt(Bs)/alt(Ps)); kF = kP*olho(Ps)/olho(Fs)
yolho = (Bs[33, 1]+Bs[263, 1])/2
Pt = Ps*kP; Pt[:, 1] += yolho-(Pt[33, 1]+Pt[263, 1])/2
dx = (Pt[:, 0]-Bs[:, 0])*px; dz = -(Pt[:, 1]-Bs[:, 1])*px
dprof = (Ps[:, 2]*kP-Bs[:, 2]); dprof -= np.median(dprof); dy = dprof*px*.8
# pontos de origem: marcos simetrizados lançados sobre a malha base
deps = bpy.context.evaluated_depsgraph_get()
sub = body.modifiers.new('tmp', 'SUBSURF'); sub.levels = 2; deps.update()
for m in body.modifiers:
    if m.type == 'ARMATURE': m.show_viewport = False
deps = bpy.context.evaluated_depsgraph_get(); ev = body.evaluated_get(deps); bv = BVHTree.FromObject(body, deps)
src = np.zeros((468, 3)); ok = np.zeros(468, bool)
for i in range(468):
    x, z = Bs[i, 0]*px, cz-(Bs[i, 1]-b['height']/2)*px
    h = bv.ray_cast(Vector((x, -1, z)), Vector((0, 1, 0)))[0]
    if h is not None and h.y < topo and h.z > cz-.13:
        src[i] = h; ok[i] = True
body.modifiers.remove(sub)
delta = np.column_stack((dx, dy, dz))
# linha média pela silhueta de perfil (coordenadas da prancha)
perf = np.load(sys.argv[-1]) if sys.argv[-1].endswith('.npy') else None
MEIO = [10, 151, 9, 8, 168, 6, 197, 195, 5, 4, 1, 19, 94, 2, 164, 0, 13, 17, 18, 200, 199, 175, 152]
if perf is not None:
    lin = dict((int(a), float(c)) for a, c in perf)
    yF = {i: F0[i, 1]+85 for i in MEIO}
    alvo = np.array([lin.get(int(round(yF[i])), -1) for i in MEIO])
    ymesh = np.array([src[i, 1] for i in MEIO])
    ytar = alvo*kF*px
    uso = np.array([ok[i] and t > 0 and i not in (152, 13) for i, t in zip(MEIO, alvo)])
    off = np.median((ymesh-ytar)[uso]); d = ytar+off-ymesh
    print('perfil dy(mm):', {i: round(v*1000, 1) for i, v, u in zip(MEIO, d, uso) if u})
    # aplica a correção de perfil decaindo para os lados
    zs = np.array([src[i, 2] for i, u in zip(MEIO, uso) if u]); dd = d[uso]; o = np.argsort(zs)
    corr = np.interp(src[:, 2], zs[o], dd[o])
    peso = np.exp(-(np.abs(src[:, 0])/.020)**2)
    delta[:, 1] = delta[:, 1]*(1-peso)+corr*peso
delta *= forca
delta[:, 1] = np.clip(delta[:, 1], -.006, .006)
print('delta médio mm', np.abs(delta[ok]).mean(0)*1000, 'máx', np.abs(delta[ok]).max(0)*1000)
U = .1   # unidade do campo (10 cm) para o núcleo de placa fina
borda = np.array([[x, z] for x in (-.115, -.06, 0, .06, .115) for z in (cz+.10, cz+.135)]+[[x, cz-.17] for x in (-.09, -.045, 0, .045, .09)]+[[s*.105, z] for s in (-1, 1) for z in (cz-.08, cz-.03, cz+.02, cz+.06)])


def placa_fina(P, V, lam):
    """TPS 2D regularizada: V(x, z) com suavização lam."""
    _, u = np.unique(np.round(P/U, 3), axis=0, return_index=True); P, V = P[u]/U, V[u]; n = len(P)
    nuc = lambda a, b: (lambda r2: .5*r2*np.log(r2+1e-12))(((a[:, None]-b[None])**2).sum(2))
    Q = np.column_stack((np.ones(n), P))
    sol = np.linalg.solve(np.block([[nuc(P, P)+lam*np.eye(n), Q], [Q.T, np.zeros((3, 3))]]), np.vstack((V, np.zeros((3, V.shape[1])))))

    def f(q):
        q = q/U; r = np.zeros((len(q), V.shape[1]))
        for i in range(0, len(q), 4096):
            a = q[i:i+4096]; r[i:i+4096] = nuc(a, P)@sol[:n]+np.column_stack((np.ones(len(a)), a))@sol[n:]
        return r
    return f


XZ = src[ok][:, [0, 2]]
plano = placa_fina(np.vstack((XZ, borda)), np.vstack((delta[ok][:, [0, 2]], np.zeros((len(borda), 2)))), .004)
# profundidade: perfil na linha média + marcos muito suavizados fora dela
mid = np.array([[0, src[i, 2]] for i, u in zip(MEIO, uso) if u and i not in (13, 175)])
vm = np.array([[forca*np.interp(z, zs[o], dd[o])] for _, z in mid])
PY = np.vstack((XZ, np.repeat(mid, 6, 0)+np.random.default_rng(1).normal(0, .0006, (len(mid)*6, 2)), borda))
VY = np.vstack((delta[ok][:, 1:2]*.6, np.repeat(vm, 6, 0), np.zeros((len(borda), 1))))
fundo = placa_fina(PY, VY, .09)


def campo(q):
    d = plano(q[:, [0, 2]]); y = fundo(q[:, [0, 2]])
    return np.column_stack((d[:, 0], y[:, 0], d[:, 1]))


for nome in ('Ânima · corpo', 'Ânima · cílios guia'):
    o = bpy.data.objects[nome]; c = coords(o)
    zona = (c[:, 2] > cz-.20)
    w = sstep(cz-.19, cz-.13, c[:, 2])
    frente_y = src[ok][:, 1].min()
    w = w*(1-sstep(frente_y+.075, frente_y+.135, c[:, 1]))
    r = campo(c[zona]); c[zona] += r*w[zona][:, None]; por(o, c)
# dentes e língua: translação média da boca; olhos: só o centro
boca = campo(src[[13, 14, 61, 291]]).mean(0)
for nome in ('Ânima · dentes', 'Ânima · língua'):
    o = bpy.data.objects[nome]; por(o, coords(o)+boca)
o = bpy.data.objects['Ânima · olhos']; c = coords(o)
for s in (-1, 1):
    k = c[:, 0]*s > 0; cen = c[k].mean(0); viz = [33, 133, 159, 145] if s < 0 else [263, 362, 386, 374]
    c[k] += campo(src[viz]).mean(0)
por(o, c)
for m in body.modifiers:
    m.show_viewport = True
salvar(sai)
