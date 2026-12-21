#!/usr/bin/env node
/**
 * otel-spans.mjs
 * Reference implementation of OpenTelemetry spans for Hermes Protocol pipeline stages.
 *
 * Requires @opentelemetry/api and @opentelemetry/sdk-node (devDependencies).
 * Not wired into CI by default — import explicitly when OpenTelemetry is configured.
 *
 * Usage:
 *   import { startPipelineSpan, endPipelineSpan, getTracer } from './implementations/telemetry/otel-spans.mjs';
 *   const tracer = getTracer();
 *   const span = startPipelineSpan(tracer, 'RESEARCH', 'multi-source-researcher', { project_id: '...' });
 *   // ... run stage ...
 *   endPipelineSpan(span, 'SUCCESS');
 */

import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const require = createRequire(import.meta.url);

// Версия трейсера — из package.json, а не захардкоженная копия.
const PROTOCOL_VERSION = (() => {
  try {
    const pkgPath = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', '..', 'package.json');
    return JSON.parse(readFileSync(pkgPath, 'utf8')).version;
  } catch {
    return 'unknown';
  }
})();

let tracer = null;
let sdk = null;

const OTEL_SERVICE_NAME = process.env.OTEL_SERVICE_NAME || 'hermes-protocol-team';

function resolveOtlpEndpoint(options = {}) {
  return (
    options.otlpEndpoint ||
    process.env.OTEL_EXPORTER_OTLP_TRACES_ENDPOINT ||
    process.env.OTEL_EXPORTER_OTLP_ENDPOINT ||
    'http://localhost:4318/v1/traces'
  );
}

export function isAvailable() {
  try {
    require.resolve('@opentelemetry/api');
    return true;
  } catch {
    return false;
  }
}

export function initTracer(options = {}) {
  if (!isAvailable()) {
    console.warn('[otel-spans] @opentelemetry/api not installed — spans are no-op. Install devDependencies to enable.');
    return null;
  }

  const { NodeSDK } = require('@opentelemetry/sdk-node');
  const { getNodeAutoInstrumentations } = require('@opentelemetry/auto-instrumentations-node');
  const { OTLPTraceExporter } = require('@opentelemetry/exporter-trace-otlp-http');

  sdk = new NodeSDK({
    traceExporter: new OTLPTraceExporter({ url: resolveOtlpEndpoint(options) }),
    instrumentations: [getNodeAutoInstrumentations()],
  });

  try {
    sdk.start();
  } catch {
    console.warn('[otel-spans] OpenTelemetry SDK failed to start (no collector reachable) — spans are no-op.');
    sdk = null;
    return null;
  }
  const { trace } = require('@opentelemetry/api');
  tracer = trace.getTracer(OTEL_SERVICE_NAME, PROTOCOL_VERSION);
  return tracer;
}

export function getTracer() {
  if (tracer) return tracer;
  if (!isAvailable()) return null;
  const { trace } = require('@opentelemetry/api');
  tracer = trace.getTracer(OTEL_SERVICE_NAME, PROTOCOL_VERSION);
  return tracer;
}

/**
 * Start a span for a pipeline stage.
 * @param {object} tracer - OpenTelemetry tracer (from getTracer() or initTracer())
 * @param {string} stageCode - pipeline stage code (e.g. 'RESEARCH')
 * @param {string} agentId - agent owning the stage (e.g. 'multi-source-researcher')
 * @param {object} attributes - additional span attributes (project_id, etc.)
 * @returns {object|null} span or no-op span if OTEL unavailable
 */
export function startPipelineSpan(tracer, stageCode, agentId, attributes = {}) {
  if (!tracer || !isAvailable()) {
    return { end: () => {}, setAttribute: () => {}, updateName: () => {} };
  }
  const span = tracer.startSpan(`hermes.stage.${stageCode}`, {
    attributes: {
      'hermes.stage_code': stageCode,
      'hermes.agent_id': agentId,
      ...attributes,
    },
  });
  return span;
}

/**
 * End a pipeline stage span.
 * @param {object} span - span from startPipelineSpan()
 * @param {string} status - 'SUCCESS' | 'FAILED' | 'ESCALATED' | 'SKIPPED' | 'RETRY'
 * @param {object} attributes - additional attributes to set before ending
 */
export function endPipelineSpan(span, status = 'SUCCESS', attributes = {}) {
  if (!span || span.end === undefined) return;
  if (attributes) {
    for (const [k, v] of Object.entries(attributes)) {
      span.setAttribute(k, v);
    }
  }
  span.setAttribute('hermes.stage_status', status);
  span.end();
}

export async function shutdown() {
  if (sdk) {
    try {
      await sdk.shutdown();
    } catch {
      console.warn('[otel-spans] OpenTelemetry SDK shutdown failed (no collector reachable) — ignoring.');
    }
    return Promise.resolve();
  }
  return Promise.resolve();
}
