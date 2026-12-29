"""Texturas do GLB que não precisam de Blender (Python do sistema): fios do cabelo em cartões e rendas com transparência."""
import json
import numpy as np
from pathlib import Path
from PIL import Image, ImageDraw, ImageFilter
R = Path(__file__).resolve().parents[3]; V = R/'output/anima-corpo-inteiro-v3'; T = V/'texturas'; J = V/'texturas-jogo'; J.mkdir(exist_ok=True)
rng = np.random.default_rng(5); srgb = lambda a: np.where(a <= .0031308, a*12.92, 1.055*np.clip(a, 0, 1)**(1/2.4)-.055)


def normal(h, f):
    gy, gx = np.gradient(h.astype(np.float32)); n = np.dstack((-gx*f, gy*f, np.ones_like(h))); n /= np.linalg.norm(n, axis=2, keepdims=True); return ((n*.5+.5)*255+.5).astype(np.uint8)


# --- cabelo: 8 variantes lado a lado, raiz em cima e ponta embaixo; os fios rareiam até a ponta
W, H, NV = 2048, 2048, 8; w = W//NV; ss = 2
alfa = np.zeros((H, W), np.float32); tomv = np.zeros((H, W), np.float32); alt = np.zeros((H, W), np.float32)
for v in range(NV):
    im = Image.new('L', (w*ss, H*ss), 0); it = Image.new('L', (w*ss, H*ss), 0); ih = Image.new('L', (w*ss, H*ss), 0); d, dt, dh = map(ImageDraw.Draw, (im, it, ih)); n = 120 if v < 5 else 46      # três variantes ralas para a silhueta
    for i in range(n):
        x0 = rng.uniform(.05, .95); x1 = .5+(x0-.5)*rng.uniform(.55, .95)+rng.normal(0, .02); fim = 1-rng.gamma(1.6, .055)-.10*abs(x0-.5)*2; t = np.linspace(0, max(.45, min(fim, .995)), 70)
        x = x0+(x1-x0)*(t**1.6)+.012*np.sin(t*rng.uniform(3, 9)+rng.uniform(0, 6)); esp = rng.uniform(2.2, 5.2); g = int(rng.uniform(95, 255)); z = int(70+180*i/n)
        p = np.column_stack((x*w*ss, t*H*ss))
        for a in range(69):
            e = max(1, int(round(esp*(1-(a/69)**3*.75)*ss*.62))); s = [tuple(p[a]), tuple(p[a+1])]; d.line(s, 255, e); dt.line(s, g, e); dh.line(s, z, e)
    red = lambda q: np.asarray(q.resize((w, H), Image.LANCZOS), np.float32)/255; sl = slice(v*w, (v+1)*w); alfa[:, sl], tomv[:, sl], alt[:, sl] = red(im), red(it), red(ih)
g = tomv/np.maximum(alfa, .05); g = np.where(alfa > .02, g, .5); cor = np.array([.0165, .0098, .0140]); c = cor*(.45+.85*g[..., None]); raiz = np.linspace(.55, 1, H)[:, None, None]**.8; c = c*raiz
Image.fromarray((np.dstack((srgb(c), np.clip(alfa*1.15, 0, 1)))*255+.5).astype(np.uint8), 'RGBA').save(J/'cabelo-cor.png'); Image.fromarray(normal(np.asarray(Image.fromarray((alt*255).astype(np.uint8)).filter(ImageFilter.GaussianBlur(1.1)), np.float32)/255, 2.6)).save(J/'cabelo-normal.png')
# --- rendas: mesma conta do material do Blender
base = np.array([.060, .0032, .0095])
for n in ('tile', 'barra'):
    a = np.asarray(Image.open(T/f'renda-{n}.png').convert('L'), np.float32)/255; m = a[..., None]; c = base*.35*(1-m)+np.minimum(1, base*1.7)*m; al = np.clip((a-.17)/.23, 0, 1)
    Image.fromarray((np.dstack((srgb(c), al))*255+.5).astype(np.uint8), 'RGBA').save(J/f'renda-{n}-cor.png'); Image.fromarray(normal(np.asarray(Image.fromarray((a*255).astype(np.uint8)).filter(ImageFilter.GaussianBlur(1)), np.float32)/255, 3.)).save(J/f'renda-{n}-normal.png')
print({p.name: Image.open(p).size for p in sorted(J.glob('*.png'))}, 'cobertura do cabelo', round(float((alfa > .4).mean()), 3))
