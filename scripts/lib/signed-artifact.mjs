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
 * Compute content hash of a signed_artifact ENVELOPE (without signature fields).
 * Returns 'sha256:<hex>'.
 *
 * Scheme v2 (opt-in signing, handoff item 4): the hash — and the signature
 * over it — covers the whole envelope minus `signature`/`content_hash`:
 * inner `artifact`, `artifact_type`, `producer_agent_id`, `produced_at`,
 * `trust_level`, `parent_hashes`, and `project_id`/`schema_version` when
 * present. Mutating any envelope field therefore invalidates the signature.
 * (Scheme v1 covered the inner artifact only; envelope signatures from
 * v1 are intentionally invalid now.)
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
 * Fingerprint of a public key: 'sha256:<hex>' over the SPKI DER encoding.
 * This is the value pinned in schemas/common/trusted-keys.json.
 * Accepts PEM string/Buffer or a KeyObject.
 */
export function fingerprintPublicKey(publicKey) {
  const keyObject = publicKey && typeof publicKey === 'object' && publicKey.type
    ? publicKey
    : crypto.createPublicKey(publicKey);
  const der = keyObject.export({ type: 'spki', format: 'der' });
  return `sha256:${crypto.createHash('sha256').update(der).digest('hex')}`;
}

/**
 * Verify a signed_artifact.
 * @param {object} signed - the signed_artifact object
 * @param {Map<string, string|Buffer>} publicKeys - map of key_id -> public key (PEM or raw)
 * @param {Map<string, {fingerprint: string, algorithm?: string}>} [trustedKeys] - optional pin map (key_id -> fingerprint).
 *   When provided, a signature is trusted only if its key_id is pinned here AND the
 *   presented public key's fingerprint matches the pin. When omitted, the caller-supplied
 *   publicKeys map itself is the trust set (library/test usage).
 * @returns {{valid: boolean, errors: string[], trust_level: string}}
 */
export function verifySignedArtifact(signed, publicKeys = new Map(), trustedKeys = undefined, options = {}) {
  const errors = [];

  if (!signed || typeof signed !== 'object' || Array.isArray(signed)) {
    return { valid: false, errors: ['signed artifact must be an object'], trust_level: 'untrusted' };
  }

  // 1. Recompute content hash over the whole envelope (scheme v2)
  const expectedHash = computeContentHash(signed);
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

    // Pinning (when caller provides trustedKeys): only pinned key_ids are
    // trusted, and the presented public key must match the pinned fingerprint.
    // A dropped-in *.pub file with no pin therefore gets no trust.
    let pinError = null;
    if (trustedKeys !== undefined) {
      const pin = trustedKeys.get(key_id);
      if (!pin) {
        pinError = `unpinned key_id: ${key_id} (not in trusted-keys.json; run npm run init:signing to pin your own key)`;
      } else if (pin.algorithm && pin.algorithm !== algorithm) {
        pinError = `pinned algorithm mismatch for key_id: ${key_id} (pinned ${pin.algorithm}, signature ${algorithm})`;
      } else if (publicKey && fingerprintPublicKey(publicKey) !== pin.fingerprint) {
        pinError = `key fingerprint mismatch for key_id: ${key_id} (pinned ${pin.fingerprint})`;
      }
    }

    if (pinError) {
      errors.push(pinError);
    } else if (!publicKey) {
      errors.push(`unknown key_id: ${key_id}`);
    } else {
      const allowedAlgorithms = Array.isArray(options.allowedAlgorithms) && options.allowedAlgorithms.length > 0
        ? options.allowedAlgorithms
        : ['ed25519', 'ecdsa-p256-sha256'];
      if (!allowedAlgorithms.includes(algorithm)) {
        errors.push(`unsupported algorithm: ${algorithm} (allowed: ${allowedAlgorithms.join(', ')})`);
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
 * Scheme v2: the envelope (including produced_at/trust_level/project_id)
 * is assembled first, hashed, and the hash is signed.
 * `envelopeExtra` may set: produced_at, trust_level, parent_hashes,
 * project_id, schema_version. producer_agent_id is the artifact author;
 * the signer is whoever holds the private key for keyId (may differ).
 */
export function createSignedArtifact(artifact, artifactType, agentId, privateKey, keyId, algorithm = 'ed25519', envelopeExtra = {}) {
  const envelope = {
    artifact_type: artifactType,
    artifact,
    producer_agent_id: agentId,
    produced_at: envelopeExtra.produced_at ?? new Date().toISOString(),
    trust_level: envelopeExtra.trust_level ?? 'agent-produced',
    parent_hashes: envelopeExtra.parent_hashes ?? [],
  };
  if (envelopeExtra.project_id !== undefined) envelope.project_id = envelopeExtra.project_id;
  if (envelopeExtra.schema_version !== undefined) envelope.schema_version = envelopeExtra.schema_version;

  const content_hash = computeContentHash(envelope);
  const data = Buffer.from(content_hash);

  let signatureValue;
  if (algorithm === 'ed25519') {
    signatureValue = crypto.sign(null, data, privateKey).toString('base64url');
  } else {
    signatureValue = crypto.sign('sha256', data, privateKey).toString('base64url');
  }

  return {
    ...envelope,
    content_hash,
    signature: {
      algorithm,
      key_id: keyId,
      value: signatureValue
    },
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
