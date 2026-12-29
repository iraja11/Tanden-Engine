"""Prévia genérica. uso: ver.py -- arq saída samples ângulos z escala tam [x]"""
import sys, subprocess
from pathlib import Path
sys.path.insert(0, str(Path(__file__).parent))
from comum import *
a = args(); abrir(a[0]); gpu(int(a[2])); angs = [float(x) for x in a[3].split(',')]; z, esc, tam = float(a[4]), float(a[5]), int(a[6]); x0 = float(a[7]) if len(a) > 7 else 0
estudio_neutro((0, -.05, z), 1.1 if esc > .6 else .7); fs = []
bpy.data.objects['Chave'].data.energy *= 1.25
for g in angs:
    t = math.radians(g); cam = camera('v', (x0+3*math.sin(t), -.04-3*math.cos(t), z+.05), (x0, -.04, z), orto=esc); f = f'{a[1]}-{int(g)}.png'; render(cam, f, tam, tam); fs.append(f)
subprocess.run(['magick', 'montage', *fs, '-tile', f'{len(fs)}x1', '-geometry', '+2+2', a[1]+'.png'])
