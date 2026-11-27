/** Integration test: dedicated login limits, shared-IP isolation and cooldown. */
const { PrismaClient } = require('@prisma/client');
const bcrypt = require('bcryptjs');
const { purgeActivityLogs } = require('./support/purgeActivity');
const { startBackend } = require('./support/backendProcess');

const prisma = new PrismaClient();
const username = `rate_${process.pid}`;
const email = `${username}@sage.local`;
let passed = 0;
let failed = 0;
const check = (condition, message, extra) => {
  if (condition) { passed += 1; console.log(`PASS - ${message}`); }
  else { failed += 1; console.log(`FAIL - ${message}${extra ? ` :: ${extra}` : ''}`); }
};

async function login(base, identifier, password) {
  const response = await fetch(`${base}/auth/login`, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ identifier, password }),
  });
  return {
    response,
    body: await response.json(),
    rateLimit: ['ratelimit-limit', 'ratelimit-remaining', 'ratelimit-reset'].map((name) => response.headers.get(name)).join('/'),
  };
}

(async () => {
  let backend;
  let testUser;
  try {
    const role = await prisma.role.findUniqueOrThrow({ where: { name: 'employee' } });
    testUser = await prisma.user.create({
      data: {
        name: 'Rate Limit Test User', username, email,
        passwordHash: await bcrypt.hash('RateTest@123', 10), roleId: role.id,
      },
    });
    backend = await startBackend({
      port: 5063,
      env: {
        NODE_ENV: 'test',
        RATE_LIMIT_MAX: '1',
        LOGIN_RATE_LIMIT_MAX: '2',
        LOGIN_RATE_LIMIT_IP_MAX: '20',
        LOGIN_RATE_LIMIT_WINDOW_MS: '5000',
      },
    });

    const adminName = process.env.SEED_ADMIN_USERNAME || 'admin';
    const adminPassword = process.env.SEED_ADMIN_PASSWORD;
    const validAdmin = await login(backend.base, adminName, adminPassword);
    check(validAdmin.response.status === 200, 'valid Admin login succeeds', `HTTP ${validAdmin.response.status} ${validAdmin.body.code || ''}`);

    const badOne = await login(backend.base, adminName, 'WrongPassword@1');
    check(badOne.response.status === 401, 'invalid password returns 401', `HTTP ${badOne.response.status} ${badOne.body.code || ''}`);
    const validEmployee = await login(backend.base, username, 'RateTest@123');
    check(validEmployee.response.status === 200, 'another user behind the same IP can log in', `HTTP ${validEmployee.response.status} ${validEmployee.body.code || ''}`);
    const badTwo = await login(backend.base, adminName, 'WrongPassword@2');
    check(badTwo.response.status === 401, 'the configured failed-attempt threshold is reached', `HTTP ${badTwo.response.status} ${badTwo.body.code || ''}`);

    const limited = await login(backend.base, adminName, 'WrongPassword@3');
    const seconds = Number(limited.response.headers.get('retry-after'));
    check(limited.response.status === 429 && seconds > 0 && limited.body.retryAfterSeconds === seconds,
      'repeated failures are rate-limited with a Retry-After countdown', `HTTP ${limited.response.status} ${limited.body.code || ''}; ${badOne.rateLimit} / ${badTwo.rateLimit} / ${limited.rateLimit}`);

    await new Promise((resolve) => setTimeout(resolve, 5250));
    const afterCooldown = await login(backend.base, adminName, adminPassword);
    check(afterCooldown.response.status === 200, 'normal login succeeds after the cooldown', `HTTP ${afterCooldown.response.status} ${afterCooldown.body.code || ''}`);
  } catch (error) {
    failed += 1;
    console.error('UNEXPECTED:', error.message);
  } finally {
    if (backend) {
      const safeDiagnostics = backend.output().split(/\r?\n/).filter((line) => /TypeError|ValidationError|Unhandled|internal server error/i.test(line)).map((line) => line.slice(0, 240));
      if (safeDiagnostics.length) console.log('Safe backend diagnostics:', safeDiagnostics.join(' | '));
      await backend.stop().catch(() => {});
    }
    if (testUser) {
      await purgeActivityLogs(prisma, { where: { userId: testUser.id } }).catch(() => {});
      await prisma.user.delete({ where: { id: testUser.id } }).catch(() => {});
    }
    await prisma.$disconnect();
  }

  console.log(`\n================  ${passed} passed, ${failed} failed  ================\n`);
  if (failed) process.exitCode = 1;
})();
