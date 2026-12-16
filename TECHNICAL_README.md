# Hermes Protocol — Техническая документация

> Полная техническая справочная информация для разработчиков и интеграторов.
> Основное описание проекта — в [README.md](README.md).

---

## Требования к окружению

- **Hermes Agent** с активным профилем
- **Загрузчик скиллов** — `skills/<agent>/SKILL.md`
- **Память:** три уровня
  - процедурная — `skills/`, `schemas/`
  - эпизодическая и память прецедентов — `cases/{project_id}/`, подраздел `legal_precedents/`
  - семантическая — `domain_knowledge/`
  - Пути в контрактах относительны `memory_root` Hermes; локальный шаблон — `memory/` (см. `npm run init:memory`)
- **Доступ в сеть** для `multi-source-researcher` (Tier 1/2: cbr.ru, суды, отчётность)
- **Рендер презентаций:** Marp / python-pptx / Typst
- **Node.js 22.22.2+** — только для локальной валидации: `npm ci && npm run validate` (в CI используется Node 22)

---

## Локальная установка (Local setup)

Для работы с репозиторием локально нужен **Node.js 22.22.2**.

### Через nvm

```bash
nvm install 22.22.2
nvm use 22.22.2
```

### Через fnm

```bash
fnm install 22.22.2
fnm use 22.22.2
```

### Через volta

```bash
volta install node@22.22.2
```

### Установка зависимостей и проверка

```bash
npm ci
npm test
npm run validate
```

> **Примечание:** Файлы `.nvmrc` и `.node-version` в корне репозитория фиксируют версию Node (единый источник пина; `engines` в `package.json` задаёт минимум). CI читает `.node-version` (`node-version-file`), менеджеры версий (nvm, fnm, volta) подхватят её автоматически при входе в директорию проекта. Dockerfile зеркалит пин отдельной `ARG NODE_VERSION` — Docker не умеет читать файл в `FROM`, при смене версии обновлять оба места.

---

## CLI валидатор (`hermes-validate`)

Репозиторий поставляется с CLI-инструментом для валидации артефактов Hermes Protocol:

```bash
# Установка (внутри репозитория)
npm ci

# Валидация файла с автоопределением схемы по имени
npx hermes-validate examples/execution_plan.example.json

# Явное указание схемы
npx hermes-validate artifact.json --schema execution_plan

# Чтение из stdin
cat artifact.json | npx hermes-validate --schema research_output

# Машинный вывод (JSON)
npx hermes-validate artifact.json --schema product_strategy --json

# Самотестирование (все примеры + негативные фикстуры)
npx hermes-validate --self-test
```

**Коды выхода:**

| Код | Значение |
|-----|----------|
| 0   | OK (схема + инварианты валидны) |
| 1   | Ошибка JSON Schema |
| 2   | Ошибка инвариантов (бизнес-правила) |
| 3   | Ошибка использования / аргументов |
| 4   | Файл не найден / невалидный JSON |

**Доступные схемы (28):**
`agent_manifest`, `agent_tuning_log`, `ba_input_contract`, `brief_schema`, `business_requirements`, `clarification_answers`, `clarification_questions`, `eval_request`, `evaluation_report`, `execution_metrics`, `execution_plan`, `execution_request`, `flight_log`, `it_landscape`, `jurisdiction_profile`, `legal_compliance_report`, `legal_review_request`, `orchestration_output`, `precedent`, `product_brief`, `product_strategy`, `project_aar`, `regulatory_checklist`, `research_output`, `research_plan`, `research_task`, `signed_artifact`, `synthesist_output`

---

## Локальный симулятор оркестратора (`simulate-pipeline`)

MVP-симулятор для end-to-end прогона 11-этапного MandatoryPipeline без полного Hermes Agent:

```bash
# Установка
npm ci

# Прогон полного пайплайна от execution_request.json
node scripts/simulate-pipeline.mjs examples/execution_request.example.json --output-dir ./my-simulation

# Чтение из stdin
cat execution_request.json | node scripts/simulate-pipeline.mjs --output-dir ./sim-out

# Машинный вывод (JSON с метриками)
node scripts/simulate-pipeline.mjs examples/execution_request.example.json --json
```

**Этапы (11 обязательных):**

| # | Stage Code | Agent | Output Artifact |
|---|------------|-------|-----------------|
| 1 | PLAN_APPROVAL | hermes-orchestrator | execution_plan.json |
| 2 | RESEARCH | multi-source-researcher | research_output.json |
| 3 | PRODUCT_STRATEGY | product-manager | product_strategy.json |
| 4 | LEGAL_CONCEPT | legal-compliance-counsel | legal_review_request.json |
| 5 | BUSINESS_REQUIREMENTS | business-analyst | business_requirements.json |
| 6 | LEGAL_BRD | legal-compliance-counsel | legal_compliance_report.json |
| 7 | SYNTHESIS | research-synthesist | synthesist_output.json |
| 8 | LEGAL_SYNTHESIS | legal-compliance-counsel | legal_compliance_report.json (updated) |
| 9 | QUALITY_AUDIT | quality-evaluator | evaluation_report.json |
| 10 | FINAL_GATE | hermes-orchestrator | orchestration_output.json |
| 11 | AAR | hermes-orchestrator | project_aar.json |

**На каждом этапе:**

- Mock-воркер производит артефакт (из examples/ или генерация)
- Валидация по JSON Schema + инварианты (через `hermes-validate`)
- Запись в `flight_log.json` (PHASE_START, STAGE_GATE, PHASE_END, ERROR, SELF_HEALING)
- HITL-утверждение на PLAN_APPROVAL и FINAL_GATE (симулируется)
- Self-Healing до 3 попыток при ошибках

**Выходные данные:**

- `<output-dir>/cases/{project_id}/artifacts/` — все артефакты этапов
- `flight_log.json` — полный бортовой журнал
- `orchestration_output.json` — итоговый вывод оркестратора
- `project_aar.json` — постпроектная рефлексия
- `metrics.json` — длительность, токены, стоимость, first-time-right rate

**Коды выхода:**

| Код | Значение |
|-----|----------|
| 0   | OK (пайплайн завершён успешно) |
| 1   | Пайплайн провален (валидация / max self-healing) |
| 2   | Ошибка ввода (файл не найден, невалидный JSON) |
| 3   | Ошибка использования |

---

## TypeScript типы из JSON Schema (`generate:types`)

Сгенерированные TypeScript объявления (`.d.ts`) есть для 23 из 28 контрактных схем (генератор пока не покрывает `agent_manifest`, `execution_metrics`, `jurisdiction_profile`, `precedent`, `signed_artifact`):

```bash
# Генерация типов (создаёт/обновляет папку types/)
npm run generate:types

# Результат: 23 файла в types/
ls types/
# agent_tuning_log.d.ts
# ba_input_contract.d.ts
# brief_schema.d.ts
# business_requirements.d.ts
# eval_request.d.ts
# evaluation_report.d.ts
# execution_plan.d.ts
# execution_request.d.ts
# flight_log.d.ts
# it_landscape.d.ts
# legal_compliance_report.d.ts
# legal_review_request.d.ts
# orchestration_output.d.ts
# product_brief.d.ts
# product_strategy.d.ts
# project_aar.d.ts
# regulatory_checklist.d.ts
# research_output.d.ts
# research_plan.d.ts
# research_task.d.ts
# synthesist_output.d.ts
```

**Использование в проекте:**

```typescript
import { ExecutionPlanJson } from './types/execution_plan';
import { ResearchOutputJson } from './types/research_output';
import { ProductStrategyJson } from './types/product_strategy';
// ... и остальные
```

> **Важно:** Типы генерируются из JSON Schema автоматически. Не редактируйте `.d.ts` файлы вручную — правьте схемы в `schemas/` и перезапустите `npm run generate:types`. Папка `types/` в `.gitignore`: это локальный артефакт сборки, в CI типы не генерируются и не проверяются на свежесть.

---

## Проверка синхронизации Schema ↔ Skill (`check-schema-skill-sync`)

Инструмент для верификации соответствия JSON-схем и документов скиллов:

```bash
# Запуск проверки (скрипт репозитория; npm-пакета с этим bin в registry нет)
node scripts/check-schema-skill-sync.mjs

# Машинный вывод
node scripts/check-schema-skill-sync.mjs --json
```

**Что проверяется:**

1. Каждый выходной контракт в скилле ссылается на существующую схему
2. Каждый входной контракт в скилле ссылается на существующую схему
3. Схемы без производящих скиллов (warning)

> Проверка «каждое required-поле схемы задокументировано в скилле» этим
> инструментом не выполняется (известный долг, см. code-review от
> 2026-12-15); фактическую сверку JSON-контрактов скиллов со схемами даёт
> механизм маркеров `<!-- validate-json: ... -->` в `npm run validate:json`.

**Коды выхода:**

| Код | Значение |
|-----|----------|
| 0   | OK (в синхронизации) |
| 1   | Найдены расхождения (errors) |
| 2   | Ошибка ввода |
| 3   | Ошибка использования |

---

## Структура репозитория

```text
├── .github/                 # CI, issue/PR templates, CODEOWNERS
├── docs/                    # 9 документов + диаграммы Mermaid
│   ├── README.md            # Индекс документов
│   ├── 01-how-to-use.md     # Пошаговое руководство Заказчика
│   ├── 02-team-guide.md     # Роли, границы, контракты агентов
│   ├── 03-artifacts.md      # Каталог артефактов и JSON-контрактов
│   ├── 04-quality.md        # 5 осей качества, Triple-Gate, Self-Healing
│   ├── 05-aar.md            # Постпроектная рефлексия (AAR)
│   ├── legal-stack.md       # Канонический перечень законов и актов ЦБ РФ
│   ├── schemas-reference.md # Справочник JSON-схем (генерируется из schemas/)
│   ├── MAINTAINERS.md       # Настройки GitHub, защита ветки, релизы
│   └── diagrams/            # Mermaid: architecture, DAG, memory, quality, self-healing
├── examples/                # 35 примеров проекта SAV_DEP_2026_01 (30 валидируются против схем, 5 reference-only) + шаблон итогового отчёта
├── schemas/                 # 28 контрактных схем Draft-07 + 1 общий файл определений
├── scripts/                 # validate-json, check-mermaid, generate-docs, init-memory, sync-version
├── skills/                  # 7 SKILL.md (операционные инструкции агентов)
├── memory/                  # Шаблон памяти команды (.gitkeep, без содержимого)
├── Hermes_Protocol_Constitution.md  # Главный руководящий документ
├── CHANGELOG.md             # Keep a Changelog format
├── LICENSE                  # MIT
├── SECURITY.md              # Security policy
├── package.json             # Node.js 22.22+, скрипты валидации и генерации
├── README.md                # Основное описание (для заказчиков)
└── TECHNICAL_README.md      # Этот файл (техническая справочная информация)
```

---

## Расширения v5.0.0 (Provenance, Jurisdiction, Observability)

В версии 5.0.0 добавлены:

### Provenance / подпись артефактов

- Новая схема `schemas/signed_artifact.schema.json` — обёртка с `content_hash` (SHA-256 канонического JSON) и криптографической подписью (Ed25519 / ECDSA-P256).
- Модуль `scripts/lib/signed-artifact.mjs` — функции `computeContentHash`, `verifySignedArtifact`, `createSignedArtifact`, `generateEd25519KeyPair` (только встроенный модуль `node:crypto`, внешних зависимостей нет).
- Интеграция в валидаторы `scripts/validate-json.mjs` и `bin/hermes-validate.mjs`: инвариант `signed_artifact` проверяет хеш и (при наличии публичных ключей в `memory/keys/public/`) подпись.
- Флаг `require_signed_artifacts` в `schemas/common/policy-config.json`.

### Jurisdiction Profiles

- Схема `schemas/jurisdiction_profile.schema.json` и модуль `scripts/lib/jurisdiction-loader.mjs` (загрузка профиля с fallback на глобальный `source-allowlist.json`).
- Пример профиля `memory/domain_knowledge/jurisdictions/RU_BANKING_2026.json`.
- Профиль подключается через `jurisdiction_profile_id` в запросе/плане выполнения; глобальный allow-list остаётся fallback (обратная совместимость с v4.2).

### Observability

- Схема `schemas/execution_metrics.schema.json` — длительность этапов, токены, стоимость, итоговая оценка качества.
- Справочная реализация OpenTelemetry spans в `implementations/telemetry/otel-spans.mjs` (требует `@opentelemetry/*`, подключается явно — не ломает `npm ci` в CI).
- Сборка и запуск в контейнере: `Dockerfile`, `docker-compose.yml`, `.devcontainer/devcontainer.json` (VS Code Dev Containers).

### Plugin Agents и Trusted Memory

- Схемы `schemas/agent_manifest.schema.json` и `schemas/precedent.schema.json` — регистрация внешних агентов и версионированные прецеденты с `human_approved`.

## Важные ссылки

- **Конституция (обязательные правила):** [`Hermes_Protocol_Constitution.md`](Hermes_Protocol_Constitution.md)
- **Документация:** [`docs/README.md`](docs/README.md)
- **Схемы:** [`schemas/`](schemas/)
- **Примеры:** [`examples/`](examples/)
- **Скиллы агентов:** [`skills/`](skills/)
- **Диаграммы:** [`docs/diagrams/`](docs/diagrams/)
- **Вклад:** [`.github/CONTRIBUTING.md`](.github/CONTRIBUTING.md)
- **Безопасность:** [`SECURITY.md`](SECURITY.md)

---

## Автор

**Denis Zakharov** ([@DenisZakharov2](https://github.com/DenisZakharov2))  
Лицензия: **MIT**
