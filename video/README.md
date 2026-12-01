# DriftWise: видео сюжета для лендинга (scroll-scrub)

Заранее отрендеренный ролик вместо живой three.js-сцены на первом экране. Скролл двигает `currentTime`.

## Файлы для сайта (`app/public/landing/`)
- `story-1080.mp4` - H.264 1920x1080, 30 fps, 12 с, ключевой кадр каждые 4 кадра, без B-кадров, moov в начале (faststart), без звука.
- `story-720.mp4` - то же 1280x720, для мобильного.
- `story-1080.webm` - VP9, по желанию.
- `story-poster.jpg` - первый кадр (сильный: дрон, коралловое облако сноса, ледяные контуры очагов, ульи, ночь). Ставить как `poster` и как фон до загрузки.
- `story-segments.json` - 5 шагов сюжета в секундах.

## Шаги сюжета
| № | время, с | что в кадре |
|---|---|---|
| 1 | 0-2.5 | сплошная обработка: дрон по северной кромке, коралловое облако, ульи и очаги |
| 2 | 2.5-5.5 | ветер сносит облако мимо очагов на ульи, ульи получают коралловые кольца |
| 3 | 5.5-7.0 | облако уходит, очаги ледяным контуром, зелёный маршрут и точки выпуска наветренно |
| 4 | 7.0-9.5 | дрон проходит маршрут, выпускает препарат в точках |
| 5 | 9.5-12.0 | ветер кладёт препарат на очаги, очаги зеленеют, ульи спокойны |

Опорные секунды для `src/landing/story.ts` (`beats`): `[0, 1.2, 4.6, 6.2, 12]` - поле, сплошная, облако у ульев, DriftWise, конец. Глобуса в ролике нет, он начинается с поля.

## Встраивание (для frontend)
```html
<video id="story" muted playsinline preload="auto" poster="/landing/story-poster.jpg">
  <source src="/landing/story-720.mp4" media="(max-width: 767px)" type="video/mp4">
  <source src="/landing/story-1080.mp4" type="video/mp4">
</video>
```
- Не вызывать `play()`. На скролле: `video.currentTime = progress * duration`, через `requestAnimationFrame`, с лёгким сглаживанием (lerp 0.15-0.25), чтобы не дёргать декодер на каждый пиксель скролла.
- iOS Safari: до первого жеста может не показывать кадры при seek. Помогает `video.load()` на старте и короткий `play().then(pause)` на первом касании; постер закрывает этот момент.
- Шаг текста = отрезок из `story-segments.json`: шаг i активен, пока `start <= t < end`.
- `prefers-reduced-motion`: показать постер или стоп-кадры шагов без скраба.

## Пересборка
```bash
cd smart-bloom/video
/Applications/Blender.app/Contents/MacOS/Blender -b --factory-startup -P build_scene.py   # story.blend + segments.json
./render.sh Field frames/field 1..360 100 32       # кадры (Mac M5: около 40 мин)
./encode.sh                                         # mp4/webm/постер/таймкоды в app/public/landing
```
Превью: `./render.sh Field /tmp/prev 1,150,300 50 12`, контактный лист: `python3 sheet.py out.jpg /tmp/prev/*.png`.

## Где что менять
- Палитра «Ночная смена» (бриф `design/brief-creative.md`): `PAL` в начале `build_scene.py` (фон #000412, #2BF08A в цель, #FF6B5B снос, ледяные контуры #E6EEF2, ветер #C3CEDA, #2B4FBF только как свет). Свет, небо, материалы: `GRADE` там же. Сменить палитру = поправить два словаря, `build_scene.py`, `render.sh`, `encode.sh`.
- Кадры прошлой графитовой версии («Две краски») лежат в `frames/field-graphite/` (не в `public`).
- Тайминг: ключи в разделе «сюжет» функции `build_field` и `SEGMENTS` в начале файла.
- Глобус (сцена `Globe`) остался в `story.blend` как отдельная вставка, в основной ролик не входит: `./render.sh Globe frames/globe 1..180 100 24`.
