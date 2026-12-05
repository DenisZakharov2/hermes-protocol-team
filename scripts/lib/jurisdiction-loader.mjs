#!/usr/bin/env node
/**
 * jurisdiction-loader.mjs
 * Loads and caches jurisdiction profiles for Hermes Protocol.
 * Supports fallback to global source-allowlist.json.
 */

import fs from 'node:fs';
import path from 'node:path';

const DEFAULT_PROFILE_ID = 'RU_BANKING_2026';

export class JurisdictionLoader {
  constructor(options = {}) {
    this.profilesDir = options.profilesDir || path.join(process.cwd(), 'memory/domain_knowledge/jurisdictions');
    this.globalAllowlistPath = options.globalAllowlistPath || path.join(process.cwd(), 'schemas/common/source-allowlist.json');
    this.cache = new Map();
  }

  /**
   * Load a jurisdiction profile by ID.
   * @param {string} [profileId]
   * @returns {object|null}
   */
  load(profileId = DEFAULT_PROFILE_ID) {
    if (this.cache.has(profileId)) {
      return this.cache.get(profileId);
    }

    const profilePath = path.join(this.profilesDir, `${profileId}.json`);
    if (!fs.existsSync(profilePath)) {
      console.warn(`[jurisdiction-loader] Profile not found: ${profileId}, falling back to global allowlist`);
      return this.loadGlobalFallback();
    }

    try {
      const raw = fs.readFileSync(profilePath, 'utf8');
      const profile = JSON.parse(raw);
      this.validateProfile(profile);
      this.validateLegalStackRef(profile);
      this.cache.set(profileId, profile);
      return profile;
    } catch (err) {
      console.error(`[jurisdiction-loader] Failed to load ${profileId}:`, err.message);
      return this.loadGlobalFallback();
    }
  }

  loadGlobalFallback() {
    if (this.cache.has('__global__')) {
      return this.cache.get('__global__');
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
      this.cache.set('__global__', fallback);
      return fallback;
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
  }

  /**
   * Проверяет存在 файла, указанного в legal_stack_ref профиля.
   * Если файла нет — выводит warning (не блокирует загрузку, т.к. есть fallback).
   * @param {object} profile
   */
  validateLegalStackRef(profile) {
    if (!profile.legal_stack_ref) return;
    const stackPath = path.resolve(process.cwd(), profile.legal_stack_ref);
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
    const profile = this.load(profileId);
    if (!profile || !profile.source_allowlist) return false;

    const host = hostname.toLowerCase().replace(/^\[|\]$/g, '');
    return profile.source_allowlist.some((domain) => {
      const d = domain.toLowerCase();
      return host === d || host.endsWith('.' + d);
    });
  }

  clearCache() {
    this.cache.clear();
  }
}

// Singleton helper
let defaultLoader = null;
export function getJurisdictionLoader(options) {
  if (!defaultLoader) {
    defaultLoader = new JurisdictionLoader(options);
  }
  return defaultLoader;
}

export default JurisdictionLoader;
