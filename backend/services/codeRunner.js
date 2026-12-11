/**
 * BRAHMA Polyglot Sandbox Engine
 *
 * Runs submitted snippets for the Astra playground. This is untrusted code
 * from the network, so the rules are: the JavaScript runs in a fresh vm realm
 * with code generation disabled and no host object handed across the
 * boundary, and Python runs through execFile (never a shell) with a scrubbed
 * environment.
 */
const vm = require('vm');
const os = require('os');
const fs = require('fs');
const { execFile } = require('child_process');

const PYTHON_BIN = process.env.PYTHON_BIN
  || (fs.existsSync('/usr/bin/python3') ? '/usr/bin/python3' : 'python3');

/** Read a log buffer that lives inside the sandbox realm. */
function readSandboxLogs(context, name) {
  try {
    const raw = context[name];
    if (!Array.isArray(raw)) return [];
    return Array.from(raw).map((entry) => String(entry));
  } catch (_) {
    return [];
  }
}

class CodeRunner {
  constructor() {
    this.name = 'Brahma Sandboxed VM Engine';
    this.defaultTimeoutMs = 4000;
  }

  /**
   * Execute JavaScript in an isolated vm realm.
   *
   * A fresh vm context brings its own realm: Object, Function, Math, JSON and
   * Promise there are the sandbox's intrinsics, not this process's. Nothing
   * from the host is passed in except the source string, so the classic escape
   * `this.constructor.constructor('return process')()` resolves to the
   * sandbox's own Function, which codeGeneration disables. console is built
   * inside the realm for the same reason: a host function handed across the
   * boundary exposes the host Function constructor.
   */
  async executeJS(code, timeoutMs = this.defaultTimeoutMs) {
    const startTime = performance.now();
    const context = vm.createContext(Object.create(null), {
      name: 'brahma-sandbox',
      codeGeneration: { strings: false, wasm: false },
    });

    try {
      vm.runInContext(`
        globalThis.__logs = [];
        globalThis.__errors = [];
        var __fmt = function (value) {
          try { return (value !== null && typeof value === 'object') ? JSON.stringify(value) : String(value); }
          catch (e) { return String(value); }
        };
        var __join = function (args) { return Array.prototype.map.call(args, __fmt).join(' '); };
        globalThis.console = {
          log: function () { __logs.push(__join(arguments)); },
          info: function () { __logs.push('[INFO] ' + __join(arguments)); },
          warn: function () { __logs.push('[WARN] ' + __join(arguments)); },
          error: function () { __errors.push(__join(arguments)); }
        };
      `, context, { timeout: 1000 });
    } catch (err) {
      return {
        success: false,
        sandboxMode: 'Isolated Native VM',
        output: '',
        error: 'Sandbox bootstrap failed: ' + err.message,
        executionTimeMs: Number((performance.now() - startTime).toFixed(2)),
        securityPassed: false,
      };
    }

    try {
      const script = new vm.Script(code, { displayErrors: true, filename: 'sandbox.js' });
      const result = script.runInContext(context, { timeout: timeoutMs, breakOnSigint: true });
      const logs = readSandboxLogs(context, '__logs');
      const errors = readSandboxLogs(context, '__errors');
      const executionTimeMs = Number((performance.now() - startTime).toFixed(2));
      const isThenable = result !== null && typeof result === 'object' && typeof result.then === 'function';
      if (isThenable) {
        // Async work cannot be awaited here, and an unhandled rejection from a
        // dynamic import would take the process down. Swallow it and say so.
        try { result.then(() => {}, () => {}); } catch (_) {}
      }
      const rendered = (result === undefined || isThenable) ? '' : String(result);

      return {
        success: true,
        sandboxMode: 'Isolated Native VM',
        output: logs.join('\n') || rendered || '[Execution completed with 0 errors]',
        result: rendered || undefined,
        errors: errors.join('\n'),
        executionTimeMs,
        securityPassed: true,
      };
    } catch (err) {
      const logs = readSandboxLogs(context, '__logs');
      const executionTimeMs = Number((performance.now() - startTime).toFixed(2));
      return {
        success: false,
        sandboxMode: 'Isolated Native VM',
        output: logs.join('\n'),
        error: err.message,
        executionTimeMs,
        securityPassed: false,
      };
    }
  }

  /**
   * Execute Python in a child process.
   *
   * execFile with an argument array, not exec with a string: a shell would
   * expand $(), backticks and quotes inside the submitted code, which made
   * `python -c "<code>"` a shell-injection surface on top of the sandbox.
   * The child gets PATH and nothing else, so server secrets are not in its
   * environment.
   */
  async executePython(code, timeoutMs = 5000) {
    return new Promise((resolve) => {
      const startTime = performance.now();
      execFile(PYTHON_BIN, ['-c', code], {
        timeout: timeoutMs,
        maxBuffer: 1024 * 1024,
        cwd: os.tmpdir(),
        env: { PATH: process.env.PATH || '/usr/local/bin:/usr/bin:/bin' },
      }, (error, stdout, stderr) => {
        const executionTimeMs = Number((performance.now() - startTime).toFixed(2));
        if (error) {
          resolve({
            success: false,
            sandboxMode: 'Isolated Subprocess Sandbox',
            output: stdout || stderr,
            error: error.message,
            executionTimeMs,
            securityPassed: true,
          });
        } else {
          resolve({
            success: true,
            sandboxMode: 'Isolated Subprocess Sandbox',
            output: stdout || '[Python script executed successfully]',
            executionTimeMs,
            securityPassed: true,
          });
        }
      });
    });
  }
}

module.exports = new CodeRunner();
