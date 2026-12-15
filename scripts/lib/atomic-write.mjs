/**
 * Атомарная запись файла: сначала во временный `${path}.tmp`, затем rename.
 *
 * review v5.5.0 M1: краш посреди релиза (sync-version.mjs) не должен оставлять
 * дерево со смешанными версиями — rename в пределах одного каталога атомарен,
 * поэтому целевой файл либо старый целиком, либо новый целиком.
 *
 * Чистая обёртка без побочных зависимостей: только fs, синхронно, как и
 * вызывающий её sync-version.mjs.
 */
import fs from 'node:fs';

/**
 * @param {string} filePath - путь к целевому файлу (UTF-8)
 * @param {string} content - новое содержимое
 */
function writeAtomic(filePath, content) {
  const tmpPath = `${filePath}.tmp`;
  try {
    fs.writeFileSync(tmpPath, content, 'utf8');
    // rename переносит права временного файла — сохраняем права заменяемого
    try {
      fs.chmodSync(tmpPath, fs.statSync(filePath).mode);
    } catch {
      // Целевого файла ещё нет (первая запись) — оставляем режим по умолчанию
    }
    fs.renameSync(tmpPath, filePath);
  } catch (err) {
    // Не оставляем полузаписанный tmp: целевой файл при этом не тронут
    try {
      fs.rmSync(tmpPath, { force: true });
    } catch {
      // tmp мог не успеть создаться — нечего удалять
    }
    throw err;
  }
}

export { writeAtomic };
