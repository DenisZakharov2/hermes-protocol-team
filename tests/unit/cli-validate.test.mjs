/**
 * Регрессионные тесты для bin/hermes-validate.mjs CLI.
 *
 * Проверяет:
 * - валидацию без обязательного флага --schema (infer по имени файла)
 * - строгий парсер аргументов (висячий/дублирующийся --schema, неизвестные
 *   флаги и лишние позиционные аргументы — usage error, exit 3)
 * - паритет с scripts/validate-json.mjs: invalid-фикстуры PR #64 про
 *   пробельные model/provider отклоняются обоими валидаторами
 *
 * Запуск: npx vitest run tests/unit/cli-validate.test.mjs
 */
import { describe, it, expect } from 'vitest';
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const REPO_ROOT = path.resolve(import.meta.dirname, '../..');
const CLI = path.join(REPO_ROOT, 'bin/hermes-validate.mjs');

function runCLI(args) {
  try {
    const stdout = execFileSync('node', [CLI, ...args], {
      cwd: REPO_ROOT,
      encoding: 'utf8',
      stdio: ['ignore', 'pipe', 'pipe'],
    });
    return { exitCode: 0, stdout, stderr: '' };
  } catch (err) {
    return { exitCode: err.status ?? -1, stdout: err.stdout ?? '', stderr: err.stderr ?? '' };
  }
}

describe('bin/hermes-validate CLI', () => {
  it('validates a valid example without --schema flag', () => {
    const { exitCode, stdout } = runCLI(['examples/execution_plan.example.json']);
    expect(exitCode).toBe(0);
    expect(stdout).toContain('Valid: execution_plan');
  });

  it('validates a valid example with --schema flag', () => {
    const { exitCode, stdout } = runCLI(['examples/execution_plan.example.json', '--schema', 'execution_plan']);
    expect(exitCode).toBe(0);
    expect(stdout).toContain('Valid: execution_plan');
  });

  // Свежесть legal_contour: репозиторные примеры — warning (иначе validate
  // краснеет через 14 дней после даты примера, handoff п.3), внешние файлы — ошибка.
  it('stale legal_contour in repo examples/ is a warning, not an error', () => {
    const probePath = path.join(REPO_ROOT, 'examples', `zz-freshness-probe-${process.pid}.json`);
    try {
      const data = JSON.parse(fs.readFileSync(path.join(REPO_ROOT, 'examples/execution_plan.example.json'), 'utf8'));
      data.legal_contour.as_of_date = new Date(Date.now() - 30 * 86400000).toISOString().slice(0, 10);
      fs.writeFileSync(probePath, JSON.stringify(data));
      const { exitCode, stdout } = runCLI([path.relative(REPO_ROOT, probePath), '--schema', 'execution_plan', '--json']);
      expect(exitCode).toBe(0);
      const result = JSON.parse(stdout);
      expect(result.ok).toBe(true);
      expect(result.warnings.some((w) => w.includes('older than 14 days'))).toBe(true);
    } finally {
      fs.rmSync(probePath, { force: true });
    }
  });

  it('stale legal_contour in an external file is an error', () => {
    // Случайный каталог в tmp (mkdtempSync), а не предсказуемое имя файла:
    // то же правило js/insecure-temporary-file, что чинили в writeAtomic.
    const probeDir = fs.mkdtempSync(path.join(os.tmpdir(), 'hermes-stale-probe-'));
    const probePath = path.join(probeDir, 'plan.json');
    try {
      const data = JSON.parse(fs.readFileSync(path.join(REPO_ROOT, 'examples/execution_plan.example.json'), 'utf8'));
      data.legal_contour.as_of_date = new Date(Date.now() - 30 * 86400000).toISOString().slice(0, 10);
      fs.writeFileSync(probePath, JSON.stringify(data));
      const { exitCode, stderr } = runCLI([probePath, '--schema', 'execution_plan']);
      expect(exitCode).not.toBe(0);
      expect(stderr).toContain('older than 14 days');
    } finally {
      fs.rmSync(probeDir, { recursive: true, force: true });
    }
  });

  it('rejects non-standard port in research source URL (unified SSRF gate)', () => {
    const probeDir = fs.mkdtempSync(path.join(os.tmpdir(), 'hermes-port-probe-'));
    const probePath = path.join(probeDir, 'research_output.json');
    try {
      const data = JSON.parse(fs.readFileSync(path.join(REPO_ROOT, 'examples/research_output.example.json'), 'utf8'));
      data.sources[0].url = 'https://www.cbr.ru:22/news';
      fs.writeFileSync(probePath, JSON.stringify(data));
      const { exitCode, stderr } = runCLI([probePath, '--schema', 'research_output']);
      expect(exitCode).not.toBe(0);
      expect(stderr).toContain('port must be empty or 443');
    } finally {
      fs.rmSync(probeDir, { recursive: true, force: true });
    }
  });

  it('validates signed_artifact example without --schema flag', () => {
    const { exitCode, stdout } = runCLI(['examples/signed_artifact.example.json']);
    expect(exitCode).toBe(0);
    expect(stdout).toContain('Valid: signed_artifact');
  });

  it('rejects invalid fixture without --schema flag', () => {
    const { exitCode } = runCLI(['tests/fixtures/invalid/research-output-duplicate-source-id.json']);
    expect(exitCode).not.toBe(0);
  });

  it('rejects dangling --schema instead of silently inferring', () => {
    const { exitCode, stderr } = runCLI(['examples/execution_plan.example.json', '--schema']);
    expect(exitCode).toBe(3);
    expect(stderr).toContain('--schema requires a value');
  });

  it('rejects duplicate --schema', () => {
    const { exitCode, stderr } = runCLI([
      'examples/execution_plan.example.json', '--schema', 'execution_plan', '--schema', 'flight_log',
    ]);
    expect(exitCode).toBe(3);
    expect(stderr).toContain('duplicate --schema');
  });

  it('rejects unknown flags and extra positionals', () => {
    expect(runCLI(['examples/execution_plan.example.json', '--bogus']).exitCode).toBe(3);
    expect(runCLI(['examples/execution_plan.example.json', 'extra.json']).exitCode).toBe(3);
  });

  it('prints an error for an unknown schema in non-JSON mode', () => {
    const { exitCode, stderr } = runCLI(['examples/execution_plan.example.json', '--schema', 'nope_schema']);
    expect(exitCode).toBe(3);
    expect(stderr).toContain('Unknown schema: nope_schema');
  });

  // Паритет с validate-json.mjs по PR #64 blank-фикстурам (code-review F2/H1).
  it.each([
    ['tests/fixtures/invalid/plan-model-blank.json', 'execution_plan', 'model must be non-empty'],
    ['tests/fixtures/invalid/agent-manifest-provider-blank.json', 'agent_manifest', 'provider must be non-empty'],
    ['tests/fixtures/invalid/execution-metrics-provider-blank.json', 'execution_metrics', 'provider must be non-empty'],
  ])('rejects blank routing fixture %s', (fixture, schema, pattern) => {
    const { exitCode, stderr } = runCLI([fixture, '--schema', schema]);
    expect(exitCode).toBe(2);
    expect(stderr).toContain(pattern);
  });
});
