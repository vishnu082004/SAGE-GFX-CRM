const { PrismaClient } = require('@prisma/client');
const env = require('./env');

// Singleton Prisma client — reused across the app instead of instantiating
// per-request, which would exhaust MySQL connections under load.
const prisma = new PrismaClient({
  log: env.nodeEnv === 'development' ? ['warn', 'error'] : ['error'],
});

async function connectDatabase() {
  await prisma.$connect();
  // eslint-disable-next-line no-console
  console.log('[database] MySQL connection established via Prisma');
}

async function disconnectDatabase() {
  await prisma.$disconnect();
}

module.exports = { prisma, connectDatabase, disconnectDatabase };
