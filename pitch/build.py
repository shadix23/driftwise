"""DriftWise pitch (Abai Bol Hackathon 2026, кейс 2 Smart Bloom, онлайн-этап, 10 слайдов, русский).

python3 build.py   -> assets/img/*, DriftWise-pitch.pptx (живой текст, Inter встроен, заметки, появления), pitch.html
node export.mjs    -> DriftWise-pitch.pdf (вектор из pitch.html, ссылки кликабельны), preview/slide-NN.png, preview/contact-sheet.jpg
node shots.mjs     -> свежие кадры прототипа в assets/shots (перед финальной сборкой, после заморозки интерфейса)

Слайд 1920x1080 px (1 px = 0,5 pt). Тема «Графит» (как продукт с 02.12, дашборд в духе Weathry): фон #0E0F12,
карточка #17181C, поднятое #1E2025, текст белый / #A3A6AD / #6E7179. Крупные числа белые тонким весом (Inter Light),
цвет только мелкими метками: зелёный #2BF08A = в цель, коралл #FF6B5B = снос / мимо / риск.
Один шрифт Inter (fonts/InterDW-*.ttf: статичные срезы InterVariable 4.001, OFL, см. fonts/OFL-Inter.txt).
3D-иконки из app/public/icons как акценты на трёх слайдах (2, 6, 9).
Метки [..] оранжевым на слайдах = данные ещё не пришли (см. PENDING ниже), перед сдачей их не должно остаться.
Движок фигур/текста/анимаций взят из fraud-twin/pitch/build.py и упрощён.
"""
import html, os, json
from PIL import Image, ImageDraw
from lxml import etree
from pptx import Presentation
from pptx.util import Emu, Pt
from pptx.dml.color import RGBColor
from pptx.enum.shapes import MSO_SHAPE
from pptx.enum.text import PP_ALIGN, MSO_ANCHOR, MSO_AUTO_SIZE

HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.dirname(HERE)
SHOTS = os.path.join(HERE, "assets", "shots")
IMG = os.path.join(HERE, "assets", "img")
FONTS = os.path.join(HERE, "fonts")
SW, SH = 1920, 1080
EMU = 6350

# ---------------------------------------------------------------- палитра
BG = "0E0F12"
PANEL = "17181C"
RAISED = "1E2025"
INK = "F5F6F7"       # основной текст и крупные числа
INK2 = "A3A6AD"      # второй уровень, подписи
MUTE = "6E7179"      # третий уровень: только от 24 px и только на фоне
LINE = "2A2C32"      # тонкая линия на фоне
FIELD = PANEL
GREEN = "2BF08A"     # в цель
ORANGE = "FF6B5B"    # мимо, снос, риск (имя оставлено, цвет коралловый)
ML = 120             # левое поле

# ---------------------------------------------------------------- цифры (сверять с продом после заморозки 02.12 14:00)
# Источник: hackathon/jury/ui-text-fixes.md, блок «Числа для всех (сетка 72)», сцена по умолчанию, ветер 2,6 м/с.
N = dict(
    field_ha="11,8", hives="8", wind="2,6", lesion_ha="0,87", shift="10",
    full_l="101,0", naive_l="11,5", dw_l="12,6",
    full_cov="100%", naive_cov="83%", dw_cov="94%",
    full_on="10%", naive_on="81%", dw_on="88%",
    full_risk="35", naive_risk="3", dw_risk="2",
    dw_ha="1,26", dw_pts="46", saving="88%",
    cv_ms="30",
)
TEAM = "Shadil Nurmukhammed"   # дополнить именами команды
# hackathon/vision-metrics.md, npm run eval:nn; формулировки из hackathon/jury/R2-pitch-fixes.md
VISION = ["Цветовой метод: по сорнякам IoU 0,00",
          "Своя нейросеть: IoU 0,28 (precision 0,63, recall 0,34), 26 снимков, которых модель не видела"]
VISION_FOOT = "одно хлопковое поле, очаги подтверждает агроном"
VISION_SHORT = "Нейросеть: IoU 0,28 против 0,05 у цветового метода"
VISION_SAY = ("Своя нейросеть-сегментатор сорняков обучена: IoU 0,28 (precision 0,63, recall 0,34) против 0,05 у цветового "
              "метода на 26 снимках, которых модель не видела. Одно хлопковое поле, болезни не проверены, поэтому это "
              "слой-подсказка, очаги подтверждает агроном.")
PENDING = []


def pend(label):
    PENDING.append(label)
    return f"[{label}]"


PPTX_FONT = {300: "Inter DW Light", 400: "Inter DW", 500: "Inter DW Medium", 600: "Inter DW SemiBold",
             700: "Inter DW SemiBold"}
FONT_FILES = {"Inter DW Light": "InterDW-Light.ttf", "Inter DW": "InterDW-Regular.ttf",
              "Inter DW Medium": "InterDW-Medium.ttf", "Inter DW SemiBold": "InterDW-SemiBold.ttf"}


def hexrgb(h):
    return tuple(int(h[i:i + 2], 16) for i in (0, 2, 4))


# ---------------------------------------------------------------- растровые ассеты
A_ = {}


def save(im, key, fmt="JPEG"):
    ext = "jpg" if fmt == "JPEG" else "png"
    rel = f"assets/img/{key}.{ext}"
    if fmt == "JPEG":
        im.convert("RGB").save(os.path.join(HERE, rel), quality=90, optimize=True)
    else:
        im.save(os.path.join(HERE, rel), optimize=True)
    A_[key] = rel


def map_crop(name, fx0=0.0, fy0=0.0, fx1=1.0, fy1=1.0):
    rects = json.load(open(os.path.join(SHOTS, "rects.json")))
    r = rects[name]
    im = Image.open(os.path.join(SHOTS, f"{name}.png"))
    s = im.width / 1440 if name != "m375" else im.width / 390
    x, y, w, h = r["x"] * s, r["y"] * s, r["w"] * s, r["h"] * s
    return im.crop((int(x + w * fx0), int(y + h * fy0), int(x + w * fx1), int(y + h * fy1)))


def cover(im, w, h, fx=0.5, fy=0.5):
    ar, br = im.width / im.height, w / h
    if ar > br:
        nw = int(im.height * br)
        x0 = int((im.width - nw) * fx)
        im = im.crop((x0, 0, x0 + nw, im.height))
    else:
        nh = int(im.width / br)
        y0 = int((im.height - nh) * fy)
        im = im.crop((0, y0, im.width, y0 + nh))
    return im.resize((int(w * 1.5), int(h * 1.5)), Image.LANCZOS)


def rounded(im, r):
    im = im.convert("RGBA")
    m = Image.new("L", (im.width * 2, im.height * 2), 0)
    ImageDraw.Draw(m).rounded_rectangle((0, 0, m.width - 1, m.height - 1), r * 2, fill=255)
    im.putalpha(m.resize(im.size, Image.LANCZOS))
    return im


def build_assets():
    os.makedirs(IMG, exist_ok=True)
    # знак логотипа без тёмной подложки
    src = Image.open(os.path.join(ROOT, "design", "brand", "logo-mark-alpha.png")).convert("RGB")
    px = src.load()
    out = Image.new("RGBA", src.size)
    po = out.load()
    gr = hexrgb(GREEN)
    for yy in range(src.height):
        for xx in range(src.width):
            r, g, b = px[xx, yy]
            a = max(0, min(255, int((g - max(r, b) - 20) * 5)))
            po[xx, yy] = (*gr, a)
    out = out.crop(out.getbbox())
    save(out, "logo", "PNG")
    # титул: фото дрона в сумерках (лендинг), слева затемнение под заголовок
    ph = Image.open(os.path.join(ROOT, "app", "public", "landing", "drone-dusk.webp")).convert("RGB")
    ph = cover(ph, SW, SH, fx=0.62, fy=0.5).resize((SW, SH), Image.LANCZOS)
    sh = Image.new("RGBA", (SW, SH), (0, 0, 0, 0))
    bg = hexrgb(BG)
    for xx in range(SW):
        t = xx / SW
        al = int(255 * max(0.0, min(1.0, 0.94 - 1.25 * max(0.0, t - 0.08)))) if t < 0.86 else 0
        ImageDraw.Draw(sh).line([(xx, 0), (xx, SH)], fill=(*bg, al))
    bot = Image.new("RGBA", (SW, SH), (0, 0, 0, 0))
    for yy in range(SH):
        al = int(150 * max(0.0, (yy / SH - 0.72) / 0.28))
        ImageDraw.Draw(bot).line([(0, yy), (SW, yy)], fill=(*bg, al))
    save(Image.alpha_composite(Image.alpha_composite(ph.convert("RGBA"), sh), bot), "title")
    # фото пасечника (лендинг) на слайд 3, справа
    bk = Image.open(os.path.join(ROOT, "app", "public", "landing", "beekeeper.webp")).convert("RGB")
    save(cover(bk, 620, 1080, fx=0.42), "hives")
    # кадры прода, скруглённые карточки на графитовом фоне
    def card(im, w, h, r=22, fx=0.5, fy=0.5):
        im = rounded(cover(im, w, h, fx, fy), int(r * 1.5))
        out = Image.new("RGBA", im.size, (*hexrgb(BG), 255))
        return Image.alpha_composite(out, im)
    gh = Image.open(os.path.join(SHOTS, "greenhouse.png"))
    k = gh.width / 1440
    save(card(gh.crop((int(96 * k), int(8 * k), int(1432 * k), int(892 * k))), 760, 504), "greenhouse")
    save(card(map_crop("cloud", 0, 0.07, 0.88, 1), 780, 520, r=18), "cloud")
    save(card(map_crop("planmap", 0, 0.07, 0.88, 1), 780, 520, r=18), "plan")
    dr = Image.open(os.path.join(SHOTS, "drawer.png"))
    save(card(dr, 1140, 713, r=20), "app")
    ph = Image.open(os.path.join(SHOTS, "m375.png"))
    ph = ph.crop((0, 0, ph.width, int(384 * ph.width / 390)))   # навигация и hero-карточка целиком
    save(rounded(ph.resize((495, int(495 * ph.height / ph.width)), Image.LANCZOS), 36), "phone", "PNG")
    # 3D-иконки продукта: акценты на трёх слайдах
    for ic in ("hive", "wind", "drone"):
        im = Image.open(os.path.join(ROOT, "app", "public", "icons", f"{ic}.webp")).convert("RGBA")
        save(im, "ic_" + ic, "PNG")


# ---------------------------------------------------------------- модель слайда
def A(delay=0, fx="rise", dur=None):
    return dict(step=0, fx=fx, delay=delay, dur=dur or {"rise": 500, "fade": 400, "wipe": 600}[fx])


class Slide:
    def __init__(self, notes=""):
        self.notes, self.items = notes, []

    def _add(self, kind, d, name, a):
        d["name"], d["a"] = name, a
        self.items.append((kind, d))

    def rect(self, x, y, w, h, fill=None, alpha=1.0, line=None, lalpha=1.0, lw=1.0, r=0, oval=False, shape=None,
             name=None, a=None):
        self._add("rect", dict(x=x, y=y, w=w, h=h, fill=fill, alpha=alpha, line=line, lalpha=lalpha, lw=lw, r=r,
                               oval=oval, shape=shape), name, a)

    def img(self, src, x, y, w, h, name=None, a=None):
        self._add("img", dict(src=src, x=x, y=y, w=w, h=h), name, a)

    def text(self, x, y, w, h, paras, size=34, color=INK, wt=400, align="l", lh=1.25, anchor="t", ls=-0.01,
             name=None, a=None):
        if isinstance(paras, str):
            paras = paras.split("\n")
        norm = [[(p, {})] if isinstance(p, str) else p for p in paras]
        self._add("text", dict(x=x, y=y, w=w, h=h, paras=norm, size=size, color=color, wt=wt, align=align, lh=lh,
                               anchor=anchor, ls=ls), name, a)


SLIDES = []


def new(n, notes):
    s = Slide(notes)
    SLIDES.append(s)
    if n > 1:
        s.text(SW - ML - 200, SH - 66, 200, 34, f"{n:02d}", size=24, color=MUTE, align="r")
        s.text(ML, SH - 66, 600, 34, "DriftWise", size=24, color=MUTE, wt=500)
    return s


def head(s, txt, y=104, size=72, w=1600, a=A(0, "fade")):
    s.text(ML, y, w, size * 1.15 * (txt.count("\n") + 1) + 10, txt, size=size, wt=500, lh=1.12, ls=-0.025, a=a)


def src_line(s, txt, y=SH - 120, w=1500):
    s.text(ML, y, w, 80, txt, size=24, color=INK2, lh=1.3)


# ---------------------------------------------------------------- слайды
def slides():
    # 1. Титул -------------------------------------------------------------------------------------------------
    s = new(1, (
        "Здравствуйте. Мы DriftWise, кейс 2 Smart Bloom. "
        "DriftWise строит для агродрона предписание: препарат ложится на больные растения, а облако не уходит на ульи. "
        "Покажу, при чём тут рост и цветение и что уже работает в прототипе."))
    s.img(A_["title"], 0, 0, SW, SH, a=A(0, "fade", 900))
    s.img(A_["logo"], ML, 112, 56, int(56 * LOGO_AR), a=A(100))
    s.text(ML + 76, 110, 600, 60, "DriftWise", size=44, wt=500, ls=-0.02, lh=1.2, a=A(150))
    s.text(ML, 380, 1200, 280, ["Препарат на очаг.", "Облако мимо ульев."], size=116, wt=400, lh=1.04, ls=-0.035,
           a=A(350))
    s.text(ML, 790, 800, 90, ["Abai Bol Hackathon 2026", "Кейс 2 Smart Bloom"], size=30, color=INK2, lh=1.4, a=A(550))
    s.text(ML, 900, 800, 80, [[("driftwise.vercel.app", {"link": "https://driftwise.vercel.app/app", "color": INK, "wt": 500})],
                              [(TEAM, {"color": INK2})]], size=28, lh=1.4, a=A(650))

    # 2. Кейс и цветение ---------------------------------------------------------------------------------------
    s = new(2, (
        "Кейс Smart Bloom про оптимальные условия для роста и цветения: через состояние растения, рекомендации "
        "или автоматические действия. "
        "Цветение держится на двух вещах: на здоровом листе и на живом опылителе. Лист кормит будущую корзинку, "
        "пчела опыляет, без неё нет завязи. Сплошное опрыскивание бьёт по обоим: лечит всё поле на всякий случай "
        "и сносит облако туда, где пчёлы. По данным FAO и IPBES, 35 процентов мирового объёма урожая зависит "
        "от опылителей. "
        "Поэтому мы лечим лист до цветения, точечно, и не задеваем пчёл. Состояние растения у нас превращается "
        "в диагноз, рекомендация в точки выпуска и окно по погоде, автоматическое действие в задание для дрона. "
        "Справа тот же движок в теплице, шаг пятый: ветер делают вентиляторы, опыляют шмели, на экране климат "
        "и индекс цветения. Для томата держим 21-26 градусов днём и 16-18 ночью."))
    s.text(ML, 104, 1680, 44, [[("Кейс 2 Smart Bloom: ", {"color": INK, "wt": 500}),
                                ("оптимальные условия для роста и цветения", {"color": INK2})]],
           size=30, a=A(0, "fade"))
    s.text(ML, 170, 1680, 150, "Цветение держится на здоровом листе\nи живом опылителе",
           size=62, wt=500, lh=1.12, ls=-0.025, a=A(150))
    s.text(ML, 336, 1680, 50, "Мы лечим лист до цветения и не задеваем пчёл", size=34, color=INK2, a=A(300))
    s.text(ML, 440, 700, 210, "35%", size=200, wt=300, ls=-0.045, lh=1.0, color=INK, a=A(450))
    s.img(A_["ic_hive"], ML + 400, 456, 150, 150, a=A(550, "fade", 700))
    s.text(ML, 660, 760, 90, "мирового объёма урожая\nзависит от опылителей", size=32, color=INK, lh=1.3, a=A(500))
    s.text(ML, 752, 760, 36, "FAO; IPBES 2016", size=24, color=INK2, a=A(500))
    rows = [("состояние растения", "диагноз по снимку"),
            ("рекомендация", "точки выпуска и окно по погоде"),
            ("действие", "задание для агродрона, KML")]
    for k, (l, r) in enumerate(rows):
        y = 832 + k * 50
        s.text(ML, y, 300, 40, l, size=28, color=INK2, a=A(600 + 100 * k))
        s.text(ML + 300, y, 520, 40, r, size=28, color=INK, wt=500, a=A(600 + 100 * k))
    s.img(A_["greenhouse"], 1040, 420, 760, 504, a=A(700, "fade", 700))
    s.rect(1040, 420, 760, 504, line=LINE, lw=2, a=A(700, "fade", 700))
    s.text(1040, 942, 760, 40, "Тот же движок в теплице: шмели, климат, индекс цветения", size=26, color=INK2,
           a=A(800))

    # 3. Боль в Казахстане -------------------------------------------------------------------------------------
    s = new(3, (
        "Казахстан уже в этой истории. У Минсельхоза 46 агродронов на обработку и 57 на мониторинг, "
        "год назад было семь. "
        "И в то же время пасечники Туркестанской области жалуются на гибель пчёл после обработок полей. "
        "Причину официально не установили, но фермеры не всегда предупреждают, а доказать ущерб трудно. "
        "Дрон знает, где болеет. Куда ветер унесёт облако и где стоят ульи, он не учитывает."))
    s.img(A_["hives"], 1300, 0, 620, 1080, a=A(0, "fade", 900))
    s.rect(1300, 0, 240, 1080, name="fadeL3")
    GRAD["fadeL3"] = (BG, 0)
    head(s, "Дронов в полях всё больше.\nПасечники жалуются на обработки", size=60, w=1180)
    s.text(ML, 340, 420, 250, "46", size=240, wt=300, ls=-0.045, lh=1.0, a=A(300))
    s.text(ML + 340, 380, 560, 150, ["агродронов на обработку", "у Минсельхоза РК.", "Год назад было 7"],
           size=34, color=INK, lh=1.35, a=A(350))
    s.text(ML, 610, 1060, 36, "Kapital.kz; ещё 57 дронов на мониторинге", size=24, color=INK2, a=A(350))
    s.rect(ML, 706, 4, 140, fill=ORANGE, a=A(550, "fade"))
    s.text(ML + 36, 696, 1060, 160, [
        "Пасечники Туркестанской области жалуются на гибель пчёл после обработок полей. "
        "Фермеры не всегда предупреждают, доказать ущерб трудно."], size=34, color=INK, lh=1.38, a=A(600))
    s.text(ML + 36, 880, 1060, 36, "Kazpravda, 2026. Причина гибели официально не установлена", size=24,
           color=INK2, a=A(600))

    # 4. Решение: обратная задача ------------------------------------------------------------------------------
    s = new(4, (
        "Наш ответ: обратная задача, пять шагов. Снимок с дрона или своё фото. Зрение выделяет подозрительные участки: "
        "цветовой метод в браузере и наша обученная нейросеть для сорняков. Очаги подтверждает агроном, он же отмечает "
        "ульи и дом. Нейросеть-VLM объясняет, что с растениями. Модель сноса считает, куда ветер унесёт "
        "облако капель. И последний шаг, ради которого всё: точки выпуска с наветренной стороны, чтобы ветер сам донёс "
        "препарат на очаг, окно обработки по прогнозу и запрет по цветущему."))
    head(s, "Обратная задача: откуда выпустить препарат,\nчтобы ветер сам донёс его до очага", size=60)
    steps = [("Снимок", "с дрона или своё фото"),
             ("Зрение", "цвет и нейросеть; очаги подтверждает агроном"),
             ("Диагноз", "VLM объясняет, что с растениями"),
             ("Снос", "куда ветер унесёт облако капель"),
             ("Предписание", "точки выпуска против ветра, окно по погоде, не по цветущему")]
    cw = 336
    s.rect(ML + 14, 409, cw * 4, 2, fill=LINE, a=A(200, "wipe", 900))
    for k, (t, d) in enumerate(steps):
        last = k == 4
        x = ML + k * cw
        dl = 300 + 140 * k
        s.rect(x, 396, 28, 28, fill=GREEN if last else BG, line=None if last else INK2, lw=3, oval=True, a=A(dl, "fade"))
        s.text(x, 460, 300, 40, f"0{k + 1}", size=26, color=GREEN if last else INK2, wt=500, a=A(dl))
        s.text(x, 506, 320, 60, t, size=42, wt=500, color=INK, ls=-0.02, a=A(dl))
        s.text(x, 576, 300, 200, d, size=30, color=INK2, lh=1.32, a=A(dl))
    s.rect(ML, 816, 1680, 1, fill=LINE, a=A(1050, "fade"))
    s.text(ML, 848, 1680, 60, "На выходе задание для агродрона: KML, GeoJSON, CSV и журнал для пасечника",
           size=34, color=INK, a=A(1100, "fade"))

    # 5. Одна цифра --------------------------------------------------------------------------------------------
    s = new(5, (
        f"Одна цифра. Поле подсолнечника {N['field_ha']} гектара в бутонах, у края восемь ульев, ветер {N['wind']} метра "
        f"в секунду с востока. Сплошная обработка: 101 литр раствора, облако накрывает пасеку, "
        f"риск для пчёл {N['full_risk']} баллов. Предписание DriftWise: {N['dw_l']} литра (голосом: двенадцать и шесть "
        f"десятых литра), риск {N['dw_risk']} балла, на очаги попадает {N['dw_on']} препарата вместо {N['full_on']}. "
        "Это расчёт модели на демо-снимке, не полевое измерение. Внешняя опора: в независимых испытаниях точечное "
        "распыление экономило от 43 до 59 процентов гербицида. "
        "Если спросят, не площадь ли это: да, литры экономит точечность. Что даёт ветер, на следующем слайде."))
    head(s, f"Поле {N['field_ha']} га в бутонах, {N['hives']} ульев у края, ветер {N['wind']} м/с", size=56)
    for k, (key, ttl, col, l, risk, on) in enumerate([
            ("cloud", "Сплошная обработка", ORANGE, N["full_l"], N["full_risk"], N["full_on"]),
            ("plan", "Предписание DriftWise", GREEN, N["dw_l"], N["dw_risk"], N["dw_on"])]):
        x = ML + k * 860
        dl = 200 + 300 * k
        s.rect(x, 226, 14, 14, fill=col, oval=True, a=A(dl, "fade"))
        s.text(x + 30, 210, 770, 44, ttl, size=34, wt=500, color=INK, a=A(dl))
        s.img(A_[key], x, 266, 780, 520, a=A(dl, "fade", 700))
        s.rect(x, 266, 780, 520, line=LINE, lw=2, a=A(dl, "fade", 700))
        s.text(x, 806, 460, 140, [[(l, {"size": 104, "wt": 300, "color": INK}), (" л", {"size": 50, "color": INK2})]],
               size=104, lh=1.0, ls=-0.04, a=A(dl + 150))
        s.text(x + 440, 816, 360, 100, [f"риск для пчёл {risk}", f"на очагах {on}"], size=32, color=INK2, lh=1.4,
               a=A(dl + 150))
    src_line(s, f"Расчёт модели на демо-снимке, не полевое измерение: капли мелкие, высота 3 м, обработка "
                f"{N['dw_ha']} га при {N['lesion_ha']} га очагов и сорняков (запас на снос).\nРиск: балл модели 0-100. "
                "Точечное распыление в испытаниях: минус 43-59% гербицида (UAEX 2025, соя)", y=930, w=1680)

    # 6. Новизна: откуда брызгать ------------------------------------------------------------------------------
    s = new(6, (
        "Где новизна. Три способа на одном поле, одна и та же модель сноса. "
        "Сплошная заливает всё, включая пасеку. Точечно над очагом уже экономит литры, но ветер уносит облако "
        f"на {N['shift']} метров, и очаги закрыты только на {N['naive_cov']}. DriftWise выпускает на те же {N['shift']} "
        f"метров против ветра: очаги закрыты на {N['dw_cov']}, риск для пчёл {N['dw_risk']}. "
        "Литры экономит точечность, а куда ляжет облако, решает учёт ветра. "
        "Аналоги, которые мы нашли: See and Spray, Bilberry, DJI Agras, Plantix, xarvio. Они отвечают, где болезнь "
        "или сорняк. Учёта сноса и ульев при выборе точек в них мы не нашли, поиск неполный. "
        "Чем мы лучше карты предписаний DJI: карта отвечает, где обрабатывать, мы добавляем, откуда выпускать "
        "и когда, чтобы не попасть на пчёл."))
    head(s, "Не где болеет, а откуда брызгать", size=68)
    s.img(A_["ic_wind"], SW - ML - 150, 70, 150, 150, a=A(300, "fade", 700))
    s.text(ML, 196, 1680, 44, f"Три способа, одна модель сноса, демо-поле, ветер {N['wind']} м/с", size=30,
           color=INK2, a=A(100, "fade"))
    cols = [("Сплошная", "full"), ("Точечно над очагом", "naive"), ("DriftWise с учётом ветра", "dw")]
    cw, gx = 520, 60
    for k, (ttl, key) in enumerate(cols):
        x = ML + k * (cw + gx)
        y = 270
        dl = 200 + 250 * k
        s.rect(x, y, cw, 290, fill=PANEL, r=14, a=A(dl, "fade"))
        for j in range(3):
            s.rect(x + 22, y + 74 + j * 54, 30, 30, line=INK2, lw=2, a=A(dl, "fade"))
        s.text(x + 14, y + 240, 120, 30, "ульи", size=24, color=INK2, a=A(dl, "fade"))
        s.rect(cw - 140 + x, y + 26, 110, 22, fill=INK2, shape="larrow", a=A(dl, "fade"))
        s.text(cw - 260 + x, y + 20, 110, 32, "ветер", size=24, color=INK2, align="r", a=A(dl, "fade"))
        lx, ly, lw_, lh_ = x + 290, y + 116, 130, 100
        if key == "full":
            s.rect(x, y, cw, 290, fill=ORANGE, alpha=0.18, r=14, a=A(dl + 150, "fade", 700))
        elif key == "naive":
            s.rect(lx - 95, ly - 10, 170, 120, fill=ORANGE, alpha=0.26, oval=True, a=A(dl + 150, "fade", 700))
        else:
            s.rect(lx - 18, ly - 8, 166, 116, fill=GREEN, alpha=0.24, oval=True, a=A(dl + 150, "fade", 700))
        s.rect(lx, ly, lw_, lh_, line=INK, lw=3, oval=True, a=A(dl, "fade"))
        s.text(lx + 10, ly + lh_ + 12, 140, 30, "очаг", size=24, color=INK2, a=A(dl, "fade"))
        if key != "full":
            px_ = lx + lw_ / 2 if key == "naive" else lx + lw_ + 48
            s.rect(px_ - 10, ly + lh_ / 2 - 10, 20, 20, fill=INK, oval=True, a=A(dl + 150, "fade"))
            s.text(px_ - 70 if key == "naive" else px_ - 110, ly - 50 if key == "naive" else ly + lh_ / 2 + 22, 140, 32,
                   "выпуск", size=24, color=INK, align="c" if key == "naive" else "r", a=A(dl + 150, "fade"))
        s.text(x, y + 312, cw, 50, ttl, size=34, wt=500, color=INK, a=A(dl))
        vals = [("раствор", N[key + "_l"] + " л"), ("очаги закрыты", N[key + "_cov"]),
                ("риск для пчёл", N[key + "_risk"])]
        for j, (lbl, v) in enumerate(vals):
            yy = y + 378 + j * 56
            hi = (key == "dw" and j > 0)
            low = (key == "naive" and j == 1) or (key == "full" and j != 1)
            s.text(x, yy, 270, 44, lbl, size=30, color=INK2, a=A(dl + 100))
            if hi or low:
                s.rect(x + 248, yy + 17, 12, 12, fill=GREEN if hi else ORANGE, oval=True, a=A(dl + 100, "fade"))
            s.text(x + 270, yy, 250, 44, v, size=34, wt=500, color=INK, a=A(dl + 100))
    s.text(ML, 852, 1680, 50, [[(f"Ветер уносит облако на {N['shift']} м. ", {"wt": 500}),
                                ("DriftWise выпускает на столько же против ветра.", {"color": INK2})]],
           size=34, color=INK, a=A(1000, "fade"))
    s.text(ML, 916, 1680, 80, "Аналоги (See & Spray, Bilberry, DJI Agras, Plantix, xarvio) отвечают, где болезнь. "
                              "Учёт сноса и ульев в них не нашли, обзор неполный", size=26, color=INK2, lh=1.3,
           a=A(1100, "fade"))

    # 7. Техника -----------------------------------------------------------------------------------------------
    s = new(7, (
        f"Как это устроено. Зрение в два слоя. Цветовой метод работает в браузере, без сервера: индекс зелени ExG, "
        f"порог Оцу, правила по цвету и связные компоненты, около {N['cv_ms']} миллисекунд на снимок. "
        + VISION_SAY + " "
        "Диагноз даёт VLM; на демо-сцене показываем сохранённый ответ, источник всегда подписан. Модель сноса: 2400 "
        "капель с логнормальным спектром, оседание по размеру, профиль ветра, поток от винтов. Она упрощённая, "
        "не AGDISP. Оптимизатор жадно покрывает очаги, не выпускает в буфер ульев, на воду и жильё и не даёт "
        "обрабатывать цветущее. Он выбирает положение точек, высоту и капли задаёт агроном. Физику и оптимизатор "
        "держат 25 автопроверок. Сверху трёхмерный двойник поля. Погода из Open-Meteo, экспорт в KML, GeoJSON и CSV. "
        "Если спросят, это просто пороги по цвету: нет, рядом работает обученная нейросеть, IoU 0,28 против 0,05 на "
        "снимках, которых она не видела. Скромно, одно поле, поэтому слой-подсказка. Модель сноса настоящая? "
        "Упрощённая, но главное показывает верно: мелкая капля и сильный ветер уносят облако дальше."))
    head(s, "Как устроено внутри", size=68)
    blocks = [("Зрение", ["цвет: ExG, Оцу,", f"~{N['cv_ms']} мс в браузере;", "нейросеть U-Net"], VISION_SHORT),
              ("Диагноз VLM", ["сохранённый", "ответ VLM", "на демо-сцене"], "источник подписан"),
              ("Снос", ["2 400 капель,", "логнормальный", "спектр, поток винтов"], "упрощённая, не AGDISP"),
              ("Оптимизатор", ["жадное покрытие,", "запрет: ульи, вода,", "жильё, цветущее"], "25 автопроверок"),
              ("3D-двойник", ["Three.js: поле,", "облако и маршрут", "в одной сцене"], "2D на слабых устройствах")]
    cw = 336
    s.rect(ML + 14, 269, cw * 4, 2, fill=LINE, a=A(150, "wipe", 900))
    for k, (t, lines, foot) in enumerate(blocks):
        x = ML + k * cw
        dl = 250 + 130 * k
        s.rect(x, 256, 28, 28, fill=BG, line=GREEN, lw=3, oval=True, a=A(dl, "fade"))
        s.text(x, 316, 320, 60, t, size=40, wt=500, ls=-0.02, a=A(dl))
        s.text(x, 384, 326, 130, lines, size=30, color=INK2, lh=1.36, a=A(dl))
        s.text(x, 532, 310, 110, foot, size=26, color=INK, lh=1.3, a=A(dl))
    s.rect(ML, 690, 1680, 1, fill=LINE, a=A(950, "fade"))
    s.text(ML, 722, 1680, 50, VISION[0], size=32, color=INK2, a=A(1000, "fade"))
    s.text(ML, 778, 1680, 50, [[("Своя нейросеть: ", {}), ("IoU 0,28", {"wt": 500}),
                                (" (precision 0,63, recall 0,34), 26 снимков, которых модель не видела", {})]],
           size=32, color=INK, a=A(1050, "fade"))
    s.text(ML, 846, 1680, 40, VISION_FOOT[0].upper() + VISION_FOOT[1:] + ". По классу «сорняк» цветовой метод 0,00", size=26, color=INK2, a=A(1100, "fade"))

    # 8. Прототип ----------------------------------------------------------------------------------------------
    s = new(8, (
        "Всё это можно открыть прямо сейчас: driftwise точка vercel точка app. Три демо-поля, подсолнечник, сад и "
        "пшеница, теплица и загрузка своего фото. Ползунок ветра пересчитывает облако и маршрут на глазах. Есть 2D "
        "и 3D, работает на телефоне. Код открыт на GitHub."))
    head(s, "Работает сейчас, на ноутбуке и телефоне", size=60)
    s.img(A_["app"], ML, 240, 1140, 713, a=A(100, "fade", 700))
    s.rect(ML, 240, 1140, 713, line=LINE, lw=2, r=20, a=A(100, "fade", 700))
    s.img(A_["phone"], 1330, 240, 380, int(380 * PHONE_AR), a=A(350))
    s.text(1330, 660, 470, 170, ["Три поля, теплица, своё фото", "Ползунок ветра меняет", "облако и маршрут",
                                 "2D и 3D"], size=30, color=INK2, lh=1.4, a=A(450))
    s.text(1330, 850, 470, 100, [[("driftwise.vercel.app", {"link": "https://driftwise.vercel.app/app"})],
                                 [("github.com/shadix23/driftwise",
                                   {"link": "https://github.com/shadix23/driftwise", "size": 26, "color": INK2,
                                    "wt": 400})]],
           size=36, wt=500, color=INK, lh=1.4, a=A(550))

    # 9. Модель и дальше ---------------------------------------------------------------------------------------
    s = new(9, (
        "Кто платит. Пока это гипотеза: подписка за гектар для хозяйств и операторов агродронов, а журнал обработок "
        "для пасечника бесплатный, через него к нам приходят соседи по полю. Хозяйство экономит препарат и снимает "
        "конфликт с пасечником, оператор получает готовые точки вместо ручной разметки. Государство уже возмещает "
        "25 процентов стоимости агродронов и опрыскивателей. "
        "Дальше: дообучить сегментатор на других полях и культурах, набор болезней с разметкой с воздуха, проверка "
        "сноса в поле по ISO 22866, маршрут в DJI SmartFarm, пилот теплицы с датчиками. "
        "Наша просьба: пилотное поле и оператор агродрона на сезон 2027."))
    head(s, "Ищем пилотное поле и оператора\nагродрона на сезон 2027", size=60)
    s.img(A_["ic_drone"], SW - ML - 170, 70, 170, 170, a=A(300, "fade", 700))
    s.text(ML, 340, 760, 50, "Модель (гипотеза)", size=30, color=INK2, wt=500, a=A(250))
    s.text(ML, 396, 760, 200, ["Подписка за гектар для хозяйств", "и операторов агродронов.",
                               "Журнал обработок для пасечника", "бесплатно: канал роста."],
           size=34, color=INK, lh=1.4, a=A(300))
    s.text(ML, 680, 360, 180, "25%", size=170, wt=300, color=INK, ls=-0.045, lh=1.0, a=A(450))
    s.text(ML + 360, 702, 440, 130, ["стоимости агродронов", "и опрыскивателей", "возмещает МСХ РК"], size=30,
           color=INK2, lh=1.35, a=A(500))
    s.text(ML, 880, 700, 36, "gov.kz, МСХ РК", size=24, color=INK2, a=A(500))
    road = [("Зрение", "болезни: набор с разметкой с воздуха; другие поля для сегментатора"),
            ("Снос", "проверка в поле по ISO 22866"),
            ("Дрон и теплица", "маршрут в DJI SmartFarm; пилот теплицы с датчиками")]
    s.text(1000, 340, 800, 50, "Дальше", size=30, color=INK2, wt=500, a=A(600))
    s.rect(1014, 420, 2, 330, fill=LINE, a=A(650, "wipe"))
    for k, (t, d) in enumerate(road):
        y = 404 + k * 160
        s.rect(1002, y + 4, 26, 26, fill=GREEN if k == 0 else BG, line=None if k == 0 else INK2, lw=3, oval=True,
               a=A(700 + 150 * k, "fade"))
        s.text(1064, y - 6, 740, 50, t, size=40, wt=500, a=A(700 + 150 * k))
        s.text(1064, y + 50, 760, 100, d, size=30, color=INK2, lh=1.32, a=A(700 + 150 * k))

    # 10. Честно о границах модели -----------------------------------------------------------------------------
    s = new(10, (
        "И честно о границах. Демо-снимки сгенерированы, ульи и дом на них размечены вручную. Цветовой метод "
        "сорняки не различает, IoU 0,00. Нейросеть даёт 0,28, но обучена на одном хлопковом поле, болезни на ней "
        "не проверены, поэтому очаги подтверждает агроном. Модель сноса упрощённая и в поле не проверена. Все цифры: "
        "расчёт модели на демо-поле. Оптимизатор выбирает точки, высоту и капли задаёт агроном. Правила "
        "пчелобезопасной обработки взяты из США, нормы Казахстана ещё сверяем. Спасибо, ждём вопросов."))
    head(s, "Честно о границах модели", size=68)
    lims = [("Снимки", "демо-снимки сгенерированы; ульи и дом размечены вручную"),
            ("Зрение", "цветовой метод по сорнякам IoU 0,00; нейросеть IoU 0,28, обучена на одном хлопковом поле, "
                       "болезни не проверены"),
            ("Снос", "упрощённая модель частиц, не AGDISP, в поле не проверена"),
            ("Цифры", "расчёт модели на демо-поле, не полевое измерение"),
            ("Решение", "оптимизатор выбирает точки выпуска; высоту и капли задаёт агроном"),
            ("Нормы", "пчелобезопасные правила из США (вечер, ветер 1,3-4,5 м/с); нормы РК не сверены")]
    y = 236
    for k, (t, d) in enumerate(lims):
        s.rect(ML, y - 20, 1680, 1, fill=LINE, a=A(150 + 90 * k, "fade"))
        s.text(ML, y, 280, 44, t, size=30, color=INK2, wt=500, a=A(150 + 90 * k))
        two = k == 1
        s.text(ML + 280, y, 1400, 84 if two else 44, d, size=30, color=INK, lh=1.3, a=A(150 + 90 * k))
        y += 120 if two else 86
    s.img(A_["logo"], ML, 866, 64, int(64 * LOGO_AR), a=A(800))
    s.text(ML + 96, 852, 1400, 100, "Спасибо. Ждём вопросов", size=72, wt=400, ls=-0.03, lh=1.1, a=A(850))

GRAD = {}
LOGO_AR = 1.0
PHONE_AR = 1.0

# ---------------------------------------------------------------- pptx
NS_P = "http://schemas.openxmlformats.org/presentationml/2006/main"
NS_A = "http://schemas.openxmlformats.org/drawingml/2006/main"
NS_R = "http://schemas.openxmlformats.org/officeDocument/2006/relationships"
TRANSITION = f'<p:transition xmlns:p="{NS_P}" spd="med"><p:fade/></p:transition>'


def E(px):
    return Emu(int(round(px * EMU)))


def clr(hex_, alpha=1.0):
    al = f'<a:alpha val="{int(round(alpha * 100000))}"/>' if alpha < 1 else ""
    return f'<a:srgbClr val="{hex_}">{al}</a:srgbClr>'


def sp_style(a):
    if a["name"] in GRAD:
        c, _ = GRAD[a["name"]]
        fill = (f'<a:gradFill rotWithShape="1"><a:gsLst><a:gs pos="0">{clr(c)}</a:gs><a:gs pos="100000">{clr(c, 0.0)}'
                f'</a:gs></a:gsLst><a:lin ang="0" scaled="0"/></a:gradFill>')
    elif a["fill"]:
        fill = f'<a:solidFill>{clr(a["fill"], a["alpha"])}</a:solidFill>'
    else:
        fill = "<a:noFill/>"
    ln = (f'<a:ln w="{int(a["lw"] * 6350)}"><a:solidFill>{clr(a["line"], a["lalpha"])}</a:solidFill></a:ln>'
          if a["line"] else "<a:ln><a:noFill/></a:ln>")
    return f'<root xmlns:a="{NS_A}">{fill}{ln}<a:effectLst/></root>'


def timing_xml(anims):
    nid = [2]

    def n():
        nid[0] += 1
        return nid[0]

    def tgt(sp):
        return f'<p:tgtEl><p:spTgt spid="{sp}"/></p:tgtEl>'

    def vis(sp):
        return (f'<p:set><p:cBhvr><p:cTn id="{n()}" dur="1" fill="hold"><p:stCondLst><p:cond delay="0"/></p:stCondLst></p:cTn>{tgt(sp)}'
                '<p:attrNameLst><p:attrName>style.visibility</p:attrName></p:attrNameLst></p:cBhvr>'
                '<p:to><p:strVal val="visible"/></p:to></p:set>')

    def eff(sp, filt, dur):
        return f'<p:animEffect transition="in" filter="{filt}"><p:cBhvr><p:cTn id="{n()}" dur="{dur}"/>{tgt(sp)}</p:cBhvr></p:animEffect>'

    def prop(sp, attr, frm, to, dur):
        return (f'<p:anim calcmode="lin" valueType="num"><p:cBhvr additive="base"><p:cTn id="{n()}" dur="{dur}" decel="100000" fill="hold"/>{tgt(sp)}'
                f'<p:attrNameLst><p:attrName>{attr}</p:attrName></p:attrNameLst></p:cBhvr><p:tavLst>'
                f'<p:tav tm="0"><p:val><p:strVal val="{frm}"/></p:val></p:tav>'
                f'<p:tav tm="100000"><p:val><p:strVal val="{to}"/></p:val></p:tav></p:tavLst></p:anim>')

    def effect(sp, kind, a, node):
        fx, d = a["fx"], a["dur"]
        pid = {"fade": (10, 0), "rise": (42, 0), "wipe": (22, 8)}[fx]
        grp = ' grpId="0"' if kind != "pic" else ""
        hd = (f'<p:par><p:cTn id="{n()}" presetID="{pid[0]}" presetClass="entr" presetSubtype="{pid[1]}" fill="hold"{grp} nodeType="{node}">'
              f'<p:stCondLst><p:cond delay="{a["delay"]}"/></p:stCondLst><p:childTnLst>')
        if fx == "fade":
            body = vis(sp) + eff(sp, "fade", d)
        elif fx == "rise":
            body = vis(sp) + eff(sp, "fade", d) + prop(sp, "ppt_x", "#ppt_x", "#ppt_x", d) + prop(sp, "ppt_y", "#ppt_y+.03", "#ppt_y", d)
        else:
            body = vis(sp) + eff(sp, "wipe(left)", d)
        return hd + body + "</p:childTnLst></p:cTn></p:par>"

    effs = sorted(anims, key=lambda e: e[2]["delay"])
    outer, mid = n(), n()
    inner = "".join(effect(sp, kind, a, "afterEffect" if k == 0 else "withEffect") for k, (sp, kind, a) in enumerate(effs))
    cond = '<p:cond delay="indefinite"/><p:cond evt="onBegin" delay="0"><p:tn val="2"/></p:cond>'
    groups = (f'<p:par><p:cTn id="{outer}" fill="hold"><p:stCondLst>{cond}</p:stCondLst><p:childTnLst>'
              f'<p:par><p:cTn id="{mid}" fill="hold"><p:stCondLst><p:cond delay="0"/></p:stCondLst><p:childTnLst>{inner}'
              '</p:childTnLst></p:cTn></p:par></p:childTnLst></p:cTn></p:par>')
    bg_attr = {"shape": ' animBg="1"', "text": ""}
    bld = "".join(f'<p:bldP spid="{sp}" grpId="0"{bg_attr[kind]}/>' for sp, kind, _ in anims if kind != "pic")
    return (f'<p:timing xmlns:p="{NS_P}"><p:tnLst><p:par><p:cTn id="1" dur="indefinite" restart="never" nodeType="tmRoot"><p:childTnLst>'
            f'<p:seq concurrent="1" nextAc="seek"><p:cTn id="2" dur="indefinite" nodeType="mainSeq"><p:childTnLst>{groups}</p:childTnLst></p:cTn>'
            '<p:prevCondLst><p:cond evt="onPrev" delay="0"><p:tgtEl><p:sldTgt/></p:tgtEl></p:cond></p:prevCondLst>'
            '<p:nextCondLst><p:cond evt="onNext" delay="0"><p:tgtEl><p:sldTgt/></p:tgtEl></p:cond></p:nextCondLst></p:seq>'
            f'</p:childTnLst></p:cTn></p:par></p:tnLst>{"<p:bldLst>" + bld + "</p:bldLst>" if bld else ""}</p:timing>')


def build_pptx(path):
    prs = Presentation()
    prs.slide_width, prs.slide_height = E(SW), E(SH)
    prs.core_properties.title = "DriftWise: точечная защита растений без вреда для пчёл"
    blank = prs.slide_layouts[6]
    for sn, sl in enumerate(SLIDES, 1):
        p = prs.slides.add_slide(blank)
        p._element.cSld.insert(0, etree.fromstring(
            f'<p:bg xmlns:p="{NS_P}" xmlns:a="{NS_A}"><p:bgPr><a:solidFill><a:srgbClr val="{BG}"/></a:solidFill>'
            '<a:effectLst/></p:bgPr></p:bg>'))
        anims = []
        for k, (kind, a) in enumerate(sl.items):
            if kind == "rect":
                if a["shape"] == "larrow":
                    t_ = MSO_SHAPE.LEFT_ARROW
                else:
                    t_ = MSO_SHAPE.OVAL if a["oval"] else (MSO_SHAPE.ROUNDED_RECTANGLE if a["r"] else MSO_SHAPE.RECTANGLE)
                sh = p.shapes.add_shape(t_, E(a["x"]), E(a["y"]), E(a["w"]), E(a["h"]))
                if a["shape"] == "larrow":
                    sh.adjustments[0] = 0.36
                    sh.adjustments[1] = 0.8
                elif a["r"] and not a["oval"]:
                    sh.adjustments[0] = min(0.5, a["r"] / min(a["w"], a["h"]))
                spPr = sh._element.spPr
                for ch in list(spPr):
                    if etree.QName(ch).localname in ("solidFill", "gradFill", "noFill", "ln", "effectLst"):
                        spPr.remove(ch)
                for ch in etree.fromstring(sp_style(a)):
                    spPr.append(ch)
                style = sh._element.find(f"{{{NS_P}}}style")
                if style is not None:
                    sh._element.remove(style)
                akind = "shape"
            elif kind == "img":
                sh = p.shapes.add_picture(os.path.join(HERE, a["src"]), E(a["x"]), E(a["y"]), E(a["w"]), E(a["h"]))
                akind = "pic"
            else:
                sh = p.shapes.add_textbox(E(a["x"]), E(a["y"]), E(a["w"]), E(a["h"]))
                tf = sh.text_frame
                tf.word_wrap = True
                tf.auto_size = MSO_AUTO_SIZE.NONE
                tf.margin_left = tf.margin_right = tf.margin_top = tf.margin_bottom = 0
                tf.vertical_anchor = {"t": MSO_ANCHOR.TOP, "m": MSO_ANCHOR.MIDDLE, "b": MSO_ANCHOR.BOTTOM}[a["anchor"]]
                for j, para in enumerate(a["paras"]):
                    pp = tf.paragraphs[0] if j == 0 else tf.add_paragraph()
                    pp.alignment = {"l": PP_ALIGN.LEFT, "c": PP_ALIGN.CENTER, "r": PP_ALIGN.RIGHT}[a["align"]]
                    maxsz = max(o.get("size", a["size"]) for _, o in para)
                    pp.line_spacing = Pt(maxsz / 2 * a["lh"])
                    for txt, o in para:
                        run = pp.add_run()
                        run.text = txt
                        sz = o.get("size", a["size"])
                        f = run.font
                        f.name = PPTX_FONT[o.get("wt", a["wt"])]
                        f.size = Pt(sz / 2)
                        f.bold = False
                        f.color.rgb = RGBColor.from_string(o.get("color", a["color"]))
                        if o.get("link"):
                            run.hyperlink.address = o["link"]
                        rpr = run._r.get_or_add_rPr()
                        if a["ls"]:
                            rpr.set("spc", str(int(round(a["ls"] * sz / 2 * 100))))
                akind = "text"
            sh.name = a["name"] or f"s{sn}-{kind}{k}"
            if a["a"]:
                anims.append((sh.shape_id, akind, a["a"]))
        p._element.append(etree.fromstring(TRANSITION))
        if anims:
            p._element.append(etree.fromstring(timing_xml(anims)))
        if sl.notes:
            p.notes_slide.notes_text_frame.text = sl.notes
    prs.save(path)


def embed_fonts(path):
    import zipfile, shutil
    used = sorted({PPTX_FONT[o.get("wt", a["wt"])] for sl in SLIDES for k, a in sl.items if k == "text"
                   for para in a["paras"] for _, o in para})
    tmp = path + ".tmp"
    with zipfile.ZipFile(path) as zin, zipfile.ZipFile(tmp, "w", zipfile.ZIP_DEFLATED) as zout:
        for it in zin.infolist():
            data = zin.read(it.filename)
            if it.filename == "[Content_Types].xml":
                data = data.replace(b"<Default ", b'<Default Extension="fntdata" ContentType="application/x-fontdata"/><Default ', 1)
            elif it.filename == "ppt/_rels/presentation.xml.rels":
                rels = "".join(f'<Relationship Id="rIdFont{i}" Type="{NS_R}/font" Target="fonts/font{i}.fntdata"/>'
                               for i in range(1, len(used) + 1))
                data = data.replace(b"</Relationships>", rels.encode() + b"</Relationships>")
            elif it.filename == "ppt/presentation.xml":
                root = etree.fromstring(data)
                root.set("embedTrueTypeFonts", "1")
                lst = etree.Element(f"{{{NS_P}}}embeddedFontLst")
                for i, face in enumerate(used, 1):
                    ef = etree.SubElement(lst, f"{{{NS_P}}}embeddedFont")
                    etree.SubElement(ef, f"{{{NS_P}}}font", typeface=face, pitchFamily="2", charset="0")
                    etree.SubElement(ef, f"{{{NS_P}}}regular").set(f"{{{NS_R}}}id", f"rIdFont{i}")
                root.find(f"{{{NS_P}}}notesSz").addnext(lst)
                data = etree.tostring(root, xml_declaration=True, encoding="UTF-8", standalone=True)
            zout.writestr(it, data)
        for i, face in enumerate(used, 1):
            zout.write(os.path.join(FONTS, FONT_FILES[face]), f"ppt/fonts/font{i}.fntdata")
    shutil.move(tmp, path)
    return used


# ---------------------------------------------------------------- html-двойник (PDF и превью)
FONT_CSS = "".join(f"@font-face{{font-family:'ON';src:url(fonts/{f}) format('truetype');font-weight:{w};}}"
                   for w, f in [(300, "InterDW-Light.ttf"), (400, "InterDW-Regular.ttf"), (500, "InterDW-Medium.ttf"),
                                (600, "InterDW-SemiBold.ttf"), (700, "InterDW-SemiBold.ttf")])
CHECK_JS = """<script>
document.fonts.ready.then(()=>{const bad=[];document.querySelectorAll('.t').forEach(d=>{
 const s=d.closest('section').id;const c=d.getBoundingClientRect();let mh=0,mw=0;
 d.querySelectorAll('p').forEach(p=>{const r=p.getBoundingClientRect();mh=Math.max(mh,r.bottom-c.top);
   const g=document.createRange();g.selectNodeContents(p);[...g.getClientRects()].forEach(q=>{mw=Math.max(mw,q.right-c.left)});});
 if(mw>c.width+1||mh>c.height+1)bad.push(s+':'+d.textContent.slice(0,50));});
 document.body.dataset.overflow=bad.join(' | ')||'none';});
</script>"""


def rgba(c, al=1.0):
    r, g, b = hexrgb(c)
    return f"rgba({r},{g},{b},{round(al, 3)})"


def build_html(path):
    out = ["<!doctype html><html lang='ru'><head><meta charset='utf-8'><title>DriftWise pitch</title><style>", FONT_CSS,
           f"@page{{size:{SW}px {SH}px;margin:0}}*{{box-sizing:border-box;margin:0;padding:0}}"
           f"body{{font-family:'ON',-apple-system,'SF Pro Display',Arial,sans-serif;-webkit-font-smoothing:antialiased;background:#{BG}}}"
           f".s{{position:relative;width:{SW}px;height:{SH}px;overflow:hidden;break-after:page;background:#{BG}}}"
           ".a{position:absolute}.t{position:absolute;display:flex;flex-direction:column;white-space:pre-wrap}"
           ".t p{overflow-wrap:normal;font-variant-numeric:lining-nums}a{color:inherit;text-decoration:none}"
           "</style></head><body>"]
    for n, sl in enumerate(SLIDES, 1):
        out.append(f"<section class='s' id='s{n}'>")
        for kind, a in sl.items:
            box = f"left:{a['x']}px;top:{a['y']}px;width:{a['w']}px;height:{a['h']}px;"
            if kind == "rect":
                br = "50%" if a["oval"] else f"{a['r']}px"
                bd = f"border:{a['lw']}px solid {rgba(a['line'], a['lalpha'])};" if a["line"] else ""
                if a["name"] in GRAD:
                    c, _ = GRAD[a["name"]]
                    fill = f"background:linear-gradient(90deg,{rgba(c)},{rgba(c, 0)});"
                else:
                    fill = f"background:{rgba(a['fill'], a['alpha'])};" if a["fill"] else ""
                clip = ""
                if a["shape"] == "larrow":
                    hl = a["h"] * 0.8 / a["w"] * 100
                    clip = (f"clip-path:polygon(0 50%,{hl:.1f}% 0,{hl:.1f}% 32%,100% 32%,100% 68%,{hl:.1f}% 68%,"
                            f"{hl:.1f}% 100%);")
                out.append(f"<div class='a' style='{box}border-radius:{br};{fill}{bd}{clip}'></div>")
            elif kind == "img":
                out.append(f"<img class='a' src='{a['src']}' style='{box}'>")
            else:
                jc = {"t": "flex-start", "m": "center", "b": "flex-end"}[a["anchor"]]
                ta = {"l": "left", "c": "center", "r": "right"}[a["align"]]
                ps = []
                for para in a["paras"]:
                    maxsz = max(o.get("size", a["size"]) for _, o in para)
                    runs = ""
                    for t, o in para:
                        w_ = o.get('wt', a['wt'])
                        fam = f"font-weight:{w_};"
                        sp = (f"<span style='font-size:{o.get('size', a['size'])}px;{fam}"
                              f"letter-spacing:{a['ls']}em;color:#{o.get('color', a['color'])}'>{html.escape(t)}</span>")
                        runs += f"<a href='{o['link']}'>{sp}</a>" if o.get("link") else sp
                    ps.append(f"<p style='font-size:{maxsz}px;line-height:{maxsz * a['lh']:.1f}px;text-align:{ta}'>{runs}</p>")
                out.append(f"<div class='t' style='{box}justify-content:{jc}'>{''.join(ps)}</div>")
        out.append("</section>")
    out.append(CHECK_JS + "</body></html>")
    open(path, "w").write("\n".join(out))


def lint():
    bad = []
    for n, sl in enumerate(SLIDES, 1):
        txt = " ".join(t for k, a in sl.items if k == "text" for para in a["paras"] for t, _ in para) + " " + sl.notes
        for ch in ("—", "–", "·"):
            if ch in txt:
                bad.append(f"slide {n}: {repr(ch)}")
    return bad


if __name__ == "__main__":
    build_assets()
    LOGO_AR = Image.open(os.path.join(HERE, A_["logo"])).height / Image.open(os.path.join(HERE, A_["logo"])).width
    _ph = Image.open(os.path.join(HERE, A_["phone"]))
    PHONE_AR = _ph.height / _ph.width
    slides()
    pptx_path = os.path.join(HERE, "DriftWise-pitch.pptx")
    build_pptx(pptx_path)
    print("embedded fonts:", embed_fonts(pptx_path))
    build_html(os.path.join(HERE, "pitch.html"))
    print("slides:", len(SLIDES), "| lint:", lint() or "ok")
    print("PENDING:", PENDING or "none")
