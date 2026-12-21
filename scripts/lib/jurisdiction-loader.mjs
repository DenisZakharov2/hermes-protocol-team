#!/usr/bin/env node
/**
 * jurisdiction-loader.mjs
 * Loads and caches jurisdiction profiles for Hermes Protocol.
 *
 * Fail-closed (handoff 2026-12-15, п.7): битый, отсутствующий или
 * невалидный профиль — это throw, а НЕ молчаливый откат на глобальный
 * allow-list (раньше GLOBAL_FALLBACK маскировал поломку профиля и мог
 * расширить разрешённые источники относительно профиля юрисдикции).
 * Домены профиля валидируются как allow-list домены: без IP-литералов,
 * localhost и синтаксического мусора.
 */

import fs from 'node:fs';
import net from 'node:net';
import path from 'node:path';
import { repoRoot } from './repo-root.mjs';
import { isValidAllowlistDomain } from './source-url.mjs';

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
   * @returns {object}
   * @throws если профиль не найден, не парсится или не проходит валидацию
   *   (fail-closed: никакого молчаливого fallback'а на глобальный allow-list).
   */
  load(profileId = DEFAULT_PROFILE_ID) {
    if (this.cache.has(profileId)) {
      // Копия: вызывающие не должны мутировать закэшированный профиль.
      return structuredClone(this.cache.get(profileId));
    }

    if (typeof profileId !== 'string' || !PROFILE_ID_PATTERN.test(profileId)) {
      throw new Error(`[jurisdiction-loader] Invalid profile_id: ${String(profileId)}`);
    }

    const profilesRoot = path.resolve(this.profilesDir);
    const profilePath = path.resolve(profilesRoot, `${profileId}.json`);
    if (!profilePath.startsWith(profilesRoot + path.sep)) {
      throw new Error(`[jurisdiction-loader] Profile path escapes profiles dir: ${profileId}`);
    }

    if (!fs.existsSync(profilePath)) {
      throw new Error(`[jurisdiction-loader] Profile not found: ${profileId} (${profilePath})`);
    }

    let profile;
    try {
      profile = JSON.parse(fs.readFileSync(profilePath, 'utf8'));
    } catch (err) {
      throw new Error(`[jurisdiction-loader] Failed to load ${profileId}: ${err.message}`);
    }
    this.validateProfile(profile, profileId);
    this.validateLegalStackRef(profile);
    this.cache.set(profileId, structuredClone(profile));
    return structuredClone(profile);
  }

  loadGlobalFallback() {
    if (this.cache.has('__global__')) {
      return structuredClone(this.cache.get('__global__'));
    }
    // Fail-closed: битый глобальный allow-list — это throw, а не пустой
    // профиль молча и не fallback с непроверенными доменами.
    let data;
    try {
      data = JSON.parse(fs.readFileSync(this.globalAllowlistPath, 'utf8'));
    } catch (err) {
      throw new Error(`[jurisdiction-loader] Failed to load global allowlist ${this.globalAllowlistPath}: ${err.message}`);
    }
    const domains = data.allowed_domains;
    if (!Array.isArray(domains) || domains.length === 0 || !domains.every(isValidAllowlistDomain)) {
      throw new Error(`[jurisdiction-loader] Global allowlist ${this.globalAllowlistPath}: allowed_domains must be a non-empty array of valid domains`);
    }
    const fallback = {
      profile_id: 'GLOBAL_FALLBACK',
      name: 'Global source allowlist fallback',
      source_allowlist: domains.map((d) => d.toLowerCase()),
      domain_contexts: ['RETAIL_BANKING', 'INVESTMENT', 'PAYMENTS'],
      legal_stack_ref: 'memory/domain_knowledge/regulatory/ru_banking.md'
    };
    this.cache.set('__global__', structuredClone(fallback));
    return structuredClone(fallback);
  }

  validateProfile(profile, expectedProfileId) {
    if (!profile || typeof profile !== 'object' || !profile.profile_id || !Array.isArray(profile.source_allowlist)) {
      throw new Error('Invalid jurisdiction profile: missing profile_id or source_allowlist');
    }
    if (expectedProfileId !== undefined && profile.profile_id !== expectedProfileId) {
      throw new Error(`Invalid jurisdiction profile: profile_id "${profile.profile_id}" != requested "${expectedProfileId}"`);
    }
    if (profile.source_allowlist.length === 0) {
      throw new Error('Invalid jurisdiction profile: source_allowlist must be non-empty');
    }
    for (const domain of profile.source_allowlist) {
      if (!isValidAllowlistDomain(domain)) {
        throw new Error(`Invalid jurisdiction profile: invalid allowlist domain "${String(domain)}" (IP literals, localhost and malformed hostnames are not allowed)`);
      }
    }
  }

  /**
   * Проверяет существование файла, указанного в legal_stack_ref профиля.
   * Fail-closed: указанный, но отсутствующий файл — throw (битая ссылка
   * в профиле не должна молча пропускаться); поле отсутствует — разрешено.
   * @param {object} profile
   */
  validateLegalStackRef(profile) {
    if (!profile.legal_stack_ref) return;
    const resolvedRoot = path.resolve(repoRoot);
    const stackPath = path.resolve(resolvedRoot, profile.legal_stack_ref);
    if (!stackPath.startsWith(resolvedRoot + path.sep)) {
      throw new Error(
        `[jurisdiction-loader] legal_stack_ref "${profile.legal_stack_ref}" escapes repository root ` +
          `for profile "${profile.profile_id}"`
      );
    }
    if (!fs.existsSync(stackPath)) {
      throw new Error(
        `[jurisdiction-loader] legal_stack_ref "${profile.legal_stack_ref}" not found at ${stackPath} ` +
          `for profile "${profile.profile_id}"`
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

    const host = hostname.toLowerCase().replace(/^\[|\]$/g, '').replace(/\.$/, '');
    // Порт сюда попадать не должен (hostname из URL его не содержит):
    // «cbr.ru:8443» — не hostname, не маскируем его под чистый домен.
    if (host.includes(':')) return false;
    if (net.isIP(host) !== 0) return false;
    if (host === 'localhost' || host.endsWith('.localhost')) return false;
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
