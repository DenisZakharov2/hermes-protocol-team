/**
 * Загрузчики конфигурации валидаторов (общие для scripts и bin — handoff п.6).
 *
 * Раньше каждый валидатор грузил конфиги по-своему: scripts падал с ❌+exit 1,
 * bin молча откатывался на дефолты (битый/отсутствующий policy-config →
 * fail-open с require_signed_artifacts=false и хардкод-допуски вместо
 * конфига). Теперь один загрузчик с fail-closed семантикой: любая проблема
 * (нет файла, битый JSON, отсутствующие разделы/оси, домены-мусор) — throw
 * с понятным сообщением; вызывающий код превращает его в exit в своём стиле.
 */
import fs from 'node:fs';
import path from 'node:path';
import { isValidAllowlistDomain } from './source-url.mjs';

function readJsonFile(filePath, label) {
  if (!fs.existsSync(filePath)) {
    throw new Error(`${label} не найден: ${filePath}`);
  }
  try {
    return JSON.parse(fs.readFileSync(filePath, 'utf8'));
  } catch (error) {
    throw new Error(`Некорректный JSON в ${label} ${filePath}: ${error.message}`);
  }
}

export function loadPolicyConfig(schemasDir) {
  const configPath = path.join(schemasDir, 'common', 'policy-config.json');
  const config = readJsonFile(configPath, 'policy config');
  if (!config.tolerance || !config.limits || !config.pipeline) {
    throw new Error(`${configPath}: отсутствуют обязательные разделы (tolerance, limits, pipeline)`);
  }
  for (const key of ['quality_score', 'financial_pp', 'nii_relative', 'nii_absolute_min']) {
    if (typeof config.tolerance[key] !== 'number' || !Number.isFinite(config.tolerance[key])) {
      throw new Error(`${configPath}: tolerance.${key} должно быть конечным числом`);
    }
  }
  if (!Number.isInteger(config.limits.self_healing_max_attempts) || config.limits.self_healing_max_attempts < 1) {
    throw new Error(`${configPath}: limits.self_healing_max_attempts должно быть положительным целым`);
  }
  if (
    config.limits.legal_checkin_max_iterations !== undefined &&
    (!Number.isInteger(config.limits.legal_checkin_max_iterations) || config.limits.legal_checkin_max_iterations < 1)
  ) {
    throw new Error(`${configPath}: limits.legal_checkin_max_iterations должно быть положительным целым`);
  }
  if (config.security?.allowed_signature_algorithms !== undefined) {
    const allowedAlgs = config.security.allowed_signature_algorithms;
    if (
      !Array.isArray(allowedAlgs) ||
      allowedAlgs.length === 0 ||
      !allowedAlgs.every((a) => ['ed25519', 'ecdsa-p256-sha256'].includes(a))
    ) {
      throw new Error(`${configPath}: security.allowed_signature_algorithms должен быть непустым массивом из [ed25519, ecdsa-p256-sha256]`);
    }
  }
  const axes = config.quality?.axes;
  if (!Array.isArray(axes) || axes.length === 0 || !axes.every((a) => typeof a === 'string' && a.length > 0)) {
    throw new Error(`${configPath}: quality.axes должен быть непустым массивом строк (единый источник списка осей качества)`);
  }
  if (new Set(axes).size !== axes.length) {
    throw new Error(`${configPath}: quality.axes содержит дубли`);
  }
  return config;
}

export function loadQualityWeights(schemasDir, weightKeys) {
  const weightsPath = path.join(schemasDir, 'common', 'quality-weights.json');
  const parsed = readJsonFile(weightsPath, 'файл весов качества');
  const weights = parsed.weights;
  if (!weights || typeof weights !== 'object' || Array.isArray(weights)) {
    throw new Error(`${weightsPath}: поле "weights" должно быть объектом`);
  }
  const keys = Object.keys(weights);
  const missing = weightKeys.filter((key) => !keys.includes(key));
  const extra = keys.filter((key) => !weightKeys.includes(key));
  if (missing.length > 0 || extra.length > 0) {
    throw new Error(`${weightsPath}: состав осей не совпадает с ожидаемым (missing: ${missing.join(', ') || '—'}; extra: ${extra.join(', ') || '—'})`);
  }
  for (const key of weightKeys) {
    const value = weights[key];
    if (typeof value !== 'number' || !Number.isFinite(value) || value < 0 || value > 1) {
      throw new Error(`${weightsPath}: вес "${key}" должен быть конечным числом в диапазоне 0–1, получено ${value}`);
    }
  }
  const sum = weightKeys.reduce((total, key) => total + weights[key], 0);
  if (!Number.isFinite(sum) || Math.abs(sum - 1) > 0.0001) {
    throw new Error(`Сумма весов качества = ${sum}, ожидается 1 (допуск 0.0001)`);
  }
  return weights;
}

/**
 * Оси QualityWeights и обязательные оси score_breakdown в схеме отчёта
 * должны совпадать как множества. Иначе взвешенная сумма проверяется
 * по неполному набору.
 */
export function assertQualityAxesMatchSchema(weights, schemasDir) {
  const schemaPath = path.join(schemasDir, 'evaluation_report.schema.json');
  const schema = readJsonFile(schemaPath, 'схема evaluation_report');
  const required = schema?.properties?.score_breakdown?.required;
  if (!Array.isArray(required) || required.length === 0) {
    throw new Error(`${schemaPath}: не найден непустой properties.score_breakdown.required`);
  }
  const weightKeys = Object.keys(weights).sort();
  const schemaKeys = [...new Set(required)].sort();
  const missingInSchema = weightKeys.filter((key) => !schemaKeys.includes(key));
  const missingInWeights = schemaKeys.filter((key) => !weightKeys.includes(key));
  if (missingInSchema.length > 0 || missingInWeights.length > 0) {
    throw new Error(`Оси QualityWeights не совпадают со score_breakdown.required: нет в схеме: ${missingInSchema.join(', ') || '—'}; нет в весах: ${missingInWeights.join(', ') || '—'}`);
  }
}

export function loadSourceAllowlist(schemasDir) {
  const allowlistPath = path.join(schemasDir, 'common', 'source-allowlist.json');
  const parsed = readJsonFile(allowlistPath, 'allow-list источников');
  const domains = parsed.allowed_domains;
  if (!Array.isArray(domains) || domains.length === 0) {
    throw new Error(`${allowlistPath}: allowed_domains должен быть непустым массивом`);
  }
  const normalized = new Set();
  for (const domain of domains) {
    if (!isValidAllowlistDomain(domain)) {
      throw new Error(`${allowlistPath}: недопустимый домен "${domain}"`);
    }
    normalized.add(domain.toLowerCase());
  }
  return normalized;
}

/**
 * Пиннинг ключей подписи: schemas/common/trusted-keys.json —
 * { "keys": [{ "key_id", "algorithm", "fingerprint": "sha256:<hex>", "demo"? }] }.
 * Подпись считается доверенной, только если key_id запинен здесь и публичный
 * ключ из memory/keys/public/ совпадает по fingerprint (см. init:signing —
 * пользователь добавляет свой ключ сам; shipped demo-пин нужен лишь для
 * примера в репозитории). Битый файл/записи — throw (fail-closed).
 * Возвращает Map key_id -> { fingerprint, algorithm, demo }.
 */
export function loadTrustedKeys(schemasDir) {
  const configPath = path.join(schemasDir, 'common', 'trusted-keys.json');
  const parsed = readJsonFile(configPath, 'конфиг доверенных ключей');
  if (!Array.isArray(parsed.keys)) {
    throw new Error(`${configPath}: поле "keys" должно быть массивом`);
  }
  const pins = new Map();
  for (const entry of parsed.keys) {
    if (!entry || typeof entry !== 'object' || Array.isArray(entry)) {
      throw new Error(`${configPath}: запись ключа должна быть объектом`);
    }
    const { key_id, fingerprint, algorithm, demo } = entry;
    if (typeof key_id !== 'string' || !key_id.trim()) {
      throw new Error(`${configPath}: key_id должен быть непустой строкой`);
    }
    if (pins.has(key_id)) {
      throw new Error(`${configPath}: дублирующийся key_id "${key_id}"`);
    }
    if (typeof fingerprint !== 'string' || !/^sha256:[a-f0-9]{64}$/.test(fingerprint)) {
      throw new Error(`${configPath}: fingerprint для key_id "${key_id}" должен быть "sha256:<64 hex>"`);
    }
    if (algorithm !== undefined && !['ed25519', 'ecdsa-p256-sha256'].includes(algorithm)) {
      throw new Error(`${configPath}: неподдерживаемый algorithm для key_id "${key_id}": ${algorithm}`);
    }
    if (demo !== undefined && typeof demo !== 'boolean') {
      throw new Error(`${configPath}: demo для key_id "${key_id}" должен быть boolean`);
    }
    pins.set(key_id, { fingerprint, algorithm, demo: demo === true });
  }
  return pins;
}

export function loadMandatoryPipeline(schemasDir) {
  const schemaPath = path.join(schemasDir, 'execution_plan.schema.json');
  const schema = readJsonFile(schemaPath, 'схема execution_plan');
  const pipeline = schema.definitions?.MandatoryPipeline?.const;
  if (!Array.isArray(pipeline) || pipeline.length !== 11) {
    throw new Error(`${schemaPath}: definitions.MandatoryPipeline.const должен содержать 11 этапов`);
  }
  return pipeline;
}
