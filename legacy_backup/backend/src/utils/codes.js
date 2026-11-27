/**
 * Next human-readable sequential code (CL001, PRJ001, TSK0001, ...) derived from
 * the highest existing code with the same prefix.
 *
 * Ordering is by string, which is correct only while codes share a width — so
 * the numeric part is parsed from every candidate with that prefix's length
 * rather than trusting the lexical max once numbers outgrow their padding.
 */
async function nextCode(delegate, field, prefix, width) {
  const rows = await delegate.findMany({
    where: { [field]: { startsWith: prefix } },
    select: { [field]: true },
  });

  let max = 0;
  for (const row of rows) {
    const n = parseInt(String(row[field]).slice(prefix.length), 10);
    if (!Number.isNaN(n) && n > max) max = n;
  }

  return `${prefix}${String(max + 1).padStart(width, '0')}`;
}

module.exports = { nextCode };
