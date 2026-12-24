'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const lib = require('../src');

const dir = path.join(__dirname, '..', 'examples');
const rows = lib.parseTransactions(lib.parseCsv(fs.readFileSync(path.join(dir, 'transactions.csv'), 'utf8'))).rows;
const vehicles = JSON.parse(fs.readFileSync(path.join(dir, 'vehicles.json'), 'utf8'));

test('summary counts only confirmed transactions', () => {
  const s = lib.summarize(rows);
  assert.equal(s.transactions, 12);
  assert.equal(s.confirmed, 10);
  assert.equal(s.denied, 2);
  assert.equal(s.vehicles, 4);
  assert.equal(Math.round(s.total * 100) / 100, 2720.35);
  assert.deepEqual(Object.keys(s.byFuel).sort(), ['diesel', 'ethanol', 'gasoline']);
});

test('km/l per vehicle ignores implausible readings', () => {
  const list = lib.kmPerLiterByVehicle(rows);
  const a = list.find(v => v.plate === 'AAA1A11');
  assert.equal(a.kmPerLiter.toFixed(2), (1120 / 93).toFixed(2));
  const b = list.find(v => v.plate === 'BBB2B22');
  assert.equal(b.kmPerLiter.toFixed(2), (610 / 158).toFixed(2));
  assert.equal(list.find(v => v.plate === 'CCC3C33').kmPerLiter, null, 'only one valid fill');
});

test('finds each kind of anomaly in the example', () => {
  const found = lib.findAnomalies(rows, {}, vehicles);
  const by = check => found.filter(f => f.check === check);
  assert.deepEqual(by('odometer').map(f => f.plate), ['CCC3C33']);
  assert.deepEqual(by('low-km-per-liter').map(f => f.plate), ['BBB2B22']);
  assert.deepEqual(by('same-day-fills').map(f => [f.plate, f.date]), [['BBB2B22', '2026-03-04']]);
  assert.deepEqual(by('over-tank').map(f => f.plate), ['CCC3C33']);
  assert.deepEqual(by('station-price').map(f => f.station), ['POSTO EXEMPLO C']);
});

test('equipment cards can be excluded from vehicle checks', () => {
  const found = lib.findAnomalies(rows, { isEquipment: r => r.plate === 'CCC3C33' }, vehicles);
  assert.equal(found.filter(f => f.plate === 'CCC3C33').length, 0);
});

test('denied reasons are grouped', () => {
  assert.deepEqual(lib.deniedReasons(rows), [{ reason: 'SENHA INVALIDA', count: 1 }, { reason: 'LIMITE EXCEDIDO', count: 1 }]);
});
