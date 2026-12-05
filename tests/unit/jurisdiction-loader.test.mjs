/**
 * Unit-тесты `scripts/lib/jurisdiction-loader.mjs`.
 * Проверка валидации legal_stack_ref (аудит п.6).
 *
 * Запуск: npx vitest run tests/unit/jurisdiction-loader.test.mjs
 */
import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import { JurisdictionLoader } from '../../scripts/lib/jurisdiction-loader.mjs';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const TMP_DIR = path.join(__dirname, '../fixtures/tmp-jurisdiction-loader');

describe('JurisdictionLoader — legal_stack_ref валидация', () => {
  let origCwd;

  beforeEach(() => {
    origCwd = process.cwd();
    fs.mkdirSync(TMP_DIR, { recursive: true });
    process.chdir(TMP_DIR);
    // создаём дерево как в репо
    fs.mkdirSync(path.join(TMP_DIR, 'memory/domain_knowledge/jurisdictions'), { recursive: true });
    fs.mkdirSync(path.join(TMP_DIR, 'memory/domain_knowledge/regulatory'), { recursive: true });
    fs.mkdirSync(path.join(TMP_DIR, 'schemas/common'), { recursive: true });
    // allow-list для fallback
    fs.writeFileSync(
      path.join(TMP_DIR, 'schemas/common/source-allowlist.json'),
      JSON.stringify({ allowed_domains: ['cbr.ru'] })
    );
  });

  afterEach(() => {
    process.chdir(origCwd);
    fs.rmSync(TMP_DIR, { recursive: true, force: true });
  });

  it('профиль с существующим legal_stack_ref загружается без warning', () => {
    const profile = {
      profile_id: 'TEST_PROFILE',
      name: 'Test',
      source_allowlist: ['cbr.ru'],
      legal_stack_ref: 'memory/domain_knowledge/regulatory/ru_banking.md',
    };
    fs.writeFileSync(
      path.join(TMP_DIR, 'memory/domain_knowledge/jurisdictions/TEST_PROFILE.json'),
      JSON.stringify(profile)
    );
    fs.writeFileSync(
      path.join(TMP_DIR, 'memory/domain_knowledge/regulatory/ru_banking.md'),
      '# тестовый стек'
    );

    const spy = vi.spyOn(console, 'warn').mockImplementation(() => {});
    const loader = new JurisdictionLoader();
    const loaded = loader.load('TEST_PROFILE');
    expect(loaded.profile_id).toBe('TEST_PROFILE');
    expect(spy).not.toHaveBeenCalledWith(
      expect.stringContaining('legal_stack_ref')
    );
    spy.mockRestore();
  });

  it('профиль с отсутствующим legal_stack_ref выводит warning', () => {
    const profile = {
      profile_id: 'TEST_PROFILE_2',
      name: 'Test 2',
      source_allowlist: ['cbr.ru'],
      legal_stack_ref: 'memory/domain_knowledge/regulatory/missing.md',
    };
    fs.writeFileSync(
      path.join(TMP_DIR, 'memory/domain_knowledge/jurisdictions/TEST_PROFILE_2.json'),
      JSON.stringify(profile)
    );

    const spy = vi.spyOn(console, 'warn').mockImplementation(() => {});
    const loader = new JurisdictionLoader();
    const loaded = loader.load('TEST_PROFILE_2');
    expect(loaded.profile_id).toBe('TEST_PROFILE_2');
    expect(spy).toHaveBeenCalledWith(
      expect.stringContaining('legal_stack_ref')
    );
    spy.mockRestore();
  });

  it('профиль без legal_stack_ref загружается без warning', () => {
    const profile = {
      profile_id: 'TEST_PROFILE_3',
      name: 'Test 3',
      source_allowlist: ['cbr.ru'],
    };
    fs.writeFileSync(
      path.join(TMP_DIR, 'memory/domain_knowledge/jurisdictions/TEST_PROFILE_3.json'),
      JSON.stringify(profile)
    );

    const spy = vi.spyOn(console, 'warn').mockImplementation(() => {});
    const loader = new JurisdictionLoader();
    const loaded = loader.load('TEST_PROFILE_3');
    expect(loaded.profile_id).toBe('TEST_PROFILE_3');
    expect(spy).not.toHaveBeenCalledWith(
      expect.stringContaining('legal_stack_ref')
    );
    spy.mockRestore();
  });
});
