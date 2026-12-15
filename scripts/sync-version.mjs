#!/usr/bin/env node
/**
 * Version synchronization script for Hermes Protocol
 * Updates version across all key files during release
 * Usage: node scripts/sync-version.mjs <new-version>
 * Example: node scripts/sync-version.mjs 2.3.0
 *
 * Записи — через writeAtomic (per-file atomic, scripts/lib/atomic-write.mjs):
 * каждый файл либо старый целиком, либо новый целиком. Атомарности по дереву
 * НЕТ: краш в фазе записи оставит смешанные версии (откат — git checkout).
 * Уровень дерева защищает только pre-flight ниже: все входы (включая заголовок
 * CHANGELOG для новой версии) проверяются до первой записи, при несоответствии
 * скрипт падает с нетронутым деревом.
 */

import fs from 'node:fs';
import path from 'node:path';
import { execSync } from 'node:child_process';
import { enterRepoRoot, repoRoot } from './lib/repo-root.mjs';
import { writeAtomic } from './lib/atomic-write.mjs';

enterRepoRoot();

const newVersion = process.argv[2];

if (!newVersion || !/^\d+\.\d+\.\d+$/.test(newVersion)) {
  console.error('❌ Usage: node scripts/sync-version.mjs <version> (format: MAJOR.MINOR.PATCH)');
  process.exit(1);
}

console.log(`🔄 Synchronizing version to ${newVersion}...\n`);

const minorVersion = newVersion.split('.').slice(0, 2).join('.');
const minorVersionWithX = `${minorVersion}.x`;

/**
 * Parse SECURITY.md version table into array of {version, status}
 */
function parseSecurityTable(content) {
  const tableMatch = content.match(/\| Версия \| Поддержка \|\r?\n\|[-|\s]*\r?\n((?:\|.*\r?\n)*)/);
  if (!tableMatch) return [];

  const rows = tableMatch[1].split('\n').filter(r => r.trim());
  const versions = [];

  for (const row of rows) {
    const match = row.match(/\|\s*([^|]+)\s*\|\s*([^|]+)\s*\|/);
    if (match) {
      const version = match[1].trim();
      const status = match[2].trim();
      versions.push({ version, status });
    }
  }
  return versions;
}

/**
 * Build SECURITY.md version table from array
 */
function buildSecurityTable(versions) {
  const header = '| Версия | Поддержка |\n|---|---|\n';
  const rows = versions.map(v => `| ${v.version} | ${v.status} |`).join('\n');
  return header + rows + '\n';
}

/**
 * Update SECURITY.md version table
 * - Dedup by version (keep first occurrence)
 * - Set current minor to ✅ Да
 * - Set previous minors to ⚠️ Только критические исправления
 * - Drop versions newer than current (e.g., 3.1.x when current is 3.0.x)
 * - Keep "< 2.0" row as-is
 */
function updateSecurityTable(content, newMinorVersion) {
  const versions = parseSecurityTable(content);
  if (versions.length === 0) {
    throw new Error('SECURITY.md: version table not found or empty');
  }

  // Dedup by version (keep first)
  const seen = new Set();
  const deduped = [];
  for (const v of versions) {
    if (!seen.has(v.version)) {
      seen.add(v.version);
      deduped.push(v);
    }
  }

  // Parse version numbers for comparison
  function parseMinor(v) {
    if (v === '< 2.0') return { major: 1, minor: 999, label: v };
    const match = v.match(/^(\d+)\.(\d+)\.x$/);
    if (!match) return { major: 999, minor: 999, label: v };
    return { major: parseInt(match[1]), minor: parseInt(match[2]), label: v };
  }

  const current = parseMinor(newMinorVersion);
  const updated = [];

  for (const v of deduped) {
    const parsed = parseMinor(v.version);

    if (v.version === '< 2.0') {
      // Keep as-is
      updated.push({ version: v.version, status: '❌ Нет' });
    } else if (parsed.major === current.major && parsed.minor === current.minor) {
      // Current minor → ✅ Да
      updated.push({ version: v.version, status: '✅ Да' });
    } else if (parsed.major < current.major ||
               (parsed.major === current.major && parsed.minor < current.minor)) {
      // Previous minors → ⚠️ Только критические исправления
      updated.push({ version: v.version, status: '⚠️ Только критические исправления' });
    }
    // Versions newer than current are dropped (not added to updated)
  }

  // Ensure current minor exists (in case it wasn't in table at all)
  const hasCurrent = updated.some(v => v.version === newMinorVersion);
  if (!hasCurrent) {
    // Insert after header (before first row)
    const insertIdx = updated.findIndex(v => parseMinor(v.version).major < current.major ||
        (parseMinor(v.version).major === current.major && parseMinor(v.version).minor < current.minor));
    if (insertIdx === -1) {
      updated.push({ version: newMinorVersion, status: '✅ Да' });
    } else {
      updated.splice(insertIdx, 0, { version: newMinorVersion, status: '✅ Да' });
    }
  }

  const newTable = buildSecurityTable(updated);

  // Replace table in content - match from table header to first non-table line
  const tableRegex = /(\| Версия \| Поддержка \|\r?\n\|[-|\s]*\r?\n)(?:\|.*\r?\n)*/;
  const match = content.match(tableRegex);
  if (!match) {
    throw new Error('SECURITY.md: could not locate version table for replacement');
  }
  const fullTableMatch = match[0];
  // newTable already ends with \n from buildSecurityTable
  return content.replace(fullTableMatch, newTable);
}

/**
 * Update version in a JSON file using JSON.parse/stringify to preserve formatting.
 * Returns { updated: boolean, wasSameVersion: boolean }
 */
function updateJsonVersion(filePath, newVersion) {
  const content = fs.readFileSync(filePath, 'utf8');
  let json;
  try {
    json = JSON.parse(content);
  } catch (e) {
    console.error(`❌ Failed to parse JSON in ${filePath}: ${e.message}`);
    return { updated: false, wasSameVersion: false };
  }

  const oldVersion = json.version;
  if (oldVersion === newVersion) {
    return { updated: false, wasSameVersion: true };
  }

  json.version = newVersion;

  const indentMatch = content.match(/^\{\n(\s+)/);
  const indent = indentMatch ? indentMatch[1] : '  ';
  const newContent = JSON.stringify(json, null, indent) + '\n';

  if (newContent !== content) {
    writeAtomic(filePath, newContent);
    return { updated: true, wasSameVersion: false };
  }
  return { updated: false, wasSameVersion: false };
}

/**
 * Update version in a text file using regex.
 * Returns { updated: boolean, wasSameVersion: boolean, patternMatched: boolean }
 */
function updateTextVersion(filePath, pattern, replacement) {
  const content = fs.readFileSync(filePath, 'utf8');
  const patternMatched = pattern.test(content);
  const newContent = content.replace(pattern, replacement);
  const contentChanged = newContent !== content;

  if (contentChanged) {
    writeAtomic(filePath, newContent);
    return { updated: true, wasSameVersion: false, patternMatched: true };
  }
  if (patternMatched) {
    // Pattern matched but replacement produced same content (idempotent)
    return { updated: false, wasSameVersion: true, patternMatched: true };
  }
  return { updated: false, wasSameVersion: false, patternMatched: false };
}

// Define all updates
const textUpdates = [
  {
    file: 'README.md',
    pattern: /> \*\*Статус:\*\* версия \d+\.\d+\.\d+ — действующая/,
    replacement: `> **Статус:** версия ${newVersion} — действующая`
  },
  {
    file: 'Hermes_Protocol_Constitution.md',
    pattern: /\*\*Версия:\*\* \d+\.\d+\.\d+ \|/,
    replacement: `**Версия:** ${newVersion} |`
  },
  {
    file: 'docs/01-how-to-use.md',
    pattern: /> Язык: русский\. Версия команды: \d+\.\d+\.\d+\./,
    replacement: `> Язык: русский. Версия команды: ${newVersion}.`
  },
  {
    file: 'docs/02-team-guide.md',
    pattern: /> Версия: \d+\.\d+\.\d+\./,
    replacement: `> Версия: ${newVersion}.`
  },
  {
    file: 'docs/04-quality.md',
    pattern: /> Версия: \d+\.\d+\.\d+\./,
    replacement: `> Версия: ${newVersion}.`
  },
  {
    file: 'docs/05-aar.md',
    pattern: /> Версия: \d+\.\d+\.\d+\./,
    replacement: `> Версия: ${newVersion}.`
  },
  {
    file: 'skills/hermes-orchestrator/SKILL.md',
    pattern: /version: \d+\.\d+\.\d+/,
    replacement: `version: ${newVersion}`
  },
  {
    file: 'skills/multi-source-researcher/SKILL.md',
    pattern: /version: \d+\.\d+\.\d+/,
    replacement: `version: ${newVersion}`
  },
  {
    file: 'skills/product-manager/SKILL.md',
    pattern: /version: \d+\.\d+\.\d+/,
    replacement: `version: ${newVersion}`
  },
  {
    file: 'skills/business-analyst/SKILL.md',
    pattern: /version: \d+\.\d+\.\d+/,
    replacement: `version: ${newVersion}`
  },
  {
    file: 'skills/legal-compliance-counsel/SKILL.md',
    pattern: /version: \d+\.\d+\.\d+/,
    replacement: `version: ${newVersion}`
  },
  {
    file: 'skills/research-synthesist/SKILL.md',
    pattern: /version: \d+\.\d+\.\d+/,
    replacement: `version: ${newVersion}`
  },
  {
    file: 'skills/quality-evaluator/SKILL.md',
    pattern: /version: \d+\.\d+\.\d+/,
    replacement: `version: ${newVersion}`
  },
  {
    file: 'docs/03-artifacts.md',
    pattern: /> Версия: \d+\.\d+\.\d+\./,
    replacement: `> Версия: ${newVersion}.`
  },
  {
    file: 'docs/legal-stack.md',
    pattern: /> Версия: \d+\.\d+\.\d+\./,
    replacement: `> Версия: ${newVersion}.`
  },
  {
    file: 'docs/MAINTAINERS.md',
    pattern: /- Версия команды — `\d+\.\d+\.\d+`/,
    replacement: `- Версия команды — \`${newVersion}\``
  },
  {
    file: 'docs/MAINTAINERS.md',
    pattern: /- Тег: `git tag -a v\d+\.\d+\.\d+ -m "Hermes Protocol \d+\.\d+\.\d+" && git push origin v\d+\.\d+\.\d+`\./,
    replacement: `- Тег: \`git tag -a v${newVersion} -m "Hermes Protocol ${newVersion}" && git push origin v${newVersion}\`.`
  },
  {
    file: 'docs/MAINTAINERS.md',
    pattern: /- Текущий релиз — \[v\d+\.\d+\.\d+\]\(https:\/\/github\.com\/DenisZakharov2\/hermes-protocol-team\/releases\/tag\/v\d+\.\d+\.\d+\) от \d{4}-\d{2}-\d{2}\./,
    replacement: `- Текущий релиз — [v${newVersion}](https://github.com/DenisZakharov2/hermes-protocol-team/releases/tag/v${newVersion}) от ${new Date().toISOString().slice(0, 10)}.`
  },
  {
    file: 'docs/MAINTAINERS.md',
    pattern: /Тег `v\d+\.\d+\.\d+` указывает на коммит `[0-9a-f]+`\./,
    replacement: () => `Тег \`v${newVersion}\` указывает на коммит \`${execSync('git rev-parse --short HEAD').toString().trim()}\`.`
  },
  {
    file: 'schemas/common/definitions.schema.json',
    pattern: /("examples":\s*\[\s*)"[\d.]+"/,
    replacement: `$1"${newVersion}"`
  }
];

// Pre-flight (handoff 2026-12-15, PR #67 REQUEST CHANGES п.2): атомарность
// writeAtomic — только пофайловая, поэтому проверяем ВСЕ входы до первой записи.
// Раньше заголовок CHANGELOG проверялся пост-чеком в конце: прогон без секции
// новой версии успел переписать десятки файлов и только потом падал. Теперь
// любое несоответствие ниже — exit 1 при нетронутом дереве. Краш уже в фазе
// записи по-прежнему может оставить смешанные версии (откат — git).
{
  const preflightErrors = [];

  // CHANGELOG.md: секция новой версии обязана существовать до записи
  // (в release-it её пишет плагин conventional-changelog в beforeRelease —
  // хук синхронизации стоит в after:beforeRelease, см. .release-it.json).
  const changelogPath = path.join(process.cwd(), 'CHANGELOG.md');
  if (!fs.existsSync(changelogPath)) {
    preflightErrors.push('CHANGELOG.md (not found)');
  } else {
    const changelogContent = fs.readFileSync(changelogPath, 'utf8');
    const hasVersionHeader = changelogContent
      .split(/\r?\n/)
      .some((line) => line.startsWith(`# [${newVersion}]`) || line.startsWith(`## [${newVersion}]`));
    if (!hasVersionHeader) {
      console.error(`❌ CHANGELOG.md missing header for version ${newVersion} (expected pattern: [${newVersion}])`);
      console.error('   Add a release section for this version before committing.');
      process.exit(1);
    }
  }

  // package.json / package-lock.json обязаны парситься; для lock проверяем
  // ровно то условие, при котором запись ниже вообще возможна (≥2 вхождений).
  for (const jsonFile of ['package.json', 'package-lock.json']) {
    const jsonPath = path.join(process.cwd(), jsonFile);
    if (!fs.existsSync(jsonPath)) {
      preflightErrors.push(`${jsonFile} (not found)`);
      continue;
    }
    try {
      const parsed = JSON.parse(fs.readFileSync(jsonPath, 'utf8'));
      if (jsonFile === 'package-lock.json' && parsed.version !== newVersion) {
        const needle = `"version": "${parsed.version}"`;
        const occurrences = fs.readFileSync(jsonPath, 'utf8').split(needle).length - 1;
        if (occurrences < 2) {
          preflightErrors.push(`package-lock.json (expected at least 2 occurrences of ${needle}, found ${occurrences})`);
        }
      }
    } catch (e) {
      preflightErrors.push(`${jsonFile} (invalid JSON: ${e.message})`);
    }
  }

  // Все текстовые цели обязаны существовать и матчить свои паттерны
  // (раньше pattern-not-matched фиксировался только в итоговом exit после записей).
  for (const update of textUpdates) {
    const filePath = path.join(process.cwd(), update.file);
    if (!fs.existsSync(filePath)) {
      preflightErrors.push(`${update.file} (not found)`);
    } else if (!update.pattern.test(fs.readFileSync(filePath, 'utf8'))) {
      preflightErrors.push(`${update.file} (pattern-not-matched)`);
    }
  }

  // SECURITY.md: таблица версий обязана находиться и парситься
  const securityPath = path.join(process.cwd(), 'SECURITY.md');
  if (!fs.existsSync(securityPath)) {
    preflightErrors.push('SECURITY.md (not found)');
  } else {
    const securityContent = fs.readFileSync(securityPath, 'utf8');
    if (!/\| Версия \| Поддержка \|\r?\n\|[-|\s]*\r?\n/.test(securityContent) || parseSecurityTable(securityContent).length === 0) {
      preflightErrors.push('SECURITY.md (version table not found or empty)');
    }
  }

  // Валидатор: константа VERSION обязана присутствовать (иначе replace ниже — тихий no-op)
  const validatorPath = path.join(process.cwd(), 'scripts/validate-json.mjs');
  if (!fs.existsSync(validatorPath) || !/const VERSION = '[^']+';/.test(fs.readFileSync(validatorPath, 'utf8'))) {
    preflightErrors.push('scripts/validate-json.mjs (VERSION const not found)');
  }

  // Каталоги, которые читаются в schema-version группе
  for (const dir of ['schemas', 'examples', 'skills', 'tests/fixtures']) {
    if (!fs.existsSync(path.join(process.cwd(), dir))) {
      preflightErrors.push(`${dir} (directory not found)`);
    }
  }

  if (preflightErrors.length > 0) {
    console.error('❌ Pre-flight failed — no files were modified:');
    for (const error of preflightErrors) {
      console.error(`   - ${error}`);
    }
    process.exit(1);
  }
  console.log('✅ Pre-flight: all inputs valid, starting writes...\n');
}

// Process all updates
const results = {
  updated: [],
  skipped: [], // { file, reason: 'already-current' | 'pattern-not-matched' }
  errors: []
};

// 1. package.json (JSON update)
{
  const filePath = path.join(process.cwd(), 'package.json');
  const result = updateJsonVersion(filePath, newVersion);
  if (result.updated) results.updated.push('package.json');
  else if (result.wasSameVersion) results.skipped.push({ file: 'package.json', reason: 'already-current' });
  else results.errors.push('package.json');
}

// 2. Text file updates
for (const update of textUpdates) {
  const filePath = path.join(process.cwd(), update.file);
  if (!fs.existsSync(filePath)) {
    results.errors.push(`${update.file} (not found)`);
    continue;
  }
  const result = updateTextVersion(filePath, update.pattern, update.replacement);
  if (result.updated) results.updated.push(update.file);
  else if (result.wasSameVersion) results.skipped.push({ file: update.file, reason: 'already-current' });
  else if (!result.patternMatched) results.skipped.push({ file: update.file, reason: 'pattern-not-matched' });
  else results.errors.push(update.file);
}

// 3. SECURITY.md (special table handling)
{
  const filePath = path.join(process.cwd(), 'SECURITY.md');
  const content = fs.readFileSync(filePath, 'utf8');
  const pattern = /\| Версия \| Поддержка \|\r?\n\|[-|\s]*\r?\n/;
  const patternMatched = pattern.test(content);

  if (!patternMatched) {
    results.skipped.push({ file: 'SECURITY.md', reason: 'pattern-not-matched' });
  } else {
    const newContent = updateSecurityTable(content, minorVersionWithX);
    const contentChanged = newContent !== content;
    if (contentChanged) {
      // Ensure trailing newline
      writeAtomic(filePath, newContent.endsWith('\n') ? newContent : newContent + '\n');
      results.updated.push('SECURITY.md');
    } else {
      results.skipped.push({ file: 'SECURITY.md', reason: 'already-current' });
    }
  }
}

// 3.5. Schema-version group (конвенция MAJOR.MINOR.0: патч-релиз пакета схему не двигает —
// так жили 5.2.0 в $id/VERSION/schema_version при пакете 5.2.1).
// Покрывает то, что раньше при релизе правилось руками:
// константу VERSION в валидаторе, fragment-ы $id схем и schema_version в примерах/контрактах.
const schemaVersion = `${minorVersion}.0`;
{
  let schemaGroupChanged = 0;

  const validatorPath = path.join(process.cwd(), 'scripts/validate-json.mjs');
  const validatorContent = fs.readFileSync(validatorPath, 'utf8');
  const newValidatorContent = validatorContent.replace(/const VERSION = '[^']+';/, `const VERSION = '${schemaVersion}';`);
  if (newValidatorContent !== validatorContent) {
    writeAtomic(validatorPath, newValidatorContent);
    schemaGroupChanged++;
    console.log(`✅ VERSION const in scripts/validate-json.mjs → ${schemaVersion}`);
  }

  const listFilesRecursive = (dir, suffix) => fs.readdirSync(dir, { withFileTypes: true })
    .flatMap(entry => entry.isDirectory()
      ? listFilesRecursive(path.join(dir, entry.name), suffix)
      : entry.name.endsWith(suffix) ? [path.join(dir, entry.name)] : []);

  for (const filePath of listFilesRecursive(path.join(process.cwd(), 'schemas'), '.schema.json')) {
    const content = fs.readFileSync(filePath, 'utf8');
    const updated = content.replace(/(#v)\d+\.\d+\.\d+(?=")/g, `$1${schemaVersion}`);
    if (updated !== content) {
      writeAtomic(filePath, updated);
      schemaGroupChanged++;
    }
  }

  const schemaVersionTargets = [
    ...fs.readdirSync(path.join(process.cwd(), 'examples')).filter(f => f.endsWith('.json')).map(f => path.join(process.cwd(), 'examples', f)),
    ...fs.readdirSync(path.join(process.cwd(), 'skills')).flatMap(skill => {
      const p = path.join(process.cwd(), 'skills', skill, 'SKILL.md');
      return fs.existsSync(p) ? [p] : [];
    }),
    ...listFilesRecursive(path.join(process.cwd(), 'tests/fixtures'), '.json'),
  ];
  for (const filePath of schemaVersionTargets) {
    const content = fs.readFileSync(filePath, 'utf8');
    // Подписанные артефакты (signed_artifact envelopes) неизменяемы: schema_version
    // внутри payload — момент подписания, её замена ломает content_hash/подпись.
    if (content.includes('"content_hash"')) continue;
    const updated = content.replace(/"schema_version": "\d+\.\d+\.\d+"/g, `"schema_version": "${schemaVersion}"`);
    if (updated !== content) {
      writeAtomic(filePath, updated);
      schemaGroupChanged++;
    }
  }

  // Reference-заголовки skills/*/references/*.md следуют за версией пакета целиком
  // (в отличие от schema-version group выше, которая живёт по MAJOR.MINOR.0).
  for (const skill of fs.readdirSync(path.join(process.cwd(), 'skills'))) {
    const refDir = path.join(process.cwd(), 'skills', skill, 'references');
    if (!fs.existsSync(refDir)) continue;
    for (const file of fs.readdirSync(refDir).filter(f => f.endsWith('.md'))) {
      const filePath = path.join(refDir, file);
      const content = fs.readFileSync(filePath, 'utf8');
      const updated = content.replace(/(\*\*Версия:\*\* )\d+\.\d+\.\d+/, `$1${newVersion}`);
      if (updated !== content) {
        writeAtomic(filePath, updated);
        schemaGroupChanged++;
      }
    }
  }

  if (schemaGroupChanged > 0) {
    console.log(`✅ Schema version synchronized to ${schemaVersion} (${schemaGroupChanged} files: validator, $id fragments, schema_version fields, reference headers)`);
  }
}

{
  const readmePath = path.join(process.cwd(), 'README.md');
  const readmeContent = fs.readFileSync(readmePath, 'utf8');
  const updatedReadme = readmeContent.replace(/(\*\*Конституция:\*\* \[Hermes_Protocol_Constitution\.md\]\(Hermes_Protocol_Constitution\.md\) \*\*v)\d+\.\d+\.\d+(\*\*)/, `$1${newVersion}$2`);
  // Заголовок «Новые возможности vX.Y.Z» в README: раньше не обновлялся
  // синхронно и протухал к следующему релизу (handoff п.8).
  const updatedHeading = updatedReadme.replace(/## Новые возможности v\d+\.\d+\.\d+/, `## Новые возможности v${newVersion}`);
  if (updatedHeading !== readmeContent) {
    writeAtomic(readmePath, updatedHeading);
    if (updatedReadme !== readmeContent) {
      console.log(`✅ README.md Constitution version → ${newVersion}`);
    }
    if (updatedHeading !== updatedReadme) {
      console.log(`✅ README.md highlights heading → ${newVersion}`);
    }
  }
}

// 4. package-lock.json — хирургически первые два вхождения "version": root и packages[""].
// Остальные совпадения по значению — чужие пакеты с той же версией, их трогать нельзя.
const lockPath = path.join(process.cwd(), 'package-lock.json');
const lockContent = fs.readFileSync(lockPath, 'utf8');
const lock = JSON.parse(lockContent);
if (lock.version !== newVersion || lock.packages?.['']?.version !== newVersion) {
  const needle = `"version": "${lock.version}"`;
  const parts = lockContent.split(needle);
  if (parts.length < 3) {
    console.warn(`⚠️  package-lock.json: ожидались минимум 2 вхождения ${needle}, найдено ${parts.length - 1}`);
    results.skipped.push({ file: 'package-lock.json', reason: 'version-mismatch' });
  } else {
    const updatedLock = parts[0] + `"version": "${newVersion}"` + parts[1] + `"version": "${newVersion}"` + parts.slice(2).join(needle);
    writeAtomic(lockPath, updatedLock);
    const check = JSON.parse(updatedLock);
    if (check.version !== newVersion || check.packages?.['']?.version !== newVersion) {
      console.error('❌ package-lock.json: синхронизация не подтвердилась после записи');
      results.errors.push('package-lock.json');
    } else {
      console.log(`✅ package-lock.json synchronized to ${newVersion}`);
    }
  }
} else {
  results.skipped.push({ file: 'package-lock.json', reason: 'already-current' });
}

// Summary
console.log(`\n📊 Summary: ${results.updated.length} files updated, ${results.skipped.length} skipped, ${results.errors.length} errors`);

for (const file of results.updated) {
  console.log(`✅ Updated: ${file}`);
}

for (const { file, reason } of results.skipped) {
  if (reason === 'already-current') {
    console.log(`⏭️  Already at ${newVersion}: ${file}`);
  } else if (reason === 'version-mismatch') {
    console.warn(`⚠️  ${file}: version mismatch (run 'npm version ${newVersion} --no-git-tag-version')`);
  } else {
    console.warn(`⚠️  Pattern not matched: ${file}`);
  }
}

for (const file of results.errors) {
  console.error(`❌ Error: ${file}`);
}

const hasRealErrors = results.errors.length > 0;
const hasPatternMismatches = results.skipped.some(s => s.reason === 'pattern-not-matched');

if (hasRealErrors || hasPatternMismatches) {
  console.log('\n⚠️  Some files need manual attention:');
  for (const { file, reason } of results.skipped) {
    if (reason === 'pattern-not-matched') {
      console.log(`   - ${file}`);
    }
  }
  for (const file of results.errors) {
    console.log(`   - ${file}`);
  }
  process.exit(1);
}

// If everything was already at this version, that's a successful no-op
if (results.updated.length === 0 && results.skipped.length > 0 && results.skipped.every(s => s.reason === 'already-current')) {
  console.log(`\n✅ Version synchronization complete! Already at ${newVersion}.`);
  console.log(`💡 Don't forget to update CHANGELOG.md and create git tag: git tag -a v${newVersion} -m "Hermes Protocol ${newVersion}"`);
  process.exit(0);
}

console.log(`\n✅ Version synchronization complete!`);
console.log(`💡 Don't forget to update CHANGELOG.md and create git tag: git tag -a v${newVersion} -m "Hermes Protocol ${newVersion}"`);

// Post-check: validate JSON schemas
console.log('\n🔍 Post-check: validating JSON schemas...');
try {
  execSync('npm run validate:json', { stdio: 'inherit', cwd: repoRoot });
  console.log('✅ JSON schemas valid after version synchronization');
} catch {
  console.error('❌ JSON schema validation failed after synchronization');
  process.exit(1);
}

// Post-check: verify CHANGELOG.md has the new version header
console.log('\n🔍 Post-check: verifying CHANGELOG.md has version header...');
const changelogContent = fs.readFileSync(path.join(process.cwd(), 'CHANGELOG.md'), 'utf8');
// Match Keep a Changelog format: "## [version]" or "# [version]" at start of line
const hasVersionHeader = changelogContent
  .split(/\r?\n/)
  .some((line) => line.startsWith(`# [${newVersion}]`) || line.startsWith(`## [${newVersion}]`));
if (!hasVersionHeader) {
  console.error(`❌ CHANGELOG.md missing header for version ${newVersion} (expected pattern: [${newVersion}])`);
  console.error('   Add a release section for this version before committing.');
  process.exit(1);
}
console.log(`✅ CHANGELOG.md contains [${newVersion}] header`);