import { spawn } from 'node:child_process';
import net from 'node:net';
import { setTimeout as delay } from 'node:timers/promises';
import { fileURLToPath } from 'node:url';
import path from 'node:path';
import { loadEnv } from 'vite';

const repoRoot = path.resolve(
  path.dirname(fileURLToPath(import.meta.url)),
  '..'
);
const frontendDir = path.join(repoRoot, 'frontend');
const frontendEnv = loadEnv('development', frontendDir, '');
const backendUrl =
  process.env.VITE_API_TARGET ||
  frontendEnv.VITE_API_TARGET ||
  'http://127.0.0.1:8000';
const configuredApiUrl = new URL(backendUrl);
const startupTimeoutMs = 90_000;

async function checkApi(apiUrl) {
  const healthUrl = new URL('/api/health', apiUrl);
  try {
    const response = await fetch(healthUrl, {
      signal: AbortSignal.timeout(2500),
    });
    const body = await response.json().catch(() => null);
    const ready =
      response.ok &&
      body?.service === 'django' &&
      body?.success === true &&
      body?.data?.api === 'ok' &&
      body?.data?.database === 'connected';
    return { ready };
  } catch {
    return { ready: false };
  }
}

function canBindPort(port, host) {
  return new Promise((resolve) => {
    const server = net.createServer();
    server.once('error', () => resolve(false));
    server.listen(port, host, () => server.close(() => resolve(true)));
  });
}

let backendProcess;
let apiUrl = configuredApiUrl;
let apiPort = Number(
  configuredApiUrl.port || (configuredApiUrl.protocol === 'https:' ? 443 : 80)
);
let existingApi = await checkApi(apiUrl);

if (
  !existingApi.ready &&
  process.platform === 'win32' &&
  !(await canBindPort(apiPort, '127.0.0.1'))
) {
  const basePort = apiPort;
  while (apiPort < basePort + 20 && !(await canBindPort(apiPort, '127.0.0.1')))
    apiPort += 1;
  if (apiPort >= basePort + 20) {
    console.error(
      `No free API port found between ${basePort} and ${basePort + 19}. Stop or reconfigure the service occupying those ports.`
    );
    process.exit(1);
  }
  apiUrl.port = String(apiPort);
  existingApi = await checkApi(apiUrl);
  console.log(
    `Port ${basePort} is occupied by another service; using ${apiUrl.origin} for Sage GFX Django.`
  );
}

const healthUrl = new URL('/api/health', apiUrl);

if (!existingApi.ready) {
  if (process.platform !== 'win32') {
    console.error(
      'Automatic Django startup requires Windows PowerShell. Start Django manually, then run the frontend.'
    );
    process.exit(1);
  }

  const startupScript = path.join(repoRoot, 'backend', 'start-crm.ps1');
  backendProcess = spawn(
    'powershell.exe',
    [
      '-NoProfile',
      '-ExecutionPolicy',
      'Bypass',
      '-File',
      startupScript,
      '-Port',
      String(apiPort),
    ],
    { cwd: repoRoot, stdio: 'inherit', windowsHide: true }
  );
  backendProcess.on('error', (error) => {
    console.error(`Could not start Django: ${error.message}`);
    process.exitCode = 1;
  });
  let backendExited = false;
  backendProcess.on('close', () => {
    backendExited = true;
  });

  console.log('Starting Django and waiting for its health endpoint...');
  const deadline = Date.now() + startupTimeoutMs;
  let apiState = { ready: false };
  while (Date.now() < deadline && !backendExited) {
    apiState = await checkApi(apiUrl);
    if (apiState.ready) break;
    await delay(1000);
  }

  if (!apiState.ready) {
    console.error(
      `Django did not become available at ${healthUrl} within ${startupTimeoutMs / 1000} seconds.`
    );
    console.error(
      'Check the Django startup output, backend/.env, the database service, and backend/.venv. Starting Vite so the app can show its connection status and retry.'
    );
  }
  // Let Vite run independently; Django stays available as a reusable local service.
  backendProcess.unref();
} else {
  console.log(`Using Django already running at ${apiUrl.origin}.`);
}

const viteEntry = path.join(repoRoot, 'node_modules', 'vite', 'bin', 'vite.js');
const viteProcess = spawn(process.execPath, [viteEntry], {
  cwd: frontendDir,
  stdio: 'inherit',
  env: { ...process.env, VITE_API_TARGET: apiUrl.origin },
});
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
