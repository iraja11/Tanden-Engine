"""Confere o projeto e o GLB, empacota a fonte e registra as estatísticas."""
import bpy
import json
import math
import struct
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
OUT = ROOT / 'output/anima-3d'
scene = bpy.context.scene
assert len(bpy.data.cameras) == 4, 'As quatro câmeras devem existir.'
assert scene.frame_start == 1 and scene.frame_end == 180
assert bpy.data.objects.get('ÂNIMA · girar escultura') is not None
for obj in scene.objects:
    assert all(math.isfinite(v) for row in obj.matrix_world for v in row), obj.name
    if obj.type == 'MESH':
        assert all(math.isfinite(c) for v in obj.data.vertices for c in v.co), obj.name
    if obj.type in ('MESH', 'CURVE', 'FONT'):
        assert len(obj.data.materials), 'Material ausente: '+obj.name

raw = (OUT/'anima-nocturne.glb').read_bytes()
magic, version, total = struct.unpack_from('<4sII', raw)
assert magic == b'glTF' and version == 2 and total == len(raw)
length, kind = struct.unpack_from('<II', raw, 12)
assert kind == 0x4E4F534A
gltf = json.loads(raw[20:20+length])
assert gltf.get('meshes') and gltf.get('materials')
assert not gltf.get('cameras') and not gltf.get('animations')
assert all('uri' not in b for b in gltf['buffers']), 'GLB com dependência externa.'
assert all('uri' not in im for im in gltf.get('images', [])), 'Imagem externa no GLB.'
for acc in gltf.get('accessors', []):
    for key in ('min', 'max'):
        assert all(math.isfinite(v) for v in acc.get(key, []))
triangles = sum(gltf['accessors'][p['indices']]['count']//3 for m in gltf['meshes'] for p in m['primitives'])

sizes = {}
for name, size in [('01-retrato.png', (1600,2000)), ('02-frente.png',(1200,1500)),
                   ('03-detalhe.png',(1200,1500)), ('04-verso.png',(1200,1500))]:
    data = (OUT/name).read_bytes()
    assert data[:8] == b'\x89PNG\r\n\x1a\n'
    actual = struct.unpack_from('>II', data, 16)
    assert actual == size, (name, actual)
    sizes[name] = list(actual)

# Empacota inclusive a fonte da assinatura para abrir em outro computador.
bpy.ops.file.pack_all()
assert all(f.packed_file is not None for f in bpy.data.fonts if f.filepath and f.filepath != '<builtin>')
scene.camera = bpy.data.objects['01 · Retrato principal']
scene.frame_set(1)
bpy.ops.object.select_all(action='DESELECT')
for cam in bpy.data.cameras:
    cam.passepartout_alpha = 1
for screen in bpy.data.screens:
    for area in screen.areas:
        if area.type == 'VIEW_3D':
            space = area.spaces.active
            space.region_3d.view_perspective = 'CAMERA'
            space.shading.type = 'MATERIAL'
            space.shading.use_scene_lights = True
            space.shading.use_scene_world = True
            space.overlay.show_overlays = False
bpy.context.preferences.filepaths.save_version = 0
bpy.context.preferences.filepaths.file_preview_type = 'NONE'
bpy.ops.wm.save_as_mainfile(filepath=str(OUT/'anima-nocturne.blend'), compress=True)
report = {
    'resultado': 'aprovado',
    'blender': bpy.app.version_string,
    'objetos_blender': len(scene.objects),
    'materiais': len(bpy.data.materials),
    'malhas_glb': len(gltf['meshes']),
    'triangulos_glb': triangles,
    'glb_bytes': len(raw),
    'cameras': len(bpy.data.cameras),
    'renders': sizes,
    'dependencias_externas': False,
    'rig_de_deformacao': False,
    'observacao': 'Escultura de apresentação; microrrelevo procedural preservado no BLEND.'
}
(OUT/'validacao.json').write_text(json.dumps(report,ensure_ascii=False,indent=2)+'\n')
print(json.dumps(report,ensure_ascii=False,indent=2), flush=True)
