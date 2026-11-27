// Read-only end-to-end check: Admin login -> Express -> Apps Script list and filters.
// Prints HTTP codes and counts only; never prints the token or record content.
require('dotenv').config();
const { startBackend } = require('../tests/support/backendProcess');

async function readJson(response) {
  try { return await response.json(); } catch { return null; }
}

(async () => {
  let backend;
  try {
    backend = await startBackend({ port: 5064, env: { NODE_ENV: 'development' } });
    const login = await fetch(`${backend.base}/auth/login`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({
        identifier: process.env.SEED_ADMIN_USERNAME || 'admin',
        password: process.env.SEED_ADMIN_PASSWORD,
      }),
    });
    const loginBody = await readJson(login);
    const token = loginBody?.data?.token;
    console.log(JSON.stringify({ action: 'admin-login', status: login.status, authenticated: Boolean(token) }));
    if (!token) { process.exitCode = 1; return; }

    const checks = [
      ['november-2026', '/content?month=2026-11&refresh=true'],
      ['SEO', '/content?department=SEO'],
      ['SMM', '/content?department=SMM'],
      ['Web Development', '/content?department=Web%20Development'],
    ];
    for (const [name, path] of checks) {
      const response = await fetch(`${backend.base}${path}`, { headers: { Authorization: `Bearer ${token}` } });
      const body = await readJson(response);
      const items = body?.data?.items;
      console.log(JSON.stringify({
        action: name,
        status: response.status,
        sheet: body?.data?.sheet || null,
        headers: Array.isArray(body?.data?.headers) ? body.data.headers : null,
        returnedRecordCount: Array.isArray(items) ? items.length : null,
        errorCode: body?.code || null,
      }));
      if (!response.ok || !Array.isArray(items) || !Array.isArray(body?.data?.headers)) process.exitCode = 1;
    }
  } catch (error) {
    console.log(JSON.stringify({ action: 'content-api-diagnostic', ok: false, errorCode: error.code || 'UNKNOWN' }));
    process.exitCode = 1;
  } finally {
    if (backend) await backend.stop().catch(() => {});
  }
})();
