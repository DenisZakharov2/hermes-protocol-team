/**
 * Единый SSRF-гейт для источников (handoff 2026-12-15, п.7).
 *
 * Раньше проверки жили в трёх местах каждого валидатора и расходились:
 * research-путь проверял userinfo и IP-литералы, legal/regulatory — нет,
 * а порт не проверялся нигде (`https://www.cbr.ru:22/` проходил везде).
 * Теперь все пути (research sources, legal compliance_audit, regulatory
 * checklist) идут через validateSourceUrl — в обоих валидаторах
 * (scripts/validate-json.mjs и bin/hermes-validate.mjs импортируют отсюда).
 *
 * Правила: только HTTPS; без userinfo (user:pass@ маскирует хост);
 * порт пуст или 443; хост не IP-литерал (любой, включая hex/octal после
 * WHATWG-нормализации new URL() и IPv4-mapped IPv6); не localhost;
 * хост в allow-list (точное совпадение домена или его поддомен).
 *
 * IP-диапазоны (private/loopback/link-local) дополнительно помечаются
 * forbidden — для research-пути сохранён исторический текст ошибки.
 */
import net from 'node:net';

export function hostWithoutBrackets(hostname) {
  return hostname.replace(/^\[|\]$/g, '').toLowerCase();
}

export function isForbiddenIpv4(ip) {
  const parts = ip.split('.').map((part) => Number(part));
  if (parts.length !== 4 || parts.some((part) => !Number.isInteger(part) || part < 0 || part > 255)) {
    return false;
  }
  const [a, b] = parts;
  return (
    a === 0 || // 0.0.0.0/8 (включая 0.0.0.0)
    a === 10 || // 10.0.0.0/8
    a === 127 || // 127.0.0.0/8
    (a === 100 && b >= 64 && b <= 127) || // 100.64.0.0/10 (CGNAT)
    (a === 169 && b === 254) || // 169.254.0.0/16
    (a === 172 && b >= 16 && b <= 31) || // 172.16.0.0/12
    (a === 192 && b === 168) // 192.168.0.0/16
  );
}

export function ipv4FromMappedIpv6(ip) {
  const lower = ip.toLowerCase();
  if (!lower.startsWith('::ffff:')) return null;

  const tail = lower.slice('::ffff:'.length);
  if (net.isIP(tail) === 4) return tail;

  const match = /^([0-9a-f]{1,4}):([0-9a-f]{1,4})$/.exec(tail);
  if (!match) return null;

  const high = parseInt(match[1], 16);
  const low = parseInt(match[2], 16);
  return [high >> 8, high & 0xff, low >> 8, low & 0xff].join('.');
}

export function isForbiddenIpv6(ip) {
  const lower = ip.toLowerCase();
  if (lower === '::' || lower === '::1') return true;

  // IPv4-mapped IPv6 (::ffff:a.b.c.d / ::ffff:xxxx:xxxx) — проверяем вложенный IPv4.
  const mapped = ipv4FromMappedIpv6(lower);
  if (mapped) return isForbiddenIpv4(mapped);

  const first = lower.split(':')[0];
  const firstHextet = first === '' ? 0 : parseInt(first, 16);
  if (!Number.isInteger(firstHextet)) return false;

  // fc00::/7 (unique local) и fe80::/10 (link-local).
  return (firstHextet >= 0xfc00 && firstHextet <= 0xfdff) ||
    (firstHextet >= 0xfe80 && firstHextet <= 0xfebf);
}

/**
 * Домен для allow-list: hostname из непустых label'ов (минимум два — иначе
 * это не публичный домен), без IP-литералов и localhost. Раньше загрузчики
 * allow-list принимали `127.0.0.1` и `localhost` как «домены» — то есть
 * конфиг мог легализовать SSRF-цели.
 */
export function isValidAllowlistDomain(domain) {
  if (typeof domain !== 'string' || domain.length === 0 || domain.length > 253) return false;
  if (domain.startsWith('.') || domain.endsWith('.')) return false;
  if (!/^[a-z0-9.-]+$/i.test(domain)) return false;
  const labels = domain.toLowerCase().split('.');
  if (labels.length < 2) return false;
  if (!labels.every((label) => /^[a-z0-9]([a-z0-9-]*[a-z0-9])?$/.test(label))) return false;
  if (net.isIP(domain) !== 0) return false;
  const lower = domain.toLowerCase();
  if (lower === 'localhost' || lower.endsWith('.localhost')) return false;
  return true;
}

export function isAllowedSourceHost(host, allowedHosts) {
  return [...allowedHosts].some(
    (allowed) => host === allowed || host.endsWith(`.${allowed}`)
  );
}

/**
 * @param {string} rawUrl
 * @param {{label: string, allowedHosts: Iterable<string>, allowlistPath?: string}} opts
 *   label — префикс сообщений вида `sources[0].url` / `compliance_audit[1].source_url`
 * @returns {{errors: string[], parsed: URL|undefined, host: string, blocked: boolean}}
 *   blocked=true — дальнейшие проверки хоста бессмысленны (parse fail, пустой
 *   хост, IP-литерал, localhost): вызывающий research-путь в этом случае
 *   пропускает свои эвристики (как раньше).
 */
export function validateSourceUrl(rawUrl, { label, allowedHosts, allowlistPath = '' } = {}) {
  const errors = [];
  let parsed;
  try {
    parsed = new URL(rawUrl);
  } catch {
    return { errors: [`${label} is not a valid URL`], parsed: undefined, host: '', blocked: true };
  }

  if (parsed.protocol !== 'https:') {
    errors.push(`${label} must use HTTPS`);
  }
  if (parsed.username || parsed.password) {
    errors.push(`${label} must not contain userinfo (user:pass@)`);
  }
  if (parsed.port !== '' && parsed.port !== '443') {
    errors.push(`${label} port must be empty or 443 (got ${parsed.port})`);
  }

  const host = hostWithoutBrackets(parsed.hostname).replace(/\.$/, '');
  if (host.length === 0) {
    errors.push(`${label} has an empty host`);
    return { errors, parsed, host, blocked: true };
  }

  const ipVersion = net.isIP(host);
  if (ipVersion !== 0) {
    errors.push(`${label} must not use IP literal as host`);
    const forbidden = ipVersion === 4 ? isForbiddenIpv4(host) : isForbiddenIpv6(host);
    if (forbidden) {
      errors.push(`${label} host "${host}" is forbidden (localhost/link-local/private IP)`);
    }
    return { errors, parsed, host, blocked: true };
  }

  if (host === 'localhost' || host.endsWith('.localhost')) {
    errors.push(`${label} host "${host}" is forbidden (localhost/link-local/private IP)`);
    return { errors, parsed, host, blocked: true };
  }

  if (!isAllowedSourceHost(host, allowedHosts)) {
    errors.push(`${label} host "${host}" not in allow-list (${allowlistPath})`);
  }

  return { errors, parsed, host, blocked: false };
}
