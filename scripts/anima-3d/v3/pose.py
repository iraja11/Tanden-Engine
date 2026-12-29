"""Etapa 10 — proporção da cabeça, pose por IK e cabelo acompanhando os ossos.
uso: pose.py -- entrada saída [repouso|estudio|garras]"""
import sys
from pathlib import Path
sys.path.insert(0, str(Path(__file__).parent))
from comum import *
from mathutils import Quaternion
ent, sai = args()[:2]; modo = args()[2] if len(args()) > 2 else 'estudio'
abrir(ent); rig = bpy.data.objects['Ânima · XP32']; pb = rig.pose.bones; vl = bpy.context.view_layer
B = lambda ini: next(b for b in pb if b.name.startswith(ini)); up = lambda: vl.update()
repouso = {b.name: b.bone.matrix_local.copy() for b in pb}
cabeca = lambda b: b.matrix.translation.copy()


def girar(b, eixo, graus, pivo=None):
    p = pivo or cabeca(b); M = Matrix.Translation(p) @ Matrix.Rotation(math.radians(graus), 4, Vector(eixo)) @ Matrix.Translation(-p); b.matrix = M @ b.matrix; up()


def apontar(b, de, para):
    q = Vector(de).normalized().rotation_difference(Vector(para).normalized()); p = cabeca(b); b.matrix = Matrix.Translation(p) @ q.to_matrix().to_4x4() @ Matrix.Translation(-p) @ b.matrix; up()


def ik(b1, b2, b3, alvo, polo):
    a, b, c = cabeca(b1), cabeca(b2), cabeca(b3); alvo = Vector(alvo); l1, l2 = (b-a).length, (c-b).length; d = alvo-a; D = min(d.length, (l1+l2)*.998); d.normalize()
    x = (l1*l1-l2*l2+D*D)/(2*D); h = math.sqrt(max(l1*l1-x*x, 0)); p = Vector(polo)-a; p -= d*p.dot(d); p.normalize(); cot = a+d*x+p*h
    apontar(b1, b-a, cot-a); apontar(b2, cabeca(b3)-cabeca(b2), alvo-cabeca(b2))


# proporção: cabeça 6% maior, aplicada antes da pose
h = B('NPC Head'); piv = Vector((0, -.030, 1.500)); h.matrix = Matrix.Translation(piv) @ Matrix.Scale(1.06, 4) @ Matrix.Translation(-piv) @ h.matrix; up()
if modo in ('estudio', 'garras'):
    pel = B('NPC Pelvis'); girar(pel, (0, 1, 0), 3.8); girar(pel, (0, 0, 1), -6)
    girar(B('NPC Spine ['), (0, 1, 0), -2.8); girar(B('NPC Spine1'), (0, 1, 0), -3.0); girar(B('NPC Spine2'), (0, 1, 0), -1.4); girar(B('NPC Spine1'), (0, 0, 1), 5); girar(B('NPC Spine2'), (1, 0, 0), -2.2)      # peito aberto, quadril de lado
    girar(B('NPC Neck'), (0, 1, 0), 2.0); girar(B('NPC Head'), (0, 1, 0), 2.4); girar(B('NPC Head'), (0, 0, 1), 3); girar(B('NPC Head'), (1, 0, 0), 1.6)
    # pernas: apoio na direita dela, esquerda à frente e relaxada
    zt = {s: cabeca(B(f'NPC {s} Foot')).z for s in 'LR'}; r0 = {s: repouso[B(f'NPC {s} Foot').name].copy() for s in 'LR'}
    for s, x, y, yaw, polo in (('R', -.084, .012, -10, (-.115, -1, .5)), ('L', .104, -.088, 18, (.22, -1, .52))):
        ft = B(f'NPC {s} Foot'); ik(B(f'NPC {s} Thigh'), B(f'NPC {s} Calf'), ft, (x, y-.023, r0[s].translation.z), polo)
        M = Matrix.Rotation(math.radians(yaw), 4, 'Z') @ r0[s].to_3x3().to_4x4(); M.translation = cabeca(ft); ft.matrix = M; up()
    # braço direito solto ao lado; esquerdo com a mão no quadril
    girar(B('NPC R Clavicle'), (0, 1, 0), -4); girar(B('NPC L Clavicle'), (0, 1, 0), 3)
    a = cabeca(B('NPC R UpperArm')); ik(B('NPC R UpperArm'), B('NPC R Forearm'), B('NPC R Hand'), a+Vector((-.105, -.085, -.462)), a+Vector((-.30, .5, -.2)))
    if modo == 'garras': girar(B('NPC R Clavicle'), (0, 1, 0), 5); a = cabeca(B('NPC R UpperArm')); ik(B('NPC R UpperArm'), B('NPC R Forearm'), B('NPC R Hand'), a+Vector((-.085, -.300, .035)), a+Vector((-.42, .05, -.50)))      # mão erguida, dorso para a câmera
    ik(B('NPC L UpperArm'), B('NPC L Forearm'), B('NPC L Hand'), cabeca(B('NPC Pelvis'))+Vector((.238, -.022, .098)), (.62, .22, 1.12))


    def mao(s, frente, dorso):
        """orienta a mão: dedos para `frente`, dorso para `dorso`"""
        m = B(f'NPC {s} Hand'); f = lambda: (cabeca(B(f'NPC {s} Finger20'))-cabeca(m)).normalized(); apontar(m, f(), frente); fr = f(); ax = cabeca(B(f'NPC {s} Finger10'))-cabeca(B(f'NPC {s} Finger40')); d = fr.cross(ax).normalized()
        r = repouso; dr = (r[B(f'NPC {s} Finger20').name].translation-r[m.name].translation).cross(r[B(f'NPC {s} Finger10').name].translation-r[B(f'NPC {s} Finger40').name].translation); d = d if dr.dot(Vector(((1 if s == 'L' else -1)*.6, 0, .8))) > 0 else -d
        alvo = Vector(dorso); alvo -= fr*alvo.dot(fr); ang = d.angle(alvo); 
        if d.cross(alvo).dot(fr) < 0: ang = -ang
        girar(m, fr, math.degrees(ang))
        return fr, (d*0+alvo).normalized()


    # superfície da roupa na pose: os dedos param nela em vez de atravessar
    from mathutils.bvhtree import BVHTree
    up(); dg = bpy.context.evaluated_depsgraph_get(); sup_ = [BVHTree.FromObject(bpy.data.objects[n], dg) for n in ('Calça · couro', 'Cinto · couro', 'Espartilho · corpo')]


    def folga(p):
        r = 1.
        for t in sup_:
            l, n, _, d = t.find_nearest(p)
            if l is not None and d < abs(r): r = (p-l).dot(n) if (p-l).dot(n) < 0 else d
        return r


    def dedos(s, curvas, leque=0, colide=False):
        dm = (cabeca(B(f'NPC {s} Finger21'))-cabeca(B(f'NPC {s} Finger20'))).normalized()
        for i in (0, 1, 3, 4):      # junta os dedos na direção do médio
            b = B(f'NPC {s} Finger{i}0'); d = (cabeca(B(f'NPC {s} Finger{i}1'))-cabeca(b)).normalized(); apontar(b, d, d.lerp(dm, leque*(.55 if i == 0 else 1)))
        if colide:
            for i, c in enumerate(curvas):
                bs = [B(f'NPC {s} Finger{i}{k}') for k in range(3)]; ini = [b.matrix.copy() for b in bs]; ax = (cabeca(B(f'NPC {s} Finger10'))-cabeca(B(f'NPC {s} Finger40'))).normalized()
                for f in np.linspace(1.6, -2.4, 26):
                    for b, M in zip(bs, ini): b.matrix = M; up()
                    for b, g in zip(bs, c): girar(b, ax, (g if f > 0 else 9)*f*(1 if s == 'R' else -1))
                    j1, j2 = cabeca(bs[1]), cabeca(bs[2]); pt = j2+(j2-j1).normalized()*.030
                    if min(folga(j1)-.0085, folga(j2)-.0080, folga((j2+pt)/2)-.0070, folga(pt)-.0050) > 0: break
                print('dedo', s, i, 'curva', round(float(f), 2), 'folga', round(folga(pt)*1000, 1), 'mm')
            return
        for i, (g1, g2, g3) in enumerate(curvas):
            for k, g in enumerate((g1, g2, g3)):
                b = B(f'NPC {s} Finger{i}{k}'); m = B(f'NPC {s} Hand'); ax = (cabeca(B(f'NPC {s} Finger10'))-cabeca(B(f'NPC {s} Finger40'))).normalized(); girar(b, ax, g*(1 if s == 'R' else -1))


    mao('R', (-.10, -.22, -.97), (-.92, -.30, .10)); mao('L', (-.42, -.80, -.42), (.86, -.30, .42))
    if modo == 'garras': mao('R', (.16, -.20, .97), (-.22, -.95, -.18)); dedos('R', ((-4, 14, 18), (2, 30, 22), (0, 34, 24), (2, 32, 24), (4, 28, 22)), .0)
    else: dedos('R', ((0, 6, 10), (10, 14, 9), (13, 18, 11), (16, 22, 13), (20, 24, 15)), .45)
    dedos('L', ((2, 2, 4), (5, 10, 6), (6, 12, 8), (8, 13, 9), (10, 14, 9)), .30, True)
up()
# ------------------------------------------------ cabelo: pesos cabeça → tronco pela altura
o = bpy.data.objects.get('Ânima · cabelo')
if o:
    hc = o.data; n = len(hc.points); P = np.empty(n*3, np.float32); hc.attributes['position'].data.foreach_get('vector', P); P = P.reshape(-1, 3).astype(float); cz = bpy.context.scene['topo']-.135
    M = {k: np.array(B(k).matrix @ repouso[B(k).name].inverted()) for k in ('NPC Head', 'NPC Spine2', 'NPC Spine1')}
    ap = lambda m: P@m[:3, :3].T+m[:3, 3]; w1 = sstep(cz-.05, cz-.21, P[:, 2]*1.)if False else 1-sstep(cz-.215, cz-.055, P[:, 2]); w2 = 1-sstep(1.05, 1.25, P[:, 2])
    tr = ap(M['NPC Spine2'])*(1-w2)[:, None]+ap(M['NPC Spine1'])*w2[:, None]; Q = ap(M['NPC Head'])*(1-w1)[:, None]+tr*w1[:, None]; hc.attributes['position'].data.foreach_set('vector', Q.astype(np.float32).ravel())
for ob in bpy.data.objects:      # mantém volume nas juntas
    for m in ob.modifiers:
        if m.type == 'ARMATURE': m.use_deform_preserve_volume = True
print({s: tuple(round(v, 3) for v in cabeca(B(f'NPC {s} Foot'))) for s in 'LR'}, {s: tuple(round(v, 3) for v in cabeca(B(f'NPC {s} Hand'))) for s in 'LR'})
salvar(sai)
