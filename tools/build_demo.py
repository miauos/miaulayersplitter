"""Turns one real Miau Layer Splitter result into the web demo: python tools/build_demo.py <result dir> <original image>

<result dir> holds layers_info.json plus the PNG layers, either as an extracted ZIP export or as the app's
working folder (layers/0000.png). Needs Pillow and numpy.
"""
import colorsys, json, sys
from pathlib import Path
import numpy as np
from PIL import Image

src, original = Path(sys.argv[1]), Path(sys.argv[2])
out = Path(__file__).resolve().parent.parent / "site" / "demo"
out.mkdir(parents=True, exist_ok=True)
info = json.loads((src / "layers_info.json").read_text(encoding="utf-8"))
W, H = info["canvas"]["width"], info["canvas"]["height"]
SCALE, WIDE, PAD = 0.8, 2048, 3
GROUP = {"Hair_Strands": "hair", "Face": "face", "Clothing": "clothing", "Body": "body"}

pieces = []
for l in sorted(info["layers"], key=lambda l: l["z_index"]):
    f = src / l["file"]
    im = Image.open(f if f.exists() else src / "layers" / f"{l['id']:04d}.png").convert("RGBA")
    pieces.append((l, im))

# which pixels of each layer can be seen in the finished picture
covered = np.zeros((H, W), bool)
seen = {}
for l, im in reversed(pieces):
    a = np.asarray(im)[..., 3] > 127
    seen[l["id"]] = a & ~covered
    covered |= a

# atlas: tallest first, on shelves
crops = []
for l, im in pieces:
    b = l["bbox"]
    c = im.crop((b["x"], b["y"], b["x"] + b["width"], b["y"] + b["height"]))
    c = c.resize((max(1, round(c.width * SCALE)), max(1, round(c.height * SCALE))), Image.LANCZOS)
    crops.append(c)
x = y = shelf = 0
spot = {}
for i in sorted(range(len(crops)), key=lambda i: -crops[i].height):
    c = crops[i]
    if x + c.width + PAD > WIDE:
        x, y, shelf = 0, y + shelf + PAD, 0
    spot[i] = (x, y)
    x += c.width + PAD
    shelf = max(shelf, c.height)
tall = y + shelf
assert tall <= 4096, f"atlas too tall: {tall}"
atlas = Image.new("RGBA", (WIDE, tall))
for i, c in enumerate(crops):
    atlas.paste(c, spot[i])
atlas.save(out / "layers.webp", quality=88, alpha_quality=92, method=6)
data = {"width": W, "height": H, "atlas": [WIDE, tall], "layers": [
    {"n": l["name"], "f": l["file"], "g": GROUP.get(l["group"], "accessories"), "p": l["part"], "b": [l["bbox"][k] for k in ("x", "y", "width", "height")],
     "a": [*spot[i], crops[i].width, crops[i].height]} for i, (l, _) in enumerate(pieces)]}
(out / "layers.json").write_text(json.dumps(data, separators=(",", ":")), encoding="utf-8")

base = Image.open(original).convert("RGB")
assert base.size == (W, H)
base.save(out / "original.webp", quality=88, method=6)

# what the separation looks like: every layer in its own brand tint, shaded by the drawing
m = np.asarray(base).astype(float)
shade = 0.62 + 0.38 * m.mean(-1, keepdims=True) / 255
tint = np.zeros((H, W, 3))
for k, (l, _) in enumerate(pieces):
    h = 0.55 + 0.30 * ((k * 0.61803) % 1)
    tint[seen[l["id"]]] = np.array(colorsys.hls_to_rgb(h, 0.50 + 0.28 * ((k * 0.381966) % 1), 0.82)) * 255
im = np.dstack([(tint * shade).clip(0, 255), covered * 255]).astype(np.uint8)
Image.fromarray(im).resize((W * 3 // 4, H * 3 // 4), Image.LANCZOS).save(out / "map.webp", quality=84, method=6)

# hidden parts: lift the front hair off, first as cut out, then as reconstructed
FRONT = {"front hair", "headwear", "eyewear", "details"}
cut, full = Image.new("RGBA", (W, H)), Image.new("RGBA", (W, H))
for l, im in pieces:
    if l["part"] in FRONT:
        continue
    a = np.asarray(im).copy()
    full = Image.alpha_composite(full, im)
    a[..., 3] = np.where(seen[l["id"]], a[..., 3], 0)
    cut = Image.alpha_composite(cut, Image.fromarray(a))
face = [l["bbox"] for l, _ in pieces if l["name"].startswith("Face_Base")][0]
cx, cy, s = face["x"] + face["width"] / 2, face["y"] + face["height"] / 2, face["height"] * 1.55
box = tuple(round(v) for v in (cx - s * 1.0, cy - s * 0.80, cx + s * 1.0, cy + s * 0.70))
for n, im in (("cut", cut), ("full", full)):
    im.crop(box).save(out / f"{n}.webp", quality=90, method=6)
print(len(pieces), "layers, atlas", atlas.size, {p.name: f"{p.stat().st_size / 1e3:.0f} KB" for p in out.iterdir()})
