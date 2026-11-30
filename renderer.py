"""Convert untrusted uploads to reduced, permanently marked JPEG previews."""
import sys
from pathlib import Path
import math
from PIL import Image, ImageOps, ImageDraw, ImageFont
import fitz

Image.MAX_IMAGE_PIXELS = 30_000_000
import warnings
warnings.simplefilter("error", Image.DecompressionBombWarning)
directory = Path(sys.argv[1])
label = "VIEWLY / PREVIEW / " + sys.argv[2]
source = directory / "original"

def save(im, number):
    im = ImageOps.exif_transpose(im).convert("RGBA")
    im.thumbnail((1400, 1400), Image.Resampling.LANCZOS)
    base = Image.new("RGBA", im.size, "white")
    base.alpha_composite(im)
    w, h = base.size
    side = math.ceil(math.hypot(w, h))
    overlay = Image.new("RGBA", (side, side))
    draw = ImageDraw.Draw(overlay)
    size = max(11, min(30, w // 24))
    font = ImageFont.load_default(size=size)
    step = max(40, size * 4)
    for y in range(0, side, step):
        for x in range(-size * 8, side, size * 19):
            draw.text((x, y), label, font=font, fill=(255,255,255,155), stroke_width=1, stroke_fill=(20,15,35,110))
    overlay = overlay.rotate(28, resample=Image.Resampling.BICUBIC)
    x, y = (side-w)//2, (side-h)//2
    base.alpha_composite(overlay.crop((x,y,x+w,y+h)))
    # Central mark also covers very narrow or small previews.
    stamp = ImageDraw.Draw(base)
    center_font = ImageFont.load_default(size=max(8,min(size,w//16,h//4)))
    stamp.text((w//2,h//2), "VIEWLY", font=center_font, anchor="mm", fill=(255,255,255,180), stroke_width=1, stroke_fill=(25,20,40,180))
    base.convert("RGB").save(directory / f"{number}.jpg", quality=76, optimize=True)

with source.open("rb") as stream:
    signature = stream.read(8)
if signature.startswith(b"%PDF-"):
    with fitz.open(source, filetype="pdf") as doc:
        if doc.needs_pass or not 1 <= len(doc) <= 30:
            raise ValueError("Invalid PDF or page limit")
        for i, page in enumerate(doc, 1):
            box = page.rect
            largest = max(box.width, box.height)
            if not math.isfinite(largest) or largest <= 0:
                raise ValueError("Invalid page")
            scale = min(3, 1400 / largest)
            pix = page.get_pixmap(matrix=fitz.Matrix(scale, scale), colorspace=fitz.csRGB, alpha=False)
            save(Image.frombytes("RGB", (pix.width, pix.height), pix.samples), i)
        print(len(doc))
else:
    with Image.open(source) as im:
        if im.format not in ("PNG", "JPEG") or getattr(im, "n_frames", 1) != 1:
            raise ValueError("Unsupported image")
        im.load()
        save(im, 1)
    print(1)
