// ============================================================================
// Automatic Language Identification & Sandboxed Multi-Language Code Runner
// ============================================================================

export interface LanguageDetectionResult {
  language: string;
  confidence: number;
}

/**
 * Automatically identifies the programming language of a code snippet
 * across all supported Aether languages using weighted syntactic signals.
 */
export function detectCodeLanguage(code: string): LanguageDetectionResult | null {
  const trimmed = (code || '').trim();
  if (trimmed.length < 4) return null;

  // Fast exact JSON detection
  if (
    (trimmed.startsWith('{') && trimmed.endsWith('}')) ||
    (trimmed.startsWith('[') && trimmed.endsWith(']'))
  ) {
    try {
      const parsed = JSON.parse(trimmed);
      if (parsed && typeof parsed === 'object') {
        return { language: 'json', confidence: 10 };
      }
    } catch {
      // Not valid JSON yet, fall through to heuristics
    }
  }

  const scores: Record<string, number> = {
    python: 0,
    typescript: 0,
    javascript: 0,
    rust: 0,
    cpp: 0,
    c: 0,
    cuda: 0,
    go: 0,
    sql: 0,
    json: 0,
    html: 0,
    css: 0,
    bash: 0,
    markdown: 0,
  };

  const add = (lang: string, pts: number) => {
    scores[lang] = (scores[lang] || 0) + pts;
  };

  // --- Shebangs ---
  if (/^#!.*\b(bash|sh|zsh)\b/.test(trimmed)) add('bash', 10);
  if (/^#!.*\bpython/.test(trimmed)) add('python', 10);
  if (/^#!.*\bnode\b/.test(trimmed)) add('javascript', 10);

  // --- CUDA ---
  if (/\b(__global__|__device__|__host__|__shared__|__constant__)\b/.test(trimmed)) add('cuda', 9);
  if (/<<<\s*[^<>]+,\s*[^<>]+>>>/.test(trimmed)) add('cuda', 9);
  if (/\b(cudaMalloc|cudaMemcpy|cudaFree|threadIdx|blockIdx|blockDim|gridDim)\b/.test(trimmed)) add('cuda', 7);

  // --- Rust ---
  if (/\bfn\s+[a-zA-Z_]\w*\s*(<[^>]*>)?\s*\(/.test(trimmed)) add('rust', 6);
  if (/\blet\s+mut\s+/.test(trimmed)) add('rust', 7);
  if (/\b(println!|eprintln!|format!|vec!|macro_rules!)\b/.test(trimmed)) add('rust', 8);
  if (/\b(impl\s+|pub\s+fn\b|pub\s+struct\b|trait\s+|match\s+[\w()]+\s*\{)/.test(trimmed)) add('rust', 5);
  if (/\b(Option<|Result<|Vec<|Box<|Rc<|Arc<|String::from|&str\b|usize\b|i32\b|u32\b|f64\b)/.test(trimmed)) add('rust', 4);
  if (/->\s*(Result|Option|Vec|String|Self|bool|i32|u32|usize|f64)\b/.test(trimmed)) add('rust', 4);

  // --- Go ---
  if (/^\s*package\s+[a-zA-Z_]\w*/m.test(trimmed)) add('go', 8);
  if (/\bfunc\s+(\([^)]+\)\s*)?[a-zA-Z_]\w*\s*\(/.test(trimmed)) add('go', 6);
  if (/\bfmt\.(Print|Println|Printf|Sprintf|Errorf)\b/.test(trimmed)) add('go', 8);
  if (/:=/.test(trimmed) && !/\bSELECT\b/i.test(trimmed)) add('go', 3);
  if (/\b(go\s+func|defer\s+|chan\s+|make\((map|chan|\[\]))/.test(trimmed)) add('go', 5);

  // --- C++ ---
  if (
    /#include\s*<(iostream|vector|string|map|unordered_map|set|unordered_set|queue|stack|deque|algorithm|memory|numeric|iomanip|climits|cstdio|cstring|cmath|cstdlib|fstream|sstream|bits\/stdc\+\+\.h)>/.test(
      trimmed
    )
  ) {
    add('cpp', 11);
  }
  if (/\bstd::(cout|cin|cerr|endl|vector|string|map|set|pair|shared_ptr|unique_ptr|move|sort|getline)\b/.test(trimmed)) {
    add('cpp', 9);
  }
  if (/\busing\s+namespace\s+std\s*;/.test(trimmed)) add('cpp', 11);
  if (/\b(cout\s*<<|cin\s*>>|template\s*<|nullptr\b|constexpr\b|cin\.tie\s*\(|ios(?:_base)?::sync_with_stdio)/.test(trimmed)) {
    add('cpp', 8);
  }
  if (/\b(vector|unordered_map|unordered_set|priority_queue|deque|queue|stack|pair|tuple|map|set)\s*<[^>\n]+>/.test(trimmed)) {
    add('cpp', 7);
  }

  const hasExclusiveCpp =
    /\bstd::|\busing\s+namespace\s+std\b|\bcout\s*<<|\bcin\s*>>|#include\s*<(iostream|vector|algorithm|bits\/stdc\+\+\.h)>|\b(?:vector|unordered_map|priority_queue)\s*</.test(
      trimmed
    );

  // --- C ---
  if (/#include\s*<(stdio\.h|stdlib\.h|string\.h|math\.h|stdint\.h|stdbool\.h|ctype\.h|limits\.h|time\.h)>/.test(trimmed)) {
    add('c', hasExclusiveCpp ? 2 : 10);
  }
  if (/\b(printf|scanf|fprintf|sprintf|fgets|malloc|calloc|realloc|free|sizeof)\s*\(/.test(trimmed)) {
    add('c', hasExclusiveCpp ? 1 : 5);
  }
  if (/\bint\s+main\s*\(\s*(void|int\s+argc)?/.test(trimmed)) {
    add('c', hasExclusiveCpp ? 1 : 4);
    add('cpp', 3);
  }
  if (/#define\s+[A-Z_]\w*/.test(trimmed)) {
    add('c', 2);
    add('cpp', 2);
  }
  if (/\bstruct\s+[a-zA-Z_]\w*\s*\{/.test(trimmed)) {
    add('c', hasExclusiveCpp ? 1 : 5);
    add('cpp', 3);
  }
  if (/\b(?:for|while)\s*\(\s*(?:int|size_t|char|long)\s+[a-zA-Z_]\w*\s*=/.test(trimmed)) {
    add('c', hasExclusiveCpp ? 1 : 4);
    add('cpp', 3);
  }
  if (/^\s*(?:int|void|char|float|double|long|bool)\s+[a-zA-Z_]\w*\s*\([^)]*\)\s*\{/m.test(trimmed)) {
    add('c', hasExclusiveCpp ? 1 : 4);
    add('cpp', 3);
  }

  // --- Python ---
  if (/^\s*(async\s+)?def\s+[a-zA-Z_]\w*\s*\([^)]*\)\s*(->\s*[^:]+)?:/m.test(trimmed)) add('python', 8);
  if (/^\s*class\s+[a-zA-Z_]\w*(\([^)]*\))?:/m.test(trimmed)) add('python', 6);
  if (/^\s*from\s+[\w.]+\s+import\s+/m.test(trimmed)) add('python', 8);
  if (/^\s*import\s+[\w.]+(\s+as\s+\w+)?\s*$/m.test(trimmed)) add('python', 5);
  if (/\belif\b/.test(trimmed)) add('python', 7);
  if (/\bif\s+__name__\s*==\s*['"]__main__['"]\s*:/.test(trimmed)) add('python', 10);
  if (/\bprint\s*\(/.test(trimmed) && !/\bconsole\.log\b/.test(trimmed) && !/\bfmt\.Print/.test(trimmed)) add('python', 4);
  if (/\b(True|False|None)\b/.test(trimmed)) add('python', 3);
  if (/\b(range|enumerate|len|isinstance|zip)\s*\(/.test(trimmed)) add('python', 3);
  if (/^\s*(?:for\s+[\w,\s()]+\s+in\s+\S.*|while\s+\S.*|with\s+\S.*\s+as\s+\w+|try|except\b.*|finally|else)\s*:\s*$/m.test(trimmed)) {
    add('python', 5);
  }
  if (/\[[^\]\n]+\s+for\s+\w+\s+in\s+[^\]\n]+\]/.test(trimmed)) add('python', 6);
  if (/\blambda\s+[\w,\s*]+:/.test(trimmed)) add('python', 5);
  if (/\b(sys\.argv|os\.path|np\.|pd\.|plt\.|torch\.|tf\.|asyncio\.)/.test(trimmed)) add('python', 4);
  if (/\bself\.\w+/.test(trimmed)) add('python', 4);
  if (/(^|\W)f["'][^"']*\{[^}]+\}[^"']*["']/.test(trimmed)) add('python', 4);
  if (/^\s*#\s+\S/m.test(trimmed) && !/^\s*#include\b/m.test(trimmed) && !/^\s*#{1,6}\s+/.test(trimmed)) {
    add('python', 1);
  }

  // --- TypeScript ---
  if (/\b(interface|type)\s+[A-Z]\w*(\s*<[^>]+>)?\s*(=|\{)/.test(trimmed)) add('typescript', 7);
  if (/\b(const|let|var)\s+\w+\s*:\s*(string|number|boolean|any|unknown|never|void|Record|Array|Promise|[A-Z]\w*)\b/.test(trimmed)) add('typescript', 7);
  if (/\(\s*\w+\s*:\s*(string|number|boolean|any|unknown|[A-Z]\w*(\[\])?)/.test(trimmed)) add('typescript', 6);
  if (/\):\s*(string|number|boolean|void|never|Promise<|Array<|[A-Z]\w*)\b/.test(trimmed)) add('typescript', 6);
  if (/\b(React\.FC|readonly\s+|as\s+const\b|implements\s+|enum\s+\w+\s*\{)/.test(trimmed)) add('typescript', 5);

  // --- JavaScript ---
  if (/\bconsole\.(log|warn|error|info|table|dir)\s*\(/.test(trimmed)) {
    add('javascript', 6);
    add('typescript', 2);
  }
  if (/\b(const|let|var)\s+(?:\{[^}]+\}|\[[^\]]+\]|[a-zA-Z_$]\w*)\s*=/.test(trimmed)) {
    add('javascript', 5);
    add('typescript', 3);
  }
  if (/\b(?:async\s+)?function\s*\*?\s+[a-zA-Z_$]\w*\s*\(/.test(trimmed)) {
    add('javascript', 5);
    add('typescript', 2);
  }
  if (/=>\s*(\{|[\w(\['"`<])/.test(trimmed)) {
    add('javascript', 5);
    add('typescript', 3);
  }
  if (/\b(useState|useEffect|useMemo|useCallback|useRef|className=|onClick=\{|onChange=\{)\b/.test(trimmed)) {
    add('javascript', 6);
    add('typescript', 5);
  }
  if (/\b(document\.|window\.|addEventListener|querySelector|JSON\.stringify|JSON\.parse|Math\.|Promise\.|setTimeout|fetch\(|module\.exports|require\s*\()/.test(trimmed)) {
    add('javascript', 4);
    add('typescript', 2);
  }
  if (/\b(export\s+(default|const|function|class)|import\s+.*from\s+['"])/.test(trimmed)) {
    add('javascript', 5);
    add('typescript', 3);
  }

  // --- SQL ---
  if (/\bSELECT\b[\s\S]+\bFROM\b/i.test(trimmed)) add('sql', 9);
  if (/\b(CREATE\s+TABLE|INSERT\s+INTO|UPDATE\s+\w+\s+SET|DELETE\s+FROM|ALTER\s+TABLE|DROP\s+TABLE|WITH\s+\w+\s+AS\s*\()/i.test(trimmed)) add('sql', 9);
  if (/\b(INNER\s+JOIN|LEFT\s+JOIN|GROUP\s+BY|ORDER\s+BY|HAVING|PRIMARY\s+KEY|FOREIGN\s+KEY)\b/i.test(trimmed)) add('sql', 5);

  // --- HTML ---
  const looksLikeJsxOrComponent =
    /\b(className=|onClick=\{|onChange=\{|useState\(|useEffect\(|export\s+default\s+function|const\s+[A-Z]\w*\s*=)/.test(
      trimmed
    );
  if (/<!DOCTYPE\s+html>/i.test(trimmed)) add('html', 10);
  if (
    !looksLikeJsxOrComponent &&
    /<(html|head|body|div|section|main|header|footer|nav|ul|li|table|form|button|input|script|style|h[1-6]|p|span|a)\b[^>]*>/i.test(
      trimmed
    )
  ) {
    add('html', 5);
  }
  if (
    !looksLikeJsxOrComponent &&
    /<\/(html|head|body|div|section|main|ul|li|table|form|button|script|style|h[1-6]|p|span|a)>/i.test(trimmed)
  ) {
    add('html', 5);
  }

  // --- CSS ---
  if (/^\s*(@media|@keyframes|@import|:root\s*\{)/m.test(trimmed)) add('css', 8);
  if (/[.#]?[a-zA-Z][\w-]*\s*\{[^}]*\b(display|background|background-color|color|margin|padding|border-radius|flex-direction|grid-template|font-size|position|justify-content|align-items)\s*:/s.test(trimmed)) {
    add('css', 8);
  }

  // --- Bash / Shell ---
  if (/^\s*(echo|export|sudo|apt|brew|npm|yarn|pnpm|pip|pip3|git|docker|kubectl|curl|wget|chmod|chown|mkdir|rm\s+-rf|grep|awk|sed)\s+/m.test(trimmed)) {
    add('bash', 5);
  }
  if (/^\s*(?:cat|ls|cd)\s+(?:-|\/|~|\.\.|\S+\|)/m.test(trimmed)) {
    add('bash', 5);
  }
  if (/\b(fi|esac|done)\b/.test(trimmed) && /\b(if\s+\[|for\s+\w+\s+in|while\s+\[|case\s+)/.test(trimmed)) {
    add('bash', 8);
  }

  // --- JSON (partial / in-progress) ---
  if (/^\s*\{\s*"[^"]+"\s*:/.test(trimmed) && !/\b(const|let|var|function|return)\b/.test(trimmed)) {
    add('json', 5);
  }

  // --- Markdown ---
  if (/^#{1,6}\s+\S+/m.test(trimmed) && (/\*\*[^*]+\*\*/.test(trimmed) || /\[[^\]]+\]\(https?:\/\//.test(trimmed) || /^[-*]\s+\[[ xX]\]/m.test(trimmed))) {
    add('markdown', 7);
  }

  // Pick highest scoring language above confidence threshold
  let bestLang = '';
  let bestScore = 0;
  for (const [lang, score] of Object.entries(scores)) {
    if (score > bestScore) {
      bestScore = score;
      bestLang = lang;
    }
  }

  if (bestScore >= 4 && bestLang) {
    return { language: bestLang, confidence: bestScore };
  }

  return null;
}

// ============================================================================
// Sandboxed Multi-Language Code Execution Engine
// ============================================================================

export interface CodeRunResult {
  status: 'success' | 'error' | 'needs_input';
  stdout: string;
  stderr: string;
  warnings?: string;
  stdinEmptyHint?: boolean;
  pendingPrompt?: string;
  returnValue?: string;
  htmlPreview?: string;
  durationMs: number;
  runtimeLabel: string;
}

export interface RunCodeOptions {
  stdin?: string;
  interactiveStdin?: boolean;
  signal?: AbortSignal;
  onStatus?: (message: string) => void;
}

/**
 * Detects whether a code snippet reads interactive input from stdin
 * (scanf, fgets, cin >>, getline, input(), fmt.Scan, read_line, prompt, etc.)
 */
export function codeNeedsStdin(code: string, language: string): boolean {
  const src = code || '';
  if (!src.trim()) return false;
  // Strip single-line and block comments so commented-out scanf/input doesn't trigger
  const stripped = src
    .replace(/\/\*[\s\S]*?\*\//g, '')
    .replace(/\/\/[^\n]*/g, '')
    .replace(/#[^\n]*/g, (m) => (m.startsWith('#include') || m.startsWith('#define') ? m : ''));
  const lang = (language || '').toLowerCase().trim();

  if (lang === 'c' || lang === 'cpp' || lang === 'c++') {
    return /\b(scanf|vscanf|fgets|gets|getchar|getc|cin\s*>>|getline\s*\(\s*(std::)?cin)\b/.test(stripped);
  }
  if (lang === 'python' || lang === 'py') {
    return /\b(input\s*\(|sys\.stdin)\b/.test(stripped);
  }
  if (lang === 'javascript' || lang === 'js' || lang === 'typescript' || lang === 'ts') {
    return /\bprompt\s*\(/.test(stripped);
  }
  if (lang === 'rust') {
    return /\b(io::stdin|stdin\(\)\.read_line)\b/.test(stripped);
  }
  if (lang === 'go') {
    return /\b(fmt\.Scan|fmt\.Scanf|fmt\.Scanln|os\.Stdin|bufio\.NewScanner\s*\(\s*os\.Stdin)\b/.test(stripped);
  }
  if (lang === 'bash' || lang === 'sh') {
    return /(^|\s)read(\s+-[a-zA-Z]+)*\s+[a-zA-Z_]/m.test(stripped);
  }
  return false;
}

/**
 * Lightweight, string/comment-safe TypeScript-to-JavaScript transpiler for study/algorithm snippets.
 * Protects string literals and comments before stripping type syntax so code content is never corrupted.
 */
function transpileTypeScriptLite(tsCode: string): string {
  const savedLiterals: string[] = [];
  const stash = (match: string) => {
    const idx = savedLiterals.length;
    savedLiterals.push(match);
    return `__AETHER_LIT_${idx}__`;
  };

  // 1. Protect comments, template strings, double-quoted strings, and single-quoted strings
  let js = tsCode.replace(
    /\/\*[\s\S]*?\*\/|\/\/[^\n]*|`(?:\\[\s\S]|[^`\\])*`|"(?:\\.|[^"\\\n])*"|'(?:\\.|[^'\\\n])*'/g,
    stash
  );

  // 2. Remove `import type ...` and `declare ...` lines
  js = js.replace(/^\s*import\s+type\s+.*?;?\s*$/gm, '');
  js = js.replace(/^\s*declare\s+.*?;?\s*$/gm, '');

  // 3. Remove `interface Foo { ... }` blocks (multi-line & single-line)
  js = js.replace(
    /^\s*(?:export\s+)?interface\s+\w+(?:\s*<[^>]*>)?(?:\s+extends\s+[^{]+)?\s*\{[\s\S]*?\n\s*\}\s*;?/gm,
    ''
  );
  js = js.replace(/^\s*(?:export\s+)?interface\s+\w+[^{]*\{[^}]*\}\s*;?/gm, '');

  // 4. Remove `type Foo = ...;` aliases
  js = js.replace(/^\s*(?:export\s+)?type\s+\w+(?:\s*<[^>]*>)?\s*=\s*[^;\n]+;?/gm, '');

  // 5. Strip variable type annotations: `const x: number = 1`
  js = js.replace(
    /\b(const|let|var)\s+([A-Za-z_$][\w$]*)\s*:\s*[A-Za-z_$][\w$.<>[\]|&\s{}?]*?(?=\s*[=;,\n])/g,
    '$1 $2'
  );

  // 6. Strip parameter type annotations ONLY inside actual function/arrow parameter lists (never inside object literals)
  const stripParams = (params: string) =>
    params.replace(
      /(^|,)\s*(\.\.\.)?([A-Za-z_$][\w$]*)\??\s*:\s*[^,=)]+/g,
      (_, sep, rest, name) => `${sep} ${rest || ''}${name}`
    );

  // `function name<T>(a: number, b: string): Ret {`
  js = js.replace(
    /\b(function(?:\s+[A-Za-z_$][\w$]*)?)(?:\s*<[^>]*>)?\s*\(([^()]*)\)(\s*:\s*[A-Za-z_$][\w$.<>[\]|&\s{}?]*)?(\s*\{)/g,
    (_, fnHead, params, _ret, brace) => `${fnHead}(${stripParams(params)})${brace}`
  );

  // Arrow functions: `(a: number, b: string): Ret =>`
  js = js.replace(
    /\(([^()]*)\)(\s*:\s*[A-Za-z_$][\w$.<>[\]|&\s{}?]*)?(\s*=>)/g,
    (_, params, _ret, arrow) => `(${stripParams(params)})${arrow}`
  );

  // 7. Strip `as Type` assertions (safe now because all string literals are protected)
  js = js.replace(/\s+as\s+(?:const|[A-Za-z_$][\w$.<>[\]|&\s]*?)(?=[;,)\]\}\n]|$)/g, '');

  // 8. Strip `public|private|protected|readonly` modifiers in classes
  js = js.replace(/\b(public|private|protected|readonly)\s+(?=[A-Za-z_$])/g, '');

  // 9. Restore string literals and comments untouched
  js = js.replace(/__AETHER_LIT_(\d+)__/g, (_, i) => savedLiterals[Number(i)] ?? '');
  return js;
}

/**
 * Executes JavaScript inside an isolated Blob Web Worker with timeout, abort, & interactive prompt() support.
 */
function runJavaScriptInWorker(
  jsCode: string,
  runtimeLabel: string,
  options?: RunCodeOptions
): Promise<CodeRunResult> {
  const startTime = performance.now();
  const TIMEOUT_MS = 6000;

  return new Promise((resolve) => {
    const workerSource = `
      const logs = [];
      const warns = [];
      const errs = [];
      const formatVal = (v) => {
        if (v === undefined) return 'undefined';
        if (v === null) return 'null';
        if (typeof v === 'string') return v;
        if (typeof v === 'symbol') return v.toString();
        if (typeof v === 'function') return v.toString();
        if (v instanceof Error) return v.stack || (v.name + ': ' + v.message);
        try { return JSON.stringify(v, null, 2); } catch { return String(v); }
      };
      class __AetherNeedInputError extends Error {
        constructor(promptText) {
          super('__AETHER_NEED_INPUT__');
          this.promptText = promptText || '';
        }
      }
      const consoleProxy = {
        log: (...args) => logs.push(args.map(formatVal).join(' ')),
        info: (...args) => logs.push(args.map(formatVal).join(' ')),
        debug: (...args) => logs.push(args.map(formatVal).join(' ')),
        warn: (...args) => warns.push(args.map(formatVal).join(' ')),
        error: (...args) => errs.push(args.map(formatVal).join(' ')),
        table: (data) => logs.push(formatVal(data)),
        dir: (data) => logs.push(formatVal(data)),
        clear: () => { logs.length = 0; },
        assert: (cond, ...args) => { if (!cond) errs.push('Assertion failed: ' + args.map(formatVal).join(' ')); },
      };
      self.onmessage = async (e) => {
        const { code, stdin, interactive } = e.data;
        const hasStdin = typeof stdin === 'string' && stdin.length > 0;
        const stdinLines = hasStdin ? stdin.replace(/\\n$/, '').split('\\n') : [];
        let stdinIdx = 0;
        const prompt = (msg = '') => {
          if (stdinIdx < stdinLines.length) {
            const val = stdinLines[stdinIdx++];
            logs.push((msg ? String(msg) + ' ' : '> ') + val);
            return val;
          }
          if (interactive) {
            throw new __AetherNeedInputError(msg ? String(msg) : '');
          }
          return '';
        };
        try {
          const AsyncFunction = Object.getPrototypeOf(async function(){}).constructor;
          const fn = new AsyncFunction('console', 'prompt', code);
          const result = await fn(consoleProxy, prompt);
          self.postMessage({
            status: 'success',
            stdout: logs.join('\\n'),
            warnings: warns.join('\\n'),
            stderr: errs.join('\\n'),
            returnValue: result !== undefined ? formatVal(result) : undefined,
          });
        } catch (err) {
          if (err && err.message === '__AETHER_NEED_INPUT__') {
            self.postMessage({
              status: 'needs_input',
              pendingPrompt: err.promptText || '',
              stdout: logs.join('\\n'),
              warnings: warns.join('\\n'),
              stderr: errs.join('\\n'),
            });
            return;
          }
          const msg = err instanceof Error ? (err.name + ': ' + err.message) : String(err);
          errs.push(msg);
          self.postMessage({
            status: 'error',
            stdout: logs.join('\\n'),
            warnings: warns.join('\\n'),
            stderr: errs.join('\\n'),
          });
        }
      };
    `;

    const blob = new Blob([workerSource], { type: 'application/javascript' });
    const url = URL.createObjectURL(blob);
    const worker = new Worker(url);
    let settled = false;

    const cleanup = () => {
      URL.revokeObjectURL(url);
      worker.terminate();
    };

    const finish = (res: CodeRunResult) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      options?.signal?.removeEventListener('abort', onAbort);
      cleanup();
      resolve(res);
    };

    const onAbort = () => {
      finish({
        status: 'error',
        stdout: '',
        stderr: 'Execution stopped by user.',
        durationMs: Math.round(performance.now() - startTime),
        runtimeLabel,
      });
    };

    if (options?.signal) {
      if (options.signal.aborted) {
        onAbort();
        return;
      }
      options.signal.addEventListener('abort', onAbort, { once: true });
    }

    const timer = setTimeout(() => {
      finish({
        status: 'error',
        stdout: '',
        stderr: `Execution timed out after ${TIMEOUT_MS / 1000}s (check for infinite loops).`,
        durationMs: Math.round(performance.now() - startTime),
        runtimeLabel,
      });
    }, TIMEOUT_MS);

    worker.onmessage = (ev) => {
      const { status, stdout, warnings, stderr, returnValue, pendingPrompt } = ev.data;
      finish({
        status: status === 'needs_input' ? 'needs_input' : status === 'success' ? 'success' : 'error',
        stdout: stdout || '',
        warnings: warnings || undefined,
        stderr: stderr || '',
        pendingPrompt,
        returnValue,
        durationMs: Math.round(performance.now() - startTime),
        runtimeLabel,
      });
    };

    worker.onerror = (ev) => {
      finish({
        status: 'error',
        stdout: '',
        stderr: ev.message || 'Runtime error in worker.',
        durationMs: Math.round(performance.now() - startTime),
        runtimeLabel,
      });
    };

    worker.postMessage({
      code: jsCode,
      stdin: options?.stdin || '',
      interactive: Boolean(options?.interactiveStdin),
    });
  });
}

// Persistent Pyodide Web Worker with idle memory reclamation (~150-280MB Wasm heap)
const PYODIDE_IDLE_TTL_MS = 180_000; // 3 minutes idle
const PYODIDE_HIDDEN_TTL_MS = 30_000; // 30s when browser tab is hidden
let pyodideWorker: Worker | null = null;
let pyodideWorkerUrl: string | null = null;
let pyodideReady = false;
let pyodideReqCounter = 0;
let pyodideActiveRuns = 0;
let pyodideIdleTimer: ReturnType<typeof setTimeout> | null = null;
let pyodideVisListenerAttached = false;

function cancelPyodideIdleReclaim() {
  if (pyodideIdleTimer !== null) {
    clearTimeout(pyodideIdleTimer);
    pyodideIdleTimer = null;
  }
}

function schedulePyodideIdleReclaim(delayMs = PYODIDE_IDLE_TTL_MS) {
  cancelPyodideIdleReclaim();
  if (!pyodideWorker || pyodideActiveRuns > 0) return;
  pyodideIdleTimer = setTimeout(() => {
    pyodideIdleTimer = null;
    if (pyodideActiveRuns === 0) {
      resetPyodideWorker();
    }
  }, delayMs);
}

function resetPyodideWorker() {
  cancelPyodideIdleReclaim();
  if (pyodideWorker) {
    pyodideWorker.terminate();
    pyodideWorker = null;
  }
  if (pyodideWorkerUrl) {
    URL.revokeObjectURL(pyodideWorkerUrl);
    pyodideWorkerUrl = null;
  }
  pyodideReady = false;
}

function ensurePyodideVisibilityReclaim() {
  if (pyodideVisListenerAttached || typeof document === 'undefined') return;
  pyodideVisListenerAttached = true;
  document.addEventListener('visibilitychange', () => {
    if (!pyodideWorker) return;
    if (document.visibilityState === 'hidden') {
      if (pyodideActiveRuns === 0) {
        schedulePyodideIdleReclaim(PYODIDE_HIDDEN_TTL_MS);
      }
    } else if (pyodideActiveRuns === 0) {
      schedulePyodideIdleReclaim(PYODIDE_IDLE_TTL_MS);
    }
  });
}

function getOrCreatePyodideWorker(): Worker {
  ensurePyodideVisibilityReclaim();
  if (pyodideWorker) return pyodideWorker;

  const workerCode = `
    let pyodide = null;
    let initPromise = null;

    async function ensurePyodide() {
      if (pyodide) return pyodide;
      if (!initPromise) {
        initPromise = (async () => {
          self.postMessage({ type: 'status', message: 'Loading Python 3 (WebAssembly) runtime...' });
          importScripts('https://cdn.jsdelivr.net/pyodide/v0.27.4/full/pyodide.js');
          pyodide = await loadPyodide({
            indexURL: 'https://cdn.jsdelivr.net/pyodide/v0.27.4/full/',
          });
          self.postMessage({ type: 'ready' });
          return pyodide;
        })();
      }
      return initPromise;
    }

    function cleanPyTraceback(raw) {
      const text = String(raw || '');
      const lines = text.split('\\n');
      const userIdx = lines.findIndex((l) => l.includes('File "<exec>"') || l.includes('File "<string>"'));
      if (userIdx > 0) {
        return ['Traceback (most recent call last):', ...lines.slice(userIdx)].join('\\n').trim();
      }
      return text.trim();
    }

    self.onmessage = async (e) => {
      const { id, code, stdin, interactive } = e.data;
      let out = [];
      let err = [];
      try {
        const py = await ensurePyodide();
        const rawStdin = typeof stdin === 'string' ? stdin : '';
        const stdinLines = rawStdin.length > 0 ? rawStdin.replace(/\\n$/, '').split('\\n') : [];
        let stdinIdx = 0;

        py.setStdout({ batched: (msg) => out.push(msg) });
        py.setStderr({ batched: (msg) => err.push(msg) });
        py.setStdin({
          stdin: () => (stdinIdx < stdinLines.length ? stdinLines[stdinIdx++] + '\\n' : ''),
        });

        // Provide clean builtins.input wrapper with BaseException-based interactive pause & isolated namespace
        py.globals.set('__aether_stdin_lines', stdinLines);
        py.globals.set('__aether_interactive', Boolean(interactive));
        py.globals.set('__aether_waiting_input', false);
        py.globals.set('__aether_pending_prompt', '');

        await py.runPythonAsync(\`
import builtins
class _AetherNeedInput(BaseException):
    pass

_aether_idx = 0
def _aether_input(prompt=''):
    global _aether_idx, __aether_waiting_input, __aether_pending_prompt
    lines = list(__aether_stdin_lines)
    if _aether_idx < len(lines):
        val = lines[_aether_idx]
        _aether_idx += 1
        if prompt:
            print(f"{prompt}{val}")
        elif __aether_interactive:
            print(val)
        return val
    if __aether_interactive:
        __aether_waiting_input = True
        __aether_pending_prompt = str(prompt or '')
        raise _AetherNeedInput()
    if prompt:
        print(prompt, end='')
    return ''

builtins.input = _aether_input
\`);

        const ns = py.globals.get('dict')();
        ns.set('__name__', '__main__');
        let result;
        let needInput = false;
        let pendingPrompt = '';
        try {
          result = await py.runPythonAsync(code, { globals: ns });
        } catch (runEx) {
          if (py.globals.get('__aether_waiting_input')) {
            needInput = true;
            pendingPrompt = String(py.globals.get('__aether_pending_prompt') || '');
          } else {
            throw runEx;
          }
        } finally {
          if (ns && typeof ns.destroy === 'function') ns.destroy();
        }

        if (needInput) {
          self.postMessage({
            type: 'result',
            id,
            status: 'needs_input',
            pendingPrompt,
            stdout: out.join('\\n'),
            stderr: err.join('\\n'),
          });
          return;
        }

        let returnValue = undefined;
        if (result !== undefined && result !== null) {
          try {
            returnValue = String(result);
          } catch {}
          if (typeof result.destroy === 'function') {
            try { result.destroy(); } catch {}
          }
        }
        self.postMessage({
          type: 'result',
          id,
          status: 'success',
          stdout: out.join('\\n'),
          stderr: err.join('\\n'),
          returnValue,
        });
      } catch (ex) {
        const cleanedErr = cleanPyTraceback(ex && ex.message ? ex.message : ex);
        self.postMessage({
          type: 'result',
          id,
          status: 'error',
          stdout: out.join('\\n'),
          stderr: [err.join('\\n'), cleanedErr].filter(Boolean).join('\\n'),
        });
      }
    };
  `;

  const blob = new Blob([workerCode], { type: 'application/javascript' });
  pyodideWorkerUrl = URL.createObjectURL(blob);
  pyodideWorker = new Worker(pyodideWorkerUrl);
  return pyodideWorker;
}

function runPythonInWorker(code: string, options?: RunCodeOptions): Promise<CodeRunResult> {
  const startTime = performance.now();
  const runtimeLabel = 'Python 3 (Pyodide)';
  const reqId = ++pyodideReqCounter;
  const timeoutMs = pyodideReady ? 10000 : 18000;

  return new Promise((resolve) => {
    cancelPyodideIdleReclaim();
    pyodideActiveRuns += 1;
    const worker = getOrCreatePyodideWorker();
    let settled = false;

    const finish = (res: CodeRunResult, shouldResetWorker = false) => {
      if (settled) return;
      settled = true;
      pyodideActiveRuns = Math.max(0, pyodideActiveRuns - 1);
      clearTimeout(timer);
      worker.removeEventListener('message', onMessage);
      worker.removeEventListener('error', onError);
      options?.signal?.removeEventListener('abort', onAbort);
      if (shouldResetWorker) {
        resetPyodideWorker();
      } else if (pyodideActiveRuns === 0) {
        const delay =
          typeof document !== 'undefined' && document.visibilityState === 'hidden'
            ? PYODIDE_HIDDEN_TTL_MS
            : PYODIDE_IDLE_TTL_MS;
        schedulePyodideIdleReclaim(delay);
      }
      resolve(res);
    };

    const fallbackToServerPython = async () => {
      if (settled) return;
      settled = true;
      pyodideActiveRuns = Math.max(0, pyodideActiveRuns - 1);
      clearTimeout(timer);
      worker.removeEventListener('message', onMessage);
      worker.removeEventListener('error', onError);
      options?.signal?.removeEventListener('abort', onAbort);
      resetPyodideWorker();
      options?.onStatus?.('Switching to Python 3 server runtime...');
      const srvRes = await runViaBackendAndRemote('python', code, options);
      resolve(srvRes);
    };

    const onAbort = () => {
      finish(
        {
          status: 'error',
          stdout: '',
          stderr: 'Python execution stopped by user.',
          durationMs: Math.round(performance.now() - startTime),
          runtimeLabel,
        },
        true
      );
    };

    if (options?.signal) {
      if (options.signal.aborted) {
        onAbort();
        return;
      }
      options.signal.addEventListener('abort', onAbort, { once: true });
    }

    const timer = setTimeout(() => {
      if (!pyodideReady) {
        // CDN Pyodide stalled — transparently run on local server Python 3
        void fallbackToServerPython();
        return;
      }
      finish(
        {
          status: 'error',
          stdout: '',
          stderr: `Python execution timed out after ${timeoutMs / 1000}s.`,
          durationMs: Math.round(performance.now() - startTime),
          runtimeLabel,
        },
        true
      );
    }, timeoutMs);

    const onMessage = (ev: MessageEvent) => {
      const msg = ev.data;
      if (msg?.type === 'status' && msg.message) {
        options?.onStatus?.(msg.message);
        return;
      }
      if (msg?.type === 'ready') {
        pyodideReady = true;
        options?.onStatus?.('Running Python...');
        return;
      }
      if (msg?.type === 'result' && msg.id === reqId) {
        const stderrText = String(msg.stderr || '');
        if (
          !pyodideReady &&
          msg.status === 'error' &&
          /NetworkError|importScripts|loadPyodide|Failed to fetch/i.test(stderrText)
        ) {
          void fallbackToServerPython();
          return;
        }
        finish({
          status: msg.status === 'needs_input' ? 'needs_input' : msg.status === 'success' ? 'success' : 'error',
          stdout: msg.stdout || '',
          stderr: stderrText,
          pendingPrompt: msg.pendingPrompt,
          returnValue: msg.returnValue,
          durationMs: Math.round(performance.now() - startTime),
          runtimeLabel,
        });
      }
    };

    const onError = () => {
      if (!pyodideReady) {
        void fallbackToServerPython();
        return;
      }
      finish(
        {
          status: 'error',
          stdout: '',
          stderr: 'Python runtime encountered a worker error. Try running again.',
          durationMs: Math.round(performance.now() - startTime),
          runtimeLabel,
        },
        true
      );
    };

    worker.addEventListener('message', onMessage);
    worker.addEventListener('error', onError);
    if (!pyodideReady) {
      options?.onStatus?.('Initializing Python 3 runtime...');
    } else {
      options?.onStatus?.('Running Python...');
    }
    worker.postMessage({
      id: reqId,
      code,
      stdin: options?.stdin || '',
      interactive: Boolean(options?.interactiveStdin),
    });
  });
}

// Direct browser Godbolt fallback only used if `/api/code/run` is unavailable (e.g. static deploy)
const BROWSER_GODBOLT_COMPILERS: Record<string, { ids: string[]; label: string; userArgs?: string }> = {
  rust: { ids: ['r1820', 'r1800'], label: 'Rust (rustc)' },
  go: { ids: ['gl12413', 'gl1238', 'gl1260'], label: 'Go' },
  cpp: { ids: ['g141', 'g132'], label: 'C++ (GCC)', userArgs: '-std=c++20 -O2 -w' },
  c: { ids: ['cg141', 'cg132'], label: 'C (GCC)', userArgs: '-std=c11 -O2 -w -lm' },
};

const BROWSER_WANDBOX_COMPILERS: Record<string, { compiler: string; label: string; options?: string }> = {
  cpp: { compiler: 'gcc-head', label: 'C++ (GCC)', options: 'gnu++2b' },
  c: { compiler: 'gcc-head-c', label: 'C (GCC)', options: 'c11' },
  rust: { compiler: 'rust-head', label: 'Rust (rustc)' },
  go: { compiler: 'go-head', label: 'Go' },
  bash: { compiler: 'bash', label: 'Bash' },
  sql: { compiler: 'sqlite-head', label: 'SQLite' },
  python: { compiler: 'cpython-head', label: 'Python 3' },
};

const RUNTIME_FRIENDLY_NAMES: Record<string, string> = {
  cpp: 'C++ (GCC)',
  c: 'C (GCC)',
  rust: 'Rust (rustc)',
  go: 'Go',
  bash: 'Bash',
  sql: 'SQLite 3',
  python: 'Python 3',
};

async function runViaBrowserFallbacks(
  lang: string,
  code: string,
  stdin: string,
  startTime: number,
  signal?: AbortSignal
): Promise<CodeRunResult | null> {
  const godboltCfg = BROWSER_GODBOLT_COMPILERS[lang];
  if (godboltCfg) {
    for (const compilerId of godboltCfg.ids) {
      const controller = new AbortController();
      const timeout = setTimeout(() => controller.abort(), 16000);
      const onExtAbort = () => controller.abort();
      signal?.addEventListener('abort', onExtAbort, { once: true });
      try {
        const res = await fetch(`https://godbolt.org/api/compiler/${encodeURIComponent(compilerId)}/compile`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
          body: JSON.stringify({
            source: code,
            options: {
              userArguments: godboltCfg.userArgs || '',
              executeParameters: { args: '', stdin },
              compilerOptions: { executorRequest: true },
              filters: { execute: true },
            },
          }),
          signal: controller.signal,
        });
        if (!res.ok) continue;
        const data = await res.json();
        const joinLines = (arr?: Array<{ text?: string }>) =>
          Array.isArray(arr) ? arr.map((x) => x?.text ?? '').join('\n') : '';
        const buildCode = data.buildResult?.code ?? 0;
        const buildStderr = joinLines(data.buildResult?.stderr).trim();
        const execStdout = joinLines(data.stdout);
        const execStderr = joinLines(data.stderr).trim();
        if (data.buildResult?.timedOut || data.timedOut) {
          return {
            status: 'error',
            stdout: execStdout,
            stderr: 'Execution timed out.',
            durationMs: Math.round(performance.now() - startTime),
            runtimeLabel: godboltCfg.label,
          };
        }
        if (buildCode !== 0 && !data.didExecute) {
          return {
            status: 'error',
            stdout: '',
            stderr: buildStderr || joinLines(data.buildResult?.stdout).trim() || 'Compilation failed.',
            durationMs: Math.round(performance.now() - startTime),
            runtimeLabel: godboltCfg.label,
          };
        }
        const isSuccess = (data.code ?? 0) === 0;
        return {
          status: isSuccess ? 'success' : 'error',
          stdout: execStdout,
          stderr:
            execStderr ||
            (!isSuccess && (data.code ?? 0) !== 0 ? `Process exited with code ${data.code}` : ''),
          warnings: isSuccess && buildStderr ? buildStderr : undefined,
          durationMs: Math.round(performance.now() - startTime),
          runtimeLabel: godboltCfg.label,
        };
      } catch {
        if (signal?.aborted) return null;
      } finally {
        clearTimeout(timeout);
        signal?.removeEventListener('abort', onExtAbort);
      }
    }
  }

  const wandboxCfg = BROWSER_WANDBOX_COMPILERS[lang];
  if (wandboxCfg) {
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 14000);
    const onExtAbort = () => controller.abort();
    signal?.addEventListener('abort', onExtAbort, { once: true });
    try {
      const res = await fetch('https://wandbox.org/api/compile.json', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          compiler: wandboxCfg.compiler,
          code,
          stdin,
          options: wandboxCfg.options || '',
        }),
        signal: controller.signal,
      });
      if (res.ok) {
        const data = await res.json();
        const compilerErr = String(data.compiler_error || '').trim();
        const programErr = String(data.program_error || '').trim();
        const signalName = data.signal ? String(data.signal).trim() : '';
        const hasStatus = data.status !== undefined && data.status !== null && String(data.status) !== '';
        const exitCode = hasStatus ? Number(data.status) : signalName ? 1 : 0;
        const isSuccess = exitCode === 0 && !signalName;
        return {
          status: isSuccess ? 'success' : 'error',
          stdout: String(data.program_output || ''),
          stderr: isSuccess
            ? programErr
            : [
                compilerErr,
                programErr,
                signalName ? `Terminated by signal: ${signalName}` : '',
                !compilerErr && !programErr && !signalName && exitCode !== 0
                  ? `Process exited with code ${exitCode}`
                  : '',
              ]
                .filter(Boolean)
                .join('\n')
                .trim(),
          warnings: isSuccess && compilerErr ? compilerErr : undefined,
          durationMs: Math.round(performance.now() - startTime),
          runtimeLabel: wandboxCfg.label,
        };
      }
    } catch {
      // handled below
    } finally {
      clearTimeout(timeout);
      signal?.removeEventListener('abort', onExtAbort);
    }
  }

  return null;
}

/**
 * Primary compiled/system language runner: uses Aether server `/api/code/run` (local GCC/Python3/SQLite3/Bash + Godbolt cascade),
 * with transparent client fallback only on static-only deployments.
 */
async function runViaBackendAndRemote(
  lang: string,
  code: string,
  options?: RunCodeOptions
): Promise<CodeRunResult> {
  const startTime = performance.now();
  const runtimeLabel = RUNTIME_FRIENDLY_NAMES[lang] || lang.toUpperCase();
  const stdin = options?.stdin || '';
  const stdinEmptyHint = !stdin.trim() && codeNeedsStdin(code, lang);

  options?.onStatus?.(`Compiling & running with ${runtimeLabel}...`);

  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 25000);
  const onExternalAbort = () => controller.abort();
  options?.signal?.addEventListener('abort', onExternalAbort, { once: true });

  try {
    const res = await fetch('/api/code/run', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ language: lang, code, stdin }),
      signal: controller.signal,
    });

    const contentType = (res.headers.get('content-type') || '').toLowerCase();
    if (res.ok && contentType.includes('application/json')) {
      const data = (await res.json()) as {
        status?: 'success' | 'error';
        stdout?: string;
        stderr?: string;
        warnings?: string;
        durationMs?: number;
        runtimeLabel?: string;
      };
      return {
        status: data.status === 'success' ? 'success' : 'error',
        stdout: data.stdout || '',
        stderr: data.stderr || '',
        warnings: data.warnings || undefined,
        stdinEmptyHint,
        durationMs: typeof data.durationMs === 'number' ? data.durationMs : Math.round(performance.now() - startTime),
        runtimeLabel: data.runtimeLabel || runtimeLabel,
      };
    }

    // Non-JSON / static deployment fallback (e.g. standalone Vite static hosting without server.ts)
    if (!options?.signal?.aborted) {
      const fallbackRes = await runViaBrowserFallbacks(lang, code, stdin, startTime, options?.signal);
      if (fallbackRes) {
        return { ...fallbackRes, stdinEmptyHint };
      }
    }

    return {
      status: 'error',
      stdout: '',
      stderr: options?.signal?.aborted
        ? 'Execution stopped by user.'
        : `${runtimeLabel} runtime is temporarily unavailable. Check your connection and try again.`,
      durationMs: Math.round(performance.now() - startTime),
      runtimeLabel,
    };
  } catch {
    if (options?.signal?.aborted) {
      return {
        status: 'error',
        stdout: '',
        stderr: 'Execution stopped by user.',
        durationMs: Math.round(performance.now() - startTime),
        runtimeLabel,
      };
    }

    const fallbackRes = await runViaBrowserFallbacks(lang, code, stdin, startTime, options?.signal);
    if (fallbackRes) {
      return { ...fallbackRes, stdinEmptyHint };
    }

    return {
      status: 'error',
      stdout: '',
      stderr: `Unable to execute ${runtimeLabel} right now. Ensure the Aether backend or internet connection is active and retry.`,
      durationMs: Math.round(performance.now() - startTime),
      runtimeLabel,
    };
  } finally {
    clearTimeout(timeout);
    options?.signal?.removeEventListener('abort', onExternalAbort);
  }
}

/**
 * Main entry point: runs a code snippet in the appropriate sandboxed runtime.
 */
export async function runCodeSnippet(
  code: string,
  language: string,
  options?: RunCodeOptions
): Promise<CodeRunResult> {
  const startTime = performance.now();
  const raw = (language || 'python').toLowerCase().trim();
  const lang =
    raw === 'py'
      ? 'python'
      : raw === 'js' || raw === 'jsx'
      ? 'javascript'
      : raw === 'ts' || raw === 'tsx'
      ? 'typescript'
      : raw === 'c++' || raw === 'cc' || raw === 'cxx'
      ? 'cpp'
      : raw === 'sh' || raw === 'shell' || raw === 'zsh'
      ? 'bash'
      : raw === 'sqlite'
      ? 'sql'
      : raw === 'md'
      ? 'markdown'
      : raw;

  if (!code.trim()) {
    return {
      status: 'error',
      stdout: '',
      stderr: 'Nothing to run — enter some code first.',
      durationMs: 0,
      runtimeLabel: lang.toUpperCase(),
    };
  }

  const needsEmptyStdin = !(options?.stdin || '').trim() && codeNeedsStdin(code, lang);

  if (lang === 'javascript') {
    const usesNodeStdin = /\b(readline|process\.stdin)\b/.test(code);
    if (!usesNodeStdin) {
      options?.onStatus?.('Running JavaScript...');
      const res = await runJavaScriptInWorker(code, 'JavaScript (V8 Worker)', options);
      return needsEmptyStdin && res.status !== 'needs_input' ? { ...res, stdinEmptyHint: true } : res;
    }
    return runViaBackendAndRemote('javascript', code, options);
  }

  if (lang === 'typescript') {
    options?.onStatus?.('Transpiling & running TypeScript...');
    const transpiled = transpileTypeScriptLite(code);
    const res = await runJavaScriptInWorker(transpiled, 'TypeScript (Worker)', options);
    return needsEmptyStdin && res.status !== 'needs_input' ? { ...res, stdinEmptyHint: true } : res;
  }

  if (lang === 'python') {
    // Prefer low-latency local Python 3 backend runtime when server is available,
    // transparently falling back to Pyodide WebAssembly Worker on offline / static deploys.
    if (!options?.interactiveStdin) {
      const res = await runViaBackendAndRemote('python', code, options);
      if (!/runtime is temporarily unavailable|Unable to execute/i.test(res.stderr || '')) {
        return res;
      }
    }
    const res = await runPythonInWorker(code, options);
    return needsEmptyStdin && res.status !== 'needs_input' ? { ...res, stdinEmptyHint: true } : res;
  }

  if (lang === 'json') {
    try {
      const parsed = JSON.parse(code);
      const formatted = JSON.stringify(parsed, null, 2);
      const summary = Array.isArray(parsed)
        ? `Valid JSON Array (${parsed.length} items)`
        : parsed && typeof parsed === 'object'
        ? `Valid JSON Object (${Object.keys(parsed).length} keys)`
        : `Valid JSON (${typeof parsed})`;
      return {
        status: 'success',
        stdout: formatted,
        stderr: '',
        returnValue: summary,
        durationMs: Math.round(performance.now() - startTime),
        runtimeLabel: 'JSON Validator',
      };
    } catch (err) {
      return {
        status: 'error',
        stdout: '',
        stderr: err instanceof Error ? err.message : 'Invalid JSON syntax.',
        durationMs: Math.round(performance.now() - startTime),
        runtimeLabel: 'JSON Validator',
      };
    }
  }

  if (lang === 'html') {
    return {
      status: 'success',
      stdout: '',
      stderr: '',
      htmlPreview: code,
      durationMs: Math.round(performance.now() - startTime),
      runtimeLabel: 'HTML Live Preview',
    };
  }

  if (lang === 'css') {
    const previewDoc = `<!doctype html><html><head><style>body{margin:16px;font-family:system-ui,-apple-system,sans-serif;color:#0f172a;background:#f8fafc;}${code}</style></head><body><div class="container card box preview"><h1>CSS Preview Heading</h1><p>Sample paragraph styled with your CSS rules.</p><button>Sample Button</button></div></body></html>`;
    return {
      status: 'success',
      stdout: '',
      stderr: '',
      htmlPreview: previewDoc,
      durationMs: Math.round(performance.now() - startTime),
      runtimeLabel: 'CSS Live Preview',
    };
  }

  if (lang === 'markdown') {
    return {
      status: 'success',
      stdout: code,
      stderr: '',
      durationMs: Math.round(performance.now() - startTime),
      runtimeLabel: 'Markdown',
    };
  }

  if (lang === 'cuda') {
    return {
      status: 'error',
      stdout: '',
      stderr: 'CUDA kernels require an NVIDIA GPU runtime and cannot execute in a browser sandbox.',
      durationMs: Math.round(performance.now() - startTime),
      runtimeLabel: 'CUDA',
    };
  }

  return runViaBackendAndRemote(lang, code, options);
}

// ============================================================================
// Live Streaming Interactive Terminal Session (VS Code PTY over HTTP SSE)
// ============================================================================
export interface LiveTerminalEvent {
  type: 'ready' | 'stdout' | 'stderr' | 'needs_input' | 'html_preview' | 'exit';
  sessionId?: string;
  runtimeLabel?: string;
  command?: string;
  interactive?: boolean;
  data?: string;
  pendingPrompt?: string;
  htmlPreview?: string;
  exitCode?: number;
  durationMs?: number;
}

function normalizeRunnerLang(language: string): string {
  const raw = (language || 'python').toLowerCase().trim();
  if (raw === 'py') return 'python';
  if (raw === 'js' || raw === 'jsx') return 'javascript';
  if (raw === 'ts' || raw === 'tsx') return 'typescript';
  if (raw === 'c++' || raw === 'cc' || raw === 'cxx') return 'cpp';
  if (raw === 'sh' || raw === 'shell' || raw === 'zsh') return 'bash';
  if (raw === 'sqlite') return 'sql';
  if (raw === 'md') return 'markdown';
  return raw;
}

export async function sendInteractiveSessionInput(
  sessionId: string,
  payload: { data?: string; eof?: boolean }
): Promise<boolean> {
  try {
    const res = await fetch(`/api/code/session/${encodeURIComponent(sessionId)}/stdin`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    });
    return res.ok;
  } catch {
    return false;
  }
}

export async function killInteractiveSession(sessionId: string): Promise<void> {
  try {
    await fetch(`/api/code/session/${encodeURIComponent(sessionId)}/kill`, {
      method: 'POST',
    });
  } catch {
    // ignore cleanup error
  }
}

export async function runLiveTerminalSession(
  code: string,
  language: string,
  callbacks: {
    onEvent: (ev: LiveTerminalEvent) => void;
    signal?: AbortSignal;
    stdin?: string;
  }
): Promise<void> {
  const lang = normalizeRunnerLang(language);
  const startTime = performance.now();

  if (!code.trim()) {
    callbacks.onEvent({
      type: 'stderr',
      data: 'Nothing to run — enter some code first.\n',
    });
    callbacks.onEvent({
      type: 'exit',
      exitCode: 1,
      durationMs: 0,
      runtimeLabel: lang.toUpperCase(),
    });
    return;
  }

  // Client-native instant languages & browser-worker JS/TS (unless using Node readline/process.stdin)
  const usesNodeStdin = lang === 'javascript' && /\b(readline|process\.stdin)\b/.test(code);
  const isBrowserNative =
    lang === 'html' ||
    lang === 'css' ||
    lang === 'json' ||
    lang === 'markdown' ||
    lang === 'cuda' ||
    lang === 'typescript' ||
    (lang === 'javascript' && !usesNodeStdin);

  if (isBrowserNative) {
    const res = await runCodeSnippet(code, lang, {
      stdin: callbacks.stdin || '',
      interactiveStdin: callbacks.stdin === undefined,
      signal: callbacks.signal,
    });
    if (res.htmlPreview) {
      callbacks.onEvent({
        type: 'html_preview',
        htmlPreview: res.htmlPreview,
        runtimeLabel: res.runtimeLabel,
        durationMs: res.durationMs,
      });
      callbacks.onEvent({
        type: 'exit',
        exitCode: 0,
        durationMs: res.durationMs,
        runtimeLabel: res.runtimeLabel,
      });
      return;
    }
    if (res.stdout) {
      callbacks.onEvent({
        type: 'stdout',
        data: res.stdout.endsWith('\n') ? res.stdout : `${res.stdout}\n`,
      });
    }
    if (res.returnValue) {
      callbacks.onEvent({
        type: 'stdout',
        data: `=> ${res.returnValue}\n`,
      });
    }
    if (res.warnings) {
      callbacks.onEvent({
        type: 'stderr',
        data: `${res.warnings}\n`,
      });
    }
    if (res.stderr) {
      callbacks.onEvent({
        type: 'stderr',
        data: res.stderr.endsWith('\n') ? res.stderr : `${res.stderr}\n`,
      });
    }
    if (res.status === 'needs_input') {
      callbacks.onEvent({
        type: 'needs_input',
        pendingPrompt: res.pendingPrompt ?? '',
        runtimeLabel: res.runtimeLabel,
        durationMs: res.durationMs,
      });
      return;
    }
    callbacks.onEvent({
      type: 'exit',
      exitCode: res.status === 'success' ? 0 : 1,
      durationMs: res.durationMs,
      runtimeLabel: res.runtimeLabel,
    });
    return;
  }

  // Primary path: Live Streaming Server PTY Session (Python 3, C, C++, Bash, Node, SQL, Rust, Go)
  let sessionId = '';
  const controller = new AbortController();
  const onExternalAbort = () => {
    if (sessionId) {
      void killInteractiveSession(sessionId);
    }
    controller.abort();
  };
  if (callbacks.signal) {
    if (callbacks.signal.aborted) {
      callbacks.onEvent({
        type: 'exit',
        exitCode: 130,
        durationMs: 0,
        runtimeLabel: lang.toUpperCase(),
      });
      return;
    }
    callbacks.signal.addEventListener('abort', onExternalAbort, { once: true });
  }

  try {
    const res = await fetch('/api/code/session/start', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ language: lang, code }),
      signal: controller.signal,
    });

    const contentType = (res.headers.get('content-type') || '').toLowerCase();
    if (res.ok && contentType.includes('text/event-stream') && res.body) {
      const reader = res.body.getReader();
      const decoder = new TextDecoder();
      let buffer = '';
      let sawExit = false;

      while (true) {
        const { done, value } = await reader.read();
        if (done) break;
        buffer += decoder.decode(value, { stream: true });
        const events = buffer.split('\n\n');
        buffer = events.pop() || '';

        for (const chunk of events) {
          const dataLines = chunk
            .split('\n')
            .filter((line) => line.startsWith('data:'))
            .map((line) => line.slice(5).trim());
          if (!dataLines.length) continue;
          const jsonStr = dataLines.join('\n');
          try {
            const ev = JSON.parse(jsonStr) as LiveTerminalEvent;
            if (ev.type === 'ready' && ev.sessionId) {
              sessionId = ev.sessionId;
            }
            if (ev.type === 'exit') {
              sawExit = true;
            }
            callbacks.onEvent(ev);
          } catch {
            // ignore malformed frame
          }
        }
      }

      if (!sawExit) {
        callbacks.onEvent({
          type: 'exit',
          exitCode: 0,
          durationMs: Math.round(performance.now() - startTime),
          runtimeLabel: RUNTIME_FRIENDLY_NAMES[lang] || lang.toUpperCase(),
        });
      }
      return;
    }
  } catch (err) {
    if (callbacks.signal?.aborted || (err instanceof Error && err.name === 'AbortError')) {
      callbacks.onEvent({
        type: 'stderr',
        data: '^C\n',
      });
      callbacks.onEvent({
        type: 'exit',
        exitCode: 130,
        durationMs: Math.round(performance.now() - startTime),
        runtimeLabel: RUNTIME_FRIENDLY_NAMES[lang] || lang.toUpperCase(),
      });
      return;
    }
    // Fall through to static fallback below if backend streaming endpoint unavailable
  } finally {
    callbacks.signal?.removeEventListener('abort', onExternalAbort);
  }

  // Static deployment fallback (Pyodide for Python; Godbolt/Wandbox for compiled)
  const fallbackRes =
    lang === 'python'
      ? await runPythonInWorker(code, {
          stdin: callbacks.stdin || '',
          interactiveStdin: true,
          signal: callbacks.signal,
        })
      : await runCodeSnippet(code, lang, {
          stdin: callbacks.stdin || '',
          interactiveStdin: true,
          signal: callbacks.signal,
        });

  if (fallbackRes.stdout) {
    callbacks.onEvent({
      type: 'stdout',
      data: fallbackRes.stdout.endsWith('\n') ? fallbackRes.stdout : `${fallbackRes.stdout}\n`,
    });
  }
  if (fallbackRes.stderr) {
    callbacks.onEvent({
      type: 'stderr',
      data: fallbackRes.stderr.endsWith('\n') ? fallbackRes.stderr : `${fallbackRes.stderr}\n`,
    });
  }
  if (fallbackRes.status === 'needs_input') {
    callbacks.onEvent({
      type: 'needs_input',
      pendingPrompt: fallbackRes.pendingPrompt ?? '',
      runtimeLabel: fallbackRes.runtimeLabel,
      durationMs: fallbackRes.durationMs,
    });
    return;
  }
  callbacks.onEvent({
    type: 'exit',
    exitCode: fallbackRes.status === 'success' ? 0 : 1,
    durationMs: fallbackRes.durationMs,
    runtimeLabel: fallbackRes.runtimeLabel,
  });
}

// ============================================================================
// Hidden Test Case Batch Evaluator (For Source FAQ Coding Challenges)
// ============================================================================
export interface EvaluatedTestCaseResult {
  index: number;
  input: string;
  expectedOutput: string;
  actualOutput: string;
  passed: boolean;
  stderr?: string;
  timedOut?: boolean;
}

export interface CodingTestCaseEvaluation {
  total: number;
  passedCount: number;
  compileError?: string;
  runtimeLabel: string;
  durationMs: number;
  cases: EvaluatedTestCaseResult[];
}

export function normalizeCodeTestOutput(output: string): string {
  return String(output || '')
    .replace(/\r\n/g, '\n')
    .split('\n')
    .map((line) => line.replace(/[ \t]+$/g, ''))
    .join('\n')
    .trim();
}

export async function evaluateCodeAgainstTestCases(
  code: string,
  language: string,
  testCases: Array<{ input: string; expectedOutput: string }>,
  onProgress?: (completed: number, total: number) => void
): Promise<CodingTestCaseEvaluation> {
  const startTime = performance.now();
  const lang = normalizeRunnerLang(language);
  const runtimeLabel = RUNTIME_FRIENDLY_NAMES[lang] || lang.toUpperCase();
  const boundedCases = testCases.slice(0, 20);

  if (!code.trim()) {
    return {
      total: boundedCases.length,
      passedCount: 0,
      compileError: 'Solution editor is empty — write your code before running test cases.',
      runtimeLabel,
      durationMs: 0,
      cases: [],
    };
  }

  // Client-native JS/TS fast evaluation in V8 Worker
  if (lang === 'javascript' || lang === 'typescript') {
    const cases: EvaluatedTestCaseResult[] = [];
    for (let idx = 0; idx < boundedCases.length; idx += 1) {
      const tc = boundedCases[idx];
      const res = await runCodeSnippet(code, lang, { stdin: tc.input || '' });
      const actual = normalizeCodeTestOutput(res.stdout || res.returnValue || '');
      const expected = normalizeCodeTestOutput(tc.expectedOutput);
      cases.push({
        index: idx + 1,
        input: tc.input,
        expectedOutput: tc.expectedOutput,
        actualOutput: actual,
        passed: res.status === 'success' && actual === expected,
        stderr: res.stderr || undefined,
        timedOut: /timed out/i.test(res.stderr || ''),
      });
      onProgress?.(idx + 1, boundedCases.length);
    }
    return {
      total: boundedCases.length,
      passedCount: cases.filter((c) => c.passed).length,
      runtimeLabel,
      durationMs: Math.round(performance.now() - startTime),
      cases,
    };
  }

  // Compiled & server languages: try single-compile batch endpoint first
  try {
    const res = await fetch('/api/code/evaluate', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        language: lang,
        code,
        testCases: boundedCases.map((tc) => ({ input: tc.input || '' })),
      }),
    });
    const contentType = (res.headers.get('content-type') || '').toLowerCase();
    if (res.ok && contentType.includes('application/json')) {
      const data = (await res.json()) as {
        compileError?: string;
        runtimeLabel?: string;
        durationMs?: number;
        results?: Array<{ stdout: string; stderr: string; exitCode: number; timedOut: boolean }>;
      };
      if (data.compileError) {
        return {
          total: boundedCases.length,
          passedCount: 0,
          compileError: data.compileError,
          runtimeLabel: data.runtimeLabel || runtimeLabel,
          durationMs: data.durationMs || Math.round(performance.now() - startTime),
          cases: [],
        };
      }
      const rawResults = Array.isArray(data.results) ? data.results : [];
      const cases: EvaluatedTestCaseResult[] = boundedCases.map((tc, idx) => {
        const r = rawResults[idx];
        const actual = normalizeCodeTestOutput(r?.stdout || '');
        const expected = normalizeCodeTestOutput(tc.expectedOutput);
        return {
          index: idx + 1,
          input: tc.input,
          expectedOutput: tc.expectedOutput,
          actualOutput: actual,
          passed: Boolean(r && r.exitCode === 0 && !r.timedOut && actual === expected),
          stderr: r?.stderr || undefined,
          timedOut: r?.timedOut || false,
        };
      });
      onProgress?.(boundedCases.length, boundedCases.length);
      return {
        total: boundedCases.length,
        passedCount: cases.filter((c) => c.passed).length,
        runtimeLabel: data.runtimeLabel || runtimeLabel,
        durationMs: data.durationMs || Math.round(performance.now() - startTime),
        cases,
      };
    }
  } catch {
    // Static fallback below
  }

  // Fallback per-case runner
  const cases: EvaluatedTestCaseResult[] = [];
  for (let idx = 0; idx < boundedCases.length; idx += 1) {
    const tc = boundedCases[idx];
    const res = await runCodeSnippet(code, lang, { stdin: tc.input || '' });
    const actual = normalizeCodeTestOutput(res.stdout || '');
    const expected = normalizeCodeTestOutput(tc.expectedOutput);
    cases.push({
      index: idx + 1,
      input: tc.input,
      expectedOutput: tc.expectedOutput,
      actualOutput: actual,
      passed: res.status === 'success' && actual === expected,
      stderr: res.stderr || undefined,
      timedOut: /timed out/i.test(res.stderr || ''),
    });
    onProgress?.(idx + 1, boundedCases.length);
  }
  return {
    total: boundedCases.length,
    passedCount: cases.filter((c) => c.passed).length,
    runtimeLabel,
    durationMs: Math.round(performance.now() - startTime),
    cases,
  };
}

