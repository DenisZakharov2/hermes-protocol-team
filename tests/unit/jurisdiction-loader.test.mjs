/**
 * Unit-тесты `scripts/lib/jurisdiction-loader.mjs`.
 * Проверка валидации legal_stack_ref (аудит п.6).
 *
 * Запуск: npx vitest run tests/unit/jurisdiction-loader.test.mjs
 */
import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import { JurisdictionLoader, getJurisdictionLoader } from '../../scripts/lib/jurisdiction-loader.mjs';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const TMP_DIR = path.join(__dirname, '../fixtures/tmp-jurisdiction-loader');

const loaderOpts = () => ({
  profilesDir: path.join(TMP_DIR, 'memory/domain_knowledge/jurisdictions'),
  globalAllowlistPath: path.join(TMP_DIR, 'schemas/common/source-allowlist.json'),
});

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
      legal_stack_ref: path.join(TMP_DIR, 'memory/domain_knowledge/regulatory/ru_banking.md'),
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
    const loader = new JurisdictionLoader(loaderOpts());
    const loaded = loader.load('TEST_PROFILE');
    expect(loaded.profile_id).toBe('TEST_PROFILE');
    expect(spy).not.toHaveBeenCalledWith(
      expect.stringContaining('legal_stack_ref')
    );
    spy.mockRestore();
  });

  it('профиль с отсутствующим legal_stack_ref — fail-closed throw (handoff п.7)', () => {
    const profile = {
      profile_id: 'TEST_PROFILE_2',
      name: 'Test 2',
      source_allowlist: ['cbr.ru'],
      legal_stack_ref: path.join(TMP_DIR, 'memory/domain_knowledge/regulatory/missing.md'),
    };
    fs.writeFileSync(
      path.join(TMP_DIR, 'memory/domain_knowledge/jurisdictions/TEST_PROFILE_2.json'),
      JSON.stringify(profile)
    );

    const loader = new JurisdictionLoader(loaderOpts());
    expect(() => loader.load('TEST_PROFILE_2')).toThrow(/legal_stack_ref/);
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
    const loader = new JurisdictionLoader(loaderOpts());
    const loaded = loader.load('TEST_PROFILE_3');
    expect(loaded.profile_id).toBe('TEST_PROFILE_3');
    expect(spy).not.toHaveBeenCalledWith(
      expect.stringContaining('legal_stack_ref')
    );
    spy.mockRestore();
  });
});

describe('JurisdictionLoader — безопасность и кэш', () => {
  let origCwd;

  beforeEach(() => {
    origCwd = process.cwd();
    fs.mkdirSync(path.join(TMP_DIR, 'memory/domain_knowledge/jurisdictions'), { recursive: true });
    fs.mkdirSync(path.join(TMP_DIR, 'schemas/common'), { recursive: true });
    fs.writeFileSync(
      path.join(TMP_DIR, 'schemas/common/source-allowlist.json'),
      JSON.stringify({ allowed_domains: ['cbr.ru'] })
    );
    // Секретный профиль ВНЕ profilesDir — traversal не должен его доставать.
    fs.writeFileSync(
      path.join(TMP_DIR, 'secret.json'),
      JSON.stringify({ profile_id: 'SECRET', source_allowlist: ['evil.example'] })
    );
    fs.writeFileSync(
      path.join(TMP_DIR, 'memory/domain_knowledge/jurisdictions/GOOD.json'),
      JSON.stringify({ profile_id: 'GOOD', source_allowlist: ['cbr.ru'] })
    );
  });

  afterEach(() => {
    process.chdir(origCwd);
    fs.rmSync(TMP_DIR, { recursive: true, force: true });
  });

  it('profileId с ../ не выходит за пределы profilesDir (fail-closed throw)', () => {
    const loader = new JurisdictionLoader(loaderOpts());
    expect(() => loader.load('../secret')).toThrow(/Invalid profile_id/);
  });

  it('несуществующий и битый профиль — throw, а не GLOBAL_FALLBACK', () => {
    const loader = new JurisdictionLoader(loaderOpts());
    expect(() => loader.load('NO_SUCH_PROFILE')).toThrow(/Profile not found/);
    fs.writeFileSync(
      path.join(TMP_DIR, 'memory/domain_knowledge/jurisdictions/BROKEN.json'),
      '{not json'
    );
    expect(() => loader.load('BROKEN')).toThrow(/Failed to load BROKEN/);
  });

  it('профиль с IP-литералом, localhost или мусорным доменом в allowlist — throw', () => {
    const loader = new JurisdictionLoader(loaderOpts());
    for (const [id, domain] of [
      ['BADIP', '127.0.0.1'],
      ['BADLOCAL', 'localhost'],
      ['BADNAME', 'not a domain!'],
      ['BADONE', 'singlelabel'],
    ]) {
      fs.writeFileSync(
        path.join(TMP_DIR, `memory/domain_knowledge/jurisdictions/${id}.json`),
        JSON.stringify({ profile_id: id, source_allowlist: [domain] })
      );
      expect(() => loader.load(id), domain).toThrow(/invalid allowlist domain/);
    }
  });

  it('профиль с чужим profile_id внутри файла — throw', () => {
    const loader = new JurisdictionLoader(loaderOpts());
    fs.writeFileSync(
      path.join(TMP_DIR, 'memory/domain_knowledge/jurisdictions/MISMATCH.json'),
      JSON.stringify({ profile_id: 'OTHER', source_allowlist: ['cbr.ru'] })
    );
    expect(() => loader.load('MISMATCH')).toThrow(/profile_id/);
  });

  it('битый глобальный allowlist — throw в loadGlobalFallback', () => {
    const loader = new JurisdictionLoader({
      profilesDir: path.join(TMP_DIR, 'memory/domain_knowledge/jurisdictions'),
      globalAllowlistPath: path.join(TMP_DIR, 'schemas/common/nonexistent.json'),
    });
    expect(() => loader.loadGlobalFallback()).toThrow(/Failed to load global allowlist/);
  });

  it('закэшированный профиль нельзя мутировать через возвращённый объект', () => {
    const loader = new JurisdictionLoader(loaderOpts());
    const first = loader.load('GOOD');
    first.source_allowlist.push('evil.example');
    const second = loader.load('GOOD');
    expect(second.source_allowlist).toEqual(['cbr.ru']);
  });

  it('isHostAllowed не падает на не-строках, режет trailing dot, порт/IP/localhost — false', () => {
    const loader = new JurisdictionLoader(loaderOpts());
    expect(loader.isHostAllowed(null, 'GOOD')).toBe(false);
    expect(loader.isHostAllowed(undefined, 'GOOD')).toBe(false);
    expect(loader.isHostAllowed('cbr.ru.', 'GOOD')).toBe(true);
    // hostname из URL порта не содержит; «host:port» — не hostname, не маскируем под домен.
    expect(loader.isHostAllowed('cbr.ru:8443', 'GOOD')).toBe(false);
    expect(loader.isHostAllowed('127.0.0.1', 'GOOD')).toBe(false);
    expect(loader.isHostAllowed('localhost', 'GOOD')).toBe(false);
    expect(loader.isHostAllowed('sub.cbr.ru', 'GOOD')).toBe(true);
    expect(loader.isHostAllowed('evilcbr.ru', 'GOOD')).toBe(false);
  });

  it('singleton учитывает options', () => {
    const a = getJurisdictionLoader({ profilesDir: '/tmp/a-profiles' });
    const b = getJurisdictionLoader({ profilesDir: '/tmp/b-profiles' });
    expect(a).not.toBe(b);
    expect(getJurisdictionLoader({ profilesDir: '/tmp/a-profiles' })).toBe(a);
  });
});
