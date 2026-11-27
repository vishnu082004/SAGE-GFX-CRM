/**
 * Admin utility: set a user's password from the command line.
 *
 *   npm run set-password              -> prompts for the username/email
 *   npm run set-password -- admin     -> targets that user directly
 *
 * The password itself is always prompted for and never echoed, so it does not
 * end up in shell history, the process list, or a log file. Only the bcrypt
 * hash is written to the database.
 *
 * This exists because there is no "change password" screen yet. Once that
 * screen ships, this stays useful for recovering a locked-out admin.
 */
const readline = require('readline');
const { Writable } = require('stream');
const bcrypt = require('bcryptjs');
const { PrismaClient } = require('@prisma/client');
require('dotenv').config();

const prisma = new PrismaClient();
const SALT_ROUNDS = parseInt(process.env.BCRYPT_SALT_ROUNDS, 10) || 12;
const MIN_LENGTH = 8;

const isTty = !!process.stdin.isTTY;

/**
 * Piped input is drained once, up front, and answers are served from the queue.
 * A readline interface over a non-TTY stream consumes it eagerly, so opening
 * one lazily (after an await) would find the input already gone.
 */
let pipedLines = null;
async function drainStdin() {
  const chunks = [];
  for await (const chunk of process.stdin) chunks.push(chunk);
  pipedLines = Buffer.concat(chunks).toString('utf8').split(/\r?\n/);
}

/**
 * Interactive prompt with echo suppression. A fresh interface per prompt is
 * safe on a TTY (nothing is buffered ahead) and keeps the muting logic local.
 */
function askTty(question, hidden) {
  return new Promise((resolve, reject) => {
    let muted = false;
    const output = new Writable({
      write(chunk, encoding, callback) {
        if (!muted) process.stdout.write(chunk, encoding);
        callback();
      },
    });

    const rl = readline.createInterface({ input: process.stdin, output, terminal: true });
    let answered = false;

    rl.question(question, (answer) => {
      answered = true;
      muted = false;
      rl.close();
      if (hidden) process.stdout.write('\n');
      resolve(answer.trim());
    });

    // Ctrl+C / Ctrl+D must abort loudly rather than pass an empty password on.
    rl.on('close', () => {
      if (!answered) {
        muted = false;
        reject(new Error('Input cancelled. Nothing was changed.'));
      }
    });

    if (hidden) muted = true;
  });
}

async function ask(question, { hidden = false } = {}) {
  if (isTty) return askTty(question, hidden);

  process.stdout.write(question + '\n');
  if (pipedLines === null || pipedLines.length === 0) {
    throw new Error('No more input available. Nothing was changed.');
  }
  return pipedLines.shift().trim();
}

async function main() {
  if (!isTty) await drainStdin();

  const identifier = process.argv[2] || (await ask('Username or email: '));
  if (!identifier) {
    throw new Error('No user given. Nothing was changed.');
  }

  const user = await prisma.user.findFirst({
    where: { OR: [{ username: identifier }, { email: identifier }] },
    select: {
      id: true,
      name: true,
      username: true,
      email: true,
      status: true,
      role: { select: { name: true } },
    },
  });

  if (!user) {
    throw new Error(`No user found matching "${identifier}".`);
  }

  process.stdout.write(`\nUser:   ${user.name} (${user.username} <${user.email}>)\n`);
  process.stdout.write(`Role:   ${user.role.name}\n`);
  process.stdout.write(`Status: ${user.status}\n\n`);

  const password = await ask('New password: ', { hidden: true });
  if (password.length < MIN_LENGTH) {
    throw new Error(`Password must be at least ${MIN_LENGTH} characters. Nothing was changed.`);
  }
  // bcrypt ignores everything after 72 bytes.
  if (Buffer.byteLength(password, 'utf8') > 72) {
    throw new Error('Password must be at most 72 bytes. Nothing was changed.');
  }

  const confirm = await ask('Confirm password: ', { hidden: true });
  if (password !== confirm) {
    throw new Error('Passwords do not match. Nothing was changed.');
  }

  await prisma.user.update({
    where: { id: user.id },
    data: { passwordHash: await bcrypt.hash(password, SALT_ROUNDS) },
  });

  process.stdout.write(`\nPassword updated for "${user.username}".\n`);
  process.stdout.write('Any existing session for this user stays valid until its token expires.\n');
}

main()
  .catch((err) => {
    process.stdout.write(`\n${err.message}\n`);
    process.exitCode = 1;
  })
  .finally(() => prisma.$disconnect());
