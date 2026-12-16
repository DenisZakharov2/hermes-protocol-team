# Code Review: Hermes Protocol Team (v5.5.0)

**Репозиторий:** <https://github.com/DenisZakharov2/hermes-protocol-team>
**Версия на момент ревью:** 5.5.0 (`main` = `1f8a4d6`)
**Дата ревью:** 15 декабря 2026
**Объект:** операционная документация мультиагентной команды (7 агентов), JSON Schema контракты (28 схем), валидаторы (`scripts/validate-json.mjs`, `bin/hermes-validate.mjs`), reference-библиотеки (подписи, санитизация, юрисдикции), скиллы, примеры, CI/CD, Docker, генераторы артефактов.
**Методология:** три параллельных статических обзора по зонам (валидатор/безопасность; CI/генераторы/Docker; схемы/скиллы/документация), живая перепроверка каждого критичного утверждения запусками кода, сверка с предыдущим обзором v4.0.0 (`docs/code-review-2026-11-23.md`), проверка PR #63 (`content_hash`) и PR #64 (per-agent model/provider).

---

## 1. Executive Summary

Репозиторий заметно вырос с v4.0.0: добавлены unit/integration-тесты, reference-санитизаторы, CLI-валидатор, симулятор пайплайна, генераторы OpenAPI/GraphQL/Python/TS-типов, Docker/OTel, подписанные артефакты, многопрофильные юрисдикции и маршрутизация моделей по агентам (PR #64). Базовая гигиена сильная: `npm run validate` зелёный, CI гоняет тесты и аудит, CodeQL включён, ветка `main` защищена обязательным check `validate`.

Вместе с тем обзор нашёл **системную проблему в reference-реализациях**, а не в спецификации: эталонный CLI-валидатор отстаёт от скриптового, подпись не покрывает поля конверта артефакта, санитизатор deliverable обходится пересборкой тегов. Именно reference-код агенты копируют в рантайм, поэтому эти находки важнее документационных.

**Критических находок нет.** высоких — 10 (см. §4.1), из них 7 закрыты фиксами в сопровождающем PR, 3 требуют решений владельца (подпись конверта, достижимость tier-2 маршрутизации, покрытие генераторов).

**Общая оценка:** 8.0/10. Спецификация и контрактный слой — production-grade; reference-инструментарий требует усиления именно в местах, где он служит образцом для рантайма.

---

## 2. Сильные стороны

- **Строгие контракты:** все 28 схем с `additionalProperties: false` на верхнем уровне, `AgentId`/`StageCode`/`ProjectId` вынесены в общие определения и переиспользуются через `$ref`.
- **PR #63 закрыл вложенные поля в `content_hash` корректно** для данных из `JSON.parse` (рекурсивная сортировка ключей, стабильность, регрессионный тест на вложенную подмену).
- **SSRF-гейт research-пути** выполнен сильно: WHATWG URL-парсинг, запрет любых IP-литералов, userinfo, localhost, allow-list с границей по точке; фикстуры покрывают CGNAT/link-local/ULA/mapped-IPv6/lookalike.
- **CI:** least-privilege `permissions`, экшены запинены по SHA, `npm audit --audit-level=high`, проверка свежести генерируемых файлов, CodeQL security-extended.
- **PR #64 в ядре реализован верно:** поля `model`/`provider` на этапе и в манифесте, приоритет этап → агент → delegation одинаково сформулирован в схеме, скилле оркестратора и `docs/02-team-guide.md` §10.

---

## 3. Статус предыдущего обзора (v4.0.0, 2026-11-23)

| Пункт | Статус в v5.5.0 |
|---|---|
| M1 unit-тесты инвариантов | Закрыт (`tests/unit/`, 180+ тестов в CI) |
| M2 reference-санитизатор prompt | Закрыт (`detect-prompt-injection.mjs`, ранее `sanitize-prompt.mjs`); остаток — детектор, а не удалятор (M4 — переименование полное, включая поля результата; обходы детекции остаются открытым долгом) |
| M3 скан чужих `cases/` в свободных полях | Всё ещё открыт |
| L1 `.nvmrc` | Закрыт |
| L2 IDN/homograph в allow-list | Закрыт документацией политики + punycode через `new URL()` |
| L3 чекер schema↔skill в CI | Частично: скрипт есть, но мёртв (M3) |
| L4 tolerance в конфиге | Закрыт (`policy-config.json`) |
| CLI `hermes-validate` | Частично: существует, но разошёлся со скриптовым валидатором (H2) |
| Локальный симулятор | Частично: flight_log не соответствовал схеме (H7) |
| Подписанные артефакты | Частично: конверт не подписан (H1), enforcement опционален (M12) |
| TS-типы из схем | Закрыто по покрытию: 28 из 28 (handoff п.5); по-прежнему вне CI и локальный артефакт по решению владельца |
| Стандартизация flight_log | Закрыт и расширен PR #64 |

---

## 4. Находки

### 4.1. High

| ID | Проблема | Где | Статус |
|---|---|---|---|
| H1 | `content_hash` и подпись покрывают только внутренний `artifact`, но не поля конверта (`trust_level`, `producer_agent_id`, `produced_at`, `parent_hashes`, `artifact_type`). Подмена конверта проходит верификацию, а `trust_level` эхом возвращается как вердикт — живой пробой подтверждено: после подмены всех полей `valid: true`, `signed-and-verified` | `scripts/lib/signed-artifact.mjs:52,67`; дубли в обоих валидаторах | **Открыто — нужно решение владельца** (план в §7) |
| H2 | `bin/hermes-validate.mjs` — устаревшая копия валидатора: нет PR #64 trim-инвариантов, `agent_manifest`/`regulatory_checklist`/`execution_metrics`, legal_contour и `source_url` проверок, clarification-типов. Два blank-фикстуры PR #64 получают `Valid`, exit 0 | `bin/hermes-validate.mjs` (комментарий «copied from validate-json.mjs») | Исправлено в PR: инварианты перенесены, паритет-тест добавлен; полная дедупликация в общую библиотеку — долг |
| H3 | `sanitizeDeliverable` обходится: `<scr<script>ipt>` пересобирается в `<script>`, некавычечные `onerror=…`/`onload=…` не трогаются, незакрытый `<script>` проходит, entity/control-обфускация `javascript:` не ловится | `scripts/sanitize-deliverable.mjs` | Исправлено в PR промежуточно (fixpoint, unclosed, unquoted, entity-decode) + регрессионные тесты; полноценно нужен парсерный санитайзер |
| H4 | Утверждение «All 35 examples are valid and covered» было ложным: 7 файлов печатали `NO SCHEMA` и пропускались, реально валидировались 28 из 35 | `scripts/validate-json.mjs` (цикл примеров) | Исправлено в PR: варианты валидируются (30/35), 5 reference-only перечислены явно с причинами; контракты для них — открытое решение |
| H5 | Нет `.dockerignore`; `COPY . .` после `npm ci` перезаписывает чистую установку хостовыми `node_modules` (369 МБ), `.venv`, `.git` и runtime-данными `memory/cases/` | `Dockerfile:10` | Исправлено в PR (`.dockerignore`, `USER node`) |
| H6 | CI freshness-check не покрывал 3 из 5 выходов `generate-docs` и `docs/schema.json`; `generate:types` в CI не запускается (а `types/` в `.gitignore`) | `.github/workflows/validate.yml:100` | Исправлено в PR для трекающихся файлов; судьба `types/` — открытое решение |
| H7 | `simulate-pipeline`: `rmSync(outputDir, {recursive:true})` без проверок, `project_id` из входного JSON напрямую в `path.join` (traversal), flight_log entries без обязательных `duration_ms`/`tokens_used`/`model` | `scripts/simulate-pipeline.mjs:414,434,176` | Исправлено в PR (гарды + валидные entries + `execution_metrics.json`) |
| H8 | `generate-types.mjs` — cwd-относительные пути и `warn+continue` при отсутствующей схеме: из чужого каталога молча exit 0 и stray `types/` | `scripts/generate-types.mjs:14-15,117` | Исправлено в PR (repoRoot + hard fail) |
| H9 | Tier-2 маршрутизации PR #64 («манифест агента») недостижим: `owner_agent` этапа — только штатные `AgentId`, а манифесты по конвенции есть только у внешних агентов, которые владельцем этапа быть не могут | `execution_plan.schema.json:176`, `agent_manifest.schema.json:18`, скилл оркестратора §6.2 | **Открыто — дизайн-решение** |
| H10 | Генераторы OpenAPI/GraphQL/Python/TS захардкодили список из 23 схем; отсутствуют `agent_manifest`, `execution_metrics`, `jurisdiction_profile`, `precedent`, `signed_artifact` — включая обе схемы PR #64. В GraphQL заголовок до сих пор говорил `Version: 4.2.0` | `scripts/generate-*.mjs` (списки) | **Закрыто** (handoff п.5): все четыре семейства сканируют `schemas/` минус явный пустой `EXCLUDED_*` с обоснованием; SDL проходит `buildSchema`, OpenAPI самовалидирует ссылки и объявлен 3.1.0; `types/` по решению владельца — локальный артефакт (не в git) |

### 4.2. Medium

| ID | Проблема | Где | Статус |
|---|---|---|---|
| M1 | `sync-version.mjs` пишет ~20 файлов напрямую без атомарности/отката; проверки после записи; краш посредине оставляет смешанные версии | `scripts/sync-version.mjs` | Частично смягчено — все записи через `writeAtomic` (случайный tmp-суффикс + `'wx'` + rename, `scripts/lib/atomic-write.mjs`; атомарность только пофайловая) + pre-flight проверка всех входов (включая заголовок CHANGELOG) до первой записи. Краш в фазе записи по-прежнему оставляет смешанные версии между файлами (откат — git); атомарности по дереву нет |
| M2 | `.release-it.json`: `after:bump` регенерировал не всё и делал `git add -A`; `before:init` без тестов | `.release-it.json:34-36` | Частично исправлено в PR (`sync:version` + OpenAPI/GraphQL, явный `git add`, `npm test`); Python-модели в релиз не включены (нужен venv с codegen) |
| M3 | `check-schema-skill-sync.mjs` нигде не подключён (нет скрипта в package.json, нет CI), никогда не сравнивает required-поля, на живом дереве даёт 21 warning и exit 0 — ложная уверенность | `scripts/check-schema-skill-sync.mjs`, TECHNICAL_README | Документация в PR исправлена на честную; сам инструмент — подключить+дописать или удалить |
| M4 | `sanitizeUserPrompt` не удаляет найденный injection-текст, а только ставит флаги: потребитель, форварднувший `.sanitized`, получает payload как есть. Плюс обходы кириллицей/омоглифами, разрезание surrogate pairs на обрезке | `scripts/detect-prompt-injection.mjs:90-147` | Частично — решением владельца выбран detector без redaction, переименование полное: модуль, экспорт (`sanitizeUserPrompt` → `detectPromptInjection`) и поля результата (`sanitized/wasSanitized` → `normalized/wasModified/injectionDetected`). Обходы частично закрыты позже (handoff п.7): NFKC-копия и confusable-скелет для детекции (кириллическая «о», fullwidth), обрезка по code points без разрезания surrogate pairs; остаточный долг — омоглифы вне карты скелета, leet/внутрисловные пробелы |
| M5 | JurisdictionLoader: path traversal через `profileId` (`../secret` читается), дефолты от cwd молча откатывают на глобальный allow-list, кэш отдаётся по ссылке (мутируется), singleton игнорирует последующие options, `isHostAllowed` падает на не-строках | `scripts/lib/jurisdiction-loader.mjs` | Исправлено в PR; позже (handoff п.7) — fail-closed: битый/отсутствующий профиль и домены-мусор (IP, localhost) — throw вместо GLOBAL_FALLBACK, `legal_stack_ref` отсутствующего файла — throw, shipped `RU_BANKING_2026.json` ref исправлен на `memory/…` |
| M6 | CLI-парсер `bin/`: висячий `--schema` молча игнорировался, дублирующий — второй value становился именем файла, неизвестные флаги трактовались как пути, неизвестная схема в не-JSON режиме — молча exit 3 | `bin/hermes-validate.mjs` (main) | Исправлено в PR (строгий парсер + тесты) |
| M7 | Канонизация PR #63: для library API `undefined`/`NaN`/`Date`/`Map` коллизировали или роняли стек; `verifySignedArtifact` принимал неподписанный артефакт как доверенный | `scripts/lib/signed-artifact.mjs` | Исправлено в PR (throw на не-JSON типах, подпись обязательна для `valid`) |
| M8 | Семантика unknown-key расходится в трёх реализациях; фикстура `signed-hash-mismatch` одновременно била по хешу и ключу, а манифест это маскировал | lib + оба валидатора | Частично исправлено (фикстура изолирована, per-file загрузка ключей); единая политика no-keys — открыта |
| M9 | У `execution_metrics` не было инварианта: пробельные `model`/`provider` в `stage_metrics` проходили оба валидатора | `scripts/validate-json.mjs` invariantChecks | Исправлено в PR (+ фикстура, StageCode через `$ref`) |
| M10 | Дрейф версий: `VersionString` example 5.2.0 (ушёл в Python-модели), tracer OTel 5.0.0, GraphQL 4.2.0, snapshot 5.4.0, счётчики «21 схема» в TECHNICAL_README, битые `npx simulate-pipeline`/`npx check-schema-skill-sync` в доках | разные файлы | Исправлено в PR |
| M11 | Маршрутизация PR #64 отсутствует в Конституции, TECHNICAL_README и всех worker-скиллах; §7.1 оркестратора противоречит §6.2 (нет `provider` в таблице/примере) | Конституция §6, скиллы | Открыто (документационный долг) |
| M12 | Подписанность опциональна и частична: при `require_signed_artifacts: true` валидатор проверяет только уже обёрнутые артефакты; `artifact_type` enum покрывает 10 из 28 типов; пример противоречит скиллу в том, кто подписывает | `policy-config.json:14`, `signed_artifact.schema.json:18` | Открыто — политика |
| M13 | Документированное поле `jurisdiction_profile_id` не существует ни в `execution_request`, ни в `execution_plan` (обе схемы `additionalProperties: false`) — носителя у профиля нет | `jurisdiction_profile.schema.json:5`, Конституция, скилл | Открыто (добавить опциональное поле или исправить тексты) |

### 4.3. Low / Info

- **Регрессия экранирования в `generate-docs.mjs`** (коммит `40283c6`): `&`/`&lt;`/`&gt;` заменены на identity-замены, а `>` — на `&`; в опубликованной таблице было буквально `#/definitions/<Type&.`. Это два открытых CodeQL-алерта (`js/identity-replacement` #23/#24). **Исправлено в PR**, алерты закроются после мержа в `main`.
- **Порты не проверяются** в SSRF-пути (`https://cbr.ru:8443/` проходит везде); для legal/regulatory `source_url` нет проверки userinfo. Defense-in-depth, fetcher в репозитории нет.
- **`check-mermaid`**: false-green при нуле диаграмм. **Исправлено.**
- **Тесты:** 198 тестов идут ~140 секунд (`maxWorkers: 1`); основная масса — снапшоты `sync-version`. Стоит профилировать, а не решать отключением.
- **Два вложенных объекта** без `additionalProperties: false` (`MandatoryPipeline.items`, `pii_masking_rules`) — единственные исключения на 28 схем. **Исправлено.**
- **Devcontainer** ссылался на `../../Dockerfile` (выше корня репозитория). **Исправлено.**
- **Compose:** привязка Jaeger портов только на localhost — **исправлено**; bind-mount `.:/app` и healthcheck на `curl` в образе Jaeger остались как есть (последний — проверить на реальном образе).
- **GitHub:** Dependabot alerts для репозитория отключены (API 403), хотя Dependabot-конфиг в репозитории есть. В `docs/MAINTAINERS.md` сказано «открытых CodeQL-алертов должно быть 0» — на момент обзора их было 2 (см. выше).
- **`engines.node` без верхней границы** при точном пине 22.22.2 в CI/Docker; рантайм-зависимости CLI лежат в `devDependencies` (из-за чего образ тянет весь dev-стек).
- **npm audit:** 5 moderate одной транзитивной цепочкой от `@opentelemetry/auto-instrumentations-node` (GCP-детектор, который локальному деплою не нужен); CI-гейт `high` пропускает их бессрочно.
- **Allow-list:** запись `gov.ru` разрешает любой поддомен — осознанное ли это решение, стоит зафиксировать в `SOURCE_ALLOWLIST_POLICY.md`.

---

## 5. Безопасность (итоговая таблица)

| Уровень | Проблема | Статус |
|---|---|---|
| Закрыто | Подмена вложенных полей артефакта (PR #63) | ✅ работает для JSON-данных |
| Закрыто в PR | Санитизация deliverable: пересборка `<script>`, unquoted-обработчики, entity-обфускация | ✅ фикспоинт + тесты; парсер — следующий шаг |
| Закрыто в PR | Паритет CLI-валидатора (PR #64, legal contour, source_url) | ✅ перенесено + паритет-тест |
| Закрыто в PR | Docker-образ тащит `.git`/хостовый `node_modules`/`memory/cases` | ✅ `.dockerignore` + non-root |
| Открыто | Подпись конверта `signed_artifact` (H1) | ⚠️ требует переподписания держателем ключа |
| Открыто | `detectPromptInjection` не редактирует вход (M4) | Решение владельца: detector без redaction, переименование полное (модуль/экспорт/поля). NFKC/confusable-детекция и surrogate-safe обрезка реализованы (п.7 handoff); остаток — омоглифы вне карты скелета и прочие обфускации |
| Открыто | Enforcement подписанности опционален и неполон (M12) | ⚠️ политика |
| Residual | Regex-санитизация в принципе (оба санитайзера) | Defense-in-depth только; рантайму нужен парсерный санитайзер |

---

## 6. Что исправлено сопровождающим PR (`fix/code-review-v5.5.0`)

- `generate-docs`: восстановлено экранирование `&amp;`/`&lt;`/`&gt;` (+ перегенерация `schemas-reference.md`)
- Паритет инвариантов в `bin/hermes-validate.mjs` (PR #64, legal contour, source_url, clarification), строгий парсер CLI, убран excerpt из ошибок парсинга
- `execution_metrics`: trim-инвариант в обоих валидаторах, `stage_code` через `$ref StageCode`, новая invalid-фикстура
- Валидация примеров: варианты `with_contour`/`legal_contour_actualization` больше не пропускаются молча; 5 reference-only перечислены явно; итог честно сообщает «30 of 35»
- `signed-artifact`: канонизация бросает на не-JSON типах/циклах; неподписанный артефакт больше не `valid`; фикстура `signed-hash-mismatch` изолирована по ключу; загрузка публичных ключей — per-file
- `sanitize-deliverable`: fixpoint-проходы, unquoted-обработчики, незакрытый script, entity/control-обфускация схем, комментарии во всех форматах
- `jurisdiction-loader`: anti-traversal, repoRoot-якоря, кэш-копии, устойчивый `isHostAllowed`, singleton по options
- `simulate-pipeline`: гарды `--output-dir` и `project_id`, валидные flight_log entries, запись `execution_metrics.json`
- `generate-types`: repoRoot-пути, отсутствующая схема = ошибка сборки
- Docker/CI: `.dockerignore`, `USER node`, localhost-порты Jaeger, фикс devcontainer, `persist-credentials: false`, полное покрытие freshness-check, `.release-it` (тесты + все node-генераторы + явный `git add`)
- Версионный дрейф: `VersionString`, OTel tracer, GraphQL-заголовок, snapshot, счётчики и `npx`-команды в TECHNICAL_README; `check-mermaid` падает на нуле диаграмм

---

## 7. Открытые решения владельца (приоритетный порядок)

1. **H1 — подпись конверта.** Выбрать схему: хэш/подпись по каноническому конверту минус `signature`/`content_hash` (включая `trust_level`, `producer_agent_id`, `produced_at`, `parent_hashes`, `artifact_type`). Затем: переподписать `examples/signed_artifact.example.json` и 4 signed-фикстуры ключом держателя (или ротировать ключ), поднять `key_id`/версию схемы, добавить тесты мутации каждого поля конверта. До этого момента конвертные поля доверенными не считать.
2. **H9 — tier-2 маршрутизации.** Либо разрешить внешних агентов как `owner_agent` при наличии манифеста, либо переписать правило в скилле/доке/описаниях схем под фактическую достижимость.
3. **H10 — генераторы на 28 схем.** Заменить захардкоженные списки сканированием `schemas/` минус явный и прокомментированный `EXCLUDED`; перегенерировать все четыре семейства и решить судьбу `types/` (трекнуть или официально объявить локальным артефактом).
4. **M12/M13 — контрактные пробелы:** политика обязательной подписанности, расширение `artifact_type`, добавление `jurisdiction_profile_id` в запрос/план (или правка текстов), `legal_contour` в `execution_metrics` (скилл оркестратора §163 требует, схема запрещает).
5. **H4 (остаток) — контракты для 5 reference-only примеров** либо их честное оформление как фрагментов; сейчас они явно перечислены в валидаторе, но контрактом не являются.
6. **M1 — атомарность `sync-version`** (смягчено: `writeAtomic` — случайный tmp + rename, per-file; pre-flight всех входов до первой записи; краш в фазе записи между файлами не закрыт), **M3 — судьбу `check-schema-skill-sync`** (подключить и дописать сравнение required-полей или удалить), **M4 — семантику детекции prompt** (решено владельцем: detector без redaction, переименование полное включая поля результата; NFKC/confusable-детекция и surrogate-safe обрезка добавлены позже — handoff п.7; остаток — омоглифы вне карты и прочие обфускации).
7. **M11 — документация маршрутизации** в Конституции (§6 наблюдаемость) и worker-скиллах (`provider` в flight_log секциях).

---

## 8. Верификация

- `npm run validate` — exit 0: self-test 70/70, валидировано 30 из 35 примеров (5 reference-only), 11/11 skill-блоков, 5 mermaid-диаграмм, markdownlint 0 issues.
- `npm test` — 198/198 passed (9 файлов), ~140 секунд.
- Живые пробы до фиксов: оба валидатора расходятся на blank-фикстурах; подмена конверта подписанного артефакта проходит верификацию; `<scr<script>ipt>` санитизируется в `<script>`; `generate-types` из чужого cwd молча ничего не делал (до фикса).
- GitHub на момент обзора: открытых PR/issue нет, CI на `main` зелёный, CodeQL open = 2 (оба — экранирование в `generate-docs`, закрывается этим PR после мержа), Dependabot alerts отключены на уровне репозитория.

---

## 9. Заключение

Hermes Protocol v5.5.0 — зрелая спецификация с сильными схемами и дисциплинированным CI. Главные риски сместились с контрактов на reference-реализации, которые рантайм берёт за образец: подпись конверта, санитизаторы на границе с LLM и паритет двух валидаторов. Сопровождающий PR закрывает подтверждённые пробами баги и честные формулировки; архитектурные решения H1/H9/H10 и контрактные пробелы M12/M13 вынесены владельцу с планами (§7). После их закрытия репозиторий можно уверенно считать эталоном не только как спецификация, но и как reference implementation.

---

*Отчёт по состоянию `main` v5.5.0 (`1f8a4d6`) и ветки `fix/code-review-v5.5.0`. Пути и номера строк актуальны на дату ревью.*
