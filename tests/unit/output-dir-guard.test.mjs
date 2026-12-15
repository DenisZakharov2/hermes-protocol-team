/**
 * Тесты гарда --output-dir (scripts/lib/output-dir-guard.mjs).
 *
 * Запуск: npx vitest run tests/unit/output-dir-guard.test.mjs
 */
import { describe, it, expect } from 'vitest';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import tmp from 'tmp-promise';

import {
  nestingViolation,
  findOutputDirViolation,
  assertSafeOutputDir,
} from '../../scripts/lib/output-dir-guard.mjs';

const REPO_ROOT = path.resolve(import.meta.dirname, '../..');

function cleanupDir(dirPath) {
  try {
    fs.rmSync(dirPath, { recursive: true, force: true });
  } catch {
    // ignore
  }
}

function makeGuardEnv({ cwd, outputDir }) {
  const tmpRoot = fs.realpathSync(os.tmpdir());
  return {
    outputDir,
    repoRoot: REPO_ROOT,
    tmpRoot,
    protectedRoots: [path.parse(outputDir).root, os.homedir(), cwd, REPO_ROOT],
  };
}

describe('nestingViolation (bidirectional nesting)', () => {
  it('rejects exact match', () => {
    expect(nestingViolation('/home/u', ['/home/u'])).toMatch(/is the protected directory/);
  });

  it('rejects outputDir inside a protected root (child of homedir)', () => {
    expect(nestingViolation('/home/u/x', ['/home/u'])).toMatch(/inside the protected directory/);
  });

  it('rejects outputDir containing a protected root (parent of homedir)', () => {
    expect(nestingViolation('/home', ['/home/u'])).toMatch(/contains the protected directory/);
  });

  it('allows unrelated paths', () => {
    expect(nestingViolation('/var/data/x', ['/home/u'])).toBeNull();
  });

  it('does not treat a shared prefix without separator as nesting', () => {
    expect(nestingViolation('/home/uv', ['/home/u'])).toBeNull();
  });
});

describe('findOutputDirViolation (zone rule + protected roots)', () => {
  it('allows a directory strictly inside the repo', () => {
    const violation = findOutputDirViolation(
      makeGuardEnv({ cwd: REPO_ROOT, outputDir: path.join(REPO_ROOT, 'sim-output') })
    );
    expect(violation).toBeNull();
  });

  it('allows a directory strictly inside tmp', () => {
    const tmpRoot = fs.realpathSync(os.tmpdir());
    const violation = findOutputDirViolation(
      makeGuardEnv({ cwd: REPO_ROOT, outputDir: path.join(tmpRoot, 'sim-x') })
    );
    expect(violation).toBeNull();
  });

  it('rejects the repo root itself', () => {
    const violation = findOutputDirViolation(
      makeGuardEnv({ cwd: REPO_ROOT, outputDir: REPO_ROOT })
    );
    expect(violation).toMatch(/protected directory/);
  });

  it('rejects a child of homedir even outside the repo', () => {
    const violation = findOutputDirViolation(
      makeGuardEnv({ cwd: REPO_ROOT, outputDir: path.join(os.homedir(), 'projects', 'sim') })
    );
    expect(violation).toMatch(/inside the protected directory/);
  });

  it('allows a child of cwd (rmSync of a child never touches the cwd itself)', () => {
    const deep = path.join(REPO_ROOT, 'scripts', 'lib');
    const violation = findOutputDirViolation(
      makeGuardEnv({ cwd: deep, outputDir: path.join(deep, 'out') })
    );
    expect(violation).toBeNull();
  });

  it('rejects a parent of the repo root (would delete the repo)', () => {
    const parent = path.dirname(REPO_ROOT);
    const violation = findOutputDirViolation(
      makeGuardEnv({ cwd: REPO_ROOT, outputDir: parent })
    );
    // Точная причина зависит от того, какой защищённый корень задет первым
    // (например, родитель репо лежит внутри homedir) — важен сам отказ.
    expect(violation).toMatch(/protected directory/);
  });

  it('rejects a path outside both zones with a clear reason', () => {
    const violation = findOutputDirViolation(
      makeGuardEnv({ cwd: REPO_ROOT, outputDir: '/opt/sim-out' })
    );
    expect(violation).toMatch(/strictly inside the repository/);
  });
});

describe('assertSafeOutputDir (fs-level checks)', () => {
  it('resolves and allows a fresh directory inside tmp', () => {
    const dir = tmp.dirSync({ unsafeCleanup: true });
    try {
      const target = path.join(dir.name, 'out');
      const resolved = assertSafeOutputDir(target, { repoRoot: REPO_ROOT });
      expect(path.resolve(resolved)).toBe(path.resolve(target));
    } finally {
      cleanupDir(dir.name);
    }
  });

  it('rejects a symlink pointing at a sensitive directory', () => {
    const dir = tmp.dirSync({ unsafeCleanup: true });
    try {
      const link = path.join(dir.name, 'home-link');
      fs.symlinkSync(os.homedir(), link);
      expect(() => assertSafeOutputDir(link, { repoRoot: REPO_ROOT })).toThrow(/symbolic link/);
    } finally {
      cleanupDir(dir.name);
    }
  });

  it('rejects a path through a symlinked parent that leaves the allowed zone', () => {
    const dir = tmp.dirSync({ unsafeCleanup: true });
    try {
      // /tmp/xxx/link → $HOME; /tmp/xxx/link/sim — вне зон после realpath.
      const link = path.join(dir.name, 'link');
      fs.symlinkSync(os.homedir(), link);
      expect(() => assertSafeOutputDir(path.join(link, 'sim'), { repoRoot: REPO_ROOT })).toThrow(
        /protected directory/
      );
      expect(fs.existsSync(path.join(os.homedir(), 'sim'))).toBe(false);
    } finally {
      cleanupDir(dir.name);
    }
  });

  it('rejects an existing non-directory (regular file)', () => {
    const dir = tmp.dirSync({ unsafeCleanup: true });
    try {
      const file = path.join(dir.name, 'not-a-dir');
      fs.writeFileSync(file, 'x');
      expect(() => assertSafeOutputDir(file, { repoRoot: REPO_ROOT })).toThrow(/not a directory/);
    } finally {
      cleanupDir(dir.name);
    }
  });

  it('rejects the filesystem root', () => {
    expect(() => assertSafeOutputDir(path.parse(os.tmpdir()).root, { repoRoot: REPO_ROOT })).toThrow(
      /protected directory/
    );
  });

  it('rejects the repo root and the default repo sim-output parent tricks', () => {
    expect(() => assertSafeOutputDir(REPO_ROOT, { repoRoot: REPO_ROOT })).toThrow(/protected directory/);
  });

  it('allows a directory inside the repo', () => {
    const resolved = assertSafeOutputDir(path.join(REPO_ROOT, 'sim-output-test'), { repoRoot: REPO_ROOT });
    expect(resolved).toBe(path.join(REPO_ROOT, 'sim-output-test'));
    fs.rmSync(path.join(REPO_ROOT, 'sim-output-test'), { recursive: true, force: true });
  });
});
