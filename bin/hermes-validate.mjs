#!/usr/bin/env node
/**
 * hermes-validate — CLI validator for Hermes Protocol artifacts
 *
 * Usage:
 *   npx hermes-validate <file.json> [--schema <type>] [--json]
 *   cat file.json | npx hermes-validate --schema <type> [--json]
 *
 * Exit codes:
 *   0 — OK (schema + invariants valid)
 *   1 — Schema validation error
 *   2 — Invariant validation error
 *   3 — Usage / input error
 *   4 — File not found / JSON parse error
 */

import fs from 'node:fs';
import path from 'node:path';
import Ajv from 'ajv';
import addFormats from 'ajv-formats';
import { repoRoot } from '../scripts/lib/repo-root.mjs';
import { createInvariantChecks } from '../scripts/lib/invariants.mjs';
import {
  loadPolicyConfig,
  loadQualityWeights,
  loadSourceAllowlist,
  loadMandatoryPipeline,
  loadTrustedKeys,
  assertQualityAxesMatchSchema,
} from '../scripts/lib/validator-config.mjs';
const REPO_ROOT = repoRoot;
const schemasDir = path.join(REPO_ROOT, 'schemas');
const examplesDir = path.join(REPO_ROOT, 'examples');

// Policy config from schemas/common/policy-config.json (Constitution v5, §4).
// require_signed_artifacts по умолчанию выключен — проверка подписи не ломает CI без ключей.
const POLICY_CONFIG = loadPolicyConfig(schemasDir);
const QUALITY_WEIGHT_KEYS = POLICY_CONFIG.quality.axes;

// Load quality weights (Constitution v5, §4).
const QUALITY_WEIGHTS = loadQualityWeights(schemasDir, QUALITY_WEIGHT_KEYS);

// Ensure quality weights match the schema's required axes
assertQualityAxesMatchSchema(QUALITY_WEIGHTS, schemasDir);

// Source allowlist for SSRF protection
const SOURCE_ALLOWLIST = loadSourceAllowlist(schemasDir);
const SOURCE_ALLOWLIST_PATH = path.join(schemasDir, 'common', 'source-allowlist.json');

// Mandatory pipeline from schema
const MANDATORY_PIPELINE = loadMandatoryPipeline(schemasDir);

// Pinned signing keys (schemas/common/trusted-keys.json): подпись доверяется,
// только если key_id запинен и fingerprint совпадает. Свой ключ пользователь
// добавляет сам через `npm run init:signing` (подпись опциональна).
const TRUSTED_KEYS = loadTrustedKeys(schemasDir);

// Create invariant checks from shared library (SSRF-гейт source-url и
// допуски/self-healing из policy-config живут внутри фабрики).
const publicKeysDir = path.resolve(
  REPO_ROOT,
  POLICY_CONFIG.security?.public_keys_path || path.join('memory', 'keys', 'public')
);
const {
  invariantChecks: sharedInvariantChecks,
  evalRequestInvariantErrors,
} = createInvariantChecks({
  policyConfig: POLICY_CONFIG,
  qualityWeights: QUALITY_WEIGHTS,
  sourceAllowlist: SOURCE_ALLOWLIST,
  allowlistPath: SOURCE_ALLOWLIST_PATH,
  mandatoryPipeline: MANDATORY_PIPELINE,
  publicKeysDir,
  trustedKeys: TRUSTED_KEYS,
});

// Override eval_request in invariantChecks to match bin's calling convention (3 args: data, validators, options)
// The shared library's evalRequestInvariantErrors expects 4 args (data, validators, _orchestrationOutput, options)
// Bin's calling code passes (data, validators, options) and does argument dispatch internally.
// For signed_artifact, use the wrapped version from sharedInvariantChecks which already binds PUBLIC_KEYS.
const invariantChecks = {
  ...sharedInvariantChecks,
  eval_request: (data, validators, options = {}) => evalRequestInvariantErrors(data, validators, undefined, options),
};

// Load all contract schemas and compile validators
const definitionsPath = path.join(schemasDir, 'common', 'definitions.schema.json');
const definitions = JSON.parse(fs.readFileSync(definitionsPath, 'utf8'));

const ajv = new Ajv({ allErrors: true, strict: true, strictRequired: true });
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

const validators = new Map();
const orchestratorOutputsByProject = new Map();

for (const schemaFile of contractSchemaFiles) {
  const schemaPath = path.join(schemasDir, schemaFile);
  if (!fs.existsSync(schemaPath)) {
    throw new Error(`Schema file not found: ${schemaPath}`);
  }
  const schema = JSON.parse(fs.readFileSync(schemaPath, 'utf8'));
  // Register under new $id (strip fragment for Ajv resolution)
  if (schema.$id) {
    const baseId = schema.$id.split('#')[0];
    ajv.addSchema(schema, baseId);
  }
  // Register under legacy URN for backward compatibility
  const urnId = `urn:hermes-protocol:schemas:${schemaFile}`;
  ajv.addSchema(schema, urnId);
  const validator = ajv.compile(schema);
  const base = schemaFile.replace('.schema.json', '');
  validators.set(base, validator);
}

// Load orchestration outputs for cross-checking (only orchestration_output examples)
const orchestrationOutputExampleFiles = fs
  .readdirSync(examplesDir)
  .filter((file) => file.endsWith('.example.json'))
  .sort();

for (const example of orchestrationOutputExampleFiles) {
  const base = example.replace('.example.json', '');
  if (base === 'orchestration_output') {
    const examplePath = path.join(examplesDir, example);
    const data = JSON.parse(fs.readFileSync(examplePath, 'utf8'));
    if (data.project_id) {
      orchestratorOutputsByProject.set(data.project_id, data);
    }
  }
}

// Публичные ключи для signed_artifact грузит фабрика инвариантов
// (publicKeysDir выше) — локального дубля loadPublicKeys здесь нет.

const exampleFiles = fs.readdirSync(examplesDir)
  .filter((f) => f.endsWith('.example.json'))
  .sort();

// ===== CLI helpers =====

function printUsage() {
  console.error(`
hermes-validate — CLI validator for Hermes Protocol artifacts

Usage:
  npx hermes-validate <file.json> [--schema <type>] [--json]
  cat file.json | npx hermes-validate --schema <type> [--json]

Options:
  --schema <type>    Schema type (e.g., execution_plan, research_output, product_strategy, ...)
                     If omitted, inferred from file name
  --json             Output machine-readable JSON result
  --freshness-mode   Override legal_contour staleness mode (warn/error)
  --self-test        Run internal self-test (validates all examples + fixtures)
  --help, -h         Show this help

Exit codes:
  0  OK (schema + invariants valid)
  1  Schema validation error
  2  Invariant validation error
  3  Usage / input error
  4  File not found / JSON parse error

Schema types:
  ${Array.from(validators.keys()).sort().join(', ')}

Examples:
  hermes-validate examples/execution_plan.example.json
  hermes-validate artifact.json --schema execution_plan --json
  cat artifact.json | hermes-validate --schema research_output
`);
}

const EXAMPLE_VARIANT_SUFFIX = /\.(with_contour|legal_contour_actualization)$/;
const REFERENCE_ONLY_EXAMPLES = new Set([
  'legal_contour_snapshot.example.json',
  'execution_plan.with_contour.example.json',
  'product_strategy.with_contour.example.json',
  'research_output.legal_contour_actualization.example.json',
  'research_task.legal_contour_actualization.example.json',
]);

function inferSchemaFromFilename(filename) {
  const base = path.basename(filename, '.json');
  if (base.endsWith('.example')) {
    const candidate = base.replace('.example', '').replace(EXAMPLE_VARIANT_SUFFIX, '');
    if (validators.has(candidate)) {
      return candidate;
    }
    return base.replace('.example', '');
  }
  // Prefer longest matching schema name to avoid prefix collisions
  const sortedNames = Array.from(validators.keys()).sort((a, b) => b.length - a.length);
  for (const schemaName of sortedNames) {
    if (base === schemaName || base.includes(schemaName)) {
      return schemaName;
    }
  }
  return null;
}

async function readInput(filePath) {
  if (!filePath || filePath === '-') {
    return new Promise((resolve, reject) => {
      let data = '';
      process.stdin.setEncoding('utf8');
      process.stdin.on('data', (chunk) => { data += chunk; });
      process.stdin.on('end', () => {
        try {
          resolve(JSON.parse(data));
        } catch {
          reject(new Error('Invalid JSON from stdin'));
        }
      });
      process.stdin.on('error', reject);
    });
  }

  if (!fs.existsSync(filePath)) {
    throw new Error(`File not found: ${filePath}`);
  }

  const content = fs.readFileSync(filePath, 'utf8');
  try {
    return JSON.parse(content);
  } catch {
    throw new Error(`Invalid JSON in ${filePath}`);
  }
}

// Файлы внутри репозитория (examples/, tests/fixtures/) — статичный
// репозиторный контент: свежесть legal_contour для них warn-only, иначе
// валидация примеров краснеет через 14 дней после даты в примере (handoff
// п.3). Всё остальное (произвольные пути, stdin) — error-режим.
function freshnessModeForPath(filePath) {
  if (!filePath || filePath === '-') return 'error';
  const relative = path.relative(REPO_ROOT, path.resolve(filePath));
  if (relative.startsWith('..')) return 'error';
  const inRepoContent =
    relative.startsWith(`examples${path.sep}`) ||
    relative.startsWith(`tests${path.sep}fixtures${path.sep}`);
  return inRepoContent ? 'warn' : 'error';
}

function validateArtifact(data, schemaName, outputJson, options = {}) {
  const freshnessWarnings = options.warnings ?? [];
  const checkOptions = { freshnessMode: options.freshnessMode ?? 'error', warnings: freshnessWarnings };
  const validate = validators.get(schemaName);
  if (!validate) {
    const errors = [`Unknown schema: ${schemaName}`];
    if (!outputJson) {
      for (const err of errors) console.error(`❌ ${err}`);
    }
    return { ok: false, exitCode: 3, errors };
  }

  // Schema validation
  const schemaValid = validate(data);
  const schemaErrors = schemaValid ? [] : (validate.errors ?? []).map(
    (e) => `${e.instancePath || '/'} ${e.message}`
  );

  if (schemaErrors.length > 0) {
    if (outputJson) {
      return { ok: false, exitCode: 1, errors: schemaErrors, phase: 'schema' };
    }
    console.error(`❌ Schema validation failed (${schemaName}):`);
    for (const err of schemaErrors) {
      console.error(`  ${err}`);
    }
    return { ok: false, exitCode: 1, errors: schemaErrors, phase: 'schema' };
  }

  // Invariant validation
  const orchestrationOutput = data.project_id
    ? orchestratorOutputsByProject.get(data.project_id)
    : undefined;

  const check = invariantChecks[schemaName];
  let invariantErrors = [];

  if (check) {
    // Call with correct arguments based on schema type
    switch (schemaName) {
      case 'execution_plan':
        invariantErrors = check(data, orchestrationOutput, checkOptions);
        break;
      case 'flight_log':
      case 'legal_compliance_report':
      case 'product_strategy':
      case 'project_aar':
      case 'regulatory_checklist':
        invariantErrors = check(data, validators, orchestrationOutput, checkOptions);
        break;
      case 'eval_request':
        invariantErrors = check(data, validators, checkOptions);
        break;
      default:
        invariantErrors = check(data, checkOptions);
        break;
    }
  }

  if (!outputJson) {
    for (const warning of freshnessWarnings) {
      console.warn(`⚠️  STALE LEGAL CONTOUR: ${warning} (warning only for repo examples/fixtures)`);
    }
  }

  // Provenance (Constitution v5, §4): if an artifact carries signature
  // fields, verify it once (pinned keys only). For schema=signed_artifact
  // the dispatch above already ran the invariant — don't double-report.
  // `require_signed_artifacts` in policy-config additionally makes the
  // signed_artifact schema itself mandatory upstream (composition choice
  // of the user; presence is enforced by that schema's required fields).
  if (schemaName !== 'signed_artifact' && data && typeof data === 'object') {
    const hasSignatureFields = Boolean(data.content_hash || data.signature);
    if (hasSignatureFields) {
      const signedErrors = invariantChecks.signed_artifact(data, checkOptions);
      for (const err of signedErrors) {
        invariantErrors.push(`signed_artifact: ${err}`);
      }
    } else if (POLICY_CONFIG.security?.require_signed_artifacts === true) {
      invariantErrors.push(
        'signed_artifact: policy-config security.require_signed_artifacts is enabled, but artifact is not wrapped/signed'
      );
    }
  }

  if (invariantErrors.length > 0) {
    if (outputJson) {
      return { ok: false, exitCode: 2, errors: invariantErrors, warnings: freshnessWarnings, phase: 'invariant' };
    }
    console.error(`❌ Invariant validation failed (${schemaName}):`);
    for (const err of invariantErrors) {
      console.error(`  ${err}`);
    }
    return { ok: false, exitCode: 2, errors: invariantErrors, warnings: freshnessWarnings, phase: 'invariant' };
  }

  if (outputJson) {
    return { ok: true, exitCode: 0, errors: [], warnings: freshnessWarnings, phase: 'ok' };
  }
  console.log(`✅ Valid: ${schemaName}`);
  return { ok: true, exitCode: 0, errors: [], warnings: freshnessWarnings, phase: 'ok' };
}

async function runSelfTest() {
  console.log('🔬 Running self-test...');
  let failed = 0;

  // Test all examples (matching scripts/validate-json.mjs semantics)
  for (const example of exampleFiles) {
    if (REFERENCE_ONLY_EXAMPLES.has(example)) {
      console.warn(`⚠️  REFERENCE-ONLY ${example} (no contract schema by design)`);
      continue;
    }
    const base = example.replace('.example.json', '').replace(EXAMPLE_VARIANT_SUFFIX, '');
    const validate = validators.get(base);
    if (!validate) {
      console.error(`❌ Example has no matching schema: ${example} (base: "${base}")`);
      failed++;
      continue;
    }

    const examplePath = path.join(examplesDir, example);
    const data = JSON.parse(fs.readFileSync(examplePath, 'utf8'));

    const result = validateArtifact(data, base, true, { freshnessMode: 'warn' });
    for (const warning of result.warnings ?? []) {
      console.warn(`⚠️  STALE LEGAL CONTOUR ${example}: ${warning} (warning only for repo examples)`);
    }
    if (!result.ok) {
      console.error(`❌ Example failed: ${example} (${result.phase}): ${result.errors.join('; ')}`);
      failed++;
    } else {
      console.log(`✅ ${example}`);
    }
  }

  // Test negative fixtures using tests/fixtures/invalid/manifest.json
  const invalidDir = path.join(REPO_ROOT, 'tests', 'fixtures', 'invalid');
  const manifestPath = path.join(invalidDir, 'manifest.json');
  if (fs.existsSync(manifestPath)) {
    const manifest = JSON.parse(fs.readFileSync(manifestPath, 'utf8'));
    const fixtureMap = manifest.fixtures ?? {};
    const fixtures = fs.readdirSync(invalidDir)
      .filter((f) => f.endsWith('.json') && f !== 'manifest.json')
      .sort();

    for (const fixture of fixtures) {
      const entry = fixtureMap[fixture];
      if (!entry || typeof entry.schema !== 'string') {
        console.error(`❌ Negative fixture missing from manifest.json: ${fixture}`);
        failed++;
        continue;
      }

      const fixturePath = path.join(invalidDir, fixture);
      const data = JSON.parse(fs.readFileSync(fixturePath, 'utf8'));
      const result = validateArtifact(data, entry.schema, true, { freshnessMode: 'warn' });

      if (result.ok) {
        console.error(`❌ Negative fixture should have been rejected (${entry.schema}): ${fixture}`);
        failed++;
        continue;
      }

      const expectedPattern = result.phase === 'schema' && entry.expectedSchemaErrorPattern
        ? entry.expectedSchemaErrorPattern
        : entry.expectedErrorPattern;
      if (expectedPattern) {
        const re = new RegExp(expectedPattern);
        if (!result.errors.some((err) => re.test(err))) {
          console.error(
            `❌ Negative fixture ${fixture} (${entry.schema}) rejected with unexpected error: ` +
            `expected /${expectedPattern}/, got [${result.errors.join('; ')}]`
          );
          failed++;
          continue;
        }
      }
      console.log(`✅ ${fixture} (correctly rejected by ${entry.schema}/${result.phase})`);
    }
  }

  if (failed > 0) {
    console.error(`\n❌ Self-test failed: ${failed} problem(s)`);
    process.exit(1);
  }
  console.log('\n✅ Self-test passed');
}

// ===== Main =====

async function main() {
  const args = process.argv.slice(2);

  if (args.includes('--help') || args.includes('-h')) {
    printUsage();
    process.exit(0);
  }

  if (args.includes('--self-test')) {
    await runSelfTest();
    process.exit(0);
  }

  // Строгий парсер аргументов: --schema потребляет следующее значение,
  // дубли и неизвестные флаги — usage error (exit 3), а не молчаливый fallback.
  let jsonOutput = false;
  let schemaName = null;
  let freshnessMode = null;
  const positionals = [];
  const usageError = (message) => {
    if (jsonOutput) {
      console.error(JSON.stringify({ ok: false, exitCode: 3, errors: [message] }));
    } else {
      console.error(`❌ ${message}`);
    }
    process.exit(3);
  };

  for (let i = 0; i < args.length; i += 1) {
    const arg = args[i];
    if (arg === '--json') {
      jsonOutput = true;
    } else if (arg === '--schema') {
      if (schemaName !== null) usageError('duplicate --schema option');
      const next = args[i + 1];
      if (next === undefined || next.startsWith('--')) usageError('--schema requires a value');
      schemaName = next;
      i += 1;
    } else if (arg.startsWith('--schema=')) {
      if (schemaName !== null) usageError('duplicate --schema option');
      schemaName = arg.slice('--schema='.length);
      if (!schemaName) usageError('--schema= requires a non-empty value');
    } else if (arg === '--freshness-mode') {
      if (freshnessMode !== null) usageError('duplicate --freshness-mode option');
      const next = args[i + 1];
      if (next === undefined || next.startsWith('--')) usageError('--freshness-mode requires a value');
      if (next !== 'warn' && next !== 'error') usageError('--freshness-mode must be "warn" or "error"');
      freshnessMode = next;
      i += 1;
    } else if (arg.startsWith('--freshness-mode=')) {
      if (freshnessMode !== null) usageError('duplicate --freshness-mode option');
      const val = arg.slice('--freshness-mode='.length);
      if (val !== 'warn' && val !== 'error') usageError('--freshness-mode= must be "warn" or "error"');
      freshnessMode = val;
    } else if (arg === '--') {
      positionals.push(...args.slice(i + 1));
      break;
    } else if (arg.startsWith('--')) {
      usageError(`unknown option: ${arg}`);
    } else {
      positionals.push(arg);
    }
  }

  if (positionals.length > 1) usageError(`expected exactly one input file, got ${positionals.length}`);

  const filePath = positionals[0] || '-';

  let data;

  try {
    data = await readInput(filePath);
  } catch (e) {
    if (jsonOutput) {
      console.error(JSON.stringify({ ok: false, exitCode: 4, errors: [e.message] }));
    } else {
      console.error(`❌ ${e.message}`);
    }
    process.exit(4);
  }

  // Infer schema from filename if not provided explicitly
  if (!schemaName && filePath !== '-') {
    schemaName = inferSchemaFromFilename(filePath);
  }

  if (!schemaName) {
    if (jsonOutput) {
      console.error(JSON.stringify({ ok: false, exitCode: 3, errors: ['Schema type not specified and could not be inferred. Use --schema <type>'] }));
    } else {
      console.error('❌ Schema type not specified and could not be inferred. Use --schema <type>');
      console.error('Available schemas:', Array.from(validators.keys()).sort().join(', '));
    }
    process.exit(3);
  }

  const effectiveFreshnessMode = freshnessMode ?? freshnessModeForPath(filePath);
  const result = validateArtifact(data, schemaName, jsonOutput, { freshnessMode: effectiveFreshnessMode });
  if (jsonOutput) {
    console.log(JSON.stringify(result));
  }
  process.exit(result.exitCode);
}

main().catch((err) => {
  console.error(`❌ Fatal error: ${err.message}`);
  if (process.argv.includes('--json')) {
    console.error(JSON.stringify({ ok: false, exitCode: 3, errors: [err.message] }));
  }
  process.exit(3);
});