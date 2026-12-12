"""Ânima / Nocturne — escultura original em volume, construída no Blender.

Uso: blender -b --factory-startup --python scripts/anima-3d/criar.py -- --preview
Sem --preview, salva o projeto, exporta GLB e renderiza as câmeras finais.
"""
import bpy
import math
import random
import sys
from pathlib import Path
from mathutils import Vector
from math import sin, cos, pi, sqrt, exp

ROOT = Path(__file__).resolve().parents[2]
OUT = ROOT / 'output/anima-3d'
OUT.mkdir(parents=True, exist_ok=True)
PREVIEW = '--preview' in sys.argv
random.seed(11)
bpy.ops.object.select_all(action='SELECT')
bpy.ops.object.delete(use_global=False)
for c in list(bpy.data.collections):
    if c.name != 'Collection':
        bpy.data.collections.remove(c)
scene = bpy.context.scene
COL = None


def collection(name):
    global COL
    COL = bpy.data.collections.new(name)
    scene.collection.children.link(COL)
    return COL


def move(obj):
    for c in list(obj.users_collection):
        c.objects.unlink(obj)
    COL.objects.link(obj)
    return obj


def material(name, color, metallic=0, rough=.4, subsurface=0, emission=0):
    m = bpy.data.materials.new(name)
    m.diffuse_color = (*color, 1)
    m.use_nodes = True
    p = m.node_tree.nodes.get('Principled BSDF')
    p.inputs['Base Color'].default_value = (*color, 1)
    p.inputs['Metallic'].default_value = metallic
    p.inputs['Roughness'].default_value = rough
    p.inputs['Subsurface Weight'].default_value = subsurface
    p.inputs['Subsurface Radius'].default_value = (1, .45, .3)
    if emission:
        p.inputs['Emission Color'].default_value = (*color, 1)
        p.inputs['Emission Strength'].default_value = emission
    return m


def micro(m, scale, strength, distance):
    nt = m.node_tree
    n = nt.nodes.new('ShaderNodeTexNoise')
    n.inputs['Scale'].default_value = scale
    n.inputs['Detail'].default_value = 2
    bump = nt.nodes.new('ShaderNodeBump')
    bump.inputs['Strength'].default_value = strength
    bump.inputs['Distance'].default_value = distance
    nt.links.new(n.outputs['Fac'], bump.inputs['Height'])
    nt.links.new(bump.outputs['Normal'], nt.nodes.get('Principled BSDF').inputs['Normal'])


skin = material('01 · Porcelana viva / pele', (.65, .48, .44), rough=.43, subsurface=.085)
micro(skin, 185, .17, .009)
lip = material('02 · Batom ameixa quase preto', (.022, .006, .015), rough=.29)
ink = material('03 · Tinta e delineado', (.009, .006, .014), rough=.53)
ink.node_tree.nodes.get('Principled BSDF').inputs['Specular IOR Level'].default_value = .12
crease = material('04 · Sombra rosada', (.18, .077, .08), rough=.6)
sclera = material('05 · Esclera marfim', (.73, .76, .70), rough=.23, subsurface=.025)
iris = material('06 · Íris prata', (.19, .29, .28), metallic=.3, rough=.27)
iris_dark = material('07 · Limbo da íris', (.012, .022, .026), rough=.3)
pupil = material('08 · Pupila', (.001, .002, .003), rough=.14)
rose = material('09 · Luz rubi', (.65, .016, .065), metallic=.25, rough=.23, emission=2)
ruby = material('10 · Granada lapidada', (.22, .006, .028), metallic=.6, rough=.19)
silver = material('11 · Platina polida', (.56, .61, .65), metallic=.94, rough=.22)
gunmetal = material('12 · Titânio negro', (.035, .045, .052), metallic=.82, rough=.28)
hair = material('13 · Obsidiana / cabelo', (.008, .006, .012), metallic=.16, rough=.3)
hair.node_tree.nodes.get('Principled BSDF').inputs['Anisotropic'].default_value = .5
hair_fiber = material('14 · Reflexos dos fios', (.026, .018, .026), metallic=.22, rough=.32)
wine = material('15 · Seda vinho', (.085, .007, .027), metallic=.13, rough=.42)
wine.node_tree.nodes.get('Principled BSDF').inputs['Sheen Weight'].default_value = .35
micro(wine, 170, .3, .012)
thread = material('16 · Bordado carmim', (.23, .025, .061), metallic=.27, rough=.38)
base_mat = material('17 · Basalto acetinado', (.014, .02, .026), metallic=.5, rough=.29)
gold = material('18 · Champanhe escovado', (.48, .29, .15), metallic=.83, rough=.3)
floor_mat = material('19 · Fundo de estúdio', (.019, .024, .033), metallic=.12, rough=.49)


def mesh(name, verts, faces, mat, sub=0):
    data = bpy.data.meshes.new(name)
    data.from_pydata(verts, [], faces)
    data.update()
    obj = bpy.data.objects.new(name, data)
    COL.objects.link(obj)
    if mat:
        data.materials.append(mat)
    for p in data.polygons:
        p.use_smooth = True
    if sub:
        mod = obj.modifiers.new('Superfície de acabamento', 'SUBSURF')
        mod.levels = sub
        mod.render_levels = sub
    return obj


def uv(name, loc, scale, mat, segments=40, rings=24):
    bpy.ops.mesh.primitive_uv_sphere_add(segments=segments, ring_count=rings, location=loc)
    o = move(bpy.context.object)
    o.name = name
    o.scale = scale
    o.data.materials.append(mat)
    for p in o.data.polygons:
        p.use_smooth = True
    return o


def curve(name, points, radius, mat, cyclic=False, radii=None):
    data = bpy.data.curves.new(name, 'CURVE')
    data.dimensions = '3D'
    data.resolution_u = 16
    data.bevel_depth = radius
    data.bevel_resolution = 3
    spl = data.splines.new('POLY')
    spl.points.add(len(points)-1)
    for i, p in enumerate(points):
        spl.points[i].co = (*p, 1)
        if radii is not None:
            spl.points[i].radius = radii[i]
    spl.use_cyclic_u = cyclic
    obj = bpy.data.objects.new(name, data)
    COL.objects.link(obj)
    data.materials.append(mat)
    return obj


def smooth_path(points, steps=12):
    pts = [Vector(points[0])] + [Vector(p) for p in points] + [Vector(points[-1])]
    out = []
    for i in range(1, len(pts)-2):
        a, b, c, d = pts[i-1:i+3]
        for k in range(steps):
            t = k/steps
            out.append(tuple(.5*((2*b)+(-a+c)*t+(2*a-5*b+4*c-d)*t*t+(-a+3*b-3*c+d)*t*t*t)))
    out.append(tuple(pts[-2]))
    return out


def stroke(name, points, radius, mat, **kw):
    return curve(name, smooth_path(points), radius, mat, **kw)


def ring(name, center, r, tube, mat, start=0, end=2*pi, axis='Y', n=96):
    pts = []
    for j in range(n+1):
        a = start+(end-start)*j/n
        if axis == 'Y':
            delta = (r*cos(a), 0, r*sin(a))
        else:
            delta = (r*cos(a), r*sin(a), 0)
        pts.append(tuple(center[k]+delta[k] for k in range(3)))
    return curve(name, pts, tube, mat, end-start >= 2*pi)


def profile(table, z):
    if z <= table[0][0]:
        return table[0][1:]
    if z >= table[-1][0]:
        return table[-1][1:]
    for i in range(len(table)-1):
        b, c = table[i], table[i+1]
        if b[0] <= z <= c[0]:
            a = table[max(0, i-1)]
            d = table[min(len(table)-1, i+2)]
            t = (z-b[0])/(c[0]-b[0])
            return tuple(.5*((2*b[k])+(-a[k]+c[k])*t+(2*a[k]-5*b[k]+4*c[k]-d[k])*t*t+(-a[k]+3*b[k]-3*c[k]+d[k])*t*t*t) for k in range(1, len(b)))


HEAD = [(3.17,.06,.12,-.04),(3.23,.29,.36,-.015),(3.35,.46,.46,.015),
        (3.53,.61,.51,.045),(3.82,.73,.555,.065),(4.08,.79,.59,.07),
        (4.36,.78,.61,.07),(4.65,.75,.65,.09),(4.9,.67,.62,.1),
        (5.13,.47,.47,.10),(5.29,.18,.22,.1),(5.33,.008,.01,.1)]


def gauss(x, z, cx, cz, sx, sz):
    return exp(-((x-cx)/sx)**2-((z-cz)/sz)**2)


def face_y(x, z):
    w, d, cy = profile(HEAD, z)
    c = sqrt(max(.0001, 1-(x/w)**2))
    y = cy-d*c**.62
    # Nariz contínuo, órbitas, zigomas, filtro, focinho e queixo.
    y -= .17*gauss(x,z,0,4.19,.105,.32)
    y -= .24*gauss(x,z,0,3.99,.14,.12)
    y -= .085*(gauss(x,z,.12,3.955,.07,.065)+gauss(x,z,-.12,3.955,.07,.065))
    y += .082*(gauss(x,z,.34,4.27,.24,.17)+gauss(x,z,-.34,4.27,.24,.17))
    y -= .048*(gauss(x,z,.48,3.99,.22,.17)+gauss(x,z,-.48,3.99,.22,.17))
    y -= .075*gauss(x,z,0,3.64,.31,.20)
    y -= .048*gauss(x,z,0,3.27,.22,.13)
    y += .02*gauss(x,z,0,3.78,.035,.09)
    return y


collection('01 · Anatomia / superfícies esculpidas')
verts, faces = [], []
NZ, NA = 160, 192
for j in range(NZ+1):
    z = 3.17+(5.33-3.17)*j/NZ
    w,d,cy = profile(HEAD,z)
    for i in range(NA):
        a=2*pi*i/NA
        x=w*sin(a)
        y=face_y(x,z) if cos(a)>=0 else cy+d*(-cos(a))**.9
        verts.append((x,y,z))
for j in range(NZ):
    for i in range(NA):
        a=j*NA+i; b=j*NA+(i+1)%NA
        faces.append((a,b,b+NA,a+NA))
faces.extend([tuple(reversed(range(NA))),tuple(NZ*NA+i for i in range(NA))])
head=mesh('Rosto · volume contínuo / nariz e maçãs integrados',verts,faces,skin,1)

BODY=[(.62,.79,.36,.08),(.85,.93,.43,.08),(1.2,1.12,.52,.09),
      (1.65,1.34,.60,.09),(1.99,1.42,.52,.08),(2.21,1.27,.43,.09),
      (2.38,.94,.35,.1),(2.55,.46,.29,.11),(2.77,.32,.28,.12),
      (3.04,.30,.31,.14),(3.35,.34,.35,.15)]


def body_point(a,z,offset=0):
    w,d,cy=profile(BODY,z)
    x=(w+offset)*sin(a)
    y=cy-(d+offset)*cos(a)
    if cos(a)>0:
        y-=.055*exp(-((abs(x)-.55)/.4)**2-((z-1.85)/.37)**2)
    return x,y,z


def body_y(x,z):
    w,d,cy=profile(BODY,z)
    a=math.asin(max(-.999,min(.999,x/w)))
    return body_point(a,z)[1]


verts=[];faces=[]
for j in range(101):
    for i in range(128):
        verts.append(body_point(2*pi*i/128,.62+2.73*j/100))
for j in range(100):
    for i in range(128):
        a=j*128+i;b=j*128+(i+1)%128
        faces.append((a,b,b+128,a+128))
faces.append(tuple(reversed(range(128))))
body=mesh('Busto · ombros, colo e pescoço',verts,faces,skin,1)
for side in (-1,1):
    uv('Orelha · '+str(side),(side*.77,.005,4.02),(.13,.105,.255),skin)
    pts=[(side*(.78+.07*sin(t)), -.085, 4.02+.20*cos(t)) for t in [2*pi*k/80 for k in range(81)]]
    curve('Hélice auricular',pts,.025,skin,True)
    uv('Concha auricular',(side*.792,-.092,4.02),(.044,.014,.10),crease)


collection('02 · Olhar / pálpebras e maquiagem')
for side in (-1,1):
    cx=side*.332; cz=4.275
    EW, EH, EL = .215, .070, .052
    def eye_surface(x,z,offset=0):
        u=x-cx;v=z-cz-side*u*.13
        rr=min(1,(u/EW)**2+(v/(EH if v>=0 else EL))**2)
        return face_y(x,z)-.012-.043*(1-rr)-offset
    def eye_point(r,a):
        u=EW*r*cos(a)
        z=cz+(EH if sin(a)>=0 else EL)*r*sin(a)+side*u*.13
        x=cx+u
        y=eye_surface(x,z)
        return x,y,z
    verts=[eye_point(0,0)];faces=[]
    N=96;R=14
    for j in range(1,R+1):
        for i in range(N):
            verts.append(eye_point(j/R,2*pi*i/N))
    for i in range(N): faces.append((0,1+i,1+(i+1)%N))
    for j in range(R-1):
        for i in range(N):
            a=1+j*N+i;b=1+j*N+(i+1)%N
            faces.append((a,a+N,b+N,b))
    mesh('Globo ocular · amêndoa '+str(side),verts,faces,sclera)
    ey=eye_point(0,0)[1]-.006
    def optical_point(r,a,offset=.003):
        u=r*cos(a);v=r*sin(a)
        limit=sqrt(max(0,1-(u/EW)**2))
        v=max(-EL*limit+.001,min(EH*limit-.001,v))
        x=cx+u;z=cz+v+side*u*.13
        return x,eye_surface(x,z,offset),z
    def optical_disc(name,r,mat,offset):
        vv=[optical_point(0,0,offset)];ff=[]
        for j in range(1,13):
            for k in range(96):vv.append(optical_point(r*j/12,2*pi*k/96,offset))
        for k in range(96):ff.append((0,1+k,1+(k+1)%96))
        for j in range(11):
            for k in range(96):
                a=1+j*96+k;b=1+j*96+(k+1)%96;ff.append((a,b,b+96,a+96))
        mesh(name,vv,ff,mat)
    optical_disc('Íris · aro límbico',.087,iris_dark,.003)
    optical_disc('Íris · '+('implante rubi' if side==1 else 'prata orgânica'),.079,ruby if side==1 else iris,.005)
    for k in range(64):
        a=2*pi*k/64
        rr=.032+random.random()*.007
        pts=[optical_point(r,a,.006) for r in (rr,.065+random.random()*.009)]
        curve('Filamento radial da íris',pts,.001,gold if side==-1 else rose)
    optical_disc('Pupila',.031,pupil,.008)
    if side==1:
        for k in range(12):
            angles=[2*pi*k/12+.025+(2*pi/12-.1)*j/9 for j in range(10)]
            curve('Diafragma · segmento',[optical_point(.076,a,.009) for a in angles],.002,rose)
        curve('Microanel óptico',[optical_point(.037,2*pi*k/96,.009) for k in range(97)],.0015,silver,True)
    # Reflexos geométricos discretos conservam o olhar na exportação.
    uv('Reflexo de softbox',(cx-.018,eye_surface(cx-.018,cz+.025,.012),cz+.025),(.008,.003,.010),sclera,24,16)
    lower=[eye_point(1,pi+pi*k/60) for k in range(61)]
    upper=[eye_point(1,pi*k/60) for k in range(61)]
    curve('Borda úmida inferior',[(x,y-.008,z) for x,y,z in lower],.011,skin)
    curve('Cílios · linha superior',[(x,y-.017,z) for x,y,z in upper],.014,ink)
    curve('Linha d’água inferior',[(x,y-.012,z+.009) for x,y,z in lower],.004,crease)
    pts=[]
    for k in range(51):
        a=pi*k/50;x,y,z=eye_point(1,a);z+=.038*sin(a)+.016
        pts.append((x,face_y(x,z)-.008,z))
    curve('Sulco da pálpebra',pts,.005,crease,radii=[.3+.7*sin(pi*k/50) for k in range(51)])
    # Asa do delineado desenhada como superfície, com ponta afilada.
    vv=[]
    for k in range(51):
        t=k/50;u=-EW+.50*t;x=cx+side*u
        z=cz+EH*max(0,sin(pi*min(1,t/.86)))+.13*u
        if t>.85:z+=.05*(t-.85)/.15
        width=.007+.021*sin(pi*t)**.7
        for dz in (0,width):vv.append((x,face_y(x,z+dz)-.023,z+dz))
    ff=[(2*k,2*k+1,2*k+3,2*k+2) for k in range(50)]
    mesh('Delineado · asa '+str(side),vv,[tuple(reversed(f)) if side==1 else f for f in ff],ink)
    for k in range(13):
        u=.01+k*.016;x=cx+side*u
        a=math.acos(min(.99,u/EW));p=Vector(eye_point(1,a if side==1 else pi-a))
        pts=[tuple(p+Vector((0,-.012,0))),tuple(p+Vector((side*.018,-.045,.028))),tuple(p+Vector((side*(.025+k*.001),-.048,.047+k*.001)))]
        stroke('Cílio individual',pts,.0035,ink,radii=None)
    vv=[]
    for k in range(61):
        t=k/60;x=side*(.13+.48*t)
        z=4.49+.078*sin(pi*t*.9)+.013*t
        width=.044*sin(pi*t)**.45+.004
        for dz in (-width/2,width/2):vv.append((x,face_y(x,z+dz)-.013,z+dz))
    ff=[(2*k,2*k+1,2*k+3,2*k+2) for k in range(60)]
    mesh('Sobrancelha · arco preciso',vv,[tuple(reversed(f)) if side==1 else f for f in ff],hair)
    for k in range(35):
        t=(k+.5)/36;x=side*(.13+.48*t);z=4.49+.078*sin(pi*t*.9)+.013*t
        stroke('Sobrancelha · fio',[(x,face_y(x,z)-.016,z-.012),(x+side*.013,face_y(x,z)-.018,z+.01),(x+side*.025,face_y(x,z)-.016,z+.025)],.0019,hair_fiber)


collection('03 · Boca / nariz / piercings')
for upper in (True,False):
    vv=[];ff=[]
    for i in range(81):
        x=-.27+.54*i/80;t=x/.27
        line=3.615+.017*t+.01*t*t
        edge=(.064*exp(-((abs(t)-.34)/.48)**2)+.012*(1-t*t)) if upper else -.079*(1-t*t)**.7
        for j in range(13):
            v=j/12;z=line+edge*v
            y=face_y(x,z)-.014-.039*sin(pi*v*.9)*(1-t*t)
            vv.append((x,y,z))
    for i in range(80):
        for j in range(12):
            a=i*13+j;ff.append((a,a+1,a+14,a+13))
    mesh('Lábio '+('superior · arco de cupido' if upper else 'inferior'),vv,[tuple(reversed(f)) if upper else f for f in ff],lip,1)
pts=[]
for k in range(81):
    x=-.265+.53*k/80;t=x/.27;z=3.615+.017*t+.01*t*t
    pts.append((x,face_y(x,z)-.023,z))
curve('Boca · linha de encontro',pts,.006,ink)
for s in (-1,1):
    x=s*.104;z=3.947
    uv('Narina',(x,face_y(x,z)-.007,z),(.040,.009,.016),crease,32,16)
    uv('Piercing da ponte',(s*.095,face_y(s*.095,4.225)-.029,4.225),(.021,.021,.018),silver,28,16)
    uv('Microbrilhante na narina',(s*.145,face_y(s*.145,3.985)-.014,3.985),(.012,.014,.012),silver,24,16)
ring('Septo · ferradura',(0,-.827,3.916),.058,.009,silver,start=.73*pi,end=2.27*pi)
for s in (-1,1):
    uv('Septo · esfera',(s*.038,-.827,3.96),(.014,.014,.014),silver,24,16)
uv('Labret central',(0,face_y(0,3.485)-.018,3.485),(.018,.018,.018),silver,24,16)


collection('04 · Interfaces / costuras faciais')
for s in (-1,1):
    coords=[(.685,4.39),(.652,4.13),(.584,4.035),(.603,3.91),(.55,3.83),(.542,3.65),(.476,3.48)]
    pts=[(s*x,face_y(s*x,z)-.008,z) for x,z in coords]
    stroke('Junção de porcelana · '+str(s),pts,.0065,gunmetal)
    for i in (1,3,5):
        x,z=coords[i]
        uv('Fixação de titânio',(s*x,face_y(s*x,z)-.014,z),(.012,.010,.012),silver,20,12)
    x=s*.66;z=4.16
    uv('Indicador temporal',(x,face_y(x,z)-.022,z),(.016,.012,.022),rose,24,16)


collection('05 · Cabelo / mechas esculpidas e fios')
# Touca contínua sob as mechas: cobre todo o crânio.
vv=[];ff=[]
for j in range(65):
    for k in range(144):
        a=2*pi*k/144
        phi=(.015+(1.24 if cos(a)>.5 else 1.95)*j/64)
        vv.append((.825*sin(phi)*sin(a),.105-.726*sin(phi)*cos(a),4.40+.98*cos(phi)))
for j in range(64):
    for k in range(144):
        a=j*144+k;b=j*144+(k+1)%144;ff.append((a,b,b+144,a+144))
mesh('Cabelo · cobertura do crânio',vv,ff,hair,1)


def lock(name, controls, width, axis, fibers=9):
    pts=[Vector(p) for p in smooth_path(controls,9)]
    axis=Vector(axis).normalized()
    vv=[];ff=[];frames=[]
    for j,p in enumerate(pts):
        t=j/(len(pts)-1)
        tangent=(pts[min(j+1,len(pts)-1)]-pts[max(0,j-1)]).normalized()
        side=(axis-tangent*axis.dot(tangent)).normalized()
        normal=tangent.cross(side).normalized()
        if normal.y>0 and p.y<0: normal=-normal
        shape=(.24+.76*sin(pi*t*.95)**.5)*min(1,(1-t)*12+.035)
        w=width*shape
        depth=width*.32*shape
        frames.append((p,side,normal,w,depth))
        for k in range(10):
            a=2*pi*k/10
            vv.append(tuple(p+side*w*cos(a)+normal*depth*sin(a)))
    for j in range(len(pts)-1):
        for k in range(10):
            a=j*10+k;b=j*10+(k+1)%10;ff.append((a,b,b+10,a+10))
    ff.extend([tuple(reversed(range(10))),tuple((len(pts)-1)*10+k for k in range(10))])
    mesh(name,vv,ff,hair,1)
    for k in range(fibers):
        f=-.91+1.82*(k+.5)/fibers
        ps=[]
        for j,(p,side,n,w,d) in enumerate(frames):
            ps.append(tuple(p+side*w*f+n*(d*sqrt(1-f*f)+.0025)))
        curve(name+' · fio',ps,.0015+random.random()*.0013,hair_fiber if k%3==0 else hair,
              radii=[.4+.6*sin(pi*j/(len(ps)-1))**.5 for j in range(len(ps))])


for k in range(34):
    a=.83+(2*pi-1.66)*k/33
    sa,ca=sin(a),cos(a)
    end=1.25+.24*cos(a*3)**2+random.uniform(-.10,.10)
    points=[(.018*sa,.1-.018*ca,5.39),(.24*sa,.1-.22*ca,5.34),(.57*sa,.1-.50*ca,5.12),
            (.81*sa,.1-.72*ca,4.63),(.87*sa,.11-.76*ca,4.05),
            (.89*sa,.13-.78*ca,3.37),(1.02*sa,.15-.83*ca,2.64),
            (1.27*sa,.17-.76*ca,1.97),(1.29*sa,.20-.65*ca,end)]
    lock('Longa · %02d'%k,points,.105+random.random()*.026,(ca,sa,0),10)
# Franja em leque; pontas individualizadas e sobreposição deliberada.
for k in range(15):
    x=-.69+1.38*k/14
    tip=4.625+.055*(abs(x)/.69)**2+.017*sin(k*1.8)
    y=-.60+.14*(abs(x)/.69)**2
    points=[(x*.05,.03,5.39),(x*.21,-.20,5.345),(x*.70,-.54,5.18),(x*.94,y-.115,4.96),(x,y-.08,4.76),(x+.016*sin(k),y-.025,tip)]
    lock('Franja · %02d'%k,points,.058,(1,0,0),11)
# Duas mechas frontais em S enquadram o rosto e repousam sobre o colo.
for s in (-1,1):
    for k in range(3):
        points=[(s*(.40+.035*k),-.20,5.23),(s*(.64+.045*k),-.37,5.03),(s*(.77+.04*k),-.47,4.54),
                (s*(.78+.047*k),-.44,3.92),(s*(.76+.055*k),-.40,3.34),
                (s*(.82+.07*k),-.47,2.80),(s*(1.07+.04*k),-.49,2.15),
                (s*(.93+.08*k),-.50,1.65)]
        lock('Mecha de moldura '+str(s)+' · '+str(k),points,.07,(1,0,0),12)


collection('06 · Alta-costura / corpete e renda')


def neckline(a):
    return 1.99+.18*sin(a)**2-.13*exp(-(sin(a)/.23)**2)*max(0,cos(a))


vv=[];ff=[]
for j in range(65):
    for k in range(160):
        a=2*pi*k/160;z=.63+(neckline(a)-.63)*j/64
        vv.append(body_point(a,z,.018))
for j in range(64):
    for k in range(160):
        a=j*160+k;b=j*160+(k+1)%160;ff.append((a,b,b+160,a+160))
garment=mesh('Corpete · seda vinho',vv,ff,wine,1)
solid=garment.modifiers.new('Espessura da seda','SOLIDIFY');solid.thickness=.018
for radius,mat in ((.014,ink),(.006,thread)):
    curve('Decote · acabamento', [body_point(2*pi*k/300,neckline(2*pi*k/300)+(.012 if mat==thread else 0),.035) for k in range(301)],radius,mat,True)
for a in (-1.1,-.67,-.32,0,.32,.67,1.1,1.9,2.45,pi,3.85,4.4):
    pts=[body_point(a,.67+(neckline(a)-.70)*k/70,.039) for k in range(71)]
    curve('Barbatana · costura de cetim',pts,.009,ink)
    if abs(a)<1.3:
        curve('Barbatana · pesponto', [body_point(a+.012,.68+(neckline(a)-.73)*k/70,.042) for k in range(71)],.0035,thread)
# Renda realmente vazada, com flores e malha losangular sobre a borda.
for row in range(3):
    for k in range(46):
        a=2*pi*(k+.5*(row%2))/46
        z=neckline(a)-.055-row*.115
        points=[]
        for j in range(49):
            t=2*pi*j/48
            r=.045*(1+.32*cos(5*t))
            points.append(body_point(a+r*cos(t),z+r*1.45*sin(t),.043))
        curve('Renda · flor de cinco pétalas',points,.0047,thread,True)
        if row==0:
            uv('Renda · pérola de granada',body_point(a,z,.05),(.009,.009,.009),ruby,16,8)
for k in range(58):
    a=2*pi*k/58
    for direction in (-1,1):
        pts=[body_point(a+direction*.12*t,neckline(a)-.04-.34*t,.037) for t in [j/25 for j in range(26)]]
        curve('Renda · malha diagonal',pts,.0028,ink)
# Bordados botânicos no corpo do corpete.
for s in (-1,1):
    for row in range(4):
        a=s*(.24+row*.155)
        pts=[body_point(a+s*.06*sin(pi*t),.86+.77*t,.041) for t in [j/60 for j in range(61)]]
        curve('Bordado · haste',pts,.004,thread)
        for j in range(5):
            z=.97+j*.115
            for direction in (-1,1):
                pts=[]
                for k in range(40):
                    t=2*pi*k/39
                    aa=a+s*.04+direction*.032*(1-cos(t))
                    zz=z+.045*sin(t)+.032*(1-cos(t))
                    pts.append(body_point(aa,zz,.045))
                curve('Bordado · folha',pts,.0032,thread,True)
# Ilhoses e laço central do corpete.
for z in (1.02,1.15,1.28,1.41,1.54,1.67):
    for s in (-1,1):
        x=s*.077;y=body_y(x,z)-.05
        ring('Ilhós de platina',(x,y,z),.015,.004,silver,n=32)
    if z<1.65:
        for s in (-1,1):
            stroke('Laço de cetim',[(s*.077,body_y(s*.077,z)-.06,z),(0,body_y(0,z+.06)-.07,z+.06),(-s*.077,body_y(-s*.077,z+.13)-.06,z+.13)],.006,ink)


collection('07 · Tatuagens / arabescos do colo')


def tattoo(name, coords, width=.006, mat=ink):
    pts=smooth_path([(x,body_y(x,z)-.006,z) for x,z in coords],10)
    # Reprojeta a curva suavizada sobre a superfície do corpo.
    pts=[(x,body_y(x,z)-.006,z) for x,y,z in pts]
    return curve(name,pts,width*.45,mat,radii=[.3+.7*sin(pi*j/(len(pts)-1))**.4 for j in range(len(pts))])


for s in (-1,1):
    for shift in (0,.055):
        tattoo('Tatuagem · arabesco cervical',[(s*.03,2.55+shift),(s*.16,2.69+shift),(s*.23,2.90+shift),(s*.20,3.10+shift),(s*.12,2.96+shift),(s*.09,2.79+shift)],.007)
    tattoo('Tatuagem · asa clavicular',[(s*.04,2.36),(s*.27,2.49),(s*.52,2.42),(s*.76,2.26),(s*.52,2.34),(s*.26,2.30),(s*.04,2.36)],.009)
    for j in range(6):
        x=.23+j*.073;z=2.40-j*.018
        tattoo('Tatuagem · pena',[(s*x,z),(s*(x+.09),z+.09),(s*(x+.025),z-.035)],.007)
    tattoo('Tatuagem · pendente',[(s*.23,2.33),(s*.20,2.22),(s*.07,2.13),(0,2.02)],.005)
tattoo('Tatuagem · sigilo central',[(0,2.76),(-.057,2.65),(0,2.53),(.057,2.65),(0,2.76)],.008)
tattoo('Tatuagem · lágrima',[(0,2.41),(-.045,2.30),(0,2.21),(.045,2.30),(0,2.41)],.009)


def ink_leaf(x,z,angle,length,width):
    vv=[]
    for j in range(25):
        t=j/24
        for s in (-1,1):
            u=length*t;v=s*width*sin(pi*t)**.8
            xx=x+u*cos(angle)-v*sin(angle)
            zz=z+u*sin(angle)+v*cos(angle)
            vv.append((xx,body_y(xx,zz)-.006,zz))
    return mesh('Tatuagem · folha de acanto',vv,[(2*j,2*j+2,2*j+3,2*j+1) for j in range(24)],ink)


for s in (-1,1):
    for j in range(5):
        x=s*(.19+j*.085);z=2.39-j*.019
        ink_leaf(x,z,.75 if s==1 else pi-.75,.13-j*.008,.014)
        ink_leaf(x,z,-.12 if s==1 else pi+.12,.105,.011)
    for j in range(4):
        x=s*(.10+.028*j);z=2.67+.085*j
        ink_leaf(x,z,.85 if s==1 else pi-.85,.10,.013)
for z in (2.44,2.48,2.52):
    uv('Tatuagem · pontilhismo',(0,body_y(0,z)-.009,z),(.006,.003,.006),ink,16,8)


collection('08 · Joalheria / adornos')
for s in (-1,1):
    ring('Argola orbital',(s*.838,-.09,3.88),.12,.012,silver)
    ring('Argola pequena',(s*.84,-.102,4.13),.071,.009,silver)
    for j in range(5):
        ring('Corrente · elo',(s*(.84+.012*sin(j)),-.11,3.75-j*.06),.025,.004,silver,n=36)
    # Pedra em gota com lapidação plana e moldura.
    cx=s*.85;cy=-.11;cz=3.34
    verts=[(cx,cy-.014,cz+.15),(cx-.064,cy,cz+.015),(cx,cy,cz-.11),(cx+.064,cy,cz+.015),(cx,cy-.047,cz+.018),(cx,cy+.032,cz+.018)]
    faces=[(0,1,4),(1,2,4),(2,3,4),(3,0,4),(1,0,5),(2,1,5),(3,2,5),(0,3,5)]
    gem=mesh('Brinco · granada lapidada',verts,faces,ruby)
    for p in gem.data.polygons:p.use_smooth=False
    curve('Brinco · engaste',[verts[i] for i in (0,1,2,3)],.007,silver,True)
    uv('Brinco · ponto de luz',(cx,cy-.01,cz-.13),(.017,.017,.017),silver,24,16)
# Gargantilha delicada acompanhando o pescoço.
for dz in (-.035,.035):
    curve('Gargantilha · borda',[body_point(2*pi*k/160,2.87+dz,.013) for k in range(161)],.006,silver,True)
for k in range(64):
    a=2*pi*k/64
    curve('Gargantilha · trama',[body_point(a,2.836,.015),body_point(a+.026,2.904,.015)],.004,gunmetal)
uv('Gargantilha · gema',(0,body_y(0,2.87)-.035,2.87),(.034,.014,.042),ruby,32,20)


collection('09 · Pedestal / assinatura')


def cylinder(name,r,depth,z,mat):
    bpy.ops.mesh.primitive_cylinder_add(vertices=160,radius=r,depth=depth,location=(0,.1,z))
    obj=move(bpy.context.object);obj.name=name;obj.data.materials.append(mat)
    bevel=obj.modifiers.new('Arestas polidas','BEVEL');bevel.width=.035;bevel.segments=3
    for p in obj.data.polygons:p.use_smooth=True
    obj.modifiers.new('Normais de superfície','WEIGHTED_NORMAL')
    return obj


cylinder('Base · disco inferior',1.09,.13,.095,base_mat)
cylinder('Base · filete de champanhe',1.065,.025,.17,gold)
cylinder('Base · tambor',.99,.26,.31,base_mat)
cylinder('Base · aro superior',1.02,.035,.455,silver)
cylinder('Base · suporte',.60,.20,.55,gunmetal)
font_path='/usr/share/fonts/carlito/Carlito-Regular.ttf'
font=bpy.data.fonts.load(font_path)


def label(name,body,loc,size,mat,spacing=1.2):
    data=bpy.data.curves.new(name,'FONT');data.body=body;data.size=size;data.align_x='CENTER';data.space_character=spacing
    data.font=font;data.extrude=.0006;data.bevel_depth=.0003
    obj=bpy.data.objects.new(name,data);COL.objects.link(obj);obj.location=loc;obj.rotation_euler=(pi/2,0,0);data.materials.append(mat)
    return obj


label('Assinatura','Â N I M A',(0,-.906,.315),.103,silver)
label('Edição','N O C T U R N E  /  0 1',(0,-.907,.235),.039,gold)
for s in (-1,1):
    curve('Base · marcador',[(s*.48,-.76,.295),(s*.62,-.66,.295)],.003,gold)


# Controle de apresentação: todas as peças da escultura permanecem separadas.
sculpture=[o for c in scene.collection.children if c.name[:2].isdigit() for o in c.objects]
collection('10 · Controles de apresentação')
root=bpy.data.objects.new('ÂNIMA · girar escultura',None);COL.objects.link(root)
root.empty_display_type='CIRCLE';root.empty_display_size=1.5
for obj in sculpture:obj.parent=root
root['Descrição']='Busto autoral em 360°. Anatomia, cabelo, renda e joias em geometria editável.'
root['Identidade']='Ânima / pele pálida, cabelo preto, franja, olho rubi, vinho e platina.'
root['Limite']='Escultura de apresentação. Sem rig facial ou corporal de deformação.'
scene.frame_start=1;scene.frame_end=180;scene.render.fps=30
root.rotation_euler.z=0;root.keyframe_insert(data_path='rotation_euler',frame=1)
root.rotation_euler.z=2*pi;root.keyframe_insert(data_path='rotation_euler',frame=181)
scene.frame_set(1)


collection('11 · Estúdio / câmeras e luzes')
section=[(-200,.012),(3,.012)]
section += [(3+6*sin(pi*j/160),.012+6*(1-cos(pi*j/160))) for j in range(1,81)]
section.append((9,200))
vv=[(x,y,z) for y,z in section for x in (-200,200)]
floor=mesh('Ciclorama · curva contínua',vv,[(2*j,2*j+1,2*j+3,2*j+2) for j in range(len(section)-1)],floor_mat)


def point_at(obj,point):
    obj.rotation_euler=(Vector(point)-obj.location).to_track_quat('-Z','Y').to_euler()


def area(name,loc,power,color,size,target,size_y=None):
    data=bpy.data.lights.new(name,'AREA');data.energy=power;data.color=color
    if size_y:
        data.shape='RECTANGLE';data.size=size;data.size_y=size_y
    else:data.shape='DISK';data.size=size
    obj=bpy.data.objects.new(name,data);COL.objects.link(obj);obj.location=loc;point_at(obj,target)


area('01 · Janela de prata',(-4,-6,8),520,(.85,.90,1),4,(0,0,3.4),5)
area('02 · Preenchimento quente',(3,-4,4.8),120,(1,.76,.67),3,(0,0,3.5))
area('03 · Recorte carmim',(3,2.5,5.5),850,(1,.08,.22),2.2,(0,0,3.2),4)
area('04 · Fita de contorno',(-3,1.5,4.8),800,(.38,.65,1),2,(0,0,3),4)
area('05 · Luz de cabelo',(0,.3,8),450,(.91,.87,1),2,(0,0,4))
area('06 · Catchlight',(0,-5,5.2),65,(1,.9,.84),1.2,(0,0,4.1))
world=bpy.data.worlds.new('Noite de estúdio');scene.world=world;world.use_nodes=True
world.node_tree.nodes.get('Background').inputs[0].default_value=(.035,.045,.065,1)
world.node_tree.nodes.get('Background').inputs[1].default_value=.3


def camera(name,loc,target,lens=70):
    data=bpy.data.cameras.new(name);obj=bpy.data.objects.new(name,data);COL.objects.link(obj);obj.location=loc;data.lens=lens;point_at(obj,target)
    data.dof.use_dof=False
    data.passepartout_alpha=1
    return obj


hero=camera('01 · Retrato principal',(6.5,-15,6.5),(0,0,2.76),86)
front=camera('02 · Frontal',(0,-15.8,5.5),(0,-.02,2.77),82)
detail=camera('03 · Joias e olhar',(2.8,-10,5.25),(0,-.12,4.03),135)
back=camera('04 · Verso',(-7,13,5.8),(0,.1,2.75),78)
scene.camera=hero
scene.render.engine='CYCLES'
scene.cycles.samples=32 if PREVIEW else 64
scene.cycles.use_denoising=True
scene.cycles.max_bounces=8
scene.cycles.diffuse_bounces=3
scene.cycles.glossy_bounces=4
scene.render.threads_mode='FIXED';scene.render.threads=8
scene.render.resolution_x=850 if PREVIEW else 1600
scene.render.resolution_y=1050 if PREVIEW else 2000
scene.render.resolution_percentage=100
scene.render.image_settings.file_format='PNG'
scene.render.image_settings.color_mode='RGBA'
scene.view_settings.view_transform='AgX'
scene.view_settings.look='AgX - Medium High Contrast'
scene.render.film_transparent=False
scene.render.use_file_extension=True
# As luzes e os materiais são autocontidos; nenhuma textura externa é necessária.
scene['Projeto']='ÂNIMA — NOCTURNE / escultura de coleção'
scene['Autoria']='Modelagem procedural original para Tanden Engine; referências visuais do próprio projeto.'
scene['Entregáveis']='BLEND editável, GLB de geometria completa, câmeras de retrato/frente/detalhe/verso.'
for screen in bpy.data.screens:
    for area_ in screen.areas:
        if area_.type=='VIEW_3D':
            area_.spaces.active.region_3d.view_perspective='CAMERA'
            area_.spaces.active.clip_end=300
            area_.spaces.active.shading.type='MATERIAL'
            area_.spaces.active.shading.use_scene_lights=True
            area_.spaces.active.shading.use_scene_world=True
            area_.spaces.active.overlay.show_overlays=False
bpy.ops.object.select_all(action='DESELECT')
head.select_set(True);bpy.context.view_layer.objects.active=head
bpy.ops.file.pack_all()
bpy.context.preferences.filepaths.save_version=0
bpy.context.preferences.filepaths.file_preview_type='NONE'
bpy.ops.wm.save_as_mainfile(filepath=str(OUT/'anima-nocturne.blend'),compress=True)
if PREVIEW:
    scene.render.filepath=str(OUT/'previa.png')
    bpy.ops.render.render(write_still=True)
else:
    # GLB somente da personagem e pedestal; as curvas viram malhas na exportação.
    bpy.ops.object.select_all(action='DESELECT')
    for o in sculpture:o.select_set(True)
    root.select_set(True)
    bpy.ops.export_scene.gltf(filepath=str(OUT/'anima-nocturne.glb'),export_format='GLB',use_selection=True,export_apply=True,export_animations=False,export_cameras=False,export_lights=False,export_yup=True)
    for cam,name in ((hero,'01-retrato'),(front,'02-frente'),(detail,'03-detalhe'),(back,'04-verso')):
        scene.camera=cam;scene.render.filepath=str(OUT/(name+'.png'))
        scene.render.resolution_x=1600 if cam==hero else 1200
        scene.render.resolution_y=2000 if cam==hero else 1500
        bpy.ops.render.render(write_still=True)
    scene.camera=hero
    scene.render.resolution_x=1600;scene.render.resolution_y=2000
    bpy.ops.object.select_all(action='DESELECT')
    bpy.ops.wm.save_as_mainfile(filepath=str(OUT/'anima-nocturne.blend'),compress=True)
print('ÂNIMA_NOCTURNE_OK',str(OUT),flush=True)
