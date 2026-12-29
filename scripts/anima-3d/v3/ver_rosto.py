"""Prévia do rosto: frente, 3/4 e perfil. uso: ver_rosto.py -- arq saída [samples] [ângulos]"""
import sys, subprocess
from pathlib import Path
sys.path.insert(0, str(Path(__file__).parent))
from comum import *
a = args(); abrir(a[0]); gpu(int(a[2]) if len(a) > 2 else 64)
angs = [int(x) for x in a[3].split(',')] if len(a) > 3 else [0, 40, 90]
z = float(a[4]) if len(a) > 4 else 1.575; esc = float(a[5]) if len(a) > 5 else .34; tam = int(a[6]) if len(a) > 6 else 900
estudio_neutro((0, -.05, z), .55)
fs = []
for g in angs:
    t = math.radians(g); r = 3
    cam = camera(f'v{g}', (r*math.sin(t), -.04-r*math.cos(t), z+.02), (0, -.04, z), orto=esc)
    f = f'{a[1]}-{g}.png'; render(cam, f, tam, tam); fs.append(f)
subprocess.run(['magick', 'montage', *fs, '-tile', f'{len(fs)}x1', '-geometry', '+2+2', a[1]+'.png'])
