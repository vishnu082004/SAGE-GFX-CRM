const { Router } = require('express');
const { prisma } = require('../config/database');

const router = Router();
const { authenticate, authorize } = require('../middleware/auth');

/**
 * Health check — verifies the API process AND the MySQL connection
 * (via a trivial Prisma query), since "backend starts" and "database
 * connects" are two different things worth distinguishing during setup.
 */
router.get('/health', async (req, res) => {
  let dbStatus = 'unknown';
  try {
    await prisma.$queryRaw`SELECT 1`;
    dbStatus = 'connected';
  } catch (err) {
    dbStatus = 'disconnected';
  }

  res.json({
    success: true,
    message: 'SAGE CRM API is running',
    data: {
      api: 'ok',
      database: dbStatus,
      timestamp: new Date().toISOString(),
    },
  });
});

// Diagnostic output contains only status codes and expected column names.
// Limit it to administrators; never include the URL or shared secret.
router.get('/health/google-sheets', authenticate, authorize('admin'), async (req, res) => {
  const result = await require('../integrations/googleSheets/contentSheetClient').diagnose();
  res.status(result.ok ? 200 : 503).json({ success: result.ok, data: result });
});

// --- Feature routers ---
router.use('/auth', require('./auth.routes'));
router.use('/departments', require('./department.routes'));
router.use('/users', require('./user.routes'));
router.use('/clients', require('./client.routes'));
router.use('/projects', require('./project.routes'));
router.use('/tasks', require('./task.routes'));
router.use('/dashboard', require('./dashboard.routes'));
router.use('/attendance', require('./attendance.routes'));
router.use('/content', require('./content.routes'));
router.use('/notifications', require('./notification.routes'));
router.use('/communications', require('./communication.routes'));
router.use('/activity-logs', require('./activity.routes'));
router.use('/reports', require('./report.routes'));
router.use('/search', require('./search.routes'));

module.exports = router;
