/**
 * Регрессионные тесты атомарной записи `scripts/lib/atomic-write.mjs`.
 *
 * review v5.5.0 M1: sync-version.mjs пишет ~10 файлов; краш между записью tmp
 * и rename не должен портить целевой файл и оставлять мусор в дереве.
 *
 * Запуск: npx vitest run tests/unit/atomic-write.test.mjs
 */
import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { writeAtomic } from '../../scripts/lib/atomic-write.mjs';

// Отдельный каталог на каждый тест, чтобы .tmp-артефакты не пересекались
let dir;
let target;

beforeEach(() => {
  dir = fs.mkdtempSync(path.join(os.tmpdir(), 'atomic-write-'));
  target = path.join(dir, 'target.json');
});

afterEach(() => {
  fs.rmSync(dir, { recursive: true, force: true });
});

describe('writeAtomic — базовое поведение', () => {
  it('записывает содержимое и не оставляет tmp-файл', () => {
    writeAtomic(target, '{"version": "1.0.0"}');

    expect(fs.readFileSync(target, 'utf8')).toBe('{"version": "1.0.0"}');
    expect(fs.readdirSync(dir)).toEqual(['target.json']);
  });

  it('перезаписывает существующий файл и сохраняет его права', () => {
    fs.writeFileSync(target, 'old', { mode: 0o600 });

    writeAtomic(target, 'new');

    expect(fs.readFileSync(target, 'utf8')).toBe('new');
    const mode = fs.statSync(target).mode & 0o777;
    expect(mode).toBe(0o600);
  });

  it('создаёт файл, которого ещё не было', () => {
    writeAtomic(target, 'first');

    expect(fs.readFileSync(target, 'utf8')).toBe('first');
  });
});

describe('writeAtomic — краш между записью tmp и rename (review M1)', () => {
  it('забытый tmp после краша не портит целевой файл', () => {
    // Симуляция краша: процесс успел записать tmp и умер до rename.
    // Имя с суффиксом непредсказуемо, поэтому файл от «чужого» процесса
    // просто лежит рядом и не должен влиять на запись.
    fs.writeFileSync(target, 'original');
    const staleTmp = `${target}.tmp-1-deadbeef-dead-beef-dead-beefdeadbeef`;
    fs.writeFileSync(staleTmp, 'half-written-garbage');

    // Целевой файл в момент краша не тронут
    expect(fs.readFileSync(target, 'utf8')).toBe('original');

    // Повторная запись завершается корректно и не оставляет СВОИ tmp-файлы
    writeAtomic(target, 'new');
    expect(fs.readFileSync(target, 'utf8')).toBe('new');
    const leftovers = fs.readdirSync(dir).filter((f) => f.includes('.tmp-'));
    expect(leftovers).toEqual([path.basename(staleTmp)]);
  });

  it('предсказуемый ${path}.tmp не используется: подложенный симлинк не перезаписывает victim', () => {
    // Регрессия handoff 2026-12-15 по PR #67: старый writeAtomic писал в
    // `${path}.tmp` обычным writeFileSync и следовал за заранее подложенным
    // симлинком на чужой файл. Новый tmp — случайный суффикс + флаг 'wx'.
    const victim = path.join(dir, 'victim.txt');
    fs.writeFileSync(target, 'original-target');
    fs.writeFileSync(victim, 'VICTIM-ORIGINAL');
    fs.symlinkSync(victim, `${target}.tmp`);

    writeAtomic(target, 'new');

    expect(fs.readFileSync(victim, 'utf8')).toBe('VICTIM-ORIGINAL');
    expect(fs.readFileSync(target, 'utf8')).toBe('new');
    expect(fs.lstatSync(target).isSymbolicLink()).toBe(false);
  });

  it('при ошибке записи ошибка пробрасывается, целевой файл не меняется', () => {
    fs.writeFileSync(target, 'original');
    const missingDir = path.join(dir, 'no-such-dir', 'file.txt');

    expect(() => writeAtomic(missingDir, 'x')).toThrow();

    expect(fs.readFileSync(target, 'utf8')).toBe('original');
    expect(fs.existsSync(`${missingDir}.tmp`)).toBe(false);
  });
});
