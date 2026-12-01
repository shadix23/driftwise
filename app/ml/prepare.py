"""Готовит данные из полного zip CoFly-WeedDB (Zenodo 6697343, CC BY 4.0).
  python prepare.py /path/CoFly-WeedDB.zip
Снимки уменьшаются до 384 px по ширине (рабочий размер браузера), маска бинарная: сорняк (классы 1-3) = 255.
Раздел честный и по блокам: соседние кадры дрона перекрываются, поэтому нарезаем номера снимков на блоки по 8,
блоки целиком уходят в train/val/test, по краям val/test-блоков отбрасываем по одному кадру (буфер).
Результат: ml/data/{images,masks}/ID_xxxxx.png и ml/data/split.json"""
import io, json, os, random, sys, zipfile
from PIL import Image

HERE = os.path.dirname(os.path.abspath(__file__))
OUT = os.path.join(HERE, "data")
W, BLOCK, SEED = 384, 8, 7

z = zipfile.ZipFile(sys.argv[1])
names = z.namelist()
labels = {n.split("/")[-1]: n for n in names if "/labels_1d/" in n and n.endswith(".png")}
images = sorted(n for n in names if "/images/" in n and n.endswith(".png") and n.split("/")[-1] in labels)
os.makedirs(f"{OUT}/images", exist_ok=True); os.makedirs(f"{OUT}/masks", exist_ok=True)
ids = []
for n in images:
    base = n.split("/")[-1]
    im = Image.open(io.BytesIO(z.read(n))).convert("RGB")
    lb = Image.open(io.BytesIO(z.read(labels[base]))).convert("L")
    h = round(im.size[1] / im.size[0] * W)
    im.resize((W, h), Image.LANCZOS).save(f"{OUT}/images/{base}")
    lb = lb.resize((W, h), Image.NEAREST).point(lambda v: 255 if v > 0 else 0)
    lb.save(f"{OUT}/masks/{base}")
    ids.append(base)
ids.sort()
blocks = [ids[i:i + BLOCK] for i in range(0, len(ids), BLOCK)]
order = list(range(len(blocks))); random.Random(SEED).shuffle(order)
nv = max(1, round(len(blocks) * 0.15)); nt = max(1, round(len(blocks) * 0.15))
role = {}
for k, b in enumerate(order): role[b] = "test" if k < nt else "val" if k < nt + nv else "train"
split = {"train": [], "val": [], "test": [], "dropped": []}
for bi, b in enumerate(blocks):
    r = role[bi]
    for j, f in enumerate(b):
        edge = (j == 0 and bi > 0 and role[bi - 1] != r) or (j == len(b) - 1 and bi < len(blocks) - 1 and role[bi + 1] != r)
        # буфер: кадр у границы блока val/test убираем; кадр train у границы с val/test тоже
        if edge: split["dropped"].append(f)
        else: split[r].append(f)
json.dump(split, open(f"{OUT}/split.json", "w"), indent=1)
print({k: len(v) for k, v in split.items()})
