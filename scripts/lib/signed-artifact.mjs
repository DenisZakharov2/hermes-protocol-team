#!/usr/bin/env node
/**
 * signed-artifact.mjs
 * Reference implementation for verifying and creating signed Hermes Protocol artifacts.
 * Uses Node.js built-in crypto (Ed25519 / ECDSA). No external dependencies.
 */

import crypto from 'node:crypto';

/**
 * Deterministic JSON stringify — recursively sorted keys, stable canonical form.
 * Production may swap in RFC 8785 (JCS).
 */
export function canonicalizeJson(obj, seen = new Set()) {
  if (obj === null) {
    return 'null';
  }
  const type = typeof obj;
  if (type === 'string' || type === 'boolean') {
    return JSON.stringify(obj);
  }
  if (type === 'number') {
    if (!Number.isFinite(obj)) {
      throw new TypeError(`cannot canonicalize non-finite number: ${obj}`);
    }
    return JSON.stringify(obj);
  }
  if (type !== 'object') {
    // undefined/function/symbol/bigint have no JSON representation; silently
    // serializing them (undefined) or colliding them (NaN -> null) would
    // produce ambiguous hashes, so fail loudly instead.
    throw new TypeError(`cannot canonicalize value of type ${type}`);
  }
  if (seen.has(obj)) {
    throw new TypeError('cannot canonicalize circular structure');
  }
  seen.add(obj);
  try {
    if (Array.isArray(obj)) {
      return `[${obj.map((item) => canonicalizeJson(item, seen)).join(',')}]`;
    }
    const proto = Object.getPrototypeOf(obj);
    if (proto !== Object.prototype && proto !== null) {
      throw new TypeError(
        `cannot canonicalize non-plain object: ${obj.constructor?.name ?? 'unknown'}`
      );
    }
    const keys = Object.keys(obj).sort();
    return `{${keys.map((key) => `${JSON.stringify(key)}:${canonicalizeJson(obj[key], seen)}`).join(',')}}`;
  } finally {
    seen.delete(obj);
  }
}

/**
 * Compute content hash of an artifact (without signature fields).
 * Returns 'sha256:<hex>'.
 *
 * NOTE: the hash (and the signature over it) covers the inner `artifact`
 * payload only. Envelope fields of signed_artifact (trust_level,
 * producer_agent_id, produced_at, parent_hashes, artifact_type) are NOT
 * authenticated by content_hash today — consumers must not treat them as
 * signed. See docs/code-review-2026-12-15.md (F1) for the migration plan.
 */
export function computeContentHash(artifact) {
  if (artifact === null || typeof artifact !== 'object') {
    throw new TypeError('artifact must be an object or array to compute content_hash');
  }
  const copy = structuredClone(artifact);
  delete copy.signature;
  delete copy.content_hash;
  const canonical = canonicalizeJson(copy);
  const hash = crypto.createHash('sha256').update(canonical).digest('hex');
  return `sha256:${hash}`;
}

/**
 * Verify a signed_artifact.
 * @param {object} signed - the signed_artifact object
 * @param {Map<string, string|Buffer>} publicKeys - map of key_id -> public key (PEM or raw)
 * @returns {{valid: boolean, errors: string[], trust_level: string}}
 */
export function verifySignedArtifact(signed, publicKeys = new Map()) {
  const errors = [];

  if (!signed || typeof signed !== 'object' || Array.isArray(signed)) {
    return { valid: false, errors: ['signed artifact must be an object'], trust_level: 'untrusted' };
  }

  // 1. Recompute content hash
  const expectedHash = computeContentHash(signed.artifact || signed);
  if (signed.content_hash !== expectedHash) {
    errors.push(`content_hash mismatch: expected ${expectedHash}, got ${signed.content_hash}`);
  }

  // 2. Verify signature. A missing signature must never yield valid:true —
  // hash-only verification is reported as an error, not silently upgraded
  // to a trust level.
  if (!signed.signature) {
    errors.push('signature missing: artifact is not signed');
  } else if (publicKeys.size > 0) {
    const { algorithm, key_id, value } = signed.signature;
    const publicKey = publicKeys.get(key_id);

    if (!publicKey) {
      errors.push(`unknown key_id: ${key_id}`);
    } else {
      try {
        const signatureBuffer = Buffer.from(value, 'base64url');
        const data = Buffer.from(signed.content_hash);

        let verified = false;
        if (algorithm === 'ed25519') {
          verified = crypto.verify(null, data, publicKey, signatureBuffer);
        } else if (algorithm === 'ecdsa-p256-sha256') {
          verified = crypto.verify('sha256', data, publicKey, signatureBuffer);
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
  } else if (signed.signature) {
    errors.push('signature present but no public keys provided for verification');
  }

  const valid = errors.length === 0;
  const trust_level = valid ? (signed.trust_level || 'signed-and-verified') : 'untrusted';

  return { valid, errors, trust_level };
}

/**
 * Create a signed artifact (for testing / orchestrator).
 */
export function createSignedArtifact(artifact, artifactType, agentId, privateKey, keyId, algorithm = 'ed25519') {
  const content_hash = computeContentHash(artifact);
  const data = Buffer.from(content_hash);

  let signatureValue;
  if (algorithm === 'ed25519') {
    signatureValue = crypto.sign(null, data, privateKey).toString('base64url');
  } else {
    signatureValue = crypto.sign('sha256', data, privateKey).toString('base64url');
  }

  return {
    artifact_type: artifactType,
    artifact,
    producer_agent_id: agentId,
    produced_at: new Date().toISOString(),
    content_hash,
    signature: {
      algorithm,
      key_id: keyId,
      value: signatureValue
    },
    trust_level: 'agent-produced',
    parent_hashes: []
  };
}

/**
 * Generate an Ed25519 key pair (run once, store PEMs in memory/keys/).
 */
export function generateEd25519KeyPair() {
  const { publicKey, privateKey } = crypto.generateKeyPairSync('ed25519');
  return {
    publicKey: publicKey.export({ type: 'spki', format: 'pem' }),
    privateKey: privateKey.export({ type: 'pkcs8', format: 'pem' })
  };
}
