"""Etapa 1 — anatomia da Ânima: MPFB com curvas guiadas pela silhueta do CBBE e rig XP32."""
import sys, json
from pathlib import Path
sys.path.insert(0, str(Path(__file__).parent))
from comum import *
limpar()
HumanService, TargetService = mpfb()
from xp32 import fit_xp32

macro = TargetService.get_default_macro_info_dict()
macro.update(gender=0, age=.52, muscle=.50, weight=.55, height=.60, proportions=.78, cupsize=.80, firmness=.80)
macro['race'] = {'caucasian': .94, 'asian': .06, 'african': 0}
body = HumanService.create_human(scale=.1, macro_detail_dict=macro)
body.name = 'Ânima · corpo'
alvos = {
    # cabeça: ponto de partida; o ajuste fino é feito em rosto.py
    'head/head-oval': .30, 'head/head-fat-decr': .35, 'chin/chin-width-decr': .10, 'chin/chin-prominent-incr': .12,
    'nose/nose-scale-horiz-decr': .2, 'nose/nose-nostrils-width-decr': .2, 'nose/nose-point-width-decr': .15,
    'cheek/l-cheek-bones-incr': .4, 'cheek/r-cheek-bones-incr': .4, 'cheek/l-cheek-volume-decr': .3, 'cheek/r-cheek-volume-decr': .3,
    'mouth/mouth-upperlip-volume-incr': .15, 'mouth/mouth-lowerlip-volume-incr': .15,
    # curvas: ampulheta cheia, moderadamente exagerada
    'torso/measure-waist-circ-decr': .55, 'torso/measure-hips-circ-incr': .55, 'torso/measure-underbust-circ-decr': .25,
    'hip/hip-scale-horiz-incr': .30, 'buttocks/buttocks-volume-incr': .55, 'legs/measure-thigh-circ-incr': .55,
    'legs/measure-knee-circ-decr': .25, 'legs/measure-calf-circ-incr': .20, 'feet/measure-ankle-circ-decr': .25,
    'stomach/stomach-tone-incr': .35, 'pelvis/pelvis-tone-incr': .3,
    'breast/breast-dist-decr': .45, 'breast/breast-trans-up': .25, 'breast/nipple-point-decr': 1., 'breast/nipple-size-decr': 1.,
    'arms/measure-upperarm-circ-decr': .30, 'hands/measure-wrist-circ-decr': .25,
    'neck/measure-neck-height-incr': .30, 'neck/measure-neck-circ-decr': .22,
    'torso/measure-shoulder-dist-incr': .10,
    'hands/l-hand-fingers-length-incr': .35, 'hands/r-hand-fingers-length-incr': .35,
    'hands/l-hand-fingers-diameter-decr': .35, 'hands/r-hand-fingers-diameter-decr': .35,
    'legs/measure-lowerleg-height-incr': .20, 'legs/measure-upperleg-height-incr': .15,
}
for nome, peso in alvos.items():
    p = TARGETS/(nome+'.target.gz')
    if p.exists():
        TargetService.load_target(body, str(p), weight=peso)
    else:
        print('sem alvo', nome)
prov = HumanService.add_builtin_rig(body, 'game_engine')
partes = [body]


def asset(path, nome, tipo):
    o = HumanService.add_mhclo_asset(str(SYSTEM/path), body, asset_type=tipo, subdiv_levels=0, material_type='MAKESKIN')
    o.name = nome; partes.append(o)
    return o


asset('eyes/high-poly/high-poly.mhclo', 'Ânima · olhos', 'Eyes')
asset('eyelashes/eyelashes01/eyelashes01.mhclo', 'Ânima · cílios guia', 'Eyelashes')
asset('teeth/teeth_base/teeth_base.mhclo', 'Ânima · dentes', 'Teeth')
asset('tongue/tongue01/tongue01.mhclo', 'Ânima · língua', 'Tongue')
for o in partes:   # congela a forma (UV e pesos ficam)
    for m in o.modifiers:
        if m.type == 'SUBSURF' or (m.type == 'MASK' and m.name.startswith('Delete.')):
            m.show_viewport = False
    dg = bpy.context.evaluated_depsgraph_get(); dg.update()
    o.data = bpy.data.meshes.new_from_object(o.evaluated_get(dg), preserve_all_data_layers=True, depsgraph=dg)
    for m in list(o.modifiers):
        if m.type != 'ARMATURE':
            o.modifiers.remove(m)
    o.data.polygons.foreach_set('use_smooth', [True]*len(o.data.polygons))
rig, mapa, _ = fit_xp32(prov, partes)
co = coords(body); H = co[:, 2].max()-co[:, 2].min()
print('ALTURA', round(H, 4), 'VERTS', len(co), 'grupos', len(body.vertex_groups))
for z in np.arange(.44, .86, .03):
    t = co[np.abs(co[:, 2]/H-z) < .008]; x = np.sort(np.abs(t[:, 0])); g = np.diff(x)
    k = np.where((g > .02) & (x[:-1] > .07))[0]; lim = x[k[0]] if len(k) else x[-1]
    t = t[np.abs(t[:, 0]) <= lim+1e-4]
    print('z/H %.3f larg/H %.4f prof/H %.4f' % (z, 2*lim/H, np.ptp(t[:, 1])/H))
bpy.ops.file.pack_all()
salvar('01-base.blend')
