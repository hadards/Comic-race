"""Cut family-cartoonist turnaround sheets (front | side | back on white) into game sprites.

    python tools/cut-turnarounds.py <name>=<sheet.png>[:flip][:fill] [...]
Writes assets/characters/<name>_front.webp, _side.webp (facing right) and _back.webp, transparent, at most 640 px tall.
Add :flip when the sheet's side view faces left, and :fill to make see-through holes inside the
figure opaque again (white fur or clothing; not for bicycles, whose wheels must stay see-through).
Add :light instead for figures with gaps that must stay open (a dog leash): it only fills holes that are
not pure paper white, so cream shirts and grey sneakers come back while the paper inside a leash loop stays clear.
"""
import sys
from pathlib import Path

import numpy as np
from PIL import Image
from rembg import new_session, remove
from scipy import ndimage

OUT = Path(__file__).resolve().parent.parent / "assets" / "characters"
VIEWS = ["front", "side", "back"]
MAX_H = 640


def split_figures(orig, parts=3):
    """Group the ink strokes on the white sheet into `parts` figures by horizontal position, so
    figures whose outlines overlap in x (a handlebar next to a wheel) still separate cleanly.
    Returns one (box, image) per figure, with the other figures painted out in white."""
    rgb = np.asarray(orig)
    ink = ndimage.binary_dilation(rgb.min(axis=2) < 235, iterations=3)
    labels, n = ndimage.label(ink)
    sizes = ndimage.sum(ink, labels, range(1, n + 1))
    xs = [c[1] for c in ndimage.center_of_mass(ink, labels, range(1, n + 1))]
    w = rgb.shape[1]
    centers = [w * (2 * k + 1) / (2 * parts) for k in range(parts)]
    for _ in range(8):  # small 1-D k-means, weighted by stroke size
        group = [min(range(parts), key=lambda k: abs(x - centers[k])) for x in xs]
        for k in range(parts):
            members = [(x, s) for x, s, g in zip(xs, sizes, group) if g == k]
            if members:
                centers[k] = sum(x * s for x, s in members) / sum(s for _, s in members)
    out = []
    for k in range(parts):
        keep = np.isin(labels, [i + 1 for i, g in enumerate(group) if g == k and sizes[i] > 30])
        ys, xs_ = np.nonzero(keep)
        box = (xs_.min(), ys.min(), xs_.max() + 1, ys.max() + 1)
        img = rgb.copy()
        img[~keep] = 255
        out.append((box, Image.fromarray(img).crop(box)))
    return out


def main():
    session = new_session("isnet-general-use")
    OUT.mkdir(parents=True, exist_ok=True)
    for arg in sys.argv[1:]:
        name, path = arg.split("=", 1)
        path, *flags = path.split(":")
        if len(path) == 1:  # a Windows drive letter, as in C:/...
            path = path + ":" + flags.pop(0)
        flip, fill, light = "flip" in flags, "fill" in flags, "light" in flags
        # Separate the figures on the plain white sheet first; background removal works much better
        # on one figure at a time (on a whole sheet it erases white shirts)
        for view, (box, crop) in zip(VIEWS, split_figures(Image.open(path).convert("RGB"))):
            fig = remove(crop, session=session)
            if fill or light:
                alpha = np.asarray(fig.getchannel("A"))
                # Everything inside the silhouette, a few pixels in from its soft edge, becomes solid
                inside = ndimage.binary_erosion(ndimage.binary_fill_holes(alpha > 40), iterations=3)
                holes = inside & (alpha < 250)
                if light:
                    holes &= np.asarray(crop).min(axis=2) < 247  # leave the bare paper see-through
                rgba = np.asarray(fig).copy()
                rgba[holes, :3] = np.asarray(crop)[holes]  # the removal blanked these colors
                rgba[holes, 3] = 255
                fig = Image.fromarray(rgba)
            fig = fig.crop(fig.getchannel("A").point(lambda a: 255 if a > 40 else 0).getbbox())
            if view == "side" and flip:
                fig = fig.transpose(Image.FLIP_LEFT_RIGHT)
            if fig.height > MAX_H:
                fig = fig.resize((round(fig.width * MAX_H / fig.height), MAX_H), Image.LANCZOS)
            fig.save(OUT / f"{name}_{view}.webp", quality=88, method=6)
            print(f"{name}_{view}.webp {fig.size}")


if __name__ == "__main__":
    main()
