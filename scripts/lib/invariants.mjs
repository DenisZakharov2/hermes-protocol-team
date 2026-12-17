/**
 * Общие инварианты валидаторов Hermes Protocol (handoff п.6 — паритет
 * bin ↔ scripts через общую библиотеку).
 *
 * Канонические тела — бывшие реализации scripts/validate-json.mjs:
 * bin-версии отличались только захардкоженными tolerance/self-healing
 * (теперь из policy-config) и отсутствующим legal-блоком в projectAar.
 * Фабрика принимает загруженные конфиги (lib/validator-config.mjs):
 * policyConfig, qualityWeights, sourceAllowlist, allowlistPath,
 * mandatoryPipeline, publicKeysDir. Сигнатура всех инвариантов едина:
 * (data, validators, orchestrationOutput, options) — options несёт
 * freshnessMode/warnings legal-контура (см. legalContourErrors).
 */
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { computeContentHash } from './signed-artifact.mjs';
import { validateSourceUrl, isAllowedSourceHost as isAllowedByList } from './source-url.mjs';

export const RISK_ORDER = {
  LOW: 0,
  MEDIUM: 1,
  HIGH: 2,
  CRITICAL: 3,
};

export const PROJECT_ID_PATTERN = /^[A-Z0-9_]+$/;

export const ARTIFACT_SCHEMA_BY_TYPE = {
  research_json: 'research_output',
  brief_json: 'brief_schema',
  brd_document: 'business_requirements',
  product_strategy_json: 'product_strategy',
  legal_compliance_report: 'legal_compliance_report',
  synthesist_output: 'synthesist_output',
  clarification_questions_json: 'clarification_questions',
  clarification_answers_json: 'clarification_answers',
};

export const NON_JSON_ARTIFACT_TYPES = new Set([
  'presentation',
  'executive_summary',
  'analytical_memo',
  'market_research_whitepaper',
]);

export { isAllowedByList };

/**
 * Инвариант signed_artifact: целостность content_hash (всегда, без ключей) +
 * криптографическая подпись, если доступны публичные ключи (Constitution v5, раздел 4).
 * Оркестратор подписывает артефакты перед записью в память; ключи живут в
 * memory/keys/public/ (gitignored), поэтому в CI проверяется только хеш.
 */
export function signedArtifactInvariantErrors(data, publicKeys) {
  const errors = [];
  if (!data || typeof data !== 'object' || Array.isArray(data)) {
    errors.push('signed_artifact must be an object');
    return errors;
  }
  // 1. Content hash — защита от подмены артефакта в памяти
  const expectedHash = computeContentHash(data.artifact || data);
  if (data.content_hash !== expectedHash) {
    errors.push(`content_hash mismatch: expected ${expectedHash}, got ${data.content_hash}`);
  }
  // 2. Подпись — только при наличии ключей
  if (data.signature && typeof data.signature === 'object') {
    const { algorithm, key_id, value } = data.signature;
    const publicKey = publicKeys.get(key_id);
    if (!publicKey) {
      errors.push(`unknown key_id: ${key_id}`);
    } else {
      try {
        const signatureBuffer = Buffer.from(value, 'base64url');
        const hashData = Buffer.from(data.content_hash);
        let verified = false;
        if (algorithm === 'ed25519') {
          verified = crypto.verify(null, hashData, publicKey, signatureBuffer);
        } else if (algorithm === 'ecdsa-p256-sha256') {
          verified = crypto.verify('sha256', hashData, publicKey, signatureBuffer);
        } else {
          errors.push(`unsupported algorithm: ${algorithm}`);
        }
        if (!verified && !errors.some((e) => e.includes('unsupported algorithm'))) {
          errors.push('signature verification failed');
        }
      } catch (err) {
        errors.push(`signature verification error: ${err.message}`);
      }
    }

    return errors;
  }

  return errors;
}

export function createInvariantChecks(deps) {
  const {
    policyConfig: POLICY_CONFIG,
    qualityWeights: QUALITY_WEIGHTS,
    sourceAllowlist: SOURCE_ALLOWLIST,
    allowlistPath: SOURCE_ALLOWLIST_PATH,
    mandatoryPipeline: MANDATORY_PIPELINE,
    publicKeysDir,
  } = deps;
  const PUBLIC_KEYS_DIR = publicKeysDir;

  // === LEGAL CONTOUR INVARIANT === (общий helper; раньше блок дублировался
  // в пяти инвариант-функциях дословно).
  //
  // Свежесть (14 дней) — единственная часть проверки, зависящая от контекста
  // вызова (handoff 2026-12-15 п.3, «временная бомба» дат в примерах):
  // - freshnessMode 'error' (дефолт) — внешний артефакт: устаревшая/будущая
  //   дата as_of_date — ошибка;
  // - freshnessMode 'warn' — репозиторный контент (examples/, tests/fixtures/,
  //   skill-блоки): те же нарушения уходят в options.warnings и НЕ валят
  //   валидацию. Статические примеры иначе гарантированно краснеют через
  //   14 дней после своей даты, хотя их содержимое не менялось.
  // Структурные нарушения (пустые поля, невалидная дата) — всегда ошибки.
  const LEGAL_CONTOUR_FRESHNESS_DAYS = 14;

  function legalContourErrors(data, options = {}) {
    const errors = [];
    if (!data.legal_contour) return errors;
    const warnings = options.warnings ?? [];
    const freshness = (message) => {
      if (options.freshnessMode === 'warn') warnings.push(message);
      else errors.push(message);
    };
    if (!data.legal_contour.version?.trim()) {
      errors.push('legal_contour.version must be non-empty');
    }
    if (!data.legal_contour.as_of_date?.trim()) {
      errors.push('legal_contour.as_of_date must be non-empty');
    } else {
      const asOf = new Date(data.legal_contour.as_of_date);
      if (isNaN(asOf.getTime())) {
        errors.push(`legal_contour.as_of_date "${data.legal_contour.as_of_date}" is not a valid date`);
      } else {
        const now = new Date();
        const diffDays = (now - asOf) / (1000 * 60 * 60 * 24);
        if (diffDays > LEGAL_CONTOUR_FRESHNESS_DAYS) {
          freshness(`legal_contour.as_of_date "${data.legal_contour.as_of_date}" is older than ${LEGAL_CONTOUR_FRESHNESS_DAYS} days (${Math.round(diffDays)} days)`);
        }
        if (diffDays < 0) {
          freshness(`legal_contour.as_of_date "${data.legal_contour.as_of_date}" is in the future`);
        }
      }
    }
    if (!data.legal_contour.sources_checked_at?.trim()) {
      errors.push('legal_contour.sources_checked_at must be non-empty');
    }
    return errors;
  }

  function executionPlanInvariantErrors(data, orchestrationOutput, options = {}) {
    const errors = [];
    const stages = Array.isArray(data.stages) ? data.stages : [];
    const stageIds = new Map();

    // Check stage_id continuity and uniqueness
    stages.forEach((stage, index) => {
      const expectedStageId = index + 1;
      if (stage.stage_id !== expectedStageId) {
        errors.push(
          `stage_id ${stage.stage_id} at index ${index} must be ${expectedStageId} (no gaps)`
        );
      }
      if (stageIds.has(stage.stage_code)) {
        errors.push(`duplicate stage_code ${stage.stage_code}`);
      } else {
        stageIds.set(stage.stage_code, stage.stage_id);
      }
    });

    // Check dependencies (DAG properties)
    for (const stage of stages) {
      for (const dependency of stage.depends_on ?? []) {
        if (dependency === stage.stage_code) {
          errors.push(`${stage.stage_code} depends on itself`);
        } else if (!stageIds.has(dependency)) {
          errors.push(`${stage.stage_code} depends on unknown stage_code ${dependency}`);
        } else if (stageIds.get(dependency) >= stage.stage_id) {
          errors.push(
            `${stage.stage_code} depends on ${dependency}, which is not an earlier stage`
          );
        }
      }
    }

    // Check per-stage model/provider routing overrides: схема гарантирует
    // minLength: 1, но строка из пробелов проходит схему — инвариант режет trim().
    for (const stage of stages) {
      for (const field of ['model', 'provider']) {
        if (stage[field] !== undefined && (typeof stage[field] !== 'string' || !stage[field].trim())) {
          errors.push(`${stage.stage_code}.${field} must be non-empty after trim`);
        }
      }
    }

    // Check plan-level approval flag consistency
    if (
      data.approval &&
      data.approval.approved_by_human !== (data.approval.status === 'APPROVED')
    ) {
      errors.push('approval.approved_by_human must be true only when approval.status is APPROVED');
    }

    // === LEGAL CONTOUR INVARIANT ===
    errors.push(...legalContourErrors(data, options));

    // === MANDATORY PIPELINE INVARIANT ===
    // 1. All 11 codes present exactly once
    const mandatoryCodes = MANDATORY_PIPELINE.map((p) => p.stage_code);
    const presentCodes = stages.map((s) => s.stage_code);
   
    // Check all mandatory codes are present
    for (const code of mandatoryCodes) {
      if (!presentCodes.includes(code)) {
        errors.push(`mandatory pipeline stage missing: ${code}`);
      }
    }
   
    // Check no extra codes (exactly 11 stages)
    if (stages.length !== 11) {
      errors.push(`execution plan must have exactly 11 stages (mandatory pipeline), found ${stages.length}`);
    }
   
    // Check no non-mandatory codes
    for (const code of presentCodes) {
      if (!mandatoryCodes.includes(code)) {
        errors.push(`unknown stage_code in plan: ${code} (only mandatory pipeline stages allowed)`);
      }
    }

    // 2. Relative order fixed: stage_id must match mandatory order (1..11)
    for (let i = 0; i < MANDATORY_PIPELINE.length; i++) {
      const expectedCode = MANDATORY_PIPELINE[i].stage_code;
      const expectedStageId = i + 1;
      const stage = stages.find((s) => s.stage_code === expectedCode);
      if (stage && stage.stage_id !== expectedStageId) {
        errors.push(`${expectedCode} must have stage_id ${expectedStageId} (fixed pipeline order)`);
      }
    }

    // 3. Флаги approval_required должны точно совпадать с нормативным пайплайном:
    //    true только у PLAN_APPROVAL и FINAL_GATE, false у остальных этапов.
    for (const pipe of MANDATORY_PIPELINE) {
      const stage = stages.find((s) => s.stage_code === pipe.stage_code);
      if (stage && stage.approval_required !== pipe.approval_required) {
        errors.push(
          `${pipe.stage_code} must have approval_required: ${pipe.approval_required} (mandatory pipeline)`
        );
      }
    }

    // 4. Minimal depends_on edges
    for (const pipe of MANDATORY_PIPELINE) {
      const stage = stages.find((s) => s.stage_code === pipe.stage_code);
      if (!stage) continue; // Already reported as missing
     
      // Check that all minimal dependencies are present
      for (const minDep of pipe.minimal_depends_on) {
        if (!stage.depends_on?.includes(minDep)) {
          errors.push(`${pipe.stage_code} must depend on ${minDep} (minimal pipeline dependency)`);
        }
      }
     
      // Check that depends_on doesn't contain extra dependencies beyond minimal + transitive
      // For simplicity, we only enforce that minimal deps are present
      // (transitive deps are allowed but not required to be checked here)
    }

    // 5. HITL: approval_required=true + status=COMPLETED требует человеческого утверждения.
    //    PLAN_APPROVAL подтверждается блоком approval самого плана; остальные гейты —
    //    записью APPROVED в stage_gate_history оркестратора для того же project_id.
    const planApproved =
      data.approval?.status === 'APPROVED' && data.approval?.approved_by_human === true;
    const gates = Array.isArray(orchestrationOutput?.stage_gate_history)
      ? orchestrationOutput.stage_gate_history
      : [];

    for (const stage of stages) {
      if (!stage.approval_required || stage.status !== 'COMPLETED') continue;

      if (stage.stage_code === 'PLAN_APPROVAL') {
        if (!planApproved) {
          errors.push(
            'PLAN_APPROVAL is COMPLETED but plan approval.status is not APPROVED by human'
          );
        }
        continue;
      }

      if (!orchestrationOutput) {
        errors.push(
          `stage ${stage.stage_code} has approval_required=true and status=COMPLETED but orchestration_output for ${data.project_id} is unavailable`
        );
        continue;
      }

      const gateApproved = gates.some(
        (g) => g.stage_code === stage.stage_code && g.human_verdict === 'APPROVED'
      );
      if (!gateApproved) {
        errors.push(
          `stage ${stage.stage_code} has approval_required=true and status=COMPLETED but orchestration_output has no APPROVED verdict for this stage_code`
        );
      }
    }

    // 6. Сверка ссылок истории гейтов с планом: stage_code должен указывать на тот же stage_id.
    if (orchestrationOutput) {
      for (const gate of gates) {
        const planStage = stages.find((s) => s.stage_code === gate.stage_code);
        if (planStage && gate.stage !== planStage.stage_id) {
          errors.push(
            `orchestration_output stage_gate_history stage_code ${gate.stage_code} references stage ${gate.stage}, but plan stage_id is ${planStage.stage_id}`
          );
        }
      }
    }

    return errors;
  }

  function evaluationReportInvariantErrors(data) {
    const errors = [];
    const breakdown = data.score_breakdown ?? {};

    let expected = 0;
    const missingAxes = [];
    for (const [axis, weight] of Object.entries(QUALITY_WEIGHTS)) {
      if (typeof breakdown[axis] !== 'number') {
        missingAxes.push(axis);
        continue;
      }
      expected += breakdown[axis] * weight;
    }

    // Неполный breakdown не должен молча отключать проверку суммы: отсутствующая ось —
    // это дрейф между QualityWeights и evaluation_report.schema.json, а не валидный отчёт.
    if (missingAxes.length > 0) {
      errors.push(
        `score_breakdown is missing axis ${missingAxes.map((axis) => `"${axis}"`).join(', ')} required by QualityWeights`
      );
    } else if (
      Number.isFinite(expected) &&
      Math.abs(data.overall_score - expected) > POLICY_CONFIG.tolerance.quality_score
    ) {
      errors.push(
        `overall_score ${data.overall_score} != weighted ${expected.toFixed(2)} (tolerance ${POLICY_CONFIG.tolerance.quality_score})`
      );
    }

    // passed — единственный вердикт качества. CRITICAL finding — стоп-кран:
    // он блокирует passed даже при балле выше порога. quality_threshold остаётся
    // полем контракта; 85 — типовой пример, а не второй жёстко зашитый порог.
    const findings = Array.isArray(data.critical_findings) ? data.critical_findings : [];
    const hasCritical = findings.some((finding) => finding?.severity === 'CRITICAL');
    const expectedPassed = data.overall_score >= data.quality_threshold && !hasCritical;

    if (data.passed !== expectedPassed) {
      errors.push(
        'passed must equal (overall_score >= quality_threshold && no CRITICAL critical_findings)'
      );
    }

    return errors;
  }

  function legalComplianceInvariantErrors(data, _validators, _orchestrationOutput, options = {}) {
    const errors = [];
    const audit = Array.isArray(data.compliance_audit) ? data.compliance_audit : [];
    const maxRisk = audit.reduce(
      (current, item) =>
        RISK_ORDER[item.risk_level] > RISK_ORDER[current] ? item.risk_level : current,
      'LOW'
    );

    if (audit.length > 0 && RISK_ORDER[data.overall_risk_score] < RISK_ORDER[maxRisk]) {
      errors.push(
        `overall_risk_score ${data.overall_risk_score} is lower than max audit risk ${maxRisk}`
      );
    }

    if (maxRisk === 'CRITICAL' && data.legal_status !== 'REJECTED') {
      errors.push('legal_status must be REJECTED when compliance_audit contains CRITICAL risk');
    }

    if (
      (maxRisk === 'HIGH' || maxRisk === 'CRITICAL') &&
      data.legal_status === 'APPROVED'
    ) {
      errors.push(`legal_status APPROVED is not allowed with ${maxRisk} risk`);
    }

    audit.forEach((item, index) => {
      if (!item.required_mitigation?.trim()) {
        errors.push(`compliance_audit[${index}].required_mitigation must be non-empty after trim()`);
      }
    });

    audit.forEach((item, index) => {
      if (
        (item.risk_level === 'HIGH' || item.risk_level === 'CRITICAL') &&
        item.mitigation_status === 'OPEN' &&
        data.legal_status !== 'REJECTED'
      ) {
        errors.push(
          `compliance_audit[${index}].mitigation_status must not be OPEN for ${item.risk_level} risk unless legal_status is REJECTED`
        );
      }
    });

    // === LEGAL CONTOUR INVARIANT ===
    errors.push(...legalContourErrors(data, options));

    // source_url/effective_date в compliance_audit.items — allow-list + дата
    audit.forEach((item, index) => {
      const sourceUrl = item.source_url;
      if (typeof sourceUrl === 'string' && sourceUrl.length > 0) {
        const { errors: urlErrors } = validateSourceUrl(sourceUrl, {
          label: `compliance_audit[${index}].source_url`,
          allowedHosts: SOURCE_ALLOWLIST,
          allowlistPath: SOURCE_ALLOWLIST_PATH,
        });
        errors.push(...urlErrors);
      }
      const effDate = item.effective_date;
      if (typeof effDate === 'string' && effDate.length > 0) {
        const d = new Date(effDate);
        if (isNaN(d.getTime())) {
          errors.push(`compliance_audit[${index}].effective_date "${effDate}" is not a valid date`);
        }
      }
    });

    return errors;
  }

  function productStrategyInvariantErrors(data, _validators, _orchestrationOutput, options = {}) {
    const errors = [];
    const financial = data.financial_model ?? {};
    const tariff = data.product_concept?.tariff_structure ?? {};
    const baseRate = tariff.base_rate_percent;
    const welcomeRate = tariff.welcome_rate_percent;
    const welcomeShare = financial.welcome_rate_share_percent;
    const placementRate = financial.placement_rate_percent;
    const opex = financial.opex_percent;

    // illustrative: true означает ознакомительный характер модели, но не отменяет
    // арифметику: формулы проверяются всегда.
    if (
      [baseRate, welcomeRate, welcomeShare, placementRate, opex].every((value) =>
        Number.isFinite(value)
      )
    ) {
      // МГС — регуляторный минимум раскрытия, в расчёт CoF не входит.
      // CoF — смешанная стоимость фондирования по долям портфеля.
      const blendedCof =
        baseRate * (1 - welcomeShare / 100) + welcomeRate * (welcomeShare / 100);

      if (
        !Number.isFinite(financial.cof_cost_of_funds_percent) ||
        Math.abs(financial.cof_cost_of_funds_percent - blendedCof) > POLICY_CONFIG.tolerance.financial_pp
      ) {
        errors.push(
          `cof_cost_of_funds_percent ${financial.cof_cost_of_funds_percent} != blended CoF ${blendedCof.toFixed(2)} (tolerance ${POLICY_CONFIG.tolerance.financial_pp} pp)`
        );
      }

      const nim = placementRate - blendedCof - opex;
      if (
        !Number.isFinite(financial.projected_nim_percent) ||
        Math.abs(financial.projected_nim_percent - nim) > POLICY_CONFIG.tolerance.financial_pp
      ) {
        errors.push(
          `projected_nim_percent ${financial.projected_nim_percent} != placement_rate_percent - blended CoF - opex_percent = ${nim.toFixed(2)} (tolerance ${POLICY_CONFIG.tolerance.financial_pp} pp)`
        );
      }

      const nii = (financial.funding_volume_rub * nim) / 100;
      const niiTolerance = Math.max(POLICY_CONFIG.tolerance.nii_absolute_min, Math.abs(nii) * POLICY_CONFIG.tolerance.nii_relative);
      if (
        !Number.isFinite(financial.projected_nii) ||
        Math.abs(financial.projected_nii - nii) > niiTolerance
      ) {
        errors.push(
          `projected_nii ${financial.projected_nii} != funding_volume_rub * NIM / 100 = ${nii.toFixed(2)} (tolerance max(${POLICY_CONFIG.tolerance.nii_absolute_min} rub, ${POLICY_CONFIG.tolerance.nii_relative * 100}%))`
        );
      }
    }

    const rice = data.prioritization_rice ?? {};
    if (
      [rice.reach, rice.impact, rice.confidence_percent, rice.effort, rice.score].every((value) =>
        Number.isFinite(value)
      ) &&
      rice.effort > 0
    ) {
      const expectedScore =
        (rice.reach * rice.impact * (rice.confidence_percent / 100)) / rice.effort;
      if (!Number.isFinite(expectedScore) || Math.abs(rice.score - expectedScore) > POLICY_CONFIG.tolerance.financial_pp) {
        errors.push(
          `prioritization_rice.score ${rice.score} != reach * impact * confidence_percent / 100 / effort = ${expectedScore.toFixed(2)} (tolerance ${POLICY_CONFIG.tolerance.financial_pp})`
        );
      }
    }

    // === LEGAL CONTOUR INVARIANT ===
    errors.push(...legalContourErrors(data, options));

    return errors;
  }

  function orchestrationOutputInvariantErrors(data) {
    const errors = [];
    const gates = Array.isArray(data.stage_gate_history) ? data.stage_gate_history : [];

    // Check approved_by_human matches human_verdict
    gates.forEach((gate, index) => {
      const approved = gate.human_verdict === 'APPROVED';
      if (gate.approved_by_human !== approved) {
        errors.push(
          `stage_gate_history[${index}].approved_by_human must match human_verdict APPROVED`
        );
      }
    });

    // Path traversal: artifact_root не должен содержать сегмент "..".
    if (typeof data.artifact_root === 'string') {
      const segments = data.artifact_root.split('/');
      if (segments.includes('..')) {
        errors.push('artifact_root must not contain ".." path segments (path traversal)');
      }
    }

    // Относительный путь памяти должен указывать на каталог текущего проекта.
    if (typeof data.artifact_root === 'string' && typeof data.project_id === 'string') {
      const expectedArtifactRoot = `cases/${data.project_id}/artifacts/`;
      if (data.artifact_root !== expectedArtifactRoot) {
        errors.push(
          `artifact_root must equal "cases/{project_id}/artifacts/" for this project (expected "${expectedArtifactRoot}")`
        );
      }
    }

    // Invariant for COMPLETED_APPROVED: must have APPROVED on PLAN_APPROVAL and FINAL_GATE
    if (data.execution_status === 'COMPLETED_APPROVED') {
      const planApprovalApproved = gates.some(
        (g) => g.stage_code === 'PLAN_APPROVAL' && g.human_verdict === 'APPROVED'
      );

      if (!planApprovalApproved) {
        errors.push('COMPLETED_APPROVED requires APPROVED verdict on stage_code PLAN_APPROVAL in stage_gate_history');
      }

      const finalGateApprovedIndex = gates.reduce(
        (lastIndex, gate, index) =>
          gate.stage_code === 'FINAL_GATE' && gate.human_verdict === 'APPROVED'
            ? index
            : lastIndex,
        -1
      );

      if (finalGateApprovedIndex === -1) {
        errors.push('COMPLETED_APPROVED requires APPROVED verdict on stage_code FINAL_GATE in stage_gate_history');
      } else if (
        gates.slice(finalGateApprovedIndex + 1).some((g) => g.human_verdict === 'REJECTED')
      ) {
        errors.push('REJECTED verdict found after final APPROVED in stage_gate_history');
      }
    }

    return errors;
  }

  function nonJsonArtifactInvariantErrors(data) {
    const errors = [];
    const artifact = data.artifact_data;

    if (!artifact || typeof artifact !== 'object' || Array.isArray(artifact)) {
      errors.push(
        `artifact_data must be an object for non-JSON artifact_type "${data.artifact_type}"`
      );
      return errors;
    }

    if (typeof artifact.project_id !== 'string' || artifact.project_id.length === 0) {
      errors.push(
        `artifact_data.project_id is required for non-JSON artifact_type "${data.artifact_type}"`
      );
    } else if (!PROJECT_ID_PATTERN.test(artifact.project_id)) {
      errors.push(
        `artifact_data.project_id must match ${PROJECT_ID_PATTERN} for non-JSON artifact_type "${data.artifact_type}"`
      );
    } else if (artifact.project_id !== data.project_id) {
      errors.push('artifact_data.project_id must match eval_request.project_id');
    }

    return errors;
  }

  function evalRequestInvariantErrors(data, validators, _orchestrationOutput, options = {}) {
    const errors = [];
    const schemaBase = ARTIFACT_SCHEMA_BY_TYPE[data.artifact_type];

    if (schemaBase) {
      const validateArtifact = validators.get(schemaBase);
      if (!validateArtifact) {
        errors.push(`no validator for artifact_type ${data.artifact_type} (${schemaBase})`);
        return errors;
      }

      if (!validateArtifact(data.artifact_data)) {
        for (const error of validateArtifact.errors ?? []) {
          errors.push(
            `artifact_data${error.instancePath || '/'} ${error.message} (${schemaBase})`
          );
        }
      } else {
        const invariantCheck = invariantChecks[schemaBase];
        if (invariantCheck) {
          const invariantErrors = invariantCheck(data.artifact_data, validators, undefined, options);
          for (const err of invariantErrors) {
            errors.push(`artifact_data ${err} (${schemaBase} invariant)`);
          }
        }
      }
    } else if (NON_JSON_ARTIFACT_TYPES.has(data.artifact_type)) {
      errors.push(...nonJsonArtifactInvariantErrors(data));
    } else {
      const known = [...Object.keys(ARTIFACT_SCHEMA_BY_TYPE), ...NON_JSON_ARTIFACT_TYPES];
      errors.push(
        `unknown artifact_type: ${data.artifact_type} (expected one of: ${known.join(', ')})`
      );
      return errors;
    }

    if (
      typeof data.artifact_data?.project_id === 'string' &&
      data.artifact_data.project_id !== data.project_id
    ) {
      const alreadyReported = errors.includes(
        'artifact_data.project_id must match eval_request.project_id'
      );
      if (!alreadyReported) {
        errors.push('artifact_data.project_id must match eval_request.project_id');
      }
    }

    return errors;
  }

  function researchOutputInvariantErrors(data) {
    const errors = [];
    const sources = Array.isArray(data.sources) ? data.sources : [];
    const metrics = Array.isArray(data.quantifiable_metrics) ? data.quantifiable_metrics : [];

    // 0. Прослеживаемость: source_id уникальны, метрики ссылаются на существующие источники.
    const sourceIds = new Set();
    sources.forEach((source, index) => {
      const sourceId = source?.source_id;
      if (typeof sourceId !== 'string') return;
      if (sourceIds.has(sourceId)) {
        errors.push(`sources[${index}].source_id "${sourceId}" is duplicated`);
      } else {
        sourceIds.add(sourceId);
      }
    });

    metrics.forEach((metric, index) => {
      const sourceId = metric?.source_id;
      if (typeof sourceId === 'string' && !sourceIds.has(sourceId)) {
        errors.push(
          `quantifiable_metrics[${index}].source_id "${sourceId}" does not reference any sources[].source_id`
        );
      }
    });

    // Минимум один первичный (не иллюстративный) источник.
    if (!sources.some((source) => source?.illustrative === false)) {
      errors.push(
        'sources must contain at least one source with illustrative: false (primary source)'
      );
    }

    sources.forEach((source, index) => {
      const url = source?.url;
      if (typeof url !== 'string' || url.length === 0) return;

      // Единый SSRF-гейт: HTTPS, без userinfo, порт пуст/443, без IP-литералов
      // и localhost, host в allow-list (lib/source-url.mjs).
      const { errors: urlErrors, parsed, blocked } = validateSourceUrl(url, {
        label: `sources[${index}].url`,
        allowedHosts: SOURCE_ALLOWLIST,
        allowlistPath: SOURCE_ALLOWLIST_PATH,
      });
      errors.push(...urlErrors);
      if (blocked) return;

      if (source.illustrative === false) {
        const pathname = parsed.pathname;
        const hasSegment = pathname.split('/').some((segment) => segment.length > 0);
        const isRoot = pathname === '/';
        const isSectionRoot = pathname.endsWith('/') && parsed.search.length === 0;
        if (!hasSegment || isRoot || isSectionRoot) {
          errors.push(
            `sources[${index}].url must point to a specific page, not a section root, when illustrative is false`
          );
        }
      }
    });

    return errors;
  }

  function projectAarInvariantErrors(data, _validators, _orchestrationOutput, options = {}) {
    const errors = [];
    if (typeof data.lessons_indexed_to === 'string' && typeof data.project_id === 'string') {
      const expected = `cases/${data.project_id}/`;
      if (data.lessons_indexed_to !== expected) {
        errors.push(
          `lessons_indexed_to must equal "cases/{project_id}/" for this project (expected "${expected}")`
        );
      }
    }

    // === LEGAL CONTOUR INVARIANT ===
    errors.push(...legalContourErrors(data, options));

    return errors;
  }

  function flightLogInvariantErrors(data, validators, orchestrationOutput) {
    const errors = [];
    const entries = Array.isArray(data.entries) ? data.entries : [];
    const counterFieldByEvent = {
      SELF_HEALING: 'self_healing_attempt',
      LEGAL_CHECKIN: 'legal_iteration',
    };
    const lastCounterByPhase = new Map();
    const pendingEscalations = [];

    // Max attempts from policy config (3 by default) - moved outside loop
    const maxAttempts = POLICY_CONFIG.limits.self_healing_max_attempts;

    for (const entry of entries) {
      const eventType = entry?.event_type;
      const phase = typeof entry?.phase === 'string' ? entry.phase : String(entry?.phase);

      // Любая последующая запись ERROR/BLOCKED в той же phase закрывает ожидание эскалации.
      if (eventType === 'ERROR' && entry?.status === 'BLOCKED') {
        for (let index = pendingEscalations.length - 1; index >= 0; index -= 1) {
          if (pendingEscalations[index].phase === phase) {
            pendingEscalations.splice(index, 1);
          }
        }
        continue;
      }

      const counterField = counterFieldByEvent[eventType];
      if (!counterField) continue;

      const counter = entry[counterField];
      if (!Number.isInteger(counter)) continue;

      const counterKey = `${eventType}:${phase}`;
      const expected = (lastCounterByPhase.get(counterKey) ?? 0) + 1;
      if (counter !== expected) {
        errors.push(
          `${counterField} must increase by 1 within phase "${phase}" (expected ${expected}, got ${counter})`
        );
      }
      lastCounterByPhase.set(counterKey, counter);

      // Третья неудачная попытка/итерация требует эскалации: последующего ERROR/BLOCKED
      // в той же phase или execution_status = ESCALATED у orchestration_output.
      if (counter === maxAttempts && (entry.status === 'ERROR' || entry.status === 'BLOCKED')) {
        pendingEscalations.push({ counterField, phase });
      }
    }

    if (orchestrationOutput?.execution_status !== 'ESCALATED') {
      for (const { counterField } of pendingEscalations) {
        errors.push(`${counterField} ${maxAttempts} failed without escalation`);
      }
    }

    // model/provider — непустые после trim (PR #64); legal_contour-поля — типы/даты.
    // Отдельный цикл: основной выше пропускает записи без счётчиков (continue).
    entries.forEach((entry, index) => {
      if (entry.legal_contour_version !== undefined && typeof entry.legal_contour_version !== 'string') {
        errors.push(`entries[${index}].legal_contour_version must be a string`);
      }
      if (entry.legal_check_as_of !== undefined) {
        const d = new Date(entry.legal_check_as_of);
        if (isNaN(d.getTime())) {
          errors.push(`entries[${index}].legal_check_as_of "${entry.legal_check_as_of}" is not a valid date`);
        }
      }
      if (entry.model !== undefined && (typeof entry.model !== 'string' || !entry.model.trim())) {
        errors.push(`entries[${index}].model must be non-empty after trim`);
      }
      if (entry.provider !== undefined && (typeof entry.provider !== 'string' || !entry.provider.trim())) {
        errors.push(`entries[${index}].provider must be non-empty after trim`);
      }
    });

    return errors;
  }

  // Per-agent model/provider routing (agent_manifest): декларация маршрута
  // исполнения агента. Схема гарантирует minLength: 1, инвариант режет
  // строки из пробелов и не-строки (defense-in-depth, как в risk-blank-mitigation).
  function agentManifestInvariantErrors(data) {
    const errors = [];
    for (const field of ['model', 'provider']) {
      if (data?.[field] !== undefined && (typeof data[field] !== 'string' || !data[field].trim())) {
        errors.push(`${field} must be non-empty after trim`);
      }
    }
    return errors;
  }

  function loadPublicKeys() {
    const keys = new Map();
    try {
      if (fs.existsSync(PUBLIC_KEYS_DIR)) {
        // Per-file try/catch: один нечитаемый .pub не должен отменять загрузку
        // остальных ключей. sort() — детерминированный порядок.
        for (const file of fs.readdirSync(PUBLIC_KEYS_DIR).sort()) {
          if (file.endsWith('.pem') || file.endsWith('.pub')) {
            try {
              keys.set(file.replace(/\.(pem|pub)$/, ''), fs.readFileSync(path.join(PUBLIC_KEYS_DIR, file)));
            } catch {
              console.warn(`⚠️  Не удалось прочитать публичный ключ: ${file}`);
            }
          }
        }
      }
    } catch {
      // ключи absent в CI — проверка подписи пропускается, хеш продолжает защищать целостность
    }
    return keys;
  }

  const PUBLIC_KEYS = loadPublicKeys();

  function regulatoryChecklistInvariantErrors(data, _validators, _orchestrationOutput, options = {}) {
    const errors = [];
    const items = Array.isArray(data.checklist_items) ? data.checklist_items : [];

    // === LEGAL CONTOUR INVARIANT ===
    errors.push(...legalContourErrors(data, options));

    // source_url/effective_date в checklist_items — allow-list + дата
    items.forEach((item, index) => {
      const sourceUrl = item.source_url;
      if (typeof sourceUrl === 'string' && sourceUrl.length > 0) {
        const { errors: urlErrors } = validateSourceUrl(sourceUrl, {
          label: `checklist_items[${index}].source_url`,
          allowedHosts: SOURCE_ALLOWLIST,
          allowlistPath: SOURCE_ALLOWLIST_PATH,
        });
        errors.push(...urlErrors);
      }
      const effDate = item.effective_date;
      if (typeof effDate === 'string' && effDate.length > 0) {
        const d = new Date(effDate);
        if (isNaN(d.getTime())) {
          errors.push(`checklist_items[${index}].effective_date "${effDate}" is not a valid date`);
        }
      }
    });

    return errors;
  }

  // execution_metrics: per-stage model/provider (PR #64) — схема гарантирует
  // minLength: 1, но строка из пробелов проходит схему; stage_code обязателен.
  function executionMetricsInvariantErrors(data) {
    const errors = [];
    const stages = Array.isArray(data.stage_metrics) ? data.stage_metrics : [];
    stages.forEach((stage, index) => {
      if (!stage.stage_code?.trim()) {
        errors.push(`stage_metrics[${index}].stage_code must be non-empty after trim`);
      }
      for (const field of ['model', 'provider']) {
        if (stage[field] !== undefined && (typeof stage[field] !== 'string' || !stage[field].trim())) {
          errors.push(`stage_metrics[${index}].${field} must be non-empty after trim`);
        }
      }
    });
    return errors;
  }

  const invariantChecks = {
    execution_plan: executionPlanInvariantErrors,
    execution_metrics: executionMetricsInvariantErrors,
    evaluation_report: evaluationReportInvariantErrors,
    legal_compliance_report: legalComplianceInvariantErrors,
    orchestration_output: orchestrationOutputInvariantErrors,
    eval_request: evalRequestInvariantErrors,
    research_output: researchOutputInvariantErrors,
    product_strategy: productStrategyInvariantErrors,
    project_aar: projectAarInvariantErrors,
    regulatory_checklist: regulatoryChecklistInvariantErrors,
    flight_log: flightLogInvariantErrors,
    signed_artifact: (data, options = {}) => signedArtifactInvariantErrors(data, PUBLIC_KEYS),
    agent_manifest: agentManifestInvariantErrors,
  };

  return {
    invariantChecks,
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
    legalContourErrors,
  };
}