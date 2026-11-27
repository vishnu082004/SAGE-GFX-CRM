/**
 * Idempotently adds the 12 November 2026 department-calendar examples.
 * Requires the fixed five-column Content Calendar sheet schema.
 * Run from backend only in a development environment:
 *   npm run seed:content-demo
 */
require('dotenv').config();

const { PrismaClient } = require('@prisma/client');
const sheet = require('../src/integrations/googleSheets/contentSheetClient');

const prisma = new PrismaClient();
const DEMO_PREFIX = 'DEMO_ID=DEPT-CALENDAR-2026';
const DEMO_NOTE = 'DEMO DATA - remove after testing';
const DEPARTMENTS = ['Designing', 'SMM', 'Cinematographer'];
const records = [
  { key: 'DESIGNING-CAMPAIGN-CONCEPTS', department: 'Designing', date: '2026-11-16', topic: 'Campaign Creative Concepts', type: 'Design', platform: 'Instagram', description: 'Prepare visual concepts for the upcoming campaign.', deadline: '2026-11-18' },
  { key: 'DESIGNING-SOCIAL-CAROUSEL', department: 'Designing', date: '2026-11-18', topic: 'Social Carousel Layout', type: 'Carousel', platform: 'Instagram', description: 'Design a readable multi-panel social carousel.', deadline: '2026-11-20' },
  { key: 'DESIGNING-BRAND-ASSETS', department: 'Designing', date: '2026-11-20', topic: 'Campaign Brand Assets', type: 'Branding', platform: 'Facebook', description: 'Prepare approved campaign graphics and supporting assets.', deadline: '2026-11-24' },
  { key: 'DESIGNING-POST-REVISION', department: 'Designing', date: '2026-11-24', topic: 'Promotional Post Revision', type: 'Post', platform: 'Instagram', description: 'Apply the requested feedback to the campaign post.', deadline: '2026-11-27' },
  { key: 'SMM-NOVEMBER-CALENDAR', department: 'SMM', date: '2026-11-17', topic: 'November Social Media Calendar', type: 'Content Planning', platform: 'Instagram', description: 'Plan Instagram and Facebook posts for the upcoming campaign.', deadline: '2026-11-20' },
  { key: 'SMM-BRAND-AWARENESS', department: 'SMM', date: '2026-11-19', topic: 'Brand Awareness Campaign', type: 'Creative Post', platform: 'Instagram', description: 'Create a promotional post highlighting company services and benefits.', deadline: '2026-11-23' },
  { key: 'SMM-BTS-REEL', department: 'SMM', date: '2026-11-23', topic: 'Behind-the-Scenes Reel', type: 'Reel', platform: 'Instagram', description: "Prepare a 30-second reel showing the team's work process.", deadline: '2026-11-26' },
  { key: 'SMM-ENGAGEMENT-REPORT', department: 'SMM', date: '2026-11-26', topic: 'Social Media Engagement Report', type: 'Reporting', platform: 'Instagram', description: 'Track reach, likes, comments, shares and follower growth.', deadline: '2026-11-30' },
  { key: 'CINEMATOGRAPHER-BRAND-REEL', department: 'Cinematographer', date: '2026-11-16', topic: 'Brand Introduction Reel', type: 'Reel', platform: 'Instagram', description: 'Plan and produce a short brand introduction reel.', deadline: '2026-11-19' },
  { key: 'CINEMATOGRAPHER-PRODUCT-VIDEO', department: 'Cinematographer', date: '2026-11-20', topic: 'Product Feature Video', type: 'Video', platform: 'YouTube', description: 'Capture and edit a product feature video.', deadline: '2026-11-24' },
  { key: 'CINEMATOGRAPHER-BEHIND-SCENES', department: 'Cinematographer', date: '2026-11-24', topic: 'Behind the Scenes Reel', type: 'Reel', platform: 'Instagram', description: 'Capture a short behind-the-scenes production reel.', deadline: '2026-11-27' },
  { key: 'CINEMATOGRAPHER-CLIENT-STORY', department: 'Cinematographer', date: '2026-11-27', topic: 'Client Story Video', type: 'Video', platform: 'YouTube', description: 'Record and assemble a client story video.', deadline: '2026-11-30' },
];

const asDate = (key) => new Date(`${key}T00:00:00.000Z`);
const markerFor = (record) => `${DEMO_PREFIX}:${record.key}`;

async function getDemoClient(db) {
  const existing = await db.client.findFirst({ where: { name: 'Sage GFX' }, select: { id: true, name: true } });
  if (existing) return existing;
  return db.client.create({
    data: {
      clientCode: 'DEMO-SAGE-GFX',
      name: 'Sage GFX',
      status: 'active',
      notes: `${DEMO_NOTE} - internal Content Calendar sample client`,
    },
    select: { id: true, name: true },
  });
}

async function ensureMirror(db, row, clientId) {
  const found = await db.content.findUnique({ where: { sheetRowId: row.id }, select: { id: true } });
  if (found) return;
  try {
    await db.content.create({
      data: {
        sheetRowId: row.id,
        clientId,
        department: row.department,
        contentDate: asDate(row.contentDate),
        contentType: row.contentType,
        contentTopic: row.topic,
        caption: row.caption,
        platform: row.platform,
        status: 'planning',
        approvalStatus: 'not_sent',
        finalDeadline: row.finalDeadline ? asDate(row.finalDeadline) : null,
        notes: row.notes,
        history: { create: { fieldName: 'created', newValue: 'DEMO DATA seeded for department calendar' } },
      },
    });
  } catch (error) {
    if (error.code !== 'P2002') throw error;
  }
}

async function seedDepartmentDemo({ sheetClient = sheet, db = prisma, log = console.log } = {}) {
  const ping = await sheetClient.ping();
  if (ping.headers?.length !== 5 || JSON.stringify(ping.headers) !== JSON.stringify(['ID', 'Content Date', 'Client', 'Platform', 'Topic'])) {
    throw new Error('Content Calendar must use the exact five-column sheet schema before seeding.');
  }

  await Promise.all(DEPARTMENTS.map((name) => db.department.upsert({
    where: { name },
    create: { name, description: 'Content Calendar department' },
    update: {},
  })));

  const client = await getDemoClient(db);
  const rows = await sheetClient.list({ fresh: true });
  const createdIds = new Set();
  let created = 0;
  let alreadyPresent = 0;

  for (const record of records) {
    const marker = markerFor(record);
    let match = rows.find((row) => String(row.notes || '').includes(marker));
    if (!match) {
      // Protect pre-existing production content with the same date and title.
      match = rows.find((row) => row.topic === record.topic && row.contentDate === record.date);
      if (match) {
        alreadyPresent += 1;
        log(`Kept existing matching record: ${record.topic}`);
        continue;
      }

      match = await sheetClient.create({
        contentDate: record.date,
        client: client.name,
        platform: record.platform,
        topic: record.topic,
      });
      rows.push(match);
      created += 1;
      log(`Added ${record.department}: ${record.topic}`);
    } else {
      alreadyPresent += 1;
      log(`Already seeded: ${record.topic}`);
    }

    if (!createdIds.has(match.id)) {
      await ensureMirror(db, {
        ...match,
        department: record.department,
        contentType: record.type,
        caption: record.description,
        finalDeadline: record.deadline,
        notes: `${DEMO_NOTE} | ${marker}`,
      }, client.id);
      createdIds.add(match.id);
    }
  }

  const finalRows = await sheetClient.list({ fresh: true });
  const demoRows = [];
  for (const row of finalRows) {
    const mirror = await db.content.findUnique({ where: { sheetRowId: row.id } });
    if (String(mirror?.notes || '').includes(DEMO_PREFIX)) demoRows.push({ ...row, notes: mirror.notes });
  }
  const byMarker = new Set(demoRows.map((row) => String(row.notes).match(/DEMO_ID=DEPT-CALENDAR-2026:[^\s|]+/)?.[0]).filter(Boolean));
  const summary = { expected: records.length, demoRows: demoRows.length, uniqueDemoIds: byMarker.size, created, alreadyPresent };
  log(JSON.stringify(summary));
  if (demoRows.length !== records.length || byMarker.size !== records.length) {
    throw new Error('Demo verification failed: expected exactly 12 unique marked department records.');
  }
  return summary;
}

if (require.main === module) {
  seedDepartmentDemo()
    .catch((error) => {
      console.error(`Demo seeding failed: ${error.code || error.message}`);
      process.exitCode = 1;
    })
    .finally(() => prisma.$disconnect());
}

module.exports = { seedDepartmentDemo, records, DEMO_PREFIX, DEMO_NOTE };
