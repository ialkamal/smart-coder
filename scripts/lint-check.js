const { execSync } = require('child_process');
const path = require('path');

const root = path.resolve(__dirname, '..');
function commandExists(cmd) {
  try {
    const check = process.platform === 'win32' ? `where ${cmd}` : `command -v ${cmd}`;
    execSync(check, { stdio: 'ignore', shell: true });
    return true;
  } catch {
    return false;
  }
}

function findPythonCommand() {
  const candidates = ['python', 'python3', 'py'];
  return candidates.find((candidate) => commandExists(candidate)) || null;
}

function runCommand(name, cmd) {
  console.log(`\n=== ${name} ===`);
  try {
    execSync(cmd, { cwd: root, stdio: 'inherit', shell: true, maxBuffer: 10 * 1024 * 1024 });
    console.log(`\n${name} completed successfully.`);
  } catch (err) {
    console.log(`\n${name} finished with issues.`);
    if (err.status !== undefined && err.status !== 0) process.exitCode = err.status;
  }
}

const pythonCmd = findPythonCommand();
const tasks = [
  {
    name: 'ESLint',
    check: 'npx eslint --version',
    cmd: `npx eslint --config eslint.config.js "${root}" --ignore-pattern eslint.config.js --format stylish`,
  },
  {
    name: 'Ruff',
    check: 'ruff --version',
    cmd: pythonCmd && !commandExists('ruff') ? `${pythonCmd} -m ruff --format text "${root}"` : `ruff --format text "${root}"`,
    skipReason: !commandExists('ruff') && !pythonCmd ? 'command not found' : undefined,
  },
  {
    name: 'Pylint',
    check: 'pylint --version',
    cmd: pythonCmd && !commandExists('pylint') ? `${pythonCmd} -m pylint --output-format=text .` : 'pylint --output-format=text .',
    skipReason: !commandExists('pylint') && !pythonCmd ? 'command not found' : undefined,
  },
];

for (const task of tasks) {
  if (task.skipReason) {
    console.log(`\n=== ${task.name} ===`);
    console.log(`Skipping ${task.name}: ${task.skipReason}.`);
    continue;
  }
  try {
    if (!commandExists(task.check.split(' ')[0]) && task.name === 'ESLint') {
      console.log(`\n=== ${task.name} ===`);
      console.log(`Skipping ${task.name}: command not found.`);
      continue;
    }
    runCommand(task.name, task.cmd);
  } catch (err) {
    console.log(`\n=== ${task.name} ===`);
    console.log(`Skipping ${task.name}: command not found or unavailable.`);
  }
}

console.log('\nLint check complete.');
