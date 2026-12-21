/**
 * Гард --output-dir для simulate-pipeline.
 *
 * --output-dir очищается через fs.rmSync(outputDir, { recursive: true }),
 * поэтому разрешены только каталоги строго внутри репозитория или строго
 * внутри системного tmp. Всё остальное отклоняется, включая симлинки и
 * существующие не-директории.
 *
 * Чистые функции (findOutputDirViolation, nestingViolation) работают с уже
 * разрешёнными путями и возвращают причину отказа или null; побочные
 * эффекты (lstat, realpath) живут только в assertSafeOutputDir.
 */
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

/**
 * Вложенность outputDir и защищённых корней в обе стороны.
 * @param {string} outputDir — resolved-путь
 * @param {string[]} protectedRoots — resolved-пути защищённых каталогов
 * @returns {string|null} причина отказа или null
 */
export function nestingViolation(outputDir, protectedRoots) {
  for (const root of protectedRoots) {
    if (outputDir === root) {
      return `it is the protected directory "${root}"`;
    }
    if (root.startsWith(outputDir + path.sep)) {
      return `it contains the protected directory "${root}"`;
    }
    if (outputDir.startsWith(root + path.sep)) {
      return `it is inside the protected directory "${root}"`;
    }
  }
  return null;
}

/**
 * Решение по outputDir на уровне путей (без обращений к ФС).
 *
 * Зонное правило: разрешено строго внутри репозитория или tmp (сам корень
 * зоны удалять нельзя). Внутри зоны дополнительно запрещено задевать
 * защищённый корень как предок — иначе rmSync снёс бы, например, cwd,
 * лежащий глубже по дереву репозитория.
 *
 * @returns {string|null} причина отказа или null
 */
export function findOutputDirViolation({ outputDir, repoRoot, tmpRoot, protectedRoots }) {
  const inRepo = outputDir.startsWith(repoRoot + path.sep);
  const inTmp = outputDir.startsWith(tmpRoot + path.sep);

  if (!inRepo && !inTmp) {
    // Вне разрешённых зон сначала объясняем через защищённые корни
    // (совпадение / содержит / находится внутри), иначе — общая причина.
    return (
      nestingViolation(outputDir, protectedRoots) ??
      `allowed --output-dir locations are strictly inside the repository ("${repoRoot}") ` +
        `or the system temp directory ("${tmpRoot}")`
    );
  }

  for (const root of protectedRoots) {
    if (outputDir === root || root.startsWith(outputDir + path.sep)) {
      return `it would delete the protected directory "${root}"`;
    }
  }
  return null;
}

/**
 * realpath ближайшего существующего предка + остаток пути. Симлинк в любом
 * промежуточном компоненте иначе вывел бы путь из разрешённой зоны
 * (например, /tmp/link-to-home/x).
 * @param {string} outputDir — resolved-путь
 * @returns {string}
 */
function realpathThroughAncestors(outputDir) {
  const root = path.parse(outputDir).root;
  const suffix = [];
  let current = outputDir;
  while (current !== root && !fs.existsSync(current)) {
    suffix.unshift(path.basename(current));
    current = path.dirname(current);
  }
  return path.join(fs.realpathSync(current), ...suffix);
}

function safeRealpath(p) {
  try {
    return fs.realpathSync(p);
  } catch {
    return p;
  }
}

/**
 * Валидирует запрошенный --output-dir и возвращает путь к использованию.
 * Бросает Error с понятной причиной при отказе — до любых операций записи.
 * @param {string} requestedOutputDir
 * @param {{ repoRoot: string }} options
 * @returns {string} resolved-путь выходного каталога
 */
export function assertSafeOutputDir(requestedOutputDir, { repoRoot }) {
  const outputDir = path.resolve(requestedOutputDir);

  // Симлинк или существующий не-каталог: rmSync/mkdirSync поведут себя
  // неожиданно — отклоняем до очистки. lstat, чтобы увидеть симлинк.
  let stats = null;
  try {
    stats = fs.lstatSync(outputDir);
  } catch (error) {
    if (error.code !== 'ENOENT') throw error;
  }
  if (stats?.isSymbolicLink()) {
    throw new Error(`refusing to use "${outputDir}" as --output-dir: it is a symbolic link`);
  }
  if (stats && !stats.isDirectory()) {
    throw new Error(`refusing to use "${outputDir}" as --output-dir: it exists and is not a directory`);
  }

  // Проверяем зоны и защищённые корни по пути с раскрытыми симлинками.
  // realpath для tmp: на macOS os.tmpdir() может быть симлинком (/var → /private/var).
  const tmpRoot = safeRealpath(os.tmpdir());
  const resolvedRepoRoot = safeRealpath(repoRoot);
  const resolvedOutputDir = realpathThroughAncestors(outputDir);
  const protectedRoots = [
    path.parse(outputDir).root,
    safeRealpath(os.homedir()),
    safeRealpath(process.cwd()),
    resolvedRepoRoot,
  ];

  const violation = findOutputDirViolation({
    outputDir: resolvedOutputDir,
    repoRoot: resolvedRepoRoot,
    tmpRoot,
    protectedRoots,
  });
  if (violation) {
    throw new Error(`refusing to use "${outputDir}" as --output-dir: ${violation} (protected directory)`);
  }

  return resolvedOutputDir;
}
