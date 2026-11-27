/**
 * Starts a separate backend process for integration tests, with environment
 * overrides (dotenv never overrides variables that are already set). This keeps
 * tests off the developer's own `npm run dev` server and its configuration.
 */
const { spawn } = require('child_process');
const path = require('path');

async function startBackend({ port, env = {} }) {
  const child = spawn(process.execPath, ['src/app.js'], {
    cwd: path.resolve(__dirname, '../..'),
    env: { ...process.env, PORT: String(port), ...env },
    stdio: ['ignore', 'pipe', 'pipe'],
  });

  let output = '';
  let lastError = null;
  child.stdout.on('data', (d) => { output += d; });
  child.stderr.on('data', (d) => { output += d; });

  const base = `http://127.0.0.1:${port}/api`;
  const deadline = Date.now() + 30000;
  while (Date.now() < deadline) {
    if (child.exitCode !== null) throw new Error(`Test backend exited early:\n${output}`);
    try {
      const res = await fetch(`${base}/health`);
      if (res.ok) {
        return { base, output: () => output, stop: () => new Promise((r) => { child.once('exit', r); child.kill(); }) };
      }
    } catch (err) {
      lastError = err.cause?.message || err.message; // not up yet
    }
    await new Promise((r) => setTimeout(r, 300));
  }
  child.kill();
  throw new Error(`Test backend did not become reachable on port ${port} (last error: ${lastError}):\n${output}`);
}

module.exports = { startBackend };
