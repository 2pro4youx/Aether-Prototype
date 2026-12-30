import { spawn, spawnSync } from 'child_process';
import fs from 'fs';
import os from 'os';
import path from 'path';

export interface ServerCodeRunResult {
  status: 'success' | 'error';
  stdout: string;
  stderr: string;
  warnings?: string;
  durationMs: number;
  runtimeLabel: string;
}

const MAX_OUTPUT_BYTES = 128 * 1024;
const COMPILE_TIMEOUT_MS = 15_000;
const EXEC_TIMEOUT_MS = 9_000;
const REMOTE_TIMEOUT_MS = 18_000;

const SAFE_ENV_PATH =
  process.env.PATH || '/usr/local/sbin:/usr/local/bin:/usr/sbin:/usr/bin:/sbin:/bin';

const binaryAvailabilityCache = new Map<string, boolean>();

function hasBinary(binName: string): boolean {
  const cached = binaryAvailabilityCache.get(binName);
  if (cached !== undefined) return cached;
  try {
    const res = spawnSync('which', [binName], {
      stdio: 'ignore',
      timeout: 2000,
    });
    const ok = res.status === 0;
    binaryAvailabilityCache.set(binName, ok);
    return ok;
  } catch {
    binaryAvailabilityCache.set(binName, false);
    return false;
  }
}

function makeSanitizedEnv(tmpDir: string): NodeJS.ProcessEnv {
  return {
    PATH: SAFE_ENV_PATH,
    LANG: 'C.UTF-8',
    LC_ALL: 'C.UTF-8',
    HOME: tmpDir,
    TMPDIR: tmpDir,
  };
}

function runSubprocess(
  command: string,
  args: string[],
  options: {
    cwd: string;
    stdin?: string;
    timeoutMs: number;
  }
): Promise<{
  code: number | null;
  signal: NodeJS.Signals | null;
  stdout: string;
  stderr: string;
  timedOut: boolean;
  truncated: boolean;
}> {
  return new Promise((resolve, reject) => {
    const child = spawn(command, args, {
      cwd: options.cwd,
      env: makeSanitizedEnv(options.cwd),
      stdio: ['pipe', 'pipe', 'pipe'],
    });

    const outChunks: Buffer[] = [];
    const errChunks: Buffer[] = [];
    let totalBytes = 0;
    let truncated = false;
    let timedOut = false;
    let settled = false;

    const timer = setTimeout(() => {
      timedOut = true;
      try {
        child.kill('SIGKILL');
      } catch {
        // ignore kill error
      }
    }, options.timeoutMs);

    const appendChunk = (target: Buffer[], chunk: Buffer) => {
      if (totalBytes >= MAX_OUTPUT_BYTES) {
        truncated = true;
        return;
      }
      const remaining = MAX_OUTPUT_BYTES - totalBytes;
      if (chunk.length > remaining) {
        target.push(chunk.subarray(0, remaining));
        totalBytes += remaining;
        truncated = true;
      } else {
        target.push(chunk);
        totalBytes += chunk.length;
      }
    };

    child.stdout?.on('data', (chunk: Buffer) => appendChunk(outChunks, chunk));
    child.stderr?.on('data', (chunk: Buffer) => appendChunk(errChunks, chunk));

    child.on('error', (err) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      reject(err);
    });

    child.on('close', (code, signal) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      resolve({
        code,
        signal,
        stdout: Buffer.concat(outChunks).toString('utf8'),
        stderr: Buffer.concat(errChunks).toString('utf8'),
        timedOut,
        truncated,
      });
    });

    try {
      if (child.stdin) {
        child.stdin.on('error', () => {
          // Ignore EPIPE when child exits before reading all stdin
        });
        if (options.stdin) {
          child.stdin.write(options.stdin);
        }
        child.stdin.end();
      }
    } catch {
      // ignore stdin write errors
    }
  });
}

// Built-in local Python SQLite runner script so SQL works offline/locally with zero external API latency
const PYTHON_SQLITE_RUNNER = `
import sqlite3, sys

sql_text = sys.stdin.read()
conn = sqlite3.connect(':memory:')
conn.row_factory = sqlite3.Row
cur = conn.cursor()

buf = []
outputs = []

def run_stmt(stmt):
    s = stmt.strip()
    if not s:
        return
    cur.execute(s)
    if cur.description:
        cols = [d[0] for d in cur.description]
        rows = cur.fetchall()
        str_rows = [[('NULL' if v is None else str(v)) for v in row] for row in rows]
        widths = [len(c) for c in cols]
        for r in str_rows:
            for idx, cell in enumerate(r):
                if len(cell) > widths[idx]:
                    widths[idx] = min(len(cell), 64)
        header = ' | '.join(c.ljust(widths[i]) for i, c in enumerate(cols))
        sep = '-+-'.join('-' * widths[i] for i in range(len(cols)))
        lines = [header, sep]
        for r in str_rows:
            lines.append(' | '.join((r[i][:64]).ljust(widths[i]) for i in range(len(cols))))
        outputs.append('\\n'.join(lines))
    elif cur.rowcount is not None and cur.rowcount >= 0:
        first_kw = s.split(None, 1)[0].upper() if s.split() else ''
        if first_kw in ('INSERT', 'UPDATE', 'DELETE'):
            outputs.append(f"({first_kw}: {cur.rowcount} row{'s' if cur.rowcount != 1 else ''} affected)")

def split_sql_statements(text):
    stmts = []
    cur_buf = []
    i = 0
    n = len(text)
    in_single = False
    in_double = False
    in_line_comment = False
    in_block_comment = False
    while i < n:
        ch = text[i]
        nxt = text[i + 1] if i + 1 < n else ''
        if in_line_comment:
            cur_buf.append(ch)
            if ch == '\\n':
                in_line_comment = False
        elif in_block_comment:
            cur_buf.append(ch)
            if ch == '*' and nxt == '/':
                cur_buf.append(nxt)
                i += 1
                in_block_comment = False
        elif in_single:
            cur_buf.append(ch)
            if ch == "'":
                if nxt == "'":
                    cur_buf.append(nxt)
                    i += 1
                else:
                    in_single = False
        elif in_double:
            cur_buf.append(ch)
            if ch == '"':
                if nxt == '"':
                    cur_buf.append(nxt)
                    i += 1
                else:
                    in_double = False
        else:
            if ch == '-' and nxt == '-':
                in_line_comment = True
                cur_buf.append(ch)
                cur_buf.append(nxt)
                i += 1
            elif ch == '/' and nxt == '*':
                in_block_comment = True
                cur_buf.append(ch)
                cur_buf.append(nxt)
                i += 1
            elif ch == "'":
                in_single = True
                cur_buf.append(ch)
            elif ch == '"':
                in_double = True
                cur_buf.append(ch)
            elif ch == ';':
                s = ''.join(cur_buf).strip()
                if s:
                    stmts.append(s)
                cur_buf.clear()
            else:
                cur_buf.append(ch)
        i += 1
    rem = ''.join(cur_buf).strip()
    if rem:
        stmts.append(rem)
    return stmts

try:
    for stmt in split_sql_statements(sql_text):
        run_stmt(stmt)
    conn.commit()
    if outputs:
        print('\\n\\n'.join(outputs))
except sqlite3.Error as ex:
    sys.stderr.write(f"SQLite Error: {ex}\\n")
    sys.exit(1)
finally:
    conn.close()
`;

async function runLocally(
  lang: string,
  code: string,
  stdin: string,
  startTime: number
): Promise<ServerCodeRunResult | null> {
  const canC = lang === 'c' && hasBinary('gcc');
  const canCpp = lang === 'cpp' && hasBinary('g++');
  const canPy = lang === 'python' && hasBinary('python3');
  const canBash = lang === 'bash' && hasBinary('bash');
  const canSql = lang === 'sql' && hasBinary('python3');
  const canJs = lang === 'javascript' && hasBinary('node');

  if (!canC && !canCpp && !canPy && !canBash && !canSql && !canJs) {
    return null;
  }

  const tmpDir = await fs.promises.mkdtemp(path.join(os.tmpdir(), 'aether-code-'));
  try {
    if (canC || canCpp) {
      const compiler = canCpp ? 'g++' : 'gcc';
      const runtimeLabel = canCpp ? 'C++ (GCC)' : 'C (GCC)';
      const srcFile = path.join(tmpDir, canCpp ? 'main.cpp' : 'main.c');
      const binFile = path.join(tmpDir, 'main');
      await fs.promises.writeFile(srcFile, code, 'utf8');

      const compileArgs = canCpp
        ? ['-std=c++20', '-O2', '-w', srcFile, '-o', binFile]
        : ['-std=c11', '-O2', '-w', srcFile, '-lm', '-o', binFile];

      const compRes = await runSubprocess(compiler, compileArgs, {
        cwd: tmpDir,
        timeoutMs: COMPILE_TIMEOUT_MS,
      });

      if (compRes.timedOut) {
        return {
          status: 'error',
          stdout: '',
          stderr: 'Compilation timed out.',
          durationMs: Math.round(performance.now() - startTime),
          runtimeLabel,
        };
      }

      if (compRes.code !== 0) {
        return {
          status: 'error',
          stdout: '',
          stderr: compRes.stderr.trim() || compRes.stdout.trim() || 'Compilation failed.',
          durationMs: Math.round(performance.now() - startTime),
          runtimeLabel,
        };
      }

      const warnings = compRes.stderr.trim() || undefined;
      const execRes = await runSubprocess(binFile, [], {
        cwd: tmpDir,
        stdin,
        timeoutMs: EXEC_TIMEOUT_MS,
      });

      const truncNotice = execRes.truncated ? '\n[Output truncated at 128 KB]' : '';
      if (execRes.timedOut) {
        return {
          status: 'error',
          stdout: execRes.stdout + truncNotice,
          stderr: `Execution timed out after ${EXEC_TIMEOUT_MS / 1000}s (check for infinite loops or missing input).`,
          warnings,
          durationMs: Math.round(performance.now() - startTime),
          runtimeLabel,
        };
      }

      const isSuccess = execRes.code === 0 && !execRes.signal;
      const errParts = [
        execRes.stderr.trim(),
        execRes.signal ? `Terminated by signal: ${execRes.signal}` : '',
        !execRes.stderr.trim() && !execRes.signal && execRes.code !== 0
          ? `Process exited with code ${execRes.code}`
          : '',
      ].filter(Boolean);

      return {
        status: isSuccess ? 'success' : 'error',
        stdout: execRes.stdout + truncNotice,
        stderr: errParts.join('\n'),
        warnings,
        durationMs: Math.round(performance.now() - startTime),
        runtimeLabel,
      };
    }

    if (canSql) {
      const runnerPath = path.join(tmpDir, 'sql_runner.py');
      await fs.promises.writeFile(runnerPath, PYTHON_SQLITE_RUNNER, 'utf8');
      const execRes = await runSubprocess('python3', ['-u', '-B', runnerPath], {
        cwd: tmpDir,
        stdin: code,
        timeoutMs: EXEC_TIMEOUT_MS,
      });
      return {
        status: execRes.code === 0 && !execRes.timedOut ? 'success' : 'error',
        stdout: execRes.stdout.trimEnd(),
        stderr: execRes.timedOut
          ? 'SQL execution timed out.'
          : execRes.stderr.trim(),
        durationMs: Math.round(performance.now() - startTime),
        runtimeLabel: 'SQLite 3',
      };
    }

    const fileMap: Record<string, { file: string; cmd: string; args: (f: string) => string[]; label: string }> = {
      python: { file: 'main.py', cmd: 'python3', args: (f) => ['-u', '-B', f], label: 'Python 3' },
      bash: { file: 'main.sh', cmd: 'bash', args: (f) => ['--noprofile', '--norc', f], label: 'Bash' },
      javascript: { file: 'main.js', cmd: 'node', args: (f) => [f], label: 'Node.js' },
    };

    const cfg = fileMap[lang];
    const srcFile = path.join(tmpDir, cfg.file);
    await fs.promises.writeFile(srcFile, code, 'utf8');

    const execRes = await runSubprocess(cfg.cmd, cfg.args(srcFile), {
      cwd: tmpDir,
      stdin,
      timeoutMs: EXEC_TIMEOUT_MS,
    });

    const truncNotice = execRes.truncated ? '\n[Output truncated at 128 KB]' : '';
    if (execRes.timedOut) {
      return {
        status: 'error',
        stdout: execRes.stdout + truncNotice,
        stderr: `Execution timed out after ${EXEC_TIMEOUT_MS / 1000}s.`,
        durationMs: Math.round(performance.now() - startTime),
        runtimeLabel: cfg.label,
      };
    }

    const isSuccess = execRes.code === 0 && !execRes.signal;
    return {
      status: isSuccess ? 'success' : 'error',
      stdout: execRes.stdout + truncNotice,
      stderr: [
        execRes.stderr.trim(),
        execRes.signal ? `Terminated by signal: ${execRes.signal}` : '',
      ]
        .filter(Boolean)
        .join('\n'),
      durationMs: Math.round(performance.now() - startTime),
      runtimeLabel: cfg.label,
    };
  } finally {
    fs.promises.rm(tmpDir, { recursive: true, force: true }).catch(() => {
      // ignore temp cleanup failures
    });
  }
}

const GODBOLT_COMPILERS: Record<string, { ids: string[]; label: string; userArgs?: string }> = {
  rust: { ids: ['r1820', 'r1800', 'r1750'], label: 'Rust (rustc)' },
  go: { ids: ['gl12413', 'gl1238', 'gl1260'], label: 'Go' },
  cpp: { ids: ['g141', 'g132', 'g123'], label: 'C++ (GCC)', userArgs: '-std=c++20 -O2 -w' },
  c: { ids: ['cg141', 'cg132', 'cg123'], label: 'C (GCC)', userArgs: '-std=c11 -O2 -w -lm' },
};

async function runViaGodbolt(
  lang: string,
  code: string,
  stdin: string,
  startTime: number
): Promise<ServerCodeRunResult | null> {
  const cfg = GODBOLT_COMPILERS[lang];
  if (!cfg) return null;

  for (const compilerId of cfg.ids) {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), REMOTE_TIMEOUT_MS);
    try {
      const res = await fetch(`https://godbolt.org/api/compiler/${encodeURIComponent(compilerId)}/compile`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Accept: 'application/json',
        },
        body: JSON.stringify({
          source: code,
          options: {
            userArguments: cfg.userArgs || '',
            executeParameters: {
              args: '',
              stdin: stdin || '',
            },
            compilerOptions: {
              executorRequest: true,
            },
            filters: {
              execute: true,
            },
          },
        }),
        signal: controller.signal,
      });

      if (!res.ok) {
        continue;
      }

      const data = (await res.json()) as {
        code?: number;
        timedOut?: boolean;
        didExecute?: boolean;
        stdout?: Array<{ text?: string }>;
        stderr?: Array<{ text?: string }>;
        buildResult?: {
          code?: number;
          timedOut?: boolean;
          stdout?: Array<{ text?: string }>;
          stderr?: Array<{ text?: string }>;
        };
      };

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
          stderr: 'Execution timed out on remote compiler.',
          durationMs: Math.round(performance.now() - startTime),
          runtimeLabel: cfg.label,
        };
      }

      if (buildCode !== 0 && !data.didExecute) {
        return {
          status: 'error',
          stdout: '',
          stderr: buildStderr || joinLines(data.buildResult?.stdout).trim() || 'Compilation failed.',
          durationMs: Math.round(performance.now() - startTime),
          runtimeLabel: cfg.label,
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
        runtimeLabel: cfg.label,
      };
    } catch {
      // Try next compiler ID / provider
    } finally {
      clearTimeout(timer);
    }
  }

  return null;
}

const WANDBOX_FALLBACKS: Record<string, { compiler: string; label: string; options?: string }> = {
  cpp: { compiler: 'gcc-head', label: 'C++ (GCC)', options: 'gnu++2b' },
  c: { compiler: 'gcc-head-c', label: 'C (GCC)', options: 'c11' },
  rust: { compiler: 'rust-head', label: 'Rust (rustc)' },
  go: { compiler: 'go-head', label: 'Go' },
  bash: { compiler: 'bash', label: 'Bash' },
  sql: { compiler: 'sqlite-head', label: 'SQLite' },
  python: { compiler: 'cpython-head', label: 'Python 3' },
};

async function runViaWandboxFallback(
  lang: string,
  code: string,
  stdin: string,
  startTime: number
): Promise<ServerCodeRunResult | null> {
  const cfg = WANDBOX_FALLBACKS[lang];
  if (!cfg) return null;

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 14_000);
  try {
    const res = await fetch('https://wandbox.org/api/compile.json', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        compiler: cfg.compiler,
        code,
        stdin: stdin || '',
        options: cfg.options || '',
      }),
      signal: controller.signal,
    });
    if (!res.ok) return null;

    const data = (await res.json()) as Record<string, unknown>;
    const stdout = String(data.program_output || '');
    const compilerErr = String(data.compiler_error || '').trim();
    const programErr = String(data.program_error || '').trim();
    const signalName = data.signal ? String(data.signal).trim() : '';
    const hasStatus = data.status !== undefined && data.status !== null && String(data.status) !== '';
    const exitCode = hasStatus ? Number(data.status) : signalName ? 1 : 0;
    const isSuccess = exitCode === 0 && !signalName;

    return {
      status: isSuccess ? 'success' : 'error',
      stdout,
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
      runtimeLabel: cfg.label,
    };
  } catch {
    return null;
  } finally {
    clearTimeout(timer);
  }
}

export function normalizeCodeLanguage(rawLang: string): string {
  const lower = String(rawLang || 'python').toLowerCase().trim();
  if (lower === 'py') return 'python';
  if (lower === 'js' || lower === 'jsx') return 'javascript';
  if (lower === 'ts' || lower === 'tsx') return 'typescript';
  if (lower === 'c++' || lower === 'cc' || lower === 'cxx') return 'cpp';
  if (lower === 'sh' || lower === 'shell' || lower === 'zsh') return 'bash';
  if (lower === 'sqlite') return 'sql';
  return lower;
}

export async function executeCodeOnServer(
  rawLanguage: string,
  code: string,
  stdin = ''
): Promise<ServerCodeRunResult> {
  const startTime = performance.now();
  const lang = normalizeCodeLanguage(rawLanguage);

  // 1. Prefer ultra-fast local container execution (gcc, g++, python3, sqlite3, bash, node)
  const localResult = await runLocally(lang, code, stdin, startTime);
  if (localResult) {
    return localResult;
  }

  // 2. Cascade across server-side remote execution providers (Godbolt -> Wandbox)
  const godboltResult = await runViaGodbolt(lang, code, stdin, startTime);
  if (godboltResult) {
    return godboltResult;
  }

  const wandboxResult = await runViaWandboxFallback(lang, code, stdin, startTime);
  if (wandboxResult) {
    return wandboxResult;
  }

  return {
    status: 'error',
    stdout: '',
    stderr: `Execution environment for ${lang.toUpperCase()} is temporarily unreachable. Please check your internet connection or try again in a moment.`,
    durationMs: Math.round(performance.now() - startTime),
    runtimeLabel: lang.toUpperCase(),
  };
}
