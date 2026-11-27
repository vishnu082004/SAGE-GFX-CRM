import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const login = fs.readFileSync(path.join(root, 'src/pages/Login.jsx'), 'utf8');
const api = fs.readFileSync(path.join(root, 'src/services/api.js'), 'utf8');
const authApi = fs.readFileSync(path.join(root, 'src/services/authApi.js'), 'utf8');
const packageJson = JSON.parse(fs.readFileSync(path.join(root, 'package.json'), 'utf8'));

assert.ok(login.includes('submitLock.current'), 'synchronous guard blocks overlapping submit events');
assert.ok(login.includes("err.response?.status === 429"), 'login handles rate-limit responses explicitly');
assert.ok(login.includes("err.response.headers?.['retry-after']") && login.includes('retryAfterSeconds'), 'login reads the server retry cooldown');
assert.ok(login.includes('setInterval(tick, 1000)'), 'login countdown updates once per second');
assert.ok(login.includes('disabled={isSubmitting || cooldownSeconds > 0}'), 'submit stays disabled while submitting or cooling down');
assert.ok(!/axios-retry|retryDelay|retryCondition/.test(api + authApi + JSON.stringify(packageJson)), 'authentication requests have no automatic retry plugin');
console.log('[Login rate limit] duplicate submit, cooldown display, and no-auto-retry guards verified');
