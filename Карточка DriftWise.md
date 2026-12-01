---
tags: [task]
status: в работе
owner: hackathon-master
updated: 2026-12-01
---
# DriftWise (кейс 2 Smart Bloom, Abai Bol Hackathon 2026)
Проект: [[map/Опыт и референсы]]

## Цель
Выиграть онлайн-этап (сдача 02.12.2026 23:59 Алматы) и финал 05.12: прототип DriftWise, который по снимку с дрона находит очаги, моделирует снос облака и строит пчелобезопасное предписание для агродрона.

## ТЗ
- Разбор игры и критерии: [[hackathon/00-game]]
- Идея: [[hackathon/01-idea]], уточнение после инкубатора: [[hackathon/01b-scope-after-incubator]]
- Scope MVP: [[hackathon/02-mvp-scope]]
- Сценарий демо: [[hackathon/04-demo-script]]
- Факты: [[research/01-market-facts]], UI: [[design/ui-references]]

## Следующее действие
- [ ] Мобильная проверка 375 px и полировка - ответственный: hackathon-master
- [ ] Деплой (по просьбе пользователя) - ответственный: главная сессия
- [ ] 03-pitch-brief, затем слайды и видео - ответственный: hackathon-master, pitch-deck, video-editor
- [ ] Проверка по критериям жюри - ответственный: verifier, user-tester

## Ответственные
| Результат | Роль |
|---|---|
| Идея, MVP, сценарий демо | hackathon-master |
| Факты рынка | researcher |
| Презентация до 10 слайдов | pitch-deck |
| Pitch-video до 2 минут | video-editor |

## Решения
- 01.12: фокус открытый грунт и агродроны (подсолнечник, сад, пшеница с цветущей полосой); теплица - следующий этап.
- 01.12: VLM - Groq `qwen/qwen3.8-27b` (Llama 4 Scout недоступна на ключе), кэш реальных ответов для демо.
- 01.12: продукт переименован в DriftWise, Smart Bloom - название кейса.

## Результаты
- Код: `smart-bloom/app` (запуск `npm run dev`, порт 5190), репозиторий https://github.com/shadix23/driftwise
