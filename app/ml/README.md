# Обученный сегментатор сорняков (app/ml)

U-Net на энкодере MobileNetV3-Large (ImageNet), около 0,94 млн параметров. Данные: CoFly-WeedDB (CC BY 4.0, https://zenodo.org/records/6697343, DOI 10.5281/zenodo.6697343, авторы Krestenitis и др., CERTH-ITI). Класс один: сорняк (метки 1-3 слиты) против остального.

Воспроизведение (Python 3.10+, Mac с MPS или CPU):
```bash
cd app/ml
python3 -m venv .venv && .venv/bin/pip install -r requirements.txt
# python.org-сборка без сертификатов: веса MobileNetV3 положить вручную в ~/.cache/torch/hub/checkpoints/ (curl на download.pytorch.org/models/mobilenet_v3_large-5c1a4163.pth)
curl -L -o CoFly-WeedDB.zip "https://zenodo.org/api/records/6697343/files/CoFly-WeedDB.zip/content"   # 1,2 ГБ
.venv/bin/python prepare.py CoFly-WeedDB.zip     # 201 снимок -> data/ (384 px), блочный разбиение train/val/test
.venv/bin/python train.py --epochs 80            # около 30 минут на MPS, чекпоинт runs/best.pt (не в git)
.venv/bin/python export.py                       # ../public/models/weed-seg.onnx + weed-seg.json
cd .. && npm run eval:nn                         # IoU/precision/recall на тесте (onnxruntime-node)
npm run eval:vision -- --test                    # цветовой метод на том же тесте
```
Разбиение блочное: номера снимков режутся на блоки по 8, блоки целиком уходят в train, val или test, по границам блоков кадры отбрасываются (соседние кадры дрона перекрываются). Порог бинаризации выбран по val, тест не использовался ни для выбора эпохи, ни для порога.
