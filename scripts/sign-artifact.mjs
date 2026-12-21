#!/usr/bin/env node
/**
 * sign-artifact — подписать артефакт своим ключом (ключ создаёт
 * пользователь сам через `npm run init:signing`; подпись опциональна).
 *
 * Режимы:
 *   1. Переподпись конверта: вход уже signed_artifact (artifact+artifact_type) —
 *      produced_at обновляется, хэш/подпись пересчитываются.
 *   2. Оборачивание сырого артефакта: нужны --type и --producer.
 *
 * Использование:
 *   npm run sign -- <file.json> [--key-id <id>] [--producer <agent>] [--type <t>] [--out <file>]
 *
 * Exit codes: 0 ok, 1 операционная ошибка, 3 usage, 4 вход не найден/не JSON.
 */
import fs from 'node:fs';
import path from 'node:path';
import { repoRoot } from './lib/repo-root.mjs';
import { createSignedArtifact } from './lib/signed-artifact.mjs';
import { writeAtomic } from './lib/atomic-write.mjs';

function printUsage() {
  console.error(`
sign-artifact — подписать артефакт Hermes Protocol своим ключом

Usage:
  npm run sign -- <file.json> [--key-id <id>] [--producer <agent>] [--type <t>] [--out <file>]

Options:
  --key-id <id>     ключ из memory/keys/private/<id>.key (для конверта — из поля signature.key_id)
  --producer <id>   автор артефакта (для сырого входа обязателен)
  --type <t>        artifact_type (для сырого входа обязателен)
  --out <file>      куда писать результат (по умолчанию stdout)
  --help, -h        Show this help

Свой ключ: npm run init:signing -- --key-id <id>
`);
}

function usageError(message) {
  console.error(`❌ ${message}`);
  printUsage();
  process.exit(3);
}

let keyId = null;
let producer = null;
let artifactType = null;
let outPath = null;
const positionals = [];
const args = process.argv.slice(2);
for (let i = 0; i < args.length; i += 1) {
  const arg = args[i];
  const valueOf = (name) => {
    if (arg === name) {
      const next = args[i + 1];
      if (next === undefined || next.startsWith('--')) usageError(`${name} requires a value`);
      i += 1;
      return next;
    }
    if (arg.startsWith(`${name}=`)) {
      const v = arg.slice(name.length + 1);
      if (!v) usageError(`${name}= requires a non-empty value`);
      return v;
    }
    return null;
  };
  let v;
  if ((v = valueOf('--key-id')) !== null) { if (keyId !== null) usageError('duplicate --key-id'); keyId = v; }
  else if ((v = valueOf('--producer')) !== null) { if (producer !== null) usageError('duplicate --producer'); producer = v; }
  else if ((v = valueOf('--type')) !== null) { if (artifactType !== null) usageError('duplicate --type'); artifactType = v; }
  else if ((v = valueOf('--out')) !== null) { if (outPath !== null) usageError('duplicate --out'); outPath = v; }
  else if (arg === '--help' || arg === '-h') { printUsage(); process.exit(0); }
  else if (arg.startsWith('--')) usageError(`unknown option: ${arg}`);
  else positionals.push(arg);
}
if (positionals.length !== 1) usageError(`expected exactly one input file, got ${positionals.length}`);

const inputPath = positionals[0];
if (!fs.existsSync(inputPath)) {
  console.error(`❌ File not found: ${inputPath}`);
  process.exit(4);
}
let input;
try {
  input = JSON.parse(fs.readFileSync(inputPath, 'utf8'));
} catch (error) {
  console.error(`❌ Invalid JSON in ${inputPath}: ${error.message}`);
  process.exit(4);
}
if (!input || typeof input !== 'object' || Array.isArray(input)) {
  console.error('❌ Input must be a JSON object (artifact or signed_artifact envelope)');
  process.exit(4);
}

const isEnvelope = typeof input.artifact_type === 'string' && input.artifact && typeof input.artifact === 'object';
keyId ??= isEnvelope ? input.signature?.key_id : undefined;
if (!keyId) usageError('--key-id is required (or a key_id in the envelope signature)');
if (!/^[A-Za-z0-9][A-Za-z0-9._-]*$/.test(keyId) || keyId.includes('..')) {
  console.error(`❌ Invalid --key-id "${keyId}"`);
  process.exit(3);
}

const privatePath = path.join(repoRoot, 'memory', 'keys', 'private', `${keyId}.key`);
if (!fs.existsSync(privatePath)) {
  console.error(`❌ Private key not found: ${privatePath}`);
  console.error(`   Create and pin your own key first: npm run init:signing -- --key-id ${keyId}`);
  process.exit(1);
}
const privateKey = fs.readFileSync(privatePath, 'utf8');

let artifact;
let type;
let producerId;
const extra = {};
if (isEnvelope) {
  artifact = input.artifact;
  type = artifactType ?? input.artifact_type;
  producerId = producer ?? input.producer_agent_id;
  if (input.project_id) extra.project_id = input.project_id;
  if (input.schema_version) extra.schema_version = input.schema_version;
  if (input.parent_hashes) extra.parent_hashes = input.parent_hashes;
  if (input.trust_level) extra.trust_level = input.trust_level;
} else {
  artifact = input;
  type = artifactType;
  producerId = producer;
  if (!type) usageError('--type is required when wrapping a raw artifact');
  if (!producerId) usageError('--producer is required when wrapping a raw artifact');
  if (typeof input.project_id === 'string') extra.project_id = input.project_id;
}
if (!producerId) usageError('--producer is required (envelope has no producer_agent_id)');

const signed = createSignedArtifact(artifact, type, producerId, privateKey, keyId, 'ed25519', extra);
// Stable, readable key order matching examples/signed_artifact.example.json
const ordered = { artifact_type: signed.artifact_type };
if (signed.project_id) ordered.project_id = signed.project_id;
ordered.artifact = signed.artifact;
ordered.producer_agent_id = signed.producer_agent_id;
ordered.produced_at = signed.produced_at;
ordered.content_hash = signed.content_hash;
ordered.signature = signed.signature;
ordered.trust_level = signed.trust_level;
ordered.parent_hashes = signed.parent_hashes;
if (signed.schema_version) ordered.schema_version = signed.schema_version;

const output = `${JSON.stringify(ordered, null, 2)}\n`;
if (outPath) {
  writeAtomic(outPath, output);
  console.error(`✅ Signed artifact written to ${outPath} (key_id: ${keyId})`);
} else {
  process.stdout.write(output);
}
