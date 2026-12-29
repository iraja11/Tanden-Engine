"""Peças comuns da Ânima v3: caminhos, MPFB, materiais, luz e render.

Os recursos externos (MPFB, XP32, pacotes do MakeHuman) são lidos do backup em
output/anima-corpo-inteiro; nada depende mais de /tmp.
"""
import bpy, sys, math, os
import numpy as np
from pathlib import Path
from mathutils import Vector, Matrix

ROOT = Path(__file__).resolve().parents[3]
REC = Path(os.environ.get('ANIMA_RECURSOS', ROOT/'output/anima-corpo-inteiro/bckp do tmp/codex'))
OUT = ROOT/'output/anima-corpo-inteiro-v3'
REF = OUT/'referencias'
TEX = OUT/'texturas'
REN = OUT/'renders'
SYSTEM = REC/'anima-fullbody-assets/makehuman_system_assets'
SKINS = REC/'anima-fullbody-assets/skins01/skins'
TARGETS = REC/'anima-mpfb/src/mpfb/data/targets'
for p in (OUT, REF, TEX, REN):
    p.mkdir(parents=True, exist_ok=True)


def args():
    return sys.argv[sys.argv.index('--')+1:] if '--' in sys.argv else []


def limpar():
    bpy.ops.wm.read_factory_settings(use_empty=True)
    preferencias()


def abrir(nome):
    bpy.ops.wm.open_mainfile(filepath=str(OUT/nome))
    preferencias()


def salvar(nome, compress=True):
    bpy.ops.wm.save_as_mainfile(filepath=str(OUT/nome), compress=compress)
    print('SALVO', nome, flush=True)


def preferencias():
    f = bpy.context.preferences.filepaths
    f.save_version = 0
    f.file_preview_type = 'NONE'


def mpfb():
    """Registra o MPFB direto do código-fonte, sem instalar extensão."""
    sys.path.insert(0, str(REC/'anima-mpfb/src'))
    user = str(REC/'anima-mpfb-user')
    original = bpy.utils.extension_path_user
    bpy.utils.extension_path_user = lambda package, **kw: user if package == 'mpfb' else original(package, **kw)
    import mpfb as m
    pref = m.get_preference
    m.get_preference = lambda name: user if name == 'mpfb_user_data' else pref(name)
    bpy.context.preferences.addons.new().module = 'mpfb'
    m.register()
    from mpfb.services.humanservice import HumanService
    from mpfb.services.targetservice import TargetService
    return HumanService, TargetService


# ---------------------------------------------------------------- malhas
def coords(obj):
    a = np.empty(len(obj.data.vertices)*3, dtype=np.float64)
    obj.data.vertices.foreach_get('co', a)
    return a.reshape(-1, 3)


def por(obj, co):
    obj.data.vertices.foreach_set('co', np.asarray(co, dtype=np.float32).ravel())
    obj.data.update()


def malha(nome, verts, faces, colecao=None, suave=True):
    me = bpy.data.meshes.new(nome)
    me.from_pydata([tuple(map(float, v)) for v in verts], [], [tuple(int(i) for i in f) for f in faces])
    me.validate()
    if suave:
        me.polygons.foreach_set('use_smooth', [True]*len(me.polygons))
    o = bpy.data.objects.new(nome, me)
    (colecao or bpy.context.scene.collection).objects.link(o)
    return o


def colecao(nome, pai=None):
    c = bpy.data.collections.get(nome)
    if not c:
        c = bpy.data.collections.new(nome)
        (pai or bpy.context.scene.collection).children.link(c)
    return c


def mover(obj, col):
    for c in list(obj.users_collection):
        c.objects.unlink(obj)
    col.objects.link(obj)


def sstep(a, b, x):
    t = np.clip((np.asarray(x, dtype=float)-a)/(b-a), 0, 1)
    return t*t*(3-2*t)


# ---------------------------------------------------------------- materiais
def material(nome, cor=(.5, .5, .5), rug=.5, metal=0., **kw):
    m = bpy.data.materials.get(nome) or bpy.data.materials.new(nome)
    m.use_nodes = True
    m.diffuse_color = (*cor, 1)
    p = m.node_tree.nodes.get('Principled BSDF')
    p.inputs['Base Color'].default_value = (*cor, 1)
    p.inputs['Roughness'].default_value = rug
    p.inputs['Metallic'].default_value = metal
    for k, v in kw.items():
        p.inputs[k.replace('_', ' ')].default_value = v
    return m


# ---------------------------------------------------------------- render
def gpu(samples=64):
    s = bpy.context.scene
    s.render.engine = 'CYCLES'
    s.cycles.samples = samples
    s.cycles.use_adaptive_sampling = True
    s.cycles.adaptive_threshold = .015
    s.cycles.use_denoising = True
    try:
        s.cycles.denoiser = 'OPTIX'
    except Exception:
        s.cycles.denoiser = 'OPENIMAGEDENOISE'
    pref = bpy.context.preferences.addons['cycles'].preferences
    pref.compute_device_type = 'OPTIX'
    pref.get_devices()
    for d in pref.devices:
        d.use = d.type == 'OPTIX'
    s.cycles.device = 'GPU'
    s.render.film_transparent = False
    s.view_settings.view_transform = 'AgX'


def luz(nome, pos, alvo, energia, tam, cor=(1, 1, 1), tam_y=None):
    d = bpy.data.lights.new(nome, 'AREA')
    d.energy, d.size, d.color = energia, tam, cor
    if tam_y:
        d.shape = 'RECTANGLE'; d.size_y = tam_y
    o = bpy.data.objects.new(nome, d)
    bpy.context.scene.collection.objects.link(o)
    o.location = pos
    o.rotation_euler = (Vector(alvo)-Vector(pos)).to_track_quat('-Z', 'Y').to_euler()
    return o


def estudio_neutro(alvo=(0, 0, 1.0), forca=1.):
    s = bpy.context.scene
    w = bpy.data.worlds.new('Neutro'); s.world = w; w.use_nodes = True
    b = w.node_tree.nodes.get('Background')
    b.inputs[0].default_value = (.22, .22, .23, 1); b.inputs[1].default_value = .55
    luz('Chave', (-1.6, -2.6, alvo[2]+1.0), alvo, 95*forca, 1.5)
    luz('Preenchimento', (2.2, -2.2, alvo[2]+.3), alvo, 38*forca, 2.0)
    luz('Recorte', (1.4, 2.4, alvo[2]+1.2), alvo, 110*forca, 1.0)


def camera(nome, pos, alvo, lente=85, orto=None):
    d = bpy.data.cameras.new(nome)
    if orto:
        d.type = 'ORTHO'; d.ortho_scale = orto
    else:
        d.lens = lente
    d.clip_start = .01
    o = bpy.data.objects.new(nome, d)
    bpy.context.scene.collection.objects.link(o)
    o.location = pos
    o.rotation_euler = (Vector(alvo)-Vector(pos)).to_track_quat('-Z', 'Y').to_euler()
    return o


def render(cam, arquivo, w=900, h=1200, samples=None):
    s = bpy.context.scene
    s.camera = cam
    s.render.resolution_x, s.render.resolution_y, s.render.resolution_percentage = w, h, 100
    if samples:
        s.cycles.samples = samples
    s.render.filepath = str(arquivo)
    s.render.image_settings.file_format = 'PNG'
    bpy.ops.render.render(write_still=True)
    print('RENDER', arquivo, flush=True)
