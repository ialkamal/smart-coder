import fs from 'fs/promises';
import { exec as _exec } from 'child_process';
import path from 'path';
import util from 'util';
const exec = util.promisify(_exec);

type FileReport = {
  path: string;
  language: string;
  lines: number;
  functions: number;
  maxFunctionLines: number;
  longLines: number;
  todos: number;
  complexityEstimate: number;
};

async function walkDir(dir: string): Promise<string[]> {
  let results: string[] = [];
  const entries = await fs.readdir(dir, { withFileTypes: true });
  for (const ent of entries) {
    const full = path.join(dir, ent.name);
    if (ent.isDirectory()) {
      if (ent.name === '.git' || ent.name === 'node_modules') continue;
      results = results.concat(await walkDir(full));
    } else if (ent.isFile()) {
      results.push(full);
    }
  }
  return results;
}

async function isCommandAvailable(cmd: string) {
  try {
    const check = process.platform === 'win32' ? `where ${cmd}` : `command -v ${cmd}`;
    const shell = process.platform === 'win32' ? 'cmd.exe' : '/bin/sh';
    await exec(check, { shell });
    return true;
  } catch {
    return false;
  }
}

async function getPythonCommand(): Promise<string | null> {
  const candidates = ['python', 'python3', 'py'];
  for (const candidate of candidates) {
    if (await isCommandAvailable(candidate)) {
      return candidate;
    }
  }
  return null;
}

function detectLanguage(filePath: string) {
  if (filePath.endsWith('.js') || filePath.endsWith('.jsx')) return 'javascript';
  if (filePath.endsWith('.ts') || filePath.endsWith('.tsx')) return 'typescript';
  if (filePath.endsWith('.py')) return 'python';
  return 'other';
}

function analyzeContent(content: string, language: string): Partial<FileReport> {
  const lines = content.split('\n');
  const lineCount = lines.length;
  let functions = 0;
  let maxFunctionLines = 0;
  let currentFuncLines = 0;
  let inFunc = false;
  let longLines = 0;
  let todos = 0;
  let complexityEstimate = 1;

  const funcStartRegex = /\bfunction\b|=>|def\s+\w+|class\s+\w+/;
  const complexityTokens = /\bif\b|\bfor\b|\bwhile\b|\bswitch\b|\bcase\b|\bcatch\b|\?\:|&&|\|\|/g;

  for (const l of lines) {
    if (l.length > 120) longLines++;
    if (/TODO|FIXME/.test(l)) todos++;
    const matches = l.match(complexityTokens);
    if (matches) complexityEstimate += matches.length;

    if (funcStartRegex.test(l)) {
      if (!inFunc) {
        inFunc = true;
        currentFuncLines = 1;
        functions++;
      } else {
        currentFuncLines++;
      }
    } else if (inFunc) {
      currentFuncLines++;
      // Heuristic: blank line likely ends function in many styles
      if (l.trim() === '') {
        inFunc = false;
        if (currentFuncLines > maxFunctionLines) maxFunctionLines = currentFuncLines;
        currentFuncLines = 0;
      }
    }
  }
  if (inFunc && currentFuncLines > maxFunctionLines) maxFunctionLines = currentFuncLines;

  return { lines: lineCount, functions, maxFunctionLines, longLines, todos, complexityEstimate };
}

export async function analyzeRepo(repoPath: string) {
  const files = await walkDir(repoPath);
  const reports: FileReport[] = [];
  for (const f of files) {
    const lang = detectLanguage(f);
    if (lang === 'other') continue;
    try {
      const content = await fs.readFile(f, 'utf-8');
      const metrics = analyzeContent(content, lang) as Partial<FileReport>;
      reports.push({
        path: path.relative(repoPath, f),
        language: lang,
        lines: metrics.lines || 0,
        functions: metrics.functions || 0,
        maxFunctionLines: metrics.maxFunctionLines || 0,
        longLines: metrics.longLines || 0,
        todos: metrics.todos || 0,
        complexityEstimate: metrics.complexityEstimate || 1,
      });
    } catch (e) {
      // ignore unreadable files
    }
  }
  // Aggregate summary
  const summary = {
    repoPath,
    totalFiles: reports.length,
    byLanguage: reports.reduce((acc: any, r) => {
      acc[r.language] = acc[r.language] || { files: 0, lines: 0, todos: 0 };
      acc[r.language].files++;
      acc[r.language].lines += r.lines;
      acc[r.language].todos += r.todos;
      return acc;
    }, {}),
    files: reports.sort((a, b) => b.lines - a.lines).slice(0, 200),
  };

  // Run language-aware linters where available
  const linterResults: any = {};
  try {
    const projectRoot = process.cwd();
    const commandOptions = {
      cwd: repoPath,
      shell: process.platform === 'win32' ? 'cmd.exe' : '/bin/sh',
      maxBuffer: 10 * 1024 * 1024,
    };

    // ESLint for JS/TS
    try {
      const eslintConfigPath = path.join(projectRoot, 'eslint.config.js');
      const eslintCmd = process.platform === 'win32'
        ? `cd /d "${repoPath.replace(/"/g, '\\"')}" && npx eslint --config "${eslintConfigPath.replace(/"/g, '\\"')}" --no-ignore --format json .`
        : `cd "${repoPath.replace(/"/g, '\\"')}" && npx eslint --config "${eslintConfigPath.replace(/"/g, '\\"')}" --no-ignore --format json .`;
      const { stdout } = await exec(eslintCmd, {
        cwd: projectRoot,
        shell: process.platform === 'win32' ? 'cmd.exe' : '/bin/sh',
        maxBuffer: 10 * 1024 * 1024,
      });
      linterResults.eslint = JSON.parse(stdout);
    } catch (e: any) {
      if (String(e.message || e).match(/not found|not recognized|ENOENT/i)) {
        linterResults.eslint = { skipped: true, reason: 'ESLint runtime not available' };
      } else {
        linterResults.eslint = { error: String(e.message || e) };
      }
    }

    // ruff for Python (fast)
    const pythonCmd = await getPythonCommand();
    if (await isCommandAvailable('ruff')) {
      try {
        const ruffCmd = `ruff --format json .`;
        const { stdout } = await exec(ruffCmd, commandOptions);
        linterResults.ruff = JSON.parse(stdout || '[]');
      } catch (e: any) {
        linterResults.ruff = { error: String(e.message || e) };
      }
    } else if (pythonCmd) {
      try {
        const ruffCmd = `${pythonCmd} -m ruff --format json .`;
        const { stdout } = await exec(ruffCmd, commandOptions);
        linterResults.ruff = JSON.parse(stdout || '[]');
      } catch (e: any) {
        if (String(e.message || e).match(/No module named ruff/i)) {
          linterResults.ruff = { skipped: true, reason: 'ruff is not installed in Python environment' };
        } else {
          linterResults.ruff = { error: String(e.message || e) };
        }
      }
    } else {
      linterResults.ruff = { skipped: true, reason: 'ruff is not installed' };
    }

    // pylint as fallback for Python
    if (await isCommandAvailable('pylint')) {
      try {
        const pylintCmd = 'pylint --output-format=json .';
        const { stdout } = await exec(pylintCmd, commandOptions);
        try {
          linterResults.pylint = JSON.parse(stdout || '[]');
        } catch (parseErr) {
          linterResults.pylint = { output: stdout };
        }
      } catch (e: any) {
        linterResults.pylint = { error: String(e.message || e) };
      }
    } else if (pythonCmd) {
      try {
        const pylintCmd = `${pythonCmd} -m pylint --output-format=json .`;
        const { stdout } = await exec(pylintCmd, commandOptions);
        try {
          linterResults.pylint = JSON.parse(stdout || '[]');
        } catch (parseErr) {
          linterResults.pylint = { output: stdout };
        }
      } catch (e: any) {
        if (String(e.message || e).match(/No module named pylint/i)) {
          linterResults.pylint = { skipped: true, reason: 'pylint is not installed in Python environment' };
        } else {
          linterResults.pylint = { error: String(e.message || e) };
        }
      }
    } else {
      linterResults.pylint = { skipped: true, reason: 'pylint is not installed' };
    }
  } catch (e) {
    // ensure linterResults is present even on errors
    linterResults.error = String(e);
  }

  return { summary, linterResults };
}
