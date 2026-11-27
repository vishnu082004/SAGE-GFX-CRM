# Legacy Express backend

This directory preserves the original Node.js/Express + Prisma backend as a
behavior reference and rollback target while `../backend` migrates to Django.
The source files, Prisma migrations, local environment file, tests, and
operational scripts were moved intact. Do not remove this backup before
endpoint and data parity are verified.

From the repository root, use `npm run dev:legacy`. It continues to read its
local `.env` from `legacy_backup/backend/`.
