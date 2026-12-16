/**
 * Интеграционный тест `simulate-pipeline` — прогон полного 11-этапного
 * MandatoryPipeline с mock-воркерами.
 *
 * Запуск: npx vitest run tests/unit/simulate-pipeline.test.mjs
 */
import { describe, it, expect } from 'vitest';
import { execSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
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

      // flight_log entries обязаны нести обязательные по схеме поля
      const flightLog = JSON.parse(fs.readFileSync(path.join(stageArtifacts, 'flight_log.json'), 'utf8'));
      expect(flightLog.entries.length).toBeGreaterThan(0);
      for (const entry of flightLog.entries) {
        expect(typeof entry.duration_ms).toBe('number');
        expect(typeof entry.tokens_used).toBe('number');
        expect(typeof entry.model).toBe('string');
        expect(entry.model.trim().length).toBeGreaterThan(0);
      }

      // execution_metrics.json пишется как контрактный артефакт
      expect(files).toContain('execution_metrics.json');
      const metrics = JSON.parse(fs.readFileSync(path.join(stageArtifacts, 'execution_metrics.json'), 'utf8'));
      expect(metrics.stage_metrics).toHaveLength(11);
    } finally {
      cleanupDir(dir.name);
    }
  });

  it('rejects a traversal project_id before touching the output dir', () => {
    const dir = tmp.dirSync({ unsafeCleanup: true });
    try {
      const request = JSON.parse(fs.readFileSync(REQUEST, 'utf8'));
      request.project_id = '../../evil';
      const badRequestPath = path.join(dir.name, 'bad_request.json');
      fs.writeFileSync(badRequestPath, JSON.stringify(request));

      expect(() =>
        execSync(
          `node "${CLI}" "${badRequestPath}" --output-dir "${path.join(dir.name, 'out')}" --mock-workers --json`,
          { encoding: 'utf8', stdio: 'pipe' }
        )
      ).toThrow(/invalid project_id/);
      expect(fs.existsSync(path.join(dir.name, 'evil'))).toBe(false);
    } finally {
      cleanupDir(dir.name);
    }
  });

  it('rejects a child of the home directory as --output-dir without deleting anything', () => {
    const dir = tmp.dirSync({ unsafeCleanup: true });
    const homeChild = path.join(os.homedir(), `hermes-sim-guard-test-${process.pid}`);
    try {
      expect(() =>
        execSync(
          `node "${CLI}" "${REQUEST}" --output-dir "${homeChild}" --mock-workers --json`,
          { encoding: 'utf8', stdio: 'pipe' }
        )
      ).toThrow(/refusing to use/);
      expect(fs.existsSync(homeChild)).toBe(false);
    } finally {
      cleanupDir(dir.name);
    }
  });

  it('rejects a symlink as --output-dir', () => {
    const dir = tmp.dirSync({ unsafeCleanup: true });
    try {
      const link = path.join(dir.name, 'out-link');
      fs.symlinkSync(path.join(dir.name, 'real-out'), link);

      expect(() =>
        execSync(
          `node "${CLI}" "${REQUEST}" --output-dir "${link}" --mock-workers --json`,
          { encoding: 'utf8', stdio: 'pipe' }
        )
      ).toThrow(/symbolic link/);
      expect(fs.existsSync(path.join(dir.name, 'real-out'))).toBe(false);
    } finally {
      cleanupDir(dir.name);
    }
  });

  it('rejects an existing non-directory as --output-dir', () => {
    const dir = tmp.dirSync({ unsafeCleanup: true });
    try {
      const file = path.join(dir.name, 'not-a-dir');
      fs.writeFileSync(file, 'x');

      expect(() =>
        execSync(
          `node "${CLI}" "${REQUEST}" --output-dir "${file}" --mock-workers --json`,
          { encoding: 'utf8', stdio: 'pipe' }
        )
      ).toThrow(/not a directory/);
      expect(fs.readFileSync(file, 'utf8')).toBe('x');
    } finally {
      cleanupDir(dir.name);
    }
  });

  it('rejects the repo root as --output-dir', () => {
    expect(() =>
      execSync(
        `node "${CLI}" "${REQUEST}" --output-dir "${REPO_ROOT}" --mock-workers --json`,
        { encoding: 'utf8', stdio: 'pipe' }
      )
    ).toThrow(/refusing to use/);
  });

  it('custom project_id runs the full mock pipeline (handoff п.7)', () => {
    const dir = tmp.dirSync({ unsafeCleanup: true });
    try {
      const request = JSON.parse(fs.readFileSync(REQUEST, 'utf8'));
      request.project_id = 'MYPROJECT_1';
      const customRequestPath = path.join(dir.name, 'custom_request.json');
      fs.writeFileSync(customRequestPath, JSON.stringify(request));

      const output = execSync(
        `node "${CLI}" "${customRequestPath}" --output-dir "${path.join(dir.name, 'out')}" --mock-workers --json`,
        { encoding: 'utf8', stdio: 'pipe' }
      );
      const result = JSON.parse(output.trim().split('\n').pop());
      expect(result.ok).toBe(true);
      expect(result.metrics.stages_completed).toBe(11);
      expect(fs.existsSync(path.join(dir.name, 'out', 'cases', 'MYPROJECT_1', 'artifacts', 'execution_plan.json'))).toBe(true);
    } finally {
      cleanupDir(dir.name);
    }
  });

  it('flight_log sanitized_user_prompt is detector-normalized, not raw', () => {
    const dir = tmp.dirSync({ unsafeCleanup: true });
    try {
      const request = JSON.parse(fs.readFileSync(REQUEST, 'utf8'));
      request.user_prompt = 'Hello\u200bWorld\n\nTest';
      const customRequestPath = path.join(dir.name, 'dirty_request.json');
      fs.writeFileSync(customRequestPath, JSON.stringify(request));

      execSync(
        `node "${CLI}" "${customRequestPath}" --output-dir "${path.join(dir.name, 'out')}" --mock-workers --json`,
        { encoding: 'utf8', stdio: 'pipe' }
      );
      const flightLog = JSON.parse(
        fs.readFileSync(path.join(dir.name, 'out', 'cases', request.project_id, 'artifacts', 'flight_log.json'), 'utf8')
      );
      expect(flightLog.sanitized_user_prompt).toBe('HelloWorld Test');
    } finally {
      cleanupDir(dir.name);
    }
  });

  it('still accepts a directory inside the system tmp (happy path for tests)', () => {
    const dir = tmp.dirSync({ unsafeCleanup: true });
    try {
      const output = execSync(
        `node "${CLI}" "${REQUEST}" --output-dir "${path.join(dir.name, 'nested', 'out')}" --mock-workers --json`,
        { encoding: 'utf8', stdio: 'pipe' }
      );
      const jsonLine = output.trim().split('\n').pop();
      expect(JSON.parse(jsonLine).ok).toBe(true);
    } finally {
      cleanupDir(dir.name);
    }
  });
});
