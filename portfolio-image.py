from pathlib import Path
import sys
import warnings
from PIL import Image, ImageOps

Image.MAX_IMAGE_PIXELS = 20_000_000
warnings.simplefilter("error", Image.DecompressionBombWarning)
directory = Path(sys.argv[1])
with Image.open(directory / "source") as im:
    if im.format not in ("PNG","JPEG","WEBP") or getattr(im,"n_frames",1) != 1:
        raise ValueError("Unsupported image")
    im.load()
    im = ImageOps.exif_transpose(im).convert("RGBA")
    im.thumbnail((1600,1600), Image.Resampling.LANCZOS)
    base = Image.new("RGBA",im.size,"white")
    base.alpha_composite(im)
    base.convert("RGB").save(directory / "cover.jpg",quality=82,optimize=True)
