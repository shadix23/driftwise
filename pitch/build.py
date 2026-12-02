"""DriftWise pitch (10 слайдов, русский, чисто о продукте; связь с кейсом и источники только в заметках).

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
# hackathon/vision-metrics.md, npm run eval:nn; формулировки из hackathon/jury/R2-pitch-fixes.md
VISION = ["Цветовой метод: по сорнякам IoU 0,00",
          "Своя нейросеть: IoU 0,28 (precision 0,63, recall 0,34), 26 снимков, которых модель не видела"]
VISION_FOOT = "одно хлопковое поле, очаги подтверждает агроном"
VISION_SHORT = "Нейросеть: IoU 0,28 против 0,05 у цветового метода"
VISION_SAY = ("Своя нейросеть-сегментатор сорняков обучена: IoU 0,28 (precision 0,63, recall 0,34) против 0,05 у цветового "
              "метода на 26 снимках, которых модель не видела. Одно хлопковое поле, болезни не проверены, поэтому это "
              "слой-подсказка, очаги подтверждает агроном.")
PENDING = []

# research/03-finance.md (02.12): цена и экономия - допущения, рынок по МСХ 2025. 88% модели не выдавать за экономию.
FIN = dict(
    head="Бизнес-модель",
    big=[("1 000", {}), (" тг", {"size": 96, "color": INK2})],
    big_cap="за гектар в сезон",
    lines=[[("Платит оператор агродрона или хозяйство", {})],
           [("Экономия на препарате 3 900-5 590 тг/га: ", {}), ("окупается в 4-5 раз", {"color": GREEN})],
           [("Масличные РК: 3,9 млн га, рынок 3,9 млрд тг в сезон", {})]],
    notes_money='Кто платит: оператор агродрона или хозяйство, подписка за обработанный гектар, 1 000 тенге за гектар в сезон при любом числе заданий. Это наше допущение; ориентир: FarmQA берёт около 0,85 доллара за акр в год, это примерно 990 тенге за гектар. Журнал обработок для пасечника бесплатный, через него приходят соседи по полю. Экономия клиента: препарат около 6 500 тенге на гектар за обработку, две обработки в сезон, экономия 30-43 процента (43 процента в независимых испытаниях UAEX 2025 на сое, 30 процентов наш консервативный дисконт). Это 3 900-5 590 тенге на гектар, подписка окупается в 4-5 раз. 88 процентов из демо-модели как экономию не называем, это верхняя граница расчёта на демо-поле. Теплица: подписка на хозяйство, цену назовём после разговора с хозяйствами (пробел).',
    notes_market='Рынок: масличные культуры РК 3,9 миллиона гектаров (МСХ, 2025), TAM 3,9 миллиарда тенге в сезон, около 8,3 миллиона долларов по курсу 470. SAM при допущении 5 процентов площадей под дронами: 195 тысяч гектаров, 195 миллионов тенге. SOM на первые 1-2 года: 5 операторов по 4 000 гектаров, 20 тысяч гектаров, 20 миллионов тенге. Безубыточность около 7 350 гектаров в сезон, примерно 2 оператора (постоянные расходы 7,2 миллиона тенге в год, допущение). Государство возмещает 25 процентов стоимости агродронов и опрыскивателей (gov.kz, МСХ РК). Пробелы: цена услуги дрона за гектар в РК не подтверждена, доля площадей под дронами неизвестна, норма и оптовая цена препарата не проверены, данные об экономии из США. План: пилот 2027, потом 5 операторов, потом сады (около 29 тысяч гектаров яблонь) и теплицы (около 1 400 гектаров).',
)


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
    save(card(map_crop("cloud", 0, 0.07, 0.88, 1), 820, 546, r=24), "cloud")
    save(card(map_crop("planmap", 0, 0.07, 0.88, 1), 820, 546, r=24), "plan")
    p3 = Image.open(os.path.join(SHOTS, "plan3d.png")).crop((1220, 1000, 2700, 1565))   # 3D-карта поля из прода
    save(card(p3, 1680, 641, r=22), "plan3d")
    p3h = Image.open(os.path.join(SHOTS, "plan3d.png")).crop((1250, 1000, 2670, 1565))   # половина слайда 7
    save(card(p3h, 800, 320, r=22), "plan3d_half")
    g4 = Image.open(os.path.join(SHOTS, "gh4.png"))   # теплица, шаг 4: shots3.mjs
    g4 = g4.crop((int(g4.width * 1160 / 2880), int(g4.height * 162 / 1800), int(g4.width * 2820 / 2880),
                  int(g4.height * 812 / 1800)))
    save(card(g4, 800, 320, r=22), "gh4")
    ph = Image.open(os.path.join(SHOTS, "m375.png"))
    ph = ph.crop((0, 0, ph.width, int(384 * ph.width / 390)))   # навигация и hero-карточка целиком
    save(rounded(ph.resize((495, int(495 * ph.height / ph.width)), Image.LANCZOS), 36), "phone", "PNG")
    # фото лендинга на половину слайда (2, 3) и фон финала (10)
    bk = Image.open(os.path.join(ROOT, "app", "public", "landing", "beekeeper.webp")).convert("RGB")
    save(cover(bk, 960, 1080, fx=0.42), "bk_half")
    ae = Image.open(os.path.join(ROOT, "app", "public", "landing", "aerial-plan.webp")).convert("RGB")
    save(cover(ae, 960, 1080, fx=0.22), "aerial")
    hc = Image.open(os.path.join(ROOT, "app", "public", "landing", "hero-cloud.jpg")).convert("RGB")
    hc = cover(hc, SW, SH).resize((SW, SH), Image.LANCZOS).convert("RGBA")
    ov = Image.new("RGBA", (SW, SH), (0, 0, 0, 0))
    for xx in range(SW):
        al = int(255 * max(0.35, min(0.9, 0.9 - 0.7 * xx / SW)))
        ImageDraw.Draw(ov).line([(xx, 0), (xx, SH)], fill=(*hexrgb(BG), al))
    save(Image.alpha_composite(hc, ov), "end")
    # цепочка шагов (4) и слой нейросети (7): кадры прода, shots2.mjs
    def mapc(name):
        return Image.open(os.path.join(SHOTS, f"{name}.png")).crop((1150, 1700, 2760, 2760))
    save(card(mapc("raw"), 390, 520, r=24, fx=0.4), "st_raw")
    save(card(mapc("lesions"), 390, 520, r=24, fx=0.4), "st_les")
    save(card(map_crop("cloud", 0, 0.07, 0.88, 1), 390, 520, r=24, fx=0.35), "st_cloud")
    save(card(map_crop("planmap", 0, 0.07, 0.88, 1), 390, 520, r=24, fx=0.4), "st_plan")
    save(card(mapc("nn"), 800, 560, r=24), "nn")
    PH = os.path.join(ROOT, "design", "photos")   # иллюстрации Codex (сгенерированы)
    save(cover(Image.open(os.path.join(PH, "bee-bud.png")).convert("RGB"), 920, 1080, fx=0.45), "bee")
    save(cover(Image.open(os.path.join(PH, "iso-drift.png")).convert("RGB"), 1060, 1080, fx=0.55), "iso")
    st = cover(Image.open(os.path.join(PH, "steppe-fields.png")).convert("RGB"), SW, SH).resize((SW, SH), Image.LANCZOS)
    save(Image.alpha_composite(st.convert("RGBA"), Image.new("RGBA", (SW, SH), (*hexrgb(BG), 196))), "steppe")
    # 3D-иконки продукта: акценты на трёх слайдах
    for ic in ("hive", "wind", "drone", "droplet", "sprout", "greenhouse"):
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
    return s


def head(s, txt, y=104, size=72, w=1600, a=A(0, "fade")):
    s.text(ML, y, w, size * 1.15 * (txt.count("\n") + 1) + 10, txt, size=size, wt=500, lh=1.12, ls=-0.025, a=a)


def src_line(s, txt, y=SH - 120, w=1500):
    s.text(ML, y, w, 80, txt, size=24, color=INK2, lh=1.3)


# ---------------------------------------------------------------- слайды
NOTES10 = (
        "Наша просьба: пилотное поле и оператор агродрона на сезон 2027. "
        "Дальше: дообучить сегментатор на других полях и культурах, набор болезней с разметкой с воздуха, проверка "
        "сноса в поле по ISO 22866, маршрут в DJI SmartFarm, пилот теплицы с датчиками. "
        "Для вопросов, честно о границах: демо-снимки сгенерированы, ульи и дом размечены вручную. Цветовой метод "
        "сорняки не различает, IoU 0,00. Нейросеть даёт 0,28, но обучена на одном хлопковом поле, болезни на ней "
        "не проверены, поэтому очаги подтверждает агроном. Модель сноса упрощённая, не AGDISP, в поле не проверена. "
        "Все цифры: расчёт модели на демо-поле. Оптимизатор выбирает точки, высоту и капли задаёт агроном. Правила "
        "пчелобезопасной обработки взяты из США (вечер, ветер 1,3-4,5 м/с), нормы Казахстана ещё сверяем. "
        "Спасибо, ждём вопросов.")


def slides():
    # 1. Титул -------------------------------------------------------------------------------------------------
    s = new(1, (
        "Здравствуйте. Мы DriftWise (для защиты: кейс 2 Smart Bloom, оптимальные условия для роста и цветения). "
        "DriftWise строит для агродрона предписание: препарат ложится на больные растения, а облако не уходит на ульи. "
        "Покажу, при чём тут цветение и что уже работает."))
    s.img(A_["title"], 0, 0, SW, SH, a=A(0, "fade", 900))
    s.img(A_["logo"], ML, 112, 56, int(56 * LOGO_AR), a=A(100))
    s.text(ML + 76, 110, 600, 60, "DriftWise", size=44, wt=500, ls=-0.02, lh=1.2, a=A(150))
    s.text(ML, 380, 1200, 280, ["Препарат на очаг.", "Облако мимо ульев."], size=116, wt=400, lh=1.04, ls=-0.035,
           a=A(350))
    s.text(ML, 820, 800, 50, [[("driftwise.vercel.app", {"link": "https://driftwise.vercel.app/app", "color": INK,
                                                         "wt": 500})]], size=32, a=A(600))

    # 2. Цветение ----------------------------------------------------------------------------------------------
    s = new(2, (
        "Связь с кейсом Smart Bloom: оптимальные условия для роста и цветения через состояние растения, рекомендации "
        "или автоматические действия. "
        "Цветение держится на двух вещах: на здоровом листе и на живом опылителе. Лист кормит будущую корзинку, "
        "пчела опыляет, без неё нет завязи. Сплошное опрыскивание бьёт по обоим: лечит всё поле на всякий случай "
        "и сносит облако туда, где пчёлы. 35 процентов мирового объёма урожая зависит от опылителей. "
        "Поэтому мы лечим лист до цветения, точечно, и сохраняем опылителей. Состояние растения у нас превращается "
        "в диагноз, рекомендация в точки выпуска и окно по погоде, автоматическое действие в задание для дрона. "
        "Тот же движок работает в теплице: ветер делают вентиляторы, опыляют шмели, на экране климат и индекс "
        "цветения. Источник цифры: FAO; IPBES 2016."))
    s.img(A_["bee"], 1000, 0, 920, 1080, a=A(0, "fade", 900))
    s.rect(1000, 0, 320, 1080, name="fadeL2")
    GRAD["fadeL2"] = (BG, 0)
    head(s, "Цветение держится\nна здоровом листе\nи живом опылителе", size=60, w=900)
    s.text(ML, 390, 900, 300, "35%", size=300, wt=300, ls=-0.05, lh=1.0, a=A(300))
    s.text(ML, 710, 900, 120, "мирового урожая зависит\nот опылителей", size=40, color=INK, lh=1.25, a=A(450))
    s.text(ML, 880, 900, 50, "Лечим лист до цветения и сохраняем пчёл", size=34, color=INK2, a=A(650))


    # 3. Боль в Казахстане -------------------------------------------------------------------------------------
    s = new(3, (
        "Казахстан уже в этой истории. У Минсельхоза 46 агродронов на обработку и 57 на мониторинг, "
        "год назад было семь (Kapital.kz). "
        "И в то же время пасечники Туркестанской области жалуются на гибель пчёл после обработок полей "
        "(Kazpravda, 2026). Причину официально не установили, но фермеры не всегда предупреждают, а доказать ущерб "
        "трудно. Дрон знает, где болеет. Куда ветер унесёт облако и где стоят ульи, он не учитывает."))
    s.img(A_["bk_half"], 960, 0, 960, 1080, a=A(0, "fade", 900))
    s.rect(960, 0, 300, 1080, name="fadeL3")
    GRAD["fadeL3"] = (BG, 0)
    head(s, "Дронов в полях\nвсё больше.\nПасечники жалуются\nна обработки", size=60, w=900)
    s.text(ML, 450, 520, 280, "46", size=280, wt=300, ls=-0.05, lh=1.0, a=A(300))
    s.text(ML, 770, 860, 130, ["агродронов на обработку", "у Минсельхоза РК. Год назад 7"],
           size=40, color=INK, lh=1.3, a=A(450))


    # 4. Решение -----------------------------------------------------------------------------------------------
    s = new(4, (
        "Наш ответ: обратная задача. Снимок с дрона или своё фото. Зрение выделяет подозрительные участки: "
        "цветовой метод в браузере и наша обученная нейросеть для сорняков; очаги подтверждает агроном, он же "
        "отмечает ульи и дом. VLM объясняет, что с растениями. Модель сноса считает, куда ветер унесёт облако капель. "
        "И последний шаг, ради которого всё: точки выпуска с наветренной стороны, чтобы ветер сам донёс препарат "
        "на очаг, окно обработки по прогнозу и запрет по цветущему. На выходе задание для агродрона: KML, GeoJSON, "
        "CSV и журнал для пасечника."))
    head(s, "Считаем, откуда выпустить препарат,\nчтобы ветер сам донёс его до очага", size=56)
    cw, gx, cy, ch = 390, 40, 270, 520
    for k, (key, w, ic) in enumerate([("st_raw", "Снимок", "sprout"), ("st_les", "Диагноз", "droplet"),
                                      ("st_cloud", "Снос", "wind"), ("st_plan", "Точки выпуска", "drone")]):
        x = ML + k * (cw + gx)
        dl = 200 + 220 * k
        s.img(A_[key], x, cy, cw, ch, a=A(dl, "fade", 700))
        s.rect(x, cy, cw, ch, line=GREEN if k == 3 else LINE, lw=2, r=24, a=A(dl, "fade", 700))
        s.img(A_["ic_" + ic], x + cw - 104, cy + ch - 70, 120, 120, a=A(dl + 150, "fade"))
        s.text(x, cy + ch + 40, cw - 110, 50, w, size=40, wt=500, color=GREEN if k == 3 else INK, a=A(dl + 100))
        if k:
            s.text(x - gx, cy + ch / 2 - 25, gx, 50, "→", size=34, color=MUTE, align="c", a=A(dl, "fade"))
    s.text(ML, 924, 1680, 56, [[("Состояние растения", {}), ("  →  ", {"color": MUTE}), ("рекомендация", {}),
                               ("  →  ", {"color": MUTE}), ("действие дрона", {"color": GREEN}),
                               (":  задание в KML", {"color": INK2})]],
           size=36, wt=500, a=A(1100))


    # 5. Одна цифра --------------------------------------------------------------------------------------------
    s = new(5, (
        f"Одна цифра. Поле подсолнечника {N['field_ha']} гектара в бутонах, у края восемь ульев, ветер {N['wind']} метра "
        f"в секунду с востока. Сплошная обработка: 101 литр раствора, облако накрывает пасеку, "
        f"риск для пчёл {N['full_risk']} баллов. Предписание DriftWise: двенадцать и шесть десятых литра, риск "
        f"{N['dw_risk']} балла, очаги закрыты на {N['dw_cov']}. "
        f"Это расчёт модели на демо-снимке, не полевое измерение: капли мелкие, высота 3 метра, обработка {N['dw_ha']} га "
        f"при {N['lesion_ha']} га очагов и сорняков, запас на снос. Риск: балл модели от 0 до 100. "
        "Внешняя опора: в независимых испытаниях точечное распыление экономило от 43 до 59 процентов гербицида "
        "(UAEX 2025, соя). Если спросят, не площадь ли это: да, литры экономит точечность. Что даёт ветер, дальше."))
    head(s, f"Подсолнечник {N['field_ha']} га, ульи у края, ветер {N['wind']} м/с", size=56)
    mx = 101.0
    for k, (key, ttl, col, l) in enumerate([
            ("cloud", "Сплошная обработка", ORANGE, N["full_l"]),
            ("plan", "DriftWise", GREEN, N["dw_l"])]):
        x = ML + k * 860
        dl = 200 + 300 * k
        s.rect(x, 226, 14, 14, fill=col, oval=True, a=A(dl, "fade"))
        s.text(x + 30, 210, 770, 44, ttl, size=34, wt=500, color=INK, a=A(dl))
        s.img(A_[key], x, 276, 820, 546, a=A(dl, "fade", 700))
        s.rect(x, 276, 820, 546, line=LINE, lw=2, r=24, a=A(dl, "fade", 700))
        s.rect(x, 852, 820, 2, fill=LINE, a=A(dl + 100, "fade"))
        bw = max(8, 820 * float(l.replace(",", ".")) / mx)
        s.rect(x, 849, bw, 8, fill=col, a=A(dl + 200, "wipe", 900))
        s.text(x, 876, 700, 120, [[(l, {"size": 96, "wt": 300, "color": INK}), (" л", {"size": 46, "color": INK2})]],
               size=96, lh=1.0, ls=-0.04, a=A(dl + 300))


    # 6. Новизна: учёт ветра -----------------------------------------------------------------------------------
    s = new(6, (
        "Где новизна. Три способа на одном поле, одна и та же модель сноса. "
        f"На слайде одна величина, как в приложении: доля очагов, получивших дозу. Сплошная закрывает все очаги, "
        f"{N['full_cov']}, но заливает и пасеку. Без учёта ветра, точечно над очагом, уже экономит литры, но ветер "
        f"уносит облако на {N['shift']} метров: очаги закрыты на {N['naive_cov']}. DriftWise выпускает на те же "
        f"{N['shift']} метров против ветра: очаги закрыты на {N['dw_cov']}, риск для пчёл {N['dw_risk']}. "
        f"(Справочно, другая величина, вслух не называть: доля препарата на очагах {N['full_on']}, {N['naive_on']} и "
        f"{N['dw_on']}.) "
        "Литры экономит точечность, а куда ляжет облако, решает учёт ветра. "
        "Аналоги, которые мы нашли: See and Spray, Bilberry, DJI Agras, Plantix, xarvio. Они отвечают, где болезнь "
        "или сорняк. Учёта сноса и ульев при выборе точек в них мы не нашли, поиск неполный. "
        "Карта предписаний DJI отвечает, где обрабатывать; мы добавляем, откуда выпускать и когда."))
    head(s, f"Ветер уносит облако на {N['shift']} м.\nМы выпускаем на {N['shift']} м против ветра", size=56)
    s.text(ML, 262, 1680, 44, "Очаги закрыты", size=30, color=INK2, a=A(100, "fade"))
    cols = [("Сплошная", "full"), ("Без учёта ветра", "naive"), ("DriftWise", "dw")]
    cw, gx, ph = 520, 60, 440
    for k, (ttl, key) in enumerate(cols):
        x = ML + k * (cw + gx)
        y = 330
        dl = 200 + 250 * k
        s.rect(x, y, cw, ph, fill=PANEL, r=24, a=A(dl, "fade"))
        for j in range(4):
            s.rect(x + 26, y + 96 + j * 72, 36, 36, line=INK2, lw=2, r=6, a=A(dl, "fade"))
        s.text(x + 18, y + ph - 46, 120, 30, "ульи", size=24, color=INK2, a=A(dl, "fade"))
        s.rect(cw - 196 + x, y + 34, 160, 26, fill=INK2, shape="larrow", a=A(dl + 100, "wipe", 1200))
        s.text(cw - 330 + x, y + 30, 120, 32, "ветер", size=24, color=INK2, align="r", a=A(dl, "fade"))
        lx, ly, lw_, lh_ = x + 270, y + 170, 170, 130
        if key == "full":
            s.rect(x, y, cw, ph, fill=ORANGE, alpha=0.18, r=24, a=A(dl + 150, "fade", 700))
        elif key == "naive":
            s.rect(lx - 130, ly - 14, 220, 158, fill=ORANGE, alpha=0.26, oval=True, a=A(dl + 150, "fade", 700))
        else:
            s.rect(lx - 22, ly - 10, 214, 150, fill=GREEN, alpha=0.24, oval=True, a=A(dl + 150, "fade", 700))
        s.rect(lx, ly, lw_, lh_, line=INK, lw=3, oval=True, a=A(dl, "fade"))
        s.text(lx + 30, ly + lh_ + 16, 140, 30, "очаг", size=24, color=INK2, a=A(dl, "fade"))
        if key != "full":
            px_ = lx + lw_ / 2 if key == "naive" else lx + lw_ + 56
            s.rect(px_ - 12, ly + lh_ / 2 - 12, 24, 24, fill=INK, oval=True, a=A(dl + 150, "fade"))
            s.text(px_ - 70 if key == "naive" else px_ - 120, ly - 56 if key == "naive" else ly + lh_ / 2 + 26, 140, 32,
                   "выпуск", size=24, color=INK, align="c" if key == "naive" else "r", a=A(dl + 150, "fade"))
        s.rect(x, y + ph + 40, 14, 14, fill=GREEN if key == "dw" else ORANGE, oval=True, a=A(dl + 100, "fade"))
        s.text(x + 30, y + ph + 24, cw - 30, 50, ttl, size=34, wt=500, color=INK, a=A(dl + 100))
        s.text(x, y + ph + 84, cw, 120, N[key + "_cov"], size=104, wt=300, ls=-0.04, lh=1.0, a=A(dl + 150))


    # 7. Прототип и техника ------------------------------------------------------------------------------------
    s = new(7, (
        "Всё это можно открыть прямо сейчас: driftwise точка vercel точка app. На экране трёхмерный двойник поля: "
        "красным облако без учёта ветра над ульями, зелёным выпуск по предписанию. Три демо-поля, теплица и загрузка "
        "своего фото, ползунок ветра пересчитывает облако и маршрут на глазах, работает на телефоне. "
        "Как устроено: модель сноса считает 2 400 капель с логнормальным спектром, оседание по размеру, профиль ветра "
        "и поток от винтов; она упрощённая, не AGDISP. Зрение в два слоя: цветовой метод в браузере (ExG, порог Оцу, "
        f"около {N['cv_ms']} мс) и своя нейросеть для сорняков. " + VISION_SAY + " "
        "Диагноз даёт VLM, на демо-сцене сохранённый ответ. Оптимизатор жадно покрывает очаги, не выпускает в буфер "
        "ульев, на воду и жильё, не даёт обрабатывать цветущее; высоту и капли задаёт агроном. 25 автопроверок. "
        "Погода Open-Meteo, экспорт KML, GeoJSON, CSV. Код: github.com/shadix23/driftwise. "
        "Справа теплица томата: тот же расчёт по рядам плюс микроклимат для цветения и действия по часам. "
        "Томат днём 21-26 градусов, ночью 16-18 (Univ. of Arizona CEAC); выше 32 днём пыльца и завязь падают "
        "(Sato, Peet, Thomas 2000). Пробел: влажность 60-80 процентов и световой интеграл около 20 моль на м² в сутки "
        "у нас ориентир без первичного источника, сверяем."))
    head(s, "Работает сейчас, в браузере", size=60, w=1100)
    s.text(SW - ML - 700, 124, 700, 50, [[("driftwise.vercel.app", {"link": "https://driftwise.vercel.app/app"})]],
           size=36, wt=500, color=INK, align="r", a=A(200, "fade"))
    hw, rx, iy, ih = 800, SW - ML - 800, 236, 320
    # слева: поле в 3D и техника
    s.img(A_["plan3d_half"], ML, iy, hw, ih, a=A(100, "fade", 900))
    s.rect(ML, iy, hw, ih, line=LINE, lw=2, r=22, a=A(100, "fade", 900))
    base, sc, bw = 890, 640, 96
    for k, (v, f, lab, col) in enumerate([("0,28", 0.28, "своя сеть", GREEN), ("0,05", 0.05, "по цвету", INK2)]):
        bx = ML + k * 150
        dl = 400 + 150 * k
        s.rect(bx, base - f * sc, bw, f * sc, fill=col, alpha=0.85 if k == 0 else 0.6, r=6, a=A(dl, "wipe", 800))
        s.text(bx - 30, base - f * sc - 62, bw + 60, 56, v, size=44, wt=300, align="c", a=A(dl + 100))
        s.text(bx - 40, base + 12, bw + 80, 36, lab, size=24, color=INK2, align="c", a=A(dl + 100))
    s.rect(ML, base, 260, 2, fill=LINE, a=A(400, "fade"))
    tx = ML + 330
    s.text(tx, 640, hw - 330, 50, "Своя нейросеть", size=36, wt=500, a=A(600))
    s.text(tx, 690, hw - 330, 80, ["Точность IoU на 26 снимках,", "которых модель не видела"], size=26,
           color=INK2, lh=1.25, a=A(650))
    s.text(tx, 810, hw - 330, 70, [[("2 400", {"size": 48, "wt": 300, "color": INK}),
                                    ("  капель в расчёте сноса", {"color": INK2})]], size=26, lh=1.1, a=A(750))
    # справа: теплица
    s.rect(SW / 2 - 1, iy, 2, 690, fill=LINE, a=A(300, "fade"))
    s.img(A_["gh4"], rx, iy, hw, ih, a=A(300, "fade", 900))
    s.rect(rx, iy, hw, ih, line=LINE, lw=2, r=22, a=A(300, "fade", 900))
    s.rect(rx, 660, 14, 14, fill=GREEN, oval=True, a=A(800, "fade"))
    s.text(rx + 30, 642, hw - 30, 50, "Условия для цветения томата", size=36, wt=500, a=A(800))
    for k, (v, u, lab) in enumerate([("21-26", "°C", "температура днём"), ("60-80", "%", "влажность воздуха"),
                                     ("20", " моль", "света на м² в сутки")]):
        x = rx + k * 280
        s.text(x, 730, 270, 80, [[(v, {}), (u, {"size": 32, "color": INK2})]], size=64, wt=300, ls=-0.03, lh=1.0,
               a=A(900 + 120 * k))
        s.text(x, 816, 260, 40, lab, size=24, color=INK2, a=A(900 + 120 * k))

    # 8. Как зарабатываем --------------------------------------------------------------------------------------
    s = new(8, FIN["notes_money"])
    head(s, "Как зарабатываем", size=60)
    s.text(ML, 210, 900, 270, [[("1 000", {}), (" тг", {"size": 80, "color": INK2})]], size=200, wt=300,
           ls=-0.05, lh=1.0, a=A(200))
    s.text(ML, 440, 900, 50, "за гектар в сезон, платит:", size=34, color=INK2, a=A(300))
    for k, (ic, t, d) in enumerate([("drone", "Оператор агродрона", "за обработанный гектар"),
                                    ("sprout", "Хозяйство", "за гектар поля"),
                                    ("greenhouse", "Теплица", "тариф на хозяйство")]):
        y = 540 + k * 120
        s.img(A_["ic_" + ic], ML - 6, y - 6, 96, 96, a=A(400 + 120 * k, "fade"))
        s.text(ML + 120, y, 760, 50, t, size=38, wt=500, a=A(400 + 120 * k))
        s.text(ML + 120, y + 48, 760, 40, d, size=28, color=INK2, a=A(400 + 120 * k))
    bx, base, sc, bw = 1180, 700, 440 / 5590, 180
    s.text(1080, 160, 720, 44, "тг на гектар в сезон", size=28, color=INK2, a=A(500))
    s.rect(1080, base, 720, 2, fill=LINE, a=A(500, "fade"))
    s.rect(bx, base - 1000 * sc, bw, 1000 * sc, fill=INK2, r=8, a=A(600, "wipe", 700))
    s.text(bx - 40, base - 1000 * sc - 70, bw + 80, 56, "1 000", size=44, wt=300, align="c", a=A(650))
    s.text(bx - 40, base + 20, bw + 80, 40, "подписка", size=28, color=INK2, align="c", a=A(650))
    ex = bx + 340
    s.rect(ex, base - 5590 * sc, bw, (5590 - 3900) * sc, fill=GREEN, alpha=0.25, r=8, a=A(800, "wipe", 900))
    s.rect(ex, base - 3900 * sc, bw, 3900 * sc, fill=GREEN, alpha=0.75, r=8, a=A(800, "wipe", 900))
    s.text(ex - 80, base - 5590 * sc - 70, bw + 160, 56, "3 900-5 590", size=44, wt=300, align="c", a=A(900))
    s.text(ex - 40, base + 20, bw + 80, 40, "экономия", size=28, color=INK2, align="c", a=A(900))
    s.text(1080, 790, 720, 110, [[("окупается в ", {"color": INK2}), ("4-5 раз", {"size": 72, "wt": 300})]],
           size=36, lh=1.1, a=A(1000))
    s.text(ML, 948, 1680, 36, "Допущения: цена по ориентиру FarmQA ~990 тг/га; препарат 6 500 тг/га, 2 обработки, "
                              "экономия 30-43%", size=24, color=INK2, a=A(1100))

    # 9. Рынок и путь ------------------------------------------------------------------------------------------
    s = new(9, FIN["notes_market"])
    s.img(A_["steppe"], 0, 0, SW, SH, a=A(0, "fade", 900))
    head(s, "Рынок Казахстана и путь", size=60)
    cx, R = 420, 300
    yb = 900
    r2, r3 = R * 0.05 ** 0.5, R * (20000 / 3.9e6) ** 0.5
    s.rect(cx - R, yb - 2 * R, 2 * R, 2 * R, line=INK2, lw=2, oval=True, a=A(200, "fade", 700))
    s.rect(cx - r2, yb - 2 * r2, 2 * r2, 2 * r2, fill=GREEN, alpha=0.35, oval=True, a=A(450, "fade", 700))
    s.rect(cx - r3, yb - 2 * r3, 2 * r3, 2 * r3, fill=GREEN, oval=True, a=A(650, "fade", 700))
    s.text(cx - 250, yb - 2 * R + 90, 500, 130, [[("3,9 млрд тг", {"size": 64, "wt": 300, "color": INK})],
                                                [("TAM: масличные, 3,9 млн га", {"color": INK2})]],
           size=28, align="c", lh=1.3, a=A(300))
    for k, (big, sub, col, al) in enumerate([("195 млн тг", "SAM: 5% под дронами", GREEN, 0.35),
                                             ("20 млн тг", "SOM: 5 операторов по 4 000 га", GREEN, 1.0)]):
        y = 640 + k * 130
        s.rect(780, y + 18, 22, 22, fill=col, alpha=al, oval=True, a=A(500 + 200 * k, "fade"))
        s.text(820, y, 420, 60, big, size=48, wt=300, a=A(500 + 200 * k))
        s.text(820, y + 60, 420, 40, sub, size=26, color=INK2, a=A(500 + 200 * k))
    X = 1300
    s.text(X, 240, 560, 150, [[("7 350", {}), (" га", {"size": 52, "color": INK2})]], size=110, wt=300,
           ls=-0.04, lh=1.0, a=A(700))
    s.text(X, 380, 520, 40, "безубыточность, около 2 операторов", size=28, color=INK2, a=A(750))
    s.rect(X + 11, 506, 2, 260, fill=LINE, a=A(800, "wipe"))
    for k, (t, d) in enumerate([("2027", "пилот: поле и оператор"), ("5 операторов", "20 000 га в сезон"),
                                ("Сады и теплицы", "тот же движок")]):
        y = 490 + k * 120
        s.rect(X, y + 6, 24, 24, fill=GREEN if k == 0 else BG, line=None if k == 0 else INK2, lw=3, oval=True,
               a=A(850 + 120 * k, "fade"))
        s.text(X + 50, y - 4, 470, 50, t, size=36, wt=500, a=A(850 + 120 * k))
        s.text(X + 50, y + 44, 470, 40, d, size=26, color=INK2, a=A(850 + 120 * k))
    s.text(X, 850, 560, 90, [[("25%", {"size": 56, "wt": 300, "color": INK}),
                              ("  госвозмещение на агродроны", {"color": INK2})]], size=26, lh=1.1, a=A(1200))
    s.text(ML, 948, 1680, 36, "Допущения: 5% площадей под дронами, 4 000 га на оператора, расходы 7,2 млн тг в год",
           size=24, color=INK2, a=A(1300))

    # 10. Запрос -----------------------------------------------------------------------------------------------
    s = new(10, NOTES10)
    s.img(A_["iso"], 860, 0, 1060, 1080, a=A(0, "fade", 900))
    s.rect(860, 0, 260, 1080, name="fadeL10")
    GRAD["fadeL10"] = (BG, 0)
    s.text(ML, 230, 900, 300, ["Ищем пилотное поле", "и оператора агродрона", "на сезон 2027"], size=72, wt=500,
           lh=1.1, ls=-0.03, a=A(200, "fade"))
    s.text(ML, 516, 700, 40, "Уже работает", size=26, color=INK2, a=A(400, "fade"))
    for k, ln in enumerate(["Прототип в браузере", "Экспорт задания для агродрона", "Своя нейросеть для снимков"]):
        y = 570 + k * 54
        s.rect(ML, y + 16, 12, 12, fill=GREEN, oval=True, a=A(450 + 100 * k, "fade"))
        s.text(ML + 30, y, 700, 46, ln, size=34, a=A(450 + 100 * k))
    s.img(A_["logo"], ML, 772, 56, int(56 * LOGO_AR), a=A(700))
    s.text(ML + 80, 760, 800, 80, "Спасибо. Ждём вопросов", size=52, wt=400, ls=-0.02, lh=1.1, a=A(750))
    s.text(ML, 860, 800, 50, [[("driftwise.vercel.app", {"link": "https://driftwise.vercel.app/app"})]],
           size=34, wt=500, color=INK, a=A(850))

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
