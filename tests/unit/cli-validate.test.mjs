/**
 * Регрессионные тесты для bin/hermes-validate.mjs CLI.
 *
 * Проверяет, что валидатор принимает путь к примеру без обязательного флага --schema
 * (как Documented в TECHNICAL_README), и не портит поведение с --schema.
 *
 * Запуск: npx vitest run tests/unit/cli-validate.test.mjs
 */
import { describe, it, expect } from 'vitest';
import { execSync } from 'node:child_process';
import path from 'node:path';

const REPO_ROOT = path.resolve(import.meta.dirname, '../..');
const CLI = path.join(REPO_ROOT, 'bin/hermes-validate.mjs');

function runCLI(args) {
  return execSync(`node "${CLI}" ${args.join(' ')}`, {
    cwd: REPO_ROOT,
    encoding: 'utf8',
  });
}

describe('bin/hermes-validate CLI', () => {
  it('validates a valid example without --schema flag', () => {
    const stdout = runCLI(['examples/execution_plan.example.json']);
    expect(stdout).toContain('Valid: execution_plan');
  });

  it('validates a valid example with --schema flag', () => {
    const stdout = runCLI(['examples/execution_plan.example.json', '--schema', 'execution_plan']);
    expect(stdout).toContain('Valid: execution_plan');
  });

  it('validates signed_artifact example without --schema flag', () => {
    const stdout = runCLI(['examples/signed_artifact.example.json']);
    expect(stdout).toContain('Valid: signed_artifact');
  });

  it('rejects invalid fixture without --schema flag', () => {
    expect(() =>
      runCLI(['tests/fixtures/invalid/research-output-duplicate-source-id.json'])
    ).toThrow();
  });
});
