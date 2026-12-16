/**
 * Unit-тесты единого SSRF-гейта `scripts/lib/source-url.mjs` (handoff п.7).
 *
 * Запуск: npx vitest run tests/unit/source-url.test.mjs
 */
import { describe, it, expect } from 'vitest';
import { validateSourceUrl, isValidAllowlistDomain } from '../../scripts/lib/source-url.mjs';

const ALLOWED = new Set(['cbr.ru', 'gov.ru']);
const opts = (label = 'url') => ({ label, allowedHosts: ALLOWED, allowlistPath: 'allowlist.json' });

describe('validateSourceUrl — единый гейт research/legal/regulatory', () => {
  it('разрешённый HTTPS URL и явный :443 проходят', () => {
    expect(validateSourceUrl('https://www.cbr.ru/page', opts()).errors).toEqual([]);
    expect(validateSourceUrl('https://cbr.ru:443/page', opts()).errors).toEqual([]);
  });

  it('нестандартный порт отклоняется во всех путях (раньше — нигде)', () => {
    const { errors } = validateSourceUrl('https://www.cbr.ru:22/page', opts());
    expect(errors.some((e) => e.includes('port must be empty or 443'))).toBe(true);
  });

  it('userinfo отклоняется (раньше — только в research)', () => {
    const { errors } = validateSourceUrl('https://user:pass@cbr.ru/page', opts());
    expect(errors.some((e) => e.includes('must not contain userinfo'))).toBe(true);
  });

  it('http отклоняется', () => {
    const { errors } = validateSourceUrl('http://cbr.ru/page', opts());
    expect(errors.some((e) => e.includes('must use HTTPS'))).toBe(true);
  });

  it('IP-литералы отклоняются, приватные — с forbidden-меткой', () => {
    const pub = validateSourceUrl('https://8.8.8.8/page', opts());
    expect(pub.errors.some((e) => e.includes('must not use IP literal'))).toBe(true);
    expect(pub.blocked).toBe(true);
    const priv = validateSourceUrl('https://127.0.0.1/page', opts());
    expect(priv.errors.some((e) => e.includes('is forbidden'))).toBe(true);
    const mapped = validateSourceUrl('https://[::ffff:127.0.0.1]/page', opts());
    expect(mapped.errors.some((e) => e.includes('is forbidden'))).toBe(true);
    const hexIp = validateSourceUrl('https://0x7f000001/page', opts());
    expect(hexIp.errors.some((e) => e.includes('must not use IP literal'))).toBe(true);
  });

  it('localhost и его поддомены отклоняются', () => {
    expect(validateSourceUrl('https://localhost/page', opts()).errors.some((e) => e.includes('is forbidden'))).toBe(true);
    expect(validateSourceUrl('https://api.localhost/page', opts()).errors.some((e) => e.includes('is forbidden'))).toBe(true);
  });

  it('allow-list: поддомен разрешён, lookalike-домен — нет', () => {
    expect(validateSourceUrl('https://www.cbr.ru/page', opts()).errors).toEqual([]);
    expect(validateSourceUrl('https://evilsbr.ru/page', opts()).errors.some((e) => e.includes('not in allow-list'))).toBe(true);
    expect(validateSourceUrl('https://cbr.ru.evil.example/page', opts()).errors.some((e) => e.includes('not in allow-list'))).toBe(true);
  });

  it('невалидный URL и пустой хост', () => {
    expect(validateSourceUrl('not a url', opts()).errors).toEqual(['url is not a valid URL']);
    expect(validateSourceUrl('https://:443/page', opts()).errors.some((e) => e.includes('empty host') || e.includes('not a valid URL'))).toBe(true);
  });
});

describe('isValidAllowlistDomain', () => {
  it('принимает обычные домены', () => {
    expect(isValidAllowlistDomain('cbr.ru')).toBe(true);
    expect(isValidAllowlistDomain('www.customs.gov.ru')).toBe(true);
  });

  it('отклоняет IP-литералы, localhost, однолабельные и мусор', () => {
    for (const bad of ['127.0.0.1', '8.8.8.8', '::1', 'localhost', 'api.localhost', 'singlelabel', 'not a domain!', '.cbr.ru', 'cbr.ru.', '', 'cbr..ru', '-cbr.ru']) {
      expect(isValidAllowlistDomain(bad), bad).toBe(false);
    }
    expect(isValidAllowlistDomain(42)).toBe(false);
    expect(isValidAllowlistDomain(undefined)).toBe(false);
  });
});
