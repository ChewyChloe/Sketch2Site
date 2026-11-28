# Side-by-side comparison sheets from render-candidates.cjs output (top part of each page).
import sys
from PIL import Image
d, prefix, n = sys.argv[1], sys.argv[2], int(sys.argv[3]) if len(sys.argv) > 3 else 3
for tag, w, h in (("m", 390, 2600), ("d", 1440, 2700)):
    ims = [Image.open(f"{d}/{prefix}{i}-{tag}.png") for i in range(1, n + 1)]
    ims = [im.crop((0, 0, w, min(h, im.height))) for im in ims]
    H = max(im.height for im in ims)
    sheet = Image.new("RGB", (w * n + 24 * (n - 1), H), "#e8e8e8")
    for k, im in enumerate(ims): sheet.paste(im, (k * (w + 24), 0))
    scale = 1200 / sheet.width if tag == "d" else 0.62
    sheet = sheet.resize((int(sheet.width * scale), int(H * scale)))
    sheet.save(f"{d}/sheet-{tag}.jpg", quality=82)
