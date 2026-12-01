"""preview/slide-NN.png -> preview/contact-sheet.jpg (все слайды на одной картинке)."""
import glob, os
from PIL import Image
HERE = os.path.dirname(os.path.abspath(__file__))
files = sorted(glob.glob(os.path.join(HERE, "preview", "slide-*.png")))
tw, th, gap, cols = 960, 540, 12, 2
rows = (len(files) + cols - 1) // cols
sheet = Image.new("RGB", (cols * tw + (cols + 1) * gap, rows * th + (rows + 1) * gap), (60, 60, 60))
for i, f in enumerate(files):
    im = Image.open(f).convert("RGB").resize((tw, th), Image.LANCZOS)
    sheet.paste(im, (gap + (i % cols) * (tw + gap), gap + (i // cols) * (th + gap)))
sheet.save(os.path.join(HERE, "preview", "contact-sheet.jpg"), quality=80)
print("sheet:", len(files))
