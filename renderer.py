"""Generate reduced, permanently marked previews; office conversion only in Docker."""
import sys
import json
import math
import os
import shutil
import tempfile
import subprocess
import warnings
import zipfile
import xml.etree.ElementTree as ET
from pathlib import Path
from PIL import Image, ImageOps, ImageDraw, ImageFont
import fitz

Image.MAX_IMAGE_PIXELS = 30_000_000
warnings.simplefilter("error", Image.DecompressionBombWarning)
directory = Path(sys.argv[1])
reference = sys.argv[2]
settings = json.loads(sys.argv[3]) if len(sys.argv) > 3 else {}
source = directory / "original"
quality = settings.get("quality", "standard")
max_px, jpeg_quality = {"compact": (1000, 62), "standard": (1400, 76), "detail": (1800, 87)}[quality]
opacity = {"soft": 120, "standard": 160, "strong": 205}[settings.get("opacity", "standard")]
custom = settings.get("label", "")[:60]
label = "VIEWLY / " + reference + (" / " + custom if custom else "")
font_paths = ["/usr/share/fonts/truetype/dejavu/DejaVuSans.ttf", "/System/Library/Fonts/Supplemental/Arial.ttf", "/Library/Fonts/Arial.ttf"]

def get_font(size):
    for p in font_paths:
        if Path(p).exists():
            return ImageFont.truetype(p, size)
    # Default font may not cover all scripts; preserve the mandatory identifier.
    return ImageFont.load_default(size=size)

def save(im, number):
    im = ImageOps.exif_transpose(im).convert("RGBA")
    im.thumbnail((max_px, max_px), Image.Resampling.LANCZOS)
    base = Image.new("RGBA", im.size, "white")
    base.alpha_composite(im)
    w, h = base.size
    side = math.ceil(math.hypot(w, h))
    overlay = Image.new("RGBA", (side, side))
    draw = ImageDraw.Draw(overlay)
    size = max(11, min(32, w // 24))
    font = get_font(size)
    actual_label = label if any(Path(p).exists() for p in font_paths) or label.isascii() else "VIEWLY / " + reference
    width = max(size * 12, int(draw.textlength(actual_label, font=font)) + size * 3)
    for y in range(0, side, max(40, size * 4)):
        for x in range(-width, side, width):
            draw.text((x, y), actual_label, font=font, fill=(255,255,255,opacity), stroke_width=1, stroke_fill=(20,15,35,opacity))
    overlay = overlay.rotate(28, resample=Image.Resampling.BICUBIC)
    x, y = (side-w)//2, (side-h)//2
    base.alpha_composite(overlay.crop((x,y,x+w,y+h)))
    stamp = ImageDraw.Draw(base)
    center_font = get_font(max(8,min(size,w//16,h//4)))
    stamp.text((w//2,h//2), "VIEWLY", font=center_font, anchor="mm", fill=(255,255,255,180), stroke_width=1, stroke_fill=(25,20,40,180))
    base.convert("RGB").save(directory / f"{number}.jpg", quality=jpeg_quality, optimize=True)

def pdf(file):
    with fitz.open(file, filetype="pdf") as doc:
        if doc.needs_pass or not 1 <= len(doc) <= 30:
            raise ValueError("Invalid PDF or page limit")
        for i, page in enumerate(doc, 1):
            box = page.rect
            largest = max(box.width, box.height)
            if not math.isfinite(largest) or largest <= 0:
                raise ValueError("Invalid page")
            scale = min(3, max_px / largest)
            pix = page.get_pixmap(matrix=fitz.Matrix(scale, scale), colorspace=fitz.csRGB, alpha=False)
            save(Image.frombytes("RGB", (pix.width, pix.height), pix.samples), i)

def office(extension):
    if os.environ.get("VIEWLY_SANDBOX") != "1":
        raise ValueError("Office requires isolated converter")
    required = "word/document.xml" if extension == ".docx" else "ppt/presentation.xml"
    with zipfile.ZipFile(source) as z:
        entries = z.infolist()
        if len(entries) > 2000 or sum(e.file_size for e in entries) > 100*1024*1024:
            raise ValueError("Office archive limit")
        names = {e.filename for e in entries}
        if required not in names or "[Content_Types].xml" not in names or len(names) != len(entries):
            raise ValueError("Invalid Office package")
        for e in entries:
            n = e.filename.lower()
            if e.flag_bits & 1 or e.file_size > 30*1024*1024 or "vbaproject" in n or "/embeddings/" in n or "/activex/" in n:
                raise ValueError("Unsupported embedded or encrypted content")
            if n.endswith(".rels"):
                if e.file_size > 1024*1024:
                    raise ValueError("Relationship limit")
                raw = z.read(e)
                if b"<!DOCTYPE" in raw.upper() or b"<!ENTITY" in raw.upper():
                    raise ValueError("Unsupported XML")
                for r in ET.fromstring(raw):
                    if r.attrib.get("TargetMode","").lower() == "external":
                        raise ValueError("External relationships not supported")
        types = z.read("[Content_Types].xml").lower()
        if b"macroenabled" in types or b"vba" in types:
            raise ValueError("Macros not supported")
    with tempfile.TemporaryDirectory() as work:
        work = Path(work)
        inp = work / ("document" + extension)
        shutil.copyfile(source, inp)
        profile = (work / "profile").as_uri()
        subprocess.run(["soffice", "-env:UserInstallation="+profile, "--headless", "--nologo", "--nodefault", "--nofirststartwizard", "--convert-to", "pdf", "--outdir", str(work), str(inp)], check=True, timeout=50, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
        pdf(work / "document.pdf")

extension = settings.get("extension", "")
with source.open("rb") as stream:
    signature = stream.read(8)
if extension in (".docx", ".pptx"):
    office(extension)
elif extension == ".pdf" or not extension and signature.startswith(b"%PDF-"):
    if not signature.startswith(b"%PDF-"):
        raise ValueError("Invalid PDF signature")
    pdf(source)
else:
    with Image.open(source) as im:
        expected = {".png":"PNG", ".jpg":"JPEG", ".jpeg":"JPEG", ".webp":"WEBP"}.get(extension)
        if im.format not in ("PNG", "JPEG", "WEBP") or (expected and im.format != expected) or getattr(im, "n_frames", 1) != 1:
            raise ValueError("Unsupported image")
        im.load()
        save(im, 1)
