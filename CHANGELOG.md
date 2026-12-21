# Changelog

## [5.7.1] - 2026-12-21

### Fixed

- Применён пакет независимого аудита v5.7.0 → v5.7.1 (8 атомарных патчей): исправлены баги, уязвимости безопасности, проблемы производительности, опечатки и битые ссылки.
- **bin/hermes-validate.mjs:** unification `options` (freshnessMode/warnings) для 4 инвариантов legal_contour (BUG-1); `--self-test` через `tests/fixtures/invalid/manifest.json` + вариантные примеры (BUG-3); `inferSchemaFromFilename` + `--help` (BUG-7); `require_signed_artifacts` enforcement (SEC-2); новый флаг `--freshness-mode <warn|error>`.
- **implementations/telemetry/otel-spans.mjs:** `createRequire(import.meta.url)` вместо CommonJS `require` в ESM (BUG-2); `initTracer`/`shutdown` устойчивы к отсутствию OTEL-коллектора.
- **scripts/lib/jurisdiction-loader.mjs:** закрыт path traversal в `validateLegalStackRef` (SEC-1).
- **scripts/lib/invariants.mjs:** `legal_checkin_max_iterations` применяется отдельно от `self_healing_max_attempts` (BUG-6).
- **scripts/simulate-pipeline.mjs:** при `--json` текстовые логи → `stderr` (BUG-4); `injectionDetected === true` блокирует выполнение + `flight_log` ERROR/BLOCKED (SEC-3); `--freshness-mode warn` для репозиторных артефактов.
- **scripts/detect-prompt-injection.mjs / sanitize-deliverable.mjs:** Unicode-границы, переносы строк, незакрытые HTML-комментарии, новые векторы XSS (`vbscript:`, `data:text/javascript`, `<base>`, `<meta http-equiv="refresh">`, `<style>`) (SEC-4, SEC-5).
- **scripts/init-signing.mjs / sign-artifact.mjs:** `writeAtomic` для ключей и подписей; удалена дублирующая ветка `--help` (BUG-8, SEC-6).
- **docker-compose.yml:** убран нерабочий `curl`-healthcheck Jaeger, дефолтная команда `--self-test` (BUG-5).
- **skills/hermes-orchestrator/SKILL.md, memory/domain_knowledge/regulatory/ru_banking.md:** опечатки (`orchestratяра`, `duplicates-feed`), ссылки на ключи/битые относительные ссылки, синхронизация с fail-closed кодом (SEC-7, ARCH-2).

## [5.7.0](https://github.com/DenisZakharov2/hermes-protocol-team/compare/v5.5.1...v5.7.0) (2026-12-17)

### Features

- **signing:** item-4 opt-in signing — envelope hash, key pinning, user tools ([72fe87b](https://github.com/DenisZakharov2/hermes-protocol-team/commit/72fe87b9bb6c8b0ba46b1f431d6f706c4783ed0a))

### Bug Fixes

- **docs:** item-8 hygiene — counters, honest validation claims, deps, audit, node pin ([3f53d5b](https://github.com/DenisZakharov2/hermes-protocol-team/commit/3f53d5b551271b5b3166cac3410f5fe5069a7d03))
- **generators:** escape backslash before pipe in python README table (CodeQL incomplete-string-escaping) ([18fe582](https://github.com/DenisZakharov2/hermes-protocol-team/commit/18fe5827dbbb8f376d25b180ab027d427638ea7b))
- **generators:** item-5 validity — scan all 28 schemas, valid GraphQL/OpenAPI/Python artifacts ([c5e2e18](https://github.com/DenisZakharov2/hermes-protocol-team/commit/c5e2e189cac2f0a6c879dcbdbd2c9a862642e6ad))
- **sanitizer:** loop tag-strip to fixpoint (CodeQL incomplete-multi-character-sanitization) ([28c0b3e](https://github.com/DenisZakharov2/hermes-protocol-team/commit/28c0b3e59efbd75054e3e9e5fa226799acdc77d3))
- **security:** item-7 hardening — unified SSRF gate, fail-closed loader, sanitizer/detector/simulator ([40bc60d](https://github.com/DenisZakharov2/hermes-protocol-team/commit/40bc60df52e7a2808ea5ee9ec281cf5813526fd2)), references [#58](https://github.com/DenisZakharov2/hermes-protocol-team/issues/58)
- **validate:** legal_contour freshness is warning-only for repo content ([ca2c98d](https://github.com/DenisZakharov2/hermes-protocol-team/commit/ca2c98d72fdfe019fd303ba233419f843cb66704))
- **validators:** item-6 parity — shared invariants/config libs for bin and scripts ([002aabc](https://github.com/DenisZakharov2/hermes-protocol-team/commit/002aabc860f496f38e3a342a76799d97a31ecde3))

## [5.6.0](https://github.com/DenisZakharov2/hermes-protocol-team/compare/v5.5.1...v5.6.0) (2026-12-17)

### Features

- **signing:** item-4 opt-in signing — envelope hash, key pinning, user tools ([72fe87b](https://github.com/DenisZakharov2/hermes-protocol-team/commit/72fe87b9bb6c8b0ba46b1f431d6f706c4783ed0a))

### Bug Fixes

- **docs:** item-8 hygiene — counters, honest validation claims, deps, audit, node pin ([3f53d5b](https://github.com/DenisZakharov2/hermes-protocol-team/commit/3f53d5b551271b5b3166cac3410f5fe5069a7d03))
- **generators:** escape backslash before pipe in python README table (CodeQL incomplete-string-escaping) ([18fe582](https://github.com/DenisZakharov2/hermes-protocol-team/commit/18fe5827dbbb8f376d25b180ab027d427638ea7b))
- **generators:** item-5 validity — scan all 28 schemas, valid GraphQL/OpenAPI/Python artifacts ([c5e2e18](https://github.com/DenisZakharov2/hermes-protocol-team/commit/c5e2e189cac2f0a6c879dcbdbd2c9a862642e6ad))
- **sanitizer:** loop tag-strip to fixpoint (CodeQL incomplete-multi-character-sanitization) ([28c0b3e](https://github.com/DenisZakharov2/hermes-protocol-team/commit/28c0b3e59efbd75054e3e9e5fa226799acdc77d3))
- **security:** item-7 hardening — unified SSRF gate, fail-closed loader, sanitizer/detector/simulator ([40bc60d](https://github.com/DenisZakharov2/hermes-protocol-team/commit/40bc60df52e7a2808ea5ee9ec281cf5813526fd2)), references [#58](https://github.com/DenisZakharov2/hermes-protocol-team/issues/58)
- **validate:** legal_contour freshness is warning-only for repo content ([ca2c98d](https://github.com/DenisZakharov2/hermes-protocol-team/commit/ca2c98d72fdfe019fd303ba233419f843cb66704))
- **validators:** item-6 parity — shared invariants/config libs for bin and scripts ([002aabc](https://github.com/DenisZakharov2/hermes-protocol-team/commit/002aabc860f496f38e3a342a76799d97a31ecde3))

## [Unreleased]

### Fixed

- Документация и гигиена (handoff 2026-12-15, п.8): счётчики схем исправлены с «21» на фактические 28 (`docs/01-how-to-use.md`, `docs/03-artifacts.md`); ложные утверждения «каждый файл/пример валидируется» заменены честными «30 из 35, 5 reference-only» (`examples/README.md`, `docs/03-artifacts.md`); список схем CLI в `TECHNICAL_README.md` дополнен с 20 до всех 28; удалены битые ссылки (`docs/README.md` — два отсутствующих документа, `docs/MAINTAINERS.md` — отсутствующий `AUDIT_HANDOFF.md`); удалён неподключённый каталог `i18n/` (замороженная генерация от 2026-11-26 на 22 схемы без потребителя; источник переводов `x-i18n` в схемах сохранён); `sync-version` теперь обновляет заголовок «Новые возможности vX.Y.Z» в README синхронно с версией.
- Зависимости и пины: runtime-зависимости CLI `ajv`/`ajv-formats` перенесены из `devDependencies` в `dependencies` (production-установка `hermes-validate` больше не падает на `ERR_MODULE_NOT_FOUND`); moderate-находки `npm audit` закрыты overrides `glob` 14.0.9 и `minimatch` 11.0.13 (цепочка `@opentelemetry/auto-instrumentations-node` → … → glob/minimatch) — аудит: 0 vulnerabilities; пин Node сведён к `.node-version`: CI читает его через `node-version-file`, Dockerfile зеркалит отдельной `ARG` (Docker не читает файл в `FROM`).

- «Временная бомба» дат legal-контура в примерах (handoff 2026-12-15, п.3): `as_of_date = 2026-12-05` во всех примерах при инварианте свежести 14 дней гарантированно краснил `npm run validate` и self-test с ≈20.12.2026. Теперь свежесть — ошибка только для внешних артефактов (bin CLI по произвольному пути и stdin), а для репозиторного контента (`examples/`, `tests/fixtures/`, skill-блоки) — warning `STALE LEGAL CONTOUR`, не валящий валидацию. Структурные проверки legal_contour (пустые версия/даты, невалидная дата) остались ошибками в обоих режимах. Дублировавшийся блок инварианта сведён в общий `legalContourErrors` в обоих валидаторах; регрессионные тесты — в `tests/unit/invariants.test.mjs` и `tests/unit/cli-validate.test.mjs`.

- Безопасность целиком (handoff 2026-12-15, п.7):
  - Единый SSRF-гейт `validateSourceUrl` (`scripts/lib/source-url.mjs`) для research/legal/regulatory в обоих валидаторах: HTTPS, без userinfo, порт пуст/443 (раньше порт не проверялся нигде — `https://www.cbr.ru:22/` проходил), без IP-литералов и localhost; домены allow-list валидируются жёстче (IP/localhost в конфиге больше не легализует цели).
  - `JurisdictionLoader` — fail-closed: отсутствующий/битый профиль, IP/localhost/мусор в доменах, отсутствующий `legal_stack_ref` — throw вместо молчаливого `GLOBAL_FALLBACK` (раньше битый профиль расширялся до глобального allow-list); shipped `RU_BANKING_2026.json`: `legal_stack_ref` исправлен на путь с префиксом `memory/` (warning при каждой загрузке убран). Enforcement профильных allow-list в валидаторе по-прежнему завязан на отсутствующий в схемах `jurisdiction_profile_id` (M13, решение владельца) и не менялся.
  - Санитайзер deliverable (промежуточный, не парсерный): backtick-значения обработчиков, entity-декодирование до стабильного состояния (в т.ч. `javascript&#58;`, `java&Tab;script:`, вложенное `&#38;#58;`), fixpoint 25 вместо 5, ручной линейный сканер комментариев вместо ReDoS-регэкспа (200 КБ комментарий — миллисекунды вместо >20 с), русские инструкции в комментариях, финальный assert-скан с fail-closed откатом.
  - Детектор prompt-injection: NFKC-копия и confusable-скелет для детекции (fullwidth и кириллические/греческие омоглифы больше не маскируют паттерны), обрезка по code points без разрезания surrogate pairs.
  - Симулятор: `execFileSync` вместо шелл-строки (инъекция через имя каталога репозитория закрыта; живая проба в пути с `$(…)` — файл не создаётся, пайплайн проходит), `sanitized_user_prompt` пишется результатом детектора, а не сырым `user_prompt`; кастомный `project_id` больше не ломает mock-режим (параллельные стадии мока в `PENDING` на момент PLAN_APPROVAL).

- Валидность генераторов и покрытие схем (handoff 2026-12-15, п.5/H10): OpenAPI/GraphQL/Python/TS-генераторы больше не хардкодят 23 схемы из 28 — все сканируют `schemas/` минус явный `EXCLUDED_*` (пустой, с требованием обоснования), отсутствующая схема — fail генерации, а не молчаливый пропуск; `agent_manifest`, `execution_metrics`, `jurisdiction_profile`, `precedent` и `signed_artifact` теперь во всех семействах (28/28).
  - GraphQL: SDL проходит `buildSchema` (раньше не парсился: enum-значения с дефисами санитизируются, inline-enum'ы генерируют именованные типы вместо несуществующего `Enum`, описания стоят перед определениями, типы определений из всех схем, unions в field-позиции → JSON-скаляр, рукописные секции синхронизированы с генерируемыми именами, недостающие input-типы мутаций добавлены); `schema.json` — настоящая интроспекция вместо заглушки с пустым `types`.
  - OpenAPI: версия объявлена 3.1.0 (конструкции `const` и числовые `exclusiveMinimum` — 3.1, а не 3.0.3), все `$ref` на определения (urn/https/локальные) сводятся к локальным компонентам (висячий `StageCode` и внешний https-ref устранены), определения собираются из всех схем, `#/properties/...` в if/then инлайнятся по исходному документу; генератор самовалидирует спецификацию (ссылки разрешаются, внешних ref'ов нет).
  - Python: исправлен битый шаблон примера — `\n` в JS-шаблоне превращался в реальный перевод строки в Python-строках (`SyntaxError`), импорты приведены к фактическим именам классов (`ProjectAar`, `PrioritizationRice`), данные `create_product_strategy` — к реальным полям схем; пример теперь компилируется (`py_compile`) и исполняется (шаги добавлены в CI). Модели: 28 схем + 27 определений (merged definitions из всех схем, коллизии — ошибка).
  - TS-типы: генератор сканирует все 28 схем (было 23); `types/` остаётся локальным артефактом по решению владельца.

## [5.5.1] - 2026-12-15

### Changed

- `scripts/sanitize-prompt.mjs` → `scripts/detect-prompt-injection.mjs` (review v5.5.0 M4): имя отражает поведение — модуль детектирует injection-паттерны и нормализует ввод, но не удаляет payload. Экспорт `sanitizeUserPrompt` → `detectPromptInjection`. Поля результата переименованы честно (breaking change для потребителей, читавших `.sanitized`): `{ sanitized, wasSanitized, appliedRules }` → `{ normalized, wasModified, injectionDetected, appliedRules }`, где `normalized` — нормализованный текст с payload внутри, `wasModified` — применено хоть одно правило, `injectionDetected` — найден injection-паттерн. Обновлены тесты (`tests/unit/detect-prompt-injection.test.mjs`), скилл оркестратора и docs. Обходы детекции (кириллические омоглифы, fullwidth, разрезание surrogate pair при обрезке) этим переименованием НЕ исправлены и остаются открытым долгом M4.

### Fixed

- Атомарная запись в `scripts/sync-version.mjs` (review v5.5.0 M1): все прямые `fs.writeFileSync` заменены на обёртку `writeAtomic` (`scripts/lib/atomic-write.mjs`) — запись во временный файл со случайным суффиксом в том же каталоге (флаг `'wx'`, чтобы подложенный заранее симлинк предсказуемого `${path}.tmp` не перезаписывал чужой файл) и `fs.renameSync`. Атомарность только пофайловая: каждый файл либо старый целиком, либо новый целиком; краш в фазе записи всё ещё оставляет смешанные версии между файлами (откат — git). Уровень дерева защищает pre-flight в `sync-version.mjs`: все входы, включая заголовок новой версии в `CHANGELOG.md`, проверяются до первой записи — прогон без секции в CHANGELOG больше не переписывает десятки файлов до падения в конце. Регрессионные тесты — `tests/unit/atomic-write.test.mjs`.
- Релизный хук release-it гарантированно падал посреди релиза: `sync:version` вызывался без версии, а хук стоял в `after:bump` — до записи заголовка новой версии в `CHANGELOG.md` плагином conventional-changelog, на который `sync-version` делает пост-чек. Хук перенесён в `after:beforeRelease`, версия передаётся явно (`npm run sync:version -- ${version}`), в хук добавлены генерация Python-моделей и каталог `python/` в `git add` (версии в `python/pyproject.toml` и сгенерированных моделях иначе отставали от релиза). `types/` по решению владельца остаётся локальным артефактом (в `.gitignore`, в релизный хук не входит) — долг свежести TS-типов остаётся открытым.
- CI (PR #66): проверка `schema ↔ skill sync` подключена в job `validate` — шаг падает только при ошибках, известные 21 warning остаются видимыми и не роняют CI; добавлен скрипт `validate:skill-sync`.
- Симулятор (PR #68): `--output-dir` для wipe обязан лежать строго внутри репозитория или tmp-каталога (`scripts/lib/output-dir-guard.mjs`) — удаление корня репозитория, домашнего каталога или `/` отклоняется до запуска.

## [5.5.0] - 2026-12-14

### Added

- Per-agent/per-stage маршрутизация моделей и провайдеров: опциональные поля `model`/`provider` в `agent_manifest` (дефолт агента), в этапах `execution_plan` (override этапа) и фактические `provider` (+ `model`) в `flight_log`/`execution_metrics.stage_metrics[]` для аудита маршрута. Приоритет: этап → манифест агента → delegation рантайма → родительская сессия; поля независимы (допустимы по отдельности). Разделение ответственности моделей: одна модель готовит результат, другая (независимая) проверяет. Валидатор отклоняет пустые/пробельные значения (trim-инварианты), добавлены негативные фикстуры и unit-тесты; правила разрешения маршрута — `hermes-orchestrator` SKILL §6.2, руководство — `docs/02-team-guide.md` §10.

### Fixed

- Целостность `content_hash` подписанных артефактов: рекурсивная канонизация JSON вместо array-replacer `JSON.stringify`, который обнулял вложенные объекты на всех уровнях (подмена вложенных полей не меняла хеш); пересчитаны хеши примеров и ротирован тестовый ключ верификации (PR #63).

## [5.4.0] - 2026-12-10

### Chore

- Синхронизация версий после релиза 5.3.1: пакет, скиллы, документация, схемы и примеры приведены к одной версии.

## [5.3.1] - 2026-12-10

### Fixed

- `bin/hermes-validate.mjs` CLI: без флага `--schema` путь к файлу вырезался из аргументов и валидатор уходил читать stdin (документированный способ использования в TECHNICAL_README не работал). Добавлен регрессионный тест `tests/unit/cli-validate.test.mjs`.

### Refactor

- Убран дублированный `findRepoRoot()` из 8 скриптов (bin + 7 в `scripts/`), заменён на импорт `repoRoot` из `scripts/lib/repo-root.mjs`. Удалено ~120 строк копипасты, неиспользуемый импорт `fileURLToPath` убран.

## [5.3.0] - 2026-12-09

### Added

- Структурированные слайды `slides` в `synthesist_output` (inline-схема: `action_title`, `primary_visual` с `alt_text`, `speaker_notes`, `content_blocks` с `citation_ids`) для форматов `structured_slides_json` и `python_pptx_script`.
- Narrative frameworks `scqa` и `pitch_deck_classic` в `narrative_framework_used`, Design Playbook дополнен этими фреймворками, визуализациями funnel/cohort/tornado/regulatory timeline и требованиями accessibility.
- Reference-модуль санитизации `scripts/sanitize-deliverable.mjs` для `deliverable_content` synthesist (включая исправление регэкспа script-тегов по CodeQL: энд-теги с пробелом и атрибутами) и юнит-тесты на него.
- Чек-лист structured presentations в `quality-criteria.md` для `quality-evaluator`.

### Changed

- Версии всех скиллов команды, документации, `$id` схем, константы версии валидатора и `schema_version` в примерах приведены к 5.3.0.
- Правки согласованности версии 5.2.1 и описание финансовых продуктов в README (PR #44, #45), оставшиеся после тега v5.2.1.

### Fixed

- Битые Markdown-таблицы (`||` → `|`) в changelog скиллов и `design-playbook.md`.

### Dependencies

- `markdownlint-cli2` 0.24.1 → 0.24.2, `vitest` 5.1.1 → 5.1.2 (PR #47).
- `actions/setup-node` 7.1.0 → 7.2.0 (PR #46).

## [5.2.1](https://github.com/DenisZakharov2/hermes-protocol-team/compare/v5.1.0...v5.2.1) (2026-12-05)

### Bug Fixes

- аудит legal_contour — актуализация правового контура, версия 5.2.0 ([#42](https://github.com/DenisZakharov2/hermes-protocol-team/issues/42)) ([ddd1845](https://github.com/DenisZakharov2/hermes-protocol-team/commit/ddd1845332f7f3700985738cdf4b4eaed3c63a3b)), references [#v4](https://github.com/DenisZakharov2/hermes-protocol-team/issues/v4) [#v5](https://github.com/DenisZakharov2/hermes-protocol-team/issues/v5) [#v5](https://github.com/DenisZakharov2/hermes-protocol-team/issues/v5) [#v5](https://github.com/DenisZakharov2/hermes-protocol-team/issues/v5)
- добавить проверку существования legal_stack_ref в JurisdictionLoader ([#43](https://github.com/DenisZakharov2/hermes-protocol-team/issues/43)) ([9882282](https://github.com/DenisZakharov2/hermes-protocol-team/commit/988228252563c07c7ee323669e56bd002a51d8bc))

## [5.1.0] - 2026-12-05

### Added

- Optional hand-off `SYNTHESIS_CLARIFICATION` для уточнения ожиданий заказчика перед синтезом презентаций и отчётов (через `hermes-orchestrator`, без изменения 11 этапов MandatoryPipeline).
- Расширенный `brief_schema` (`narrative_angle`, `key_messages`, `visual_priorities`, `tone_nuance`, `require_clarification` и др.).
- Новые схемы `clarification_questions` и `clarification_answers`.
- Industry Design Playbook для banking/fintech (action titles, risk heatmaps, waterfall и т.д.).
- Reference-файлы для `research-synthesist`.
- Чек-лист качества для артефактов synthesist в `quality-evaluator`.
- Богатые примеры, включая полноценный Marp executive summary.

### Changed

- Обновлён skill `research-synthesist` до версии 5.1.0.
- Улучшены рекомендации по narrative (Pyramid Principle + 6-Act).

### Security

- Усилены требования к санитизации и цитированию в synthesist.

Все изменения backward-compatible.

## [5.0.0] - 2026-11-28

### Added

- Конституция v5.0.0 (Provenance, Jurisdiction Profiles, Observability, Flexible Pipeline)
- Схемы: `signed_artifact`, `jurisdiction_profile`, `execution_metrics`, `agent_manifest`, `precedent`
- `scripts/lib/signed-artifact.mjs` — подпись/верификация артефактов (только `node:crypto`)
- `scripts/lib/jurisdiction-loader.mjs` — загрузка профилей юрисдикций с fallback на глобальный allow-list
- `memory/domain_knowledge/jurisdictions/RU_BANKING_2026.json` — профиль банковской сферы РФ по умолчанию
- Флаги `require_signed_artifacts`, `allow_custom_pipelines`, `allow_parallel_stages` в `schemas/common/policy-config.json`
- Unit-тесты `tests/unit/signed-artifact.test.mjs` и негативные фикстуры `tests/fixtures/invalid/signed-*.json`
- Примеры `examples/signed_artifact.example.json`, `examples/jurisdiction_profile.example.json`, `examples/execution_metrics.example.json`, `examples/agent_manifest.example.json`, `examples/precedent.example.json`
- Публичный тестовый ключ верификации `memory/keys/public/agent-orchestrator-2026.pub`
- Поля гибкого конвейера в `execution_plan.schema.json`: `optional`, `parallel_group`, `skip_condition` (Constitution v5, §9 «Гибкость пайплайна»)

### Changed

- Версия протокола обновлена с 4.2.0 до 5.0.0 (`package.json`, все 7 `SKILL.md`, Конституция)
- Заменена `Hermes_Protocol_Constitution.md` на версию 5.0.0
- Обновлены README, TECHNICAL_README, SECURITY.md

### Removed

- Устаревшие session-prompt/передаточные файлы в `docs/` (block-0-1, block-2, block-3)

### Security

- Защита от подмены артефактов в общей памяти через `content_hash` и криптографическую подпись (Constitution v5, раздел 4)

Все изменения обратно совместимы с артефактами v4.2.0: новые поля и схемы опциональны, старые артефакты продолжают проходить валидацию.

## [4.2.0](https://github.com/DenisZakharov2/hermes-protocol-team/compare/v4.1.4...v4.2.0) (2026-11-26)

### Features

- P2.1 — TypeScript types from JSON Schema ([94f1016](https://github.com/DenisZakharov2/hermes-protocol-team/commit/94f101650e0964f473b433d7c84a58ee938d6303))
- P4.1 — add release-it automation with conventional changelog ([78ce688](https://github.com/DenisZakharov2/hermes-protocol-team/commit/78ce688aefe51bc4d4c8d26aca170cc8977b40d7))

Все значимые изменения проекта документируются в этом файле. Формат основан на [Keep a Changelog](https://keepachangelog.com/ru/1.1.0/), версионирование — [Semantic Versioning](https://semver.org/lang/ru/).

## [Unreleased — архив эпохи 4.2.0]

### Added

- `.nvmrc` и `.node-version` (22.22.2) — фиксация версии Node.js для менеджеров версий
- README: раздел "Локальная установка (Local setup)" с инструкциями для nvm, fnm, volta
- `bin/hermes-validate.mjs` — CLI валидатор артефактов: `npx hermes-validate <file.json> [--schema <type>] [--json] [--self-test]`
- `package.json`: добавлен `bin` entry для `hermes-validate`
- README: раздел "CLI валидатор (hermes-validate)" с примерами использования
- `scripts/simulate-pipeline.mjs` — локальный симулятор оркестратора (MVP): прогон 11 этапов MandatoryPipeline, mock-воркеры, валидация на каждом шаге, flight_log, метрики
- README: раздел "Локальный симулятор оркестратора (simulate-pipeline)" с документацией
- `scripts/check-schema-skill-sync.mjs` — проверка синхронизации Schema ↔ Skill: верификация required полей схем против контрактов скиллов
- README: раздел "Проверка синхронизации Schema ↔ Skill (check-schema-skill-sync)" с документацией
- `docker-compose.yml` — сервис `otel-collector` (Jaeger all-in-one, OTLP HTTP на 4318) и переменные `OTEL_*` для сервиса `hermes-validate`
- `implementations/telemetry/otel-spans.mjs` — OTLP-эндпоинт (`OTEL_EXPORTER_OTLP_TRACES_ENDPOINT`) и имя сервиса (`OTEL_SERVICE_NAME`) из переменных окружения
- `scripts/simulate-pipeline.mjs` — OpenTelemetry-этап через `otel-spans.mjs` на каждом из 11 этапов конвейера (no-op без настроенного collectora)
- `bin/hermes-validate.mjs` и `scripts/validate-json.mjs` — проверка подписи по флагу `require_signed_artifacts` из `schemas/common/policy-config.json` (Constitution v5, §4)
- `sync-version.mjs` автоматически синхронизирует при релизе то, что раньше правилось руками: `package-lock.json` (root + `packages[""]`), константу `VERSION` валидатора, fragment-ы `$id` схем и поля `schema_version` в примерах/контрактах (конвенция `MAJOR.MINOR.0`; подписанные артефакты с `content_hash` пропускаются), версию Конституции в README и заголовки `**Версия:**` в `skills/*/references/*.md`

## [4.1.0] - 2026-11-25

### Added

- Обязательное поле `data_origin: "untrusted"` в `schemas/research_output.schema.json` (M2 из review-hermes.md) — защита от prompt injection: research_output помечается как данные, не инструкции.
- `scripts/sanitize-prompt.mjs` — reference-модуль санитизации `user_prompt`: удаление zero-width/control chars, обнаружение инъекций (EN/RU), нормализация whitespace, обрезка до 5000 символов. Возвращает `{ sanitized, wasSanitized, appliedRules }`.
- `tests/unit/sanitize-prompt.test.mjs` — 46 unit-тестов для санитайзера.
- Папки `memory/domain_knowledge/.gitkeep`, `memory/legal_precedents/.gitkeep` для структуры памяти.

### Changed

- `skills/*/SKILL.md` (все 7): добавлены маркеры `<!-- validate-json: ... -->` во все JSON-примеры контрактов (теперь 9 блоков проходят валидацию).
- `skills/legal-compliance-counsel/SKILL.md`: эмодзи 🔴🟠🟡🟢 заменены на текст (Critical/High/Medium/Low).
- `skills/research-synthesist/SKILL.md`: эмодзи ⚠️ заменено на `[WARNING]`.
- `skills/hermes-orchestrator/SKILL.md`: ссылка на `scripts/sanitize-prompt.mjs` как reference implementation.
- `docs/schemas-reference.md`: регенерировано с новым полем `data_origin` для research_output.
- CI: `github/codeql-action` зафиксирован на полный SHA `915412ff23e8b7659517e607487dbeae018f2934` (supply-chain hygiene).

### Fixed

- `docs/code-review-2026-11-23.md`: исправлены 15 ошибок markdownlint (MD034 bare URL, MD032 списки, MD022 заголовки, MD009 trailing spaces, MD047 final newline).
- `tests/snapshot/cwd-independence.test.mjs`: ожидание обновлено на "All 9 marked skill contract blocks are valid."

## [4.0.0] - 2026-11-21

### Added

- `schemas/common/source-allowlist.json` — коммитируемая allow-list доменов для `research_output.sources[].url`. Валидатор проверяет её в CI; `npm run init:memory` создаёт только runtime-копию в `memory/domain_knowledge/sources/allowlist.json`.
- `scripts/validate-json.mjs`: инвариант `researchOutputInvariantErrors` — HTTPS, запрет userinfo, IP-литералов, loopback/link-local/private диапазонов (включая CGNAT, `fc00::/7`, `fe80::/10` и IPv4-mapped IPv6), allow-list по host после `new URL()` (точное совпадение или поддомен).
- `schemas/execution_request.schema.json`: `user_prompt` ограничен `minLength: 1`, `maxLength: 5000`; `schemas/flight_log.schema.json`: опциональный `sanitized_user_prompt` (до 5000 символов).
- `eval_request`: инварианты вложенного артефакта вызываются рекурсивно; неизвестный `artifact_type` отклоняется явно; не-JSON типы (`presentation`, `executive_summary`, `analytical_memo`, `market_research_whitepaper`) получили минимальный контракт с обязательным `project_id`.
- Негативные фикстуры Block 2: prompt-too-long, unknown artifact type, non-JSON без `project_id`, SSRF (loopback, link-local, private, CGNAT, unique-local/link-local IPv6, IPv4-mapped, `0.0.0.0`), userinfo, IP-литерал, HTTP, домен вне allow-list и lookalike-домен.
- Негативные фикстуры Block 1: пустая `stage_gate_history` при `COMPLETED_APPROVED`, одноэтапный план, `REJECTED` после финального `APPROVED`, план без утверждения, path traversal в `artifact_root`.
- `tests/fixtures/invalid/manifest.json`: поле `expectedSchemaErrorPattern` для schema-negative фикстур; self-test запускает инварианты и для них (defense-in-depth).
- Block 3: позитивные фикстуры `tests/fixtures/valid/` с манифестом; self-test проверяет их на успешное прохождение схемы и инвариантов.
- Block 3: `product_strategy` — обязательные допущения `funding_volume_rub`, `welcome_rate_share_percent`, `placement_rate_percent`, `opex_percent` и компоненты RICE (`reach`, `impact`, `confidence_percent`, `effort`, `score`).
- Block 3: инварианты `product_strategy` (blended CoF, NIM, NII, RICE) и `research_output` (уникальные `source_id`, ссылки метрик на источники, минимум один `illustrative: false` с конкретной страницей).
- Block 3, негативные фикстуры: открытая мера HIGH/CRITICAL запрещает утверждение, но разрешает `REJECTED`; `required_mitigation` из пробелов; `passed: true` с `CRITICAL`; расхождения CoF/NIM/NII/RICE; неизвестный/дублирующийся `source_id`; отсутствие первичного источника; корень раздела вместо страницы.
- Block 4: `schemas/common/quality-weights.json` — единственный нормативный источник весов качества. `QualityWeights` в общих определениях оставлен только как схема формы, без `examples`.
- Block 4: фикстуры на пустой/дублирующийся `context_artifacts`, отсутствующие счётчики и нарушение монотонности `flight_log`, эскалацию после третьей неудачной попытки, `masking_exception`, пустой/дублирующийся `target_artifacts`; позитивные фикстуры `flight_log` и BRD.
- Block 4: `schemas/common/quality-weights.json` и `schemas/common/definitions.schema.json` проверяются `strictRequired: true`; генератор документации падает при сумме отображаемых процентов ≠ 100.

### Changed

- Память в контрактах переведена на относительные пути от `memory_root`: `artifact_root` — `^cases/[A-Z0-9_]+/artifacts/$`, `lessons_indexed_to` — `^cases/[A-Z0-9_]+/$`. Валидатор дополнительно сверяет путь с `project_id`. Обновлены README, Конституция, `docs/`, все семь `skills/*/SKILL.md`, диаграммы и примеры. Ломающее изменение для потребителей контрактов.
- `scripts/init-memory.mjs` больше не изменяет `.gitignore`; шаблон структуры памяти коммитится, runtime-содержимое игнорируется. Allow-list копируется из `schemas/common/source-allowlist.json`.
- `product_strategy.schema.json` + `product_strategy.example.json`: поля `allocation_assumption` (обоснование NII/NIM для продуктов-пассивов) и `illustrative` (флаг ознакомительного характера финмодели).
- Block 3: `evaluation_report` — единственный вердикт `passed`; `critical_findings[].severity` ограничен `HIGH`/`CRITICAL`; любой `CRITICAL` блокирует передачу; `quality_threshold` остаётся полем контракта (85 — типовой пример). Из quality-доков и skills убраны статусы `PASSED`/`REJECTED`.
- Block 3: `product_strategy.example.json` пересчитан по явным допущениям: blended CoF 11.0 %, NIM 1.5 %, NII 75 000 000 руб. при объёме 5 млрд руб.; RICE хранит компоненты.
- Block 3: `research_output.example.json` содержит первичный источник `illustrative: false` с конкретной страницей; правила прослеживаемости описаны в схеме и skill исследователя.
- `skills/hermes-orchestrator/SKILL.md`: раздел «Защита от Prompt Injection и границы Tool-Use» — санитизация `user_prompt`, нормализация research query, allow-list источников Tier 1–3, запрет data exfiltration, аудит безопасности в QUALITY_AUDIT.
- `execution_plan.schema.json`: нормативный `definitions.MandatoryPipeline` — 11 этапов с фиксированным порядком, флагами `approval_required` и минимальными зависимостями. Валидатор читает список из схемы и проверяет полноту и порядок пайплайна.
- `orchestration_output.schema.json`: `stage_gate_history[].stage_code` стал обязательным. `COMPLETED_APPROVED` требует `APPROVED` на `PLAN_APPROVAL` и `FINAL_GATE`; `REJECTED` после финального `APPROVED` запрещён. Ломающее изменение для потребителей контракта.
- `vitest` обновлён до 5.1.1; конфиг переведён с удалённого `poolOptions` на `maxWorkers: 1`. Закрыты critical/moderate уязвимости `tinypool` и `@vitest/mocker`.
- Block 4: `eval_request.context_artifacts` — непустой массив уникальных `ArtifactRef` (`minItems: 1`, `uniqueItems: true`); `ArtifactRef.ref` получил `minLength: 1`. Обновлены пример, контракт `quality-evaluator`, docs и все фикстуры. Ломающее изменение.
- Block 4: `flight_log` — `SELF_HEALING` требует `self_healing_attempt`, `LEGAL_CHECKIN` — `legal_iteration`; инвариант проверяет последовательность 1→2→3 внутри `phase` и эскалацию после третьей неудачной попытки. Ломающее изменение.
- Block 4: `business_requirements.regulatory_nfr` — SLA-паттерн `^99\.9\d*%$` принимает три девятки; `data_masking_152_fz: false` требует непустой `masking_exception`. Ломающее изменение.
- Block 4: `execution_request.output_requirements` закрыт (`additionalProperties: false`), `target_artifacts` — `minItems: 1`, `uniqueItems: true`. Ломающее изменение.
- Block 4: `CHANGELOG.md` восстановлены релизные секции `[3.0.1]`/`[3.0.2]`; `_overrides_comment` содержит реальные GHSA/CVE; политика `mermaid` синхронизирована с Dependabot (`>= 12.0.0`).
- Block 4: `vitest.config.mjs` больше не исключает `scripts/` из coverage; self-test безопасно компилирует regex из манифеста.
- Версия команды повышена до `4.0.0` во всех файлах через `scripts/sync-version.mjs`.

### Breaking Changes

- Переход на относительные пути памяти (`artifact_root`, `lessons_indexed_to`) — ломающее изменение контрактов.
- Block 3 меняет контракты `evaluation_report` (enum `critical_findings.severity`, вердикт `passed`), `product_strategy` (обязательные поля финмодели и RICE) и `research_output` (прослеживаемость источников).
- Block 4 меняет контракты `eval_request` (`context_artifacts` — массив), `flight_log` (условно обязательные счётчики), `business_requirements` (`masking_exception`, SLA) и `execution_request` (закрытый `output_requirements`).

### Fixed

- `tests/fixtures/invalid/execution-request-prompt-too-long.json` содержит валидный JSON с 5001 символом вместо JS-выражения `repeat(5001)`.
- Self-test различает schema-negative и invariant-negative фикстуры: `maxLength`, `pattern: ^https://`, enum и traversal-паттерны проверяются по `expectedSchemaErrorPattern`.
- `artifact-root-traversal.json` помечен как schema-negative; инвариант на `..` сохранён как defense-in-depth.
- `scripts/sync-version.mjs`: идемпотентная работа, дедупликация таблицы `SECURITY.md`, атомарная запись; `package-lock.json` синхронизирован с `package.json`.
- CI запускает `npm test` и `npm audit --audit-level=high`; таблица поддержки `SECURITY.md` содержит одну строку на версию и одну `✅ Да`.
- Закрыт HITL-байпас: `COMPLETED_APPROVED` больше не проходит с пустой историей гейтов; план со всеми `COMPLETED` и `approval.status: PENDING` отклоняется; `REJECTED` после финального `APPROVED` запрещён.
- `artifact_root` с сегментом `..` отклоняется (path traversal).
- `npm audit --audit-level=high` — 0 уязвимостей.
- Унифицирована версия Node.js: `>=22.22.2` везде (package.json engines, README badge, README текст, CI workflow).
- `docs/01-how-to-use.md`: добавлены русские эквиваленты в скобках для ключевых англицизмов (Stage-Gate HITL, Self-Healing, DAG, AAR, Triple-Gate, First-Time Right Rate) при первом упоминании.
- Block 3: юридический инвариант больше не отклоняет `REJECTED` при `HIGH`/`CRITICAL` + `OPEN`; проверяется, что утверждающие статусы не используются, а `required_mitigation` непуст после `trim()`.
- Block 3: `passed: true` больше несовместим с `CRITICAL` finding; пример и контракт `quality-evaluator` очищены от `MEDIUM` в `critical_findings`.
- Block 3: финансовый пример сходится арифметически; `illustrative: true` не отключает проверки CoF/NIM/NII и RICE.
- Block 3: `source_id` метрик обязан ссылаться на существующий источник; добавлен первичный источник с конкретной страницей.
- Block 4: после ошибки отсутствующего `project_id` в `examples/` больше не печатается `OK` для того же файла; итоговый exit code остаётся 1.
- Block 4: `README.md` — опечатка «памяти команд» → «памяти команды»; `docs/01-how-to-use.md` — `88.5` вместо `88,5`.
- Block 4: `sync-version` получил snapshot-тест на отсутствие заголовка версии в `CHANGELOG.md`; сообщения «already-current» и «pattern-not-matched» уже разделены (пункт аудита устарел).

## [3.0.2] - 2026-11-14

### Added

- `tests/snapshot/sync-version.test.mjs` — snapshot-тесты для `scripts/sync-version.mjs`: patch/minor/major bump, обновление `SECURITY.md`, `package-lock.json` и error cases. Добавлены `vitest.config.mjs` и `tmp-promise`.
- `WORK_PLAN_v2.md` — план работ по аудиту.

### Changed

- GitHub Actions (`actions/checkout`, `actions/setup-node`) закреплены на полные SHA коммитов для защиты supply-chain.
- Версия синхронизирована до `3.0.2` во всех 21 файле через `scripts/sync-version.mjs`; post-validation прошла.

## [3.0.1] - 2026-11-14

### Added

- `--self-test` в `scripts/validate-json.mjs` и декларативный манифест `tests/fixtures/invalid/manifest.json`; 10 негативных фикстур для DAG, качества, юридических рисков, Stage-Gate и `project_id`.
- `QualityWeights` в `schemas/common/definitions.schema.json` и генерация таблицы весов в `docs/04-quality.md` из единого определения.
- `.npmrc` с `engine-strict=true`; CI использует кэш `setup-node`.
- `product_strategy`: `allocation_assumption` и `illustrative` для обоснования NII/NIM пассивных продуктов.
- Раздел «Защита от Prompt Injection и границы Tool-Use» в скилле `hermes-orchestrator`.
- Пометка о планируемом переходе на настраиваемый `memory_root` в `docs/MAINTAINERS.md` (v3.1.0).

### Changed

- `scripts/sync-version.mjs`: таблица `SECURITY.md` обрабатывается как данные (дедупликация, upgrade/downgrade, без ложных «pattern not found»), добавлена пост-проверка `npm run validate:json`.
- `scripts/generate-docs.mjs` падает, если для схемы нет маппинга агента; `check-mermaid` сканирует inline-диаграммы в Markdown.
- CI получил фильтр push-веток, concurrency, timeout и проверку единственной строки `✅ Да` в `SECURITY.md`.
- `init-memory`: исправлено дерево каталогов и `.gitkeep`; правила `.gitignore`.
- `dependabot.yml`: игнорируются мажорные обновления `mermaid` начиная с 12.
- Node.js унифицирован до `>=22.22.2`; в `docs/01-how-to-use.md` добавлены русские эквиваленты ключевых терминов.
- Описание репозитория и документация tooling приведены в соответствие с фактическими требованиями; версия синхронизирована.

### Fixed

- NaN-guard для суммы весов и `overall_score`; `minItems: 1` для `compliance_audit` и `minLength: 1` для `required_mitigation`.
- `sync-version`: экранирование точек через `replaceAll`, `JSON.parse`/`JSON.stringify` для bump версии, идемпотентность.
- `CurrencyAmount` получил `minimum: 0`.
- Удалён мёртвый код self-test.

## [3.0.0] - 2026-11-10

Ломающий релиз: изменены JSON-контракты (`stage_code` и `depends_on` в `execution_plan`,
`status` у этапа, обязательный `project_id` в `research_output`, `mitigation_status` в юридическом
заключении, общие определения через `$ref`). По правилам SemVer это major-версия.

### Added

- `execution_plan.schema.json`: обязательные `stage_code` и `depends_on`; 11 стабильных кодов этапов. Пример плана покрывает полный DAG, валидатор проверяет уникальность `stage_code`, непрерывность `stage_id` и корректность зависимостей.
- `flight_log.schema.json`: счётчики `self_healing_attempt` и `legal_iteration` (0–3) для фиксации итераций доработки.
- `scripts/validate-json.mjs` проверяет регламентные инварианты: формула `overall_score` с допуском 0.05, согласованность `passed` с порогом, агрегацию `overall_risk_score`, связку `approved_by_human` с вердиктом, вложенный артефакт в `eval_request` и совпадение `project_id`. Все схемы компилируются заранее через единый Ajv с общей схемой определений.
- `scripts/validate-json.mjs` проверяет полные JSON-контракты в `skills/*/SKILL.md`, помеченные `<!-- validate-json: <schema> -->`; сокращённые шаблоны с плейсхолдерами остаются вне проверки.
- `legal_compliance_report.schema.json`: поле `mitigation_status` (`OPEN`/`DONE`), `judicial_precedent` может быть `null` вместо заглушки.
- `research_output.schema.json`: обязательный флаг `illustrative` для учебных источников.
- Раздел `## Learned Guardrails` во всех 7 `skills/*/SKILL.md` — единый якорь для переноса `skill_patches` из `project_aar.json`.
- `examples/project_final_review.example.md` — Markdown-шаблон итогового отчёта AAR с разделами из `docs/05-aar.md` §4 на данных сквозного проекта `SAV_DEP_2026_01`.
- Ссылка на шаблон итогового отчёта из `docs/03-artifacts.md` §3 и `examples/README.md`.
- `mermaid` и `jsdom` в `devDependencies`; `scripts/check-mermaid.mjs` разбирает диаграммы настоящим `mermaid.parse` и роняет сборку на синтаксической ошибке.
- npm-скрипт `generate:docs`; в `docs/schemas-reference.md` введены маркеры `<!-- BEGIN/END GENERATED -->`, генератор переписывает только содержимое между ними и не трогает заголовок страницы.
- CI-job `docs`: после `npm run generate:docs` проверяется, что справочник не расходится с репозиторием (`git diff --exit-code`).
- `scripts/sync-version.mjs` синхронизирует версию также в `docs/03-artifacts.md`, `docs/legal-stack.md`, `docs/MAINTAINERS.md`, `SECURITY.md`, `package-lock.json` и общих определениях; файлы, где шаблон не совпал, перечисляются в отчёте и дают ненулевой код выхода.
- Валидатор проверяет единый `project_id` во всех 21 примере и блокирует `mitigation_status: OPEN` при риске `HIGH`/`CRITICAL`.
- `product_strategy.schema.json`: `not_applicable_reason` обязателен, если хотя бы одна регуляторная проверка помечена `NOT_APPLICABLE`.
- `.github/CODEOWNERS`: назначены владельцы `Hermes_Protocol_Constitution.md` и `scripts/`.

### Changed

- Сквозной пример `SAV_DEP_2026_01` переведён в успешную концовку `COMPLETED_APPROVED`: все 11 этапов плана завершены, `stage_gate_history` содержит только реальные `PLAN_APPROVAL` и `FINAL_GATE`, финальный пакет полный, `project_aar` присутствует.
- Ставки в `product_strategy` приведены к процентным пунктам: `base_rate_percent`, `welcome_rate_percent`, `mgs_percent`; финмодель использует `projected_nim_percent` и `cof_cost_of_funds_percent`. Приветственная ставка 14 % при базовой 10 % укладывается в разрыв 4 п.п.
- `regulatory_guardrails` поддерживает `NOT_APPLICABLE` с пояснением `not_applicable_reason`: для вклада ПСК и МПЛ не применяются, проверяется МГС.
- `evaluation_report.example.json` показывает успешный аудит: балл 88.5, `passed: true`, находка ссылается на реальное поле BRD.
- `legal_compliance_report.example.json`: риск `MEDIUM` без открытых `HIGH`, `mitigation_status: DONE`, без вымышленного номера судебного акта.
- `research_output.example.json`: конкретные страницы источников с `illustrative: true`; ставки согласованы со стратегией.
- `execution_plan.schema.json`: `status` обязателен для каждого этапа.
- Все 21 рабочая схема ссылаются на общие `definitions` (Draft-07) по URN: `ProjectId`, `TaskId`, `EvalId`, `AgentId`, `RiskLevel`, `TimestampISO`, `ArtifactRef` и другие. Копипаста enum'ов и паттернов удалена.
- `definitions.schema.json`: `$defs` заменён на `definitions`, `ContactInfo` удалён, enum'ы выровнены с рабочими схемами (`ExecutionStatus`, `StageGateVerdict`, `LegalStatus`, `OutputFormat`, `VersionString`). Добавлены `TargetWorker` и `SourceTier` — 24 определения, дублирующиеся enum'ы `target_worker` и `TIER_*` убраны из схем.
- `research_output.schema.json`: обязательный `project_id`; `SourceId` использует единый паттерн `^SRC_[A-Z0-9_]+$`.
- `orchestration_output.schema.json`: `final_package` обязателен только для `COMPLETED_APPROVED` и `PENDING_HUMAN`; `project_aar` — только для `COMPLETED_APPROVED` и запрещён для остальных статусов.
- Память сведена к одной трёхуровневой модели: процедурная (`skills/`, `schemas/`), эпизодическая и память прецедентов (`/memory/cases/{project_id}/`, подраздел `/memory/legal_precedents/`), семантическая (`/memory/domain_knowledge/`). Явно указано, кто пишет в каждый каталог: `hermes-orchestrator` после AAR, `legal-compliance-counsel` и сопровождающий домена.
- Stage-Gate: один `execution_plan.json` утверждается на старте; повторное утверждение — только финальный пакет, эскалации и этапы с `approval_required: true`. Параллелизм ограничен подзапросами `research_plan.json` и явными зависимостями `depends_on`.
- Self-Healing использует коды `LEGAL_CONCEPT`, `LEGAL_BRD`, `LEGAL_SYNTHESIS`; цикл запускает `hermes-orchestrator`, а `quality-evaluator` только возвращает отчёт.
- `project_aar.schema.json`: поле `section` зафиксировано как `const: "Learned Guardrails"`; агент-владелец патча определяется полем `agent_id`. Имена `Learned BA/Product/Legal/Research/Synthesis/Evaluation Guardrails` в скиллах заменены на единое `## Learned Guardrails`.
- Назначены владельцы `it_landscape.json` (`hermes-orchestrator`, сбор из `execution_request` и входа Заказчика) и `regulatory_checklist.json` (`legal-compliance-counsel`, на `LEGAL_CONCEPT`); `business-analyst` — потребитель обоих файлов.
- Заголовки скиллов приведены к виду `## 1. Роль` без жирного начертания; языковые формулировки унифицированы («пороги качества», «воркер», «передачей человеку», «скиллов», «трёхуровневый»).
- Решение по абсолютным путям `/memory/...` в полях `artifact_root` и `lessons_indexed_to` контрактов 2.2.x зафиксировано в `docs/03-artifacts.md` §5: переход на относительный путь — отдельный минорный релиз.
- CI переведён на Node 22; привилегированный триггер `pull_request_target` удалён.
- `docs/03-artifacts-generated.md` удалён: каталог артефактов и справочник схем больше не дублируют друг друга, канон — `docs/03-artifacts.md` плюс генерируемый `docs/schemas-reference.md`.
- `SECURITY.md`: режим `securityLevel` приведён в соответствие с кодом (`strict`), добавлена строка поддержки текущей версии.
- `.github/FUNDING.yml` переписан на валидные ключи GitHub (`github`, `custom`).
- `docs/MAINTAINERS.md`: список топиков синхронизирован с фактическим набором репозитория, каждый топик задаётся отдельным флагом `--add-topic`.
- `markdownlint-cli2` обновлён до 0.24.0; конституция и шаблоны примеров включены в линтинг, убрано необоснованное исключение конституции из конфига.
- Обновлены числа в `README.md`, `docs/01-how-to-use.md` и `docs/03-artifacts.md`: 21 пример, 21 контрактная схема и 1 общий файл определений.

### Fixed

- JSON-контракты в скиллах `quality-evaluator`, `product-manager` и `legal-compliance-counsel` приведены к схемам: добавлен `project_id`, обновлены ставки и юридические поля, убрана заглушка `XXXX`.
- Для вклада убраны неприменимые проверки ПСК: исправлены `docs/01`, `docs/02`, `research_task`, `regulatory_checklist`, `business_requirements` и `project_aar`; МГС и раскрытие ставки остаются.
- `synthesist_output.schema.json`: убран дублирующий `type: object`, поля `visualization_specs.items` описаны (`type`, `title`, `source`).
- `ContactInfo` удалён из общих определений; абсолютные пути `/memory/...` в `artifact_root` и `lessons_indexed_to` оставлены в контракте 2.2.x и явно задокументированы в `description`.
- Примеры приведены к инвариантам: `legal_compliance_report` (`overall_risk_score: HIGH`), `eval_request` (валидный `regulatory_nfr`), `orchestration_output` (без `project_aar` при `PENDING_HUMAN`), `research_output` (`project_id`).
- `scripts/init-memory.mjs` создаёт документированные подкаталоги памяти (`domain_knowledge/{regulatory,nfr_profiles,templates}`, `legal_precedents/{vs_rf,as_rf,ks_rf}`) и `.gitkeep` в листьях; шаблон памяти коммитится, содержимое — нет. Убрана устаревшая подсказка про `package.json`, исправлена орфография «трёхуровневая».
- Диаграммы DAG и Self-Healing приведены в соответствие с текстом: добавлены обычный и юридический циклы доработки (правка владельцем → Legal Check-in → аудит), успех ведёт через `FINAL_GATE`, база счётчика Self-Healing задана явно (0, первичное падение не входит в лимит; 3 неудачных цикла доработки → `ESCALATED`).
- Юридический контур: 102-ФЗ исправлен на закон об ипотеке, банковская тайна отнесена к ст. 26 395-1-ФЗ; добавлен канонический перечень `docs/legal-stack.md`; перечни в скиллах и `docs/` синхронизированы, правило маскирования карт и секретов отделено от привязки к 102-ФЗ.
- Changelog скиллов больше не заявляет «добавлены Learned Guardrails» для версии 2.1.0: запись 2.1.0 приведена к фактическому содержанию, текущее изменение внесено строкой `Unreleased`.
- `additionalProperties: false` возвращён на корень схем `it_landscape`, `regulatory_checklist` и `synthesist_output` — контракты снова закрыты от лишних полей (запись 2.2.0 уточнена: на момент релиза флаг был снят только с двух схем из трёх).
- `npm audit`: 0 уязвимостей (было 1 high / 3 moderate / 3 low) — обновлены `markdownlint-cli2`, `mermaid`, `jsdom`, а также транзитивные `fast-uri`, `katex` и `re2js`; устаревшее ограничение `undici` снято.
- Убрана ложная формулировка в `CHANGELOG.md` про `additionalProperties` и продублированная запись про `examples` в схемах.
- `examples/README.md` больше не предлагает несуществующую команду `ajv` CLI — только `npm run validate`.
- `quality-evaluator` больше не объявляет управление циклом Self-Healing: цикл открывает и ведёт `hermes-orchestrator`.
- В `docs/diagrams/memory-hierarchy.mmd` исправлен номер закона (`395-1` вместо `395-I`); `quality-gates.mmd` приведён к базе счётчика и узлу `FINAL_GATE`.
- ASCII-DAG в конституции приведён к схеме цикла «правка владельцем → Legal Check-in → аудит».
- В шаблонах скиллов `business-analyst`, `multi-source-researcher` и `research-synthesist` добавлены обязательные поля; JSON-блок синтеза снова разбирается как валидный JSON.
- `flight_log.example.json` фиксирует итерации Self-Healing и Legal Check-in, заявленные в AAR и итоговом отчёте.
- Исправлены ссылки на артефакты в `examples/project_final_review.example.md`.
- Убраны висячие пробелы в `docs/legal-stack.md` (`git diff --check` чист).

## [2.2.0] - 2026-11-06

### Added

- `CODEOWNERS` — владельцы кода для обязательного ревью критических путей (схемы, скиллы, примеры, docs, CI)
- `dependabot.yml` — еженедельные обновления npm (devDependencies) и GitHub Actions с игнором мажорных версий `mermaid` (`>= 12.0.0`) и `markdownlint-cli2@1`
- `scripts/init-memory.mjs` — инициализация структуры трёхуровневой памяти (`memory/cases`, `memory/domain_knowledge`, `memory/legal_precedents`) + `npm run init:memory`
- `schemas/common/definitions.schema.json` — 22 переиспользуемых определения типов (ProjectId, AgentId, RiskLevel, CurrencyAmount, SourceId, CourtRef и др.)
- `scripts/generate-docs.mjs` — автогенерация справочников из JSON-схем (`docs/03-artifacts-generated.md`, `docs/schemas-reference.md`)
- Changelog в каждом `skills/*/SKILL.md` для отслеживания версий скиллов
- Badges в `README.md` (version, license, node, validation status)
- `examples` в ключевых JSON-схемах (`project_id`, `task_id`, `eval_id`, `timestamp`, `version`)

### Fixed

- CI workflow перенесён из `ci/validate.yml` в `.github/workflows/validate.yml` (активен на push/PR)
- `$id` во всех 21 JSON-схеме заменены с `raw.githubusercontent.com` на URN `urn:hermes-protocol:schemas:...`
- Убран `additionalProperties: false` с корня схем `it_landscape` и `synthesist_output` (`regulatory_checklist` сохранил его)
- Созданы Issue templates (`bug_report.yml`, `feature_request.yml`) и PR template
- Node.js в CI обновлён с 20 (deprecated) на 22 LTS
- `package.json`: добавлены `repository`, `bugs`, `homepage`, `license`, `keywords`
- `markdownlint` конфиг усилен: включены критичные правила, отключены ломающие (MD013, MD026, MD036, MD044, MD060), исключены legacy-файлы
- `README.md` полностью рефакторен: убрано дублирование с Конституцией, оставлены badges, quick start, структура, ссылки
- `SECURITY.md` расширен: SLA (48h/7d/30d), scope (in/out), best practices, disclosure policy
- `.gitignore` расширен: `.env*`, secrets, IDE, build, coverage, `memory/`
- Исправлены примеры: `orchestration_output.example.json` (полный stage_gate_history), `eval_request.example.json` (валидный `context_artifacts.ref`)

### Changed

- Версия команды повышена до `2.2.0` (package.json, все SKILL.md, Constitution, README)
- `README.md` теперь entry-point, подробные правила — в `Hermes_Protocol_Constitution.md`
- Dependabot настроен на авто-PR для зависимостей и Actions

## [2.1.0] - 2026-10-18

### Added

- Схемы `execution_plan`, `project_aar`, `research_plan`, `agent_tuning_log` и `flight_log` с примерами.
- Индекс документации `docs/README.md` и каталог примеров `examples/README.md`.
- CI-шаблон `ci/validate.yml` и локальная проверка `npm run validate`: JSON-схемы, Mermaid-диаграммы и Markdown.
- `SECURITY.md`, `CHANGELOG.md`, PR-template и `docs/MAINTAINERS.md`.

### Fixed

- Все 5 Mermaid-диаграмм приведены к валидному синтаксису.
- `business_requirements.example.json` проходит собственную схему (`project_id`).
- Восстановлена таблица матрицы качества в Конституции.
- Исправлены якоря оглавления `docs/01-how-to-use.md`.
- Устранены иероглифы, гомоглифы и иноязычные вставки в документации и примерах.
- Синхронизированы версии скиллов (`2.1.0`), состав команды и перечни артефактов.
- `evaluation_report`: `overall_score` согласован с взвешенной формулой (78,5).
- `orchestration_output`: `project_aar` требуется только для `COMPLETED_APPROVED`; `deliverable_presentation` заменён на `synthesist_output`.

### Changed

- Версия команды повышена до `2.1.0`.

## [2.0.0] - 2026-10-17

### Added

- Глобальная Конституция непрерывного развития Hermes Protocol.
- 7 скиллов агентов (оркестратор и 6 воркеров).
- 16 JSON-схем и 14 примеров сквозного проекта `SAV_DEP_2026_01`.
- Руководство Заказчика, справочник команды, каталог артефактов, описание качества и AAR.
- Mermaid-диаграммы архитектуры, DAG, памяти, качества и Self-Healing.
- Лицензия MIT, CONTRIBUTING, CODE_OF_CONDUCT и issue-шаблоны.
