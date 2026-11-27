/**
 * Test-only cleanup for activity_logs.
 *
 * The table is append-only (database triggers). A purge must set
 * @sage_allow_activity_purge on the SAME connection as the DELETE, which an
 * interactive transaction guarantees, and must reset it afterwards: MySQL
 * session variables survive on pooled connections. Application code never does
 * this.
 *
 * Takes the same argument as prisma.activityLog.deleteMany ({ where }).
 */
async function purgeActivityLogs(prisma, args = {}) {
  return prisma.$transaction(async (tx) => {
    await tx.$executeRawUnsafe('SET @sage_allow_activity_purge = 1');
    try {
      return await tx.activityLog.deleteMany(args);
    } finally {
      await tx.$executeRawUnsafe('SET @sage_allow_activity_purge = 0');
    }
  });
}

module.exports = { purgeActivityLogs };
