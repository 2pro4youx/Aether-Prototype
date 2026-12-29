import React, { useRef, useState, useMemo, useEffect, useCallback } from 'react';
import { motion, AnimatePresence } from 'motion/react';
import { Copy, Check, Code2, Play, Square, Terminal, Sparkles, X, Loader2 } from 'lucide-react';
import { SUPPORTED_LANGUAGES, getLanguageTheme } from './languageThemes';
import { detectCodeLanguage, runCodeSnippet, codeNeedsStdin, CodeRunResult } from './codeRunner';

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
// Natural Coding Indent on Tab, Shift+Tab, and Smart Enter
// ============================================================================
export function handleCodeIndentKeyDown(
  e: React.KeyboardEvent<HTMLTextAreaElement>,
  value: string,
  onChange: (newValue: string) => void,
  language: string = 'python'
): boolean {
  if (e.nativeEvent.isComposing) return false;
  const textarea = e.currentTarget;
  const { selectionStart, selectionEnd } = textarea;
  const isPython = language.toLowerCase() === 'python' || language.toLowerCase() === 'py';
  const indentSize = isPython ? 4 : 2;
  const indent = ' '.repeat(indentSize);
  const outdentRegex = new RegExp(`^ {1,${indentSize}}`);

  // 1. TAB or SHIFT+TAB (Natural Indentation)
  if (e.key === 'Tab') {
    e.preventDefault();
    e.stopPropagation();

    // Multi-line selection indent/outdent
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
        // Shift+Tab: Outdent lines
        let removedFirstLine = 0;
        let totalRemoved = 0;
        const outdentedLines = lines.map((line, idx) => {
          let match = line.match(outdentRegex);
          if (!match && line.startsWith('\t')) {
            match = ['\t'];
          }
          if (match) {
            const count = match[0].length;
            totalRemoved += count;
            if (idx === 0) removedFirstLine = count;
            return line.substring(count);
          }
          return line;
        });

        const newBlock = outdentedLines.join('\n');
        const newValue =
          value.substring(0, firstLineStart) + newBlock + value.substring(lastLineEnd);
        onChange(newValue);

        requestAnimationFrame(() => {
          textarea.setSelectionRange(
            Math.max(firstLineStart, selectionStart - removedFirstLine),
            Math.max(firstLineStart, selectionEnd - totalRemoved)
          );
        });
      } else {
        // Tab: Indent lines
        const indentedLines = lines.map((line) => indent + line);
        const newBlock = indentedLines.join('\n');
        const addedTotal = indent.length * lines.length;
        const newValue =
          value.substring(0, firstLineStart) + newBlock + value.substring(lastLineEnd);
        onChange(newValue);

        requestAnimationFrame(() => {
          textarea.setSelectionRange(
            selectionStart + indent.length,
            selectionEnd + addedTotal
          );
        });
      }
    } else {
      // Single cursor
      if (e.shiftKey) {
        // Shift+Tab: Outdent current line even when cursor is at column 0
        const lineStart = value.lastIndexOf('\n', selectionStart - 1) + 1;
        const lineEndIndex = value.indexOf('\n', lineStart);
        const fullLine = value.substring(lineStart, lineEndIndex === -1 ? value.length : lineEndIndex);
        let match = fullLine.match(outdentRegex);
        if (!match && fullLine.startsWith('\t')) {
          match = ['\t'];
        }
        if (match) {
          const count = match[0].length;
          const newValue =
            value.substring(0, lineStart) + value.substring(lineStart + count);
          onChange(newValue);
          requestAnimationFrame(() => {
            const newPos = Math.max(lineStart, selectionStart - count);
            textarea.setSelectionRange(newPos, newPos);
          });
        }
      } else {
        // Tab: Insert natural spaces at cursor
        const newValue =
          value.substring(0, selectionStart) + indent + value.substring(selectionEnd);
        onChange(newValue);
        requestAnimationFrame(() => {
          const newPos = selectionStart + indent.length;
          textarea.setSelectionRange(newPos, newPos);
        });
      }
    }
    return true;
  }

  // 2. ENTER: Smart Auto-Indent (copies leading spaces, adds indent after ':' or '{')
  if (e.key === 'Enter' && !e.ctrlKey && !e.metaKey) {
    e.preventDefault();
    e.stopPropagation();
    const lineStart = value.lastIndexOf('\n', selectionStart - 1) + 1;
    const currentLine = value.substring(lineStart, selectionStart);
    const indentMatch = currentLine.match(/^[ \t]*/);
    let currentIndent = indentMatch ? indentMatch[0] : '';

    const trimmed = currentLine.trimEnd();
    const shouldAddExtraIndent =
      trimmed.endsWith(':') ||
      trimmed.endsWith('{') ||
      trimmed.endsWith('[') ||
      trimmed.endsWith('(');

    if (shouldAddExtraIndent) {
      currentIndent += indent;
    }

    const insertion = '\n' + currentIndent;
    const newValue =
      value.substring(0, selectionStart) + insertion + value.substring(selectionEnd);
    onChange(newValue);

    requestAnimationFrame(() => {
      const newPos = selectionStart + insertion.length;
      textarea.setSelectionRange(newPos, newPos);
    });
    return true;
  }

  // 3. BACKSPACE: Smart un-indent if cursor is surrounded only by indent spaces
  if (e.key === 'Backspace' && selectionStart === selectionEnd && selectionStart > 0) {
    const lineStart = value.lastIndexOf('\n', selectionStart - 1) + 1;
    const textBefore = value.substring(lineStart, selectionStart);
    if (textBefore.length > 0 && /^ +$/.test(textBefore)) {
      const spacesToDelete =
        textBefore.length % indentSize === 0 ? indentSize : textBefore.length % indentSize;
      e.preventDefault();
      e.stopPropagation();
      const newValue =
        value.substring(0, selectionStart - spacesToDelete) + value.substring(selectionStart);
      onChange(newValue);
      requestAnimationFrame(() => {
        const newPos = selectionStart - spacesToDelete;
        textarea.setSelectionRange(newPos, newPos);
      });
      return true;
    }
  }

  return false;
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
  const [runResult, setRunResult] = useState<CodeRunResult | null>(null);
  const [showStdin, setShowStdin] = useState(false);
  const [stdinText, setStdinText] = useState('');
  const [copiedOutput, setCopiedOutput] = useState(false);
  const [showWarnings, setShowWarnings] = useState(false);

  const textareaRef = useRef<HTMLTextAreaElement>(null);
  const stdinRef = useRef<HTMLTextAreaElement>(null);
  const abortControllerRef = useRef<AbortController | null>(null);

  const safeValue = value ?? '';
  const langTheme = getLanguageTheme(language);
  const tabSize = language.toLowerCase() === 'python' || language.toLowerCase() === 'py' ? 4 : 2;
  const lineCount = Math.max(1, safeValue.split('\n').length);
  const expectsStdin = useMemo(
    () => codeNeedsStdin(safeValue, langTheme.id),
    [safeValue, langTheme.id]
  );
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
      abortControllerRef.current?.abort();
    };
  }, []);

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

  const handleRunCode = useCallback(async () => {
    if (isRunning) {
      abortControllerRef.current?.abort();
      return;
    }

    // Run a final instant detection pass before executing if auto-detect is enabled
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

    // If code reads from stdin (scanf / cin / input()) and no stdin has been entered yet,
    // smoothly reveal the stdin bar so the user can enter input immediately.
    if (codeNeedsStdin(safeValue, effectiveLang) && !stdinText.trim()) {
      setShowStdin(true);
    }

    const controller = new AbortController();
    abortControllerRef.current = controller;
    setIsRunning(true);
    setShowWarnings(false);
    setRunStatusText(`Running ${getLanguageTheme(effectiveLang).name}...`);

    try {
      const result = await runCodeSnippet(safeValue, effectiveLang, {
        stdin: stdinText,
        signal: controller.signal,
        onStatus: (msg) => setRunStatusText(msg),
      });
      setRunResult(result);
    } finally {
      if (abortControllerRef.current === controller) {
        abortControllerRef.current = null;
      }
      setIsRunning(false);
      setRunStatusText('');
    }
  }, [isRunning, langTheme.id, autoDetectEnabled, safeValue, onLanguageChange, stdinText]);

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
    if (!runResult) return;
    const text = [runResult.stdout, runResult.returnValue ? `=> ${runResult.returnValue}` : '', runResult.stderr]
      .filter(Boolean)
      .join('\n');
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

  return (
    <div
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
      {/* Code Block Header (OneNote Palette with Auto Language Indicator & Run Button) */}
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

          {/* Auto-detected subtle badge */}
          {autoDetectEnabled && wasAutoDetected && (
            <span
              className={`hidden sm:inline-flex items-center gap-0.5 text-[9px] font-sans font-semibold px-1.5 py-0.5 rounded-full border ${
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

          {/* Line Count Badge */}
          <span
            className={`hidden sm:inline-block text-[10px] px-1.5 py-0.5 rounded whitespace-nowrap ${
              darkMode ? 'bg-white/5 text-slate-400' : 'bg-black/5 text-slate-500'
            }`}
          >
            {lineCount} {lineCount === 1 ? 'line' : 'lines'}
          </span>
        </div>

        {/* Right Header Actions: Run Button + Stdin Toggle + Copy Button + Custom Actions */}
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

          {/* Optional Stdin Toggle */}
          <button
            type="button"
            onClick={() => setShowStdin((s) => !s)}
            className={`px-1.5 py-1 sm:py-0.5 rounded text-[10px] font-sans transition-all flex items-center gap-1 active:scale-95 cursor-pointer ${
              showStdin || stdinText
                ? darkMode
                  ? 'bg-cyan-500/20 text-cyan-300 ring-1 ring-cyan-500/30'
                  : 'bg-sky-100 text-sky-700 ring-1 ring-sky-300'
                : expectsStdin
                ? darkMode
                  ? 'bg-amber-500/15 hover:bg-amber-500/25 text-amber-300 ring-1 ring-amber-400/30'
                  : 'bg-amber-50 hover:bg-amber-100 text-amber-700 ring-1 ring-amber-300'
                : darkMode
                ? 'bg-white/5 hover:bg-white/15 text-slate-400 hover:text-slate-200'
                : 'bg-black/5 hover:bg-black/10 text-slate-500 hover:text-slate-800'
            }`}
            title={
              expectsStdin
                ? 'This code reads from stdin (scanf / cin / input) — click to enter test input'
                : 'Provide standard input (stdin) for input() / scanf / cin'
            }
          >
            <Terminal className="w-3 h-3" />
            <span className="hidden sm:inline">Input</span>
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

      {/* Collapsible Stdin Bar */}
      <AnimatePresence initial={false}>
        {showStdin && (
          <motion.div
            initial={{ height: 0, opacity: 0 }}
            animate={{ height: 'auto', opacity: 1 }}
            exit={{ height: 0, opacity: 0 }}
            transition={{ duration: 0.24, ease: [0.16, 1, 0.3, 1] }}
            className={`overflow-hidden border-b ${
              darkMode ? 'bg-[#10131e] border-white/5' : 'bg-slate-50 border-slate-200'
            }`}
          >
            <div className="px-3 py-2 flex items-start gap-2">
              <span
                className={`text-[10px] font-mono uppercase tracking-wider pt-1 shrink-0 ${
                  darkMode ? 'text-cyan-400/80' : 'text-sky-700'
                }`}
              >
                stdin:
              </span>
              <textarea
                ref={stdinRef}
                value={stdinText}
                onChange={(e) => setStdinText(e.target.value)}
                onKeyDown={(e) => {
                  if ((e.ctrlKey || e.metaKey) && e.key === 'Enter') {
                    e.preventDefault();
                    e.stopPropagation();
                    void handleRunCode();
                  }
                }}
                rows={2}
                placeholder="Enter program input lines here (e.g., aaabbcc) — press Ctrl+Enter to run..."
                className={`flex-1 bg-transparent font-mono text-xs focus:outline-none resize-none ${
                  darkMode
                    ? 'text-slate-200 placeholder:text-slate-500'
                    : 'text-slate-800 placeholder:text-slate-400'
                }`}
              />
            </div>
          </motion.div>
        )}
      </AnimatePresence>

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
              onChange={(e) => onChange(e.target.value)}
              onKeyDown={(e) => {
                if ((e.ctrlKey || e.metaKey) && e.key === 'Enter') {
                  e.preventDefault();
                  e.stopPropagation();
                  void handleRunCode();
                  return;
                }
                handleCodeIndentKeyDown(e, safeValue, onChange, language);
              }}
              placeholder={placeholder || `# Enter ${langTheme.name} implementation... (Ctrl+Enter to run)`}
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

      {/* Animated Output Terminal Console */}
      <AnimatePresence initial={false}>
        {(isRunning || runResult) && (
          <motion.div
            initial={{ height: 0, opacity: 0 }}
            animate={{ height: 'auto', opacity: 1 }}
            exit={{ height: 0, opacity: 0 }}
            transition={{ duration: 0.22, ease: [0.22, 1, 0.36, 1] }}
            className={`overflow-hidden border-t shrink-0 ${
              darkMode
                ? 'bg-[#0b0e17] border-white/10 text-slate-200'
                : 'bg-slate-900 border-slate-300 text-slate-100'
            }`}
          >
            {/* Output Console Header */}
            <div className="px-3 py-1.5 flex items-center justify-between gap-2 border-b border-white/10 bg-white/[0.03] text-[10px] font-mono select-none">
              <div className="flex items-center gap-2 min-w-0">
                {isRunning ? (
                  <>
                    <Loader2 className="w-3 h-3 animate-spin text-emerald-400 shrink-0" />
                    <span className="text-emerald-300 truncate">{runStatusText || 'Running...'}</span>
                  </>
                ) : runResult ? (
                  <>
                    <span
                      className={`w-2 h-2 rounded-full shrink-0 ${
                        runResult.status === 'success'
                          ? 'bg-emerald-400 shadow-[0_0_6px_rgba(52,211,153,0.8)]'
                          : 'bg-rose-400 shadow-[0_0_6px_rgba(251,113,133,0.8)]'
                      }`}
                    />
                    <span className="font-bold uppercase tracking-wider text-slate-300 truncate">
                      Output · {runResult.runtimeLabel}
                    </span>
                    <span className="text-slate-500 shrink-0">{runResult.durationMs}ms</span>
                  </>
                ) : null}
              </div>

              {!isRunning && runResult && (
                <div className="flex items-center gap-1 shrink-0">
                  {!runResult.htmlPreview && (
                    <button
                      type="button"
                      onClick={handleCopyOutput}
                      className="px-1.5 py-0.5 rounded bg-white/5 hover:bg-white/15 text-slate-300 hover:text-white transition cursor-pointer flex items-center gap-1"
                      title="Copy output"
                    >
                      {copiedOutput ? <Check className="w-2.5 h-2.5 text-emerald-400" /> : <Copy className="w-2.5 h-2.5" />}
                      <span>{copiedOutput ? 'Copied' : 'Copy'}</span>
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => setRunResult(null)}
                    className="p-0.5 rounded hover:bg-white/15 text-slate-400 hover:text-white transition cursor-pointer"
                    title="Close output console"
                  >
                    <X className="w-3 h-3" />
                  </button>
                </div>
              )}
            </div>

            {/* Output Body */}
            {!isRunning && runResult && (
              <div className="max-h-64 overflow-auto">
                {runResult.htmlPreview ? (
                  <iframe
                    title="Live Code Preview"
                    sandbox="allow-scripts"
                    srcDoc={runResult.htmlPreview}
                    className="w-full h-52 bg-white border-0 block"
                  />
                ) : (
                  <div className="p-3 font-mono text-xs leading-relaxed space-y-2 select-text">
                    {runResult.stdinEmptyHint && (
                      <div className="px-2.5 py-1.5 rounded-lg bg-amber-500/10 border border-amber-400/25 text-amber-200/90 text-[11px] font-sans flex items-center justify-between gap-2">
                        <span>
                          This program reads from standard input (<code className="font-mono text-amber-300">stdin</code>), which was empty. Type input in the <strong>stdin</strong> bar above and run again.
                        </span>
                        <button
                          type="button"
                          onClick={() => {
                            setShowStdin(true);
                            requestAnimationFrame(() => stdinRef.current?.focus());
                          }}
                          className="px-2 py-0.5 rounded bg-amber-500/20 hover:bg-amber-500/30 text-amber-200 text-[10px] font-semibold shrink-0 cursor-pointer transition"
                        >
                          Enter Input
                        </button>
                      </div>
                    )}
                    {runResult.stdout && (
                      <pre className="m-0 whitespace-pre-wrap break-words text-emerald-200/95">
                        {runResult.stdout}
                      </pre>
                    )}
                    {runResult.returnValue && (
                      <div className="text-cyan-300/90 whitespace-pre-wrap break-words">
                        <span className="opacity-50 select-none">=&gt; </span>
                        {runResult.returnValue}
                      </div>
                    )}
                    {runResult.stderr && (
                      <pre className="m-0 whitespace-pre-wrap break-words text-rose-300">
                        {runResult.stderr}
                      </pre>
                    )}
                    {runResult.warnings && (
                      <div className="pt-1 border-t border-white/5">
                        <button
                          type="button"
                          onClick={() => setShowWarnings((w) => !w)}
                          className="text-[10px] font-sans text-amber-300/80 hover:text-amber-200 transition cursor-pointer flex items-center gap-1"
                        >
                          <span>{showWarnings ? '▾' : '▸'} Compiler / runtime warnings (non-fatal)</span>
                        </button>
                        {showWarnings && (
                          <pre className="mt-1.5 m-0 whitespace-pre-wrap break-words text-amber-200/75 text-[11px]">
                            {runResult.warnings}
                          </pre>
                        )}
                      </div>
                    )}
                    {!runResult.stdout && !runResult.returnValue && !runResult.stderr && !runResult.stdinEmptyHint && (
                      <div className="text-slate-500 italic">
                        Program finished with no output.
                      </div>
                    )}
                  </div>
                )}
              </div>
            )}
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
};
