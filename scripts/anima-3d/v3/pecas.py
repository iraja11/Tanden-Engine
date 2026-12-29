"""Biblioteca de modelagem: malhas de apoio sobre o corpo, tubos, vivos, costuras, ilhoses, fivelas, correntes e pesos."""
from comum import *
from mathutils.bvhtree import BVHTree
from mathutils.kdtree import KDTree


class Corpo:
    """Superfície de repouso do corpo (sem esqueleto), para lançar raios e transferir pesos."""
    def __init__(s, nivel=2):
        s.o = bpy.data.objects['Ânima · corpo']; arm = [m for m in s.o.modifiers if m.type == 'ARMATURE'][0]; ss = [m for m in s.o.modifiers if m.type == 'SUBSURF'][0]
        v0 = arm.show_viewport; l0 = ss.levels; mk = [m for m in s.o.modifiers if m.type == 'MASK']; [setattr(m, 'show_viewport', False) for m in mk]; arm.show_viewport = False; ss.levels = nivel
        dg = bpy.context.evaluated_depsgraph_get(); dg.update(); ev = s.o.evaluated_get(dg); me = ev.to_mesh()
        V = np.empty(len(me.vertices)*3); me.vertices.foreach_get('co', V); s.V = V.reshape(-1, 3)
        N = np.empty(len(me.vertices)*3); me.vertices.foreach_get('normal', N); s.N = N.reshape(-1, 3)
        me.calc_loop_triangles(); T = np.empty(len(me.loop_triangles)*3, int); me.loop_triangles.foreach_get('vertices', T); s.T = T.reshape(-1, 3)
        s.bv = BVHTree.FromPolygons([tuple(v) for v in s.V], [tuple(map(int, t)) for t in s.T])
        arm.show_viewport = v0; ss.levels = l0; [setattr(m, 'show_viewport', True) for m in mk]
        # pesos na malha base
        b = s.o.data; s.base = coords(s.o); s.grupos = [g.name for g in s.o.vertex_groups]; s.W = {}
        for v in b.vertices:
            for g in v.groups:
                nome = s.grupos[g.group]
                if nome.startswith('NPC') and g.weight > 1e-4: s.W.setdefault(nome, {})[v.index] = g.weight
        s.nomes = sorted(s.W); s.M = np.zeros((len(s.base), len(s.nomes)))
        for j, n in enumerate(s.nomes):
            i = np.fromiter(s.W[n].keys(), int); s.M[i, j] = np.fromiter(s.W[n].values(), float)
        s.M /= np.maximum(s.M.sum(1, keepdims=True), 1e-9)
        s.kd = KDTree(len(s.base)); [s.kd.insert(p, i) for i, p in enumerate(s.base)]; s.kd.balance()

    def raio(s, o, d, maxd=1.):
        h = s.bv.ray_cast(Vector(o), Vector(d), maxd); return (np.array(h[0]), np.array(h[1])) if h[0] is not None else (None, None)

    def perto(s, p):
        l, n, _, d = s.bv.find_nearest(Vector(p)); return np.array(l), np.array(n), d

    def pesos(s, pts, k=6):
        r = np.zeros((len(pts), len(s.nomes)))
        for i, p in enumerate(pts):
            q = s.kd.find_n(Vector(p), k); w = np.array([1/(d+1e-4)**2 for _, _, d in q]); r[i] = (s.M[[j for _, j, _ in q]]*w[:, None]).sum(0)/w.sum()
        return r

    def prender(s, o, rigido=None, k=6):
        """Pesos da pele mais próxima; rigido = lista de rótulos por vértice (cada rótulo recebe um peso único)."""
        c = coords(o); rig = bpy.data.objects['Ânima · XP32']
        if rigido is None: W = s.pesos(c, k)
        else:
            rigido = np.asarray(rigido); W = np.zeros((len(c), len(s.nomes))); u, inv = np.unique(rigido, return_inverse=True)
            cen = np.array([c[inv == i].mean(0) for i in range(len(u))]); W = s.pesos(cen, 10)[inv]
        o.vertex_groups.clear()
        for j, n in enumerate(s.nomes):
            w = W[:, j]; i = np.where(w > .002)[0]
            if not len(i): continue
            g = o.vertex_groups.new(name=n)
            for q in np.unique(np.round(w[i], 3)): g.add([int(x) for x in i[np.round(w[i], 3) == q]], float(q), 'REPLACE')
        o.parent = rig; m = o.modifiers.new('Esqueleto', 'ARMATURE'); m.object = rig
        return o


class Lote:
    """Acumula muitas peças pequenas numa malha só, com rótulo rígido e material por peça."""
    def __init__(s): s.V, s.F, s.R, s.MI, s.n = [], [], [], [], 0; s.r = 0

    def add(s, V, F, rot=None, mi=0):
        V = np.asarray(V, float); b = s.n
        s.V.append(V); s.F += [tuple(int(i)+b for i in f) for f in F]; s.MI += [mi]*len(F); s.n += len(V)
        if rot is None: s.r += 1; rot = s.r
        s.R.append(np.full(len(V), rot)); return rot

    def objeto(s, nome, mats, col, corpo=None, macio=False):
        o = malha(nome, np.vstack(s.V), s.F, col)
        for m in mats: o.data.materials.append(m)
        if len(o.data.polygons) == len(s.MI): o.data.polygons.foreach_set('material_index', s.MI)
        if corpo: corpo.prender(o, None if macio else np.concatenate(s.R))
        return o


# ------------------------------------------------------------------ geometria
def quadro(c, fechado=False, ref=(0, 0, 1)):
    c = np.asarray(c, float); t = np.roll(c, -1, 0)-np.roll(c, 1, 0) if fechado else np.gradient(c, axis=0)
    t /= np.linalg.norm(t, axis=1)[:, None]+1e-12
    u = np.empty_like(t); r = np.array(ref, float)
    if abs(t[0]@r) > .9: r = np.array([1., 0, 0])
    v = r-t[0]*(r@t[0]); u[0] = v/np.linalg.norm(v)
    for i in range(1, len(c)):
        v = u[i-1]-t[i]*(u[i-1]@t[i]); u[i] = v/(np.linalg.norm(v)+1e-12)
    return t, u, np.cross(t, u)


def tubo(c, r, lados=8, fechado=False, ref=(0, 0, 1), tampas=True):
    c = np.asarray(c, float); n = len(c); r = np.broadcast_to(r, (n,)); _, u, w = quadro(c, fechado, ref)
    a = np.arange(lados)*2*math.pi/lados
    V = (c[:, None]+(u[:, None]*np.cos(a)[None, :, None]+w[:, None]*np.sin(a)[None, :, None])*r[:, None, None]).reshape(-1, 3)
    F = [(i*lados+k, i*lados+(k+1) % lados, ((i+1) % n)*lados+(k+1) % lados, ((i+1) % n)*lados+k) for i in range(n if fechado else n-1) for k in range(lados)]
    if tampas and not fechado: F += [tuple(range(lados))[::-1], tuple((n-1)*lados+k for k in range(lados))]
    return V, F


def fita(c, nrm, larg, esp, fechado=False, chanfro=.25):
    """Tira de seção retangular chanfrada seguindo c, com a face voltada para nrm."""
    c = np.asarray(c, float); nrm = np.asarray(nrm, float); n = len(c)
    t = np.roll(c, -1, 0)-np.roll(c, 1, 0) if fechado else np.gradient(c, axis=0); t /= np.linalg.norm(t, axis=1)[:, None]+1e-12
    nrm = nrm-t*(nrm*t).sum(1)[:, None]; nrm /= np.linalg.norm(nrm, axis=1)[:, None]+1e-12; b = np.cross(t, nrm); h = np.broadcast_to(larg, (n,))/2; e = esp
    k = e*chanfro*1.6
    pf = [(-1, 0, 0), (-1, 0, e*.6), (-1, k, e), (0, 0, e*1.04), (1, -k, e), (1, 0, e*.6), (1, 0, 0)]
    V = np.stack([c+b*(sg*h+dx)[:, None]+nrm*dz for sg, dx, dz in pf], 1).reshape(-1, 3); m = len(pf)
    F = [(i*m+j, i*m+(j+1) % m, ((i+1) % n)*m+(j+1) % m, ((i+1) % n)*m+j) for i in range(n if fechado else n-1) for j in range(m)]
    if not fechado: F += [tuple(range(m))[::-1], tuple((n-1)*m+j for j in range(m))]
    return V, F


def toro(cen, eixo, R, r, nR=36, nr=10, up=None, elipse=1.):
    eixo = np.asarray(eixo, float); eixo /= np.linalg.norm(eixo); up = np.array([0, 0, 1.]) if up is None else np.asarray(up, float)
    if abs(up@eixo) > .95: up = np.array([1., 0, 0])
    u = up-eixo*(up@eixo); u /= np.linalg.norm(u); w = np.cross(eixo, u); a = np.arange(nR)*2*math.pi/nR
    return tubo(np.asarray(cen)+u*(np.cos(a)*R*elipse)[:, None]+w*(np.sin(a)*R)[:, None], r, nr, True, ref=tuple(eixo))


def revolver(cen, eixo, perfil, n=20):
    """perfil [(raio, altura ao longo do eixo)]"""
    eixo = np.asarray(eixo, float); eixo /= np.linalg.norm(eixo); r0 = np.array([0, 0, 1.]) if abs(eixo[2]) < .9 else np.array([1., 0, 0])
    u = r0-eixo*(r0@eixo); u /= np.linalg.norm(u); w = np.cross(eixo, u); V = []; m = len(perfil)
    for r, h in perfil:
        for k in range(n):
            a = 2*math.pi*k/n; V.append(np.asarray(cen)+eixo*h+(u*math.cos(a)+w*math.sin(a))*max(r, 1e-6))
    F = [(i*n+k, i*n+(k+1) % n, (i+1)*n+(k+1) % n, (i+1)*n+k) for i in range(m-1) for k in range(n)]
    return np.array(V), F


def ilhos(cen, nrm, R=.0036): return revolver(cen, nrm, [(R*.52, -.0008), (R*.52, .0009), (R*.62, .0015), (R*.80, .0016), (R, .0009), (R*1.02, -.0003)], 18)


def rebite(cen, nrm, R=.003): return revolver(cen, nrm, [(R*1.05, -.0004), (R, .0006), (R*.80, .0016), (R*.45, .0023), (0, .0025)], 16)


def pontos(c, nrm, passo=.0034, comp=.0021, r=.00028, alt=.0002):
    """Costura aparente: pontinhos de linha ao longo da curva."""
    c = np.asarray(c, float); s = np.concatenate(([0], np.cumsum(np.linalg.norm(np.diff(c, axis=0), axis=1)))); V, F, b = [], [], 0
    for q in np.arange(passo/2, s[-1]-comp, passo):
        t = np.linspace(q, q+comp, 4); p = np.column_stack([np.interp(t, s, c[:, k]) for k in range(3)]); n_ = np.column_stack([np.interp(t, s, np.asarray(nrm)[:, k]) for k in range(3)])
        p = p+n_*(alt+np.array([-.0002, r*.7, r*.7, -.0002]))[:, None]; v, f = tubo(p, r, 5, tampas=False); V.append(v); F += [tuple(i+b for i in x) for x in f]; b += len(v)
    return (np.vstack(V), F) if V else (np.zeros((0, 3)), [])


def fivela(cen, nrm, dirc, L=.030, H=.034, r=.0022):
    """Fivela retangular arredondada + pino. dirc = direção da tira."""
    nrm, dirc = [np.asarray(x, float)/np.linalg.norm(x) for x in (nrm, dirc)]; dirc = dirc-nrm*(dirc@nrm); dirc /= np.linalg.norm(dirc); b = np.cross(nrm, dirc)
    a = np.linspace(0, 2*math.pi, 48, endpoint=False); q = 5.; se = lambda x: np.sign(x)*np.abs(x)**(2/q)
    c = np.asarray(cen)+dirc*(se(np.cos(a))*L/2)[:, None]+b*(se(np.sin(a))*H/2)[:, None]+nrm*(r*.9)
    V, F = tubo(c, r, 8, True, ref=tuple(nrm)); p = np.asarray(cen)+nrm*(r*1.9)+dirc*np.linspace(-L/2-.001, L/2+.0025, 8)[:, None]; v, f = tubo(p, r*.62, 8)
    return np.vstack((V, v)), F+[tuple(i+len(V) for i in x) for x in f]


def elo(cen, t, up, L=.0095, W=.0062, r=.00105):
    t = np.asarray(t, float)/np.linalg.norm(t); up = np.asarray(up, float); up = up-t*(up@t); up /= np.linalg.norm(up)+1e-9; a = np.linspace(0, 2*math.pi, 20, endpoint=False); q = 2.8
    se = lambda x: np.sign(x)*np.abs(x)**(2/q); return tubo(np.asarray(cen)+t*(se(np.cos(a))*L/2)[:, None]+up*(se(np.sin(a))*W/2)[:, None], r, 7, True, ref=tuple(np.cross(t, up)))


def corrente(lote, c, passo=.0072, **kw):
    c = np.asarray(c, float); s = np.concatenate(([0], np.cumsum(np.linalg.norm(np.diff(c, axis=0), axis=1)))); q = np.arange(0, s[-1], passo); p = np.column_stack([np.interp(q, s, c[:, k]) for k in range(3)])
    t, u, w = quadro(p)
    for i in range(len(p)): lote.add(*elo(p[i], t[i], u[i]*math.cos(.78+1.57*(i % 2))+w[i]*math.sin(.78+1.57*(i % 2)), **kw), mi=0)


def bezier(P, n=24):
    """Catmull-Rom por pontos."""
    P = np.asarray(P, float); Q = np.vstack((2*P[0]-P[1], P, 2*P[-1]-P[-2])); out = []
    for i in range(1, len(Q)-2):
        for t in np.linspace(0, 1, n, endpoint=False):
            out.append(.5*((2*Q[i])+(-Q[i-1]+Q[i+1])*t+(2*Q[i-1]-5*Q[i]+4*Q[i+1]-Q[i+2])*t*t+(-Q[i-1]+3*Q[i]-3*Q[i+1]+Q[i+2])*t**3))
    return np.array(out+[P[-1]])


def grade(V, nu, nv, fecha_u=True, uv=None, nome='g', col=None):
    """V[(iv,iu)] → malha de quads com UV por canto (sem emenda torta)."""
    V = np.asarray(V).reshape(nv, nu, 3); F = []; U = []
    for i in range(nv-1):
        for k in range(nu if fecha_u else nu-1):
            q = (k+1) % nu; F.append((i*nu+k, i*nu+q, (i+1)*nu+q, (i+1)*nu+k))
            if uv is not None:
                k1 = k+1; g = lambda ii, kk: uv[ii, kk] if kk < uv.shape[1] else uv[ii, 0]+uv[ii, -1]-uv[ii, -2]
                U += [g(i, k), g(i, k1), g(i+1, k1), g(i+1, k)]
    o = malha(nome, V.reshape(-1, 3), F, col)
    if uv is not None and len(o.data.loops) == len(U): o.data.uv_layers.new(name='UVMap').data.foreach_set('uv', np.asarray(U, np.float32).ravel())
    return o


# ------------------------------------------------------------------ materiais
def _tex(nt, arq, esc, obj=True, cor=False):
    N, L = nt.nodes, nt.links; t = N.new('ShaderNodeTexImage'); t.image = bpy.data.images.load(str(TEX/arq), check_existing=True)
    if not cor: t.image.colorspace_settings.name = 'Non-Color'
    g = N.new('ShaderNodeTexCoord'); mp = N.new('ShaderNodeMapping'); mp.inputs['Scale'].default_value = (esc,)*3
    L.new(g.outputs['Object' if obj else 'UV'], mp.inputs[0]); L.new(mp.outputs[0], t.inputs[0])
    if obj: t.projection = 'BOX'; t.projection_blend = .35
    return t


def couro(nome, cor, rug=.42, esc=9., relevo=.00035, desgaste=.16, brilho=.0):
    m = material(nome, cor, rug); nt = m.node_tree; N, L = nt.nodes, nt.links; bs = N['Principled BSDF']
    h = _tex(nt, 'couro-altura.png', esc); g = _tex(nt, 'couro-gasto.png', esc*.32)
    b = N.new('ShaderNodeBump'); b.inputs['Distance'].default_value = relevo; b.inputs['Strength'].default_value = .85; L.new(h.outputs[0], b.inputs['Height'])
    ru = N.new('ShaderNodeTexNoise'); ru.inputs['Scale'].default_value = 16; ru.inputs['Detail'].default_value = 5; tc = N.new('ShaderNodeTexCoord'); L.new(tc.outputs['Object'], ru.inputs[0])
    b2 = N.new('ShaderNodeBump'); b2.inputs['Distance'].default_value = .0035; b2.inputs['Strength'].default_value = .22; L.new(ru.outputs[0], b2.inputs['Height']); L.new(b2.outputs[0], b.inputs['Normal']); L.new(b.outputs[0], bs.inputs['Normal'])
    mr = N.new('ShaderNodeMapRange'); mr.inputs[1].default_value = .3; mr.inputs[2].default_value = .72; mr.inputs[3].default_value = rug-desgaste; mr.inputs[4].default_value = rug+desgaste; L.new(g.outputs[0], mr.inputs[0]); L.new(mr.outputs[0], bs.inputs['Roughness'])
    mc = N.new('ShaderNodeMix'); mc.data_type = 'RGBA'; mc.inputs[6].default_value = (*[c*.55 for c in cor], 1); mc.inputs[7].default_value = (*[min(1, c*1.35+.004) for c in cor], 1); L.new(h.outputs[0], mc.inputs[0]); L.new(mc.outputs[2], bs.inputs['Base Color'])
    bs.inputs['Specular IOR Level'].default_value = .5; bs.inputs['Coat Weight'].default_value = brilho; bs.inputs['Coat Roughness'].default_value = .22
    return m


def metal(nome='Prata envelhecida', cor=(.58, .57, .58), rug=.24):
    m = material(nome, cor, rug, 1.); nt = m.node_tree; N, L = nt.nodes, nt.links; bs = N['Principled BSDF']
    r = N.new('ShaderNodeTexNoise'); r.inputs['Scale'].default_value = 260; r.inputs['Detail'].default_value = 4; tc = N.new('ShaderNodeTexCoord'); L.new(tc.outputs['Object'], r.inputs[0])
    mr = N.new('ShaderNodeMapRange'); mr.inputs[1].default_value = .3; mr.inputs[2].default_value = .7; mr.inputs[3].default_value = rug-.08; mr.inputs[4].default_value = rug+.14; L.new(r.outputs[0], mr.inputs[0]); L.new(mr.outputs[0], bs.inputs['Roughness'])
    ao = N.new('ShaderNodeAmbientOcclusion'); ao.inputs['Distance'].default_value = .003; ao.samples = 4; mc = N.new('ShaderNodeMix'); mc.data_type = 'RGBA'; mc.inputs[6].default_value = (.05, .045, .05, 1); mc.inputs[7].default_value = (*cor, 1); L.new(ao.outputs['AO'], mc.inputs[0]); L.new(mc.outputs[2], bs.inputs['Base Color'])
    return m


def renda(nome, arq, cor=(.115, .006, .016), esc=(1, 1), claro=1.9):
    m = bpy.data.materials.new(nome); m.use_nodes = True; nt = m.node_tree; N, L = nt.nodes, nt.links; bs = N['Principled BSDF']; m.diffuse_color = (*cor, 1)
    t = N.new('ShaderNodeTexImage'); t.image = bpy.data.images.load(str(TEX/arq), check_existing=True); t.image.colorspace_settings.name = 'Non-Color'; t.interpolation = 'Cubic'
    uv = N.new('ShaderNodeUVMap'); uv.uv_map = 'UVMap'; mp = N.new('ShaderNodeMapping'); mp.inputs['Scale'].default_value = (*esc, 1); L.new(uv.outputs[0], mp.inputs[0]); L.new(mp.outputs[0], t.inputs[0])
    mr = N.new('ShaderNodeMapRange'); mr.inputs[1].default_value = .17; mr.inputs[2].default_value = .40; L.new(t.outputs[0], mr.inputs[0]); L.new(mr.outputs[0], bs.inputs['Alpha'])
    mc = N.new('ShaderNodeMix'); mc.data_type = 'RGBA'; mc.inputs[6].default_value = (*[c*.35 for c in cor], 1); mc.inputs[7].default_value = (*[min(1, c*claro) for c in cor], 1); L.new(t.outputs[0], mc.inputs[0]); L.new(mc.outputs[2], bs.inputs['Base Color'])
    b = N.new('ShaderNodeBump'); b.inputs['Distance'].default_value = .0007; b.inputs['Strength'].default_value = .8; L.new(t.outputs[0], b.inputs['Height']); L.new(b.outputs[0], bs.inputs['Normal'])
    bs.inputs['Roughness'].default_value = .55; bs.inputs['Sheen Weight'].default_value = .08; bs.inputs['Sheen Roughness'].default_value = .4; bs.inputs['Sheen Tint'].default_value = (.75, .22, .30, 1)
    return m
