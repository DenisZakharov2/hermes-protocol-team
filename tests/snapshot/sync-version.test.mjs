/**
 * Snapshot tests for sync-version.mjs
 * Verifies that version synchronization correctly updates all files
 * across patch/minor/major bumps, SECURITY.md table, and package-lock.json
 */
import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';
import { execSync } from 'node:child_process';
import tmp from 'tmp-promise';

const REPO_ROOT = process.cwd();

const FILES_TO_UPDATE = [
  'package.json',
  'README.md',
  'Hermes_Protocol_Constitution.md',
  'docs/01-how-to-use.md',
  'docs/02-team-guide.md',
  'docs/03-artifacts.md',
  'docs/04-quality.md',
  'docs/05-aar.md',
  'docs/legal-stack.md',
  'docs/MAINTAINERS.md',
  'skills/hermes-orchestrator/SKILL.md',
  'skills/multi-source-researcher/SKILL.md',
  'skills/product-manager/SKILL.md',
  'skills/business-analyst/SKILL.md',
  'skills/legal-compliance-counsel/SKILL.md',
  'skills/research-synthesist/SKILL.md',
  'skills/quality-evaluator/SKILL.md',
  'SECURITY.md',
  'schemas/common/definitions.schema.json',
];

// package-lock.json, validator VERSION const, schema $id fragments,
// schema_version fields and skills/*/references/** headers are synchronized
// by dedicated sections of the script and logged separately; they are not
// included in the updated-files count below.
// docs/MAINTAINERS.md matches several patterns and is counted once per pattern.
// Patch bump (same minor): SECURITY.md not changed = 21 updated
// Minor/major bump: SECURITY.md changed = 22 updated
const PATCH_BUMP_UPDATED = FILES_TO_UPDATE.length + 2; // 21
const MINOR_MAJOR_BUMP_UPDATED = FILES_TO_UPDATE.length + 3; // 22

function runSyncVersion(cwd, newVersion) {
  const scriptPath = path.join(cwd, 'scripts/sync-version.mjs');
  const result = execSync(`node ${scriptPath} ${newVersion}`, {
    cwd,
    encoding: 'utf8',
    stdio: 'pipe',
  });
  return result;
}

function getFileContent(cwd, file) {
  const filePath = path.join(cwd, file);
  if (!fs.existsSync(filePath)) return null;
  return fs.readFileSync(filePath, 'utf8');
}

function getVersionFromPackageJson(cwd) {
  const pkg = JSON.parse(getFileContent(cwd, 'package.json'));
  return pkg.version;
}

function getVersionFromPackageLock(cwd) {
  const lock = JSON.parse(getFileContent(cwd, 'package-lock.json'));
  return lock.packages?.['']?.version ?? lock.version;
}

function getSchemaVersionConst(cwd) {
  const m = getFileContent(cwd, 'scripts/validate-json.mjs')?.match(/const VERSION = '([^']+)'/);
  return m ? m[1] : null;
}

function getSchemaIdFragments(cwd) {
  const fragments = [];
  const walk = (dir) => {
    for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
      const p = path.join(dir, entry.name);
      if (entry.isDirectory()) walk(p);
      else if (entry.name.endsWith('.schema.json')) {
        const m = fs.readFileSync(p, 'utf8').match(/"\$id": "[^"]*#v([\d.]+)"/);
        fragments.push(m ? m[1] : null);
      }
    }
  };
  walk(path.join(cwd, 'schemas'));
  return fragments;
}

function getExampleSchemaVersion(cwd) {
  const m = getFileContent(cwd, 'examples/synthesist_output.example.json')?.match(/"schema_version": "([^"]+)"/);
  return m ? m[1] : null;
}

function getSecurityTableRows(cwd) {
  const content = getFileContent(cwd, 'SECURITY.md');
  const tableMatch = content.match(/\| Версия \| Поддержка \|\r?\n\|[-|\s]*\r?\n((?:\|.*\r?\n)*)/);
  if (!tableMatch) return [];
  const rows = tableMatch[1].split('\n').filter(r => r.trim());
  return rows.map(r => r.trim());
}

function countCheckmarks(rows) {
  return rows.filter(r => r.includes('✅ Да')).length;
}

function getCheckmarkVersion(rows) {
  const row = rows.find(r => r.includes('✅ Да'));
  if (!row) return null;
  const match = row.match(/\|\s*([\d.]+x)\s*\|/);
  return match ? match[1] : null;
}

function getAllVersions(rows) {
  return rows.map(r => {
    const match = r.match(/\|\s*([^|]+)\s*\|/);
    return match ? match[1].trim() : null;
  }).filter(Boolean);
}

async function setupTempRepo() {
  const tmpDir = await tmp.dir({ unsafeCleanup: true });
  const cwd = tmpDir.path;

  const excludePatterns = ['node_modules', '.git', 'tests/snapshot', '.hermes', '.cache', '.venv'];

  function shouldExclude(name) {
    return excludePatterns.some(p => name === p || name.startsWith(p + '/'));
  }

  function copyRecursive(src, dest) {
    const entries = fs.readdirSync(src, { withFileTypes: true });
    for (const entry of entries) {
      if (shouldExclude(entry.name)) {
        continue;
      }
      const srcPath = path.join(src, entry.name);
      const destPath = path.join(dest, entry.name);
      if (entry.isDirectory()) {
        fs.mkdirSync(destPath, { recursive: true });
        copyRecursive(srcPath, destPath);
      } else {
        fs.copyFileSync(srcPath, destPath);
      }
    }
  }

  copyRecursive(REPO_ROOT, cwd);

  const lockPath = path.join(cwd, 'package-lock.json');

  // Reset ALL version references to 3.0.1 for testing bumps, regardless of
  // the repository's current release version.
  const resetVersion = '3.0.1';
  const currentVersion = JSON.parse(
    fs.readFileSync(path.join(REPO_ROOT, 'package.json'), 'utf8')
  ).version;

  for (const file of FILES_TO_UPDATE) {
    if (file === 'package.json') continue;
    const filePath = path.join(cwd, file);
    const content = fs.readFileSync(filePath, 'utf8');
    fs.writeFileSync(filePath, content.split(currentVersion).join(resetVersion));
  }

  // package.json is reset through JSON to keep formatting valid.
  const pkgPath = path.join(cwd, 'package.json');
  const pkg = JSON.parse(fs.readFileSync(pkgPath, 'utf8'));
  pkg.version = resetVersion;
  fs.writeFileSync(pkgPath, JSON.stringify(pkg, null, 2) + '\n');

  // Also update package-lock.json to 3.0.1
  const lockContent = fs.readFileSync(lockPath, 'utf8');
  const lock = JSON.parse(lockContent);
  lock.version = resetVersion;
  lock.packages[''].version = resetVersion;
  fs.writeFileSync(lockPath, JSON.stringify(lock, null, 2) + '\n');

  // Update SECURITY.md to have 3.0.x as ✅ and no 3.1.x
  const secPath = path.join(cwd, 'SECURITY.md');
  let secContent = fs.readFileSync(secPath, 'utf8');
  secContent = secContent.replace(
    /(\| Версия \| Поддержка \|\r?\n\|[-|\s]*\r?\n)(?:\|.*\r?\n)*/,
    '| Версия | Поддержка |\n|---|---|\n| 3.0.x | ✅ Да |\n| 2.2.x | ⚠️ Только критические исправления |\n| 2.1.x | ⚠️ Только критические исправления |\n| 2.0.x | ⚠️ Только критические исправления |\n| < 2.0 | ❌ Нет |\n'
  );
  fs.writeFileSync(secPath, secContent);

  execSync('git init', { cwd, stdio: 'pipe' });
  execSync('git config user.email "test@test.com"', { cwd, stdio: 'pipe' });
  execSync('git config user.name "Test User"', { cwd, stdio: 'pipe' });
  execSync('git add -A', { cwd, stdio: 'pipe' });
  execSync('git commit -m "baseline"', { cwd, stdio: 'pipe' });

  // Fix markdownlint config in temp repo to disable MD024 for CHANGELOG.md
  // Note: .markdownlint-cli2.jsonc has comments, so we strip them before parsing
  const mlConfigPath = path.join(cwd, '.markdownlint-cli2.jsonc');
  let mlConfigContent;
  try {
    mlConfigContent = fs.readFileSync(mlConfigPath, 'utf8');
  } catch (error) {
    if (error.code !== 'ENOENT') throw error;
  }
  if (mlConfigContent !== undefined) {
    // Strip single-line comments
    const mlConfigJson = mlConfigContent.replace(/\/\/.*$/gm, '');
    const mlConfig = JSON.parse(mlConfigJson);
    if (!mlConfig.overrides) mlConfig.overrides = [];
    mlConfig.overrides.push({
      files: ['CHANGELOG.md'],
      config: { MD024: false }
    });
    fs.writeFileSync(mlConfigPath, JSON.stringify(mlConfig, null, 2) + '\n');
  }

  execSync('npm ci', { cwd, stdio: 'pipe' });

  return { cwd, cleanup: tmpDir.cleanup };
}

function addChangelogHeader(cwd, version) {
  const changelogPath = path.join(cwd, 'CHANGELOG.md');
  let content = fs.readFileSync(changelogPath, 'utf8');
  const marker = '## [Unreleased]\n';
  const header = `## [${version}] - 2026-11-18\n\n### Added\n\n- Test release\n\n`;
  if (!content.includes(marker)) {
    throw new Error('CHANGELOG.md: [Unreleased] section not found');
  }
  content = content.replace(marker, `${marker}\n${header}`);
  fs.writeFileSync(changelogPath, content);
}

describe('sync-version.mjs snapshot tests', () => {
  // Temp-репозиторий чистится в afterAll своего describe, а не в конце файла:
  // иначе все копии (node_modules ~366MB каждая) живут одновременно на tmpfs
  // и четвёртый setupTempRepo не влезает в hook timeout 120s.

  describe('patch bump (3.0.1 -> 3.0.2)', () => {
    let cwd;
    let cleanup;

    beforeAll(async () => {
      ({ cwd, cleanup } = await setupTempRepo());
      addChangelogHeader(cwd, '3.0.2');
    }, 120000);

    afterAll(async () => {
      if (cleanup) await cleanup();
    });

    it('should update all expected files', () => {
      const output = runSyncVersion(cwd, '3.0.2');

      // Check summary says files updated (patch bump: SECURITY.md unchanged)
      expect(output).toContain(`${PATCH_BUMP_UPDATED} files updated`);
      expect(output).not.toMatch(/[1-9]\d* issues/);

      // Verify all files exist and have new version
      for (const file of FILES_TO_UPDATE) {
        const content = getFileContent(cwd, file);
        expect(content, `File ${file} should exist`).not.toBeNull();
        if (file === 'SECURITY.md') {
          const minorVersion = '3.0.x';
          expect(content, `File ${file} should contain minor version ${minorVersion}`).toMatch(new RegExp(minorVersion.replace('.', '\\.')));
        } else {
          expect(content, `File ${file} should contain version 3.0.2`).toMatch(/3\.0\.2/);
        }
      }
    });

    it('should update package.json version correctly', () => {
      const version = getVersionFromPackageJson(cwd);
      expect(version).toBe('3.0.2');
    });

    it('should synchronize lock, validator VERSION, schema $ids and schema_version fields', () => {
      const lock = JSON.parse(getFileContent(cwd, 'package-lock.json'));
      expect(lock.version).toBe('3.0.2');
      expect(lock.packages[''].version).toBe('3.0.2');
      // Schema version follows the MAJOR.MINOR.0 convention, so a patch
      // bump of the package synchronizes it to 3.0.0, not 3.0.2.
      expect(getSchemaVersionConst(cwd)).toBe('3.0.0');
      const fragments = getSchemaIdFragments(cwd).filter(Boolean);
      expect(fragments.length).toBeGreaterThan(20);
      expect(fragments.every(f => f === '3.0.0')).toBe(true);
      expect(getExampleSchemaVersion(cwd)).toBe('3.0.0');
      // Reference headers follow the full package version
      expect(getFileContent(cwd, 'skills/research-synthesist/references/design-playbook.md')).toContain('**Версия:** 3.0.2');
    });

    it('should preserve package-lock.json structure', () => {
      const lockContent = getFileContent(cwd, 'package-lock.json');
      const lock = JSON.parse(lockContent);

      expect(lock.packages).toBeDefined();
      expect(lock.packages['']).toBeDefined();
      expect(lock.lockfileVersion).toBeDefined();
    });

    it('should update SECURITY.md table correctly for patch bump', () => {
      const rows = getSecurityTableRows(cwd);

      // Should have exactly one ✅ Да row
      const checkmarkCount = countCheckmarks(rows);
      expect(checkmarkCount).toBe(1);

      // The ✅ Да row should match minor version 3.0.x
      const checkmarkVersion = getCheckmarkVersion(rows);
      expect(checkmarkVersion).toBe('3.0.x');

      // Should have exactly one row per version (no duplicates)
      const versions = getAllVersions(rows);
      const uniqueVersions = new Set(versions);
      expect(versions.length).toBe(uniqueVersions.size);

      // Should NOT have downgraded 3.0.x to ⚠️ (patch bump doesn't change minor)
      const warningRows = rows.filter(r => r.includes('⚠️ Только критические исправления'));
      const has30xDowngraded = warningRows.some(r => r.includes('3.0.x'));
      expect(has30xDowngraded).toBe(false);

      // Should have previous minors (2.2.x, 2.1.x, 2.0.x) as ⚠️
      expect(warningRows.some(r => r.includes('2.2.x'))).toBe(true);
      expect(warningRows.some(r => r.includes('2.1.x'))).toBe(true);
      expect(warningRows.some(r => r.includes('2.0.x'))).toBe(true);

      // Should NOT have future versions (3.1.x)
      const futureVersions = versions.filter(v => v.startsWith('3.1.'));
      expect(futureVersions.length).toBe(0);
    });

    it('should pass npm run validate after bump', () => {
      // Run validate steps manually, excluding CHANGELOG.md from markdownlint (MD024 false positive for Keep a Changelog format)
      execSync('npm run validate:mermaid', { cwd, stdio: 'pipe' });
      execSync(`npx markdownlint-cli2 --config .markdownlint-cli2.jsonc "README.md" "Hermes_Protocol_Constitution.md" "docs/**/*.md" "skills/**/SKILL.md" ".github/**/*.md" "!.github/CODE_OF_CONDUCT.md" "examples/README.md" "examples/*.example.md" "SECURITY.md"`, { cwd, stdio: 'pipe' });
      execSync('npm run validate:self-test', { cwd, stdio: 'pipe' });
    });
  });

  describe('minor bump (3.0.1 -> 3.1.0)', () => {
    let cwd;
    let cleanup;

    beforeAll(async () => {
      ({ cwd, cleanup } = await setupTempRepo());
      addChangelogHeader(cwd, '3.1.0');
    }, 120000);

    afterAll(async () => {
      if (cleanup) await cleanup();
    });

    it('should update all expected files', () => {
      const output = runSyncVersion(cwd, '3.1.0');
      // Minor/major bumps: SECURITY.md changes
      expect(output).toContain(`${MINOR_MAJOR_BUMP_UPDATED} files updated`);
      expect(output).not.toMatch(/[1-9]\d* issues/);

      for (const file of FILES_TO_UPDATE) {
        const content = getFileContent(cwd, file);
        expect(content, `File ${file} should exist`).not.toBeNull();
        if (file === 'SECURITY.md') {
          const minorVersion = '3.1.x';
          expect(content, `File ${file} should contain minor version ${minorVersion}`).toMatch(new RegExp(minorVersion.replace('.', '\\.')));
        } else {
          expect(content, `File ${file} should contain version 3.1.0`).toMatch(/3\.1\.0/);
        }
      }
    });

    it('should update package.json version correctly', () => {
      expect(getVersionFromPackageJson(cwd)).toBe('3.1.0');
    });

    it('should synchronize lock, validator VERSION, schema $ids and schema_version fields', () => {
      const lock = JSON.parse(getFileContent(cwd, 'package-lock.json'));
      expect(lock.version).toBe('3.1.0');
      expect(lock.packages[''].version).toBe('3.1.0');
      expect(getSchemaVersionConst(cwd)).toBe('3.1.0');
      const fragments = getSchemaIdFragments(cwd).filter(Boolean);
      expect(fragments.length).toBeGreaterThan(20);
      expect(fragments.every(f => f === '3.1.0')).toBe(true);
      expect(getExampleSchemaVersion(cwd)).toBe('3.1.0');
      // README Constitution line follows the full package version
      expect(getFileContent(cwd, 'README.md')).toContain('**v3.1.0**');
      expect(getFileContent(cwd, 'skills/research-synthesist/references/design-playbook.md')).toContain('**Версия:** 3.1.0');
      expect(getFileContent(cwd, 'skills/research-synthesist/references/clarification-protocol.md')).toContain('**Версия:** 3.1.0');
    });

    it('should update SECURITY.md table correctly for minor bump', () => {
      const rows = getSecurityTableRows(cwd);

      // Should have exactly one ✅ Да row
      expect(countCheckmarks(rows)).toBe(1);

      // The ✅ Да row should match new minor version 3.1.x
      expect(getCheckmarkVersion(rows)).toBe('3.1.x');

      // Should have exactly one row per version (no duplicates)
      const versions = getAllVersions(rows);
      const uniqueVersions = new Set(versions);
      expect(versions.length).toBe(uniqueVersions.size);

      // Should have 3.0.x downgraded to ⚠️
      const warningRows = rows.filter(r => r.includes('⚠️ Только критические исправления'));
      const has30xDowngraded = warningRows.some(r => r.includes('3.0.x'));
      expect(has30xDowngraded).toBe(true);

      // Should NOT have future versions (3.2.x, 4.0.x)
      const futureVersions = versions.filter(v => {
        const match = v.match(/^(\d+)\.(\d+)\.x$/);
        if (!match) return false;
        const major = parseInt(match[1]);
        const minor = parseInt(match[2]);
        return major > 3 || (major === 3 && minor > 1);
      });
      expect(futureVersions.length).toBe(0);
    });

    it('should pass npm run validate after bump', () => {
      // Run validate steps manually, excluding CHANGELOG.md from markdownlint (MD024 false positive for Keep a Changelog format)
      execSync('npm run validate:mermaid', { cwd, stdio: 'pipe' });
      execSync(`npx markdownlint-cli2 --config .markdownlint-cli2.jsonc "README.md" "Hermes_Protocol_Constitution.md" "docs/**/*.md" "skills/**/SKILL.md" ".github/**/*.md" "!.github/CODE_OF_CONDUCT.md" "examples/README.md" "examples/*.example.md" "SECURITY.md"`, { cwd, stdio: 'pipe' });
      execSync('npm run validate:self-test', { cwd, stdio: 'pipe' });
    });
  });

  describe('major bump (3.0.1 -> 5.0.0)', () => {
    let cwd;
    let cleanup;

    beforeAll(async () => {
      ({ cwd, cleanup } = await setupTempRepo());
      addChangelogHeader(cwd, '5.0.0');
    }, 120000);

    afterAll(async () => {
      if (cleanup) await cleanup();
    });

    it('should update all expected files', () => {
      const output = runSyncVersion(cwd, '5.0.0');
      // Minor/major bumps: SECURITY.md changes
      expect(output).toContain(`${MINOR_MAJOR_BUMP_UPDATED} files updated`);
      expect(output).not.toMatch(/[1-9]\d* issues/);

      for (const file of FILES_TO_UPDATE) {
        const content = getFileContent(cwd, file);
        expect(content, `File ${file} should exist`).not.toBeNull();
        if (file === 'SECURITY.md') {
          const minorVersion = '5.0.x';
          expect(content, `File ${file} should contain minor version ${minorVersion}`).toMatch(new RegExp(minorVersion.replace('.', '\\.')));
        } else {
          expect(content, `File ${file} should contain version 5.0.0`).toMatch(/5\.0\.0/);
        }
      }
    });

    it('should update package.json version correctly', () => {
      expect(getVersionFromPackageJson(cwd)).toBe('5.0.0');
    });

    it('should synchronize lock, validator VERSION, schema $ids and schema_version fields', () => {
      const lock = JSON.parse(getFileContent(cwd, 'package-lock.json'));
      expect(lock.version).toBe('5.0.0');
      expect(lock.packages[''].version).toBe('5.0.0');
      expect(getSchemaVersionConst(cwd)).toBe('5.0.0');
      const fragments = getSchemaIdFragments(cwd).filter(Boolean);
      expect(fragments.length).toBeGreaterThan(20);
      expect(fragments.every(f => f === '5.0.0')).toBe(true);
      expect(getExampleSchemaVersion(cwd)).toBe('5.0.0');
      expect(getFileContent(cwd, 'skills/research-synthesist/references/quality-criteria.md')).toContain('**Версия:** 5.0.0');
    });

    it('should update SECURITY.md table correctly for major bump', () => {
      const rows = getSecurityTableRows(cwd);

      expect(countCheckmarks(rows)).toBe(1);
      expect(getCheckmarkVersion(rows)).toBe('5.0.x');

      // Should have exactly one row per version
      const versions = getAllVersions(rows);
      const uniqueVersions = new Set(versions);
      expect(versions.length).toBe(uniqueVersions.size);

      // Should have 3.0.x downgraded to ⚠️ (direct jump from 3.0.1, no 3.1.x/4.x in table)
      const warningRows = rows.filter(r => r.includes('⚠️ Только критические исправления'));
      expect(warningRows.some(r => r.includes('3.0.x'))).toBe(true);

      // Should NOT have future versions
      const futureVersions = versions.filter(v => {
        const match = v.match(/^(\d+)\.(\d+)\.x$/);
        if (!match) return false;
        const major = parseInt(match[1]);
        return major > 5;
      });
      expect(futureVersions.length).toBe(0);
    });

    it('should pass npm run validate after bump', () => {
      // Run validate steps manually, excluding CHANGELOG.md from markdownlint (MD024 false positive for Keep a Changelog format)
      execSync('npm run validate:mermaid', { cwd, stdio: 'pipe' });
      execSync(`npx markdownlint-cli2 --config .markdownlint-cli2.jsonc "README.md" "Hermes_Protocol_Constitution.md" "docs/**/*.md" "skills/**/SKILL.md" ".github/**/*.md" "!.github/CODE_OF_CONDUCT.md" "examples/README.md" "examples/*.example.md" "SECURITY.md"`, { cwd, stdio: 'pipe' });
      execSync('npm run validate:self-test', { cwd, stdio: 'pipe' });
    });
  });

  describe('error cases', () => {
    let cwd;
    let cleanup;

    beforeAll(async () => {
      ({ cwd, cleanup } = await setupTempRepo());
    }, 120000);

    afterAll(async () => {
      if (cleanup) await cleanup();
    });

    it('should fail with invalid version format', () => {
      expect(() => {
        runSyncVersion(cwd, 'invalid');
      }).toThrow();
    });

    it('should fail with missing version argument', () => {
      expect(() => {
        const scriptPath = path.join(cwd, 'scripts/sync-version.mjs');
        execSync(`node ${scriptPath}`, { cwd, encoding: 'utf8', stdio: 'pipe' });
      }).toThrow();
    });

    it('should fail when CHANGELOG.md has no header for the new version', () => {
      let error;
      try {
        runSyncVersion(cwd, '3.0.5');
      } catch (caught) {
        error = caught;
      }

      expect(error, 'sync-version должен упасть без заголовка [3.0.5] в CHANGELOG.md').toBeDefined();
      const output = `${error.stdout ?? ''}${error.stderr ?? ''}`;
      expect(output).toContain('CHANGELOG.md missing header for version 3.0.5');
    });
  });
});