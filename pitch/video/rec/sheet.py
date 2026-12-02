# Контактный лист из сырых кадров записи: python3 sheet.py <имя> t1 t2 ... -> sheet-<имя>.jpg
import json, sys
from PIL import Image, ImageDraw
name = sys.argv[1]; ts = [float(x) for x in sys.argv[2:]]
fr = json.load(open(f'raw/{name}/frames.json')); t0 = fr[0]['t']
cols = 4; w, h = 576, 324; rows = (len(ts) + cols - 1) // cols
S = Image.new('RGB', (cols * w, rows * (h + 22)), (10, 10, 20)); d = ImageDraw.Draw(S)
for i, t in enumerate(ts):
    f = max((x for x in fr if x['t'] - t0 <= t), key=lambda x: x['t'])
    im = Image.open(f"raw/{name}/{f['f']}").resize((w, h)); x, y = i % cols * w, i // cols * (h + 22)
    S.paste(im, (x, y + 22)); d.text((x + 6, y + 4), f'{t:.1f}s', fill=(230, 238, 242))
S.save(f'sheet-{name}.jpg', quality=80)
