/**
 * Creates / removes the throw-away accounts used by the UI viewport check
 * (frontend visual testing, Phase 20).
 *
 *   node -r dotenv/config tests/support/uiUsers.js create
 *   node -r dotenv/config tests/support/uiUsers.js remove
 */
const { PrismaClient } = require('@prisma/client');
const bcrypt = require('bcryptjs');
const { purgeActivityLogs } = require('./purgeActivity');

const prisma = new PrismaClient();
const P = 'zzui_';
const PASSWORD = 'UiCheck@12345';

async function remove() {
  const users = await prisma.user.findMany({ where: { username: { startsWith: P } }, select: { id: true } });
  const ids = users.map((u) => u.id);
  if (!ids.length) return;
  await prisma.attendance.deleteMany({ where: { userId: { in: ids } } });
  await prisma.notification.deleteMany({ where: { userId: { in: ids } } });
  await purgeActivityLogs(prisma, { where: { userId: { in: ids } } });
  await prisma.user.deleteMany({ where: { id: { in: ids } } });
}

async function create() {
  await remove();
  const hash = await bcrypt.hash(PASSWORD, 10);
  const [admin, employee] = await Promise.all([
    prisma.role.findUniqueOrThrow({ where: { name: 'admin' } }),
    prisma.role.findUniqueOrThrow({ where: { name: 'employee' } }),
  ]);
  await prisma.user.createMany({
    data: [
      { name: 'UI Check Admin', username: `${P}admin`, email: `${P}admin@sage.local`, passwordHash: hash, roleId: admin.id },
      { name: 'UI Check Employee', username: `${P}employee`, email: `${P}employee@sage.local`, passwordHash: hash, roleId: employee.id },
    ],
  });
}

(async () => {
  const cmd = process.argv[2];
  if (cmd === 'create') await create();
  else if (cmd === 'remove') await remove();
  else throw new Error('usage: uiUsers.js create|remove');
  console.log(`ui users: ${cmd} done`);
  await prisma.$disconnect();
})().catch(async (e) => {
  console.error(e);
  await prisma.$disconnect();
  process.exit(1);
});
