"""Экспорт в ONNX: вход image [1,3,H,W] RGB 0..1 (H, W любые, кратные 1), выход logits [1,1,H,W].
  python export.py   ->  ../public/models/weed-seg.onnx и weed-seg.json (порог, метаданные)"""
import json, os, torch, numpy as np
from model import Net

HERE = os.path.dirname(os.path.abspath(__file__))
OUT = os.path.join(HERE, "..", "public", "models"); os.makedirs(OUT, exist_ok=True)
net = Net(pretrained=False); net.load_state_dict(torch.load(f"{HERE}/runs/best.pt", map_location="cpu")); net.eval()
dummy = torch.rand(1, 3, 288, 384)
p = f"{OUT}/weed-seg.onnx"
torch.onnx.export(net, dummy, p, input_names=["image"], output_names=["logits"], opset_version=17, dynamo=False,
                  dynamic_axes={"image": {2: "h", 3: "w"}, "logits": {2: "h", 3: "w"}})
th = json.load(open(f"{HERE}/runs/threshold.json"))["threshold"]
json.dump({"input": "image NCHW float32 RGB 0..1", "output": "logits NCHW, sigmoid(x) > threshold = weed",
           "threshold": th, "trainWidth": 384,
           "source": "CoFly-WeedDB, CC BY 4.0, https://zenodo.org/records/6697343"}, open(f"{OUT}/weed-seg.json", "w"), indent=1)
import onnxruntime as ort
s = ort.InferenceSession(p); x = np.random.rand(1, 3, 288, 384).astype(np.float32)
d = np.abs(s.run(None, {"image": x})[0] - net(torch.from_numpy(x)).detach().numpy()).max()
print("size MB", os.path.getsize(p) / 1e6, "max diff torch/onnx", d, "threshold", th)
