"""Icône de l'appli Budget (3/12/2026) : un « € » jaune dessiné comme le C de Cycle (arc épais aux bouts ronds),
au centre d'un fond noir. Usage : python3 outils/icones/budget.py  → public/budget/*.png"""
import math, os
from PIL import Image, ImageDraw
N = 1024
SORTIE = os.path.join(os.path.dirname(__file__), '..', '..', 'public', 'budget')
os.makedirs(SORTIE, exist_ok=True)
def dessiner(fond):
    im = Image.new('RGB', (N, N), fond)
    d = ImageDraw.Draw(im)
    cx, cy, r, ep = N * 0.55, N / 2, N * 0.215, N * 0.11
    haut, bas = (255, 214, 10), (250, 176, 5)
    # Arc du « C » de 48° à 312° : anneau en petits quadrilatères, dégradé jaune → jaune orangé
    a0, a1, n = 48, 312, 400
    ri, re = r - ep / 2, r + ep / 2
    pol = lambda a, rr: (cx + rr * math.cos(math.radians(a)), cy - rr * math.sin(math.radians(a)))
    for i in range(n):
        u, v = a0 + (a1 - a0) * i / n, a0 + (a1 - a0) * (i + 1.5) / n
        t = i / (n - 1)
        c = tuple(round(haut[k] + (bas[k] - haut[k]) * t) for k in range(3))
        d.polygon([pol(u, ri), pol(u, re), pol(min(v, a1), re), pol(min(v, a1), ri)], fill=c)
    pts = [pol(a0, r), pol(a1, r)]
    for (x, y), c in ((pts[0], haut), (pts[-1], bas)):
        d.ellipse([x - ep / 2, y - ep / 2, x + ep / 2, y + ep / 2], fill=c)
    # Deux barres du « € »
    for dy, c in ((-ep * 0.62, haut), (ep * 0.62, bas)):
        y = cy + dy; e = ep * 0.62
        x0, x1 = cx - r - ep * 0.95, cx + r * 0.15
        d.rounded_rectangle([x0, y - e / 2, x1, y + e / 2], radius=e / 2, fill=c)
    return im
im = dessiner((0, 0, 0)).resize((N, N))
for taille, nom in ((512, 'icon-512.png'), (192, 'icon-192.png'), (180, 'apple-touch-icon.png')):
    im.resize((taille, taille), Image.LANCZOS).save(os.path.join(SORTIE, nom))
print('ok', SORTIE)
