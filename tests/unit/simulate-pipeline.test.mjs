/**
 * Интеграционный тест `simulate-pipeline` — прогон полного 11-этапного
 * MandatoryPipeline с mock-воркерами.
 *
 * Запуск: npx vitest run tests/unit/simulate-pipeline.test.mjs
 */
import { describe, it, expect } from 'vitest';
import { execSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import tmp from 'tmp-promise';

const REPO_ROOT = path.resolve(import.meta.dirname, '../..');
const CLI = path.join(REPO_ROOT, 'scripts/simulate-pipeline.mjs');
const REQUEST = path.join(REPO_ROOT, 'examples/execution_request.example.json');

function cleanupDir(dirPath) {
  try {
    fs.rmSync(dirPath, { recursive: true, force: true });
  } catch {
    // ignore
  }
}

describe('simulate-pipeline integration', () => {
  it('runs the full 11-stage pipeline with mock workers and exits 0', () => {
    const dir = tmp.dirSync({ unsafeCleanup: true });
    try {
      const output = execSync(
        `node "${CLI}" "${REQUEST}" --output-dir "${dir.name}" --mock-workers --json`,
        { encoding: 'utf8', stdio: 'pipe' }
      );

      // Вывод содержит текстовые логи + финальную JSON-строку — берём последнюю строку
      const jsonLine = output.trim().split('\n').pop();
      const result = JSON.parse(jsonLine);

      expect(result.ok).toBe(true);
      expect(result.exitCode).toBe(0);
      expect(result.metrics.stages_completed).toBe(11);
      expect(result.metrics.first_time_right_rate).toBe(1);
      expect(result.metrics.self_healing_cycles_total).toBe(0);
      expect(result.flightLog).toContain('flight_log.json');
    } finally {
      cleanupDir(dir.name);
    }
  });

  it('creates flight_log.json and orchestration artifacts in output dir', () => {
    const dir = tmp.dirSync({ unsafeCleanup: true });
    try {
      execSync(
        `node "${CLI}" "${REQUEST}" --output-dir "${dir.name}" --mock-workers --json`,
        { encoding: 'utf8', stdio: 'pipe' }
      );

      const artifactsDir = path.join(dir.name, 'cases');
      const projectDirs = fs.readdirSync(artifactsDir);
      expect(projectDirs.length).toBeGreaterThan(0);

      const stageArtifacts = path.join(artifactsDir, projectDirs[0], 'artifacts');
      const files = fs.readdirSync(stageArtifacts);
      expect(files).toContain('flight_log.json');
      expect(files.some((f) => f.endsWith('.json'))).toBe(true);
    } finally {
      cleanupDir(dir.name);
    }
  });
});
