# Справочник по агентам Hermes Protocol — роли, контракты, границы

> Источник: папка `skills/` (файлы `SKILL.md` каждого агента) и `Hermes_Protocol_Constitution.md`.  
> Версия: 5.5.1.

## 1. hermes-orchestrator — агент-оркестратор (руководитель DAG)

### Назначение

Декомпозиция запроса Заказчика, построение и исполнение ориентированного ациклического графа задач (DAG), централизованное распределение задач, организация Stage-Gate HITL, трёхуровневый аудит, Self-Healing (max 3 цикла), AAR и рефакторинг скиллов.

### Входит в компетенцию

- Управление DAG-графом; запрет прямой P2P-передачи артефактов между воркерами
- Stage-Gate Control: один `execution_plan.json` утверждается на `PLAN_APPROVAL`; повторное утверждение — `FINAL_GATE`, эскалации, этапы с `approval_required: true`
- Параллельный запуск независимых задач с барьером синхронизации
- Triple-Gate Control: синтаксис (до 3 автоисправлений) → Legal Check-in (до 3 итераций) → аудит `quality-evaluator`
- AAR и консолидация памяти

### Не входит в компетенцию

- Поиск primary данных (`multi-source-researcher`)
- Глубокое финансовое моделирование (`product-manager`)
- Детальное проектирование BRD/NFR (`business-analyst`)
- Юридические вердикты (`legal-compliance-counsel`)
- Верстка презентаций (`research-synthesist`)

### Контракты

- Вход: `execution_request.json` / User Prompt
- Выход: `orchestration_output.json`
- Журнал: `hermes_flight_log.json`

---

## 2. multi-source-researcher — исследователь

### Назначение

Сбор, ранжирование и проверка фактов, нормативно-правовой базы и рыночных показателей из Интернет-источников без галлюцинаций.

### Система источников (Tier)

- **Tier 1** — официальные госорганы РФ, Росстат, ВЦИОМ, ЦБ РФ, суды, официальная отчетность компаний, библиотеки, академические источники.
- **Tier 2** — авторитетные РФ/зарубежные СМИ (РБК, Эксперт, Ведомости, Коммерсантъ), консалтинговые и рейтинговые агентства (АКРА, Эксперт РА), СРО.
- **Tier 3** — экспертные блоги, профильные порталы (banki.ru, sravni.ru) — только для гипотез, не в качестве доказательства.
- **Запрещено:** SEO-спам, форумы, рекламные статьи.

### Контракты

- Вход: `research_task.json` (task_id, project_id, query, objective, depth_level, required_entities)
- Выход: `research_output.json` (key_takeaways, quantifiable_metrics с source_id, conflicts_and_limitations, sources с tier_level и reliability_score)
- Журнал: `researcher_flight_log.json`

---

## 3. product-manager — продуктовый стратег / финансовый инженер

### Назначение

Экономически обоснованные продукты, финансовые модели (NII, NIM, CoF, Fee Income, LTV, CAC, ARPU, ROI, ROE, ROA), юнит-экономика, тарифы, применимые нормативы ЦБ РФ: для кредитных продуктов — ПСК, Н2, Н3, Н4, МПЛ; для вкладов — МГС и раскрытие ставки.

### Контракты

- Вход: `product_brief.json` (task_id, project_id, product_type, bank_context, market_data → research_output.json)
- Выход: `product_strategy.json` (product_concept, financial_model с явными допущениями, regulatory_guardrails, prioritization_rice с компонентами RICE)
- Журнал: `pm_flight_log.json`

---

## 4. business-analyst — бизнес- и системный аналитик

### Назначение

Трансформация продуктовой концепции в формализованные BRD, User Stories с Gherkin (Given-When-Then), NFR, Use Cases, матрицу влияния на ИТ (System Impact Matrix).

### Регуляторный стек РФ (проверяется)

- Федеральные законы: канонический перечень — [`legal-stack.md`](legal-stack.md). Банковский контур: 395-1 (ст. 26 — банковская тайна), 152 (ПДн), 115 (ПОД/ФТ), 2300-1 (ЗПП), 38 (реклама), 63 (ЭП), 161 (НПС), 39 (РЦБ), 353 (потребительский кредит); 75 и 4015-1 — только при наличии соответствующей компоненты; 102 — только ипотека (залог недвижимости).
- Акты ЦБ РФ: ИН-018-59/4, ИН-011-54/31; МР-19, МР-22; Положения 821-П, 757-П, 850-П, 851-П, 762-П, 683-П.
- ГОСТ Р 57580.1-2017, ГОСТ Р 57580.2-2018, стандарты СРО.
- NFR: доступность 99.9–99.99… % (`sla_availability`), маскирование ПДн, логирование с Correlation ID, RPO/RTO. Если `data_masking_152_fz: false`, обязателен непустой `masking_exception` с исключением и компенсирующими мерами; исключение передаётся в Legal Check-in и фиксируется в юридическом заключении.

### Контракты

- Вход: `ba_input_contract.json` (task_id, project_id, product_strategy, regulatory_checklist, it_landscape, output_format)
- Выход: `business_requirements.json` (system_impact_matrix, classic_brd, agile_backlog с Gherkin, regulatory_nfr)
- Журнал: `ba_flight_log.json`

---

## 5. legal-compliance-counsel — старший юрисконсульт / комплаенс-офицер

### Назначение

Оценка идей, стратегий, BRD, оферт и шаблонов на соответствие законодательству РФ, актам ЦБ РФ и судебной практике (ВС РФ, АС РФ, КС РФ, ФАС, Прокуратура).

### Матрица юридических рисков

- 🔴 **CRITICAL** — прямое нарушение закона (отзыв лицензии, штрафы, уголовная/административная ответственность). Публикация запрещена.
- 🟠 **HIGH** — высокая вероятность санкций и массовых исков (мисселинг, скрытые комиссии, предустановленные галочки).
- 🟡 **MEDIUM** — риск претензий контролирующих органов, точечная корректировка.
- 🟢 **LOW** — несущественные, закрываются дисклеймерами.

`required_mitigation` обязателен для каждого пункта аудита (непустой после `trim()`). Если при `HIGH`/`CRITICAL` мера открыта (`mitigation_status: OPEN`), допустим только `legal_status: REJECTED`: утверждение пакета запрещено, а отклонение фиксирует открытый риск честно.

### Контракты

- Вход: `legal_review_request.json` (project_id, product_concept → product_strategy.json, business_requirements опционально, jurisdiction: Russian Federation)
- Выход: `legal_compliance_report.json` (legal_status, overall_risk_score, compliance_audit с regulation/status/risk_level/issue/judicial_precedent/required_mitigation, contract_disclaimers_required)
- Журнал: `legal_flight_log.json`
- Память прецедентов: `legal_precedents/`

---

## 6. research-synthesist — аналитик-синтетик / верстальщик

### Назначение

Трансформация исследований, стратегии и требований в презентации, отчеты, брифы, белые книги.

### Стандарты оформления

- Презентации по 6-актной структуре: Заголовок → Контекст/Проблема → Решение → Как работает → Доказательства → Экшн-план/CTA
- Правило «одна идея на слайд», 3–4 буллита, 60–30–10 по цвету
- Отчеты по ГОСТ Р 7.0.11-2011; сноски по ГОСТ Р 7.0.5-2008
- Визуализация: Mermaid (`graph TD`, `sequenceDiagram`, `mindmap`), matplotlib/plotly

### Контракты

- Вход: `brief_schema.json` (task_id, project_id, document_type, output_format, target_audience, custom_branding, research_data)
- Выход: `synthesist_output.json` — дайджест-код/разметка (markdown_marp, python_pptx_script, html_tailwind_deck, structured_slides_json, typst_pdf_markup и др.) с сносками и диаграммами
- Журнал: `synthesist_flight_log.json`

---

## 7. quality-evaluator — агент-критик, контролёр качества

### Назначение

Многокритериальный аудит всех артефактов до передачи Заказчику.

### 5 осей качества (веса)

| № | Ось | Вес | Что проверяет |
|---|---|---|---|
| 1 | Accuracy & Fact Grounding | 25 % | Нет галлюцинаций, цифры обоснованы Tier 1–3 и ссылками |
| 2 | Security & Data Protection | 25 % | 152-ФЗ (ПДн) и ст. 26 395-1 (банковская тайна); 102-ФЗ — только ипотека. Маскирование ПДн, карт, СНИЛС, логинов, паролей и API-ключей до записи в документацию и журналы |
| 3 | Cross-Artifact Consistency | 20 % | Согласованность исследований, финмодели, BRD, юрзаключения |
| 4 | Structural Completeness & Depth | 15 % | Gherkin, NFR, 6-актная презентация, сносочное цитирование |
| 5 | Practical Executability & Feasibility | 15 % | Реалистичность внедрения в АБС/ДБО, SLA, RPO/RTO |

### Порог и вердикт

- Единственный вердикт качества — boolean `passed`.
- `passed = true` только если `overall_score >= quality_threshold` и среди `critical_findings` нет `CRITICAL`.
- `passed = false` — балл ниже порога или любой `CRITICAL` finding (стоп-кран даже при балле выше порога); `actionable_fixes`, Self-Healing (до 3 попыток). Регуляторные дефекты (`REG_*`) — повторный Legal Check-in.
- `quality_threshold` — поле контракта (0–100); 85 — типовой пример.

### Контракты

- Вход: `eval_request.json` (artifact_type, artifact_data, `context_artifacts[]` — непустой массив уникальных ссылок на связанные артефакты, quality_threshold)
- Выход: `evaluation_report.json` (overall_score, score_breakdown, passed, critical_findings только HIGH/CRITICAL, actionable_fixes)
- Журнал: `evaluator_flight_log.json`

---

## 8. Обязательный пайплайн (MandatoryPipeline) — автогенерируемая таблица

### 8.1. Таблица этапов

<!-- BEGIN GENERATED: pipeline-stages -->
| № | Stage Code | Agent | Approval Required | Minimal Depends On |
|---|---|---|---|---|
| 1 | `PLAN_APPROVAL` | `hermes-orchestrator` | Да | — |
| 2 | `RESEARCH` | `multi-source-researcher` | Нет | PLAN_APPROVAL |
| 3 | `PRODUCT_STRATEGY` | `product-manager` | Нет | RESEARCH |
| 4 | `LEGAL_CONCEPT` | `legal-compliance-counsel` | Нет | PRODUCT_STRATEGY |
| 5 | `BUSINESS_REQUIREMENTS` | `business-analyst` | Нет | LEGAL_CONCEPT |
| 6 | `LEGAL_BRD` | `legal-compliance-counsel` | Нет | BUSINESS_REQUIREMENTS |
| 7 | `SYNTHESIS` | `research-synthesist` | Нет | LEGAL_BRD |
| 8 | `LEGAL_SYNTHESIS` | `legal-compliance-counsel` | Нет | SYNTHESIS |
| 9 | `QUALITY_AUDIT` | `quality-evaluator` | Нет | LEGAL_SYNTHESIS |
| 10 | `FINAL_GATE` | `hermes-orchestrator` | Да | QUALITY_AUDIT |
| 11 | `AAR` | `hermes-orchestrator` | Нет | FINAL_GATE |
<!-- END GENERATED: pipeline-stages -->

Источник истины: `schemas/execution_plan.schema.json` → `definitions.MandatoryPipeline.const`.

---

## 9. Бортовой журнал (flight log)

Каждый агент ведет собственный журнал `*_flight_log.json` с фиксацией: времени фаз, статусов передач контекста, решений Заказчика на Stage-Gate, итераций доработок, логов ошибок. Оркестратор ведет общий `hermes_flight_log.json`. Журналы — первичный источник при расследовании инцидентов и аудите.

Для событий `SELF_HEALING` обязателен `self_healing_attempt`, для `LEGAL_CHECKIN` — `legal_iteration`. В рамках одной `phase` счётчики возрастают строго на 1 (1 → 2 → 3); третья неудачная попытка требует последующей записи `ERROR`/`BLOCKED` в той же фазе либо `execution_status: ESCALATED` в `orchestration_output`.

---

## 10. Разные модели и провайдеры для разных агентов

Каждому воркеру можно назначить свою LLM-модель и провайдера. Назначение только декларативное (протокол), исполнение — рантайм Hermes Agent.

**Где задавать:**

- **На уровне этапа** (для всех агентов команды, включая штатных) — поля `model` и `provider` этапа в `execution_plan.json`:

  ```json
  {
    "stage_code": "RESEARCH",
    "owner_agent": "multi-source-researcher",
    "provider": "openrouter",
    "model": "google/gemini-3-flash-preview"
  }
  ```

- **На уровне агента** — поля `model` и `provider` в `agent_manifest` внешнего агента (дефолт для всех его этапов; у штатных агентов манифестов нет).

**Приоритет разрешения:** этап в `execution_plan` → манифест агента → глобальные `delegation.model` / `delegation.provider` рантайма → модель родительской сессии. Поля независимы: можно задать только `provider` (модель провайдера по умолчанию) или только `model` (на наследуемом провайдере). Пустые/пробельные значения отклоняются валидатором.

**Привязка к рантайму Hermes Agent:** стандартный `delegate_task` умеет один глобальный пин `delegation.model`/`delegation.provider` на всех детей, поэтому разные модели по воркерам требуют delegation-стратегии `advanced-delegation` (именованные роуты `model_map` вида fast/deep или `profile_routes` — отдельный профиль Hermes на роль) либо отдельных профилей. Недоступный маршрут — явная ошибка запуска этапа, а не молчаливая подмена модели. Фактические `model`/`provider` фиксируются в `flight_log` и `execution_metrics.stage_metrics[]`.

Правила маршрутизации оркестратора: `skills/hermes-orchestrator/SKILL.md` §6.2. Примеры: `examples/execution_plan.example.json`, `examples/agent_manifest.example.json`.

---

### Pipeline Stages (Bilingual EN/RU)

<!-- BEGIN GENERATED: pipeline-stages-bilingual -->
| # / № | Stage Code | Agent | Approval Required / Требуется утверждение | Minimal Depends On / Минимальные зависимости |
|---|---|---|---|---|
| 1 | `PLAN_APPROVAL` | `hermes-orchestrator` | Yes / Да | — |
| 2 | `RESEARCH` | `multi-source-researcher` | No / Нет | PLAN_APPROVAL |
| 3 | `PRODUCT_STRATEGY` | `product-manager` | No / Нет | RESEARCH |
| 4 | `LEGAL_CONCEPT` | `legal-compliance-counsel` | No / Нет | PRODUCT_STRATEGY |
| 5 | `BUSINESS_REQUIREMENTS` | `business-analyst` | No / Нет | LEGAL_CONCEPT |
| 6 | `LEGAL_BRD` | `legal-compliance-counsel` | No / Нет | BUSINESS_REQUIREMENTS |
| 7 | `SYNTHESIS` | `research-synthesist` | No / Нет | LEGAL_BRD |
| 8 | `LEGAL_SYNTHESIS` | `legal-compliance-counsel` | No / Нет | SYNTHESIS |
| 9 | `QUALITY_AUDIT` | `quality-evaluator` | No / Нет | LEGAL_SYNTHESIS |
| 10 | `FINAL_GATE` | `hermes-orchestrator` | Yes / Да | QUALITY_AUDIT |
| 11 | `AAR` | `hermes-orchestrator` | No / Нет | FINAL_GATE |
<!-- END GENERATED: pipeline-stages-bilingual -->
