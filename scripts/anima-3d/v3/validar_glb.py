"""Confere o GLB sem Blender: estrutura, dependências externas, valores finitos, pesos normalizados e tamanho por parte.
uso: python3 validar_glb.py [arquivo] [relatório.json]"""
import json, struct, sys
import numpy as np
from pathlib import Path
R = Path(__file__).resolve().parents[3]/'output/anima-corpo-inteiro-v3'; arq = Path(sys.argv[1]) if len(sys.argv) > 1 else R/'anima-v3.glb'; raw = arq.read_bytes()
mg, ve, tot = struct.unpack_from('<4sII', raw); assert mg == b'glTF' and ve == 2 and tot == len(raw), 'cabeçalho'
n, k = struct.unpack_from('<II', raw, 12); assert k == 0x4E4F534A; g = json.loads(raw[20:20+n]); bi = 20+n+8
assert all('uri' not in b for b in g['buffers']) and all('uri' not in i for i in g.get('images', [])), 'dependência externa'
CT = {5120: 'i1', 5121: 'u1', 5122: '<i2', 5123: '<u2', 5125: '<u4', 5126: '<f4'}; NC = {'SCALAR': 1, 'VEC2': 2, 'VEC3': 3, 'VEC4': 4, 'MAT4': 16}


def acc(i):
    a = g['accessors'][i]; bv = g['bufferViews'][a['bufferView']]; o = bi+bv.get('byteOffset', 0)+a.get('byteOffset', 0); d = np.dtype(CT[a['componentType']]); c = NC[a['type']]; st = bv.get('byteStride')
    if st and st != d.itemsize*c: q = np.frombuffer(raw, 'u1', st*(a['count']-1)+d.itemsize*c, o); return np.stack([np.frombuffer(q[j*st:j*st+d.itemsize*c].tobytes(), d) for j in range(a['count'])])
    return np.frombuffer(raw, d, a['count']*c, o).reshape(-1, c)


tam = lambda i: g['bufferViews'][g['accessors'][i]['bufferView']]['byteLength'] if 'bufferView' in g['accessors'][i] else 0
rel, tt, mn, mx = {}, 0, np.full(3, 9.), np.full(3, -9.); geo = 0
for m in g['meshes']:
    t = 0
    for p in m['primitives']:
        A = p['attributes']; pos = acc(A['POSITION']); idx = acc(p['indices']).ravel(); assert np.isfinite(pos).all() and idx.max() < len(pos), m['name']; assert np.isfinite(acc(A['NORMAL'])).all(); mn = np.minimum(mn, pos.min(0)); mx = np.maximum(mx, pos.max(0)); t += len(idx)//3
        w = acc(A['WEIGHTS_0']).astype(float); w = w/255 if g['accessors'][A['WEIGHTS_0']]['componentType'] == 5121 else w; e = np.abs(w.sum(1)-1).max(); assert e < .02, (m['name'], 'pesos', e); assert acc(A['JOINTS_0']).max() < len(g['skins'][0]['joints'])
        geo += sum(tam(v) for v in A.values())+tam(p['indices'])
    rel[m['name']] = t; tt += t
opc = {m['name']: dict(zip(m.get('extras', {}).get('targetNames', []), m.get('weights', [0]*9))) for m in g['meshes'] if m['primitives'][0].get('targets')}; assert set(opc) == {'Garras', 'Unhas'} and all(v == {'Garras': 0} for v in opc.values()), ('chaves de forma fora do repouso', opc)
assert {'Botas', 'Pés'} <= set(rel) and {'Ânima · olho prata', 'Ânima · olho rubi'} <= {m['name'] for m in g['materials']}, 'opções ausentes'
imgs = {i['name']: round(g['bufferViews'][i['bufferView']]['byteLength']/1e6, 2) for i in g.get('images', [])}
anim = {a['name']: dict(canais=len(a['channels']), MB=round(sum(tam(s['output']) for s in a['samplers'])/1e6, 2), duracao=round(max(g['accessors'][s['input']]['max'][0] for s in a['samplers']), 2)) for a in g.get('animations', [])}
r = dict(resultado='aprovado', arquivo=arq.name, MB=round(len(raw)/1e6, 1), triangulos=tt, triangulos_por_peca=rel, materiais=[m['name'] for m in g['materials']], alpha={m['name']: m.get('alphaMode', 'OPAQUE') for m in g['materials'] if m.get('alphaMode')}, juntas=len(g['skins'][0]['joints']), peles=len(g['skins']), geometria_MB=round(geo/1e6, 1), imagens_MB=imgs, animacoes=anim, chaves_de_forma=opc, altura_m=round(float(mx[1]-mn[1]), 3), sem_dependencia_externa=True)
print(json.dumps(r, ensure_ascii=False, indent=1))
if len(sys.argv) > 2: Path(sys.argv[2]).write_text(json.dumps(r, ensure_ascii=False, indent=2)+'\n')
