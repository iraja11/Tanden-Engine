"""Texturas de apoio (Python do sistema, numpy + Pillow): tom do corpo, tatuagens, costuras, relevo, íris."""
import numpy as np
from pathlib import Path
from PIL import Image, ImageDraw, ImageFilter
R = Path(__file__).resolve().parents[3]; V = R/'output/anima-corpo-inteiro-v3'; REF = V/'referencias'; T = V/'texturas'
SK = R/'output/anima-corpo-inteiro/bckp do tmp/codex/anima-fullbody-assets/skins01/skins'
lin = lambda a: np.where(a <= .04045, a/12.92, ((a+.055)/1.055)**2.4)
srgb = lambda a: np.where(a <= .0031308, a*12.92, 1.055*np.clip(a, 0, 1)**(1/2.4)-.055)
ler = lambda p: np.asarray(Image.open(p).convert('RGB')).astype(np.float32)/255
gravar = lambda a, p: Image.fromarray((np.clip(a, 0, 1)*255+.5).astype(np.uint8)).save(p)
borra = lambda a, r: np.asarray(Image.fromarray((np.clip(a, 0, 1)*255).astype(np.uint8)).filter(ImageFilter.GaussianBlur(r))).astype(np.float32)/255

# --- placas: pele clara, um pouco menos saturada que a foto técnica
fr = lin(ler(REF/'pele-frontal-limpa.png')); pf = lin(ler(REF/'pele-perfil-limpa.png'))
bochecha = fr[500:580, 440:490].reshape(-1, 3).mean(0); bochecha_p = pf[690:760, 330:440].reshape(-1, 3).mean(0)
print('bochecha frente', srgb(bochecha).round(3), 'perfil', srgb(bochecha_p).round(3))
pf = pf*(bochecha/bochecha_p)


def tom(a):
    g = (a*[.2126, .7152, .0722]).sum(-1, keepdims=True)
    return np.clip((g+(a-g)*.74)*1.30, 0, 1)


fr, pf = tom(fr), tom(pf)
# a placa lateral perde sobrancelha, olho e delineado (vêm da frontal): preenchimento por difusão
mk = np.zeros(pf.shape[:2], bool); mk[455:655, 100:385] = True; mk[640:660, 100:250] = True
fill = pf.copy(); fill[mk] = pf[500:640, 392:440].reshape(-1, 3).mean(0)
for r in (60, 30, 15, 8, 4):
    for _ in range(12):
        fill = np.where(mk[..., None], lin(borra(srgb(fill), r)), pf)
rng = np.random.default_rng(3); gr = pf[660:860, 200:485]-lin(borra(srgb(pf), 9))[660:860, 200:485]
fill[455:655, 100:385] += gr
sv = borra(np.repeat(mk[..., None], 3, 2).astype(np.float32), 6); pf = np.clip(pf*(1-sv)+fill*sv, 0, 1).astype(np.float32); pf[mk] = np.clip(fill[mk], 0, 1)
gravar(srgb(fr), T/'fonte-frente.png'); gravar(srgb(pf), T/'fonte-perfil.png')
colo = fr[1120:1290, 380:820].reshape(-1, 3).mean(0); pesc = fr[960:1060, 540:660].reshape(-1, 3).mean(0)
print('colo', srgb(colo).round(3), 'pescoço', srgb(pesc).round(3))
# --- corpo: só as mãos vêm do pacote; o resto é pele lisa (o material acrescenta a variação)
c = lin(ler(SK/'skalldyrssuppe_creamy_female/creamy_female_diffuse.png'))
alvo = colo*.45+pesc*.55
H0, W0 = c.shape[:2]; novo = np.broadcast_to(alvo, c.shape).copy()
y0, x0, x1 = int(1590/2048*H0), int(735/2048*W0), int(1570/2048*W0)
m = c[y0:, x0:x1]; med = np.median(m[srgb(m).max(-1) > .3], 0)
novo[y0:, x0:x1] = alvo*np.clip(m/med, .05, 1.6)**.9
gravar(srgb(novo), T/'fonte-corpo.png'); print('alvo corpo', srgb(alvo).round(3), 'mão', srgb(med).round(3))
(T/'tom.json').write_text(__import__('json').dumps({'pele': alvo.tolist()}))
# --- relevo fino da placa (passa-alta da luminância)
for nome, a in (('frente', fr), ('perfil', pf)):
    g = srgb((a*[.2126, .7152, .0722]).sum(-1)); h = g-borra(g, 5)
    gravar(np.clip(.5+h*2.2, 0, 1), T/f'relevo-{nome}.png')
# --- tatuagens: contorno nítido em 4K
for n, tam in (('pescoco', (4096, 4096)), ('braco', (2730, 4096)), ('costas', (4096, 4096))):
    im = Image.open(REF/f'tatuagem-{n}.png').convert('L').resize(tam, Image.LANCZOS).filter(ImageFilter.GaussianBlur(3.2))
    a = np.asarray(im).astype(np.float32)/255
    a = np.clip((.5-a)/.16+.5, 0, 1)
    a = np.maximum(a, a[:, ::-1]) if False else a
    b = 24; a[:b] = a[-b:] = 0; a[:, :b] = a[:, -b:] = 0
    gravar(borra(a, 1.2), T/f'tatuagem-{n}.png')
# --- costuras cibernéticas nas bochechas (coordenadas da placa frontal, 4x)
W, H = 1199, 1312; k = 4
im = Image.new('L', (W*k, H*k), 0); d = ImageDraw.Draw(im)
linhas = [[(343, 418), (352, 462), (362, 490), (405, 541), (407, 583), (397, 612), (411, 652), (418, 703)], [(397, 612), (372, 594), (352, 560)], [(357, 478), (364, 473)], [(362, 490), (356, 497)]]
for L in linhas:
    for m in (0, 1):
        P = [((W-1-x if m else x)*k, y*k) for x, y in L]
        d.line(P, fill=255, width=4, joint='curve')
im.filter(ImageFilter.GaussianBlur(1.3)).save(T/'costuras.png')
# --- íris: recorte quadrado de cada uma
im = Image.open(REF/'iris.png').convert('RGB'); w, h = im.size
for i, n in enumerate(('prata', 'rubi')):
    q = im.crop((i*w//2, 0, i*w//2+w//2, h)); a = np.asarray(q).max(-1); ys, xs = np.where(a > 26)
    cx, cy = (np.percentile(xs, .5)+np.percentile(xs, 99.5))/2, (np.percentile(ys, .5)+np.percentile(ys, 99.5))/2
    r = max(np.percentile(xs, 99.5)-cx, np.percentile(ys, 99.5)-cy)*1.0
    q.crop((int(cx-r), int(cy-r), int(cx+r), int(cy+r))).resize((1024, 1024), Image.LANCZOS).save(T/f'iris-{n}.png'); print(n, cx, cy, r)
for n in ('couro-altura', 'couro-gasto', 'renda-tile', 'renda-barra'):
    Image.open(REF/f'{n}.png').convert('L').save(T/f'{n}.png')
