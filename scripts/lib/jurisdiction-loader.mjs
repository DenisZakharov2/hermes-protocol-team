#!/usr/bin/env node
/**
 * jurisdiction-loader.mjs
 * Loads and caches jurisdiction profiles for Hermes Protocol.
 * Supports fallback to global source-allowlist.json.
 */

import fs from 'node:fs';
import path from 'node:path';
import { repoRoot } from './repo-root.mjs';

const DEFAULT_PROFILE_ID = 'RU_BANKING_2026';
const PROFILE_ID_PATTERN = /^[A-Za-z0-9_-]+$/;

export class JurisdictionLoader {
  constructor(options = {}) {
    // Дефолты привязаны к корню репозитория, а не к cwd: запуск из другого
    // каталога не должен молча откатываться на глобальный fallback.
    this.profilesDir = options.profilesDir || path.join(repoRoot, 'memory/domain_knowledge/jurisdictions');
    this.globalAllowlistPath = options.globalAllowlistPath || path.join(repoRoot, 'schemas/common/source-allowlist.json');
    this.cache = new Map();
  }

  /**
   * Load a jurisdiction profile by ID.
   * @param {string} [profileId]
   * @returns {object|null}
   */
  load(profileId = DEFAULT_PROFILE_ID) {
    if (this.cache.has(profileId)) {
      // Копия: вызывающие не должны мутировать закэшированный профиль.
      return structuredClone(this.cache.get(profileId));
    }

    if (typeof profileId !== 'string' || !PROFILE_ID_PATTERN.test(profileId)) {
      console.warn(`[jurisdiction-loader] Invalid profile_id: ${String(profileId)}, falling back to global allowlist`);
      return this.loadGlobalFallback();
    }

    const profilesRoot = path.resolve(this.profilesDir);
    const profilePath = path.resolve(profilesRoot, `${profileId}.json`);
    if (!profilePath.startsWith(profilesRoot + path.sep)) {
      console.warn(`[jurisdiction-loader] Profile path escapes profiles dir: ${profileId}, falling back to global allowlist`);
      return this.loadGlobalFallback();
    }

    if (!fs.existsSync(profilePath)) {
      console.warn(`[jurisdiction-loader] Profile not found: ${profileId}, falling back to global allowlist`);
      return this.loadGlobalFallback();
    }

    try {
      const raw = fs.readFileSync(profilePath, 'utf8');
      const profile = JSON.parse(raw);
      this.validateProfile(profile);
      this.validateLegalStackRef(profile);
      this.cache.set(profileId, structuredClone(profile));
      return structuredClone(profile);
    } catch (err) {
      console.error(`[jurisdiction-loader] Failed to load ${profileId}:`, err.message);
      return this.loadGlobalFallback();
    }
  }

  loadGlobalFallback() {
    if (this.cache.has('__global__')) {
      return structuredClone(this.cache.get('__global__'));
    }
    try {
      const raw = fs.readFileSync(this.globalAllowlistPath, 'utf8');
      const data = JSON.parse(raw);
      const fallback = {
        profile_id: 'GLOBAL_FALLBACK',
        name: 'Global source allowlist fallback',
        source_allowlist: data.allowed_domains || [],
        domain_contexts: ['RETAIL_BANKING', 'INVESTMENT', 'PAYMENTS'],
        legal_stack_ref: 'domain_knowledge/regulatory/ru_banking.md'
      };
      this.cache.set('__global__', structuredClone(fallback));
      return structuredClone(fallback);
    } catch {
      return {
        profile_id: 'EMPTY',
        source_allowlist: [],
        domain_contexts: []
      };
    }
  }

  validateProfile(profile) {
    if (!profile.profile_id || !Array.isArray(profile.source_allowlist)) {
      throw new Error('Invalid jurisdiction profile: missing profile_id or source_allowlist');
    }
    if (!profile.source_allowlist.every((d) => typeof d === 'string' && d.length > 0)) {
      throw new Error('Invalid jurisdiction profile: source_allowlist entries must be non-empty strings');
    }
  }

  /**
   * Проверяет存在 файла, указанного в legal_stack_ref профиля.
   * Если файла нет — выводит warning (не блокирует загрузку, т.к. есть fallback).
   * @param {object} profile
   */
  validateLegalStackRef(profile) {
    if (!profile.legal_stack_ref) return;
    const stackPath = path.resolve(repoRoot, profile.legal_stack_ref);
    if (!fs.existsSync(stackPath)) {
      console.warn(
        `[jurisdiction-loader] legal_stack_ref "${profile.legal_stack_ref}" not found at ${stackPath} ` +
          `for profile "${profile.profile_id}". Legal contour actualisation may fail at runtime.`
      );
    }
  }

  /**
   * Check if a hostname is allowed by the profile.
   */
  isHostAllowed(hostname, profileId = DEFAULT_PROFILE_ID) {
    if (typeof hostname !== 'string' || hostname.length === 0) return false;
    const profile = this.load(profileId);
    if (!profile || !Array.isArray(profile.source_allowlist)) return false;

    const host = hostname.toLowerCase().replace(/^\[|\]$/g, '').replace(/:\d+$/, '').replace(/\.$/, '');
    return profile.source_allowlist.some((domain) => {
      if (typeof domain !== 'string') return false;
      const d = domain.toLowerCase().replace(/\.$/, '');
      return host === d || host.endsWith('.' + d);
    });
  }

  clearCache() {
    this.cache.clear();
  }
}

// Singleton helper, keyed by options: a second call with different options
// must not silently return an instance built with the first call's options.
const loadersByOptions = new Map();
export function getJurisdictionLoader(options) {
  const key = JSON.stringify(options ?? {});
  if (!loadersByOptions.has(key)) {
    loadersByOptions.set(key, new JurisdictionLoader(options));
  }
  return loadersByOptions.get(key);
}

export default JurisdictionLoader;
