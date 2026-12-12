#!/usr/bin/env python3
"""Camadas da Ânima experimental: recorte, fundo limpo e malha densa por região.

Lê `face-rig.json` (gerado por `rig.mjs`) e a primeira célula de `expressoes.png`.
Escreve, na mesma pasta:

- `recorte.png`: a silhueta da personagem (alfa suave), para ela se mover sobre
  um fundo que fica parado, em vez de arrastar o fundo junto;
- `fundo.png`: o fundo sem a personagem, preenchido por convolução normalizada;
- `face-rig.json` versão 3: vértices extras na silhueta, no cabelo e no corpo,
  nova triangulação e, por vértice, [personagem, cabelo, franja, fio], onde
  "fio" vai de 0 na raiz da mecha a 1 na ponta.

Pode ser executado de novo: os vértices acrescentados antes são descartados.
Requer numpy, scipy e pillow:

    python scripts/anima-visual/regioes.py
"""
import json
import pathlib

import numpy as np
from PIL import Image
from scipy import ndimage as nd
from scipy.spatial import Delaunay

ROOT = pathlib.Path(__file__).resolve().parents[2]
ASSETS = ROOT / 'apps/tanden/src/lib/anima/experimental'
SIZE = 512
# Contorno do rosto no Face Mesh do MediaPipe (468 pontos).
OVAL = [10, 338, 297, 332, 284, 251, 389, 356, 454, 323, 361, 288, 397, 365, 379, 378, 400, 377,
        152, 148, 176, 149, 150, 136, 172, 58, 132, 93, 234, 127, 162, 21, 54, 103, 67, 109]
BROWS = [70, 63, 105, 66, 107, 336, 296, 334, 293, 300]
CHIN = 152

rig = json.loads((ASSETS / 'face-rig.json').read_text())
base = rig.get('base', len(rig['positions']) // 3)
pos = np.array(rig['positions'][:base * 3], dtype=float).reshape(-1, 3)
landmarks = pos[:rig['landmarks']]

image = Image.open(ASSETS / 'expressoes.png').convert('RGB').crop((0, 0, SIZE, SIZE))
img = np.asarray(image).astype(float)
lum = img @ [.299, .587, .114]
yy, xx = np.mgrid[0:SIZE, 0:SIZE] / SIZE

# --- Recorte -----------------------------------------------------------------
# O fundo é um vinho escuro quase uniforme. O cabelo preto tem luminância
# parecida, mas outra tonalidade (R−G baixo) e mais textura local.
ring = ((xx < .03) | (xx > .97) | (yy < .03)) & (yy < .75)
features = lambda c: np.stack([c @ [.299, .587, .114], c[..., 0] - c[..., 1], c[..., 2] - c[..., 1]], -1)
feat = features(img)
mean = nd.uniform_filter(lum, 5)
std = np.sqrt(np.maximum(nd.uniform_filter(lum * lum, 5) - mean * mean, 0))

def segment(reference):
    """Fundo = parecido com a referência, liso e ligado à borda da imagem."""
    dist = np.sqrt((((feat - reference) / [7, 6, 5]) ** 2).sum(-1))
    labels, _ = nd.label((dist < 1) & (std < 3))
    edge = set(np.unique(np.concatenate([labels[0], labels[:int(SIZE * .8), 0], labels[:int(SIZE * .8), -1]]))) - {0}
    background = nd.binary_opening(np.isin(labels, list(edge)), iterations=2)
    subject = nd.binary_opening(nd.binary_fill_holes(~background), iterations=4)
    labels, count = nd.label(subject)
    if count > 1:
        sizes = nd.sum(subject, labels, range(1, count + 1))
        subject = labels == (1 + int(np.argmax(sizes)))
    return nd.binary_fill_holes(nd.binary_closing(subject, iterations=3))

def clean_plate(subject):
    """Fundo sem a personagem, por convolução normalizada em duas escalas."""
    known = nd.binary_erosion(~subject, iterations=4).astype(float)
    plate = np.zeros_like(img)
    for sigma in (80, 24):
        weight = nd.gaussian_filter(known, sigma)[..., None]
        fill = np.stack([nd.gaussian_filter(img[..., c] * known, sigma) for c in range(3)], -1) / np.maximum(weight, 1e-6)
        plate = np.where(weight > .02, fill, plate) if sigma == 24 else fill
    plate = np.where(known[..., None] > 0, nd.gaussian_filter(img, (2, 2, 0)), plate)
    return nd.gaussian_filter(plate, (3, 3, 0))

# Primeira passada contra a cor média do fundo; a segunda contra o fundo limpo
# local, que acompanha a vinheta (cantos mais escuros não viram "cabelo").
subject = segment(np.median(feat[ring], 0))
plate = clean_plate(subject)
subject = segment(features(plate))
plate = clean_plate(subject)
Image.fromarray(plate.clip(0, 255).round().astype(np.uint8)).resize((256, 256), Image.LANCZOS).save(ASSETS / 'fundo.png', optimize=True)

# Chave de diferença: perto da borda, o que é igual ao fundo limpo fica
# transparente (pedaços de fundo presos entre mechas não andam com ela); o
# miolo da personagem é sempre opaco.
pf = features(plate)
key = np.sqrt((((feat - pf) / [7, 6, 5]) ** 2).sum(-1))
key = np.clip((key - .9) / 1.6, 0, 1)
key = key * key * (3 - 2 * key)
core = nd.binary_erosion(subject, iterations=6)
alpha = np.maximum(core, key * nd.binary_dilation(subject, iterations=2))
alpha = nd.gaussian_filter(np.maximum(alpha, nd.gaussian_filter(core.astype(float), 2)), .8)
Image.fromarray((alpha.clip(0, 1) * 255).round().astype(np.uint8), 'L').save(ASSETS / 'recorte.png', optimize=True)

# --- Regiões -----------------------------------------------------------------
def inside(poly, x, y):
    hit = np.zeros_like(x, dtype=bool)
    for i in range(len(poly)):
        ax, ay = poly[i]
        bx, by = poly[i - 1]
        cross = (ay > y) != (by > y)
        hit ^= cross & (x < (bx - ax) * (y - ay) / np.where(by - ay == 0, 1e-9, by - ay) + ax)
    return hit

oval = landmarks[OVAL, :2]
face = inside(oval, xx, yy)
face_wide = nd.binary_dilation(face, iterations=6)
brow_y = landmarks[BROWS, 1].mean()
chin_y = landmarks[CHIN, 1]
rg = img[..., 0] - img[..., 1]
skin = (lum > 58) & (rg < 45)
dark = lum < 42
hair = subject & ~face_wide & ~skin & (yy < .97) & (dark | ((rg > 25) & (yy < .8)))
hair &= ~((yy > .8) & ~(dark & (rg < 22)))  # renda dos ombros não é cabelo
x0, x1 = oval[:, 0].min(), oval[:, 0].max()
bangs = subject & dark & (yy > .04) & (yy < brow_y - .006) & (xx > x0 - .02) & (xx < x1 + .02)
hair_soft = nd.gaussian_filter(hair.astype(float), 5)
bangs_soft = nd.gaussian_filter(bangs.astype(float), 3)
subject_soft = nd.gaussian_filter(subject.astype(float), 2.5)

# --- Malha densa -------------------------------------------------------------
def poisson(mask, radius, existing, rng):
    """Amostragem por disco de Poisson nos pixels da máscara (raio em pixels)."""
    cell = radius / np.sqrt(2)
    grid = {}
    chosen = []
    def near(px, py):
        gx, gy = int(px / cell), int(py / cell)
        for i in range(gx - 2, gx + 3):
            for j in range(gy - 2, gy + 3):
                for qx, qy in grid.get((i, j), ()):
                    if (qx - px) ** 2 + (qy - py) ** 2 < radius * radius:
                        return True
        return False
    for qx, qy in existing:
        grid.setdefault((int(qx / cell), int(qy / cell)), []).append((qx, qy))
    ys, xs = np.nonzero(mask)
    for k in rng.permutation(len(xs)):
        px, py = xs[k] + .5, ys[k] + .5
        if not near(px, py):
            grid.setdefault((int(px / cell), int(py / cell)), []).append((px, py))
            chosen.append((px, py))
    return chosen

rng = np.random.default_rng(468)
existing = [(p[0] * SIZE, p[1] * SIZE) for p in pos]
band = nd.binary_dilation(subject, iterations=5) & ~nd.binary_erosion(subject, iterations=5)
added = poisson(band & ~face, 8, existing, rng)
added += poisson(hair & ~band, 13, existing + added, rng)
added += poisson(subject & ~face & ~hair & ~band & (yy > chin_y), 17, existing + added, rng)
added += poisson(bangs & ~band, 11, existing + added, rng)
extra = np.array(added) / SIZE

def depth(p):
    d = np.hypot(*(landmarks[:, :2] - p[:2]).T)
    i = int(np.argmin(d))
    return landmarks[i, 2] * np.exp(-d[i] * 12) - d[i] * .1

points = np.concatenate([pos, np.array([[x, y, depth(np.array([x, y]))] for x, y in extra])])
triangles = Delaunay(points[:, :2]).simplices
# Orientação consistente (anti-horária na tela, y para baixo).
a, b, c = (points[triangles[:, k], :2] for k in range(3))
flip = ((b[:, 0] - a[:, 0]) * (c[:, 1] - a[:, 1]) - (b[:, 1] - a[:, 1]) * (c[:, 0] - a[:, 0])) < 0
triangles[flip] = triangles[flip][:, [0, 2, 1]]

def sample(field, p):
    return nd.map_coordinates(field, [[p[1] * SIZE - .5], [p[0] * SIZE - .5]], order=1, mode='nearest')[0]

regions = []
for i, p in enumerate(points):
    s = sample(subject_soft, p)
    h = 0. if i < rig['landmarks'] else sample(hair_soft, p)
    g = sample(bangs_soft, p) if p[1] < brow_y else 0.
    strand = (p[1] - .1) / max(brow_y - .1, .05) if g > h else (p[1] - .2) / .75
    regions += [s, h, g, float(np.clip(strand, 0, 1))]

r5 = lambda v: round(float(v), 5)
r3 = lambda v: round(float(v), 3)
n_extra = len(extra)
rig.update({
    'version': 3,
    'base': base,
    'positions': [r5(v) for v in points.flatten()],
    'uv': [frame[:base * 2] + [r5(v) for v in extra.flatten()] for frame in rig['uv']],
    'morph': [frame[:base * 2] + [0] * (n_extra * 2) for frame in rig['morph']],
    'triangles': [int(v) for v in triangles.flatten()],
    'regions': [r3(v) for v in regions],
    'brow': r5(brow_y),
    'chin': r5(chin_y),
})
(ASSETS / 'face-rig.json').write_text(json.dumps(rig, separators=(',', ':')))
print(f'{len(points)} vértices ({n_extra} novos), {len(triangles)} triângulos; cabelo em '
      f'{sum(1 for i in range(1, len(regions), 4) if regions[i] > .3)} vértices.')
