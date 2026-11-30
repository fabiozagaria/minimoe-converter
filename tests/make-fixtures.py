"""Genera le fixture non-HEIC in tests/fixtures (richiede Pillow)."""
import os, random
from PIL import Image
out = os.path.join(os.path.dirname(__file__), "fixtures")
os.makedirs(out, exist_ok=True)

# JPG 40x20 con EXIF Orientation=6 (da ruotare: diventa 20x40)
img = Image.new("RGB", (40, 20), (200, 40, 40))
for x in range(20, 40):
    for y in range(20):
        img.putpixel((x, y), (40, 40, 200))
exif = Image.Exif(); exif[0x0112] = 6
img.save(os.path.join(out, "rotated.jpg"), exif=exif, quality=95)

# PNG 8x8: metà sinistra rossa opaca, metà destra trasparente
png = Image.new("RGBA", (8, 8), (0, 0, 0, 0))
for x in range(4):
    for y in range(8):
        png.putpixel((x, y), (255, 0, 0, 255))
png.save(os.path.join(out, "alpha.png"))

Image.new("RGB", (30, 10), (10, 160, 90)).save(os.path.join(out, "sample.webp"), quality=90)
Image.new("RGB", (24, 12), (240, 200, 20)).save(os.path.join(out, "sample.bmp"))
Image.new("RGB", (1, 1), (0, 0, 0)).save(os.path.join(out, "tiny.png"))

f1 = Image.new("P", (16, 16), 1); f2 = Image.new("P", (16, 16), 2)
f1.putpalette([0,0,0, 255,0,0, 0,0,255] + [0]*759); f2.putpalette(f1.getpalette())
f1.save(os.path.join(out, "anim.gif"), save_all=True, append_images=[f2], duration=100, loop=0)

random.seed(1)
open(os.path.join(out, "rotto.jpg"), "wb").write(bytes(random.randrange(256) for _ in range(500)))
Image.new("RGB", (6000, 4000), (200, 120, 200)).save(os.path.join(out, "big.png"), optimize=True)
Image.new("RGB", (400, 300), (30, 160, 90)).save(os.path.join(out, "medium.png"))
Image.new("RGB", (300, 600), (30, 160, 90)).save(os.path.join(out, "portrait.png"))
shadow = Image.new("RGBA", (40, 40), (0, 0, 0, 102))
for x in range(20, 40):
    for y in range(40):
        shadow.putpixel((x, y), (0, 0, 255, 255))
shadow.save(os.path.join(out, "shadow.png"))
print("fixtures ok")
