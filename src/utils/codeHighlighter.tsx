import React, { useRef, useState, useMemo, useEffect, useCallback } from 'react';
import { motion, AnimatePresence } from 'motion/react';
import {
  Copy,
  Check,
  Code2,
  Play,
  Square,
  Terminal,
  Sparkles,
  X,
  Loader2,
  Trash2,
} from 'lucide-react';
import { SUPPORTED_LANGUAGES, getLanguageTheme } from './languageThemes';
import {
  detectCodeLanguage,
  runLiveTerminalSession,
  sendInteractiveSessionInput,
  killInteractiveSession,
} from './codeRunner';

// ============================================================================
// Official VS Code Theme Palettes (Dark+ and Light+)
// ============================================================================
export const VS_CODE_DARK_COLORS = {
  keywordControl: '#c586c0', // Magenta/Purple: if, else, for, return, import, from, try
  keywordDecl: '#569cd6',    // Blue: def, class, function, const, let, var, type
  function: '#dcdcaa',       // Yellow: function/method calls
  type: '#4ec9b0',           // Teal: Classes, Types, Interfaces
  string: '#ce9178',         // Coral/Peach: '...', "..."
  number: '#b5cea8',         // Mint Green: 123, 0.5
  boolean: '#569cd6',        // Blue: True, False, true, false, None, null
  comment: '#6a9955',        // Olive Green: # ..., // ...
  operator: '#d4d4d4',       // Light Gray: +, -, *, =, ->
  punctuation: '#969696',    // Gray: (, ), {, }, [, ]
  variable: '#9cdcfe',       // Sky Blue: parameters, local vars
  property: '#9cdcfe',       // Sky Blue: obj.prop, JSON keys
  decorator: '#dcdcaa',      // Yellow: @decorator
  tag: '#569cd6',            // Blue: <div>
  attribute: '#9cdcfe',      // Sky Blue: className=
  plain: '#d4d4d4',          // Standard code text
};

export const VS_CODE_LIGHT_COLORS = {
  keywordControl: '#af00db', // Purple
  keywordDecl: '#0000ff',    // Blue
  function: '#795e26',       // Warm Brown/Gold
  type: '#267f99',           // Dark Teal
  string: '#a31515',         // Crimson Red
  number: '#098658',         // Emerald Green
  boolean: '#0000ff',        // Blue
  comment: '#008000',        // Forest Green
  operator: '#000000',       // Black/Charcoal
  punctuation: '#6e7781',    // Slate Gray
  variable: '#001080',       // Navy
  property: '#001080',       // Navy
  decorator: '#795e26',      // Gold
  tag: '#800000',            // Maroon
  attribute: '#e50000',      // Red
  plain: '#1f2328',          // Dark Charcoal
};

export type TokenType =
  | 'keywordControl'
  | 'keywordDecl'
  | 'function'
  | 'type'
  | 'string'
  | 'number'
  | 'boolean'
  | 'comment'
  | 'operator'
  | 'punctuation'
  | 'variable'
  | 'property'
  | 'decorator'
  | 'tag'
  | 'attribute'
  | 'plain';

export interface Token {
  type: TokenType;
  text: string;
}

// ============================================================================
// Keywords and Built-ins Sets per Language Family
// ============================================================================
const PYTHON_CONTROL = new Set([
  'if', 'elif', 'else', 'for', 'while', 'break', 'continue', 'return',
  'yield', 'import', 'from', 'as', 'try', 'except', 'finally', 'raise',
  'with', 'async', 'await', 'pass', 'match', 'case', 'in', 'is', 'not',
  'and', 'or', 'assert', 'del'
]);
const PYTHON_DECL = new Set(['def', 'class', 'lambda', 'global', 'nonlocal']);
const PYTHON_CONST = new Set(['True', 'False', 'None']);
const PYTHON_BUILTIN = new Set([
  'print', 'len', 'range', 'enumerate', 'zip', 'map', 'filter', 'sum',
  'min', 'max', 'open', 'super', 'isinstance', 'type', 'list', 'dict',
  'set', 'tuple', 'int', 'float', 'str', 'bool', 'bytes', 'self', 'cls'
]);

const JS_CONTROL = new Set([
  'if', 'else', 'switch', 'case', 'default', 'for', 'while', 'do',
  'break', 'continue', 'return', 'yield', 'throw', 'try', 'catch',
  'finally', 'import', 'export', 'from', 'as', 'await'
]);
const JS_DECL = new Set([
  'function', 'const', 'let', 'var', 'class', 'interface', 'type',
  'enum', 'extends', 'implements', 'new', 'delete', 'typeof',
  'instanceof', 'void', 'this', 'super', 'static', 'async', 'public',
  'private', 'protected', 'readonly', 'abstract', 'declare', 'namespace'
]);
const JS_CONST = new Set(['true', 'false', 'null', 'undefined', 'NaN', 'Infinity']);
const JS_BUILTIN = new Set([
  'string', 'number', 'boolean', 'any', 'unknown', 'never', 'void',
  'object', 'symbol', 'bigint', 'Promise', 'Array', 'Record', 'Partial',
  'console', 'window', 'document', 'React', 'useState', 'useEffect',
  'useMemo', 'useCallback', 'useRef', 'Math', 'JSON', 'Date'
]);

const RUST_CONTROL = new Set([
  'if', 'else', 'match', 'loop', 'while', 'for', 'in', 'return',
  'break', 'continue', 'yield', 'await'
]);
const RUST_DECL = new Set([
  'fn', 'let', 'mut', 'const', 'static', 'struct', 'enum', 'trait',
  'impl', 'type', 'pub', 'mod', 'use', 'as', 'move', 'ref', 'unsafe',
  'where', 'async', 'dyn', 'crate', 'super', 'self', 'Self'
]);
const RUST_CONST = new Set(['true', 'false', 'Some', 'None', 'Ok', 'Err']);
const RUST_TYPES = new Set([
  'i8', 'i16', 'i32', 'i64', 'i128', 'isize', 'u8', 'u16', 'u32',
  'u64', 'u128', 'usize', 'f32', 'f64', 'bool', 'char', 'str',
  'String', 'Vec', 'Option', 'Result', 'Box', 'Rc', 'Arc'
]);

const CPP_CONTROL = new Set([
  'if', 'else', 'for', 'while', 'do', 'switch', 'case', 'default',
  'break', 'continue', 'return', 'goto', 'try', 'catch', 'throw'
]);
const CPP_DECL = new Set([
  'sizeof', 'typedef', 'struct', 'class', 'enum', 'union', 'template',
  'typename', 'namespace', 'using', 'public', 'private', 'protected',
  'virtual', 'override', 'final', 'inline', 'static', 'const', 'constexpr',
  'volatile', 'auto', 'explicit', 'friend', 'new', 'delete', '__global__',
  '__device__', '__host__', '__shared__', '__constant__'
]);
const CPP_CONST = new Set(['true', 'false', 'NULL', 'nullptr']);
const CPP_TYPES = new Set([
  'void', 'int', 'short', 'long', 'float', 'double', 'char', 'bool',
  'size_t', 'uint8_t', 'uint16_t', 'uint32_t', 'uint64_t', 'int8_t',
  'int16_t', 'int32_t', 'int64_t', 'std', 'vector', 'string', 'map',
  'unique_ptr', 'shared_ptr'
]);

const SQL_KEYWORDS = new Set([
  'SELECT', 'FROM', 'WHERE', 'INSERT', 'INTO', 'UPDATE', 'DELETE',
  'JOIN', 'INNER', 'LEFT', 'RIGHT', 'FULL', 'OUTER', 'CROSS', 'ON',
  'GROUP', 'BY', 'ORDER', 'HAVING', 'LIMIT', 'OFFSET', 'UNION', 'ALL',
  'CREATE', 'TABLE', 'DROP', 'ALTER', 'VIEW', 'INDEX', 'PRIMARY',
  'KEY', 'FOREIGN', 'REFERENCES', 'NOT', 'NULL', 'DEFAULT', 'AND',
  'OR', 'IN', 'BETWEEN', 'LIKE', 'IS', 'EXISTS', 'CASE', 'WHEN',
  'THEN', 'ELSE', 'END', 'AS', 'DISTINCT', 'COUNT', 'SUM', 'AVG',
  'MIN', 'MAX', 'SET', 'VALUES'
]);

// ============================================================================
// High-Speed Syntax Tokenizer for VS Code Syntax Colors
// ============================================================================
export function tokenizeCode(code: string, language: string = 'python'): Token[] {
  if (!code) return [];
  const rawLang = (language || 'python').toLowerCase().trim();
  if (rawLang === 'plaintext' || rawLang === 'text' || rawLang === 'txt' || rawLang === 'plain') {
    return [{ type: 'plain', text: code }];
  }
  const lang =
    rawLang === 'py'
      ? 'python'
      : rawLang === 'js' || rawLang === 'jsx'
      ? 'javascript'
      : rawLang === 'ts' || rawLang === 'tsx'
      ? 'typescript'
      : rawLang === 'c++' || rawLang === 'cc' || rawLang === 'cxx'
      ? 'cpp'
      : rawLang === 'cs' || rawLang === 'c#'
      ? 'csharp'
      : rawLang === 'rb'
      ? 'ruby'
      : rawLang === 'sh' || rawLang === 'shell' || rawLang === 'zsh'
      ? 'bash'
      : rawLang === 'md'
      ? 'markdown'
      : rawLang;

  const supportsSlashComments =
    lang !== 'python' &&
    lang !== 'ruby' &&
    lang !== 'bash' &&
    lang !== 'sql' &&
    lang !== 'html' &&
    lang !== 'markdown' &&
    lang !== 'yaml' &&
    lang !== 'json';

  const tokens: Token[] = [];
  const len = code.length;
  let pos = 0;

  const isAlpha = (c: string) => /[a-zA-Z_$]/.test(c);
  const isAlphaNum = (c: string) => /[a-zA-Z0-9_$]/.test(c);
  const isDigit = (c: string) => /[0-9]/.test(c);

  while (pos < len) {
    const ch = code[pos];
    const next = pos + 1 < len ? code[pos + 1] : '';

    // 1. Whitespace
    if (/\s/.test(ch)) {
      let end = pos + 1;
      while (end < len && /\s/.test(code[end])) end++;
      tokens.push({ type: 'plain', text: code.slice(pos, end) });
      pos = end;
      continue;
    }

    // 2. Comments
    // Python / Bash / Ruby / PHP / YAML line comment (#)
    if ((lang === 'python' || lang === 'bash' || lang === 'ruby' || lang === 'php' || lang === 'yaml') && ch === '#') {
      let end = pos;
      while (end < len && code[end] !== '\n') end++;
      tokens.push({ type: 'comment', text: code.slice(pos, end) });
      pos = end;
      continue;
    }

    // SQL line comment (--)
    if (lang === 'sql' && ch === '-' && next === '-') {
      let end = pos;
      while (end < len && code[end] !== '\n') end++;
      tokens.push({ type: 'comment', text: code.slice(pos, end) });
      pos = end;
      continue;
    }

    // C-style line comment (//) — excluded for Python (where // is floor division), Bash, SQL, HTML, JSON, Markdown
    if (supportsSlashComments && ch === '/' && next === '/') {
      let end = pos;
      while (end < len && code[end] !== '\n') end++;
      tokens.push({ type: 'comment', text: code.slice(pos, end) });
      pos = end;
      continue;
    }

    // C-style block comment (/* ... */)
    if (supportsSlashComments && ch === '/' && next === '*') {
      const end = code.indexOf('*/', pos + 2);
      if (end !== -1) {
        tokens.push({ type: 'comment', text: code.slice(pos, end + 2) });
        pos = end + 2;
      } else {
        tokens.push({ type: 'comment', text: code.slice(pos) });
        pos = len;
      }
      continue;
    }

    // HTML / XML comment (<!-- ... -->)
    if (ch === '<' && code.slice(pos, pos + 4) === '<!--') {
      const end = code.indexOf('-->', pos + 4);
      if (end !== -1) {
        tokens.push({ type: 'comment', text: code.slice(pos, end + 3) });
        pos = end + 3;
      } else {
        tokens.push({ type: 'comment', text: code.slice(pos) });
        pos = len;
      }
      continue;
    }

    // HTML tag names (<div, </div)
    if (lang === 'html' && ch === '<' && (isAlpha(next) || (next === '/' && pos + 2 < len && isAlpha(code[pos + 2])))) {
      let end = pos + 1;
      if (code[end] === '/') end++;
      tokens.push({ type: 'punctuation', text: code.slice(pos, end) });
      pos = end;
      let tagEnd = pos;
      while (tagEnd < len && /[a-zA-Z0-9_-]/.test(code[tagEnd])) tagEnd++;
      tokens.push({ type: 'tag', text: code.slice(pos, tagEnd) });
      pos = tagEnd;
      continue;
    }

    // 3. Strings
    // Python triple quote strings (docstrings)
    if (lang === 'python' && (code.slice(pos, pos + 3) === '"""' || code.slice(pos, pos + 3) === "'''")) {
      const delim = code.slice(pos, pos + 3);
      const end = code.indexOf(delim, pos + 3);
      if (end !== -1) {
        tokens.push({ type: 'string', text: code.slice(pos, end + 3) });
        pos = end + 3;
      } else {
        tokens.push({ type: 'string', text: code.slice(pos) });
        pos = len;
      }
      continue;
    }

    // Template string (`...`) for JS/TS/Go/Bash/Markdown
    if (ch === '`' && (lang === 'javascript' || lang === 'typescript' || lang === 'go' || lang === 'bash' || lang === 'markdown')) {
      let end = pos + 1;
      while (end < len) {
        if (code[end] === '\\') {
          end += 2;
        } else if (code[end] === '`') {
          end++;
          break;
        } else {
          end++;
        }
      }
      tokens.push({ type: 'string', text: code.slice(pos, end) });
      pos = end;
      continue;
    }

    // Rust lifetime annotations ('a, 'static) — avoid treating as unterminated single-quoted string
    if (lang === 'rust' && ch === "'" && isAlpha(next)) {
      let end = pos + 1;
      while (end < len && isAlphaNum(code[end])) end++;
      if (end >= len || code[end] !== "'") {
        tokens.push({ type: 'type', text: code.slice(pos, end) });
        pos = end;
        continue;
      }
    }

    // Single / Double quoted strings
    if (ch === '"' || ch === "'") {
      const quote = ch;
      let end = pos + 1;
      while (end < len) {
        if (code[end] === '\\') {
          end += 2;
        } else if (code[end] === quote) {
          end++;
          break;
        } else if (code[end] === '\n') {
          break; // Unterminated string on newline
        } else {
          end++;
        }
      }
      tokens.push({ type: 'string', text: code.slice(pos, end) });
      pos = end;
      continue;
    }

    // 4. Decorators / Macros (@decorator or #include)
    if (ch === '@' && isAlpha(next)) {
      let end = pos + 1;
      while (end < len && (isAlphaNum(code[end]) || code[end] === '.')) end++;
      tokens.push({ type: 'decorator', text: code.slice(pos, end) });
      pos = end;
      continue;
    }

    if ((lang === 'cpp' || lang === 'c' || lang === 'cuda') && ch === '#' && isAlpha(next)) {
      let end = pos + 1;
      while (end < len && isAlphaNum(code[end])) end++;
      tokens.push({ type: 'keywordDecl', text: code.slice(pos, end) });
      pos = end;
      continue;
    }

    // 5. Numbers
    if (isDigit(ch) || (ch === '.' && isDigit(next))) {
      let end = pos;
      if (ch === '0' && (code[pos + 1] === 'x' || code[pos + 1] === 'X')) {
        end += 2;
        while (end < len && /[0-9a-fA-F_]/.test(code[end])) end++;
      } else if (ch === '0' && (code[pos + 1] === 'b' || code[pos + 1] === 'B')) {
        end += 2;
        while (end < len && /[01_]/.test(code[end])) end++;
      } else {
        while (end < len && /[0-9_]/.test(code[end])) end++;
        if (end < len && code[end] === '.' && isDigit(code[end + 1])) {
          end++;
          while (end < len && /[0-9_]/.test(code[end])) end++;
        }
        if (end < len && (code[end] === 'e' || code[end] === 'E')) {
          end++;
          if (end < len && (code[end] === '+' || code[end] === '-')) end++;
          while (end < len && /[0-9_]/.test(code[end])) end++;
        }
      }
      tokens.push({ type: 'number', text: code.slice(pos, end) });
      pos = end;
      continue;
    }

    // 6. Identifiers, Keywords, Functions, Types
    if (isAlpha(ch)) {
      let end = pos;
      while (end < len && isAlphaNum(code[end])) end++;
      const word = code.slice(pos, end);

      // Check if followed by open parenthesis '(' (function call)
      let lookahead = end;
      while (lookahead < len && code[lookahead] === ' ') lookahead++;
      const isCall = lookahead < len && code[lookahead] === '(';

      // Check if followed by colon ':' in JSON / Object literal
      const isObjectKey = lookahead < len && code[lookahead] === ':' && code[lookahead + 1] !== ':';

      // Check if HTML attribute (followed by '=')
      const isHtmlAttr = lang === 'html' && lookahead < len && code[lookahead] === '=';

      let type: TokenType = 'plain';

      if (isHtmlAttr) {
        type = 'attribute';
      } else if (lang === 'sql') {
        const upper = word.toUpperCase();
        if (SQL_KEYWORDS.has(upper)) {
          type = 'keywordControl';
        } else if (isCall) {
          type = 'function';
        }
      } else if (lang === 'python' || lang === 'ruby') {
        if (PYTHON_CONTROL.has(word) || (lang === 'ruby' && (word === 'end' || word === 'do' || word === 'puts'))) type = 'keywordControl';
        else if (PYTHON_DECL.has(word) || (lang === 'ruby' && (word === 'module' || word === 'attr_accessor'))) type = 'keywordDecl';
        else if (PYTHON_CONST.has(word) || (lang === 'ruby' && (word === 'true' || word === 'false' || word === 'nil'))) type = 'boolean';
        else if (PYTHON_BUILTIN.has(word)) type = 'type';
        else if (isCall) type = 'function';
        else if (/^[A-Z][a-zA-Z0-9_]*$/.test(word)) type = 'type';
        else type = 'variable';
      } else if (lang === 'rust') {
        if (RUST_CONTROL.has(word)) type = 'keywordControl';
        else if (RUST_DECL.has(word)) type = 'keywordDecl';
        else if (RUST_CONST.has(word)) type = 'boolean';
        else if (RUST_TYPES.has(word)) type = 'type';
        else if (isCall) type = 'function';
        else if (/^[A-Z][a-zA-Z0-9_]*$/.test(word)) type = 'type';
        else type = 'variable';
      } else if (lang === 'cpp' || lang === 'c' || lang === 'cuda' || lang === 'java' || lang === 'csharp') {
        if (CPP_CONTROL.has(word)) type = 'keywordControl';
        else if (CPP_DECL.has(word) || (lang === 'java' && (word === 'import' || word === 'package' || word === 'extends' || word === 'implements' || word === 'interface')) || (lang === 'csharp' && (word === 'async' || word === 'await' || word === 'var'))) type = 'keywordDecl';
        else if (CPP_CONST.has(word) || word === 'null') type = 'boolean';
        else if (CPP_TYPES.has(word) || (lang === 'java' && (word === 'String' || word === 'System' || word === 'boolean')) || (lang === 'csharp' && (word === 'Console' || word === 'Task'))) type = 'type';
        else if (isCall) type = 'function';
        else if (/^[A-Z][a-zA-Z0-9_]*$/.test(word)) type = 'type';
        else type = 'variable';
      } else {
        // JavaScript / TypeScript / Default
        if (JS_CONTROL.has(word)) type = 'keywordControl';
        else if (JS_DECL.has(word)) type = 'keywordDecl';
        else if (JS_CONST.has(word)) type = 'boolean';
        else if (JS_BUILTIN.has(word)) type = 'type';
        else if (isCall) type = 'function';
        else if (isObjectKey) type = 'property';
        else if (/^[A-Z][a-zA-Z0-9_]*$/.test(word)) type = 'type';
        else type = 'variable';
      }

      tokens.push({ type, text: word });
      pos = end;
      continue;
    }

    // 7. Operators & Punctuation
    if (/[{}()[\].,;:?]/.test(ch)) {
      tokens.push({ type: 'punctuation', text: ch });
      pos++;
      continue;
    }

    if (/[=+\-*/%&|^!<>~]/.test(ch)) {
      let end = pos;
      while (end < len && /[=+\-*/%&|^!<>~]/.test(code[end])) end++;
      tokens.push({ type: 'operator', text: code.slice(pos, end) });
      pos = end;
      continue;
    }

    // Default fallback single char
    tokens.push({ type: 'plain', text: ch });
    pos++;
  }

  return tokens;
}

// ============================================================================
// VS Code 4-Space Indentation & Language-Aware Bracket/Quote/Tag Completion
// ============================================================================
export const VS_CODE_TAB_SIZE = 4;
const VS_CODE_INDENT = '    ';

interface AutoCloseLangConfig {
  pairs: Record<string, string>;
  tripleQuotes?: boolean;
  includeAngle?: boolean;
  htmlTags?: boolean;
  rustLifetimes?: boolean;
}

const HTML_VOID_TAGS = new Set([
  'area',
  'base',
  'br',
  'col',
  'embed',
  'hr',
  'img',
  'input',
  'link',
  'meta',
  'param',
  'source',
  'track',
  'wbr',
]);

function normalizeAutoCompleteLang(language: string): string {
  const lower = (language || 'python').toLowerCase().trim();
  if (lower === 'py') return 'python';
  if (lower === 'js' || lower === 'jsx') return 'javascript';
  if (lower === 'ts' || lower === 'tsx') return 'typescript';
  if (lower === 'c++' || lower === 'cc' || lower === 'cxx') return 'cpp';
  if (lower === 'sh' || lower === 'shell' || lower === 'zsh') return 'bash';
  if (lower === 'sqlite') return 'sql';
  if (lower === 'md') return 'markdown';
  return lower;
}

function getAutoCloseLangConfig(language: string): AutoCloseLangConfig {
  const lang = normalizeAutoCompleteLang(language);
  if (lang === 'plaintext' || lang === 'text' || lang === 'txt') {
    return { pairs: {} };
  }
  if (lang === 'json') {
    return {
      pairs: { '{': '}', '[': ']', '"': '"' },
    };
  }
  if (lang === 'sql') {
    return {
      pairs: { '(': ')', '"': '"', "'": "'", '`': '`' },
    };
  }
  if (lang === 'css') {
    return {
      pairs: { '{': '}', '[': ']', '(': ')', '"': '"', "'": "'" },
    };
  }
  if (lang === 'html') {
    return {
      pairs: { '{': '}', '[': ']', '(': ')', '"': '"', "'": "'" },
      htmlTags: true,
    };
  }
  if (lang === 'c' || lang === 'cpp' || lang === 'cuda') {
    return {
      pairs: { '{': '}', '[': ']', '(': ')', '"': '"', "'": "'" },
      includeAngle: true,
    };
  }
  if (lang === 'rust') {
    return {
      pairs: { '{': '}', '[': ']', '(': ')', '"': '"', "'": "'" },
      rustLifetimes: true,
    };
  }
  if (lang === 'python') {
    return {
      pairs: { '{': '}', '[': ']', '(': ')', '"': '"', "'": "'" },
      tripleQuotes: true,
    };
  }
  // JavaScript, TypeScript, Go, Bash, Markdown, and other supported languages
  return {
    pairs: { '{': '}', '[': ']', '(': ')', '"': '"', "'": "'", '`': '`' },
  };
}

function isEscapedChar(text: string, indexBeforeCaret: number): boolean {
  let backslashes = 0;
  let i = indexBeforeCaret;
  while (i >= 0 && text[i] === '\\') {
    backslashes += 1;
    i -= 1;
  }
  return backslashes % 2 === 1;
}

function isInsideLineComment(lineBefore: string, lang: string): boolean {
  // Lightweight check for //, #, or -- comment starts outside of strings
  let inSingle = false;
  let inDouble = false;
  let inBacktick = false;
  for (let i = 0; i < lineBefore.length; i += 1) {
    const ch = lineBefore[i];
    const prev = i > 0 ? lineBefore[i - 1] : '';
    const next = i + 1 < lineBefore.length ? lineBefore[i + 1] : '';
    if (prev === '\\' && !isEscapedChar(lineBefore, i - 2)) continue;
    if (!inDouble && !inBacktick && ch === "'") inSingle = !inSingle;
    else if (!inSingle && !inBacktick && ch === '"') inDouble = !inDouble;
    else if (!inSingle && !inDouble && ch === '`') inBacktick = !inBacktick;
    else if (!inSingle && !inDouble && !inBacktick) {
      if (ch === '/' && next === '/') return true;
      if (ch === '#' && (lang === 'python' || lang === 'bash' || lang === 'markdown')) return true;
      if (ch === '-' && next === '-' && lang === 'sql') return true;
    }
  }
  return false;
}

export interface CodeEditOutcome {
  handled: boolean;
  nextValue?: string;
  selectionStart?: number;
  selectionEnd?: number;
}

export function computeCodeEditorKeyOutcome(
  e: React.KeyboardEvent<HTMLTextAreaElement>,
  value: string,
  language: string = 'python'
): CodeEditOutcome {
  if (e.nativeEvent.isComposing) return { handled: false };

  const textarea = e.currentTarget;
  const { selectionStart, selectionEnd } = textarea;
  const lang = normalizeAutoCompleteLang(language);
  const cfg = getAutoCloseLangConfig(lang);
  const indentSize = VS_CODE_TAB_SIZE;
  const indent = VS_CODE_INDENT;
  const outdentRegex = new RegExp(`^(?:\\t| {1,${indentSize}})`);

  // 1. TAB or SHIFT+TAB (VS Code 4-space indentation)
  if (e.key === 'Tab' && !e.ctrlKey && !e.metaKey && !e.altKey) {
    if (selectionStart !== selectionEnd) {
      const effectiveEnd =
        selectionEnd > selectionStart && value[selectionEnd - 1] === '\n'
          ? selectionEnd - 1
          : selectionEnd;
      const firstLineStart = value.lastIndexOf('\n', selectionStart - 1) + 1;
      const lastLineEndIndex = value.indexOf('\n', effectiveEnd);
      const lastLineEnd = lastLineEndIndex === -1 ? value.length : lastLineEndIndex;

      const selectedBlock = value.substring(firstLineStart, lastLineEnd);
      const lines = selectedBlock.split('\n');

      if (e.shiftKey) {
        let removedFirstLine = 0;
        let totalRemoved = 0;
        const outdentedLines = lines.map((line, idx) => {
          const match = line.match(outdentRegex);
          if (match) {
            const count = match[0].length;
            totalRemoved += count;
            if (idx === 0) removedFirstLine = count;
            return line.substring(count);
          }
          return line;
        });

        const newBlock = outdentedLines.join('\n');
        const nextValue =
          value.substring(0, firstLineStart) + newBlock + value.substring(lastLineEnd);
        return {
          handled: true,
          nextValue,
          selectionStart: Math.max(firstLineStart, selectionStart - removedFirstLine),
          selectionEnd: Math.max(firstLineStart, selectionEnd - totalRemoved),
        };
      }

      const indentedLines = lines.map((line) => indent + line);
      const newBlock = indentedLines.join('\n');
      const addedTotal = indent.length * lines.length;
      const nextValue =
        value.substring(0, firstLineStart) + newBlock + value.substring(lastLineEnd);
      return {
        handled: true,
        nextValue,
        selectionStart: selectionStart + indent.length,
        selectionEnd: selectionEnd + addedTotal,
      };
    }

    if (e.shiftKey) {
      const lineStart = value.lastIndexOf('\n', selectionStart - 1) + 1;
      const lineEndIndex = value.indexOf('\n', lineStart);
      const fullLine = value.substring(
        lineStart,
        lineEndIndex === -1 ? value.length : lineEndIndex
      );
      const match = fullLine.match(outdentRegex);
      if (match) {
        const count = match[0].length;
        const nextValue = value.substring(0, lineStart) + value.substring(lineStart + count);
        const newPos = Math.max(lineStart, selectionStart - count);
        return { handled: true, nextValue, selectionStart: newPos, selectionEnd: newPos };
      }
      return { handled: true };
    }

    // Tab forward 4 spaces at cursor
    const nextValue =
      value.substring(0, selectionStart) + indent + value.substring(selectionEnd);
    const newPos = selectionStart + indent.length;
    return { handled: true, nextValue, selectionStart: newPos, selectionEnd: newPos };
  }

  // 2. ENTER: VS Code bracket/tag 3-line split & 4-space smart auto-indent
  if (e.key === 'Enter' && !e.ctrlKey && !e.metaKey && !e.altKey) {
    const lineStart = value.lastIndexOf('\n', selectionStart - 1) + 1;
    const currentLineBefore = value.substring(lineStart, selectionStart);
    const afterCaret = value.substring(selectionEnd);
    const indentMatch = currentLineBefore.match(/^[ \t]*/);
    const baseIndent = indentMatch ? indentMatch[0] : '';

    // 2a. Check empty bracket pair across cursor: `{|}`, `[|]`, `(|)` (allowing inner horizontal spaces)
    const openMatch = currentLineBefore.match(/([{(\[])[ \t]*$/);
    const closeMatch = afterCaret.match(/^[ \t]*([}\])])/);
    if (openMatch && closeMatch) {
      const opener = openMatch[1];
      const closer = closeMatch[1];
      const matchingCloser: Record<string, string> = { '{': '}', '[': ']', '(': ')' };
      if (matchingCloser[opener] === closer) {
        const trimLeftEnd = selectionStart - (openMatch[0].length - 1);
        const trimRightStart = selectionEnd + (closeMatch[0].length - 1);
        const innerIndent = baseIndent + indent;
        const inserted = `\n${innerIndent}\n${baseIndent}`;
        const nextValue =
          value.substring(0, trimLeftEnd) + inserted + value.substring(trimRightStart);
        const newPos = trimLeftEnd + 1 + innerIndent.length;
        return { handled: true, nextValue, selectionStart: newPos, selectionEnd: newPos };
      }
    }

    // 2b. Check HTML tag split: `<div ...>|</div>`
    if (cfg.htmlTags) {
      const tagBefore = currentLineBefore.match(/<([a-zA-Z][\w:-]*)(?:\s[^>]*)?>$/);
      const tagAfter = afterCaret.match(/^<\/([a-zA-Z][\w:-]*)>/);
      if (tagBefore && tagAfter && tagBefore[1].toLowerCase() === tagAfter[1].toLowerCase()) {
        const innerIndent = baseIndent + indent;
        const inserted = `\n${innerIndent}\n${baseIndent}`;
        const nextValue =
          value.substring(0, selectionStart) + inserted + value.substring(selectionEnd);
        const newPos = selectionStart + 1 + innerIndent.length;
        return { handled: true, nextValue, selectionStart: newPos, selectionEnd: newPos };
      }
    }

    const trimmedBefore = currentLineBefore.trimEnd();
    const isHtmlOpenLine =
      cfg.htmlTags &&
      /<([a-zA-Z][\w:-]*)(?:\s[^>/]*)?>$/.test(trimmedBefore) &&
      !HTML_VOID_TAGS.has((trimmedBefore.match(/<([a-zA-Z][\w:-]*)(?:\s[^>/]*)?>$/)?.[1] || '').toLowerCase());

    const shouldAddExtraIndent =
      trimmedBefore.endsWith(':') ||
      trimmedBefore.endsWith('{') ||
      trimmedBefore.endsWith('[') ||
      trimmedBefore.endsWith('(') ||
      trimmedBefore.endsWith('=>') ||
      isHtmlOpenLine;

    const nextIndent = shouldAddExtraIndent ? baseIndent + indent : baseIndent;
    const insertion = '\n' + nextIndent;
    const nextValue =
      value.substring(0, selectionStart) + insertion + value.substring(selectionEnd);
    const newPos = selectionStart + insertion.length;
    return { handled: true, nextValue, selectionStart: newPos, selectionEnd: newPos };
  }

  // 3. BACKSPACE: Delete empty auto-closed pair OR outdent 4-space stop
  if (
    e.key === 'Backspace' &&
    !e.ctrlKey &&
    !e.metaKey &&
    !e.altKey &&
    selectionStart === selectionEnd &&
    selectionStart > 0
  ) {
    const prevChar = value[selectionStart - 1];
    const nextChar = value[selectionStart] || '';

    // 3a. Empty pair deletion (|), [|], {|}, "|", '|', `|`, <|>
    if (
      (cfg.pairs[prevChar] && cfg.pairs[prevChar] === nextChar) ||
      (cfg.includeAngle && prevChar === '<' && nextChar === '>')
    ) {
      if (!isEscapedChar(value, selectionStart - 2)) {
        const nextValue =
          value.substring(0, selectionStart - 1) + value.substring(selectionStart + 1);
        const newPos = selectionStart - 1;
        return { handled: true, nextValue, selectionStart: newPos, selectionEnd: newPos };
      }
    }

    // 3b. Leading spaces outdent to 4-space stop
    const lineStart = value.lastIndexOf('\n', selectionStart - 1) + 1;
    const textBefore = value.substring(lineStart, selectionStart);
    if (textBefore.length > 0 && /^ +$/.test(textBefore)) {
      const spacesToDelete =
        textBefore.length % indentSize === 0 ? indentSize : textBefore.length % indentSize;
      const nextValue =
        value.substring(0, selectionStart - spacesToDelete) + value.substring(selectionStart);
      const newPos = selectionStart - spacesToDelete;
      return { handled: true, nextValue, selectionStart: newPos, selectionEnd: newPos };
    }
  }

  // 4. VS CODE AUTO-COMPLETION (Brackets, Quotes, Python Triple Quotes, #include <>, HTML Tags)
  if (!e.ctrlKey && !e.metaKey && !e.altKey && e.key.length === 1) {
    const key = e.key;
    const hasSelection = selectionStart !== selectionEnd;
    const lineStart = value.lastIndexOf('\n', selectionStart - 1) + 1;
    const lineBefore = value.substring(lineStart, selectionStart);
    const prevChar = selectionStart > 0 ? value[selectionStart - 1] : '';
    const nextChar = value[selectionStart] || '';

    // 4a. Wrap selected text when typing an opening bracket or quote
    if (hasSelection && cfg.pairs[key]) {
      const closeChar = cfg.pairs[key];
      const selectedText = value.substring(selectionStart, selectionEnd);
      const nextValue =
        value.substring(0, selectionStart) +
        key +
        selectedText +
        closeChar +
        value.substring(selectionEnd);
      return {
        handled: true,
        nextValue,
        selectionStart: selectionStart + 1,
        selectionEnd: selectionEnd + 1,
      };
    }

    if (!hasSelection) {
      // 4b. Python triple-quote docstring expansion (`""` + `"` -> `"""|"""`)
      if (
        cfg.tripleQuotes &&
        (key === '"' || key === "'") &&
        lineBefore.endsWith(key + key) &&
        !lineBefore.endsWith(key + key + key) &&
        !isEscapedChar(value, selectionStart - 1)
      ) {
        const closingTriple = key.repeat(3);
        const nextValue =
          value.substring(0, selectionStart) +
          key +
          closingTriple +
          value.substring(selectionEnd);
        const newPos = selectionStart + 1;
        return { handled: true, nextValue, selectionStart: newPos, selectionEnd: newPos };
      }

      // 4c. HTML auto-closing tag (`<div class="a"` + `>` -> `<div class="a">|</div>`)
      if (cfg.htmlTags && key === '>' && !value.substring(selectionEnd).startsWith('</')) {
        const openTagMatch = lineBefore.match(/<([a-zA-Z][\w:-]*)(?:\s[^<>]*?)?$/);
        if (openTagMatch && !lineBefore.endsWith('/')) {
          const tagName = openTagMatch[1];
          if (!HTML_VOID_TAGS.has(tagName.toLowerCase())) {
            const nextValue =
              value.substring(0, selectionStart) +
              `></${tagName}>` +
              value.substring(selectionEnd);
            const newPos = selectionStart + 1;
            return { handled: true, nextValue, selectionStart: newPos, selectionEnd: newPos };
          }
        }
      }

      // 4d. Overtype (skip over existing closing bracket/quote/angle immediately at caret)
      const allClosers = new Set(Object.values(cfg.pairs));
      if (cfg.includeAngle) allClosers.add('>');
      if (allClosers.has(key) && nextChar === key && !isEscapedChar(value, selectionStart - 1)) {
        // For symmetric quotes, only skip if it is NOT immediately preceded by a different word char expecting an opening quote
        const isQuote = key === '"' || key === "'" || key === '`';
        if (!isQuote || prevChar === key || prevChar !== '') {
          const newPos = selectionStart + 1;
          return {
            handled: true,
            nextValue: value,
            selectionStart: newPos,
            selectionEnd: newPos,
          };
        }
      }

      // 4e. C/C++/CUDA `#include <header>` angle bracket auto-close
      if (
        cfg.includeAngle &&
        key === '<' &&
        /^\s*#\s*include\s+$/.test(lineBefore) &&
        nextChar !== '>'
      ) {
        const nextValue =
          value.substring(0, selectionStart) + '<>' + value.substring(selectionEnd);
        const newPos = selectionStart + 1;
        return { handled: true, nextValue, selectionStart: newPos, selectionEnd: newPos };
      }

      // 4f. Standard opening bracket or quote pair auto-close
      if (cfg.pairs[key]) {
        const closeChar = cfg.pairs[key];
        const isQuote = key === '"' || key === "'" || key === '`';

        // Never auto-close after an escape backslash or inside a line comment
        if (isEscapedChar(value, selectionStart - 1) || isInsideLineComment(lineBefore, lang)) {
          return { handled: false };
        }

        if (isQuote) {
          // Do not auto-close contractions/identifiers (allow Python string prefixes f"", r"", b"", u"")
          const pyPrefixMatch =
            lang === 'python' && /(?:^|[^a-zA-Z0-9_])(?:[frbuFRBU]{1,2})$/.test(lineBefore);
          if (/[a-zA-Z0-9_]/.test(prevChar) && !pyPrefixMatch) {
            return { handled: false };
          }
          // In Rust, skip single-quote auto-close inside generic lifetime positions like `<'a>` or `&'a`
          if (
            cfg.rustLifetimes &&
            key === "'" &&
            (prevChar === '&' || prevChar === '<' || /<[^>\n]*$/.test(lineBefore))
          ) {
            return { handled: false };
          }
          if (/[a-zA-Z0-9_]/.test(nextChar)) {
            return { handled: false };
          }
          // Avoid duplicating if immediately adjacent to identical quote character
          if (prevChar === key && !cfg.tripleQuotes) {
            return { handled: false };
          }
        } else {
          // Brackets (), [], {}: VS Code only auto-closes before whitespace, EOL, or closing/separator punctuation
          const canAutoCloseBracket =
            nextChar === '' || /^[\s;:.,=}\])>]$/.test(nextChar);
          if (!canAutoCloseBracket) {
            return { handled: false };
          }
        }

        const nextValue =
          value.substring(0, selectionStart) + key + closeChar + value.substring(selectionEnd);
        const newPos = selectionStart + 1;
        return { handled: true, nextValue, selectionStart: newPos, selectionEnd: newPos };
      }
    }
  }

  return { handled: false };
}

export function handleCodeIndentKeyDown(
  e: React.KeyboardEvent<HTMLTextAreaElement>,
  value: string,
  onChange: (newValue: string) => void,
  language: string = 'python'
): boolean {
  const outcome = computeCodeEditorKeyOutcome(e, value, language);
  if (!outcome.handled) return false;
  e.preventDefault();
  e.stopPropagation();
  const textarea = e.currentTarget;
  if (outcome.nextValue !== undefined && outcome.nextValue !== value) {
    onChange(outcome.nextValue);
  }
  if (outcome.selectionStart !== undefined && outcome.selectionEnd !== undefined) {
    const start = outcome.selectionStart;
    const end = outcome.selectionEnd;
    requestAnimationFrame(() => {
      textarea.setSelectionRange(start, end);
    });
  }
  return true;
}

// ============================================================================
// Render Highlighted Code Tokens with VS Code Themes
// ============================================================================
export function renderHighlightedTokens(
  code: string,
  language: string,
  darkMode: boolean,
  options?: { disableItalic?: boolean }
): React.ReactNode {
  const tokens = tokenizeCode(code, language);
  const palette = darkMode ? VS_CODE_DARK_COLORS : VS_CODE_LIGHT_COLORS;
  const allowItalic = !options?.disableItalic;

  return tokens.map((token, index) => {
    let color = palette.plain;
    let isItalic = false;

    switch (token.type) {
      case 'keywordControl':
        color = palette.keywordControl;
        break;
      case 'keywordDecl':
        color = palette.keywordDecl;
        break;
      case 'function':
        color = palette.function;
        break;
      case 'type':
        color = palette.type;
        break;
      case 'string':
        color = palette.string;
        break;
      case 'number':
        color = palette.number;
        break;
      case 'boolean':
        color = palette.boolean;
        break;
      case 'comment':
        color = palette.comment;
        isItalic = allowItalic;
        break;
      case 'operator':
        color = palette.operator;
        break;
      case 'punctuation':
        color = palette.punctuation;
        break;
      case 'variable':
        color = palette.variable;
        break;
      case 'property':
        color = palette.property;
        break;
      case 'decorator':
        color = palette.decorator;
        break;
      case 'tag':
        color = palette.tag;
        break;
      case 'attribute':
        color = palette.attribute;
        break;
      default:
        color = palette.plain;
    }

    return (
      <span
        key={index}
        style={{
          color,
          fontStyle: isItalic ? 'italic' : 'normal',
        }}
      >
        {token.text}
      </span>
    );
  });
}

// ============================================================================
// Render Highlighted Code to HTML string (for MarkdownRenderer & Static blocks)
// ============================================================================
export function renderHighlightedCodeToHtml(
  code: string,
  language: string,
  darkMode: boolean
): string {
  const tokens = tokenizeCode(code, language);
  const palette = darkMode ? VS_CODE_DARK_COLORS : VS_CODE_LIGHT_COLORS;

  const escapeHtml = (str: string) =>
    str
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;');

  return tokens
    .map((token) => {
      let color = palette.plain;
      let isItalic = false;

      switch (token.type) {
        case 'keywordControl':
          color = palette.keywordControl;
          break;
        case 'keywordDecl':
          color = palette.keywordDecl;
          break;
        case 'function':
          color = palette.function;
          break;
        case 'type':
          color = palette.type;
          break;
        case 'string':
          color = palette.string;
          break;
        case 'number':
          color = palette.number;
          break;
        case 'boolean':
          color = palette.boolean;
          break;
        case 'comment':
          color = palette.comment;
          isItalic = true;
          break;
        case 'operator':
          color = palette.operator;
          break;
        case 'punctuation':
          color = palette.punctuation;
          break;
        case 'variable':
          color = palette.variable;
          break;
        case 'property':
          color = palette.property;
          break;
        case 'decorator':
          color = palette.decorator;
          break;
        case 'tag':
          color = palette.tag;
          break;
        case 'attribute':
          color = palette.attribute;
          break;
        default:
          color = palette.plain;
      }

      const style = `color:${color};${isItalic ? 'font-style:italic;' : ''}`;
      return `<span style="${style}">${escapeHtml(token.text)}</span>`;
    })
    .join('');
}

// ============================================================================
// Full Interactive Code Block Component with OneNote Theme & VS Code Styling
// ============================================================================
export interface CodeEditorProps {
  value: string;
  onChange: (value: string) => void;
  language: string;
  onLanguageChange?: (language: string) => void;
  darkMode: boolean;
  themeColor?: string;
  headerActions?: React.ReactNode;
  placeholder?: string;
  minHeight?: number;
  isCompanion?: boolean;
  readOnly?: boolean;
}

const CODE_FONT_FAMILY =
  'var(--font-mono, \'JetBrains Mono\', \'Ubuntu Mono\', \'Noto Sans Mono\', \'DejaVu Sans Mono\', ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, "Liberation Mono", "Courier New", monospace)';

interface CodeHistoryEntry {
  value: string;
  selectionStart: number;
  selectionEnd: number;
}

interface TerminalSegment {
  id: number;
  kind: 'prompt' | 'stdout' | 'stderr' | 'stdin' | 'meta';
  text: string;
}

function getTerminalLaunchCommand(language: string): string {
  const norm = normalizeAutoCompleteLang(language);
  switch (norm) {
    case 'python':
      return 'python3 main.py';
    case 'javascript':
      return 'node main.js';
    case 'typescript':
      return 'npx tsx main.ts';
    case 'c':
      return 'gcc main.c -lm -o main && ./main';
    case 'cpp':
      return 'g++ -std=c++20 main.cpp -o main && ./main';
    case 'rust':
      return 'rustc main.rs -o main && ./main';
    case 'go':
      return 'go run main.go';
    case 'bash':
      return 'bash main.sh';
    case 'sql':
      return 'sqlite3 :memory: < query.sql';
    case 'json':
      return 'jq . data.json';
    case 'html':
      return 'preview index.html';
    case 'css':
      return 'preview styles.css';
    default:
      return `${norm || 'code'} run`;
  }
}

export const CodeEditor: React.FC<CodeEditorProps> = ({
  value,
  onChange,
  language,
  onLanguageChange,
  darkMode,
  headerActions,
  placeholder,
  minHeight = 160,
  isCompanion = false,
  readOnly = false,
}) => {
  const [copied, setCopied] = useState(false);
  const [autoDetectEnabled, setAutoDetectEnabled] = useState(true);
  const [wasAutoDetected, setWasAutoDetected] = useState(false);
  const [isRunning, setIsRunning] = useState(false);
  const [runStatusText, setRunStatusText] = useState('');
  const [lastRunMeta, setLastRunMeta] = useState<{
    exitCode: number;
    durationMs: number;
    runtimeLabel: string;
  } | null>(null);
  const [htmlPreviewDoc, setHtmlPreviewDoc] = useState<string | null>(null);

  // Genuine VS Code Integrated Terminal State
  const [terminalOpen, setTerminalOpen] = useState(false);
  const [segments, setSegments] = useState<TerminalSegment[]>([]);
  const [terminalDraft, setTerminalDraft] = useState('');
  const [awaitingFallbackInput, setAwaitingFallbackInput] = useState(false);
  const [cmdHistory, setCmdHistory] = useState<string[]>([]);
  const [historyCursor, setHistoryCursor] = useState<number>(-1);
  const [copiedOutput, setCopiedOutput] = useState(false);

  const textareaRef = useRef<HTMLTextAreaElement>(null);
  const terminalInputRef = useRef<HTMLInputElement>(null);
  const terminalBodyRef = useRef<HTMLDivElement>(null);
  const abortControllerRef = useRef<AbortController | null>(null);
  const activeSessionIdRef = useRef<string | null>(null);
  const activeRunLangRef = useRef<string>('');
  const queuedFallbackInputsRef = useRef<string[]>([]);
  const segIdRef = useRef(0);

  // Local VS Code Undo / Redo stack so programmatic Tab/Enter/Auto-close edits undo cleanly
  const undoStackRef = useRef<CodeHistoryEntry[]>([]);
  const redoStackRef = useRef<CodeHistoryEntry[]>([]);
  const lastTypingAtRef = useRef<number>(0);

  const safeValue = value ?? '';
  const langTheme = getLanguageTheme(language);
  const tabSize = VS_CODE_TAB_SIZE;
  const lineCount = Math.max(1, safeValue.split('\n').length);
  const lineNumbers = useMemo(
    () => Array.from({ length: lineCount }, (_, i) => i + 1),
    [lineCount]
  );

  // Automatic language identification (debounced while typing/pasting; respects manual dropdown override)
  useEffect(() => {
    if (!onLanguageChange) return;
    if (!safeValue.trim()) {
      setAutoDetectEnabled(true);
      setWasAutoDetected(false);
      return;
    }
    if (!autoDetectEnabled) return;

    const timer = window.setTimeout(() => {
      const detected = detectCodeLanguage(safeValue);
      if (detected && detected.language !== langTheme.id) {
        onLanguageChange(detected.language);
        setWasAutoDetected(true);
      } else if (detected && detected.language === langTheme.id) {
        setWasAutoDetected(true);
      }
    }, 260);

    return () => window.clearTimeout(timer);
  }, [safeValue, autoDetectEnabled, langTheme.id, onLanguageChange]);

  // Clean up any active run if unmounted
  useEffect(() => {
    return () => {
      if (activeSessionIdRef.current) {
        void killInteractiveSession(activeSessionIdRef.current);
      }
      abortControllerRef.current?.abort();
    };
  }, []);

  // Auto-scroll terminal stream to bottom and keep terminal cursor responsive
  useEffect(() => {
    if (!terminalOpen) return;
    if (terminalBodyRef.current) {
      terminalBodyRef.current.scrollTop = terminalBodyRef.current.scrollHeight;
    }
  }, [terminalOpen, segments, isRunning, awaitingFallbackInput, terminalDraft]);

  useEffect(() => {
    if (terminalOpen && (isRunning || awaitingFallbackInput)) {
      requestAnimationFrame(() => {
        terminalInputRef.current?.focus();
      });
    }
  }, [terminalOpen, isRunning, awaitingFallbackInput]);

  const appendSegment = useCallback((kind: TerminalSegment['kind'], text: string) => {
    if (!text) return;
    setSegments((prev) => {
      const last = prev[prev.length - 1];
      if (last && last.kind === kind && last.text.length < 16_000) {
        const updated = [...prev];
        updated[updated.length - 1] = { ...last, text: last.text + text };
        return updated;
      }
      segIdRef.current += 1;
      const next = [...prev, { id: segIdRef.current, kind, text }];
      return next.length > 400 ? next.slice(-300) : next;
    });
  }, []);

  const pushUndoSnapshot = useCallback(
    (entry: CodeHistoryEntry, coalesceTyping = false) => {
      const now = Date.now();
      const stack = undoStackRef.current;
      if (
        coalesceTyping &&
        stack.length > 0 &&
        now - lastTypingAtRef.current < 550
      ) {
        lastTypingAtRef.current = now;
        redoStackRef.current = [];
        return;
      }
      const top = stack[stack.length - 1];
      if (!top || top.value !== entry.value) {
        stack.push(entry);
        if (stack.length > 150) stack.shift();
      }
      lastTypingAtRef.current = now;
      redoStackRef.current = [];
    },
    []
  );

  const handleManualLanguageChange = (nextVal: string) => {
    if (!onLanguageChange) return;
    if (nextVal === '__auto__') {
      setAutoDetectEnabled(true);
      const detected = detectCodeLanguage(safeValue);
      if (detected) {
        onLanguageChange(detected.language);
        setWasAutoDetected(true);
      }
      return;
    }
    setAutoDetectEnabled(false);
    setWasAutoDetected(false);
    onLanguageChange(nextVal);
  };

  const launchProgramInTerminal = useCallback(
    async (
      effectiveLang: string,
      options?: { initialInputs?: string[]; echoCmd?: string }
    ) => {
      if (activeSessionIdRef.current) {
        void killInteractiveSession(activeSessionIdRef.current);
        activeSessionIdRef.current = null;
      }
      abortControllerRef.current?.abort();

      const controller = new AbortController();
      abortControllerRef.current = controller;
      activeRunLangRef.current = effectiveLang;
      queuedFallbackInputsRef.current = options?.initialInputs || [];

      setTerminalOpen(true);
      setHtmlPreviewDoc(null);
      setAwaitingFallbackInput(false);
      setLastRunMeta(null);
      setTerminalDraft('');
      setIsRunning(true);
      setRunStatusText(getLanguageTheme(effectiveLang).name);

      const cmdStr = options?.echoCmd || getTerminalLaunchCommand(effectiveLang);
      appendSegment('prompt', `~/aether $ ${cmdStr}\n`);

      try {
        await runLiveTerminalSession(safeValue, effectiveLang, {
          signal: controller.signal,
          stdin: options?.initialInputs ? options.initialInputs.join('\n') : undefined,
          onEvent: (ev) => {
            if (abortControllerRef.current !== controller) return;
            if (ev.type === 'ready') {
              if (ev.sessionId) activeSessionIdRef.current = ev.sessionId;
              if (ev.runtimeLabel) setRunStatusText(ev.runtimeLabel);
            } else if (ev.type === 'html_preview' && ev.htmlPreview) {
              setHtmlPreviewDoc(ev.htmlPreview);
            } else if (ev.type === 'stdout' && ev.data) {
              appendSegment('stdout', ev.data);
            } else if (ev.type === 'stderr' && ev.data) {
              appendSegment('stderr', ev.data);
            } else if (ev.type === 'needs_input') {
              if (ev.pendingPrompt) {
                appendSegment('stdout', ev.pendingPrompt);
              }
              setAwaitingFallbackInput(true);
              setIsRunning(true);
              return;
            } else if (ev.type === 'exit') {
              activeSessionIdRef.current = null;
              setAwaitingFallbackInput(false);
              setIsRunning(false);
              setRunStatusText('');
              const exitCode = typeof ev.exitCode === 'number' ? ev.exitCode : 0;
              const durationMs = typeof ev.durationMs === 'number' ? ev.durationMs : 0;
              const runtimeLabel = ev.runtimeLabel || getLanguageTheme(effectiveLang).name;
              setLastRunMeta({ exitCode, durationMs, runtimeLabel });
              appendSegment(
                'meta',
                `\n[Done] exited with code=${exitCode} in ${durationMs}ms\n`
              );
            }
          },
        });
      } finally {
        if (abortControllerRef.current === controller) {
          abortControllerRef.current = null;
        }
      }
    },
    [safeValue, appendSegment]
  );

  const handleRunCode = useCallback(async () => {
    if (isRunning && !awaitingFallbackInput) {
      if (activeSessionIdRef.current) {
        void killInteractiveSession(activeSessionIdRef.current);
        activeSessionIdRef.current = null;
      }
      abortControllerRef.current?.abort();
      appendSegment('stderr', '^C\n');
      setIsRunning(false);
      setRunStatusText('');
      return;
    }

    let effectiveLang = langTheme.id;
    if (autoDetectEnabled && safeValue.trim()) {
      const detected = detectCodeLanguage(safeValue);
      if (detected) {
        effectiveLang = detected.language;
        if (onLanguageChange && detected.language !== langTheme.id) {
          onLanguageChange(detected.language);
        }
        setWasAutoDetected(true);
      }
    }

    await launchProgramInTerminal(effectiveLang);
  }, [
    isRunning,
    awaitingFallbackInput,
    langTheme.id,
    autoDetectEnabled,
    safeValue,
    onLanguageChange,
    launchProgramInTerminal,
    appendSegment,
  ]);

  const handleTerminalLineSubmit = useCallback(
    async (sendEof = false) => {
      const rawLine = terminalDraft;

      // Case 1: Live server PTY process running — stream line directly into its stdin!
      if (isRunning && activeSessionIdRef.current) {
        if (sendEof) {
          appendSegment('meta', '^D\n');
          setTerminalDraft('');
          await sendInteractiveSessionInput(activeSessionIdRef.current, { eof: true });
          return;
        }
        appendSegment('stdin', `${rawLine}\n`);
        if (rawLine) {
          setCmdHistory((prev) =>
            prev[prev.length - 1] === rawLine ? prev : [...prev.slice(-29), rawLine]
          );
        }
        setTerminalDraft('');
        setHistoryCursor(-1);
        await sendInteractiveSessionInput(activeSessionIdRef.current, { data: `${rawLine}\n` });
        return;
      }

      // Case 2: Static browser fallback paused on prompt() / Pyodide input()
      if (awaitingFallbackInput) {
        if (sendEof) {
          appendSegment('meta', '^D\n');
          setTerminalDraft('');
          setAwaitingFallbackInput(false);
          await launchProgramInTerminal(activeRunLangRef.current || langTheme.id, {
            initialInputs: queuedFallbackInputsRef.current,
          });
          return;
        }
        const nextInputs = [...queuedFallbackInputsRef.current, rawLine];
        appendSegment('stdin', `${rawLine}\n`);
        setTerminalDraft('');
        setAwaitingFallbackInput(false);
        await launchProgramInTerminal(activeRunLangRef.current || langTheme.id, {
          initialInputs: nextInputs,
        });
        return;
      }

      // Case 3: Idle VS Code Shell Prompt (`~/aether $ `)
      const trimmed = rawLine.trim();
      appendSegment('prompt', `~/aether $ ${rawLine}\n`);
      setTerminalDraft('');
      setHistoryCursor(-1);

      if (!trimmed) return;

      setCmdHistory((prev) =>
        prev[prev.length - 1] === trimmed ? prev : [...prev.slice(-29), trimmed]
      );

      if (trimmed === 'clear' || trimmed === 'cls') {
        setSegments([]);
        setLastRunMeta(null);
        setHtmlPreviewDoc(null);
        return;
      }

      if (trimmed === 'help') {
        appendSegment(
          'meta',
          'Commands: run · clear · help · Ctrl+C (stop process) · Ctrl+D (EOF)\n'
        );
        return;
      }

      const defaultLaunch = getTerminalLaunchCommand(langTheme.id);
      const lowerCmd = trimmed.toLowerCase();
      if (
        lowerCmd === 'run' ||
        lowerCmd === './main' ||
        lowerCmd === 'main' ||
        lowerCmd === defaultLaunch.toLowerCase() ||
        /^(python3?|node|gcc|g\+\+|rustc|go\s+run|bash|sh|sqlite3)\b/.test(lowerCmd)
      ) {
        let effectiveLang = langTheme.id;
        if (autoDetectEnabled && safeValue.trim()) {
          const detected = detectCodeLanguage(safeValue);
          if (detected) effectiveLang = detected.language;
        }
        await launchProgramInTerminal(effectiveLang, { echoCmd: trimmed });
        return;
      }

      // Quick stdin shorthand: `run < line1` or `<<< input`
      const hereMatch = trimmed.match(/^run\s*<<<\s*["']?(.+?)["']?$/i);
      if (hereMatch) {
        const stdinArg = hereMatch[1].replace(/\\n/g, '\n').split('\n');
        await launchProgramInTerminal(langTheme.id, {
          initialInputs: stdinArg,
          echoCmd: trimmed,
        });
        return;
      }

      appendSegment(
        'stderr',
        `bash: ${trimmed.split(/\s+/)[0]}: command not found (type 'run', 'clear', or 'help')\n`
      );
    },
    [
      terminalDraft,
      isRunning,
      awaitingFallbackInput,
      langTheme.id,
      autoDetectEnabled,
      safeValue,
      appendSegment,
      launchProgramInTerminal,
    ]
  );

  const handleToggleTerminal = () => {
    setTerminalOpen((prev) => {
      const next = !prev;
      if (next) {
        requestAnimationFrame(() => terminalInputRef.current?.focus());
      }
      return next;
    });
  };

  const handleClearTerminal = () => {
    setSegments([]);
    setLastRunMeta(null);
    setHtmlPreviewDoc(null);
    setTerminalDraft('');
  };

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(safeValue);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      // Fallback
    }
  };

  const handleCopyOutput = async () => {
    const text = segments.map((s) => s.text).join('').trim();
    if (!text) return;
    try {
      await navigator.clipboard.writeText(text);
      setCopiedOutput(true);
      setTimeout(() => setCopiedOutput(false), 1800);
    } catch {
      // ignore
    }
  };

  // Pre-rendered highlighted code tokens (disable italic in interactive overlay for 1:1 monospace caret width)
  const highlightedTokens = useMemo(
    () => renderHighlightedTokens(safeValue, language, darkMode, { disableItalic: true }),
    [safeValue, language, darkMode]
  );

  const sharedCodeStyle: React.CSSProperties = {
    gridArea: '1 / 1',
    fontFamily: CODE_FONT_FAMILY,
    fontSize: '13px',
    lineHeight: '21px',
    fontWeight: 400,
    letterSpacing: '0px',
    wordSpacing: '0px',
    fontKerning: 'none',
    fontVariantLigatures: 'none',
    fontFeatureSettings: '"liga" 0, "calt" 0',
    tabSize,
    MozTabSize: tabSize,
    padding: '12px 14px',
    margin: 0,
    border: 0,
    boxSizing: 'border-box',
  };

  // Split completed terminal history vs incomplete trailing line so active inline cursor sits directly at the end of live stdout (e.g. "Enter n: |")
  const { historySegments, activeLineSegments } = useMemo(() => {
    if (!segments.length) {
      return { historySegments: [] as TerminalSegment[], activeLineSegments: [] as TerminalSegment[] };
    }
    const lastSeg = segments[segments.length - 1];
    if (!isRunning || lastSeg.text.endsWith('\n')) {
      return { historySegments: segments, activeLineSegments: [] as TerminalSegment[] };
    }
    const lastNewline = lastSeg.text.lastIndexOf('\n');
    if (lastNewline === -1) {
      // Walk backward to include any earlier segments belonging to the same trailing line
      let splitIdx = segments.length - 1;
      while (splitIdx > 0 && !segments[splitIdx - 1].text.endsWith('\n')) {
        splitIdx -= 1;
      }
      return {
        historySegments: segments.slice(0, splitIdx),
        activeLineSegments: segments.slice(splitIdx),
      };
    }
    const completedTail: TerminalSegment = {
      ...lastSeg,
      text: lastSeg.text.slice(0, lastNewline + 1),
    };
    const trailingTail: TerminalSegment = {
      id: lastSeg.id + 0.5,
      kind: lastSeg.kind,
      text: lastSeg.text.slice(lastNewline + 1),
    };
    return {
      historySegments: [...segments.slice(0, -1), completedTail],
      activeLineSegments: [trailingTail],
    };
  }, [segments, isRunning]);

  const terminalActive = isRunning || awaitingFallbackInput;

  return (
    <div
      data-aether-code-editor="true"
      data-no-workspace-swipe="true"
      className={`overflow-hidden transition-all duration-200 flex flex-col ${
        isCompanion
          ? 'w-full h-full'
          : `rounded-xl border ${
              darkMode
                ? 'bg-[#141722] border-slate-700/80 shadow-lg shadow-black/40'
                : 'bg-white border-slate-300 shadow-md shadow-slate-200/60'
            }`
      }`}
    >
      {/* Code Block Header (VS Code Toolbar with Language, Run, Terminal, Copy) */}
      <div
        className={`px-3 py-2 border-b flex flex-wrap items-center justify-between gap-2 text-xs font-mono select-none transition-colors shrink-0 ${
          darkMode
            ? 'bg-[#181d2a] border-white/5 text-slate-300'
            : 'bg-slate-100/90 border-slate-200 text-slate-700'
        }`}
      >
        <div className="flex items-center gap-2 min-w-0">
          {/* Language Dot Indicator */}
          <span
            className="w-2.5 h-2.5 rounded-full shrink-0 transition-all duration-300"
            style={{
              backgroundColor: langTheme.dotColor,
              boxShadow: `0 0 6px ${langTheme.dotColor}`,
            }}
            title={`${langTheme.name} syntax`}
          />
          <Code2 className="w-3.5 h-3.5 shrink-0 transition-colors" style={{ color: langTheme.dotColor }} />

          {/* Language Selector */}
          {onLanguageChange && !readOnly ? (
            <select
              value={langTheme.id}
              onChange={(e) => handleManualLanguageChange(e.target.value)}
              style={{ color: langTheme.dotColor }}
              className="bg-transparent uppercase font-bold text-xs focus:outline-none cursor-pointer tracking-wider font-mono hover:opacity-80 transition-opacity"
              title={autoDetectEnabled ? 'Auto-detecting language (pick one to lock manually)' : 'Manual language selection'}
            >
              <option
                value="__auto__"
                className={darkMode ? 'bg-slate-900 text-cyan-300' : 'bg-white text-blue-600'}
              >
                ✦ AUTO-DETECT
              </option>
              {SUPPORTED_LANGUAGES.map((l) => (
                <option
                  key={l.id}
                  value={l.id}
                  className={darkMode ? 'bg-slate-900 text-slate-100' : 'bg-white text-slate-900'}
                >
                  {l.name.toUpperCase()}
                </option>
              ))}
            </select>
          ) : (
            <span
              className="uppercase font-bold text-xs tracking-wider"
              style={{ color: langTheme.dotColor }}
            >
              {langTheme.name}
            </span>
          )}

          {/* Auto-detected subtle label */}
          {autoDetectEnabled && wasAutoDetected && (
            <span
              className={`hidden sm:inline-flex items-center gap-0.5 text-[9px] font-sans font-semibold px-1.5 py-0.5 rounded border ${
                darkMode
                  ? 'bg-cyan-500/10 text-cyan-300 border-cyan-400/25'
                  : 'bg-sky-50 text-sky-700 border-sky-200'
              }`}
              title="Language automatically identified from your code"
            >
              <Sparkles className="w-2.5 h-2.5" />
              <span>Auto</span>
            </span>
          )}

          {/* Line Count & Tab Indicator */}
          <span
            className={`hidden sm:inline-block text-[10px] px-1.5 py-0.5 rounded whitespace-nowrap tabular-nums ${
              darkMode ? 'bg-white/5 text-slate-400' : 'bg-black/5 text-slate-500'
            }`}
          >
            {lineCount} {lineCount === 1 ? 'line' : 'lines'} · Spaces: {VS_CODE_TAB_SIZE}
          </span>
        </div>

        {/* Right Header Actions: Run + Terminal Toggle + Copy + Custom Actions */}
        <div className="flex items-center gap-1 sm:gap-1.5 shrink-0">
          {/* Interactive Run / Stop Button */}
          <button
            type="button"
            onClick={handleRunCode}
            className={`px-2 sm:px-2.5 py-1 sm:py-0.5 rounded-md text-[10px] font-sans font-bold transition-all flex items-center gap-1 active:scale-95 cursor-pointer border ${
              isRunning
                ? 'bg-rose-500/20 hover:bg-rose-500/30 text-rose-300 border-rose-500/40 shadow-sm shadow-rose-500/20'
                : darkMode
                ? 'bg-emerald-500/15 hover:bg-emerald-500/25 text-emerald-300 hover:text-emerald-200 border-emerald-500/35 shadow-sm shadow-emerald-500/10'
                : 'bg-emerald-500 hover:bg-emerald-600 text-white border-emerald-600/40 shadow-sm'
            }`}
            title={isRunning ? 'Stop execution' : `Run ${langTheme.name} code (Ctrl+Enter)`}
          >
            {isRunning ? (
              <>
                <Square className="w-2.5 h-2.5 fill-current" />
                <span>Stop</span>
              </>
            ) : (
              <>
                <Play className="w-2.5 h-2.5 fill-current" />
                <span>Run</span>
              </>
            )}
          </button>

          {/* Integrated Terminal Toggle Button */}
          <button
            type="button"
            onClick={handleToggleTerminal}
            className={`px-1.5 sm:px-2 py-1 sm:py-0.5 rounded text-[10px] font-sans font-medium transition-all flex items-center gap-1 active:scale-95 cursor-pointer ${
              terminalOpen
                ? darkMode
                  ? 'bg-cyan-500/20 text-cyan-300 ring-1 ring-cyan-500/35'
                  : 'bg-sky-100 text-sky-700 ring-1 ring-sky-300'
                : darkMode
                ? 'bg-white/5 hover:bg-white/15 text-slate-300 hover:text-white'
                : 'bg-black/5 hover:bg-black/10 text-slate-600 hover:text-slate-900'
            }`}
            title={terminalOpen ? 'Hide VS Code terminal (Ctrl+`)' : 'Open VS Code terminal (Ctrl+`)'}
          >
            <Terminal className="w-3 h-3" />
            <span className="hidden sm:inline">Terminal</span>
          </button>

          <button
            type="button"
            onClick={handleCopy}
            className={`px-1.5 sm:px-2 py-1 sm:py-0.5 rounded text-[10px] font-sans transition-all flex items-center gap-1 active:scale-95 cursor-pointer ${
              copied
                ? 'bg-emerald-500/20 text-emerald-400 ring-1 ring-emerald-500/30'
                : darkMode
                ? 'bg-white/5 hover:bg-white/15 text-slate-300 hover:text-white'
                : 'bg-black/5 hover:bg-black/10 text-slate-600 hover:text-slate-900'
            }`}
            title="Copy code to clipboard"
          >
            {copied ? (
              <>
                <Check className="w-3 h-3 text-emerald-400" />
                <span className="hidden sm:inline">Copied</span>
              </>
            ) : (
              <>
                <Copy className="w-3 h-3 opacity-70" />
                <span className="hidden sm:inline">Copy</span>
              </>
            )}
          </button>

          {headerActions}
        </div>
      </div>

      {/* Unified Scroll Container: Sticky Line Number Gutter + Pixel-Locked CSS Grid Overlay */}
      <div
        className={`aether-code-editor-surface relative flex items-stretch ${
          isCompanion ? 'flex-1 min-h-0 overflow-auto' : 'overflow-x-auto overflow-y-hidden'
        }`}
        style={{ minHeight: `${minHeight}px` }}
        onClick={(e) => {
          if (!readOnly && e.target === e.currentTarget && textareaRef.current) {
            textareaRef.current.focus();
          }
        }}
      >
        {/* Left Gutter: Sticky Non-selectable Line Numbers */}
        <div
          className={`aether-code-editor-gutter sticky left-0 z-20 select-none text-right font-mono shrink-0 border-r ${
            darkMode
              ? 'bg-[#10121a] text-slate-500/70 border-white/5'
              : 'bg-slate-50 text-slate-400 border-slate-200'
          }`}
          style={{
            minWidth: lineCount > 99 ? '46px' : '38px',
            padding: '12px 10px',
            fontFamily: CODE_FONT_FAMILY,
            fontSize: '13px',
            lineHeight: '21px',
            boxSizing: 'border-box',
          }}
          aria-hidden="true"
        >
          {lineNumbers.map((num) => (
            <div key={num} style={{ height: '21px', lineHeight: '21px' }}>
              {num}
            </div>
          ))}
        </div>

        {/* Code Canvas: Both <pre> and <textarea> share grid-area 1/1 for exact 1:1 dimensions */}
        <div
          className="grid flex-1 min-w-0"
          style={{ gridTemplateColumns: 'minmax(100%, max-content)' }}
        >
          {/* Layer 1: Background Syntax-Highlighted Code (drives exact content width & height; selectable in Read Mode) */}
          <pre
            className={`aether-code-editor-layer m-0 font-mono whitespace-pre z-0 min-w-full w-max box-border ${
              readOnly ? 'select-text cursor-text' : 'pointer-events-none select-none'
            }`}
            style={sharedCodeStyle}
            aria-hidden={!readOnly}
          >
            <code className="aether-code-editor-code">
              {highlightedTokens}
              {(safeValue === '' || safeValue.endsWith('\n')) && ' '}
            </code>
          </pre>

          {/* Layer 2: Foreground Transparent Textarea (exact 1:1 overlay, zero internal scroll desync; omitted in Read Mode) */}
          {!readOnly && (
            <textarea
              ref={textareaRef}
              value={safeValue}
              rows={1}
              wrap="off"
              onChange={(e) => {
                pushUndoSnapshot(
                  {
                    value: safeValue,
                    selectionStart: e.target.selectionStart ?? safeValue.length,
                    selectionEnd: e.target.selectionEnd ?? safeValue.length,
                  },
                  true
                );
                onChange(e.target.value);
              }}
              onKeyDown={(e) => {
                // Run code shortcut: Ctrl/Cmd+Enter
                if ((e.ctrlKey || e.metaKey) && e.key === 'Enter') {
                  e.preventDefault();
                  e.stopPropagation();
                  void handleRunCode();
                  return;
                }

                // Toggle integrated terminal: Ctrl+`
                if (e.ctrlKey && e.key === '`') {
                  e.preventDefault();
                  e.stopPropagation();
                  handleToggleTerminal();
                  return;
                }

                // VS Code Local Undo / Redo (Ctrl/Cmd+Z, Ctrl/Cmd+Shift+Z, Ctrl/Cmd+Y)
                if ((e.ctrlKey || e.metaKey) && !e.altKey) {
                  const lowerKey = e.key.toLowerCase();
                  if (lowerKey === 'z' || lowerKey === 'y') {
                    const isRedo = (lowerKey === 'z' && e.shiftKey) || (lowerKey === 'y' && !e.shiftKey);
                    const isUndo = lowerKey === 'z' && !e.shiftKey;
                    const ta = e.currentTarget;
                    if (isUndo && undoStackRef.current.length > 0) {
                      e.preventDefault();
                      e.stopPropagation();
                      const prev = undoStackRef.current.pop()!;
                      redoStackRef.current.push({
                        value: safeValue,
                        selectionStart: ta.selectionStart,
                        selectionEnd: ta.selectionEnd,
                      });
                      onChange(prev.value);
                      requestAnimationFrame(() => {
                        ta.setSelectionRange(prev.selectionStart, prev.selectionEnd);
                      });
                      return;
                    }
                    if (isRedo && redoStackRef.current.length > 0) {
                      e.preventDefault();
                      e.stopPropagation();
                      const next = redoStackRef.current.pop()!;
                      undoStackRef.current.push({
                        value: safeValue,
                        selectionStart: ta.selectionStart,
                        selectionEnd: ta.selectionEnd,
                      });
                      onChange(next.value);
                      requestAnimationFrame(() => {
                        ta.setSelectionRange(next.selectionStart, next.selectionEnd);
                      });
                      return;
                    }
                  }
                }

                // VS Code 4-space Tab / Shift+Tab / Enter / Backspace & Bracket/Quote/Tag Auto-Completion
                const outcome = computeCodeEditorKeyOutcome(e, safeValue, language);
                if (outcome.handled) {
                  e.preventDefault();
                  e.stopPropagation();
                  const ta = e.currentTarget;
                  if (outcome.nextValue !== undefined && outcome.nextValue !== safeValue) {
                    pushUndoSnapshot(
                      {
                        value: safeValue,
                        selectionStart: ta.selectionStart,
                        selectionEnd: ta.selectionEnd,
                      },
                      false
                    );
                    onChange(outcome.nextValue);
                  }
                  if (outcome.selectionStart !== undefined && outcome.selectionEnd !== undefined) {
                    const start = outcome.selectionStart;
                    const end = outcome.selectionEnd;
                    requestAnimationFrame(() => {
                      ta.setSelectionRange(start, end);
                    });
                  }
                }
              }}
              placeholder={placeholder !== undefined ? placeholder : `# Enter ${langTheme.name} code... (Tab = 4 spaces · Ctrl+Enter to run)`}
              spellCheck={false}
              autoCapitalize="off"
              autoComplete="off"
              autoCorrect="off"
              className={`aether-code-editor-layer m-0 w-full h-full min-w-full min-h-full font-mono whitespace-pre overflow-hidden bg-transparent text-transparent focus:outline-none resize-none z-10 box-border appearance-none ${
                darkMode
                  ? 'caret-cyan-400 selection:bg-cyan-500/35 selection:text-transparent placeholder:text-slate-500/40'
                  : 'caret-blue-600 selection:bg-blue-500/25 selection:text-transparent placeholder:text-slate-400'
              }`}
              style={sharedCodeStyle}
            />
          )}
        </div>
      </div>

      {/* VS Code Integrated Bottom Terminal */}
      <AnimatePresence initial={false}>
        {terminalOpen && (
          <motion.div
            initial={{ height: 0, opacity: 0 }}
            animate={{ height: 'auto', opacity: 1 }}
            exit={{ height: 0, opacity: 0 }}
            transition={{ duration: 0.2, ease: [0.22, 1, 0.36, 1] }}
            className={`overflow-hidden border-t shrink-0 flex flex-col ${
              isCompanion ? 'max-h-[46%]' : 'max-h-80'
            } ${
              darkMode
                ? 'bg-[#181818] border-white/10 text-[#cccccc]'
                : 'bg-[#111520] border-slate-300 text-slate-200'
            }`}
          >
            {/* VS Code Terminal Tab Header */}
            <div className="px-3 py-1.5 flex items-center justify-between gap-2 border-b border-white/[0.08] bg-white/[0.02] text-[10px] font-mono select-none shrink-0">
              <div className="flex items-center gap-3 min-w-0">
                <span className="inline-flex items-center gap-1.5 font-sans font-semibold uppercase tracking-wider text-slate-100 border-b border-cyan-400 pb-0.5 -mb-0.5">
                  <Terminal className="w-3 h-3 text-cyan-400 shrink-0" />
                  <span>TERMINAL</span>
                </span>
                {terminalActive ? (
                  <span className="flex items-center gap-1.5 text-emerald-300 truncate">
                    <Loader2 className="w-3 h-3 animate-spin shrink-0" />
                    <span className="truncate">{runStatusText || langTheme.name}</span>
                  </span>
                ) : lastRunMeta ? (
                  <span className="text-slate-400 truncate tabular-nums">
                    {lastRunMeta.runtimeLabel} · exit {lastRunMeta.exitCode} · {lastRunMeta.durationMs}ms
                  </span>
                ) : (
                  <span className="text-slate-400 truncate">
                    bash · {langTheme.name}
                  </span>
                )}
              </div>

              <div className="flex items-center gap-1 shrink-0">
                {segments.length > 0 && !htmlPreviewDoc && (
                  <button
                    type="button"
                    onClick={handleCopyOutput}
                    className="p-1 rounded hover:bg-white/10 text-slate-400 hover:text-white transition cursor-pointer"
                    title={copiedOutput ? 'Copied terminal transcript' : 'Copy terminal transcript'}
                  >
                    {copiedOutput ? <Check className="w-3 h-3 text-emerald-400" /> : <Copy className="w-3 h-3" />}
                  </button>
                )}
                <button
                  type="button"
                  onClick={handleClearTerminal}
                  className="p-1 rounded hover:bg-white/10 text-slate-400 hover:text-white transition cursor-pointer"
                  title="Clear terminal"
                >
                  <Trash2 className="w-3 h-3" />
                </button>
                <button
                  type="button"
                  onClick={() => {
                    if (activeSessionIdRef.current) {
                      void killInteractiveSession(activeSessionIdRef.current);
                      activeSessionIdRef.current = null;
                    }
                    if (isRunning) abortControllerRef.current?.abort();
                    setIsRunning(false);
                    setAwaitingFallbackInput(false);
                    setTerminalOpen(false);
                  }}
                  className="p-1 rounded hover:bg-white/10 text-slate-400 hover:text-white transition cursor-pointer"
                  title="Close terminal panel"
                >
                  <X className="w-3 h-3" />
                </button>
              </div>
            </div>

            {/* Unified VS Code Terminal Stream (Borderless inline cursor directly on active terminal line) */}
            <div
              ref={terminalBodyRef}
              onClick={() => {
                if (typeof window !== 'undefined' && window.getSelection()?.toString()) return;
                terminalInputRef.current?.focus();
              }}
              className="flex-1 min-h-[112px] overflow-auto cursor-text"
            >
              {htmlPreviewDoc ? (
                <iframe
                  title="Live Code Preview"
                  sandbox="allow-scripts"
                  srcDoc={htmlPreviewDoc}
                  className="w-full h-52 bg-white border-0 block"
                />
              ) : (
                <div
                  className="px-3.5 py-2.5 text-[12.5px] leading-[19px] font-mono select-text whitespace-pre-wrap break-words"
                  style={{ fontFamily: CODE_FONT_FAMILY }}
                >
                  {/* Completed terminal lines */}
                  {historySegments.map((seg) => (
                    <span
                      key={seg.id}
                      className={
                        seg.kind === 'prompt'
                          ? 'text-cyan-300'
                          : seg.kind === 'stderr'
                          ? 'text-rose-400'
                          : seg.kind === 'stdin'
                          ? 'text-amber-200'
                          : seg.kind === 'meta'
                          ? 'text-slate-500'
                          : 'text-[#d4d4d4]'
                      }
                    >
                      {seg.text}
                    </span>
                  ))}

                  {/* Active live terminal input line (inline after program prompt OR bash prompt) */}
                  <div className="flex items-baseline flex-wrap gap-0 min-h-[19px]">
                    {terminalActive ? (
                      activeLineSegments.map((seg) => (
                        <span
                          key={seg.id}
                          className={
                            seg.kind === 'stderr' ? 'text-rose-400' : 'text-[#d4d4d4]'
                          }
                        >
                          {seg.text}
                        </span>
                      ))
                    ) : (
                      <span className="select-none shrink-0 mr-1.5">
                        <span className="text-emerald-400 font-semibold">~/aether</span>{' '}
                        <span className="text-slate-400">$</span>
                      </span>
                    )}
                    <input
                      ref={terminalInputRef}
                      type="text"
                      value={terminalDraft}
                      onChange={(e) => setTerminalDraft(e.target.value)}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter') {
                          e.preventDefault();
                          e.stopPropagation();
                          void handleTerminalLineSubmit(false);
                          return;
                        }
                        if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'c') {
                          e.preventDefault();
                          e.stopPropagation();
                          if (terminalActive) {
                            if (activeSessionIdRef.current) {
                              void killInteractiveSession(activeSessionIdRef.current);
                              activeSessionIdRef.current = null;
                            }
                            abortControllerRef.current?.abort();
                            appendSegment('stderr', `${terminalDraft}^C\n`);
                            setTerminalDraft('');
                            setIsRunning(false);
                            setAwaitingFallbackInput(false);
                            setRunStatusText('');
                          } else {
                            appendSegment('prompt', `~/aether $ ${terminalDraft}^C\n`);
                            setTerminalDraft('');
                          }
                          return;
                        }
                        if (e.ctrlKey && e.key.toLowerCase() === 'd') {
                          e.preventDefault();
                          e.stopPropagation();
                          if (terminalActive) {
                            void handleTerminalLineSubmit(true);
                          }
                          return;
                        }
                        if (e.ctrlKey && e.key.toLowerCase() === 'l' && !terminalActive) {
                          e.preventDefault();
                          e.stopPropagation();
                          handleClearTerminal();
                          return;
                        }
                        if (e.key === 'ArrowUp' && cmdHistory.length > 0) {
                          e.preventDefault();
                          e.stopPropagation();
                          const nextIdx =
                            historyCursor === -1
                              ? cmdHistory.length - 1
                              : Math.max(0, historyCursor - 1);
                          setHistoryCursor(nextIdx);
                          setTerminalDraft(cmdHistory[nextIdx] ?? '');
                          return;
                        }
                        if (e.key === 'ArrowDown' && historyCursor !== -1) {
                          e.preventDefault();
                          e.stopPropagation();
                          if (historyCursor + 1 >= cmdHistory.length) {
                            setHistoryCursor(-1);
                            setTerminalDraft('');
                          } else {
                            const nextIdx = historyCursor + 1;
                            setHistoryCursor(nextIdx);
                            setTerminalDraft(cmdHistory[nextIdx] ?? '');
                          }
                          return;
                        }
                        // Prevent workspace block shortcuts from intercepting typing in terminal
                        e.stopPropagation();
                      }}
                      spellCheck={false}
                      autoCapitalize="off"
                      autoComplete="off"
                      autoCorrect="off"
                      aria-label={terminalActive ? 'Terminal stdin' : 'Terminal command prompt'}
                      className="flex-1 min-w-[4rem] bg-transparent border-0 outline-none p-0 m-0 text-[12.5px] leading-[19px] font-mono text-[#e5e7eb] caret-emerald-400"
                    />
                  </div>
                </div>
              )}
            </div>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
};
