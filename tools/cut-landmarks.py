"""Cut comic landmark facades (drawn on plain white) into transparent WebP cutouts for the 3D game.

Usage (run from the drawings folder; paths must not contain ":"):
  python tools/cut-landmarks.py id=drawing.png[:x0,y0,x1,y1=#rrggbb ...] ...
  Each optional box is painted over with a flat colour first (used to cover logos).
Writes assets/landmarks/<id>.webp and assets/landmarks/landmarks.json (pixel size and body height per id).
"""
import json
import sys
from pathlib import Path

import numpy as np
from PIL import Image, ImageDraw
from scipy import ndimage

OUT = Path(__file__).resolve().parent.parent / 'assets' / 'landmarks'
OUT.mkdir(parents=True, exist_ok=True)
meta_path = OUT / 'landmarks.json'
meta = json.loads(meta_path.read_text()) if meta_path.exists() else {}

for arg in sys.argv[1:]:
    name, spec = arg.split('=', 1)
    path, *boxes = spec.split(':')
    img = Image.open(path).convert('RGB')
    draw = ImageDraw.Draw(img)
    for box in boxes:
        coords, colour = box.split('=')
        draw.rectangle([int(v) for v in coords.split(',')], fill=colour)
    rgb = np.asarray(img).astype(np.int16)
    # Background = near-white pixels connected to the picture border (the ink outline stops the fill)
    white = (rgb.min(axis=2) > 232)
    labels, _ = ndimage.label(white)
    border = set(np.unique(np.concatenate([labels[0], labels[-1], labels[:, 0], labels[:, -1]]))) - {0}
    bg = np.isin(labels, list(border))
    alpha = np.where(bg, 0, 255).astype(np.uint8)
    alpha = ndimage.binary_opening(alpha > 0, iterations=2).astype(np.uint8) * 255
    ys, xs = np.nonzero(alpha)
    y0, y1, x0, x1 = ys.min(), ys.max() + 1, xs.min(), xs.max() + 1
    rgba = np.dstack([np.asarray(img), alpha])[y0:y1, x0:x1]
    h, w = rgba.shape[:2]
    # Body height: from the bottom up to the first row (from the top) covering most of the width
    cover = (rgba[:, :, 3] > 0).sum(axis=1) / w
    top = int(np.argmax(cover > 0.85))
    out = Image.fromarray(rgba, 'RGBA')
    if w > 1600:
        out = out.resize((1600, round(h * 1600 / w)), Image.LANCZOS)
    out.save(OUT / f'{name}.webp', quality=88)
    meta[name] = {'w': out.width, 'h': out.height, 'body': round((h - top) / h, 3)}
    print(name, out.size, meta[name])

meta_path.write_text(json.dumps(meta, indent=1))
