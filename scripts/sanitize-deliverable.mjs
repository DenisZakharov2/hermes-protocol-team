/**
 * Reference-модуль санитизации deliverable_content от research-synthesist.
 * Удаляет потенциально опасные конструкции для форматов Marp / HTML / PPTX-скриптов / Typst.
 *
 * Использование:
 *   import { sanitizeDeliverable } from './sanitize-deliverable.mjs';
 *   const result = sanitizeDeliverable(content, 'markdown_marp');
 *
 * Это regex-based defense-in-depth, а не полноценный HTML-парсер: паттерны
 * применяются до неподвижной точки (fixpoint), чтобы вложенные конструкции
 * вида <scr<script>ipt> не пересобирались в опасную разметку после одного
 * прохода. Рантайму всё равно следует рендерить результат через настоящий
 * санитайзер (sanitize-html / rehype-sanitize) с allow-list.
 */

const DANGEROUS_PATTERNS = [
  { name: 'script-tag', re: /<script\b[^>]*>[\s\S]*?<\/script\b[^>]*>/gi },
  // Незакрытый <script ...> без энд-тега: всё от открывающего тега до конца — payload.
  { name: 'script-unclosed', re: /<script\b[^>]*>[\s\S]*$/gi },
  // Кавычечные и некавычечные обработчики: onerror=alert(1), onload=alert(1)
  { name: 'event-handler', re: /\bon\w+\s*=\s*(?:"[^"]*"|'[^']*'|[^\s"'`>]+)/gi },
  { name: 'javascript-uri', re: /javascript\s*:/gi },
  // Обфускация control-символами/пробелами внутри схемы: java\tscript:, j a v a...
  { name: 'javascript-uri-obfuscated', re: /j[\s\x00-\x20]*a[\s\x00-\x20]*v[\s\x00-\x20]*a[\s\x00-\x20]*s[\s\x00-\x20]*c[\s\x00-\x20]*r[\s\x00-\x20]*i[\s\x00-\x20]*p[\s\x00-\x20]*t\s*:/gi },
  { name: 'data-html', re: /data\s*:\s*text\/html/gi },
  { name: 'eval-call', re: /\beval\s*\(/gi },
  { name: 'function-constructor', re: /\bnew\s+Function\s*\(/gi },
  { name: 'iframe-object', re: /<(iframe|object|embed)\b[^>]*>/gi },
];

const MAX_FIXPOINT_ITERATIONS = 5;

/**
 * Декодирует числовые character references (&#106; / &#x6a;), но только те,
 * что дают ASCII-букву: так &#106;avascript: превращается в javascript:
 * и ловится паттерном выше, а легитимные сущности (&#169; и т.п.) не трогаем.
 */
function decodeNumericLetterEntities(text) {
  return text.replace(/&#(x[0-9a-f]+|\d+);?/gi, (match, code) => {
    const cp = code[0].toLowerCase() === 'x' ? parseInt(code.slice(1), 16) : parseInt(code, 10);
    if (Number.isInteger(cp) && ((cp >= 65 && cp <= 90) || (cp >= 97 && cp <= 122))) {
      return String.fromCharCode(cp);
    }
    return match;
  });
}

/**
 * @param {string} content
 * @param {string} [format]
 * @returns {{ sanitized: string, wasSanitized: boolean, appliedRules: string[] }}
 */
export function sanitizeDeliverable(content, format = 'unknown') {
  if (content == null) {
    return { sanitized: '', wasSanitized: true, appliedRules: ['null-input'] };
  }

  let sanitized = String(content);
  const appliedRules = new Set();

  const decoded = decodeNumericLetterEntities(sanitized);
  if (decoded !== sanitized) {
    sanitized = decoded;
    appliedRules.add('entity-decoded');
  }

  // Fixpoint: один проход может пересобрать опасную конструкцию из остатков
  // (<scr<script>ipt> -> <script>), поэтому повторяем, пока текст меняется.
  for (let iteration = 0; iteration < MAX_FIXPOINT_ITERATIONS; iteration += 1) {
    const before = sanitized;
    for (const { name, re } of DANGEROUS_PATTERNS) {
      // Глобальные регексы stateful: без сброса lastIndex повторный вызов пропускает совпадения.
      re.lastIndex = 0;
      if (re.test(sanitized)) {
        re.lastIndex = 0;
        sanitized = sanitized.replace(re, '');
        appliedRules.add(name);
      }
    }
    if (sanitized === before) break;
  }

  // Опасные HTML-комментарии с инструкциями вырезаем во всех форматах:
  // в HTML-деке они столь же являются prompt injection, как и в Marp.
  const beforeComments = sanitized;
  sanitized = sanitized.replace(/<!--[\s\S]*?(ignore|override|system)[\s\S]*?-->/gi, '');
  if (sanitized !== beforeComments) appliedRules.add('dangerous-html-comment');

  return {
    sanitized,
    wasSanitized: appliedRules.size > 0,
    appliedRules: Array.from(appliedRules),
  };
}

export default sanitizeDeliverable;
