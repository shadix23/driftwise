# Контактный лист: python3 sheet.py out.jpg img1.png img2.png ... [--cols 3 --w 480]
import sys
from PIL import Image, ImageDraw
args = sys.argv[1:]; cols, w = 3, 480
if '--cols' in args: i = args.index('--cols'); cols = int(args[i + 1]); del args[i:i + 2]
if '--w' in args: i = args.index('--w'); w = int(args[i + 1]); del args[i:i + 2]
out, files = args[0], args[1:]
ims = [Image.open(f).convert('RGB') for f in files]
h = int(w * ims[0].height / ims[0].width)
rows = (len(ims) + cols - 1) // cols
sheet = Image.new('RGB', (cols * w, rows * h), (20, 20, 20))
d = ImageDraw.Draw(sheet)
for k, (im, f) in enumerate(zip(ims, files)):
    x, y = (k % cols) * w, (k // cols) * h
    sheet.paste(im.resize((w, h)), (x, y)); d.text((x + 6, y + 4), f.split('/')[-1], fill=(255, 255, 0))
sheet.save(out, quality=85)
