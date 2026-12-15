/**
 * Атомарная запись одного файла: сначала во временный файл в том же каталоге,
 * затем rename. Rename в пределах одного каталога атомарен на уровне ФС,
 * поэтому целевой файл либо старый целиком, либо новый целиком.
 *
 * review v5.5.0 M1 + handoff 2026-12-15 (PR #67 REQUEST CHANGES):
 * - Атомарность только пофайловая, НЕ по дереву: краш между записями разных
 *   файлов всё ещё может оставить смешанные версии. Защиту уровня дерева даёт
 *   pre-flight проверка в sync-version.mjs (все входы валидируются до первой
 *   записи) и git (незакоммиченные изменения можно откатить).
 * - Временный файл непредсказуем: `${path}.tmp-<pid>-<uuid>` с флагом 'wx'
 *   (O_CREAT|O_EXCL). Раньше использовался предсказуемый `${path}.tmp` и обычный
 *   writeFileSync: заранее подложенный симлинк `${path}.tmp → victim` заставлял
 *   запись следовать за симлинком и перезаписывать victim (класс
 *   js/insecure-temporary-file). Случайный суффикс нельзя предугадать, а 'wx'
 *   откажет, если такой файл/симлинк уже существует.
 *
 * Чистая обёртка без побочных зависимостей: только fs/crypto, синхронно, как и
 * вызывающий её sync-version.mjs.
 */
import fs from 'node:fs';
import { randomUUID } from 'node:crypto';

/**
 * @param {string} filePath - путь к целевому файлу (UTF-8)
 * @param {string} content - новое содержимое
 */
function writeAtomic(filePath, content) {
  // 'wx' + случайный суффикс: коллизия практически невозможна, но при EEXIST
  // повторяем с новым именем вместо падения (и никогда не пишем по симлинку).
  let tmpPath;
  for (let attempt = 0; attempt < 5; attempt++) {
    tmpPath = `${filePath}.tmp-${process.pid}-${randomUUID()}`;
    try {
      fs.writeFileSync(tmpPath, content, { encoding: 'utf8', flag: 'wx' });
      break;
    } catch (err) {
      if (err.code === 'EEXIST' && attempt < 4) continue;
      throw err;
    }
  }
  try {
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
