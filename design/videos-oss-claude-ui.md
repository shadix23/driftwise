---
tags: [smart-bloom, design, references]
updated: 2026-12-02
---
# DriftWise: ролики про готовые open-source компоненты и дизайн с Claude (второй заход)

Собрал creative-director 02.12.2026 для брифа [[smart-bloom/design/brief-creative]]. Первый заход (16 роликов про анти-слоп): [[smart-bloom/design/anti-slop-youtube]], здесь они не повторяются.

## Как собрано и что НЕ проверено
- Поиск YouTube с фильтром «за год», 10 запросов, отобрано 16 роликов (03.2026 - 11.2026).
- **Прочитаны только описания и главы.** Панель расшифровки во встроенном браузере не открылась, запрос субтитров напрямую заблокирован правами. Всё ниже взято из описаний авторов, а не из просмотра. Где вывод мой, это помечено «берём».
- Независимой «витрины лучшего UI от Claude» поиск не дал: это туториалы и промо авторов. Общая схема у всех одна: референс, потом дизайн-система, потом сборка по одной секции, потом сверка с образцом.
- Проверено отдельно, не из роликов: версии и лицензии пакетов (npm, 02.12.2026), наличие кириллицы в шрифтах (Fontsource API), список шейдеров на shaders.paper.design, устройство компонента Aurora из React Bits (по исходнику в репозитории, через пересказ, сам файл глазами не читал).

## A. Готовые компоненты, виджеты, шейдеры

| № | Ролик | Автор, дата | Приёмы из описания | Берём |
|---|---|---|---|---|
| 1 | [Claude Code UI Libraries (No More AI SLOP)](https://www.youtube.com/watch?v=MsH2zKzT4xM) | Founder Drew, 13.11.2026, 10 мин | Признаки ИИ-сайта по списку самого навыка frontend-design от Anthropic: одинаковые подписи, одинаковые скруглённые карточки, терракотовый акцент. Три слоя инструментов: основа (shadcn, Base UI, Radix), специалисты (Sonner, Command, NumberFlow), эффекты (Magic UI, Aceternity, 21st.dev). В основе менять три вещи: радиус, цвета, шрифт. Библиотеку называть в задании прямо | Наш редизайн и есть эти три вещи. NumberFlow (уже стоит) на главное число. В задании frontend называем компонент по имени |
| 2 | [Stop the AI Look: The UI Libraries I Give Claude Code](https://www.youtube.com/watch?v=ISmUvJhuUcs) | Explorewithsaf, 18.11.2026, 5 мин | Claude пишет каждый компонент с нуля, отсюда одинаковость. Те же три слоя плюс Beautiful UI. Правило одного выделяющегося эффекта (глава 3:29). Vaul больше не поддерживается | Один эффект на экран: аврора в hero, больше ничего светящегося |
| 3 | [Build INSANE React UIs with React Bits, 160+ Animated Components](https://www.youtube.com/watch?v=1iqGTxap15M) | Arknox, 21.08.2026, 7 мин | Бесплатная коллекция: анимации текста, градиентные волны и текучие фоны, стеклянные эффекты, микровзаимодействия. Рядом Uiverse для CSS-элементов | Фон Aurora из React Bits как готовая основа живого hero |
| 4 | [Top 10 Shadcn UI Libraries You NEED in 2026](https://www.youtube.com/watch?v=az8zNsfkhaQ) | OrcDev, 01.05.2026, 32 мин | Список: Shadcn Blocks, React Bits, Shadcn Studio, Tailark, Aceternity UI, Shadcn Space, Magic UI, Shadcn UI Kit, Skiper UI, UI Layouts | React Bits для фона. Tailark у нас уже дал тик «двухтонные заголовки», второй раз не берём |
| 5 | [5 Insane Shadcn/ui Component Libraries You Need to See](https://www.youtube.com/watch?v=HEG6vCUKLqk) | Jan Marshal, 24.06.2026, 23 мин | Библиотеки по назначению: всё в одном, анимированные компоненты, микровзаимодействия, анимированные блоки, лендинги «как у Apple». Все open source | Микровзаимодействия только на кнопках и ползунке ветра, не на каждом блоке |
| 6 | [This component library is mind-blowing (Canvas UI)](https://www.youtube.com/watch?v=JZf_m_BVDaQ) | Better Stack, 01.08.2026, 7 мин | 33 компонента html-in-canvas и WebGL: GPU-эффекты поверх живого HTML, установка через shadcn CLI, эффект мягко отключается, а не ломает страницу; запасной вид в Firefox | Принцип запасного вида: аврора обязана иметь статичную замену. Саму библиотеку не берём: новый API, риск перед дедлайном |
| 7 | [Shaders Tutorial: SICK Website Backgrounds](https://www.youtube.com/watch?v=XVfUl8DB2D8) | Andres The Designer, 12.05.2026, 6 мин | Шейдерный фон «как у Stripe и Linear» во Framer, для своих проектов импорт с shaders.com | Живой фон один, типографика поверх него неподвижна. shaders.com не берём: лицензию не проверял |
| 8 | [How to use Paper Shaders to elevate your designs](https://www.youtube.com/watch?v=Q_bd7BFh0XY) | Paper Design, 04.03.2026, 5 мин | Библиотека быстрых настраиваемых шейдеров, экспорт лёгкого кода. На сайте есть fluted glass, mesh gradient, grain gradient, waves, god rays | Запасной вариант рифлёного стекла: `@paper-design/shaders-react` 0.0.83, Apache-2.0 |
| 9 | [Build this Modern Fractal Glass Landing Page With HTML, CSS and JavaScript](https://www.youtube.com/watch?v=gEl6GkBmGic) | Bedimcode, 23.03.2026, 20 мин | Hero с рифлёным стеклом на чистом HTML, CSS и JS, вход на GSAP, открытый репозиторий | Рифлёное стекло делается без шейдера. Наш вариант на CSS проверен в стайл-тайле |
| 10 | [Best Free Animation Libraries for React in 2026](https://www.youtube.com/watch?v=WQo-G9MdGak) | Asraful Islam, 20.08.2026, 5 мин | Motion для UI, GSAP теперь бесплатен целиком с плагинами, AutoAnimate для списков, Lottie для готовых анимаций | Остаёмся на motion и lenis, они уже в проекте. Новую библиотеку анимаций не ставим |

## B. Дизайн с Claude без шаблонности

| № | Ролик | Автор, дата | Приёмы из описания | Берём |
|---|---|---|---|---|
| 11 | [Give Claude a Senior Designer's Taste (3 FREE Skills)](https://www.youtube.com/watch?v=Bhc3CL-cQm0) | UI Collective, 16.11.2026, 13 мин | Открытые навыки для типографики, цвета и анимации: Animate (Emil Kowalski), Stageshow, Impeccable, Unslop | Animate, Impeccable и Stageshow у нас стоят. Исполнители прогоняют `impeccable` (критика) и `animate` (вход hero) и показывают след в отчёте |
| 12 | [Claude Code + /Design Skill = Web Design On STEROIDS](https://www.youtube.com/watch?v=cCwStY4MsrI) | Tae Online HD, 20.11.2026, 7 мин | Три шага: референсы, доска с пометками «что взять, что пропустить», задание по одной секции. Потом правки на холсте, настоящие картинки и движение, и только затем сайт | В брифе таблица «взять и пропустить» по обоим референсам пользователя. Один экран на запуск исполнителя |
| 13 | [Using Claude Design 2.0 to NOT Produce SLOP](https://www.youtube.com/watch?v=YSYqFBq68Wk) | DesignCourse, 24.07.2026, 21 мин | Порядок по главам: вдохновение, дизайн-система, правки системы, hero, уточняющие задания | Сначала токены, потом hero, потом остальное. Так и построен порядок работ в брифе |
| 14 | [Claude Design Now Builds Beautiful $10,000 Websites (NO AI Slop)](https://www.youtube.com/watch?v=VwGrXe2ricE) | Jack Roberts, 17.08.2026, 22 мин | Библиотека образцовых сайтов, дизайн-система вытягивается из одного образца, цикл с судьёй против эталона, бесплатные шрифты, чистка текста от признаков ИИ | Приёмка сравнением: снимок hero рядом с референсами 07 и 08 и стайл-тайлом |
| 15 | [Insane Claude Design Skills You Need To Actually Build Beautiful Sites](https://www.youtube.com/watch?v=Ysr7oNDajJI) | AI LABS, 24.08.2026, 13 мин | Проверка пачки навыков: большинство только уводит от привычного вида, работают немногие. Репозитории: emilkowalski/skills, jakubkrehel/skills, MengTo/Skills, garden-skills, tastemaker, designer-skills | Сейчас ничего не ставим. После дедлайна skill-manager может посмотреть jakubkrehel/skills и MengTo/Skills |
| 16 | [Build Cinematic Websites with Claude Code FAST](https://www.youtube.com/watch?v=F7ygmxQxwWM) | Kyle Skelly, 12.11.2026, 9 мин | Способы завести макет в Claude, доводка, оживление сгенерированными ассетами (рекламный ролик OpenArt) | Ничего нового. Наш ассет настоящий: 3D-поле и расчёт |

## Что из этого проверено руками (факты для исполнителей)

| Пакет или шрифт | Версия | Лицензия | Решение |
|---|---|---|---|
| React Bits, фон Aurora (reactbits.dev, DavidHDev/react-bits) | копируется файлом | MIT + Commons Clause (в проекте использовать можно, перепродавать как библиотеку нельзя) | Берём для hero. По исходнику: свой WebGL2 без зависимостей, прозрачный фон, пропсы `colorStops`, `amplitude`, `blend`, `speed`, `height`, `layers`, `direction`, `paused`, около 400 строк |
| `@paper-design/shaders-react` | 0.0.83 | Apache-2.0 | Запас для рифлёного стекла (FlutedGlass стоит в группе фильтров картинки, нужен ли ему файл картинки, не проверено). Версию закрепить точно: 0.0.x |
| `@shadergradient/react` | 2.4.20 | MIT | Не берём: тянет свой стек three, у нас уже R3F |
| `ogl` | 1.0.11 | Unlicense | Не нужен: Aurora работает без него |
| `@fontsource-variable/playfair` | 5.3.0 | OFL-1.1 | Берём. Кириллица и расширенная кириллица (казахские буквы), курсив, оси wght и opsz |
| `@fontsource-variable/noto-serif-display` | 5.3.0 | OFL-1.1 | Запасной курсив, кириллица и казахские буквы есть |
| Playfair Display | 5.3.0 | OFL-1.1 | Не берём: кириллица без расширенной, в курсиве вычурная «р» |
| Cormorant | 5.3.0 | OFL-1.1 | Не берём: гарамонд, а не дидона, характер мягче референса |
| Bodoni Moda, Instrument Serif, DM Serif Display | - | OFL-1.1 | Кириллицы нет |
| Prata, Oranienbaum | - | OFL-1.1 | Кириллица есть, курсива нет |
| Onest, Geologica, Golos Text, Manrope | - | OFL-1.1 | Кириллица и казахские буквы есть у всех. Оставляем Onest: он уже стоит и настроен |

Стайл-тайл с четырьмя шрифтами и палитрой: `smart-bloom/design/refs/09-style-tile-aurora-navy.png`.
