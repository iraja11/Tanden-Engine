"""Etapa 5 — olhos (esclera, íris recuada, córnea, linha d'água), cílios e sobrancelhas fio a fio."""
import sys, json
from pathlib import Path
sys.path.insert(0, str(Path(__file__).parent))
from comum import *
from mathutils.bvhtree import BVHTree
abrir('04-pele.blend')
rng = np.random.default_rng(7)
sc = bpy.context.scene; cz = sc['topo']-.135
body = bpy.data.objects['Ânima · corpo']; rig = bpy.data.objects['Ânima · XP32']
info = json.loads((REF/'olhos.json').read_text()); proj = np.load(REF/'projecao.npz')
CAB = colecao('01 · Cabeça')
for n in ('Ânima · olhos', 'Ânima · cílios guia'):
    o = bpy.data.objects.get(n)
    if o: bpy.data.objects.remove(o, do_unlink=True)


def prender(o, osso='NPC Head [Head]'):
    o.parent = rig; g = o.vertex_groups.new(name=osso); g.add(list(range(len(o.data.vertices))), 1, 'REPLACE')
    m = o.modifiers.new('Esqueleto', 'ARMATURE'); m.object = rig


def revolucao(nome, cen, perfil, n=96, frente=None):
    """Gira o perfil [(raio, y)] em torno do eixo do olhar (−Y)."""
    V, F = [], []
    for r, y in perfil:
        for k in range(n):
            a = 2*math.pi*k/n; V.append((cen[0]+r*math.cos(a), cen[1]+y, cen[2]+r*math.sin(a)))
    for i in range(len(perfil)-1):
        for k in range(n):
            a, b = i*n+k, i*n+(k+1) % n; F.append((a, a+n, b+n, b))      # normal para fora: a córnea depende disso no Fresnel
    return malha(nome, V, F, CAB)


def nos(m):
    nt = m.node_tree; return nt, nt.nodes, nt.links, nt.nodes['Principled BSDF']


RI = .0059      # raio da íris
for lado, d in info.items():
    cen = np.array(d['centro']); R = d['R']-.0001
    yl = -math.sqrt(R*R-RI*RI)
    # esclera até o limbo
    th = np.linspace(math.asin(RI/R), math.pi-.02, 48)
    esc = revolucao(f'Ânima · esclera {lado}', cen, [(R*math.sin(t), -R*math.cos(t)) for t in th])
    m = material(f'Esclera {lado}', (.47, .455, .45), .16, Subsurface_Weight=0., Specular_IOR_Level=.5)
    nt, N, L, bs = nos(m)
    tc = N.new('ShaderNodeTexCoord'); vs = N.new('ShaderNodeVectorMath'); vs.operation = 'SUBTRACT'; vs.inputs[1].default_value = cen; L.new(tc.outputs['Object'], vs.inputs[0])
    sp = N.new('ShaderNodeSeparateXYZ'); L.new(vs.outputs[0], sp.inputs[0])
    ax = N.new('ShaderNodeMath'); ax.operation = 'ABSOLUTE'; L.new(sp.outputs[0], ax.inputs[0])
    mr = N.new('ShaderNodeMapRange'); mr.inputs[1].default_value = .0070; mr.inputs[2].default_value = .0150; L.new(ax.outputs[0], mr.inputs[0])
    veia = N.new('ShaderNodeTexNoise'); veia.inputs['Scale'].default_value = 420; veia.inputs['Detail'].default_value = 6; veia.inputs['Distortion'].default_value = 1.6; L.new(tc.outputs['Object'], veia.inputs[0])
    cr = N.new('ShaderNodeValToRGB'); cr.color_ramp.elements[0].position = .47; cr.color_ramp.elements[0].color = (0, 0, 0, 1); cr.color_ramp.elements[1].position = .50; cr.color_ramp.elements[1].color = (1, 1, 1, 1)
    e3 = cr.color_ramp.elements.new(.53); e3.color = (0, 0, 0, 1); L.new(veia.outputs[0], cr.inputs[0])
    mu = N.new('ShaderNodeMath'); mu.operation = 'MULTIPLY'; L.new(cr.outputs[0], mu.inputs[0]); L.new(mr.outputs[0], mu.inputs[1])
    m1 = N.new('ShaderNodeMix'); m1.data_type = 'RGBA'; m1.inputs[6].default_value = (.47, .455, .45, 1); m1.inputs[7].default_value = (.43, .325, .315, 1); L.new(mr.outputs[0], m1.inputs[0])
    m2 = N.new('ShaderNodeMix'); m2.data_type = 'RGBA'; m2.inputs[7].default_value = (.42, .06, .05, 1); L.new(m1.outputs[2], m2.inputs[6])
    mv = N.new('ShaderNodeMath'); mv.operation = 'MULTIPLY'; mv.inputs[1].default_value = .22; L.new(mu.outputs[0], mv.inputs[0]); L.new(mv.outputs[0], m2.inputs[0])
    # limbo: transição escura e macia
    ln = N.new('ShaderNodeCombineXYZ'); L.new(sp.outputs[0], ln.inputs[0]); L.new(sp.outputs[2], ln.inputs[1]); le = N.new('ShaderNodeVectorMath'); le.operation = 'LENGTH'; L.new(ln.outputs[0], le.inputs[0])
    ml = N.new('ShaderNodeMapRange'); ml.inputs[1].default_value = RI; ml.inputs[2].default_value = RI+.0010; ml.inputs[3].default_value = .85; ml.inputs[4].default_value = 0; L.new(le.outputs['Value'], ml.inputs[0])
    m3 = N.new('ShaderNodeMix'); m3.data_type = 'RGBA'; m3.inputs[7].default_value = (.045, .035, .04, 1) if lado == 'prata' else (.06, .004, .008, 1); L.new(ml.outputs[0], m3.inputs[0]); L.new(m2.outputs[2], m3.inputs[6]); L.new(m3.outputs[2], bs.inputs['Base Color'])
    esc.data.materials.append(m)
    # íris côncava e recuada
    pr = [(RI*1.02*k/22, -math.sqrt(R*R-(RI*k/22)**2)+.00016+.00028*(1-(k/22)**2)) for k in range(23)]; pr[0] = (1e-5, pr[0][1])
    ir = revolucao(f'Ânima · íris {lado}', cen, pr)
    uv = ir.data.uv_layers.new(name='UVMap'); c = coords(ir)
    for lp in ir.data.loops:
        v = c[lp.vertex_index]; uv.data[lp.index].uv = (.5+(v[0]-cen[0])/(2.04*RI), .5+(v[2]-cen[2])/(2.04*RI))
    m = material(f'Íris {lado}', (.5, .5, .5), .45); nt, N, L, bs = nos(m)
    t = N.new('ShaderNodeTexImage'); t.image = bpy.data.images.load(str(TEX/f'iris-{lado}.png')); hs = N.new('ShaderNodeHueSaturation'); L.new(t.outputs[0], hs.inputs['Color'])
    hs.inputs['Value'].default_value = 1.15 if lado == 'prata' else .95; hs.inputs['Saturation'].default_value = .60 if lado == 'prata' else 1.18
    uvn = N.new('ShaderNodeTexCoord'); sv = N.new('ShaderNodeVectorMath'); sv.operation = 'DISTANCE'; sv.inputs[1].default_value = (.5, .5, 0); L.new(uvn.outputs['UV'], sv.inputs[0])
    an = N.new('ShaderNodeMapRange'); an.interpolation_type = 'SMOOTHSTEP'; an.inputs[1].default_value = .34; an.inputs[2].default_value = .50; an.inputs[3].default_value = 1; an.inputs[4].default_value = .16; L.new(sv.outputs['Value'], an.inputs[0])      # anel escuro do limbo
    es = N.new('ShaderNodeMix'); es.data_type = 'RGBA'; es.blend_type = 'MULTIPLY'; es.inputs[0].default_value = 1; L.new(hs.outputs[0], es.inputs[6]); L.new(an.outputs[0], es.inputs[7])
    L.new(es.outputs[2], bs.inputs['Base Color']); L.new(es.outputs[2], bs.inputs['Emission Color']); bs.inputs['Emission Strength'].default_value = .05 if lado == 'prata' else 1.05
    b = N.new('ShaderNodeBump'); b.inputs['Distance'].default_value = .0003; b.inputs['Strength'].default_value = .5; L.new(t.outputs[0], b.inputs['Height']); L.new(b.outputs[0], bs.inputs['Normal'])
    ir.data.materials.append(m)
    # córnea: calota transparente com reflexo nítido
    rc = .0079; prof = []
    for k in range(26):
        r = (RI+.0012)*k/25; bul = .0020*(1-min(1, r/(RI+.0008))**2)**1.0; prof.append((max(r, 1e-5), -math.sqrt(R*R-r*r)-.00006-bul))
    cn = revolucao(f'Ânima · córnea {lado}', cen, prof)
    m = bpy.data.materials.new(f'Córnea {lado}'); m.use_nodes = True; nt = m.node_tree; N, L = nt.nodes, nt.links; N.remove(N['Principled BSDF'])
    out = N['Material Output']; tr = N.new('ShaderNodeBsdfTransparent'); gl = N.new('ShaderNodeBsdfAnisotropic') if False else N.new('ShaderNodeBsdfGlossy'); gl.inputs['Roughness'].default_value = .03
    fr = N.new('ShaderNodeFresnel'); fr.inputs[0].default_value = 1.42; mx = N.new('ShaderNodeMixShader'); L.new(fr.outputs[0], mx.inputs[0]); L.new(tr.outputs[0], mx.inputs[1]); L.new(gl.outputs[0], mx.inputs[2]); L.new(mx.outputs[0], out.inputs[0])
    cn.data.materials.append(m); cn.visible_shadow = False
    for o in (esc, ir, cn): prender(o)

# ---------------------------------------------------------------- superfície de apoio
arm = [m for m in body.modifiers if m.type == 'ARMATURE'][0]; ss = [m for m in body.modifiers if m.type == 'SUBSURF'][0]
arm.show_viewport = False; ss.levels = 3
dg = bpy.context.evaluated_depsgraph_get(); dg.update(); bv = BVHTree.FromObject(body, dg)


def pele_em(x, z):
    h = bv.ray_cast(Vector((x, -1, z)), Vector((0, 1, 0)))
    return np.array(h[0]), np.array(h[1])


def fios(nome, curvas, raios, mt, lados=5):
    """Tubos afinados: curvas [(n,3)], raios [r0]"""
    V, F = [], []
    for c, r0 in zip(curvas, raios):
        n = len(c); t = np.gradient(c, axis=0); t /= np.linalg.norm(t, axis=1)[:, None]+1e-12
        up = np.array([0, 0, 1.]) if abs(t[0][2]) < .9 else np.array([1., 0, 0]); u = np.cross(t, up); u /= np.linalg.norm(u, axis=1)[:, None]+1e-12; w = np.cross(t, u); b = len(V)
        for i in range(n):
            r = r0*(1-(i/(n-1))**1.8*.93)
            for k in range(lados):
                a = 2*math.pi*k/lados; V.append(c[i]+(u[i]*math.cos(a)+w[i]*math.sin(a))*r)
        for i in range(n-1):
            for k in range(lados):
                F.append((b+i*lados+k, b+i*lados+(k+1) % lados, b+(i+1)*lados+(k+1) % lados, b+(i+1)*lados+k))
    o = malha(nome, V, F, CAB); o.data.materials.append(mt); prender(o); return o


pelo = material('Cílios e sobrancelhas', (.0045, .0035, .0045), .55, Specular_IOR_Level=.18)
cil = []; rc = []
for lado, d in info.items():
    s = -1 if d['centro'][0] < 0 else 1
    for borda, n, comp, sinal in (('sup', 200, .0086, 1), ('inf', 85, .0052, -1)):
        P = np.array(d[borda]); x0, x1 = P[:, 0].min(), P[:, 0].max()
        # suaviza o contorno medido por raios
        cz_ = np.polyfit((P[:, 0]-P[:, 0].mean())/.01, P[:, 2], 5); cy_ = np.polyfit((P[:, 0]-P[:, 0].mean())/.01, P[:, 1], 4)
        f = lambda x: np.array([x, np.polyval(cy_, (x-P[:, 0].mean())/.01), np.polyval(cz_, (x-P[:, 0].mean())/.01)])
        for i in range(n):
            u = (i+rng.uniform(-.3, .3))/n; u = min(max(u, .02), .985); x = x0+(x1-x0)*u
            ext = u if s > 0 else 1-u               # 0 = canto interno, 1 = externo
            if borda == 'inf' and ext < .22 and rng.random() < .6: continue
            raiz = f(x)+np.array([0, -.0004, .0002*sinal]); tufo = np.sin(i*1.05)*.10
            L_ = comp*(.42+.75*ext**.8)*(rng.uniform(.78, 1.08)) if borda == 'sup' else comp*(.55+.55*ext)*rng.uniform(.7, 1.1)
            leque = s*(ext-.36)*1.15+tufo*s+rng.normal(0, .06)
            dirx = leque; t = np.linspace(0, 1, 9)
            if borda == 'sup': cur = np.column_stack((dirx*t*.85, -np.sin(t*1.25)*.92, -.16*t+.74*t**2.1))
            else: cur = np.column_stack((dirx*t*.8, -np.sin(t*1.2)*.62, -.75*t+.18*t**2))
            cil.append(raiz+cur*L_); rc.append(.000075 if borda == 'sup' else .00005)
fios('Ânima · cílios', cil, rc, pelo)

# linha d'água: menisco brilhante na pálpebra inferior
agua = bpy.data.materials.new('Linha d\'água'); agua.use_nodes = True; N, L = agua.node_tree.nodes, agua.node_tree.links; N.remove(N['Principled BSDF'])
tr = N.new('ShaderNodeBsdfTransparent'); gl = N.new('ShaderNodeBsdfGlossy'); gl.inputs['Roughness'].default_value = .04; fr = N.new('ShaderNodeFresnel'); fr.inputs[0].default_value = 1.45; mx = N.new('ShaderNodeMixShader')
L.new(fr.outputs[0], mx.inputs[0]); L.new(tr.outputs[0], mx.inputs[1]); L.new(gl.outputs[0], mx.inputs[2]); L.new(mx.outputs[0], N['Material Output'].inputs[0])
ls, lr = [], []
for lado, d in info.items():
    P = np.array(d['inf']); cen = np.array(d['centro']); R = d['R']
    c = P[6:-6].copy(); ks = np.ones(9)/9; c[4:-4, 2] = np.convolve(c[:, 2], ks, 'valid'); c[:, 2] += .0002
    r2 = np.maximum(R*R-(c[:, 0]-cen[0])**2-(c[:, 2]-cen[2])**2, 0); c[:, 1] = cen[1]-np.sqrt(r2)-.00012; ls.append(c[::3]); lr.append(.00028)
o = fios('Ânima · linha d\'água', ls, lr, agua, 8); o.visible_shadow = False

# ---------------------------------------------------------------- sobrancelhas: segue a densidade pintada na placa
im = bpy.data.images.load(str(TEX/'fonte-frente.png')); W, H = im.size; px = np.empty(W*H*4, np.float32); im.pixels.foreach_get(px); px = px.reshape(H, W, 4)[::-1, :, :3].mean(2)
sx, sy = proj['sx'], proj['sy']; A, res = proj['A'], proj['res']


def mundo(u, v):
    """px da placa → (x, z), invertendo a projeção com a correção local por vizinhança."""
    x, z = (u-sx[1])/sx[0], (v-sy[1])/sy[0]
    for _ in range(4):
        w = 1/(((A-[x, z])**2).sum(1)+1e-6)**2; r = (res*w[:, None]).sum(0)/w.sum(); x, z = (u-r[0]-sx[1])/sx[0], (v-r[1]-sy[1])/sy[0]
    return x, z


P = np.array(json.loads(Path(args()[0]).read_text())['placa']['points'])[:, :2]*[W, H]
sob, rs = [], []
for ids_s, ids_i in (([70, 63, 105, 66, 107], [46, 53, 52, 65, 55]), ([300, 293, 334, 296, 336], [276, 283, 282, 295, 285])):
    sup, inf = P[ids_s], P[ids_i]; cxs = (sup+inf)/2; x0, x1 = min(sup[:, 0].min(), inf[:, 0].min())-14, max(sup[:, 0].max(), inf[:, 0].max())+10
    y0, y1 = sup[:, 1].min()-12, inf[:, 1].max()+12; s = -1 if cxs[0, 0] < W/2 else 1; k = 0; tent = 0
    interno, externo = cxs[4], cxs[0]
    while k < 400 and tent < 60000:
        tent += 1; u, v = rng.uniform(x0, x1), rng.uniform(y0, y1); dens = np.clip((.31-px[int(v), int(u)])/.16, 0, 1)
        yc = np.interp(u, *(cxs[np.argsort(cxs[:, 0])].T)); 
        if abs(v-yc) > 17-7*np.clip((u-interno[0])/(externo[0]-interno[0]), 0, 1) or rng.random() > dens: continue
        k += 1; t = np.clip((u-interno[0])/(externo[0]-interno[0]), 0, 1); dy = (v-yc)/16
        # direção: sobe na cabeça da sobrancelha e deita para fora na cauda
        ang = np.radians(44*(1-t)**1.6-6-30*t*np.clip(t-.55, 0, 1)*2-dy*20*(1-t))+rng.normal(0, .06)
        L_ = rng.uniform(.0036, .0058)*(1-.30*t); pts = []
        x, z = mundo(u, v)
        for q in np.linspace(0, 1, 6):
            a = ang-q*.35; xx, zz = x+s*math.cos(a)*L_*q, z+math.sin(a)*L_*q
            p_, n_ = pele_em(xx, zz); pts.append(p_+n_*(.00010+.00075*math.sin(q*2.4)*.8))
        sob.append(np.array(pts)); rs.append(rng.uniform(.000045, .000065))
print('fios de sobrancelha', len(sob), 'cílios', len(cil))
fios('Ânima · sobrancelhas', sob, rs, pelo, 4)
arm.show_viewport = True; ss.levels = 1
for n in ('Ânima · dentes', 'Ânima · língua'): mover(bpy.data.objects[n], CAB)
salvar('05-olhos.blend')
