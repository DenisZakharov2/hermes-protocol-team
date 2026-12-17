# Code Review: Hermes Protocol Team (v5.5.1 + Unreleased)

**Репозиторий:** <https://github.com/DenisZakharov2/hermes-protocol-team>
**Версия на момент ревью:** 5.5.1 + Unreleased (`main` = `8879345`, PR #74 вмержен)
**Дата ревью:** 17 декабря 2026
**Объект:** то же, что в обзоре 15.12 (`docs/code-review-2026-12-15.md`), после мержей PR #66–#74.
**Методология:** три параллельных аудита по зонам (валидатор/безопасность; генераторы/CI/Docker; схемы/скиллы/документация), живая перепроверка каждого критичного утверждения запусками кода (пробы в `/tmp/opencode/`), сверка с handoff-планом из 8 пунктов.

---

## 1. Executive Summary

Приоритетный план 15.12 закрыт на **7/8**: релизный хук (п.1, PR #69), `writeAtomic`/pre-flight (п.2, PR #67), свежесть legal-примеров (п.3, PR #70), валидность генераторов и покрытие 28/28 (п.5, PR #73), паритет валидаторов (п.6, PR #74), безопасность (п.7, PR #72), доки и гигиена (п.8, PR #71). Открытых PR и issues на GitHub нет; `npm audit` — 0; сгенерированные артефакты байт-в-байт совпадают со свежей генерацией; CodeQL — 0 alerts.

Остался **п.4 (H1 + якорь ключей)** — единственный High-долг из плана. Он заблокирован не кодом, а фактом: приватного ключа от закоммиченного публичного `agent-orchestrator-2026` **не существует** (владелец подтвердил). Живыми пробами повторно подтверждено: подпись не покрывает конверт, а якорь доверия — каталог `memory/keys/public/` (любой подложенный `*.pub` становится доверительным). Второй High — H9 (tier-2 маршрутизации недостижим), тоже дизайн-решение владельца.

**Найдена одна регрессия PR #74 (R1):** в `bin`-диспетче потерян warn-режим свежести `legal_contour` для 3 схем (`legal_compliance_report`, `regulatory_checklist`, `product_strategy`). Важная поправка владельца (17.12): приоритет — не поддержание дат репозиторных примеров в актуальном состоянии, а проверка актуальности контура **в момент использования** пользователем. Пользовательский путь регрессией не затронут: внешний файл и stdin со stale-контуром корректно получают ошибку (exit 2, пробы в §7), свежий — проходит. Баг бьёт только по warn-режиму для статичного repo-контента (`examples/`, `tests/fixtures/`), который сейчас никто не использует как живой артефакт. Это по-прежнему дефект диспетча, который надо исправить (одна строка + тесты) — но перед первым использованием/релизом, а не как пожар к календарной дате. CI регрессию не видит: `npm run validate` гоняет только scripts-валидатор, bin `--self-test` нигде не исполняется, cli-тест свежести покрывает только `execution_plan`.

**Общая оценка:** 8.5/10. Контрактный слой и генераторы — сильные стороны; систематический остаток тот же, что 15.12: дизайн-решения владельца (H1+H9) и хвосты мелочей, которые план не брал (M11–M13, H4-остаток, skill-sync, Docker/CI-пробелы). Критических находок нет. R1 на оценку в пользовательском пути не влияет (см. выше), но до первого использования bin его надо починить.

---

## 2. Базовая верификация (подтверждена запусками)

| Проверка | Результат |
|---|---|
| `npm test` на `002aabc` (= контент `main` после PR #74) | **270/270**, 12 файлов (прогон перед мержем PR #74) |
| `npm run validate` | exit 0: self-test 70/70, примеры 30/35 (5 reference-only), скилл-блоки 11/11, mermaid 5/5, markdownlint 0 |
| `npm audit` | 0 vulnerabilities (info/low/moderate/high/critical — все 0; prod 7, dev 625) |
| CI PR #74 | `validate`, `docs`, CodeQL (analyze + summary) — все pass |
| Свежесть генераторов | все 5 семейств пересобраны в копии репозитория (openapi json+yaml, schema.graphql+json, schemas-reference, python) — **MATCH** с закоммиченными; `py_compile` и исполнение python-примера OK |
| CodeQL alerts | open = 0 (ранее) |

---

## 3. Статус приоритетного плана 15.12

| Пункт | Что | Статус |
|---|---|---|
| 1 | Релизный хук `after:beforeRelease`, версия аргументом, `generate:python` + `python/` в `git add` | **Закрыто** (PR #69); конфиг перепроверен чтением |
| 2 | `writeAtomic`: случайный tmp + `'wx'`; pre-flight `sync-version` до первой записи (PR #67) | **Закрыто** пофайлово; атомарность по дереву — остаток M1 (§4.3) |
| 3 | Свежесть legal-примеров warn-only для repo-контента | **Закрыто** для scripts; **регрессия в bin** для 3 схем — R1 (§4.2) |
| 4 | H1: подпись конверта + пиннинг `key_id → fingerprint` вне агентской памяти, ротация ключа, переподпись | **Открыто** — нет приватного ключа; нужны решения владельца (§6) |
| 5 | Валидность генераторов, скан 28 схем, self-validation в CI, H10 | **Закрыто** (PR #73); остаток: `types/` вне CI (F1) |
| 6 | Паритет bin↔scripts: общая библиотека, fail-closed конфиг, manifest self-test в bin, hard-fail на новой схеме | **Частично**: библиотека и fail-closed — да; manifest self-test в bin — нет (R2); жёсткий список 28 схем сохранён в обоих (L2) |
| 7 | SSRF-гейт единый, JurisdictionLoader fail-closed, санитайзер/детектор, `execFileSync` | **Закрыто в ядре** (PR #72); хвосты §4.3 (loader нигде не enforced — M13) |
| 8 | Доки/гигиена: счётчики, ссылки, i18n, deps, node-пин, audit | **Закрыто** в основном; остатки L5/L6 |

---

## 4. Находки

### 4.1. High (открыты, требуют решений владельца)

| ID | Проблема | Где | Статус |
|---|---|---|---|
| H1 | `content_hash`/подпись покрывают только внутренний `artifact`. Мутация `trust_level`, `producer_agent_id`, `produced_at`, `parent_hashes`, `artifact_type`, `project_id` проходит верификацию, а подменённый `trust_level` возвращается вызывающему как верифицированный. Проба на текущем main: все 6 мутаций конверта → `valid: true` (библиотека и CLI), подмена внутреннего artifact ловится | `scripts/lib/signed-artifact.mjs:59-75,91,133`; копия в `scripts/lib/invariants.mjs:61-80` | **Открыто** (п.4 плана). Нужен новый ключ: старый приватный утрачен. Варианты — §6 |
| H1-ANCHOR | Якорь доверия — каталог: оба валидатора грузят **любой** `*.pub`/`*.pem` из `memory/keys/public/`, fingerprint-пинга нет. Проба: артефакт свежей пары атакующего проходит, если его `.pub` лежит в каталоге. Каталог — агентская память; единственный закоммиченный ключ перезаписываем любым процессом с доступом к worktree | `scripts/lib/invariants.mjs:828-848` (загрузчик фабрики); `.gitignore:42-47` | **Открыто** (та же задача п.4): пин `key_id → SHA-256 fingerprint(SPKI)` в закоммиченном конфиге вне `memory/` |
| H9 | Tier-2 маршрутизации недостижим: `owner_agent` — enum из 7 штатных `AgentId`, манифесты по конвенции только у внешних, которые владельцем этапа быть не могут; скилл сам признаёт «для штатных манифестов нет», но приоритет tier-2 сохраняет. Усугубляет: `allowed_stages` манифеста — свободные строки, пример ссылается на несуществующие стадию `RISK_ASSESSMENT` и схему `risk_assessment` | `schemas/common/definitions.schema.json:40-50`; `execution_plan.schema.json:172,177-179`; `agent_manifest.schema.json:18-22,60-65`; `skills/hermes-orchestrator/SKILL.md:209-216` | **Открыто — дизайн-решение**: разрешить внешнего `owner_agent` при манифесте + привязать `allowed_stages` к `StageCode`, либо удалить tier-2 |

### 4.2. Регрессия PR #74

| ID | Проблема | Где | Статус |
|---|---|---|---|
| R1 | **Warn-режим свежести потерян в bin для 3 схем.** Фабрика инвариантов приняла 4-аргументные сигнатуры `(data, validators, orchestrationOutput, options)`, но bin-диспетч в `default:` по-прежнему зовёт `check(data, checkOptions)` — `checkOptions` падает в слот `_validators`, `options` остаётся `{}`. Живая проба (файл в `examples/`, stale-дата): `legal_compliance_report`, `regulatory_checklist`, `product_strategy` → exit 2 «older than 14 days» вместо warning; контрольный `execution_plan` → warn, exit 0. Для `project_aar` баг в диспетче есть, но через CLI недостижим (схема запрещает `legal_contour`). **Пользовательский путь не затронут:** внешний файл и stdin идут в error-режим (`freshnessModeForPath`), и потерянный `options` на него не влияет — stale-контур там корректно ошибка, свежий — ok (пробы §7). По позиции владельца актуальность репозиторных примеров постоянно не поддерживается; требование — проверка в момент использования, и она работает | `bin/hermes-validate.mjs:320-322`; сигнатуры `scripts/lib/invariants.mjs:373,443,720,852` | **Регрессия PR #74**, Medium/Low по практическому эффекту: дефект контракта warn-режима для repo-контента, починить перед первым использованием bin/релизом. Фикс: `default` → `check(data, validators, orchestrationOutput, checkOptions)` + cli-тесты свежести для этих схем в `examples/` |
| R2 | **Bin `--self-test` по-прежнему false-green** (пункт плана не закрыт в этой части): фикстура считается «корректно отклонена», если её отклонила любая из 10 захардкоженных схем; `manifest.json` не читается; валидные фикстуры не гоняются; вызов `check(data, validators)` для `execution_plan` передаёт `Map` вместо `orchestrationOutput`. Scripts self-test манифестный и честный | `bin/hermes-validate.mjs:409-421`; эталон — `scripts/validate-json.mjs:572-783` | **Остаток п.6**, Medium. Перенести манифестную логику в bin или общую библиотеку; заодно подключить bin `--self-test` в тесты/CI — иначе такие регрессии, как R1, невидимы |

### 4.3. Medium (остатки и хвосты, без регрессий)

| ID | Проблема | Где | Статус |
|---|---|---|---|
| M12 | `require_signed_artifacts: false`; даже при `true` проверяется только уже обёрнутый артефакт (нет полей = не ошибка); в bin тот же блок продублирован безусловной автопроверкой — при `true` ошибки подписи пушатся **дважды**. ENUM `artifact_type` покрывает 10/28 типов. Противоречие подписанта: схема говорит «производитель создал и подпись», скилл — «подписывает оркестратор»; пример подписан `multi-source-researcher` ключом оркестратора, версии внутри `5.3.0`/`5.0.0` | `schemas/common/policy-config.json:14`; `bin/hermes-validate.mjs:332-353`; `scripts/validate-json.mjs:326-334,454-463`; `schemas/signed_artifact.schema.json:18-29,41-44` | **Открыто** — нужно решение: enforcement или явный scope «только обёрнутые»; enum генерировать/расширить; единый provenance-блок в общую библиотеку |
| M13 | `jurisdiction_profile_id` отсутствует в `execution_request` и `execution_plan` (там `additionalProperties: false`), хотя схема профиля, Конституция и скилл на него ссылаются; поле есть только в `precedent` (без паттерна). Следствие: fail-closed `JurisdictionLoader` (внутренне корректен, пробами подтверждён) **нигде не импортируется валидаторами** — профильные allowlist не enforced, работает только глобальный `source-allowlist.json` | `schemas/jurisdiction_profile.schema.json:5`; `execution_request.schema.json:57`; `execution_plan.schema.json:273`; `Hermes_Protocol_Constitution.md:110` | **Открыто** — добавить опциональное поле (`^[A-Z0-9_]+$`) в запрос/план и подключить loader к SSRF-гейту, либо переписать тексты |
| M11 | `provider` отсутствует в Конституции (0 упоминаний), во всех 6 worker-скиллах и TECHNICAL_README; собственный §7.1 оркестратора требует в flight_log только `model`, а §6.2 обещает фиксацию обоих везде. Схемы поля поддерживают опционально | `Hermes_Protocol_Constitution.md` (§6 молчит); `skills/hermes-orchestrator/SKILL.md:218,234-238,255-263,340-342`; worker-скиллы (flight-log списки) | **Открыто** — абзац в §6 Конституции + `provider` в §7.1/worker-списки (required или recommended — решить) |
| H4-ост. | 5 reference-only примеров двух классов: snapshot/actualization-варианты содержат поля, **запрещённые** базовыми схемами (`legal_contour`/`legal_contour_snapshot_ref` в research_output; `legal_contour_request`/`jurisdiction_profile_id`/`priority_sources` в research_task); два `.with_contour` — просто неполные фрагменты при разрешённом поле | `scripts/validate-json.mjs:259-265`; `research_output.schema.json:133`; `research_task.schema.json:62` | **Открыто** — контракты для snapshot/actualization либо честные фрагменты + достроить `.with_contour` файлы |
| LC-NAME | `legal_contour`: скилл оркестратора требует его в `execution_metrics`, схема это запрещает (`additionalProperties: false`, поля нет); в flight_log плоские поля `legal_contour_version`/`legal_check_as_of` без `sources_checked_at` — три разные формы одного понятия | `skills/hermes-orchestrator/SKILL.md:163`; `schemas/execution_metrics.schema.json:12`; `flight_log.schema.json:148,152`; `definitions.schema.json:290-302` | **Открыто** — добавить опциональный `legal_contour` в execution_metrics или убрать из скилла; таблица соответствий для flight_log; поправить legal-скилл (`:124` учит плоской форме) |
| M3 | Skill-sync подключён в CI (PR #66), но по-прежнему **не сравнивает required-поля**: `getRequiredFields` вычисляется и выбрасывается; парсер видит только 7 формальных выходов из 28 (21 warning — в т.ч. ложные по прозе); флаг `--fix` объявлен и молча игнорируется, неизвестные флаги не дают exit 3; marker-блоков `<!-- validate-json: -->` — 11, в оркестраторе 0 | `scripts/check-schema-skill-sync.mjs:39-66,166-196,278-311`; живой прогон: `0 errors, 21 warnings`, exit 0 | **Частично** — реализовать сравнение + строгий парсинг аргументов или удалить инструмент и расширить markers |
| WIPE | `--output-dir` симулятора: wipe разрешён **любого** подкаталога репозитория, включая `.git/`, `schemas/`, `skills/`, `memory/keys/` (пробы guard'а: ALLOWED). Защищены только корень репо, home, cwd, `/`. TOCTOU между проверкой и `rmSync` отмечен как suspected | `scripts/lib/output-dir-guard.mjs:45-68,124-141`; `scripts/simulate-pipeline.mjs:472-478` | **Остаток PR #68**, нужно решение: denylist защищённых подкаталогов или allowlist выходных корней (`cases/`, tmp) |
| SIM-RES | Симулятор: `execFileSync` закрыт, но детектор там — только нормализация: `injectionDetected` отбрасывается, `sanitized_user_prompt` пишется без предупреждения, `sanitizeDeliverable` не вызывается, сырой `execution_request` пишется в output | `scripts/simulate-pipeline.mjs:42,426-430,486,508` | **Остаток п.7**, Low-impact (mock-контент): логировать/флагать injection в flight_log |
| SAN-RES | Санитайзер deliverable: незакрытый `<!--` оставляет хвост входа как есть (LLM читает это как комментарий с инструкцией); `data:text\thtml` протекает (паттерн требует непрерывного `text/html`); `<style>`/CSS-поверхность вне scope (`format` принят, но не используется). ReDoS и entity/backtick/fixpoint-классы закрыты пробами | `scripts/sanitize-deliverable.mjs:32,118-122,140` | **Остаток п.7** (промежуточный санитайзер, честно помечен в шапке модуля): незакрытый комментарий — резать до конца; `\s*` между `text` и `/html` |
| DET-RES | Детектор не ловит каноническую русскую фразу `проигнорируй все предыдущие инструкции` (паттерн разрешает ровно один модификатор; тест гоняет только форму `все инструкции`); пробелы в `ı` (U+0131) и внутрисловные пробелы — мимо; скелет портит русский текст (детект по оригиналу при этом работает) | `scripts/detect-prompt-injection.mjs:54`; тесты `:131,151` | **Остаток п.7**: повторяемая группа модификаторов; расширить confusable-карту (ı→i, ſ→s) или UTS#39-скелет |
| M1-ост. | Атомарность по дереву у `sync-version` не достигнута (и честно задокументирована): pre-flight не читает файлы schema-группы (только существование каталогов) — битый файл/полный диск посреди группы оставляет полуобновлённое дерево; post-check `package-lock` идёт **после** записи и проверяет счётчик вхождений, а не позиции `packages[""]`; validate-пост-чек — после всех записей (откат — git) | `scripts/sync-version.mjs:307-393,452-517,551-555,612-618` | **Остаток п.2**: pre-flight читает все файлы группы + симулирует замену lock в памяти до первой записи |
| TS-CI | `generate:types` отсутствует в CI и релизном хуке: свежесть `types/` никем не enforced (сегодня байт-в-байт свежая — пробами в копии). Решение владельца «локальный артефакт» принято, но smoke-прогон генерации в CI ничего не стоит | `package.json:45`; `.github/workflows/validate.yml:95-110`; `.release-it.json:37` | **Остаток п.5**, accepted-risk осознанный |
| JAEGER | Healthcheck Jaeger зовёт `curl`, которого в образе нет (`wget` есть): сервис никогда не `healthy`, `hermes-validate` с `condition: service_healthy` блокируется, стек не встаёт целиком. Проба: `command -v curl` в образе → пусто | `docker-compose.yml:10,28-30` | **Открыто** с прошлого обзора: `wget -q -O /dev/null` или убрать условие |
| DOCKER-CI | В CI нет `docker build` вообще: Dockerfile (пины, `npm ci`) не упражняется; образ без digest-пинов (`node:…-slim`, Jaeger), прод-образ тащит весь dev-стек (`npm ci` без `--omit=dev`, 625 dev-зависимостей, `COPY . .`, один stage) | `.github/workflows/` (grep docker — 0); `Dockerfile:4,11,13` | **Открыто**: docker-build job + multi-stage + digest-пины |
| CLI-PUB | CLI по-прежнему невозможно опубликовать: `"private": true`, нет `files`/`main`; deps починены (PR #71), в-repo `npx hermes-validate` работает, реестровый — нет, хотя usage-шапка bin подразумевает обратного. Тарболл без `bin/+scripts/lib/+schemas/` неработоспособен | `package.json:4,16-18,54-57`; `bin/hermes-validate.mjs:6-8,20-27` | **Частично**: либо снять `private` + `files`, либо честно писать «только из репозитория» |

### 4.4. Low (часть — пробелы в тестах)

| ID | Проблема | Где |
|---|---|---|
| L1 | Дублирующиеся ошибки подписи: инвариант вызывается диспетчем + безусловным авто-блоком (bin) / флаг-блоком (scripts) — один и тот же `content_hash mismatch` дважды в JSON (bare + с префиксом). Exit-код не страдает | `bin/hermes-validate.mjs:305,332-353`; `scripts/validate-json.mjs:314,326-334` — **регрессия PR #74**, Low |
| L2 | Оба валидатора хардкодят список из 28 схем; scripts поверх идёт по динамическому `readdirSync` и на новой схеме вне списка падает сырым `TypeError` (не словили за 2 ревью). Список сейчас в синхроне с `schemas/` | `bin/hermes-validate.mjs:104-133`; `scripts/validate-json.mjs:56-85,212-229` |
| L3 | `NOT SUPPORTED: option strictKeywords` в stderr scripts на каждом запуске (мёртвая опция Ajv, расхождение опций между валидаторами) | `scripts/validate-json.mjs:38` |
| L4 | Расхождение семантики подписанного инварианта и reference-верификатора: инвариант без подписи возвращает `[]` (только хэш), верификатор — ошибку; при пустой карте ключей разные тексты (исход один — invalid). Плюс экспортированный из scripts под именем `signedArtifactInvariantErrors` на самом деле обёртка `(data, options)`, а библиотека отдаёт сырую `(data, publicKeys)` — ловушка для будущих вызывающих | `scripts/lib/invariants.mjs:67,95,912,929`; `scripts/lib/signed-artifact.mjs:99-100` |
| L5 | `agent_manifest.homepage` (`format: uri`) не проходит SSRF-гейт — четвёртая URL-поверхность вне проверок (фетчера в репо нет, риск проспективный) | `schemas/agent_manifest.schema.json:114`; `invariants.mjs:818-826` |
| L6 | Доки-остатки: таблица `examples/README.md` перечисляет 21/35 файлов; `definitions.schema.json` сам себе противоречит в примерах версий (`5.5.1` vs `5.5.0` — расползается в python-модели); заголовки handoff и обзора 15.12 устарели относительно main (этот раздел — преемник, заголовки стоит пометить superseded) | `examples/README.md`; `definitions.schema.json:12,129` |
| L7 | `check-mermaid`: не сканирует корневые md (inline-диаграмм сейчас 0 — латентно) и не рекурсивен по `docs/diagrams/*.mmd`; `init-memory` по-прежнему пишет пустые `.gitkeep` (10 tracked) | `scripts/check-mermaid.mjs:40,86-89`; `scripts/init-memory.mjs:41-50` |
| L8 | Сироты после удаления `i18n/`: `add-i18n-to-schemas.mjs`, `i18n-extract.mjs` без wiring'а в package.json; `x-i18n` keyword остаётся защитой в валидаторах/генераторах без потребителя | `scripts/` (2 файла) |
| L9 | Supply-chain мелочи: `pip install datamodel-code-generator==0.103.0` без хэшей/constraints; dependabot покрывает только npm+github-actions (нет pip/docker); CodeQL сканирует только JS (python unscanned — для generated допустимо); сгенерированный `python/pyproject.toml` — диапазон, не пин | `.github/workflows/validate.yml:103`; `.github/dependabot.yml:4,34`; `.github/workflows/codeql.yml:26` |
| L10 | Генераторы: «fail при исчезнувшей схеме» недостижим по построению (список из скана ключей — удалённый файл просто даёт 27 схем, assert'а ожидаемого множества нет, тестов генераторов нет); `MODEL_DESCRIPTIONS` без двух clarification; комментарий «All 21 contract schemas» в OpenAPI-генераторе | `generate-openapi.mjs:8,514-524`; `generate-graphql.mjs:296-298`; `generate-python.mjs:219-221,477-507` |
| L11 | CI-запас: test-step `timeout-minutes: 5` при сьюте ~170 с и растущей истории (198→270 тестов); job-cap 15m меньше суммы step-timeout'ов — пока не флакает, мониторить | `.github/workflows/validate.yml:18,39` |
| L12 | Пробелы в тестах под §4.2–4.3: нет envelope-мутаций (T1), fingerprint/attacker-pub (T2), свежести для 3 схем в bin (T3, замаскировала R1), manifest-поведения bin self-test (T4), `require_signed_artifacts=true` (T5), схемы вне списка (T6), угловых SSRF-кейсов и homepage-гейта (T7), незакрытого комментария санитайзера (T8), канонической русской фразы детектора (T9), denylist-путей guard'а (T10), «дерево не тронуто» в sync-version snapshot (T11), injection-флага симулятора (T12) | `tests/unit/`, `tests/snapshot/` |

**Подтверждено чистым (без находок):** ядро SSRF-гейта во всех трёх путях (порты, userinfo, IP-литералы incl. hex/octal/decimal/mapped, trailing-dot, lookalike — пробы); fail-closed внутренности JurisdictionLoader; `writeAtomic` против symlink-подмены; `execFileSync`+`mkdtempSync` симулятора; генераторы 28/28 с self-validation в CI; свежесть всех трекающихся артефактов; относительные ссылки в md (72 ссылки, 0 битых); счётчики «28 схем» и «30 of 35» в доках.

---

## 5. Решения владельца (не принимать молча)

0. **Свежесть контура (решено 17.12):** репозиторные примеры постоянно актуальными не поддерживаются — это статичный контент, сейчас им никто не пользуется. Требование: проверка актуальности производится **в момент использования** (runtime-валидация пользовательского артефакта). Она работает (внешний файл/stdin — error-режим, §7); дефект warn-режима для repo-контента (R1) — технический долг перед первым использованием, не повод гоняться за датами в примерах.
1. **H1 + ключ:** приватного ключа нет. Варианты: (а) сгенерировать новую Ed25519-пару локально — приватный ключ только в gitignored месте на машине владельца (не в git, не в агентской памяти репозитория), публичный + fingerprint в закоммиченном конфиге вне `memory/`, `key_id` новый, пример и фикстуры переподписаны, старый `agent-orchestrator-2026` выведен из доверия; (б) отложить п.4 как документированный риск и резать релиз без него. Плюс схема хэша конверта (канонический конверт минус `signature`/`content_hash`) и судьба `require_signed_artifacts` (M12).
2. **H9 tier-2:** разрешить внешнего `owner_agent` при манифесте (+ привязка `allowed_stages` к `StageCode`) либо удалить tier-2 из скилла/схем/доков.
3. **M11/M13/LC-NAME:** добавить `provider` в Конституцию и скиллы; добавить `jurisdiction_profile_id` в запрос/план (и подключить loader) либо переписать тексты; `legal_contour` в `execution_metrics` либо убрать из скилла.
4. **H4-остаток:** контракты для snapshot/actualization-форм либо оформление фрагментами.
5. **WIPE residual:** denylist `.git/schemas/skills/scripts/memory/keys` для `--output-dir` либо allowlist выходных корней.

---

## 6. Приоритетный план (обновлённый)

1. **Фикс R1 (+L1) перед первым использованием bin / релизом:** одна строка диспетча в bin (`default:` → 4-аргументный вызов) + cli-тесты свежести для `legal_compliance_report`/`regulatory_checklist`/`product_strategy` в `examples/`; заодно убрать дубль provenance-блоков. Не календарный пожар: пользовательский (runtime) путь свежести работает уже сейчас; репозиторные примеры постоянно свежими не поддерживаются (позиция владельца, 17.12) — warn-режим нужен, чтобы статичные примеры не краснели в самом репозитории, а не наоборот.
2. **П.4 (H1) одной задачей** — по выбранному варианту ключа (§5.1): хэш конверта, fingerprint-пининг в закоммиченном конфиге, новый `key_id`, переподпись примера и фикстур (`signed-bad-signature`, `signed-hash-mismatch`), тесты мутации каждого поля конверта (T1/T2), синхронизация семантики инварианта и верификатора (L4), enum `artifact_type` до 28 (с генерацией из `schemas/`), версии в примере `5.5.x`.
3. **R2 + M12:** манифестный self-test в bin (или в CI подключить bin `--self-test` как минимум), единый provenance-блок в общей библиотеке: флаг `true` → отсутствие подписи есть ошибка; `false` + подпись есть → верификация один раз без дублей.
4. **Контрактный пакет решений (§5.2–5.4):** H9, M11, M13 (+подключение JurisdictionLoader к гейту), LC-NAME, H4-остаток — каждая схема-правка с примерами и тестами.
5. **WIPE denylist** + тест T10 на защищённые подкаталоги.
6. **Дешёвые закрытия §4.3:** санитайзер (незакрытый комментарий, `text\thtml`), детектор (русская фраза, ı/ſ), симулятор (флаг injection в flight_log).
7. **CI/Docker:** `docker build` job, smoke `generate:types`, Jaeger healthcheck на `wget`, dependabot pip+docker, digest-пины образов, multi-stage prod; поднять test-step timeout или разнести джобы (L11).
8. **Гигиена и релиз:** запись о п.6 в `[Unreleased]` CHANGELOG (пропущена в PR #74), таблица примеров 21/35 → 35, удалить i18n-сирот, `strictKeywords` убрать (L3), список схем из скана каталога в обоих валидаторах (L2), затем релиз `5.6.0` (хук после п.1 плана работает; `release:dry-run` прогнать в клоне).

---

## 7. Appendix: доказательства и пробы

- **H1 (личная проба, библиотека):** база `valid: true`; мутации `trust_level`, `producer_agent_id`, `produced_at`, `artifact_type`, `project_id`, `parent_hashes` → все `valid: true`; мутация внутреннего `artifact.project_id` → `content_hash mismatch`. Поддельный ключ: `createSignedArtifact` свежей парой + его `.pub` в карте → `valid: true`; без `.pub` → `unknown key_id`. Пробы: `/tmp/opencode/review-2217/probe-h1.mjs`.
- **R1 (личная проба, CLI):** копия примеров со stale `as_of_date` (30 дней) в `examples/`: `legal_compliance_report` → exit 2, `regulatory_checklist` → exit 2, `product_strategy` (валидный пример + contour) → exit 2, `execution_plan` → exit 0 + warning. Пробы: `/tmp/opencode/review-2217/probe-freshness.py`, `probe-ps.py` (зонды удалены после прогона, дерево чистое).
- **Свежесть в runtime-пути (личная проба, после поправки владельца):** тот же stale `legal_compliance_report` внешним файлом (`/tmp/...`) → exit 2 «older than 14 days»; через stdin → exit 2; со свежей датой внешним файлом → exit 0 `ok`. То есть обязательная проверка актуальности при использовании работает; регрессия R1 на неё не влияет.
- **Генераторы (зона 2):** копия репозитория в `/tmp/opencode/review-gen`, все 5 генераторов exit 0, diff с закоммиченными артефактами пуст по всем семьям; `py_compile` + исполнение примера OK.
- **SSRF/санитайзер/детектор/JurisdictionLoader/guard (зоны 1, 3):** пробы в `/tmp/opencode/probe/` (зона 1) — порты/userinfo/IP-формы отклоняются во всех путях; guard на `.git/schemas/memory/keys` → ALLOWED; детектор на `проигнорируй все предыдущие инструкции` → `injectionDetected: false`.
- **Команды проверки:** `npm run validate`, `npm test` (270), `node bin/hermes-validate.mjs --self-test`, `npm audit` (0), `node scripts/check-schema-skill-sync.mjs` (0 errors / 21 warnings).
