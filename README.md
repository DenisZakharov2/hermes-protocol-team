# Hermes Protocol — команда ИИ-агентов под управлением Hermes Agent

![Version](https://img.shields.io/github/package-json/v/DenisZakharov2/hermes-protocol-team?label=version&color=blue)
![License](https://img.shields.io/badge/license-MIT-green)
![Validation](https://github.com/DenisZakharov2/hermes-protocol-team/actions/workflows/validate.yml/badge.svg)

> **Статус:** версия 5.0.0 — действующая
>
> **Лицензия:** MIT
>
> **Целевая юрисдикция:** конфигурируется через `jurisdiction_profile` (по умолчанию — Российская Федерация, банковская и финансовая сфера)
>
> **Конституция:** [Hermes_Protocol_Constitution.md](Hermes_Protocol_Constitution.md) **v5.0.0**

## Новые возможности v5.0

- **Provenance** — криптографическая подпись артефактов (`signed_artifact` с `content_hash`), защита от подмены в общей памяти.
- **Jurisdiction Profiles** — конфигурируемые профили юрисдикций и allow-list вместо хардкода (по умолчанию `RU_BANKING_2026`).
- **Flexible Pipeline** — optional-этапы, `parallel_group` и `skip_condition` в конвейере исполнения.
- **Observability** — `execution_metrics` (длительность, токены, стоимость) и OpenTelemetry spans на каждый этап.
- **Plugin Agents** — регистрация внешних агентов через `agent_manifest` без изменения Конституции.
- **Trusted Memory** — версионированные прецеденты (`precedent`) с `human_approved`.

---

## О проекте

Этот репозиторий содержит операционную документацию **команды ИИ-агентов Hermes Protocol**: 7 специализированных агентов (оркестратор + 6 воркеров). Работой команды руководит `hermes-orchestrator` (функцию выполняет **Hermes Agent**).

Человек выступает в роли **Заказчика**: поручает проект, утверждает план на Stage-Gate, принимает итоговый пакет артефактов.

**Полные правила работы — в [Конституции](Hermes_Protocol_Constitution.md).**

Кратко ключевые принципы:

- **Ноль галлюцинаций** — каждая цифра и норма права обоснованы первичным источником
- **Stage-Gate HITL** — план утверждается один раз на `PLAN_APPROVAL`; повторно — `FINAL_GATE`, эскалации и этапы с `approval_required: true`
- **Triple-Gate контроль** — синтаксис → правовая экспертиза → смысловой аудит (`quality_threshold` + стоп-кран `CRITICAL`)
- **Централизованная диспетчеризация** — никаких прямых передач между воркерами
- **Self-Healing** — до 3 итераций автоисправления, затем эскалация
- **AAR** — постпроектная рефлексия обязательна

---

## Состав команды (7 агентов)

| Агент (`skill_id`) | Роль | Выходные артефакты |
|---|---|---|
| `hermes-orchestrator` | Оркестратор, диспетчер DAG, Stage-Gate HITL | `execution_plan.json`, `orchestration_output.json`, `hermes_flight_log.json` |
| `multi-source-researcher` | Исследователь Tier 1–3 источников | `research_output.json`, `researcher_flight_log.json` |
| `product-manager` | Продуктовый стратег, фин. инженер (NII/NIM/CoF, ЦБ РФ) | `product_strategy.json`, `pm_flight_log.json` |
| `business-analyst` | Бизнес- и системный аналитик (BRD, Gherkin, NFR) | `business_requirements.json`, `ba_flight_log.json` |
| `legal-compliance-counsel` | Старший юрисконсульт и комплаенс-офицер РФ | `legal_compliance_report.json`, `legal_flight_log.json` |
| `research-synthesist` | Аналитик-синтетик, верстка (Marp, PPTX, Typst, Mermaid) | Презентация/отчет, `synthesist_flight_log.json` |
| `quality-evaluator` | Критик, аудит 5 осей, отчёт для Self-Healing | `evaluation_report.json`, `evaluator_flight_log.json` |

---

## Выгоды от использования

- **Гарантированное качество** — Triple-Gate проверка (синтаксис, право, смысл) исключает галлюцинации и ошибки
- **Полная прослеживаемость** — каждый факт связан с первичным источником (закон, судебная практика, отчётность ЦБ РФ)
- **Контроль заказчика** — Stage-Gate HITL: вы утверждаете план и итог, остальное — автоматика
- **Самовосстановление** — Self-Healing до 3 итераций исправляет ошибки без вашего участия
- **Банковский compliance** — встроенная экспертиза по 152-ФЗ, 353-ФЗ, указаниям ЦБ РФ, ГОСТ
- **Готовые артефакты** — BRD, финансовая модель, юр. заключение, презентация для стейкхолдеров

---

## Ограничения

- **Юрисдикция:** только РФ (банковская/финансовая сфера). Для других стран/секторов нужна адаптация `legal-stack.md` и скилла `legal-compliance-counsel`
- **Не заменяет адвоката** — выводы `legal-compliance-counsel` носят рекомендательный характер
- **Требует Hermes Agent** — репозиторий не работает автономно, нужен рантайм Hermes с загруженными скиллами
- **Tier 1 источники** — для Tier 2/3 качество зависит от доступности открытых данных
- **Node.js 22.22.2+** — только для локальной валидации схем (CI использует Node 22)

---

## Порядок работы (для Заказчика)

1. **Подготовьте окружение:** установите Hermes Agent, загрузите скиллы из `skills/`, запустите `npm run init:memory`
2. **Оформите запрос:** составьте `execution_request.json` (пример в `examples/`) — описание проекта, домен (RETAIL_BANKING / INVESTMENT / PAYMENTS), требуемые артефакты
3. **Утвердите план:** оркестратор вернёт `execution_plan.json` и DAG — проверьте этапы и ответственных, дайте одобрение на Stage-Gate 1
4. **Мониторьте прогресс:** промежуточные артефакты доступны для просмотра. Утверждение требуется на `FINAL_GATE`, при эскалации и для этапов с `approval_required: true`
5. **Примите аудит качества:** `quality-evaluator` выдаст `evaluation_report.json`. `passed = true` — если балл не ниже `quality_threshold` и нет `CRITICAL` findings; иначе Self-Healing (до 3 итераций)
6. **Подпишите финал:** после финального Stage-Gate получите пакет `final_package` + отчет AAR

---

## Целевая аудитория

- **Продуктовые команды банков** — запуск новых продуктов, изменение тарифов, кредитных политик
- **Compliance-отделы** — экспертиза на соответствие 152-ФЗ, 353-ФЗ, указаниям ЦБ РФ
- **IT-архитекторы** — оценка влияния на core/channel/integration системы через BRD
- **Руководители проектов** — получение готового пакета документов для совета/комитета
- **Аналитики и стратеги** — структурированное исследование рынка и регуляторной среды

---

## Решаемые задачи

- Разработка и экспертиза банковских продуктов (вклады, кредиты, карты, платежи)
- Соответствие регуляторным требованиям ЦБ РФ и ФЗ
- Построение финансовой модели (NII, NIM, CoF, RICE) с обоснованием допущений
- Подготовка BRD с Gherkin-сценариями и NFR (SLA, 152-ФЗ маскирование)
- Создание презентаций для правления/комитетов (Marp, PPTX, Typst)
- Постпроектный аудит (AAR) для накопления прецедентов

---

## Быстрые ссылки

- **Конституция (обязательные правила):** [`Hermes_Protocol_Constitution.md`](Hermes_Protocol_Constitution.md)
- **Техническая документация:** [`TECHNICAL_README.md`](TECHNICAL_README.md) — для разработчиков и интеграторов
- **Документация:** [`docs/README.md`](docs/README.md)
- **Схемы:** [`schemas/`](schemas/)
- **Примеры:** [`examples/`](examples/)
- **Скиллы агентов:** [`skills/`](skills/)
- **Диаграммы:** [`docs/diagrams/`](docs/diagrams/)
- **Безопасность:** [`SECURITY.md`](SECURITY.md)
- **Лицензия:** [`LICENSE`](LICENSE) — MIT

---

## Дисклеймер

Материалы репозитория носят информационный и методический характер. Выводы агентов (включая юридические оценки `legal-compliance-counsel`) **не заменяют** консультации квалифицированного адвоката и не являются стандартом правовой точности. Заказчик несет полную ответственность за утверждение артефактов на Stage-Gate и compliance-решения по итоговому продукту.
