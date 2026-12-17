import fs from 'node:fs';
import path from 'node:path';
import Ajv from 'ajv';
import addFormats from 'ajv-formats';
import { enterRepoRoot, repoRoot } from './lib/repo-root.mjs';
import {
  hostWithoutBrackets,
  isForbiddenIpv4,
  isForbiddenIpv6,
  isAllowedSourceHost as isAllowedByList,
} from './lib/source-url.mjs';
import {
  createInvariantChecks,
  RISK_ORDER,
  PROJECT_ID_PATTERN,
} from './lib/invariants.mjs';
import {
  loadPolicyConfig,
  loadQualityWeights,
  loadSourceAllowlist,
  loadMandatoryPipeline,
  loadTrustedKeys,
  assertQualityAxesMatchSchema as assertQualityAxesMatchSchemaShared,
} from './lib/validator-config.mjs';

enterRepoRoot();

const schemasDir = 'schemas';
const examplesDir = 'examples';
const skillsDir = 'skills';

// Current schema version (from package.json)
const VERSION = '5.7.0';

const definitions = JSON.parse(
  fs.readFileSync(path.join(schemasDir, 'common', 'definitions.schema.json'), 'utf8')
);

const ajv = new Ajv({ allErrors: true, strict: true, strictRequired: true, strictKeywords: false });
addFormats(ajv);
// Allow x-i18n keyword for bilingual schema extensions (title_ru, description_ru, enum_labels_ru)
// It's metadata only - no validation needed
ajv.addKeyword({
  keyword: 'x-i18n',
  metaSchema: { type: 'object' },
  validate: () => true
});

// Add definitions under both the new $id (https://...) and the legacy URN
// Strip fragment from $id for Ajv resolution
const definitionsBaseId = definitions.$id.split('#')[0];
ajv.addSchema(definitions, definitionsBaseId);
ajv.addSchema(definitions, 'urn:hermes-protocol:schemas:common:definitions.schema.json');

// Pre-load all contract schemas and register under both new $id and legacy URN
// This must be done BEFORE compiling validators so that cross-schema $ref resolution works
const contractSchemaFiles = [
  'agent_tuning_log.schema.json',
  'ba_input_contract.schema.json',
  'brief_schema.schema.json',
  'business_requirements.schema.json',
  'clarification_answers.schema.json',
  'clarification_questions.schema.json',
  'eval_request.schema.json',
  'evaluation_report.schema.json',
  'execution_plan.schema.json',
  'execution_request.schema.json',
  'flight_log.schema.json',
  'it_landscape.schema.json',
  'legal_compliance_report.schema.json',
  'legal_review_request.schema.json',
  'orchestration_output.schema.json',
  'product_brief.schema.json',
  'product_strategy.schema.json',
  'project_aar.schema.json',
  'regulatory_checklist.schema.json',
  'research_output.schema.json',
  'research_plan.schema.json',
  'research_task.schema.json',
  'synthesist_output.schema.json',
  'agent_manifest.schema.json',
  'execution_metrics.schema.json',
  'jurisdiction_profile.schema.json',
  'precedent.schema.json',
  'signed_artifact.schema.json',
];

const schemaCache = new Map();
for (const schemaFile of contractSchemaFiles) {
  const schemaPath = path.join(schemasDir, schemaFile);
  const schema = JSON.parse(fs.readFileSync(schemaPath, 'utf8'));
  // Register under new $id (strip fragment for Ajv resolution)
  if (schema.$id) {
    const baseId = schema.$id.split('#')[0];
    ajv.addSchema(schema, baseId);
  }
  // Register under legacy URN for backward compatibility
  const urnId = `urn:hermes-protocol:schemas:${schemaFile}`;
  ajv.addSchema(schema, urnId);
  schemaCache.set(schemaFile, schema);
}

// Единственный нормативный источник весов качества. definitions.schema.json
// описывает только форму объекта и не хранит значения (иначе появляется второй источник).
const QUALITY_WEIGHT_KEYS = [
  'accuracy_and_grounding',
  'security',
  'cross_artifact_consistency',
  'structural_completeness',
  'practical_executability',
];

// Общие загрузчики конфигов (lib/validator-config.mjs): fail-closed —
// битый/отсутствующий policy-config, веса, allow-list или pipeline
// валят запуск проще, чем молча откатываться на дефолты (handoff п.6).
let POLICY_CONFIG;
try {
  POLICY_CONFIG = loadPolicyConfig(schemasDir);
} catch (error) {
  console.error(`❌ ${error.message}`);
  process.exit(1);
}
console.log(`📋 Policy config loaded: tolerance.quality_score=${POLICY_CONFIG.tolerance.quality_score}, limits.user_prompt_max_chars=${POLICY_CONFIG.limits.user_prompt_max_chars}, pipeline.mandatory_stages=${POLICY_CONFIG.pipeline.mandatory_stages}`);

let QUALITY_WEIGHTS;
try {
  QUALITY_WEIGHTS = loadQualityWeights(schemasDir, QUALITY_WEIGHT_KEYS);
  assertQualityAxesMatchSchema(QUALITY_WEIGHTS);
} catch (error) {
  console.error(`❌ ${error.message}`);
  process.exit(1);
}

const SOURCE_ALLOWLIST_PATH = path.join(schemasDir, 'common', 'source-allowlist.json');
let SOURCE_ALLOWLIST;
let MANDATORY_PIPELINE;
let TRUSTED_KEYS;
try {
  SOURCE_ALLOWLIST = loadSourceAllowlist(schemasDir);
  MANDATORY_PIPELINE = loadMandatoryPipeline(schemasDir);
  TRUSTED_KEYS = loadTrustedKeys(schemasDir);
} catch (error) {
  console.error(`❌ ${error.message}`);
  process.exit(1);
}

// Совместимый экспорт для unit-тестов: общая версия принимает schemasDir,
// исторический локальный вариант validate-json — только веса.
function assertQualityAxesMatchSchema(weights) {
  return assertQualityAxesMatchSchemaShared(weights, schemasDir);
}

function isAllowedSourceHost(host) {
  return isAllowedByList(host, SOURCE_ALLOWLIST);
}

const {
  invariantChecks: sharedInvariantChecks,
  legalContourErrors,
  executionPlanInvariantErrors,
  evaluationReportInvariantErrors,
  legalComplianceInvariantErrors,
  productStrategyInvariantErrors,
  orchestrationOutputInvariantErrors,
  nonJsonArtifactInvariantErrors,
  evalRequestInvariantErrors,
  researchOutputInvariantErrors,
  projectAarInvariantErrors,
  flightLogInvariantErrors,
  agentManifestInvariantErrors,
  signedArtifactInvariantErrors,
  regulatoryChecklistInvariantErrors,
  executionMetricsInvariantErrors,
} = createInvariantChecks({
  policyConfig: POLICY_CONFIG,
  qualityWeights: QUALITY_WEIGHTS,
  sourceAllowlist: SOURCE_ALLOWLIST,
  allowlistPath: SOURCE_ALLOWLIST_PATH,
  mandatoryPipeline: MANDATORY_PIPELINE,
  publicKeysDir: path.join(repoRoot, 'memory', 'keys', 'public'),
  trustedKeys: TRUSTED_KEYS,
});

// Wrap invariant checks to match validate-json's calling convention (4 args: data, validators, orchestrationOutput, options)
// The shared library uses 3 args for execution_plan: (data, orchestrationOutput, options)
// Note: nonJsonArtifactInvariantErrors only takes (data), no options - not in invariantChecks
const invariantChecks = {
  ...sharedInvariantChecks,
  execution_plan: (data, validators, orchestrationOutput, options = {}) => 
    executionPlanInvariantErrors(data, orchestrationOutput, options),
  eval_request: (data, validators, orchestrationOutput, options = {}) => 
    evalRequestInvariantErrors(data, validators, orchestrationOutput, options),
  flight_log: (data, validators, orchestrationOutput, options = {}) => 
    flightLogInvariantErrors(data, validators, orchestrationOutput, options),
};

// Create wrapped exports for backwards compatibility with tests
// The tests call functions with (data, validators, orchestrationOutput, options)
// but the raw library functions expect (data, orchestrationOutput, options)
const executionPlanInvariantErrorsWrapped = invariantChecks.execution_plan;
const evaluationReportInvariantErrorsWrapped = invariantChecks.evaluation_report;
const legalComplianceInvariantErrorsWrapped = invariantChecks.legal_compliance_report;
const productStrategyInvariantErrorsWrapped = invariantChecks.product_strategy;
const regulatoryChecklistInvariantErrorsWrapped = invariantChecks.regulatory_checklist;
const orchestrationOutputInvariantErrorsWrapped = invariantChecks.orchestration_output;
// nonJsonArtifactInvariantErrors is not in invariantChecks - use raw function directly
const nonJsonArtifactInvariantErrorsWrapped = nonJsonArtifactInvariantErrors;
const evalRequestInvariantErrorsWrapped = invariantChecks.eval_request;
const researchOutputInvariantErrorsWrapped = invariantChecks.research_output;
const projectAarInvariantErrorsWrapped = invariantChecks.project_aar;
const flightLogInvariantErrorsWrapped = invariantChecks.flight_log;
const agentManifestInvariantErrorsWrapped = invariantChecks.agent_manifest;
const signedArtifactInvariantErrorsWrapped = invariantChecks.signed_artifact;
const executionMetricsInvariantErrorsWrapped = invariantChecks.execution_metrics;

const schemaFiles = fs
  .readdirSync(schemasDir)
  .filter((file) => file.endsWith('.schema.json'))
  .sort();

const validators = new Map();
for (const schemaFile of schemaFiles) {
  const schema = schemaCache.get(schemaFile);
  const base = schemaFile.replace('.schema.json', '');
  // Get validator using the schema's $id (pre-registered)
  const schemaId = schema.$id || `urn:hermes-protocol:schemas:${schemaFile}`;
  const validator = ajv.getSchema(schemaId);
  if (!validator) {
    console.error(`❌ Schema not found in Ajv: ${schemaId}`);
    process.exit(1);
  }
  validators.set(base, validator);
}

const examples = fs
  .readdirSync(examplesDir)
  .filter((file) => file.endsWith('.example.json'))
  .sort();

// First pass: collect orchestration_output data by project_id for cross-checking
const orchestrationOutputsByProject = new Map();
for (const example of examples) {
  const base = example.replace('.example.json', '');
  if (base === 'orchestration_output') {
    const examplePath = path.join(examplesDir, example);
    const data = JSON.parse(fs.readFileSync(examplePath, 'utf8'));
    if (data.project_id) {
      orchestrationOutputsByProject.set(data.project_id, data);
    }
  }
}

let failed = 0;
const projectIdsByExample = new Map();
let validatedExamples = 0;
let referenceOnlyExamples = 0;
// Примеры без валидного контракта (standalone-снимки и сокращённые фрагменты,
// показывающие только размещение legal_contour): у них нет схемы, против
// которой они проходили бы валидацию, поэтому они честно перечислены здесь,
// а не пропускаются молча по NO SCHEMA. Всё остальное без схемы — ошибка.
// Если владелец добавит контракты для actualization-форм, файлы нужно
// убрать из этого списка (см. docs/code-review-2026-12-15.md, H3).
const REFERENCE_ONLY_EXAMPLES = new Set([
  'legal_contour_snapshot.example.json',
  'execution_plan.with_contour.example.json',
  'product_strategy.with_contour.example.json',
  'research_output.legal_contour_actualization.example.json',
  'research_task.legal_contour_actualization.example.json',
]);
// Варианты базового примера (тот же контракт + legal_contour): валидируем
// против базовой схемы, а не пропускаем по NO SCHEMA.
const EXAMPLE_VARIANT_SUFFIX = /\.(with_contour|legal_contour_actualization)$/;

for (const example of examples) {
  const base = example.replace('.example.json', '').replace(EXAMPLE_VARIANT_SUFFIX, '');
  const examplePath = path.join(examplesDir, example);
  const validate = validators.get(base);

  if (REFERENCE_ONLY_EXAMPLES.has(example)) {
    referenceOnlyExamples += 1;
    console.warn(`REFERENCE-ONLY  ${examplePath} (no contract schema by design, see REFERENCE_ONLY_EXAMPLES)`);
    continue;
  }

  if (!validate) {
    failed += 1;
    console.error(`NO SCHEMA  ${examplePath} (no schema for base "${base}" and not in reference-only allowlist)`);
    continue;
  }
  validatedExamples += 1;

  const data = JSON.parse(fs.readFileSync(examplePath, 'utf8'));

  if (!validate(data)) {
    failed += 1;
    console.error(`INVALID    ${examplePath}`);
    for (const error of validate.errors ?? []) {
      console.error(`  ${error.instancePath || '/'} ${error.message}`);
    }
    continue;
  }

  // Schema version check (warning only, not error)
  const schemaVersion = data.schema_version;
  if (typeof schemaVersion === 'string') {
    if (schemaVersion !== VERSION) {
      console.warn(`⚠️  VERSION MISMATCH ${examplePath}: schema_version "${schemaVersion}" != current schema version "${VERSION}"`);
    }
  } else {
    console.warn(`⚠️  MISSING VERSION ${examplePath}: no schema_version field (recommended for traceability)`);
  }

  // Pass orchestration output for cross-check if this is execution_plan
  const orchestrationOutput = data.project_id 
    ? orchestrationOutputsByProject.get(data.project_id) 
    : undefined;

  const check = invariantChecks[base];
  // Свежесть legal_contour для репозиторных примеров — warning, не ошибка:
  // статическая дата в примере не должна краснить validate через 14 дней
  // (handoff п.3). Для внешних артефактов bin-CLI держит error-режим.
  const freshnessWarnings = [];
  const invariantErrors = check
    ? check(data, validators, orchestrationOutput, { freshnessMode: 'warn', warnings: freshnessWarnings })
    : [];
  for (const warning of freshnessWarnings) {
    console.warn(`⚠️  STALE LEGAL CONTOUR ${examplePath}: ${warning} (warning only for repo examples)`);
  }

  // Provenance (Constitution v5, §4): подпись верифицируется один раз,
  // когда артефакт несёт поля подписи; для signed_artifact это уже сделал
  // диспетч инвариантов выше. Пинятся только ключи из trusted-keys.json.
  if (base !== 'signed_artifact' && (data.content_hash || data.signature)) {
    const signedErrors = invariantChecks.signed_artifact(data, {});
    for (const err of signedErrors) invariantErrors.push(`signed_artifact: ${err}`);
  }

  if (invariantErrors.length > 0) {
    failed += 1;
    console.error(`INVALID CONTRACT ${examplePath}`);
    for (const error of invariantErrors) {
      console.error(`  ${error}`);
    }
    continue;
  }

  if (typeof data.project_id === 'string') {
    projectIdsByExample.set(example, data.project_id);
  } else {
    failed += 1;
    console.error(`INVALID CONTRACT ${examplePath}`);
    console.error('  project_id is required in every example');
    continue;
  }

  console.log(`OK         ${examplePath}`);
}

// Сквозной пример — одна история: project_id должен совпадать во всех файлах examples/.
// Раньше расхождение между примерами проходило незамеченным.
const distinctProjectIds = new Set(projectIdsByExample.values());
if (distinctProjectIds.size > 1) {
  failed += 1;
  console.error('INVALID CONTRACT examples/: project_id differs between examples');
  for (const [example, projectId] of projectIdsByExample) {
    console.error(`  ${example} → ${projectId}`);
  }
}

const exampleBases = new Set(
  examples.map((file) => file.replace('.example.json', ''))
);
for (const schemaFile of schemaFiles) {
  const base = schemaFile.replace('.schema.json', '');
  if (!exampleBases.has(base)) {
    console.error(`NO EXAMPLE  ${path.join(schemasDir, schemaFile)}`);
    failed += 1;
  }
}

// Скиллы содержат много сокращённых шаблонов с плейсхолдерами. Полные JSON-инстансы
// помечаются в Markdown явно: <!-- validate-json: <schema> --> перед fenced-блоком.
// Такой блок проверяется тем же Ajv и теми же регламентными инвариантами, что и пример.
const skillContractPattern =
  /<!--\s*validate-json:\s*([a-z0-9_]+)\s*-->\s*```json\r?\n([\s\S]*?)```/g;

const skillFiles = fs
  .readdirSync(skillsDir)
  .map((name) => path.join(skillsDir, name, 'SKILL.md'))
  .filter((file) => fs.existsSync(file))
  .sort();

let skillBlocks = 0;

for (const skillFile of skillFiles) {
  const text = fs.readFileSync(skillFile, 'utf8');
  const markerCount = (text.match(/<!--\s*validate-json:/g) ?? []).length;
  let matched = 0;
  let match;

  skillContractPattern.lastIndex = 0;
  while ((match = skillContractPattern.exec(text)) !== null) {
    matched += 1;
    skillBlocks += 1;

    const [, base, json] = match;
    const line = text.slice(0, match.index).split('\n').length;
    const label = `${skillFile}:${line} (${base})`;
    const validate = validators.get(base);

    if (!validate) {
      console.warn(`NO SCHEMA  ${label} (no corresponding schema — reference-only)`);
      continue;
    }

    let data;
    try {
      data = JSON.parse(json);
    } catch (error) {
      failed += 1;
      console.error(`INVALID JSON ${label}`);
      console.error(`  ${error.message}`);
      continue;
    }

    if (!validate(data)) {
      failed += 1;
      console.error(`INVALID SKILL ${label}`);
      for (const error of validate.errors ?? []) {
        console.error(`  ${error.instancePath || '/'} ${error.message}`);
      }
      continue;
    }

    // Schema version check for skill contracts (warning only)
    const schemaVersion = data.schema_version;
    if (typeof schemaVersion === 'string') {
      if (schemaVersion !== VERSION) {
        console.warn(`⚠️  VERSION MISMATCH ${label}: schema_version "${schemaVersion}" != current schema version "${VERSION}"`);
      }
    } else {
      console.warn(`⚠️  MISSING VERSION ${label}: no schema_version field (recommended for traceability)`);
    }

    const check = invariantChecks[base];
    // Skill-блоки — репозиторный контент: свежесть legal_contour warn-only.
    const freshnessWarnings = [];
    const invariantErrors = check
      ? check(data, validators, undefined, { freshnessMode: 'warn', warnings: freshnessWarnings })
      : [];
    for (const warning of freshnessWarnings) {
      console.warn(`⚠️  STALE LEGAL CONTOUR ${label}: ${warning} (warning only for repo skill blocks)`);
    }

    // Provenance: см. блок в цикле примеров — один вызов, без дублей.
    if (base !== 'signed_artifact' && (data.content_hash || data.signature)) {
      const signedErrors = invariantChecks.signed_artifact(data, {});
      for (const err of signedErrors) invariantErrors.push(`signed_artifact: ${err}`);
    }

    if (invariantErrors.length > 0) {
      failed += 1;
      console.error(`INVALID CONTRACT ${label}`);
      for (const error of invariantErrors) {
        console.error(`  ${error}`);
      }
      continue;
    }

    console.log(`OK SKILL   ${label}`);
  }

  if (matched < markerCount) {
    failed += 1;
    console.error(
      `INVALID MARKER ${skillFile}: each <!-- validate-json: ... --> must be followed by a fenced json block`
    );
  }
}

if (skillBlocks === 0) {
  failed += 1;
  console.error('NO SKILL CONTRACT  no marked JSON contracts found in skills/*/SKILL.md');
}

if (failed > 0) {
  console.error(`\nValidation failed: ${failed} problem(s).`);
  process.exit(1);
}

const selfTestMode = process.argv.includes('--self-test');

// Self-test mode: validate negative and positive fixtures before success messages.
// runSelfTest exits the process on failure, so "All ..." is never printed after a failed test.
if (selfTestMode) {
  await runSelfTest(validators, invariantChecks);
}

console.log(`\nValidated ${validatedExamples} of ${examples.length} examples (${referenceOnlyExamples} reference-only without schema); all validated examples are valid.`);
console.log(`All ${skillBlocks} marked skill contract blocks are valid.`);

async function runSelfTest(validators, invariantChecks) {
  let totalPassed = 0;
  let totalFailed = 0;

  const invalidResult = runInvalidFixtures(validators, invariantChecks);
  totalPassed += invalidResult.passed;
  totalFailed += invalidResult.failed;

  const validResult = runValidFixtures(validators, invariantChecks);
  totalPassed += validResult.passed;
  totalFailed += validResult.failed;

  console.log(`\nSelf-test: ${totalPassed} passed, ${totalFailed} failed`);
  if (totalFailed > 0) {
    process.exit(1);
  }
}

function loadFixtureManifest(fixtureDir) {
  const manifestPath = path.join(fixtureDir, 'manifest.json');
  if (!fs.existsSync(manifestPath)) {
    console.error(`❌ Manifest not found: ${manifestPath}`);
    process.exit(1);
  }

  try {
    const manifest = JSON.parse(fs.readFileSync(manifestPath, 'utf8'));
    return manifest.fixtures ?? {};
  } catch (error) {
    console.error(`❌ Некорректный JSON в ${manifestPath}: ${error.message}`);
    process.exit(1);
  }
}

function listFixtures(fixtureDir) {
  return fs.readdirSync(fixtureDir)
    .filter((file) => file.endsWith('.json') && file !== 'manifest.json')
    .sort();
}

// Каждая запись манифеста должна указывать на существующую фикстуру.
function checkManifestCoverage(fixtureDir, fixtures, fixtureMap) {
  let ok = true;
  for (const manifestFixture of Object.keys(fixtureMap)) {
    if (!fixtures.includes(manifestFixture)) {
      console.error(
        `❌ ${path.join(fixtureDir, manifestFixture)}: есть в manifest.json, но файл фикстуры отсутствует`
      );
      ok = false;
    }
  }
  return ok;
}

// Паттерны из manifest.json компилируются безопасно: невалидная регулярка должна
// проваливать фикстуру с понятным сообщением, а не ронять self-test стектрейсом.
function compileExpectedPattern(pattern) {
  try {
    return { regex: new RegExp(pattern) };
  } catch (error) {
    return { error: `invalid regular expression /${pattern}/ in manifest.json: ${error.message}` };
  }
}

// Пре-валидация манифеста: ошибка конфигурации должна падать до запуска тестов,
// а не превращаться в «should have been rejected but passed» в рантайме.
function prevalidateInvalidFixtureManifest(fixtureDir, fixtureMap, validators, invariantChecks) {
  let problems = 0;

  for (const [fixture, meta] of Object.entries(fixtureMap)) {
    const schemaName = meta?.schema;
    if (typeof schemaName !== 'string' || !validators.has(schemaName)) {
      console.error(`❌ manifest: ${fixture}: validator для схемы "${schemaName}" не найден`);
      problems += 1;
    }

    const expectedPattern = meta?.expectedErrorPattern;
    const expectedSchemaPattern = meta?.expectedSchemaErrorPattern;

    if (!expectedPattern && !expectedSchemaPattern) {
      console.error(
        `❌ manifest: ${fixture}: укажите expectedErrorPattern и/или expectedSchemaErrorPattern`
      );
      problems += 1;
      continue;
    }

    if (expectedPattern) {
      if (typeof schemaName !== 'string' || !invariantChecks[schemaName]) {
        console.error(
          `❌ manifest: ${fixture}: для expectedErrorPattern у схемы "${schemaName}" нет invariant-функции`
        );
        problems += 1;
      }
      const compiled = compileExpectedPattern(expectedPattern);
      if (compiled.error) {
        console.error(`❌ manifest: ${fixture}: ${compiled.error}`);
        problems += 1;
      }
    }

    if (expectedSchemaPattern) {
      const compiled = compileExpectedPattern(expectedSchemaPattern);
      if (compiled.error) {
        console.error(`❌ manifest: ${fixture}: ${compiled.error}`);
        problems += 1;
      }
    }
  }

  if (problems > 0) {
    console.error(
      `\n❌ Манифест ${path.join(fixtureDir, 'manifest.json')}: ${problems} проблем(ы). Self-test не запущен.`
    );
    process.exit(1);
  }
}

function invariantErrorsForFixture(data, schemaName, validators, invariantChecks) {
  const check = invariantChecks[schemaName];
  if (!check) return '';

  try {
    // Для execution_plan передаём orchestration_output того же project_id — это делает
    // self-test эквивалентным сквозной проверке examples/.
    const orchestrationOutput = data.project_id
      ? orchestrationOutputsByProject.get(data.project_id)
      : undefined;
    // Фикстуры — репозиторный контент: свежесть legal_contour не должна
    // превращать valid-фикстуру в invalid через 14 дней после её даты.
    const freshnessWarnings = [];
    const errors = check(data, validators, orchestrationOutput, { freshnessMode: 'warn', warnings: freshnessWarnings });
    for (const warning of freshnessWarnings) {
      console.warn(`⚠️  STALE LEGAL CONTOUR fixture: ${warning} (warning only for repo fixtures)`);
    }
    return errors.join('; ');
  } catch (error) {
    return `invariant check threw: ${error.message}`;
  }
}

function runInvalidFixtures(validators, invariantChecks) {
  const invalidDir = 'tests/fixtures/invalid';
  if (!fs.existsSync(invalidDir)) {
    console.error(`❌ Self-test directory not found: ${invalidDir}`);
    process.exit(1);
  }

  console.log('\n🔬 Self-test mode: validating negative fixtures...');

  const fixtureMap = loadFixtureManifest(invalidDir);
  const fixtures = listFixtures(invalidDir);

  if (!checkManifestCoverage(invalidDir, fixtures, fixtureMap)) {
    process.exit(1);
  }

  prevalidateInvalidFixtureManifest(invalidDir, fixtureMap, validators, invariantChecks);

  let passedCount = 0;
  let failedCount = 0;

  for (const fixture of fixtures) {
    const fixturePath = path.join(invalidDir, fixture);

    let data;
    try {
      data = JSON.parse(fs.readFileSync(fixturePath, 'utf8'));
    } catch (error) {
      console.error(`❌ ${fixture}: invalid JSON (${error.message})`);
      failedCount++;
      continue;
    }

    const fixtureMeta = fixtureMap[fixture];
    if (!fixtureMeta) {
      console.error(`❌ ${fixture}: no entry in manifest.json`);
      failedCount++;
      continue;
    }

    const schemaName = fixtureMeta.schema;
    const validate = validators.get(schemaName);
    if (!validate) {
      console.error(`❌ ${fixture}: validator not found for schema ${schemaName}`);
      failedCount++;
      continue;
    }

    // 1. Схема.
    const schemaValid = validate(data);
    const schemaErrorText = schemaValid
      ? ''
      : (validate.errors ?? [])
          .map((error) => `${error.instancePath || '/'} ${error.message}`)
          .join('; ') || 'schema validation failed';

    // 2. Инварианты запускаются всегда — даже для schema-negative фикстур,
    //    чтобы defense-in-depth проверки (traversal, SSRF, allow-list) оставались покрытыми.
    const invariantErrorText = invariantErrorsForFixture(
      data,
      schemaName,
      validators,
      invariantChecks
    );

    const expectedSchemaPattern = fixtureMeta.expectedSchemaErrorPattern;
    const expectedPattern = fixtureMeta.expectedErrorPattern;

    if (!expectedSchemaPattern && !expectedPattern) {
      console.error(
        `❌ ${fixture}: укажите expectedErrorPattern и/или expectedSchemaErrorPattern в manifest.json`
      );
      failedCount++;
      continue;
    }

    const expectations = [];

    if (expectedSchemaPattern) {
      const compiled = compileExpectedPattern(expectedSchemaPattern);
      if (compiled.error) {
        expectations.push({
          ok: false,
          label: 'expectedSchemaErrorPattern to be a valid regular expression',
          actual: compiled.error,
        });
      } else {
        const schemaMatched = !schemaValid && compiled.regex.test(schemaErrorText);
        expectations.push({
          ok: schemaMatched,
          label: `schema error matching /${expectedSchemaPattern}/`,
          actual: schemaValid ? 'schema passed' : schemaErrorText,
        });
      }
    } else {
      expectations.push({
        ok: schemaValid,
        label: 'schema validation to pass',
        actual: schemaValid ? 'schema passed' : schemaErrorText,
      });
    }

    if (expectedPattern) {
      const compiled = compileExpectedPattern(expectedPattern);
      if (compiled.error) {
        expectations.push({
          ok: false,
          label: 'expectedErrorPattern to be a valid regular expression',
          actual: compiled.error,
        });
      } else {
        const invariantMatched = compiled.regex.test(invariantErrorText);
        expectations.push({
          ok: invariantMatched,
          label: `invariant error matching /${expectedPattern}/`,
          actual: invariantErrorText || 'no invariant errors',
        });
      }
    }

    const failedExpectations = expectations.filter((expectation) => !expectation.ok);

    if (failedExpectations.length === 0) {
      const details = [schemaErrorText, invariantErrorText].filter(Boolean).join('; ');
      console.log(`✅ ${fixture}: correctly rejected (${details || 'expected negative'})`);
      passedCount++;
    } else {
      console.error(`❌ ${fixture}: negative test expectations not met`);
      for (const expectation of failedExpectations) {
        console.error(`   expected ${expectation.label}; got: ${expectation.actual}`);
      }
      failedCount++;
    }
  }

  return { passed: passedCount, failed: failedCount };
}

function runValidFixtures(validators, invariantChecks) {
  const validDir = 'tests/fixtures/valid';
  if (!fs.existsSync(validDir)) {
    console.error(`❌ Self-test directory not found: ${validDir}`);
    process.exit(1);
  }

  console.log('\n🔬 Self-test mode: validating positive fixtures...');

  const fixtureMap = loadFixtureManifest(validDir);
  const fixtures = listFixtures(validDir);

  if (!checkManifestCoverage(validDir, fixtures, fixtureMap)) {
    process.exit(1);
  }

  let passedCount = 0;
  let failedCount = 0;

  for (const fixture of fixtures) {
    const fixturePath = path.join(validDir, fixture);

    let data;
    try {
      data = JSON.parse(fs.readFileSync(fixturePath, 'utf8'));
    } catch (error) {
      console.error(`❌ ${fixture}: invalid JSON (${error.message})`);
      failedCount++;
      continue;
    }

    const fixtureMeta = fixtureMap[fixture];
    if (!fixtureMeta) {
      console.error(`❌ ${fixture}: no entry in manifest.json`);
      failedCount++;
      continue;
    }

    const schemaName = fixtureMeta.schema;
    const validate = validators.get(schemaName);
    if (!validate) {
      console.error(`❌ ${fixture}: validator not found for schema ${schemaName}`);
      failedCount++;
      continue;
    }

    if (!validate(data)) {
      const schemaErrorText = (validate.errors ?? [])
        .map((error) => `${error.instancePath || '/'} ${error.message}`)
        .join('; ') || 'schema validation failed';
      console.error(`❌ ${fixture}: expected schema validation to pass; got: ${schemaErrorText}`);
      failedCount++;
      continue;
    }

    const invariantErrorText = invariantErrorsForFixture(
      data,
      schemaName,
      validators,
      invariantChecks
    );

    if (invariantErrorText) {
      console.error(
        `❌ ${fixture}: expected invariants to pass; got: ${invariantErrorText}`
      );
      failedCount++;
      continue;
    }

    console.log(`✅ ${fixture}: valid (schema and invariants passed)`);
    passedCount++;
  }

  return { passed: passedCount, failed: failedCount };
}

// Экспорт для unit-тестирования pure-функций инвариантов
// (review-hermes.md M1: выделить pure-функции и покрыть vitest unit-тестами).
// Note: we export the wrapped versions from invariantChecks for functions that have
// different calling conventions between bin (3 args) and scripts (4 args).
// The raw library functions expect: (data, orchestrationOutput, options)
// The wrapped versions expect: (data, validators, orchestrationOutput, options)
export {
  invariantChecks,
  QUALITY_WEIGHTS,
  RISK_ORDER,
  PROJECT_ID_PATTERN,
  SOURCE_ALLOWLIST,
  // Wrapped versions for backwards compatibility with tests
  executionPlanInvariantErrorsWrapped as executionPlanInvariantErrors,
  evaluationReportInvariantErrorsWrapped as evaluationReportInvariantErrors,
  legalComplianceInvariantErrorsWrapped as legalComplianceInvariantErrors,
  productStrategyInvariantErrorsWrapped as productStrategyInvariantErrors,
  regulatoryChecklistInvariantErrorsWrapped as regulatoryChecklistInvariantErrors,
  orchestrationOutputInvariantErrorsWrapped as orchestrationOutputInvariantErrors,
  nonJsonArtifactInvariantErrorsWrapped as nonJsonArtifactInvariantErrors,
  evalRequestInvariantErrorsWrapped as evalRequestInvariantErrors,
  researchOutputInvariantErrorsWrapped as researchOutputInvariantErrors,
  projectAarInvariantErrorsWrapped as projectAarInvariantErrors,
  flightLogInvariantErrorsWrapped as flightLogInvariantErrors,
  agentManifestInvariantErrorsWrapped as agentManifestInvariantErrors,
  signedArtifactInvariantErrorsWrapped as signedArtifactInvariantErrors,
  executionMetricsInvariantErrorsWrapped as executionMetricsInvariantErrors,
  isAllowedSourceHost,
  isForbiddenIpv4,
  isForbiddenIpv6,
  hostWithoutBrackets,
  assertQualityAxesMatchSchema,
  legalContourErrors,
};
