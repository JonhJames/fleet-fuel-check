#!/usr/bin/env node
'use strict';
// Usage: fleet-fuel-check <transactions.csv> [--json]
const fs = require('node:fs');
const { parseCsv, parseTransactions, summarize, findAnomalies, deniedReasons } = require('../src');

const args = process.argv.slice(2);
const file = args.find(a => !a.startsWith('--'));
if (!file) {
  console.error('Usage: fleet-fuel-check <transactions.csv> [--json]');
  process.exit(1);
}
const parsed = parseTransactions(parseCsv(fs.readFileSync(file, 'utf8')));
if (!parsed.ok) {
  console.error(parsed.error);
  process.exit(1);
}
const report = {
  period: { start: parsed.periodStart, end: parsed.periodEnd },
  skippedLines: parsed.problems,
  summary: summarize(parsed.rows),
  anomalies: findAnomalies(parsed.rows),
  denied: deniedReasons(parsed.rows)
};
if (args.includes('--json')) {
  console.log(JSON.stringify(report, null, 2));
  process.exit(0);
}
const money = n => n.toFixed(2);
const s = report.summary;
console.log(`Period: ${report.period.start} to ${report.period.end}`);
console.log(`Transactions: ${s.transactions} (${s.confirmed} confirmed, ${s.denied} denied, ${s.canceled} canceled)`);
console.log(`Spent: ${money(s.total)} for ${s.liters.toFixed(1)} L (${s.pricePerLiter ? money(s.pricePerLiter) : '-'}/L), ${s.vehicles} vehicles`);
if (report.skippedLines.length) console.log(`Skipped lines: ${report.skippedLines.map(p => `${p.line} (${p.problem})`).join(', ')}`);
console.log(`\nAnomalies: ${report.anomalies.length}`);
report.anomalies.forEach(a => console.log(`- [${a.check}] ${a.plate || a.station}${a.date ? ` on ${a.date}` : ''}: ${a.detail}`));
if (report.denied.length) {
  console.log('\nDenied transactions by reason:');
  report.denied.forEach(d => console.log(`- ${d.reason}: ${d.count}`));
}
