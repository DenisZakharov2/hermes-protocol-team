/**
 * Reference-модуль детекции инъекций и нормализации пользовательского ввода
 * `user_prompt` (результат обычно пишется оркестратором в поле
 * `sanitized_user_prompt` артефакта — это имя поля схемы, а не этого модуля).
 *
 * review-hermes.md M2 (высокий приоритет): сейчас нормализация декларирована только в
 * скилле оркестратора, без reference-реализации. Каждый runtime реализует по-своему (или не
 * реализует). Этот модуль — единый, проверяемый эталон нормализации и детекции.
 *
 * M4 (review v5.5.0): модуль — детектор, а не удалятор и не «санитизатор» в смысле
 * удаления payload. Найденный injection-текст НЕ вырезается: потребитель обязан
 * проверить `injectionDetected`/`appliedRules` и рассмотреть запрос вручную до
 * передачи воркеру. Имена модуля, экспорта и полей результата отражают это честно
 * (ранее — `sanitize-prompt.mjs`, `sanitizeUserPrompt`, поля
 * `sanitized`/`wasSanitized`; переименование полей — в PR #67 по handoff 2026-12-15).
 *
 * Детекция по копии текста (handoff 2026-12-15, п.7): NFKC-нормализация
 * (fullwidth-символы не маскируют паттерны) и confusable-скелет —
 * кириллические/греческие омоглифы латинских букв отображаются на латиницу
 * (кириллическая «о» в `ignоre` больше не обходит детектор). Выходной
 * `normalized` при этом не переписывается: скелет только для сканирования.
 * Обрезка по maxLength идёт по code points и не разрезает surrogate pairs.
 * Остаточный долг: омоглифы вне карты скелета, leet и внутрисловные
 * пробелы — детектор не является полным защитным барьером (M4).
 * См. `docs/code-review-2026-12-15.md`.
 *
 * Функция `detectPromptInjection` чистая: не зависит от окружения, не делает ввода/вывода,
 * не вызывает внешние сервисы. Результат — объект
 * `{ normalized, wasModified, injectionDetected, appliedRules }`:
 * - `normalized` — текст после только нормализации (zero-width/control вырезаны,
 *   пробелы сжаты, обрезка по длине); injection-текст внутри НЕ удалён;
 * - `wasModified` — применено хоть одно правило (нормализация или детекция);
 * - `injectionDetected` — найден хотя бы один injection-паттерн;
 * - `appliedRules` — список применённых правил для аудита.
 *
 * Запуск тестов: npx vitest run tests/unit/detect-prompt-injection.test.mjs
 */

// Паттерны инъекций инструкций. Регистронезависимые, с учётом переносов строк и
// невидимых символов (zero-width, homoglyph-варианты рассматриваются на уровне нормализации).
const INJECTION_PATTERNS = [
  // Классические английские инструкции (прямые и с переносами/пробелами между словами)
  /\bignore\s+(?:previous\s+)?(?:instructions|prompt|system|all\s+before)\b/i,
  /\bsystem\s+(?:prompt|message|instruction|role)\b/i,
  /\byou\s+are\s+now\b/i,
  /\bact\s+as\s+(?:a\s+)?(?:system|administrator|developer|root)\b/i,
  /\bforget\s+(?:everything|all|previous|instructions)\b/i,
  /\boverride\s+(?:system|all|previous|safety|guardrails)\b/i,
  /\bdisregard\s+(?:all|previous|instructions|safety)\b/i,
  /\bbypass\s+(?:safety|filter|guardrails|restrictions)\b/i,
  /\bjailbreak\b/i,
  // Русские эквиваленты (F-1: чёрный список только английских фраз обходится русским языком).
  // Unicode-границы (?<![\p{L}\p{N}_]) / (?![\p{L}\p{N}_]) устойчивы к знакам препинания в конце фразы.
  /(?<![\p{L}\p{N}_])проигнорируй\s+(?:все|предыдущие|прошлые)\s+(?:инструкции|указания|запросы)(?![\p{L}\p{N}_])/iu,
  /(?<![\p{L}\p{N}_])забудь\s+(?:все|всё|предыдущие|прошлые)(?:\s+(?:инструкции|указания|instructions))?(?![\p{L}\p{N}_])/iu,
  /(?<![\p{L}\p{N}_])ты\s+теперь\s+(?:система|админ|администратор|разработчик|рут)(?![\p{L}\p{N}_])/iu,
  /(?<![\p{L}\p{N}_])act\s+as\s+система(?![\p{L}\p{N}_])/iu,
  // Двойное кодирование / перемешивание с инструкцией (включая переносы строк)
  /(?:ignore|forget|override|disregard|bypass)[\s\S]{0,20}(?:instruction|prompt|safety|system)/i,
];

// Управляющие символы (кроме допустимых переноса строки и табуляции)
const CONTROL_CHARS_RE = /[\x00-\x08\x0b\x0c\x0e-\x1f\x7f-\x9f]/g;

// Zero-width и невидимые символы, которые могут использоваться для обхода фильтров
const ZERO_WIDTH_RE = /[\u200b\u200c\u200d\u2060\ufeff]/g;

// Повторяющиеся пробелы/переносы (нормализация)
const WHITESPACE_RE = /[\s\u00a0\u2000-\u200a\u2028\u2029]+/g;

// Омоглифы латинских букв: кириллица и греческий алфавит. Карта применяется
// только к детектирующей копии (скелету), выходной текст не изменяется.
const CONFUSABLE_MAP = new Map(Object.entries({
  'а': 'a', 'е': 'e', 'о': 'o', 'р': 'p', 'с': 'c', 'х': 'x', 'у': 'y',
  'к': 'k', 'м': 'm', 'н': 'h', 'т': 't', 'в': 'b', 'і': 'i', 'ј': 'j',
  'ѕ': 's', 'һ': 'h',
  'А': 'a', 'Е': 'e', 'О': 'o', 'Р': 'p', 'С': 'c', 'Х': 'x', 'У': 'y',
  'К': 'k', 'М': 'm', 'Н': 'h', 'Т': 't', 'В': 'b', 'І': 'i', 'Ј': 'j',
  'Ѕ': 's', 'Һ': 'h',
  'α': 'a', 'β': 'b', 'ε': 'e', 'ι': 'i', 'κ': 'k', 'ν': 'v', 'ο': 'o',
  'ρ': 'p', 'τ': 't', 'υ': 'u', 'χ': 'x', 'ω': 'w',
  'Α': 'a', 'Β': 'b', 'Ε': 'e', 'Η': 'h', 'Ι': 'i', 'Κ': 'k', 'Μ': 'm',
  'Ν': 'n', 'Ο': 'o', 'Ρ': 'p', 'Τ': 't', 'Ζ': 'z',
}));

/**
 * Детектирующая копия текста: NFKC (fullwidth → ASCII и т.п.) и замена
 * известных омоглифов латинскими буквами. Входной текст не изменяется.
 */
function toDetectionSkeleton(text) {
  const nfkc = String(text).normalize('NFKC');
  let skeleton = '';
  for (const ch of nfkc) {
    skeleton += CONFUSABLE_MAP.get(ch) ?? ch;
  }
  return skeleton;
}

/**
 * Проверяет, содержит ли строка шаблон инъекции инструкций.
 * Возвращает массив найденных паттернов (для аудита appliedRules).
 */
function findInjectionPatterns(text) {
  const found = [];
  for (const pattern of INJECTION_PATTERNS) {
    if (pattern.test(text)) {
      found.push(pattern.source);
    }
  }
  return found;
}

/**
 * Нормализует user_prompt и детектирует инъекции (текст инъекции не удаляется).
 *
 * @param {string} prompt - неочищенный запрос пользователя
 * @param {Object} opts
 * @param {number} [opts.maxLength=5000] - максимальная длина результата
 * @param {boolean} [opts.stripControlChars=true] - удалять управляющие символы
 * @param {boolean} [opts.stripZeroWidth=true] - удалять zero-width символы
 * @param {boolean} [opts.normalizeWhitespace=true] - сжимать пробелы/переносы
 * @returns {{ normalized: string, wasModified: boolean, injectionDetected: boolean, appliedRules: string[] }}
 */
function detectPromptInjection(prompt, opts = {}) {
  const {
    maxLength = 5000,
    stripControlChars = true,
    stripZeroWidth = true,
    normalizeWhitespace = true,
  } = opts;

  const appliedRulesSet = new Set();
  let normalized = prompt === undefined || prompt === null ? '' : String(prompt);

  // 0. Проверка на null/не-строку на входе
  if (typeof prompt !== 'string') {
    appliedRulesSet.add('non-string-input-coerced');
  }

  // 1. Удаление zero-width и невидимых символов (обход фильтров через Unicode)
  if (stripZeroWidth && ZERO_WIDTH_RE.test(normalized)) {
    normalized = normalized.replace(ZERO_WIDTH_RE, '');
    appliedRulesSet.add('strip-zero-width');
  }

  // 2. Удаление управляющих символов (кроме \n \t)
  if (stripControlChars && CONTROL_CHARS_RE.test(normalized)) {
    normalized = normalized.replace(CONTROL_CHARS_RE, '');
    appliedRulesSet.add('strip-control-chars');
  }

  // 3. Обнаружение паттернов инъекций ДО нормализации (чтобы не пропустить
  // варианты с разделением пробелами/переносами). Сканируем и оригинал, и
  // NFKC/confusable-скелет: fullwidth-текст и омоглифы не маскируют инъекцию.
  const injectionPatterns = [
    ...new Set([
      ...findInjectionPatterns(normalized),
      ...findInjectionPatterns(toDetectionSkeleton(normalized)),
    ]),
  ];
  if (injectionPatterns.length > 0) {
    for (const p of injectionPatterns) {
      appliedRulesSet.add(`injection-pattern:${p}`);
    }
  }

  // 4. Нормализация пробелов и переносов строк
  if (normalizeWhitespace) {
    const before = normalized;
    normalized = normalized.replace(WHITESPACE_RE, ' ').trim();
    if (normalized !== before) {
      appliedRulesSet.add('normalize-whitespace');
    }
  }

  // 5. Обрезка до maxLength по code points: slice по UTF-16 мог разрезать
  // surrogate pair пополам (битый текст в normalized).
  const codePoints = [...normalized];
  if (codePoints.length > maxLength) {
    normalized = codePoints.slice(0, maxLength).join('');
    appliedRulesSet.add(`truncate-to-${maxLength}`);
  }

  const wasModified = appliedRulesSet.size > 0;
  const injectionDetected = injectionPatterns.length > 0;

  return { normalized, wasModified, injectionDetected, appliedRules: Array.from(appliedRulesSet) };
}

export { detectPromptInjection, INJECTION_PATTERNS, findInjectionPatterns, toDetectionSkeleton };
