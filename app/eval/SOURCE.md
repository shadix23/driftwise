# Источник данных для замера зрения

CoFly-WeedDB: A UAV image dataset for weed detection and species identification.
Авторы: M. Krestenitis, E. K. Raptis, A. Ch. Kapoutsis, K. Ioannidis, E. B. Kosmatopoulos, S. Vrochidis, I. Kompatsiaris (CERTH-ITI, Democritus University of Thrace).
Zenodo: https://zenodo.org/records/6697343, DOI 10.5281/zenodo.6697343, 2022.
Лицензия: Creative Commons Attribution 4.0 (CC BY 4.0), разрешает использование и пересылку с указанием авторства. https://creativecommons.org/licenses/by/4.0/

Что это: 201 RGB-снимок хлопкового поля (Лариса, Греция, DJI Phantom 4 Pro, высота 5 м, камера вертикально вниз), разметка экспертами-агрономами: контуры сорняков трёх видов (Johnson grass, field bindweed, purslane).

Что мы изменили: взяли 28 снимков равномерно по списку размеченных (`scripts/prepare-eval-data.py`), уменьшили до 384 px по ширине (рабочий размер нашего движка), маску классов уменьшили методом ближайшего соседа. Маска: 0 фон, 1-3 виды сорняков (для замера все три сливаются в «сорняк»). `index.json` связывает номер с исходным файлом (ID снимка). Результаты замера: `results.json`.
