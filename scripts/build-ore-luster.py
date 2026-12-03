"""Generate a transparent light layer aligned with the ore texture."""
from pathlib import Path
from PIL import Image, ImageFilter

root = Path(__file__).resolve().parents[1]
rock = Image.open(root / "mena.webp").convert("RGB")
rock.thumbnail((720, 720), Image.Resampling.LANCZOS)
mask = Image.new("L", rock.size)

def ramp(n, lo, hi):
    return min(1., max(0., (n - lo) / (hi - lo)))

def pixels(im):
    return im.get_flattened_data() if hasattr(im, "get_flattened_data") else im.getdata()

mask.putdata([
    round(255 * ramp(b - r, 12, 45) * ramp(b - g, 6, 25) * ramp(b, 23, 80))
    for r, g, b in pixels(rock)
])
# Keep strong light inside the mineral, with a small soft halo in the stone.
core = mask.filter(ImageFilter.MaxFilter(3)).filter(ImageFilter.GaussianBlur(radius=.8))
halo = core.filter(ImageFilter.GaussianBlur(radius=3.0))
layer = Image.new("RGBA", rock.size)
layer.putdata([
    (round(17 + 125 * c / 255), round(89 + 132 * c / 255), round(229 + 26 * c / 255),
     min(244, round(c * .86 + h * .34)))
    for c, h in zip(pixels(core), pixels(halo))
])
layer.save(root / "mena-luz.webp", quality=86, method=6)
