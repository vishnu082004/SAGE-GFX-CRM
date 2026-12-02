import { spawn } from 'node:child_process';
import { setTimeout as delay } from 'node:timers/promises';
import { fileURLToPath } from 'node:url';
import path from 'node:path';
import { loadEnv } from 'vite';

const repoRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const frontendDir = path.join(repoRoot, 'frontend');
const frontendEnv = loadEnv('development', frontendDir, '');
const backendUrl = process.env.VITE_API_TARGET || frontendEnv.VITE_API_TARGET || 'http://127.0.0.1:8000';
const healthUrl = new URL('/api/health', backendUrl);
const startupTimeoutMs = 90_000;

async function checkApi() {
  try {
    const response = await fetch(healthUrl, { signal: AbortSignal.timeout(2500) });
    const body = await response.json().catch(() => null);
    const ready = response.ok && body?.service === 'django' && body?.success === true && body?.data?.api === 'ok' && body?.data?.database === 'connected';
    return { ready };
  } catch {
    return { ready: false };
  }
}

let backendProcess;
const existingApi = await checkApi();

if (!existingApi.ready) {
  if (process.platform !== 'win32') {
    console.error('Automatic Django startup requires Windows PowerShell. Start Django manually, then run the frontend.');
    process.exit(1);
  }

  const startupScript = path.join(repoRoot, 'backend', 'start-crm.ps1');
  backendProcess = spawn('powershell.exe', [
    '-NoProfile',
    '-ExecutionPolicy', 'Bypass',
    '-File', startupScript,
  ], { cwd: repoRoot, stdio: 'inherit', windowsHide: true });
  backendProcess.on('error', (error) => {
    console.error(`Could not start Django: ${error.message}`);
    process.exitCode = 1;
  });
  let backendExited = false;
  backendProcess.on('close', () => { backendExited = true; });

  console.log('Starting Django and waiting for its health endpoint...');
  const deadline = Date.now() + startupTimeoutMs;
  let apiState = { ready: false };
  while (Date.now() < deadline && !backendExited) {
    apiState = await checkApi();
    if (apiState.ready) break;
    await delay(1000);
  }

  if (!apiState.ready) {
    console.error(`Django did not become available at ${healthUrl} within ${startupTimeoutMs / 1000} seconds.`);
    console.error('Check the Django startup output, backend/.env, the database service, and backend/.venv. Starting Vite so the app can show its connection status and retry.');
  }
  // Let Vite run independently; Django stays available as a reusable local service.
  backendProcess.unref();
} else {
  console.log(`Using Django already running at ${backendUrl}.`);
}

const viteEntry = path.join(repoRoot, 'node_modules', 'vite', 'bin', 'vite.js');
const viteProcess = spawn(process.execPath, [viteEntry], { cwd: frontendDir, stdio: 'inherit' });
viteProcess.on('error', (error) => {
  console.error(`Could not start Vite: ${error.message}`);
  process.exitCode = 1;
});
viteProcess.on('exit', (code, signal) => {
  if (signal) process.kill(process.pid, signal);
  else process.exitCode = code ?? 1;
});

for (const signal of ['SIGINT', 'SIGTERM']) {
  process.on(signal, () => {
    viteProcess.kill(signal);
    // Keep the local API running so another frontend session can reuse it.
  });
}
