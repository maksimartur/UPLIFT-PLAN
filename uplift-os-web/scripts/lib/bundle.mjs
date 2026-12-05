/**
 * A very small bundler for this project. No third-party build tools: it uses the TypeScript
 * compiler API to turn each .ts/.tsx module into CommonJS and wraps them in a module registry.
 *
 * Supported imports: relative paths with explicit extensions (.ts, .tsx, .css, .svg, .txt).
 * .css/.svg/.txt modules export their text as the default export.
 */
import { createRequire } from 'node:module';
import fs from 'node:fs';
import path from 'node:path';

const require = createRequire(import.meta.url);

/** TypeScript is resolved from the project if installed, otherwise from the global toolchain. */
export function loadTypeScript() {
  try {
    return require('typescript');
  } catch {
    const fromEnv = (process.env.NODE_PATH ?? '').split(path.delimiter).filter(Boolean);
    for (const dir of fromEnv) {
      try {
        return require(path.join(dir, 'typescript'));
      } catch {
        /* keep looking */
      }
    }
    throw new Error('TypeScript not found. Run `npm install` or make it available on NODE_PATH.');
  }
}

const TEXT_EXTENSIONS = new Set(['.css', '.svg', '.txt']);

/**
 * @param {string} entry absolute path of the entry module
 * @param {{ root: string, define?: Record<string, string> }} options
 * @returns {{ code: string, modules: string[] }}
 */
export function bundle(entry, options) {
  const ts = loadTypeScript();
  const root = options.root;
  const define = options.define ?? {};
  /** @type {Map<string, string>} id -> factory source */
  const modules = new Map();
  const order = [];

  const idOf = (file) => path.relative(root, file).split(path.sep).join('/');

  function visit(file) {
    const id = idOf(file);
    if (modules.has(id)) return id;
    if (!fs.existsSync(file)) throw new Error(`bundle: cannot find ${id}`);
    modules.set(id, ''); // mark early to tolerate cycles
    const ext = path.extname(file);
    const source = fs.readFileSync(file, 'utf8');

    if (TEXT_EXTENSIONS.has(ext)) {
      modules.set(id, `module.exports = { __esModule: true, default: ${JSON.stringify(source)} };`);
      order.push(id);
      return id;
    }
    if (ext !== '.ts' && ext !== '.tsx') throw new Error(`bundle: unsupported module type ${id}`);

    const result = ts.transpileModule(source, {
      fileName: file,
      reportDiagnostics: true,
      compilerOptions: {
        module: ts.ModuleKind.CommonJS,
        target: ts.ScriptTarget.ES2022,
        jsx: ts.JsxEmit.React,
        jsxFactory: 'h',
        jsxFragmentFactory: 'Fragment',
        isolatedModules: true,
        verbatimModuleSyntax: false,
        sourceMap: false,
      },
    });
    const errors = (result.diagnostics ?? []).filter((d) => d.category === ts.DiagnosticCategory.Error);
    if (errors.length > 0) {
      const text = errors.map((d) => ts.flattenDiagnosticMessageText(d.messageText, '\n')).join('\n');
      throw new Error(`bundle: ${id}\n${text}`);
    }

    let code = result.outputText;
    // Rewrite require("./x.ts") to registry ids and walk the dependency.
    code = code.replace(/require\((["'])([^"']+)\1\)/g, (whole, _q, spec) => {
      if (!spec.startsWith('.')) throw new Error(`bundle: ${id} imports "${spec}" — only relative imports are allowed`);
      const target = path.resolve(path.dirname(file), spec);
      if (!path.extname(target)) throw new Error(`bundle: ${id} imports "${spec}" without a file extension`);
      const depId = visit(target);
      return `require(${JSON.stringify(depId)})`;
    });
    for (const [name, value] of Object.entries(define)) {
      code = code.split(name).join(value);
    }
    modules.set(id, code);
    order.push(id);
    return id;
  }

  const entryId = visit(entry);

  const parts = [];
  parts.push('(function(){"use strict";');
  parts.push('var __defs = Object.create(null), __cache = Object.create(null);');
  parts.push(
    'function __require(id){var m=__cache[id];if(m)return m.exports;var f=__defs[id];' +
      'if(!f)throw new Error("Unknown module "+id);m=__cache[id]={exports:{}};f(m,m.exports,__require);return m.exports;}',
  );
  for (const id of order) {
    parts.push(`__defs[${JSON.stringify(id)}]=function(module,exports,require){\n${modules.get(id)}\n};`);
  }
  parts.push(`__require(${JSON.stringify(entryId)});`);
  parts.push('})();');
  return { code: parts.join('\n'), modules: order };
}

/** Make a script safe to inline inside <script>…</script>. */
export function inlineScript(code) {
  return code.replace(/<\/(script)/gi, '<\\/$1').replace(/<!--/g, '<\\!--');
}
