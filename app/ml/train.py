"""Обучение сегментатора сорняков на CoFly-WeedDB.  python train.py [--epochs 60] [--device mps]
Чекпоинт: ml/runs/best.pt (в git не кладётся). Выбор лучшей эпохи по IoU на val; тест здесь не трогаем."""
import argparse, json, os, random, time
import numpy as np, torch, torch.nn.functional as F
from PIL import Image
from model import Net

HERE = os.path.dirname(os.path.abspath(__file__)); D = os.path.join(HERE, "data")
ap = argparse.ArgumentParser()
ap.add_argument("--epochs", type=int, default=60); ap.add_argument("--bs", type=int, default=12)
ap.add_argument("--crop", type=int, default=256); ap.add_argument("--lr", type=float, default=2e-3)
ap.add_argument("--device", default="mps" if torch.backends.mps.is_available() else "cpu")
ap.add_argument("--seed", type=int, default=0)
a = ap.parse_args()
random.seed(a.seed); np.random.seed(a.seed); torch.manual_seed(a.seed)
split = json.load(open(f"{D}/split.json"))


def load(names):
    X = [np.asarray(Image.open(f"{D}/images/{n}").convert("RGB")) for n in names]
    Y = [(np.asarray(Image.open(f"{D}/masks/{n}")) > 0).astype(np.float32) for n in names]
    return X, Y


Xtr, Ytr = load(split["train"]); Xva, Yva = load(split["val"])


def sample(k):
    x, y = Xtr[k], Ytr[k]
    s = random.uniform(0.7, 1.4)  # масштабная аугментация (высота полёта)
    h, w = x.shape[:2]; c = a.crop; ch = min(h, int(c / s)); cw = min(w, int(c / s))
    i = random.randint(0, h - ch); j = random.randint(0, w - cw)
    xt = torch.from_numpy(x[i:i+ch, j:j+cw]).permute(2, 0, 1).float()[None] / 255
    yt = torch.from_numpy(y[i:i+ch, j:j+cw])[None, None]
    xt = F.interpolate(xt, size=(c, c), mode="bilinear", align_corners=False)[0]
    yt = F.interpolate(yt, size=(c, c), mode="nearest")[0]
    if random.random() < .5: xt, yt = xt.flip(2), yt.flip(2)
    if random.random() < .5: xt, yt = xt.flip(1), yt.flip(1)
    r = random.randint(0, 3); xt, yt = torch.rot90(xt, r, (1, 2)), torch.rot90(yt, r, (1, 2))
    # цвет: яркость, контраст, насыщенность, небольшой сдвиг по каналам
    xt = xt * random.uniform(.75, 1.25) + random.uniform(-.08, .08)
    g = xt.mean(0, keepdim=True); xt = g + (xt - g) * random.uniform(.7, 1.3)
    xt = xt * torch.tensor([random.uniform(.93, 1.07) for _ in range(3)]).view(3, 1, 1)
    return xt.clamp(0, 1), yt


def loss_fn(lg, y):
    bce = F.binary_cross_entropy_with_logits(lg, y, pos_weight=torch.tensor(3., device=lg.device))
    p = torch.sigmoid(lg); inter = (p * y).sum((1, 2, 3)); den = p.sum((1, 2, 3)) + y.sum((1, 2, 3))
    return bce + (1 - (2 * inter + 1) / (den + 1)).mean()


@torch.no_grad()
def evaluate(net, X, Y, thr):
    net.eval(); tp = fp = fn = 0
    for x, y in zip(X, Y):
        xt = torch.from_numpy(x).permute(2, 0, 1).float()[None].to(a.device) / 255
        p = torch.sigmoid(net(xt))[0, 0].cpu().numpy() > thr
        g = y > 0
        tp += (p & g).sum(); fp += (p & ~g).sum(); fn += (~p & g).sum()
    return tp / max(tp + fp + fn, 1)


net = Net().to(a.device)
opt = torch.optim.AdamW(net.parameters(), lr=a.lr, weight_decay=1e-4)
per_epoch = 60  # шагов за эпоху (по bs случайных кропов)
sched = torch.optim.lr_scheduler.OneCycleLR(opt, a.lr, total_steps=a.epochs * per_epoch)
os.makedirs(f"{HERE}/runs", exist_ok=True); best = -1; t0 = time.time(); log = []
for ep in range(a.epochs):
    net.train(); tl = 0
    for _ in range(per_epoch):
        b = [sample(random.randrange(len(Xtr))) for _ in range(a.bs)]
        x = torch.stack([t[0] for t in b]).to(a.device); y = torch.stack([t[1] for t in b]).to(a.device)
        l = loss_fn(net(x), y); opt.zero_grad(); l.backward(); opt.step(); sched.step(); tl += l.item()
    iou = evaluate(net, Xva, Yva, 0.5)
    log.append({"epoch": ep, "loss": tl / per_epoch, "val_iou": float(iou)})
    if iou > best: best = iou; torch.save(net.state_dict(), f"{HERE}/runs/best.pt")
    print(f"ep {ep:3d} loss {tl/per_epoch:.3f} val IoU@0.5 {iou:.3f} best {best:.3f} {time.time()-t0:.0f}s", flush=True)
json.dump(log, open(f"{HERE}/runs/log.json", "w"))
# порог выбираем по val (не по тесту)
net.load_state_dict(torch.load(f"{HERE}/runs/best.pt")); net.eval()
ths = [round(t, 2) for t in np.arange(0.2, 0.96, 0.05)]
sc = {t: float(evaluate(net, Xva, Yva, t)) for t in ths}; bt = max(sc, key=sc.get)
json.dump({"threshold": bt, "val_iou_by_threshold": sc}, open(f"{HERE}/runs/threshold.json", "w"), indent=1)
print("порог по val:", bt, sc[bt])
