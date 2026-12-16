#!/usr/bin/env node
/**
 * Generate GraphQL SDL (Schema Definition Language) from Hermes Protocol JSON schemas.
 *
 * Creates a complete GraphQL schema with:
 * - All contract schemas (scan of schemas/ minus EXCLUDED_GRAPHQL_SCHEMAS) as GraphQL types
 * - Common definitions as shared GraphQL types
 * - Query operations for reading artifacts
 * - Mutation operations for submitting work and approvals
 * - Subscription operations for real-time updates (Stage-Gate, Self-Healing, Quality)
 * - Custom scalars for domain-specific types
 * - Directives for validation and documentation
 *
 * Output: docs/schema.graphql and docs/schema.json (introspection format)
 */

import fs from 'node:fs';
import path from 'node:path';

import { buildSchema, graphqlSync, getIntrospectionQuery } from 'graphql';

import { repoRoot } from './lib/repo-root.mjs';

const REPO_ROOT = repoRoot;
const schemasDir = path.join(REPO_ROOT, 'schemas');
const outputDir = path.join(REPO_ROOT, 'docs');
// Версия в заголовке — из package.json (единственный источник), не хардкод.
const PACKAGE_VERSION = JSON.parse(fs.readFileSync(path.join(REPO_ROOT, 'package.json'), 'utf8')).version;

function listSchemaFiles(dir, base = '') {
  const result = [];
  for (const entry of fs.readdirSync(dir, { withFileTypes: true }).sort((a, b) => a.name.localeCompare(b.name))) {
    const relative = base ? `${base}/${entry.name}` : entry.name;
    const absolute = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      result.push(...listSchemaFiles(absolute, relative));
    } else if (entry.name.endsWith('.schema.json')) {
      result.push(relative);
    }
  }
  return result;
}

function loadSchema(relativePath) {
  const content = fs.readFileSync(path.join(schemasDir, relativePath), 'utf8');
  return JSON.parse(content);
}

function pascalCase(name) {
  return String(name)
    .split(/[^0-9A-Za-z]+/)
    .filter(Boolean)
    .map((part) => part.charAt(0).toUpperCase() + part.slice(1))
    .join('');
}

function sanitizeGraphQLTypeName(name) {
  const cleaned = String(name).replace(/[^0-9A-Za-z_]/g, '_');
  if (cleaned === '') return '_';
  return /^[0-9]/.test(cleaned) ? `_${cleaned}` : cleaned;
}

function toGraphQLName(name) {
  // snake_case имена контрактных схем -> PascalCase; готовые PascalCase-имена
  // определений (StageCode, AgentId) сохраняем как есть — на них ссылается
  // рукописная часть SDL (мутации, события).
  if (/^[A-Za-z_][A-Za-z0-9_]*$/.test(name) && !name.includes('_')) return name;
  return sanitizeGraphQLTypeName(pascalCase(name) || name);
}

function toGraphQLFieldName(name) {
  // Convert snake_case to camelCase
  return name
    .split('_')
    .map((part, i) => i === 0 ? part.toLowerCase() : part.charAt(0).toUpperCase() + part.slice(1).toLowerCase())
    .join('');
}

function sanitizeGraphQLEnumValue(value) {
  // Значения enum в схемах — строки вида AgentId ("hermes-orchestrator"):
  // дефис и прочие не [0-9A-Z_] символы заменяем на '_', ведущую цифру
  // экранируем префиксом '_' ("6-act" -> "_6_ACT").
  const cleaned = String(value).toUpperCase().replace(/[^0-9A-Z_]/g, '_');
  if (cleaned === '') return '_';
  return /^[0-9]/.test(cleaned) ? `_${cleaned}` : cleaned;
}

function registerEnum(registry, gqlName, rawValues, description) {
  const sanitized = rawValues.map(sanitizeGraphQLEnumValue);
  const seen = new Map();
  for (let i = 0; i < rawValues.length; i += 1) {
    const clean = sanitized[i];
    if (seen.has(clean) && seen.get(clean) !== String(rawValues[i])) {
      throw new Error(`GraphQL enum ${gqlName}: values "${seen.get(clean)}" and "${rawValues[i]}" collide after sanitization (${clean})`);
    }
    seen.set(clean, String(rawValues[i]));
  }
  const unique = [...new Set(sanitized)];
  const existing = registry.get(gqlName);
  if (existing && existing.values.join(',') !== unique.join(',')) {
    throw new Error(`GraphQL enum name collision: ${gqlName} already registered with different values`);
  }
  registry.set(gqlName, { values: unique, description });
  return gqlName;
}

function gqlDescription(text, indent = '') {
  // Описание в GraphQL SDL предшествует определению (поле/тип/enum),
  // а не следует за ним: старый формат с описанием ПОСЛЕ поля ломал парсинг
  // на последнем поле типа (после description ожидалось имя, находился "}").
  if (!text) return '';
  const escaped = String(text).replace(/"""/g, '\\"\\"\\"');
  return `${indent}"""\n${indent}${escaped.split('\n').join(`\n${indent}`)}\n${indent}"""\n`;
}

function defNameFromRef(ref) {
  const match = String(ref).match(/#\/(?:definitions|\$defs)\/([^/]+)$/);
  return match ? match[1] : null;
}

function getGraphQLType(jsonSchema, ctx) {
  const { kinds, enumRegistry, parentName, propName, isInput } = ctx;
  // Handle $ref
  if (jsonSchema.$ref) {
    const defName = defNameFromRef(jsonSchema.$ref);
    if (!defName) return 'String';
    const kind = kinds.get(defName);
    const gqlName = sanitizeGraphQLTypeName(defName);
    if (kind === 'enum' || kind === 'scalar') return gqlName;
    if (kind === 'object') return isInput ? `${gqlName}Input` : gqlName;
    // array/other определения и неизвестные ref — JSON-скаляр (валиден везде)
    return 'JSON';
  }

  // Inline enum: регистрируем именованный тип (раньше возвращался
  // несуществующий 'Enum', и SDL не собирался вообще).
  if (jsonSchema.enum) {
    const gqlName = sanitizeGraphQLTypeName(
      jsonSchema.title ? pascalCase(jsonSchema.title) : `${parentName}${pascalCase(propName || 'Enum')}`
    );
    return registerEnum(enumRegistry, gqlName, jsonSchema.enum, jsonSchema.description);
  }

  // Handle const
  if (jsonSchema.const !== undefined) {
    return 'String';
  }

  // Комбинаторы в field-позиции: union допустим только между объектными
  // типами, во входах — никогда; безопасный общий знаменатель — JSON.
  // Одночленная комбинация раскрывается в единственный член.
  const combinator = jsonSchema.allOf || jsonSchema.anyOf || jsonSchema.oneOf;
  if (combinator) {
    if (combinator.length === 1) return getGraphQLType(combinator[0], ctx);
    return 'JSON';
  }

  // type: ['string', 'null'] и подобные массивы типов
  if (Array.isArray(jsonSchema.type)) {
    const nonNull = jsonSchema.type.find((t) => t !== 'null');
    if (!nonNull) return 'String';
    return getGraphQLType({ ...jsonSchema, type: nonNull }, ctx);
  }

  // Handle object type
  if (jsonSchema.type === 'object' || (jsonSchema.properties && !jsonSchema.type)) {
    return 'JSON'; // Use JSON scalar for complex objects
  }

  // Handle array type
  if (jsonSchema.type === 'array') {
    const itemType = jsonSchema.items ? getGraphQLType(jsonSchema.items, ctx) : 'JSON';
    return `[${itemType}]`;
  }

  // Handle string type
  if (jsonSchema.type === 'string') {
    if (jsonSchema.format === 'date-time') return 'DateTime';
    if (jsonSchema.format === 'uri' || jsonSchema.format === 'url') return 'URL';
    if (jsonSchema.format === 'email') return 'Email';
    if (jsonSchema.format === 'uuid') return 'UUID';
    return 'String';
  }

  // Handle number/integer type
  if (jsonSchema.type === 'number') return 'Float';
  if (jsonSchema.type === 'integer') return 'Int';

  // Handle boolean type
  if (jsonSchema.type === 'boolean') return 'Boolean';

  // Handle null type
  if (jsonSchema.type === 'null') return 'String';

  // Fallback
  return 'String';
}

function generateGraphQLSchema() {
  console.log('📝 Generating GraphQL SDL from JSON schemas...\n');

  const schemaFiles = listSchemaFiles(schemasDir);
  const schemas = {};

  // Load all schemas
  for (const relativePath of schemaFiles) {
    const schema = loadSchema(relativePath);
    const basename = path.basename(relativePath, '.schema.json');
    schemas[basename] = schema;
  }

  // Load definitions
  const definitionsSchema = schemas['definitions'] || loadSchema('common/definitions.schema.json');
  const definitions = definitionsSchema.definitions || {};

  // Custom scalars
  const customScalars = [
    'scalar DateTime',
    'scalar URL',
    'scalar Email',
    'scalar UUID',
    'scalar JSON',
    'scalar BigInt',
    'scalar Base64'
  ];

  // Определения из ВСЕХ схем (handoff п.5/H10): раньше брались только common,
  // из-за чего StageCode (execution_plan) и прочие локальные определения
  // оставались висячими ссылками. Коллизия имени с разным содержимым — throw.
  const collectedDefinitions = new Map();
  for (const [basename, schema] of Object.entries(schemas)) {
    for (const [defName, defSchema] of Object.entries(schema.definitions || {})) {
      const previous = collectedDefinitions.get(defName);
      if (previous && JSON.stringify(previous.schema) !== JSON.stringify(defSchema)) {
        throw new Error(`GraphQL definition collision: "${defName}" in ${previous.source} vs ${basename} with different content`);
      }
      collectedDefinitions.set(defName, { schema: defSchema, source: basename });
    }
  }

  const kinds = new Map();
  for (const [defName, { schema: defSchema }] of collectedDefinitions) {
    if (defSchema.enum) kinds.set(defName, 'enum');
    else if (defSchema.type === 'object' || defSchema.properties) kinds.set(defName, 'object');
    else if (['string', 'number', 'integer', 'boolean'].includes(defSchema.type) || defSchema.const !== undefined) kinds.set(defName, 'scalar');
    else kinds.set(defName, 'other');
  }

  const enumRegistry = new Map();

  // Скалярные и enum-определения регистрируем первыми; object-определения
  // генерируем с полями (ссылки между определениями разрешаются через kinds).
  const definitionTypeDefinitions = [];
  for (const [defName, { schema: defSchema }] of collectedDefinitions) {
    const kind = kinds.get(defName);
    const gqlName = sanitizeGraphQLTypeName(defName);
    if (kind === 'enum') {
      registerEnum(enumRegistry, gqlName, defSchema.enum, defSchema.description);
    } else if (kind === 'scalar') {
      definitionTypeDefinitions.push(`scalar ${gqlName}`);
    }
  }
  for (const [defName, { schema: defSchema }] of collectedDefinitions) {
    if (kinds.get(defName) !== 'object' || !defSchema.properties) continue;
    const gqlName = sanitizeGraphQLTypeName(defName);
    for (const isInput of [false, true]) {
      const typeName = isInput ? `${gqlName}Input` : gqlName;
      const fields = Object.entries(defSchema.properties).map(([propName, propSchema]) => {
        const fieldType = getGraphQLType(propSchema, { kinds, enumRegistry, parentName: gqlName, propName, isInput });
        const requiredMark = defSchema.required?.includes(propName) ? '!' : '';
        return `${gqlDescription(propSchema.description, '  ')}  ${toGraphQLFieldName(propName)}: ${fieldType}${requiredMark}`;
      });
      definitionTypeDefinitions.push(`${gqlDescription(defSchema.description, '')}${isInput ? 'input' : 'type'} ${typeName} {\n${fields.join('\n')}\n}`);
    }
  }

  // Контрактные схемы — скан schemas/ минус явный EXCLUDED (handoff п.5/H10).
  const EXCLUDED_GRAPHQL_SCHEMAS = new Set([
    // Сюда добавлять только с обоснованием в комментарии.
  ]);
  const contractSchemas = Object.keys(schemas)
    .filter((name) => name !== 'definitions' && !EXCLUDED_GRAPHQL_SCHEMAS.has(name))
    .sort();

  const buildFields = (cleanSchema, gqlName, isInput) =>
    Object.entries(cleanSchema.properties).map(([propName, propSchema]) => {
      const fieldType = getGraphQLType(propSchema, { kinds, enumRegistry, parentName: gqlName, propName, isInput });
      const requiredMark = cleanSchema.required?.includes(propName) ? '!' : '';
      return `${gqlDescription(propSchema.description, '  ')}  ${toGraphQLFieldName(propName)}: ${fieldType}${requiredMark}`;
    });

  // Generate object types for contract schemas
  const objectTypeDefinitions = [];

  for (const schemaName of contractSchemas) {
    if (!schemas[schemaName]) {
      throw new Error(`Contract schema "${schemaName}" disappeared between scan and generation`);
    }
    const schema = schemas[schemaName];
    const { $id, $schema, 'x-i18n': _, ...cleanSchema } = schema;
    const gqlName = toGraphQLName(schemaName);

    if (cleanSchema.properties) {
      const fields = buildFields(cleanSchema, gqlName, false);
      objectTypeDefinitions.push(`${gqlDescription(cleanSchema.description, '')}type ${gqlName} {\n${fields.join('\n')}\n}`);
    }
  }

  // Generate input types for mutations
  const inputTypeDefinitions = [];
  for (const schemaName of contractSchemas) {
    const schema = schemas[schemaName];
    const { $id, $schema, 'x-i18n': _, ...cleanSchema } = schema;
    const gqlName = toGraphQLName(schemaName);
    const inputName = `${gqlName}Input`;

    if (cleanSchema.properties) {
      const fields = buildFields(cleanSchema, gqlName, true);
      inputTypeDefinitions.push(`${gqlDescription(cleanSchema.description, '')}input ${inputName} {\n${fields.join('\n')}\n}`);
    }
  }

  // Enum-определения собираем в конце: registry к этому моменту полон
  // (определения + inline-enum'ы полей контрактов и определений).
  const enumDefinitions = [...enumRegistry.entries()].map(([name, { values, description }]) =>
    `${gqlDescription(description, '')}enum ${name} {\n${values.map((v) => `  ${v}`).join('\n')}\n}`
  );

  // Generate payload types for mutations
  const payloadTypeDefinitions = [];

  // Query type
  const queryFields = [
    '# Project queries',
    '  project(projectId: ProjectId!): ExecutionRequest',
    '  projects(filter: ProjectFilter, pagination: Pagination): ProjectConnection!',
    '  executionPlan(projectId: ProjectId!): ExecutionPlan',
    '  flightLog(projectId: ProjectId!, filter: FlightLogFilter, pagination: Pagination): FlightLogConnection!',
    '  artifact(projectId: ProjectId!, name: String!): Artifact',
    '  artifacts(projectId: ProjectId!, filter: ArtifactFilter, pagination: Pagination): ArtifactConnection!',
    '  health: HealthStatus!',
    '',
    '# Research queries',
    '  researchOutput(projectId: ProjectId!): ResearchOutput',
    '',
    '# Product queries',
    '  productStrategy(projectId: ProjectId!): ProductStrategy',
    '',
    '# Legal queries',
    '  legalComplianceReport(projectId: ProjectId!): LegalComplianceReport',
    '',
    '# Analysis queries',
    '  businessRequirements(projectId: ProjectId!): BusinessRequirements',
    '',
    '# Synthesis queries',
    '  synthesistOutput(projectId: ProjectId!): SynthesistOutput',
    '',
    '# Quality queries',
    '  evaluationReport(projectId: ProjectId!, evalId: EvalId): EvaluationReport',
    '',
    '# Final output queries',
    '  orchestrationOutput(projectId: ProjectId!): OrchestrationOutput',
    '  projectAAR(projectId: ProjectId!): ProjectAar',
    '  itLandscape(projectId: ProjectId!): ItLandscape'
  ].join('\n');

  // Mutation type
  const mutationFields = [
    '# Project mutations',
    '  createProject(input: ExecutionRequestInput!): CreateProjectPayload!',
    '  cancelProject(projectId: ProjectId!): CancelProjectPayload!',
    '',
    '# Execution mutations',
    '  approveExecutionPlan(projectId: ProjectId!, input: ApproveExecutionPlanInput!): ApproveExecutionPlanPayload!',
    '  approveStageGate(projectId: ProjectId!, stageCode: StageCode!, input: ApproveStageGateInput!): ApproveStageGatePayload!',
    '',
    '# Research mutations',
    '  submitResearchTask(projectId: ProjectId!, input: ResearchTaskInput!): SubmitResearchTaskPayload!',
    '',
    '# Product mutations',
    '  submitProductBrief(projectId: ProjectId!, input: ProductBriefInput!): SubmitProductBriefPayload!',
    '',
    '# Legal mutations',
    '  requestLegalReview(projectId: ProjectId!, input: LegalReviewRequestInput!): RequestLegalReviewPayload!',
    '',
    '# Analysis mutations',
    '  submitBAInput(projectId: ProjectId!, input: BaInputContractInput!): SubmitBAInputPayload!',
    '',
    '# Synthesis mutations',
    '  submitSynthesisBrief(projectId: ProjectId!, input: BriefSchemaInput!): SubmitSynthesisBriefPayload!',
    '',
    '# Quality mutations',
    '  requestQualityEvaluation(projectId: ProjectId!, input: EvalRequestInput!): RequestQualityEvaluationPayload!',
    '',
    '# Final gate mutation',
    '  submitFinalGate(projectId: ProjectId!, input: SubmitFinalGateInput!): SubmitFinalGatePayload!',
    '',
    '# Webhook mutations',
    '  registerWebhook(input: WebhookRegistrationInput!): RegisterWebhookPayload!',
    '  deleteWebhook(webhookId: ID!): DeleteWebhookPayload!'
  ].join('\n');

  // Subscription type
  const subscriptionFields = [
    '# Real-time subscriptions',
    '  stageGateUpdated(projectId: ProjectId!): StageGateEvent!',
    '  selfHealingEvent(projectId: ProjectId!): SelfHealingEvent!',
    '  qualityAuditCompleted(projectId: ProjectId!): QualityAuditEvent!',
    '  artifactCreated(projectId: ProjectId!): ArtifactEvent!',
    '  projectStatusChanged(projectId: ProjectId!): ProjectStatusEvent!'
  ].join('\n');

  // Build the SDL
  let sdl = `# Hermes Protocol GraphQL Schema
# Generated from JSON schemas
# Version: ${PACKAGE_VERSION}

# =============================================================================
# CUSTOM SCALARS
# =============================================================================

${customScalars.join('\n')}

# =============================================================================
# ENUMS (from common definitions)
# =============================================================================

${enumDefinitions.join('\n\n')}

# =============================================================================
# INTERFACES
# =============================================================================

interface Node {
  id: ID!
}

interface Artifact {
  id: ID!
  name: String!
  type: String!
  stage: String!
  createdAt: DateTime!
  updatedAt: DateTime!
  sizeBytes: BigInt
  downloadUrl: URL
}

# =============================================================================
# DEFINITION TYPES (common + schema-local definitions: scalars, enums, objects)
# =============================================================================

${definitionTypeDefinitions.join('\n\n')}

# =============================================================================
# OBJECT TYPES (Contract schemas)
# =============================================================================

${objectTypeDefinitions.join('\n\n')}

# =============================================================================
# INPUT TYPES (for mutations)
# =============================================================================

${inputTypeDefinitions.join('\n\n')}

# =============================================================================
# PAYLOAD TYPES (Mutation responses)
# =============================================================================

type CreateProjectPayload {
  project: ExecutionRequest!
  executionPlan: ExecutionPlan
  errors: [Error!]
}

type CancelProjectPayload {
  success: Boolean!
  project: ExecutionRequest
  errors: [Error!]
}

type ApproveExecutionPlanPayload {
  executionPlan: ExecutionPlan!
  errors: [Error!]
}

type ApproveStageGatePayload {
  executionPlan: ExecutionPlan!
  stageGateHistory: [StageGateHistoryEntry!]!
  errors: [Error!]
}

type SubmitResearchTaskPayload {
  task: ResearchTask!
  errors: [Error!]
}

type SubmitProductBriefPayload {
  brief: ProductBrief!
  errors: [Error!]
}

type RequestLegalReviewPayload {
  reviewRequest: LegalReviewRequest!
  errors: [Error!]
}

type SubmitBAInputPayload {
  baInput: BaInputContract!
  errors: [Error!]
}

type SubmitSynthesisBriefPayload {
  brief: BriefSchema!
  errors: [Error!]
}

type RequestQualityEvaluationPayload {
  evalRequest: EvalRequest!
  errors: [Error!]
}

type SubmitFinalGatePayload {
  orchestrationOutput: OrchestrationOutput!
  errors: [Error!]
}

type RegisterWebhookPayload {
  webhook: WebhookRegistration!
  errors: [Error!]
}

type DeleteWebhookPayload {
  success: Boolean!
  errors: [Error!]
}

type Error {
  code: String!
  message: String!
  field: String
  path: [String!]
}

# =============================================================================
# CONNECTION TYPES (for pagination)
# =============================================================================

type PageInfo {
  hasNextPage: Boolean!
  hasPreviousPage: Boolean!
  startCursor: String
  endCursor: String
}

type ProjectConnection {
  edges: [ProjectEdge!]!
  pageInfo: PageInfo!
  totalCount: Int!
}

type ProjectEdge {
  node: ExecutionRequest!
  cursor: String!
}

type FlightLogConnection {
  edges: [FlightLogEdge!]!
  pageInfo: PageInfo!
  totalCount: Int!
}

type FlightLogEdge {
  node: FlightLog!
  cursor: String!
}

type ArtifactConnection {
  edges: [ArtifactEdge!]!
  pageInfo: PageInfo!
  totalCount: Int!
}

type ArtifactEdge {
  node: Artifact!
  cursor: String!
}

# =============================================================================
# FILTER & PAGINATION INPUT TYPES
# =============================================================================

input Pagination {
  first: Int
  after: String
  last: Int
  before: String
}

input ProjectFilter {
  status: ExecutionStatus
  domain: DomainContext
  createdAfter: DateTime
  createdBefore: DateTime
}

input FlightLogFilter {
  agentId: AgentId
  phase: String
  startTime: DateTime
  endTime: DateTime
}

input ArtifactFilter {
  type: String
  stage: String
  createdAfter: DateTime
  createdBefore: DateTime
}

# =============================================================================
# EVENT TYPES (for subscriptions)
# =============================================================================

type StageGateEvent {
  projectId: ProjectId!
  stageCode: StageCode!
  status: StageGateStatus!
  approvedBy: String
  verdict: StageGateVerdict
  timestamp: DateTime!
}

type SelfHealingEvent {
  projectId: ProjectId!
  stageCode: StageCode!
  attempt: Int!
  status: SelfHealingStatus!
  error: String
  timestamp: DateTime!
}

type QualityAuditEvent {
  projectId: ProjectId!
  evalId: EvalId!
  overallScore: Float!
  passed: Boolean!
  criticalFindings: [CriticalFinding!]!
  timestamp: DateTime!
}

type ArtifactEvent {
  projectId: ProjectId!
  artifact: Artifact!
  operation: ArtifactOperation!
  timestamp: DateTime!
}

type ProjectStatusEvent {
  projectId: ProjectId!
  oldStatus: ExecutionStatus
  newStatus: ExecutionStatus!
  timestamp: DateTime!
}

# =============================================================================
# QUERY TYPE
# =============================================================================

type Query {
${queryFields}
}

# =============================================================================
# MUTATION TYPE
# =============================================================================

type Mutation {
${mutationFields}
}

# =============================================================================
# SUBSCRIPTION TYPE
# =============================================================================

type Subscription {
${subscriptionFields}
}

# =============================================================================
# ADDITIONAL SUPPORTING TYPES
# =============================================================================

input ApproveExecutionPlanInput {
  approvedByHuman: Boolean
  comments: String
}

input ApproveStageGateInput {
  humanVerdict: StageGateVerdict
  comments: String
}

input SubmitFinalGateInput {
  verdict: StageGateVerdict
  comments: String
}

input WebhookRegistrationInput {
  url: URL!
  events: [String!]!
}

type StageGateHistoryEntry {
  stage: Int!
  stageCode: StageCode!
  approvedByHuman: Boolean!
  humanVerdict: StageGateVerdict
  timestamp: DateTime!
}

type CriticalFinding {
  code: String!
  severity: RiskLevel!
  message: String!
  field: String
  suggestion: String
}

type WebhookRegistration {
  id: ID!
  url: URL!
  events: [String!]!
  active: Boolean!
  createdAt: DateTime!
}

type HealthStatus {
  status: HealthStatusEnum!
  version: String!
  timestamp: DateTime!
  checks: HealthChecks!
}

type HealthChecks {
  database: HealthCheckResult!
  memory: HealthCheckResult!
  agents: HealthCheckResult!
}

type HealthCheckResult {
  status: HealthCheckStatus!
  message: String
  latencyMs: Int
}

enum HealthStatusEnum {
  HEALTHY
  DEGRADED
  UNHEALTHY
}

enum HealthCheckStatus {
  OK
  FAIL
}

enum ArtifactOperation {
  CREATED
  UPDATED
  DELETED
}

enum SelfHealingStatus {
  STARTED
  COMPLETED
  FAILED
  ESCALATED
}

enum StageGateStatus {
  PENDING
  APPROVED
  REJECTED
  NEEDS_REWORK
}

# =============================================================================
# SCHEMA DIRECTIVE
# =============================================================================

directive @deprecated(reason: String) on FIELD_DEFINITION | ENUM_VALUE
directive @specifiedBy(url: String!) on SCALAR
directive @constraints(
  minLength: Int
  maxLength: Int
  pattern: String
  min: Float
  max: Float
  format: String
) on INPUT_FIELD_DEFINITION | FIELD_DEFINITION

# =============================================================================
# SCHEMA
# =============================================================================

schema {
  query: Query
  mutation: Mutation
  subscription: Subscription
}
`;

  return sdl;
}

// Main execution
try {
  const sdl = generateGraphQLSchema();

  // Валидация собранного SDL: parse + проверка типов/ссылок. Раньше
  // генератор годами писал невалидный SDL (enum с дефисами, несуществующий
  // тип Enum, висячие ссылки) — теперь это явный fail генерации и CI.
  let schema;
  try {
    schema = buildSchema(sdl);
  } catch (error) {
    console.error('❌ Generated GraphQL SDL does not build:', error.message);
    process.exit(1);
  }

  // Write SDL
  const sdlPath = path.join(outputDir, 'schema.graphql');
  fs.writeFileSync(sdlPath, sdl, 'utf8');
  console.log(`✅ Generated ${sdlPath}`);

  // Introspection — настоящий, из собранной схемы (раньше была заглушка
  // с пустым types, маскировавшая невалидность SDL).
  const introspectionResult = graphqlSync({ schema, source: getIntrospectionQuery() });
  if (introspectionResult.errors) {
    console.error('❌ GraphQL introspection failed:', introspectionResult.errors.map((e) => e.message).join('; '));
    process.exit(1);
  }
  const jsonPath = path.join(outputDir, 'schema.json');
  fs.writeFileSync(jsonPath, JSON.stringify(introspectionResult.data, null, 2), 'utf8');
  console.log(`✅ Generated ${jsonPath} (introspection)`);

  // Stats
  const typeCount = (sdl.match(/^type \w+/gm) || []).length;
  const inputCount = (sdl.match(/^input \w+/gm) || []).length;
  const enumCount = (sdl.match(/^enum \w+/gm) || []).length;
  const interfaceCount = (sdl.match(/^interface \w+/gm) || []).length;
  const scalarCount = (sdl.match(/^scalar \w+/gm) || []).length;
  const queryFieldsCount = (sdl.match(/type Query\s*\{([\s\S]*?)\n\}/)?.[1]?.match(/^\s+\w+/gm) || []).length;
  const mutationFieldsCount = (sdl.match(/type Mutation\s*\{([\s\S]*?)\n\}/)?.[1]?.match(/^\s+\w+/gm) || []).length;
  const subscriptionFieldsCount = (sdl.match(/type Subscription\s*\{([\s\S]*?)\n\}/)?.[1]?.match(/^\s+\w+/gm) || []).length;

  console.log(`\n📊 GraphQL Schema Statistics:`);
  console.log(`   Object Types: ${typeCount}`);
  console.log(`   Input Types: ${inputCount}`);
  console.log(`   Enums: ${enumCount}`);
  console.log(`   Interfaces: ${interfaceCount}`);
  console.log(`   Scalars: ${scalarCount}`);
  console.log(`   Query Fields: ${queryFieldsCount}`);
  console.log(`   Mutation Fields: ${mutationFieldsCount}`);
  console.log(`   Subscription Fields: ${subscriptionFieldsCount}`);
  console.log(`\n✅ GraphQL SDL generation completed!`);

} catch (error) {
  console.error('❌ Error generating GraphQL schema:', error);
  process.exit(1);
}