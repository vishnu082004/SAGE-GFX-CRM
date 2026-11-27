/**
 * Idempotent seed: creates the CRM roles/departments and the first admin login.
 *
 * Safe to re-run — every write is an upsert, and an existing admin's password
 * is never overwritten (so a re-seed cannot silently reset a changed password
 * back to the .env value).
 *
 * Run with:  npx prisma db seed
 */
const { PrismaClient } = require('@prisma/client');
const bcrypt = require('bcryptjs');
require('dotenv').config();

const prisma = new PrismaClient();
const SALT_ROUNDS = parseInt(process.env.BCRYPT_SALT_ROUNDS, 10) || 12;

const DEPARTMENTS = [
  { name: 'SMM', description: 'Social media management' },
  { name: 'SEO', description: 'Search engine optimisation' },
  { name: 'Web Development', description: 'Websites, web apps, maintenance' },
  { name: 'Designing', description: 'Visual design and creative production' },
  { name: 'Cinematographer', description: 'Video production and cinematography' },
];

const ROLES = [
  { name: 'admin', description: 'Full access to every module and setting' },
  { name: 'employee', description: 'Access limited to assigned work' },
  { name: 'department_manager', description: 'Department-scoped team and content management' },
];

async function main() {
  console.log('[seed] Roles...');
  for (const role of ROLES) {
    await prisma.role.upsert({
      where: { name: role.name },
      update: { description: role.description },
      create: role,
    });
    console.log(`  - ${role.name}`);
  }

  console.log('[seed] Departments...');
  for (const dept of DEPARTMENTS) {
    await prisma.department.upsert({
      where: { name: dept.name },
      update: {},
      create: dept,
    });
    console.log(`  - ${dept.name}`);
  }

  const adminRole = await prisma.role.findUniqueOrThrow({ where: { name: 'admin' } });

  const email = process.env.SEED_ADMIN_EMAIL || 'admin@sagegfx.local';
  const username = process.env.SEED_ADMIN_USERNAME || 'admin';
  const password = process.env.SEED_ADMIN_PASSWORD;

  if (!password) {
    console.warn('[seed] SEED_ADMIN_PASSWORD is not set — skipping admin user creation.');
    return;
  }

  const existing = await prisma.user.findFirst({
    where: { OR: [{ username }, { email }] },
    select: { id: true, username: true },
  });

  if (existing) {
    console.log(`[seed] Admin "${existing.username}" already exists — password left untouched.`);
    return;
  }

  const passwordHash = await bcrypt.hash(password, SALT_ROUNDS);
  const admin = await prisma.user.create({
    data: {
      name: 'System Administrator',
      username,
      email,
      passwordHash,
      roleId: adminRole.id,
      employeeCode: 'ADM001',
      designation: 'Administrator',
      status: 'active',
    },
    select: { id: true, username: true, email: true },
  });

  console.log(`[seed] Admin created: ${admin.username} <${admin.email}>`);
  console.log('[seed] Change this password after the first login.');
}

main()
  .catch((err) => {
    console.error('[seed] Failed:', err);
    process.exitCode = 1;
  })
  .finally(() => prisma.$disconnect());
