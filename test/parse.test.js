'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const lib = require('../src');

const csv = fs.readFileSync(path.join(__dirname, '..', 'examples', 'transactions.csv'), 'utf8');
const parsed = lib.parseTransactions(lib.parseCsv(csv));

test('parses Brazilian dates and numbers', () => {
  assert.equal(lib.toDateTime('18/10/2026 07:45:12'), '2026-10-18T07:45:12');
  assert.equal(lib.toDateTime('18/10/26'), '2026-10-18T00:00:00');
  assert.equal(lib.toDateTime('31/02/2026'), null);
  assert.equal(lib.toDateTime(46000), '2025-12-09T00:00:00');
  assert.equal(lib.toNumber('1.234,56'), 1234.56);
  assert.equal(lib.toNumber('R$ 6,49'), 6.49);
  assert.equal(lib.toNumber('6.49'), 6.49);
  assert.equal(lib.toNumber(''), null);
});

test('reads the example file and skips bad lines', () => {
  assert.equal(parsed.ok, true);
  assert.equal(parsed.rows.length, 12);
  assert.deepEqual(parsed.problems, [{ line: 14, problem: 'invalid date' }]);
  assert.equal(parsed.periodStart, '2026-03-02');
  assert.equal(parsed.periodEnd, '2026-03-09');
  assert.equal(parsed.rows[0].status, 'confirmed');
  assert.equal(parsed.rows[0].liters, 30);
  assert.equal(parsed.rows[9].denyReason, 'SENHA INVALIDA');
});

test('never keeps the driver name or the full card number', () => {
  const json = JSON.stringify(parsed.rows);
  assert.ok(!json.includes('DRIVER'));
  assert.ok(!json.includes('6000'));
  assert.equal(parsed.rows[0].cardLast4, '1111');
});

test('reports missing required columns', () => {
  const r = lib.parseTransactions([{ Placa: 'AAA1A11' }]);
  assert.equal(r.ok, false);
  assert.match(r.error, /Missing columns/);
});

test('accepts custom column names', () => {
  const r = lib.parseTransactions([{ When: '01/01/2026', Car: 'xyz 9a99', State: 'Confirmed', Product: 'Diesel', Amount: '100' }], {
    columns: { occurredAt: ['When'], plate: ['Car'], status: ['State'], fuel: ['Product'], total: ['Amount'] },
    statuses: { CONFIRMED: 'confirmed' }
  });
  assert.equal(r.ok, true);
  assert.equal(r.rows[0].plate, 'XYZ9A99');
});

test('flags implausible odometer readings while parsing', () => {
  assert.deepEqual(parsed.review.map(r => r.plate), ['CCC3C33']);
});
