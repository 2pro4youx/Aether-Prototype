// ============================================================================
// Chat Code Detection & Language Resolution for AI Agent Conversations
// Automatically detects unfenced user-pasted code snippets & resolves languages
// without interfering with normal Markdown, LaTeX math, or conversational prose.
// ============================================================================

import { detectCodeLanguage } from './codeRunner';
import { LANGUAGE_THEMES, getLanguageTheme } from './languageThemes';

export interface ResolvedCodeBlockMeta {
  languageId: string;
  displayName: string;
  dotColor: string;
  highlightLang: string;
  runLang: string;
  isRunnable: boolean;
  autoDetected: boolean;
}

const RUNNABLE_LANGUAGES = new Set([
  'python',
  'javascript',
  'typescript',
  'c',
  'cpp',
  'cuda',
  'go',
  'rust',
  'bash',
  'sql',
  'json',
  'html',
  'css',
]);

const EXTENDED_LANGUAGE_META: Record<
  string,
  { name: string; dotColor: string; highlightLang: string }
> = {
  java: { name: 'Java', dotColor: '#f89820', highlightLang: 'java' },
  csharp: { name: 'C#', dotColor: '#9b4f96', highlightLang: 'csharp' },
  php: { name: 'PHP', dotColor: '#8892be', highlightLang: 'php' },
  kotlin: { name: 'Kotlin', dotColor: '#a97bff', highlightLang: 'kotlin' },
  swift: { name: 'Swift', dotColor: '#f05138', highlightLang: 'swift' },
  ruby: { name: 'Ruby', dotColor: '#cc342d', highlightLang: 'ruby' },
  yaml: { name: 'YAML', dotColor: '#cb171e', highlightLang: 'yaml' },
  xml: { name: 'XML', dotColor: '#f59e0b', highlightLang: 'html' },
  diff: { name: 'Diff', dotColor: '#94a3b8', highlightLang: 'plaintext' },
  plaintext: { name: 'Code', dotColor: '#94a3b8', highlightLang: 'plaintext' },
};

export function normalizeLanguageAlias(rawLang?: string): string {
  const normalized = (rawLang || '').toLowerCase().trim();
  if (!normalized) return '';
  if (normalized === 'py' || normalized === 'python3') return 'python';
  if (normalized === 'js' || normalized === 'jsx' || normalized === 'mjs' || normalized === 'cjs')
    return 'javascript';
  if (normalized === 'ts' || normalized === 'tsx') return 'typescript';
  if (
    normalized === 'c++' ||
    normalized === 'cc' ||
    normalized === 'cxx' ||
    normalized === 'hpp'
  ) {
    return 'cpp';
  }
  if (normalized === 'h') return 'c';
  if (normalized === 'cu' || normalized === 'cuh') return 'cuda';
  if (normalized === 'golang') return 'go';
  if (normalized === 'rs') return 'rust';
  if (normalized === 'sh' || normalized === 'shell' || normalized === 'zsh' || normalized === 'console')
    return 'bash';
  if (normalized === 'md') return 'markdown';
  if (normalized === 'cs' || normalized === 'c#') return 'csharp';
  if (normalized === 'kt' || normalized === 'kts') return 'kotlin';
  if (normalized === 'rb') return 'ruby';
  if (normalized === 'yml') return 'yaml';
  if (normalized === 'htm') return 'html';
  if (normalized === 'scss' || normalized === 'sass' || normalized === 'less') return 'css';
  if (normalized === 'sqlite' || normalized === 'mysql' || normalized === 'postgres' || normalized === 'postgresql')
    return 'sql';
  if (normalized === 'txt' || normalized === 'text' || normalized === 'plain') return 'plaintext';
  return normalized;
}

/**
 * Detects language for chat code blocks, covering the 14 studio languages plus
 * widely used languages (Java, C#, PHP, Kotlin, Swift, Ruby) so user code never
 * gets mislabeled as Python.
 */
export function detectChatCodeLanguage(
  code: string
): { language: string; confidence: number } | null {
  const trimmed = (code || '').trim();
  if (trimmed.length < 3) return null;

  // Extended unambiguous language signatures checked before generic fallback
  // Java
  let javaScore = 0;
  if (/\bpublic\s+class\s+[A-Z]\w*/.test(trimmed)) javaScore += 7;
  if (/\bpublic\s+static\s+void\s+main\s*\(/.test(trimmed)) javaScore += 10;
  if (/\bSystem\.out\.print(?:ln)?\s*\(/.test(trimmed)) javaScore += 9;
  if (/\bimport\s+java\.(?:util|io|lang|math|net)\./.test(trimmed)) javaScore += 9;
  if (/\b(?:ArrayList|HashMap|HashSet|LinkedList|Scanner)\s*</.test(trimmed)) javaScore += 5;

  // C#
  let csharpScore = 0;
  if (/\busing\s+System(?:\.\w+)*\s*;/.test(trimmed)) csharpScore += 10;
  if (/\bConsole\.Write(?:Line)?\s*\(/.test(trimmed)) csharpScore += 9;
  if (/\bnamespace\s+[A-Z][\w.]*\s*\{/.test(trimmed)) csharpScore += 6;
  if (/\b(?:static\s+async\s+Task|IEnumerable|Dictionary|List)<[^>]+>/.test(trimmed) && /\b(?:var|string|using)\b/.test(trimmed)) {
    csharpScore += 4;
  }

  // PHP
  let phpScore = 0;
  if (/<\?php\b/i.test(trimmed)) phpScore += 12;
  if (/\$[a-zA-Z_]\w*\s*=[\s\S]*?(?:->|;\s*$)/m.test(trimmed)) phpScore += 6;
  if (/\becho\s+["'$]/.test(trimmed) && /\$[a-zA-Z_]\w*/.test(trimmed)) phpScore += 6;

  // Kotlin
  let kotlinScore = 0;
  if (/\bfun\s+[a-zA-Z_]\w*\s*\([^)]*\)/.test(trimmed)) kotlinScore += 6;
  if (/\bval\s+[a-zA-Z_]\w*\s*(?::|=)/.test(trimmed)) kotlinScore += 4;
  if (/\bprintln\s*\(/.test(trimmed) && /\bfun\s+/.test(trimmed)) kotlinScore += 5;

  // Swift
  let swiftScore = 0;
  if (/\bimport\s+(?:Foundation|SwiftUI|UIKit)\b/.test(trimmed)) swiftScore += 9;
  if (/\bguard\s+let\b/.test(trimmed)) swiftScore += 8;
  if (/\bfunc\s+[a-zA-Z_]\w*\s*\([^)]*\)\s*(?:->\s*[A-Za-z_]\w*)?\s*\{/.test(trimmed) && /\b(?:let|var)\s+\w+/.test(trimmed)) {
    swiftScore += 6;
  }

  // Ruby
  let rubyScore = 0;
  if (/^\s*def\s+[a-z_]\w*(?:\([^)]*\))?\s*$/m.test(trimmed) && /^\s*end\s*$/m.test(trimmed)) {
    rubyScore += 9;
  }
  if (/\bputs\s+["':\w]/.test(trimmed) && (/\bend\b/.test(trimmed) || /\.each\s+do\s*\|/.test(trimmed))) {
    rubyScore += 6;
  }

  const extendedCandidates = [
    { language: 'java', confidence: javaScore },
    { language: 'csharp', confidence: csharpScore },
    { language: 'php', confidence: phpScore },
    { language: 'kotlin', confidence: kotlinScore },
    { language: 'swift', confidence: swiftScore },
    { language: 'ruby', confidence: rubyScore },
  ].sort((a, b) => b.confidence - a.confidence);

  const coreDetected = detectCodeLanguage(trimmed);
  const topExt = extendedCandidates[0];

  if (topExt && topExt.confidence >= 6 && (!coreDetected || topExt.confidence > coreDetected.confidence)) {
    return topExt;
  }

  if (coreDetected) {
    return coreDetected;
  }

  if (topExt && topExt.confidence >= 5) {
    return topExt;
  }

  return null;
}

/**
 * Resolves display name, badge dot color, syntax highlighting family, and runnability
 * for any fenced or auto-detected code block.
 */
export function resolveCodeBlockMeta(code: string, explicitLang?: string): ResolvedCodeBlockMeta {
  const normalizedExplicit = normalizeLanguageAlias(explicitLang);

  if (normalizedExplicit) {
    const studioTheme = LANGUAGE_THEMES[normalizedExplicit];
    if (studioTheme) {
      return {
        languageId: studioTheme.id,
        displayName: studioTheme.name.toUpperCase(),
        dotColor: studioTheme.dotColor,
        highlightLang: studioTheme.id,
        runLang: studioTheme.id,
        isRunnable: RUNNABLE_LANGUAGES.has(studioTheme.id),
        autoDetected: false,
      };
    }

    const ext = EXTENDED_LANGUAGE_META[normalizedExplicit];
    if (ext) {
      return {
        languageId: normalizedExplicit,
        displayName: ext.name.toUpperCase(),
        dotColor: ext.dotColor,
        highlightLang: ext.highlightLang,
        runLang: normalizedExplicit,
        isRunnable: false,
        autoDetected: false,
      };
    }

    return {
      languageId: normalizedExplicit,
      displayName: normalizedExplicit.toUpperCase(),
      dotColor: '#94a3b8',
      highlightLang: normalizedExplicit,
      runLang: normalizedExplicit,
      isRunnable: false,
      autoDetected: false,
    };
  }

  const detected = detectChatCodeLanguage(code);
  if (detected) {
    const studioTheme = LANGUAGE_THEMES[detected.language];
    if (studioTheme) {
      return {
        languageId: studioTheme.id,
        displayName: studioTheme.name.toUpperCase(),
        dotColor: studioTheme.dotColor,
        highlightLang: studioTheme.id,
        runLang: studioTheme.id,
        isRunnable: RUNNABLE_LANGUAGES.has(studioTheme.id),
        autoDetected: true,
      };
    }
    const ext = EXTENDED_LANGUAGE_META[detected.language];
    if (ext) {
      return {
        languageId: detected.language,
        displayName: ext.name.toUpperCase(),
        dotColor: ext.dotColor,
        highlightLang: ext.highlightLang,
        runLang: detected.language,
        isRunnable: false,
        autoDetected: true,
      };
    }
  }

  return {
    languageId: 'plaintext',
    displayName: 'CODE',
    dotColor: '#94a3b8',
    highlightLang: 'plaintext',
    runLang: 'plaintext',
    isRunnable: false,
    autoDetected: false,
  };
}

// ============================================================================
// Line & Block Classification for Unfenced Code in User Chat Messages
// ============================================================================

type LineKind = 'blank' | 'prose' | 'strong-code' | 'weak-code' | 'comment-hash' | 'structural';

const CONVERSATIONAL_START_RE =
  /^(?:please|pls|can\s+you|could\s+you|would\s+you|will\s+you|why\s+(?:does|is|are|did|do|won't|isn't|aren't|doesn't|can't)|how\s+(?:do|does|can|could|to|should|is|are)|what\s+(?:does|is|are|will|happens|if)|when\s+(?:does|is|should)|where\s+(?:does|is|are)|explain|fix|debug|help|check|review|refactor|optimize|convert|translate|write|tell\s+me|show\s+me|here\s+is|here's|this\s+is|i\s+(?:wrote|have|tried|get|got|am\s+getting)|my\s+code|the\s+code|in\s+(?:python|javascript|typescript|js|ts|c\+\+|cpp|c|java|rust|go|sql|html|css|bash))\b/i;

function isConversationalProseLine(line: string): boolean {
  const trimmed = line.trim();
  if (!trimmed) return false;

  // Markdown lists, quotes, headings (non-preprocessor), display math
  if (/^[-*+]\s+\S/.test(trimmed)) return true;
  if (/^\d+[.)]\s+[A-Za-z]/.test(trimmed)) return true;
  if (/^>\s+\S/.test(trimmed)) return true;
  if (/^\$\$/.test(trimmed)) return true;
  if (/^#{1,6}\s+[A-Za-z]/.test(trimmed) && !/^#\s*(?:include|define|ifdef|ifndef|endif|elif|pragma|undef)\b/.test(trimmed) && !/^#!/.test(trimmed)) {
    return true;
  }

  // Starts with conversational phrasing and lacks hard multi-line/block syntax at the end
  if (CONVERSATIONAL_START_RE.test(trimmed)) {
    // Allow explicit code that accidentally starts with a keyword like "while x:" ONLY if it doesn't match CONVERSATIONAL_START_RE
    if (/[?]$/.test(trimmed) && !/\?\s*[^?\s]+\s*:/.test(trimmed)) return true;
    if (/[:.]$/.test(trimmed) && !/[{};]/.test(trimmed) && !/^\s*for\s+.*\s+in\s+.*:/.test(trimmed)) {
      return true;
    }
    // Single-line question mentioning code like "What does console.log(x) do?"
    if (/\b(?:do|mean|return|output|print|work)\s*\?$/i.test(trimmed)) return true;
  }

  // Ends in question mark without ternary or trailing semicolon/brace
  if (/\?$/.test(trimmed) && !/[;{}]/.test(trimmed) && /\s+[a-zA-Z]{2,}\s+/.test(trimmed)) {
    return true;
  }

  return false;
}

function classifyLine(line: string): LineKind {
  const trimmed = line.trim();
  if (!trimmed) return 'blank';

  // Inline backticks in prose like "Use `console.log()` here"
  if (/`[^`\n]+`/.test(trimmed) && !/^`{3,}/.test(trimmed) && isConversationalProseLine(trimmed)) {
    return 'prose';
  }

  if (isConversationalProseLine(trimmed)) {
    return 'prose';
  }

  // Pure structural closers/openers
  if (/^[)\]};,]+$/.test(trimmed) || trimmed === '{') {
    return 'structural';
  }

  // Comments
  if (/^\/\/.*/.test(trimmed) || /^\/\*[\s\S]*$/.test(trimmed) || /^\*\/$/.test(trimmed) || /^<!--.*-->$/.test(trimmed)) {
    return 'weak-code';
  }
  if (/^#(?!#)/.test(trimmed)) {
    if (/^#\s*(?:include|define|ifdef|ifndef|endif|elif|pragma|undef)\b/.test(trimmed) || /^#!/.test(trimmed)) {
      return 'strong-code';
    }
    return 'comment-hash';
  }

  // --- Strong unambiguous code lines ---
  // Function / class / type / interface / package / import / module declarations
  if (
    /^(?:async\s+)?def\s+[a-zA-Z_]\w*\s*\(/.test(trimmed) ||
    /^class\s+[a-zA-Z_]\w*(?:\([^)]*\)|\s+extends\b|\s+implements\b)?\s*[:{]/.test(trimmed) ||
    /^(?:export\s+(?:default\s+)?)?(?:async\s+)?function\s*\*?\s*[a-zA-Z_$]\w*\s*\(/.test(trimmed) ||
    /^(?:export\s+)?(?:const|let|var)\s+(?:\{[^}]+\}|\[[^\]]+\]|[a-zA-Z_$]\w*)\s*(?::\s*[^=]+)?=\s*\S/.test(trimmed) ||
    /^(?:export\s+)?(?:interface|type|enum)\s+[A-Z]\w*(?:\s*<[^>]*>)?\s*(?:=|\{)/.test(trimmed) ||
    /^from\s+[a-zA-Z_][\w.]*\s+import\s+\S/.test(trimmed) ||
    /^import\s+(?:\{[^}]+\}|[*]\s+as\s+\w+|['"][^'"]+['"]|[a-zA-Z_][\w.]*(?:\s+as\s+\w+)?(?:\s*,\s*[a-zA-Z_][\w.]*)*)\s*;?\s*$/.test(trimmed) ||
    /^import\s+.+\s+from\s+['"][^'"]+['"]\s*;?\s*$/.test(trimmed) ||
    /^(?:pub\s+)?fn\s+[a-zA-Z_]\w*(?:\s*<[^>]*>)?\s*\(/.test(trimmed) ||
    /^func\s+(?:\([^)]+\)\s*)?[a-zA-Z_]\w*\s*\(/.test(trimmed) ||
    /^(?:package|namespace)\s+[a-zA-Z_][\w.]*\s*[{;]?\s*$/.test(trimmed) ||
    /^using\s+(?:namespace\s+[a-zA-Z_]\w*|System(?:\.\w+)*)\s*;/.test(trimmed) ||
    /^(?:public|private|protected)\s+(?:static\s+)?(?:async\s+)?(?:class|interface|enum|void|int|long|double|float|boolean|bool|char|String|string|Task|[A-Z]\w*(?:<[^>]+>)?)\s+[a-zA-Z_]\w*/.test(trimmed) ||
    /^(?:__global__|__device__|__host__)\s+/.test(trimmed) ||
    /^(?:int|void|char|float|double|long|short|unsigned|size_t|bool|auto|std::\w+|vector<[^>]+>)\s+[*&]*[a-zA-Z_]\w*\s*(?:\(|=|\[|;)/.test(trimmed)
  ) {
    return 'strong-code';
  }

  // Control flow with explicit code syntax
  if (
    /^(?:if|elif|else\s+if|for|while|switch|catch|match)\s*\(.*\)\s*(?:\{|;\s*$)/.test(trimmed) ||
    /^(?:for\s+[\w,\s()]+\s+in\s+\S.*|while\s+(?:True|False|\S.*[<>=!]=?\S.*|\S+\(.*\))|elif\s+\S.*|with\s+\S.*\s+as\s+\w+|try|except(?:\s+\S.*)?|finally|else)\s*:\s*$/.test(trimmed) ||
    /^(?:for\s+[\w,\s()]+\s+in\s+\S.*:\s*\S+|def\s+\w+\([^)]*\)\s*:\s*\S+)/.test(trimmed) ||
    /^(?:else|try|finally|do)\s*\{?\s*$/.test(trimmed)
  ) {
    return 'strong-code';
  }

  // Standard print / IO / logging statements & system calls
  if (
    /^(?:console\.(?:log|warn|error|info|dir|table)|System\.out\.print(?:ln)?|Console\.Write(?:Line)?|fmt\.(?:Print|Println|Printf|Sprintf)|println!|eprintln!|printf|scanf|fgets|print)\s*\(/.test(trimmed) ||
    /^(?:std::(?:cout|cin|cerr)|cout|cin)\s*(?:<<|>>)/.test(trimmed)
  ) {
    return 'strong-code';
  }

  // Standalone function/method call like solve(arr); or obj.method(x) (require no space before '(' or chained dot or trailing ;)
  if (
    /^[a-zA-Z_$][\w$]*(?:\.[a-zA-Z_$][\w$]*|\[\S+\])*\([^)\n]*\)\s*;\s*$/.test(trimmed) ||
    /^[a-zA-Z_$][\w$]*\.[a-zA-Z_$][\w$]*\([^)\n]*\)\s*$/.test(trimmed)
  ) {
    return 'strong-code';
  }

  // SQL statements
  if (
    /^(?:SELECT\b.*\bFROM\b|INSERT\s+INTO\b|UPDATE\s+\w+\s+SET\b|DELETE\s+FROM\b|CREATE\s+(?:TABLE|VIEW|INDEX|DATABASE)\b|ALTER\s+TABLE\b|DROP\s+(?:TABLE|VIEW|INDEX)\b|WITH\s+\w+\s+AS\s*\()/i.test(
      trimmed
    )
  ) {
    return 'strong-code';
  }

  // HTML / XML / CSS
  if (
    /^<!DOCTYPE\s+html>/i.test(trimmed) ||
    /^<\?php\b/i.test(trimmed) ||
    /^<(?:html|head|body|div|section|main|header|footer|nav|ul|ol|li|table|thead|tbody|tr|td|th|form|button|input|textarea|select|script|style|span|p|a|img|h[1-6]|svg|path)\b[^>\n]*>(?:.*<\/\w+>)?\s*$/i.test(
      trimmed
    ) ||
    /^<\/(?:html|head|body|div|section|main|header|footer|nav|ul|ol|li|table|thead|tbody|tr|td|th|form|button|script|style|span|p|a|h[1-6]|svg)>\s*$/i.test(
      trimmed
    ) ||
    /^(?:@media|@keyframes|@import|:root\s*\{|[.#][a-zA-Z][\w-]*\s*\{)/.test(trimmed)
  ) {
    return 'strong-code';
  }

  // Arrow functions, chained calls, statements ending in ; or opening {
  if (
    /=>\s*(?:\{|[\w(\['"`<])/.test(trimmed) ||
    /^[a-zA-Z_$][\w$.\[\]]*\s*(?:\+\+|--|[+\-*/%&|^]?=\s*\S|:=)\s*.*;\s*$/.test(trimmed) ||
    /^(?:return|throw|raise|yield)\s+[^;\n]+;\s*$/.test(trimmed) ||
    /^[a-zA-Z_][\w.:<>\[\]]*\s*\{$/.test(trimmed)
  ) {
    return 'strong-code';
  }

  // Single-line JSON object / array
  if (
    ((trimmed.startsWith('{') && trimmed.endsWith('}')) ||
      (trimmed.startsWith('[') && trimmed.endsWith(']'))) &&
    trimmed.length >= 6
  ) {
    try {
      const parsed = JSON.parse(trimmed);
      if (parsed && typeof parsed === 'object' && (!Array.isArray(parsed) || parsed.length >= 2 || trimmed.includes('{'))) {
        return 'strong-code';
      }
    } catch {
      // not valid JSON
    }
  }

  // Bash commands (strictly valid CLI tokens, never English sentences)
  if (
    /^(?:sudo\s+|export\s+[A-Z_]\w*=|npm\s+(?:install|run|test|build)|yarn\s+|pnpm\s+|pip3?\s+install|git\s+(?:clone|status|commit|push|pull|checkout|branch|merge|diff|log|add)|docker\s+(?:run|build|ps|compose)|kubectl\s+|curl\s+-|chmod\s+[+0-7]|mkdir\s+-p|rm\s+-rf|echo\s+["'$])/.test(
      trimmed
    )
  ) {
    return 'strong-code';
  }

  // --- Weak code lines (only grouped when adjacent to / inside a real code block) ---
  const isIndented = /^(?: {2,}|\t)/.test(line);
  if (
    /^(?:return|break|continue|pass|raise|throw)\b/.test(trimmed) &&
    (isIndented || /[;()[\]{}.]/.test(trimmed) || trimmed.split(/\s+/).length <= 4)
  ) {
    return 'weak-code';
  }
  if (/^[a-zA-Z_$][\w$.\[\]()]*\s*(?:[+\-*/%&|^]?=|:=)\s*\S/.test(trimmed) && (isIndented || /[()[\]{}'"`<>.,;]/.test(trimmed) || !/\s{1}[a-z]{3,}\s+[a-z]{3,}/.test(trimmed))) {
    return 'weak-code';
  }
  if (isIndented && (/[;{}()[\]=<>]/.test(trimmed) || /^\.\w+\(/.test(trimmed))) {
    return 'weak-code';
  }
  if (/;\s*$/.test(trimmed) && !/\s+[a-zA-Z]{2,}\s+[a-zA-Z]{2,}\s+[a-zA-Z]{2,}\s+[a-zA-Z]{2,}/.test(trimmed)) {
    return 'weak-code';
  }
  if (/^@(?:[a-zA-Z_][\w.]*(?:\([^)]*\))?)\s*$/.test(trimmed)) {
    return 'weak-code';
  }

  return 'prose';
}

function chooseSafeFence(codeBody: string): string {
  let maxTicks = 2;
  const matches = codeBody.match(/`{3,}/g);
  if (matches) {
    for (const m of matches) {
      if (m.length > maxTicks) maxTicks = m.length;
    }
  }
  return '`'.repeat(maxTicks + 1);
}

function transformUnfencedSegment(segment: string): string {
  const trimmedWhole = segment.trim();
  if (!trimmedWhole) return segment;

  // Fast whole-segment valid JSON detection
  if (
    (trimmedWhole.startsWith('{') && trimmedWhole.endsWith('}')) ||
    (trimmedWhole.startsWith('[') && trimmedWhole.endsWith(']'))
  ) {
    try {
      const parsed = JSON.parse(trimmedWhole);
      if (
        parsed &&
        typeof parsed === 'object' &&
        (!Array.isArray(parsed) || parsed.length >= 2 || trimmedWhole.includes('{') || trimmedWhole.includes('\n'))
      ) {
        const fence = chooseSafeFence(trimmedWhole);
        return `${fence}json\n${trimmedWhole}\n${fence}`;
      }
    } catch {
      // fall through to line scanner
    }
  }

  const lines = segment.split('\n');
  const kinds: LineKind[] = lines.map(classifyLine);

  // Also protect balanced HTML/XML/CSS/JSON multi-line blocks inside mixed segments
  // by scanning contiguous candidate runs
  const isCodeLikeKind = (k: LineKind) =>
    k === 'strong-code' || k === 'weak-code' || k === 'structural';

  // Forward/backward pass to resolve comment-hash (# comment) lines adjacent to real code
  for (let i = 0; i < lines.length; i++) {
    if (kinds[i] !== 'comment-hash') continue;
    let hasCodeNeighbor = false;
    for (let j = i - 1; j >= 0 && j >= i - 2; j--) {
      if (kinds[j] === 'blank' || kinds[j] === 'comment-hash') continue;
      if (isCodeLikeKind(kinds[j])) hasCodeNeighbor = true;
      break;
    }
    if (!hasCodeNeighbor) {
      for (let j = i + 1; j < lines.length && j <= i + 2; j++) {
        if (kinds[j] === 'blank' || kinds[j] === 'comment-hash') continue;
        if (kinds[j] === 'strong-code' || kinds[j] === 'weak-code') hasCodeNeighbor = true;
        break;
      }
    }
    kinds[i] = hasCodeNeighbor ? 'weak-code' : 'prose';
  }

  // Group runs of code lines, bridging blank lines when both sides are code or brace depth > 0
  interface Run {
    start: number;
    end: number;
  }
  const runs: Run[] = [];
  let i = 0;

  while (i < lines.length) {
    if (!isCodeLikeKind(kinds[i])) {
      i++;
      continue;
    }

    const start = i;
    let lastCodeIdx = i;
    let braceBalance = 0;
    let htmlTagBalance = 0;

    const countBraces = (s: string) => {
      let delta = 0;
      let quote: string | null = null;
      for (let idx = 0; idx < s.length; idx++) {
        const ch = s[idx];
        if (quote) {
          if (ch === '\\') {
            idx++;
          } else if (ch === quote) {
            quote = null;
          }
          continue;
        }
        if (ch === '"' || ch === "'" || ch === '`') {
          quote = ch;
        } else if (ch === '{') {
          delta++;
        } else if (ch === '}') {
          delta--;
        }
      }
      return delta;
    };

    const countHtmlTagDelta = (s: string) => {
      const t = s.trim();
      if (!t.startsWith('<')) return 0;
      const opens = (t.match(/<(?:html|head|body|div|section|main|header|footer|nav|ul|ol|li|table|thead|tbody|tr|td|th|form|button|select|script|style|span|p|a|h[1-6]|svg)\b[^>]*>/gi) || [])
        .filter((tag) => !tag.endsWith('/>')).length;
      const closes = (t.match(/<\/(?:html|head|body|div|section|main|header|footer|nav|ul|ol|li|table|thead|tbody|tr|td|th|form|button|select|script|style|span|p|a|h[1-6]|svg)>/gi) || []).length;
      return opens - closes;
    };

    braceBalance += countBraces(lines[i]);
    htmlTagBalance += countHtmlTagDelta(lines[i]);
    i++;

    while (i < lines.length) {
      const k = kinds[i];
      if (isCodeLikeKind(k)) {
        braceBalance += countBraces(lines[i]);
        htmlTagBalance = Math.max(0, htmlTagBalance + countHtmlTagDelta(lines[i]));
        lastCodeIdx = i;
        i++;
        continue;
      }

      if (k === 'blank') {
        // Look ahead past consecutive blank lines
        let nextNonBlank = i + 1;
        while (nextNonBlank < lines.length && kinds[nextNonBlank] === 'blank') {
          nextNonBlank++;
        }
        if (
          nextNonBlank < lines.length &&
          isCodeLikeKind(kinds[nextNonBlank]) &&
          (nextNonBlank - i <= 2 || braceBalance > 0 || htmlTagBalance > 0)
        ) {
          i = nextNonBlank;
          continue;
        }
        break;
      }

      // If we are strictly inside an unclosed `{ ... }` or `<tag>...</tag>` block, keep inner lines attached
      if ((braceBalance > 0 || htmlTagBalance > 0) && !isConversationalProseLine(lines[i])) {
        const trimmedLine = lines[i].trim();
        if (trimmedLine.length > 0 && !/\?\s*$/.test(trimmedLine)) {
          braceBalance += countBraces(lines[i]);
          htmlTagBalance = Math.max(0, htmlTagBalance + countHtmlTagDelta(lines[i]));
          lastCodeIdx = i;
          i++;
          continue;
        }
      }

      break;
    }

    runs.push({ start, end: lastCodeIdx });
  }

  if (runs.length === 0) return segment;

  // Validate and splice fenced blocks into output
  const outParts: string[] = [];
  let cursor = 0;

  for (const run of runs) {
    const slice = lines.slice(run.start, run.end + 1);
    const blockText = slice.join('\n').replace(/^\n+|\n+$/g, '');
    const sliceKinds = kinds.slice(run.start, run.end + 1);
    const strongCount = sliceKinds.filter((k) => k === 'strong-code').length;
    const nonBlankCount = sliceKinds.filter((k) => k !== 'blank').length;

    const detected = detectChatCodeLanguage(blockText);
    const isValidCodeBlock =
      strongCount >= 1 ||
      (nonBlankCount >= 2 && detected !== null && detected.confidence >= 4);

    if (!isValidCodeBlock || !blockText.trim()) {
      continue;
    }

    // Emit preceding prose lines untouched
    if (run.start > cursor) {
      outParts.push(lines.slice(cursor, run.start).join('\n'));
    }

    // Ensure blank-line separation before & after fence so marked never merges fence into a <p>
    const prevChunk = outParts[outParts.length - 1];
    if (prevChunk && !prevChunk.endsWith('\n')) {
      outParts.push('');
    }

    const langTag = detected?.language || '';
    const fence = chooseSafeFence(blockText);
    outParts.push(`${fence}${langTag}\n${blockText}\n${fence}`);

    if (run.end + 1 < lines.length && lines[run.end + 1].trim() !== '') {
      outParts.push('');
    }

    cursor = run.end + 1;
  }

  if (cursor < lines.length) {
    outParts.push(lines.slice(cursor).join('\n'));
  }

  return outParts.join('\n');
}

/**
 * Automatically detects and fences raw unfenced code blocks in user messages,
 * while preserving existing code fences, inline code spans, LaTeX, and prose.
 */
export function autoFenceUserCode(rawText: string): string {
  if (!rawText || typeof rawText !== 'string') return rawText || '';

  const normalized = rawText.replace(/\r\n?/g, '\n');
  const lines = normalized.split('\n');

  const segments: Array<{ fenced: boolean; text: string }> = [];
  let buf: string[] = [];
  let inFence = false;
  let fenceChar = '';
  let fenceLen = 0;

  const flushBuf = (fenced: boolean) => {
    if (buf.length === 0) return;
    segments.push({ fenced, text: buf.join('\n') });
    buf = [];
  };

  for (const line of lines) {
    if (!inFence) {
      // Standalone single-line fenced snippet like ```console.log("hi")```
      const singleLineFence = line.match(/^[ \t]*(`{3,}|~{3,})([^\n`~]+)\1[ \t]*$/);
      if (singleLineFence) {
        flushBuf(false);
        const body = singleLineFence[2].trim();
        const detected = detectChatCodeLanguage(body);
        const fence = singleLineFence[1];
        segments.push({
          fenced: true,
          text: `${fence}${detected?.language || ''}\n${body}\n${fence}`,
        });
        continue;
      }

      const openMatch = line.match(/^[ \t]*(`{3,}|~{3,})(.*)$/);
      if (openMatch) {
        flushBuf(false);
        inFence = true;
        fenceChar = openMatch[1][0];
        fenceLen = openMatch[1].length;
        buf.push(line.trimStart());
        continue;
      }

      buf.push(line);
    } else {
      const closeRe = new RegExp(`^[ \\t]*\\${fenceChar}{${fenceLen},}[ \\t]*$`);
      if (closeRe.test(line)) {
        buf.push(line.trim());
        flushBuf(true);
        inFence = false;
        fenceChar = '';
        fenceLen = 0;
      } else {
        buf.push(line);
      }
    }
  }

  if (inFence) {
    // Auto-close unclosed user fence at EOF so marked renders it cleanly
    buf.push(fenceChar.repeat(fenceLen));
    flushBuf(true);
  } else {
    flushBuf(false);
  }

  return segments
    .map((seg) => (seg.fenced ? seg.text : transformUnfencedSegment(seg.text)))
    .join('\n');
}

export function getFallbackThemeColor(lang?: string): string {
  const norm = normalizeLanguageAlias(lang);
  if (norm && LANGUAGE_THEMES[norm]) {
    return getLanguageTheme(norm).dotColor;
  }
  if (norm && EXTENDED_LANGUAGE_META[norm]) {
    return EXTENDED_LANGUAGE_META[norm].dotColor;
  }
  return '#94a3b8';
}
