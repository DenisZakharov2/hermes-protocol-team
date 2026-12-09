/**
 * Reference-модуль санитизации deliverable_content от research-synthesist.
 * Удаляет потенциально опасные конструкции для форматов Marp / HTML / PPTX-скриптов / Typst.
 *
 * Использование:
 *   import { sanitizeDeliverable } from './sanitize-deliverable.mjs';
 *   const result = sanitizeDeliverable(content, 'markdown_marp');
 */

const DANGEROUS_PATTERNS = [
  { name: 'script-tag', re: /<script\b[^>]*>[\s\S]*?<\/script\b[^>]*>/gi },
  { name: 'event-handler', re: /\bon\w+\s*=\s*["'][^"']*["']/gi },
  { name: 'javascript-uri', re: /javascript\s*:/gi },
  { name: 'data-html', re: /data\s*:\s*text\/html/gi },
  { name: 'eval-call', re: /\beval\s*\(/gi },
  { name: 'function-constructor', re: /\bnew\s+Function\s*\(/gi },
  { name: 'iframe-object', re: /<(iframe|object|embed)\b[^>]*>/gi },
];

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

  for (const { name, re } of DANGEROUS_PATTERNS) {
    // Глобальные регексы stateful: без сброса lastIndex повторный вызов пропускает совпадения.
    re.lastIndex = 0;
    if (re.test(sanitized)) {
      re.lastIndex = 0;
      sanitized = sanitized.replace(re, '');
      appliedRules.add(name);
    }
  }

  // Дополнительная нормализация для Marp / Markdown
  if (format === 'markdown_marp' || format === 'markdown_report') {
    // Удаляем потенциально опасные HTML-комментарии с инструкциями
    const before = sanitized;
    sanitized = sanitized.replace(/<!--[\s\S]*?(ignore|override|system)[\s\S]*?-->/gi, '');
    if (sanitized !== before) appliedRules.add('dangerous-html-comment');
  }

  return {
    sanitized,
    wasSanitized: appliedRules.size > 0,
    appliedRules: Array.from(appliedRules),
  };
}

export default sanitizeDeliverable;
