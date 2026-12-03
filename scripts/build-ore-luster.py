"""Generate the alpha-only lighting mask from the published ore texture."""
from pathlib import Path
from PIL import Image, ImageFilter

root = Path(__file__).resolve().parents[1]
rock = Image.open(root / "mena.webp").convert("RGB")
rock.thumbnail((720, 720), Image.Resampling.LANCZOS)
mask = Image.new("L", rock.size)

def ramp(n, lo, hi):
    return min(1., max(0., (n-lo)/(hi-lo)))

mask.putdata([
    round(255 * ramp(b-r, 18, 55) * ramp(b-g, 10, 30) * ramp(b, 28, 102))
    for r, g, b in rock.getdata()
])
alpha = mask.filter(ImageFilter.GaussianBlur(radius=.75))
layer = Image.new("RGBA", rock.size, "white")
layer.putalpha(alpha)
layer.save(root / "mena-reflejo.webp", lossless=True, method=6)
print("Strongly lit mask:", round(sum(n > 55 for n in alpha.getdata())*100 / (alpha.width * alpha.height), 2), "%")
