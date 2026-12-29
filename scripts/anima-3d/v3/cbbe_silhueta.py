"""Mede a silhueta do CBBE 3BA (largura e profundidade por altura) para guiar as proporções.
Só extrai números; a malha do mod não entra no modelo."""
import sys, json, math
import numpy as np
from pathlib import Path
sys.path.insert(0, str(Path(__file__).parent))
from comum import *
sys.path.insert(0, str(REC/'anima-niftools') if (REC/'anima-niftools/nifgen').exists() else str(REC/'anima-fullbody-assets/niftools/io_scene_niftools/dependencies'))
import nifgen.formats.nif as N
nif = args()[0]
with open(nif, 'rb') as h:
    data = N.NifFile.from_stream(h)
for b in data.blocks:
    n = type(b).__name__
    if 'TriShape' in n:
        vd = getattr(b, 'vertex_data', None)
        if vd is None or not len(vd):  # no SE os vértices ficam na partição de pele
            vd = b.skin.skin_partition.vertex_data
        print(n, b.name, getattr(b, 'num_vertices', None))
        if vd is not None and len(vd):
            co = np.array([[v.vertex.x, v.vertex.y, v.vertex.z] for v in vd], float)
            print(co.min(0), co.max(0))
            np.save(str(args()[1])+'_'+str(b.name).replace(' ', '_')+'.npy', co)
