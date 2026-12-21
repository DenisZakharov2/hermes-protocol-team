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
 * прохода. Перед паттернами сущности декодируются до неподвижной точки
 * (числовые печатного ASCII и значимые именованные — `javascript&#58;`
 * и `java&Tab;script:` не проходят), комментарии с инструкциями режет
 * линейный indexOf-сканер (без ReDoS-регэкспа), а после всех стадий —
 * финальный assert-скан с fail-closed откатом (strip тегов, затем пустой
 * результат), если опасный паттерн всё же остался. Рантайму всё равно
 * следует рендерить результат через настоящий санитайзер (sanitize-html /
 * rehype-sanitize) с allow-list.
 */

const DANGEROUS_PATTERNS = [
  { name: 'script-tag', re: /<script\b[^>]*>[\s\S]*?<\/script\b[^>]*>/gi },
  // Незакрытый <script ...> без энд-тега: всё от открывающего тега до конца — payload.
  { name: 'script-unclosed', re: /<script\b[^>]*>[\s\S]*$/gi },
  // Кавычечные (в т.ч. backtick — раньше обход), и некавычечные обработчики:
  // onerror=alert(1), onload=`alert(1)`
  { name: 'event-handler', re: /\bon\w+\s*=\s*(?:"[^"]*"|'[^']*'|`[^`]*`|[^\s"'`>]+)/gi },
  { name: 'javascript-uri', re: /javascript\s*:/gi },
  // Обфускация control-символами/пробелами внутри схемы: java\tscript:, j a v a...
  { name: 'javascript-uri-obfuscated', re: /j[\s\x00-\x20]*a[\s\x00-\x20]*v[\s\x00-\x20]*a[\s\x00-\x20]*s[\s\x00-\x20]*c[\s\x00-\x20]*r[\s\x00-\x20]*i[\s\x00-\x20]*p[\s\x00-\x20]*t\s*:/gi },
  { name: 'vbscript-uri', re: /vbscript\s*:/gi },
  { name: 'data-html', re: /data\s*:\s*(?:text\/html|text\/javascript|application\/javascript|image\/svg\+xml)/gi },
  { name: 'eval-call', re: /\beval\s*\(/gi },
  { name: 'function-constructor', re: /\bnew\s+Function\s*\(/gi },
  { name: 'iframe-object', re: /<(iframe|object|embed|base)\b[^>]*>/gi },
  { name: 'meta-refresh', re: /<meta\b[^>]*http-equiv\s*=\s*(?:"refresh"|'refresh'|refresh)[^>]*>/gi },
  { name: 'style-tag', re: /<style\b[^>]*>[\s\S]*?<\/style\b[^>]*>/gi },
];

const MAX_FIXPOINT_ITERATIONS = 25;
const MAX_DECODE_ROUNDS = 10;

// Именованные сущности, значимые для обхода: &colon; &sol; &Tab; и т.п.
// Раньше декодировались только числовые сущности букв — `javascript&#58;`
// (colon) и `java&Tab;script:` проходили мимо паттернов.
const NAMED_ENTITIES = {
  tab: '\t', newline: '\n', colon: ':', sol: '/', amp: '&', apos: "'",
  quot: '"', lt: '<', gt: '>', equals: '=', semi: ';', excl: '!', quest: '?',
  lpar: '(', rpar: ')', num: '#', dollar: '$', percnt: '%', comma: ',',
};

/**
 * Декодирует сущности, значимые для детектирования опасных конструкций:
 * числовые — только печатный ASCII (в т.ч. ':' и табуляция; легитимные
 * &#169; и т.п. не трогаем), именованные — по таблице выше. Цикл до
 * неподвижной точки: вложенное кодирование &#38;#58; раскрывается полностью.
 */
function decodeEntities(text) {
  let current = text;
  for (let round = 0; round < MAX_DECODE_ROUNDS; round += 1) {
    const next = current.replace(/&(#(?:[xX][0-9a-fA-F]+|\d+)|[A-Za-z][A-Za-z0-9]+);?/g, (match, body) => {
      if (body.startsWith('#')) {
        const cp = body[1].toLowerCase() === 'x' ? parseInt(body.slice(2), 16) : parseInt(body.slice(1), 10);
        if (Number.isInteger(cp) && (cp === 9 || cp === 10 || cp === 13 || (cp >= 32 && cp <= 126))) {
          return String.fromCharCode(cp);
        }
        return match;
      }
      const named = NAMED_ENTITIES[body] ?? NAMED_ENTITIES[body.toLowerCase()];
      return named ?? match;
    });
    if (next === current) break;
    current = next;
  }
  return current;
}

function applyFixpoint(text, appliedRules) {
  let sanitized = text;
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
  return sanitized;
}

function stillDangerous(text) {
  return DANGEROUS_PATTERNS.some(({ re }) => {
    re.lastIndex = 0;
    const found = re.test(text);
    re.lastIndex = 0;
    return found;
  });
}

// Ручной сканер комментариев вместо регекса <!--[\s\S]*?(ignore|...)...-->,
// который на 75 КБ комментарии с «ignore» давал >20 с (ReDoS, handoff п.7).
// Поиск через indexOf — линейно; содержимое комментария — простым
// alternation литералов без вложенных квантификаторов.
const DANGEROUS_COMMENT_RE = /(ignore|override|system|проигнорируй|игнорируй|игнорируйте|забудь|переопредели)/i;

function removeDangerousComments(text, appliedRules) {
  let out = '';
  let i = 0;
  while (i < text.length) {
    const start = text.indexOf('<!--', i);
    if (start === -1) {
      out += text.slice(i);
      break;
    }
    const end = text.indexOf('-->', start + 4);
    if (end === -1) {
      // Незакрытый комментарий с injection-ключевыми словами не должен просачиваться в выход
      const unclosed = text.slice(start + 4);
      if (DANGEROUS_COMMENT_RE.test(unclosed)) {
        appliedRules.add('dangerous-html-comment');
        out += text.slice(i, start);
      } else {
        out += text.slice(i);
      }
      break;
    }
    const comment = text.slice(start + 4, end);
    if (DANGEROUS_COMMENT_RE.test(comment)) {
      appliedRules.add('dangerous-html-comment');
      out += text.slice(i, start);
    } else {
      out += text.slice(i, end + 3);
    }
    i = end + 3;
  }
  return out;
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

  const appliedRules = new Set();

  let sanitized = String(content);
  const decoded = decodeEntities(sanitized);
  if (decoded !== sanitized) {
    sanitized = decoded;
    appliedRules.add('entity-decoded');
  }

  // Fixpoint: один проход может пересобрать опасную конструкцию из остатков
  // (<scr<script>ipt> -> <script>), поэтому повторяем, пока текст меняется.
  // Лимит поднят с 5 до 25: вложенность 10 раньше пересобиралась обратно
  // после последнего прохода (handoff п.7).
  sanitized = applyFixpoint(sanitized, appliedRules);

  // Опасные HTML-комментарии с инструкциями вырезаем во всех форматах:
  // в HTML-деке они столь же являются prompt injection, как и в Marp.
  sanitized = removeDangerousComments(sanitized, appliedRules);

  // Финальный assert-скан: удаление комментариев и остатков после fixpoint
  // могло пересобрать опасную конструкцию (на стыке удалённого фрагмента).
  // Fail-closed стадии: strip тегов + повторный fixpoint; если и после
  // этого что-то осталось (патологическая вложенность) — пустой результат.
  if (stillDangerous(sanitized)) {
    appliedRules.add('assert-failed-strip-tags');
    // Цикл до неподвижной точки: одноразовое удаление тега может пересобрать
    // новый тег на стыке остатков (`<scr<b>ipt>`); повтор — пока текст меняется.
    let previous;
    do {
      previous = sanitized;
      sanitized = sanitized.replace(/<[^>]*>/g, '');
    } while (sanitized !== previous);
    sanitized = applyFixpoint(sanitized, appliedRules);
    sanitized = removeDangerousComments(sanitized, appliedRules);
  }
  if (stillDangerous(sanitized)) {
    appliedRules.add('assert-failed-blanked');
    sanitized = '';
  }

  return {
    sanitized,
    wasSanitized: appliedRules.size > 0,
    appliedRules: Array.from(appliedRules),
  };
}

export default sanitizeDeliverable;
