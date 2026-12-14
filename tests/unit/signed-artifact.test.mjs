import { describe, it, expect } from 'vitest';
import {
  computeContentHash,
  verifySignedArtifact,
  createSignedArtifact,
  generateEd25519KeyPair
} from '../../scripts/lib/signed-artifact.mjs';

describe('signed-artifact (v5.0.0 provenance)', () => {
  const keys = generateEd25519KeyPair();
  const publicKeys = new Map([['test-key', keys.publicKey]]);

  it('generates an Ed25519 key pair with PEM output', () => {
    expect(typeof keys.publicKey).toBe('string');
    expect(keys.publicKey).toContain('BEGIN PUBLIC KEY');
    expect(typeof keys.privateKey).toBe('string');
    expect(keys.privateKey).toContain('BEGIN PRIVATE KEY');
  });

  it('computes a stable content hash independent of key order', () => {
    const a = { b: 1, a: 2 };
    const b = { a: 2, b: 1 };
    expect(computeContentHash(a)).toBe(computeContentHash(b));
    expect(computeContentHash(a)).toMatch(/^sha256:[a-f0-9]{64}$/);
  });

  it('excludes signature and content_hash from the hash', () => {
    const artifact = { project_id: 'TEST', value: 42 };
    const signed = createSignedArtifact(artifact, 'research_output', 'hermes-orchestrator', keys.privateKey, 'test-key');
    const hashWithoutSig = computeContentHash(signed.artifact);
    expect(hashWithoutSig).toBe(signed.content_hash);
  });

  it('creates and verifies a valid signature', () => {
    const artifact = { project_id: 'TEST', value: 42 };
    const signed = createSignedArtifact(artifact, 'research_output', 'hermes-orchestrator', keys.privateKey, 'test-key');
    const result = verifySignedArtifact(signed, publicKeys);
    expect(result.valid).toBe(true);
    expect(result.errors).toHaveLength(0);
    expect(result.trust_level).toBe('agent-produced');
  });

  it('detects nested artifact tampering (hash mismatch)', () => {
    const artifact = { project_id: 'TEST', meta: { revision: 1 } };
    const signed = createSignedArtifact(artifact, 'research_output', 'hermes-orchestrator', keys.privateKey, 'test-key');
    signed.artifact.meta.revision = 999;
    const result = verifySignedArtifact(signed, publicKeys);
    expect(result.valid).toBe(false);
    expect(result.errors.some((e) => e.includes('content_hash'))).toBe(true);
    expect(result.trust_level).toBe('untrusted');
  });

  it('detects artifact tampering (hash mismatch)', () => {
    const artifact = { project_id: 'TEST' };
    const signed = createSignedArtifact(artifact, 'research_output', 'hermes-orchestrator', keys.privateKey, 'test-key');
    signed.artifact.project_id = 'TAMPERED';
    const result = verifySignedArtifact(signed, publicKeys);
    expect(result.valid).toBe(false);
    expect(result.errors.some((e) => e.includes('content_hash'))).toBe(true);
    expect(result.trust_level).toBe('untrusted');
  });

  it('detects signature tampering', () => {
    const artifact = { project_id: 'TEST' };
    const signed = createSignedArtifact(artifact, 'research_output', 'hermes-orchestrator', keys.privateKey, 'test-key');
    signed.signature.value = signed.signature.value.slice(0, -5) + 'XXXXX';
    const result = verifySignedArtifact(signed, publicKeys);
    expect(result.valid).toBe(false);
  });

  it('rejects unknown key_id', () => {
    const artifact = { project_id: 'TEST' };
    const signed = createSignedArtifact(artifact, 'research_output', 'hermes-orchestrator', keys.privateKey, 'unknown-key');
    const result = verifySignedArtifact(signed, publicKeys);
    expect(result.valid).toBe(false);
    expect(result.errors.some((e) => e.includes('unknown key_id'))).toBe(true);
  });

  it('rejects a non-object input', () => {
    const result = verifySignedArtifact(null, publicKeys);
    expect(result.valid).toBe(false);
    expect(result.trust_level).toBe('untrusted');
  });
});
