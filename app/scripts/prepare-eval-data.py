"""Забирает 28 снимков CoFly-WeedDB (Zenodo 6697343, CC BY 4.0) без скачивания всего архива (1,2 ГБ):
читает отдельные файлы zip по HTTP Range через curl. Снимки уменьшаются до 384 px по ширине
(рабочий размер движка зрения), маска классов уменьшается ближайшим соседом.
Запуск: python3 scripts/prepare-eval-data.py   (нужен Pillow, curl)"""
import io, os, subprocess, zipfile, json, zlib
from concurrent.futures import ThreadPoolExecutor
from PIL import Image

URL = "https://zenodo.org/api/records/6697343/files/CoFly-WeedDB.zip/content"
SIZE = 1198780322
N = 28
OUT = os.path.join(os.path.dirname(__file__), "..", "eval")


class R(io.RawIOBase):
    def __init__(s): s.p = 0
    def seekable(s): return True
    def readable(s): return True
    def tell(s): return s.p
    def seek(s, o, w=0):
        s.p = o if w == 0 else s.p + o if w == 1 else SIZE + o
        return s.p
    def read(s, k=-1):
        k = SIZE - s.p if k < 0 else min(k, SIZE - s.p)
        if k <= 0: return b""
        for _ in range(6):
            d = subprocess.run(["curl", "-sL", "--retry", "3", "-m", "200", "-r", f"{s.p}-{s.p+k-1}", URL], capture_output=True).stdout
            if len(d) == k: break
        s.p += len(d); return d
    def readinto(s, b):
        d = s.read(len(b)); n = len(d); b[:n] = d; return n


z = zipfile.ZipFile(io.BufferedReader(R(), buffer_size=1 << 16))  # читаем только оглавление
info = {i.filename: i for i in z.infolist()}
names = list(info)
labels = {n.split("/")[-1]: n for n in names if "/labels_1d/" in n and n.endswith(".png")}
images = sorted(n for n in names if "/images/" in n and n.endswith(".png") and n.split("/")[-1] in labels)
step = len(images) / N
pick = [images[int(i * step)] for i in range(N)]


def fetch(name):
    """один файл архива одним Range-запросом (локальный заголовок + данные), параллельно с другими"""
    zi = info[name]
    span = 30 + 600 + zi.compress_size
    for _ in range(8):
        d = subprocess.run(["curl", "-sL", "-m", "250", "-r", f"{zi.header_offset}-{zi.header_offset+span-1}", URL], capture_output=True).stdout
        if len(d) >= min(span, SIZE - zi.header_offset): break
    nl, el = int.from_bytes(d[26:28], "little"), int.from_bytes(d[28:30], "little")
    body = d[30 + nl + el: 30 + nl + el + zi.compress_size]
    return body if zi.compress_type == 0 else zlib.decompress(body, -15)


def work(i_n):
    i, n = i_n
    base = n.split("/")[-1]
    im = Image.open(io.BytesIO(fetch(n))).convert("RGB")
    lb = Image.open(io.BytesIO(fetch(labels[base]))).convert("L")
    h = round(im.size[1] / im.size[0] * 384)
    id_ = f"{i+1:02d}"
    im.resize((384, h), Image.LANCZOS).save(f"{OUT}/images/{id_}.png")
    lb.resize((384, h), Image.NEAREST).save(f"{OUT}/masks/{id_}.png")
    print(id_, base[:8], im.size, flush=True)
    return {"id": id_, "source": base[:8]}


os.makedirs(f"{OUT}/images", exist_ok=True); os.makedirs(f"{OUT}/masks", exist_ok=True)
with ThreadPoolExecutor(10) as ex:
    meta = sorted(ex.map(work, enumerate(pick)), key=lambda m: m["id"])
json.dump(meta, open(f"{OUT}/index.json", "w"), indent=1)
