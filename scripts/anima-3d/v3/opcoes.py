"""Etapa 9b — opções de ligar e desligar: garras cibernéticas, pés descalços e olhos emissivos.
Os três controles são propriedades do esqueleto (garras 0–1, descalca 0/1, olhos_emissivos 0–1) e movem tudo por drivers.
As garras são uma chave de forma: em 0 ficam recolhidas dentro do dedo, em 1 se projetam."""
import sys
from pathlib import Path
sys.path.insert(0, str(Path(__file__).parent))
from pecas import *
abrir(args()[0] if args() else '09-joias.blend'); C = Corpo(3); COL = colecao('04 · Opções'); rig = bpy.data.objects['Ânima · XP32']; bones = rig.data.bones; pi = math.pi; SOLA = .0622
for k, v, mx, d in (('garras', 0., 1., 'Garras cibernéticas: 0 recolhidas, 1 à mostra'), ('descalca', 0, 1, 'Pés descalços no lugar das botas'), ('olhos_emissivos', 0., 1., 'Brilho dos olhos')):
    rig[k] = v; rig.id_properties_ui(k).update(min=type(v)(0), max=type(v)(mx), description=d)


def dirigir(dono, caminho, prop, c0, c1, i=-1):
    """dono.caminho = c0 + c1 × propriedade do esqueleto (sem script, funciona com a execução automática desligada)"""
    f = dono.driver_add(caminho, i) if i >= 0 else dono.driver_add(caminho); f.driver.type = 'AVERAGE'; v = f.driver.variables.new(); v.targets[0].id = rig; v.targets[0].data_path = f'["{prop}"]'
    for m in list(f.modifiers): f.modifiers.remove(m)
    m = f.modifiers.new('GENERATOR'); m.poly_order = 1; m.coefficients = (c0, c1)


def mostrar(o, prop, quando):
    for p in ('hide_render', 'hide_viewport'): dirigir(o, p, prop, 1 if quando else 0, -1 if quando else 1)


nome = lambda n: next(b.name for b in bones if b.name.startswith(n)); osso = lambda n: np.array(bones[nome(n)].head_local); uni = lambda v: v/(np.linalg.norm(v)+1e-12)
ACO = material('Aço negro', (.060, .055, .064), .27, 1.); FIO = metal() if 'metal' in globals() else material('Prata polida', (.74, .73, .74), .15, 1.); LUZ = material('Rubi aceso', (.30, .004, .014), .25, 0., Emission_Color=(1., .012, .045, 1), Emission_Strength=5.)
# ============================================================ garras
Vg, Vr, Fg, Mg, Og = [], [], [], [], []; nv = 0


def soma(V, F, mi, dono, centro):
    """guarda a peça estendida e a versão recolhida (22% do tamanho, no meio da falange)"""
    global nv
    V = np.asarray(V, float); Vg.append(V); Vr.append(centro+(V-centro)*.22); Fg.extend(tuple(int(i)+nv for i in f) for f in F); Mg.extend([mi]*len(F)); Og.extend([dono]*len(V)); nv += len(V)


def casca(sec, tampa=True):
    """malha a partir de anéis (m, n, 3), fechada nas pontas"""
    m, n = sec.shape[:2]; F = [(i*n+k, i*n+(k+1) % n, (i+1)*n+(k+1) % n, (i+1)*n+k) for i in range(m-1) for k in range(n)]
    if tampa: F += [tuple(range(n))[::-1], tuple((m-1)*n+k for k in range(n))]
    return sec.reshape(-1, 3), F


for l_, s in (('L', 1), ('R', -1)):
    mao = osso(f'NPC {l_} Hand'); ax = osso(f'NPC {l_} Finger10')-osso(f'NPC {l_} Finger40'); dm = uni(np.cross(osso(f'NPC {l_} Finger20')-mao, ax)); dm *= np.sign(dm@np.array([s*.6, 0, .8]))
    for d in range(5):
        j = [osso(f'NPC {l_} Finger{d}{q}') for q in range(3)]; ib = [i for i, n in enumerate(C.nomes) if n.startswith(f'NPC {l_} Finger{d}2')][0]; vv = C.base[np.where(C.M[:, ib] > .5)[0]]; e2 = uni(j[2]-j[1]); ponta = vv[np.argmax((vv-j[2])@e2)]; comp = np.linalg.norm(ponta-j[2]); dr = uni(ponta-j[2])
        if d == 0: f1 = uni(np.cross(j[1]-j[0], ponta-j[1])); n0 = np.cross(dr, f1); n0 *= np.sign(n0@(j[2]-(osso(f'NPC {l_} Finger20')+mao)/2)); n0 = n0*.75+dm*.45
        else: n0 = dm
        NA = 28; an = np.arange(NA)*2*pi/NA          # 0 = dorso

        def raios(o, e, n_, b_):
            """contorno do dedo ao redor do eixo, em NA direções"""
            r = np.array([(lambda h: np.linalg.norm(h-o) if h is not None else np.nan)(C.raio(o, n_*math.cos(a)+b_*math.sin(a), .016)[0]) for a in an]); r = np.where(np.isnan(r), np.nanmedian(r) if (~np.isnan(r)).any() else .007, r); r = np.minimum(r, np.median(r)*1.3); return (np.roll(r, 1)+2*r+np.roll(r, -1))/4
        # --- dedal com lâmina: abraça a última falange e termina em ponta curva, voltada para a palma
        n_ = uni(n0-dr*(n0@dr)); b_ = np.cross(dr, n_); eixo0 = (vv-j[2]); meio = n_*np.median(eixo0@n_)*.5+b_*np.median(eixo0@b_); ext = comp+(.040 if d else .032); T = np.concatenate((np.linspace(comp*.14, comp*.80, 9), np.linspace(comp*.86, ext, 22))); ref = raios(j[2]+dr*comp*.62+meio, dr, n_, b_)+.0013; sec = []; R0 = np.median(ref)
        for t in T:
            u = np.clip((t-comp*.80)/(ext-comp*.80), 0, 1); o_ = j[2]+dr*t+meio*(1-.3*u)-n_*(.0135*u**2.1)+n_*.0022*np.sin(pi*u); r = np.maximum(raios(o_, dr, n_, b_)+.0013, ref*.92) if t <= comp*.80 else ref*(1-u)**.80
            lam = sstep(.10, .55, u); perfil = 1-lam*.42*np.abs(np.sin(an))**1.4+lam*.38*np.clip(np.cos(an), 0, 1)**5+lam*.20*np.clip(-np.cos(an), 0, 1)**5; r = np.maximum(r*perfil, .00022); r = r+.0011*np.exp(-((t-comp*.17)/.0011)**2)+.0007*np.exp(-((t-comp*.78)/.0010)**2)-.0006*np.exp(-((t-comp*.70)/.0009)**2)
            sec.append(o_+n_*(np.cos(an)*r)[:, None]+b_*(np.sin(an)*r)[:, None])
        sec = np.array(sec); cen = j[2]+dr*comp*.45+meio; dono = nome(f'NPC {l_} Finger{d}2'); soma(*casca(sec), 0, dono, cen)
        # friso de rubi no dorso e gume de prata na ponta
        k = np.arange(2, 21); cr = sec[k, 0]+n_*.00015; soma(*tubo(cr, np.interp(np.linspace(0, 1, len(k)), [0, .15, .8, 1], [.0003, .00085, .0006, .0002]), 8), 2, dono, cen)
        for lado in (NA//4, 3*NA//4): soma(*tubo(sec[np.arange(1, 11), lado]+b_*np.sign((sec[5, lado]-cen)@b_)*.0002, .00055, 6), 1, dono, cen)
        soma(*tubo(np.vstack([sec[0], sec[0][:1]])[:-1], .0009, 7, True), 1, dono, cen)
        # --- placas articuladas sobre a falange do meio (no polegar, sobre a de baixo)
        a0, a1 = (j[1], j[2]); e = uni(a1-a0); L = np.linalg.norm(a1-a0); m_ = uni(n0-e*(n0@e)); q_ = np.cross(e, m_); dono = nome(f'NPC {l_} Finger{d}1'); cen = a0+e*L*.5; ab = np.linspace(-1.75, 1.75, 21)
        for t0, t1, sobe in ((.10, .46, .0030), (.40, .74, .0022), (.68, .97, .0014)):
            G = []
            for t in np.linspace(t0, t1, 6):
                o_ = a0+e*L*t; rr = raios(o_, e, m_, q_); r = np.interp(np.mod(ab, 2*pi), np.append(an, 2*pi), np.append(rr, rr[0]))+sobe*.55+.0006+.0008*np.exp(-(ab/.16)**2)-.0004*(t-t0)/(t1-t0); bico = L*.07*np.cos(ab*.9)*((t-t0)/(t1-t0))
                G.append(o_+e*bico[:, None]+m_*(np.cos(ab)*r)[:, None]+q_*(np.sin(ab)*r)[:, None])
            G = np.array(G); nn = G-(a0+e*((G-a0)@e)[..., None]); nn /= np.linalg.norm(nn, axis=2, keepdims=True); H = G-nn*.0009; m, n = G.shape[:2]; o_ = m*n
            F = [(i*n+k, i*n+k+1, (i+1)*n+k+1, (i+1)*n+k) for i in range(m-1) for k in range(n-1)]; F += [tuple(q+o_ for q in f[::-1]) for f in F]; bd = list(range(n))+[i*n+n-1 for i in range(1, m)]+[(m-1)*n+k for k in range(n-2, -1, -1)]+[i*n for i in range(m-2, 0, -1)]; F += [(bd[(q+1) % len(bd)], bd[q], bd[q]+o_, bd[(q+1) % len(bd)]+o_) for q in range(len(bd))]
            soma(np.vstack((G.reshape(-1, 3), H.reshape(-1, 3))), F, 0, dono, cen); soma(*tubo(G[-1]+nn[-1]*.0001, .00042, 6), 1, dono, cen)
        r_ = np.median(raios(a0+e*L*.25, e, m_, q_)); soma(*tubo(np.linspace(a0+e*L*.16+m_*(r_+.0031), a0+e*L*.40+m_*(r_+.0031), 8), np.array([.0003, .0007, .0009, .0009, .0009, .0009, .0007, .0003]), 8), 2, dono, cen)
        # pinos das juntas
        for p, dn, ei, bn in ((j[2], nome(f'NPC {l_} Finger{d}2'), dr, b_),):
            rr = np.median(raios(p+dr*comp*.16, dr, n_, b_))+.0012
            for sd in (-1, 1): c = p+ei*comp*.17+bn*sd*rr; soma(*tubo(np.linspace(c-bn*sd*.0010, c+bn*sd*.0014, 5), np.array([.0021, .0021, .0021, .0019, .0012]), 14), 1, dn, j[2]+dr*comp*.45)
Vg, Vr = np.vstack(Vg), np.vstack(Vr); g = malha('Garras · cibernéticas', Vr, Fg, COL)
for m in (ACO, FIO, LUZ): g.data.materials.append(m)
g.data.polygons.foreach_set('material_index', Mg); Og = np.array(Og)
for n in np.unique(Og): g.vertex_groups.new(name=str(n)).add([int(i) for i in np.where(Og == n)[0]], 1, 'REPLACE')
g.parent = rig; g.modifiers.new('Esqueleto', 'ARMATURE').object = rig


def chave(o, V):
    """chave de forma "Garras" ligada ao controle"""
    o.shape_key_add(name='Recolhidas', from_mix=False); k = o.shape_key_add(name='Garras', from_mix=False); k.data.foreach_set('co', np.asarray(V, np.float32).ravel()); dirigir(k, 'value', 'garras', 0, 1)


chave(g, Vg)
# as unhas se recolhem quando as garras saem
u = bpy.data.objects['Unhas · esmalte preto']; cu = coords(u); novo = cu.copy(); kd = KDTree(10); cs = []
for l_ in 'LR':
    for d in range(5): a, b = osso(f'NPC {l_} Finger{d}2'), osso(f'NPC {l_} Finger{d}1'); cs.append(a+uni(a-b)*.010)
cs = np.array(cs); q = np.linalg.norm(cu[:, None]-cs[None], axis=2).argmin(1); novo = cs[q]+(cu-cs[q])*.15; chave(u, novo)
# ============================================================ pés descalços
corpo = bpy.data.objects['Ânima · corpo']; pe = corpo.copy(); pe.data = corpo.data.copy(); pe.name = pe.data.name = 'Pés · pele'; COL.objects.link(pe)
for m in list(pe.modifiers):
    if m.type == 'MASK': pe.modifiers.remove(m)
import bmesh
bm = bmesh.new(); bm.from_mesh(pe.data); bmesh.ops.delete(bm, geom=[v for v in bm.verts if v.co.z > .145], context='VERTS'); bm.to_mesh(pe.data); bm.free(); pe.data.update()
UNP = bpy.data.objects['Unhas · esmalte preto'].data.materials[0]; UP, TZ = Lote(), Lote(); k = (C.V[:, 2] < .012) & (C.V[:, 1] < -.150); Q = C.V[k]
for s in (-1, 1):
    X = Q[:, 0]*s; q = Q[X > 0]; x = X[X > 0]
    # dedos: vales entre eles aparecem como máximos de y na silhueta da frente
    xs = np.arange(x.min(), x.max(), .0008); fr = np.array([q[np.abs(x-a) < .0011, 1].min() if (np.abs(x-a) < .0011).any() else np.nan for a in xs]); fr = np.interp(xs, xs[~np.isnan(fr)], fr[~np.isnan(fr)])
    pic = [i for i in range(2, len(xs)-2) if fr[i] <= fr[max(0, i-5):i+6].min()+1e-9]; gr = []
    for i in pic:
        if not gr or xs[i]-xs[gr[-1]] > .0075: gr.append(i)
    if len(gr) == 4: fora = np.where(xs > xs[gr[-1]]+.0110)[0]; gr.append(int(fora[np.argmin(fr[fora])]))      # o mínimo fica encoberto pelo quarto dedo
    gr = gr[:5]; print('dedos', s, [(round(xs[i], 4), round(fr[i], 4)) for i in gr])
    for d, i in enumerate(gr):
        esq = xs[gr[d-1]] if d else xs[i]-.022; dire = xs[gr[d+1]] if d+1 < len(gr) else xs[i]+.012; xm = (xs[0]+(xs[i]+dire)/2-.0015)/2 if d == 0 else xs[i]; w = .0064 if d == 0 else .0043-.0003*d; cmp_ = .0125 if d == 0 else .0078-.0005*d; tip = q[np.abs(x-xm) < .003, 1].min(); NV, NU = 12, 11; P = np.empty((NV, NU, 3)); ok = True; dz = uni(np.array([0, -.42, 1.]))
        for a, v in enumerate(np.linspace(0, 1, NV)):
            for b, t in enumerate(np.linspace(-1, 1, NU)):
                lx = w*t*(1-.10*(1-v)**2)*(1-.30*sstep(.80, 1., v)*abs(t)); y = tip+.0012+cmp_*(1-v)+.0016*(t*t)*(1-v)*0-.0014*v*(1-t*t)*0; h, nrm = C.raio(np.array([s*(xm+lx), y, .0])+dz*.03, -dz, .06)
                if h is None: h, nrm = P[a-1, b]+np.array([0, -.0006, -.0004]), dz
                P[a, b] = h
        # a unha é uma lâmina lisa: superfície quadrática ajustada à pele, um pouco acima dela, com cantos arredondados
        vv_, uu_ = np.meshgrid(np.linspace(0, 1, NV), np.linspace(-1, 1, NU), indexing='ij'); A = np.column_stack([np.ones(NV*NU), uu_.ravel(), vv_.ravel(), uu_.ravel()**2, vv_.ravel()**2, uu_.ravel()*vv_.ravel()]); alt_ = (P@dz).ravel(); cf = np.linalg.lstsq(A, alt_, rcond=None)[0]
        for _ in range(4): rs = alt_-A@cf; w_ = 1/(1+(rs/.0004)**2); cf = np.linalg.lstsq(A*w_[:, None], alt_*w_, rcond=None)[0]
        cf[3] = min(cf[3], -.0009 if d else -.0012); pele_ = alt_.reshape(NV, NU); aj = (A@cf).reshape(NV, NU); borda_ = np.maximum(np.abs(uu_)**6, np.abs(2*vv_-1)**8); lam_ = aj+np.clip(np.percentile(pele_-aj, 97), 0, .0016)+.00050-.00035*borda_      # lâmina lisa apoiada nos pontos mais altos da pele
        P = P+dz*(lam_-pele_)[..., None]
        cen_ = P.mean((0, 1)); canto = 1-.16*(np.abs(uu_)**5)*(np.abs(2*vv_-1)**5); P = cen_+(P-cen_)*canto[..., None]
        F = [(a*NU+b, a*NU+b+1, (a+1)*NU+b+1, (a+1)*NU+b) if s > 0 else (a*NU+b, (a+1)*NU+b, (a+1)*NU+b+1, a*NU+b+1) for a in range(NV-1) for b in range(NU-1)]; UP.add(P.reshape(-1, 3), F)
# tornozeleira: corrente fina com pingente de rubi na perna esquerda dela
cen = osso('NPC L Foot'); an = np.linspace(0, 2*pi, 64, endpoint=False); zt = .052-.010*np.cos(an-.5); R_ = np.array([(lambda h: np.linalg.norm((h-np.array([cen[0], cen[1], z_]))[:2]) if h is not None else .04)(C.raio(np.array([cen[0], cen[1], z_]), np.array([math.sin(a), -math.cos(a), 0]), .1)[0]) for a, z_ in zip(an, zt)]); R_ = np.maximum(R_, (np.roll(R_, 1)+np.roll(R_, -1))/2)+.0022
pt = np.column_stack((cen[0]+np.sin(an)*R_, cen[1]-np.cos(an)*R_, zt)); corrente(TZ, np.vstack((pt, pt[:1])), .0044, L=.0060, W=.0040, r=.00062)
pes = [pe, UP.objeto('Pés · unhas', [UNP], COL, C), TZ.objeto('Pés · tornozeleira', [FIO], COL, C)]
for o in pes: mostrar(o, 'descalca', True)
for o in bpy.data.objects:
    if o.name.startswith('Bota'): mostrar(o, 'descalca', False)
dirigir(rig, 'location', 'descalca', 0, -SOLA, 2); rig['altura_descalca'] = -SOLA          # sem a plataforma, ela desce até o chão
# ============================================================ olhos emissivos
for l_, k in (('prata', 1.9), ('rubi', 4.6)):
    for m in bpy.data.objects[f'Ânima · íris {l_}'].data.materials: e = m.node_tree.nodes['Principled BSDF'].inputs['Emission Strength']; dirigir(e, 'default_value', 'olhos_emissivos', e.default_value, k)
print('sem pai:', [o.name for o in bpy.data.objects if o.type == 'MESH' and o.parent is None], 'garras tris', sum(len(p.vertices)-2 for p in g.data.polygons))
salvar(args()[1] if len(args()) > 1 else '09b-opcoes.blend')
