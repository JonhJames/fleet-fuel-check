'use strict';
// Summary and anomaly checks over parsed transactions. Pure functions: no I/O, no DOM.

const { normalize, fuelGroup, sum, day } = require('./util');
const { suspiciousOdometer, DEFAULT_LIMITS } = require('./parse');

const DEFAULTS = {
  ...DEFAULT_LIMITS,
  minFillsForKmPerLiter: 3, // a vehicle needs this many valid fills before its km/l is judged
  lowKmPerLiter: 5,          // below this, a vehicle's average is flagged
  priceAbove: 0.10,          // a station's price per liter this much above the state average is flagged
  tankMargin: 0.05,          // fills more than 5% above the tank capacity are flagged
  sameDayFills: 2,           // this many confirmed fills of one vehicle on one day is flagged
  isEquipment: () => false   // e.g. row => row.vehicleType === 'EQUIPAMENTO' for cards used by machines
};

const litersOf = row => (row.liters > 0 ? row.liters : 0);

// Totals over confirmed transactions only; denied and canceled are counted separately.
function summarize(rows) {
  const confirmed = rows.filter(r => r.status === 'confirmed');
  const total = sum(confirmed, r => r.total);
  const liters = sum(confirmed, litersOf);
  const byFuel = {};
  confirmed.forEach(r => {
    const g = fuelGroup(r.fuel);
    const item = byFuel[g] || (byFuel[g] = { total: 0, liters: 0, vehicles: new Set() });
    item.total += r.total; item.liters += litersOf(r); item.vehicles.add(r.plate);
  });
  return {
    transactions: rows.length,
    confirmed: confirmed.length,
    denied: rows.filter(r => r.status === 'denied').length,
    canceled: rows.filter(r => r.status === 'canceled').length,
    total,
    liters,
    pricePerLiter: liters > 0 ? total / liters : null,
    vehicles: new Set(confirmed.map(r => r.plate)).size,
    byFuel: Object.fromEntries(Object.entries(byFuel).map(([g, v]) => [g, {
      total: v.total, liters: v.liters, pricePerLiter: v.liters > 0 ? v.total / v.liters : null, vehicles: v.vehicles.size
    }]))
  };
}

// km/l per vehicle, using only fills with a plausible odometer reading.
function kmPerLiterByVehicle(rows, options = {}) {
  const o = { ...DEFAULTS, ...options };
  const byPlate = new Map();
  rows.filter(r => r.status === 'confirmed' && !o.isEquipment(r)).forEach(r => {
    if (!byPlate.has(r.plate)) byPlate.set(r.plate, []);
    byPlate.get(r.plate).push(r);
  });
  return [...byPlate.entries()].map(([plate, list]) => {
    const valid = list.filter(r => r.kmDriven > 0 && litersOf(r) > 0 && !suspiciousOdometer(r, o));
    const liters = sum(valid, litersOf);
    const km = sum(valid, r => r.kmDriven);
    return {
      plate,
      fills: list.length,
      validFills: valid.length,
      liters: sum(list, litersOf),
      total: sum(list, r => r.total),
      km,
      kmPerLiter: valid.length >= o.minFillsForKmPerLiter && liters > 0 ? km / liters : null,
      costPerKm: km > 0 ? sum(valid, r => r.total) / km : null
    };
  }).sort((a, b) => (a.kmPerLiter == null) - (b.kmPerLiter == null) || (a.kmPerLiter ?? 0) - (b.kmPerLiter ?? 0));
}

// Average price per liter by station state and fuel group.
function averagePrices(rows) {
  const acc = new Map();
  rows.filter(r => r.status === 'confirmed' && r.stationState && litersOf(r) > 0).forEach(r => {
    const key = `${r.stationState}|${fuelGroup(r.fuel)}`;
    const a = acc.get(key) || { total: 0, liters: 0 };
    a.total += r.total; a.liters += litersOf(r);
    acc.set(key, a);
  });
  return new Map([...acc].map(([k, a]) => [k, a.total / a.liters]));
}

// Runs every check and returns a flat list of findings:
// { check, plate|station, date?, detail, amount? }
// `vehicles` is optional: [{ plate, tankLiters }] enables the tank-capacity check.
function findAnomalies(rows, options = {}, vehicles = []) {
  const o = { ...DEFAULTS, ...options };
  const confirmed = rows.filter(r => r.status === 'confirmed');
  const vehicleRows = confirmed.filter(r => !o.isEquipment(r));
  const findings = [];

  // 1. Odometer readings that cannot be true.
  vehicleRows.forEach(r => {
    const reason = suspiciousOdometer(r, o);
    if (reason) findings.push({ check: 'odometer', plate: r.plate, date: day(r), detail: `Implausible reading: ${reason}` });
  });

  // 2. Low average consumption.
  kmPerLiterByVehicle(rows, o).filter(v => v.kmPerLiter != null && v.kmPerLiter < o.lowKmPerLiter).forEach(v => {
    findings.push({ check: 'low-km-per-liter', plate: v.plate, detail: `${v.kmPerLiter.toFixed(1)} km/l over ${v.validFills} fills`, amount: v.total });
  });

  // 3. Several fills of the same vehicle on the same day.
  const perDay = new Map();
  vehicleRows.forEach(r => { const k = `${r.plate}|${day(r)}`; perDay.set(k, [...(perDay.get(k) || []), r]); });
  perDay.forEach((list, k) => {
    if (list.length >= o.sameDayFills) {
      const [plate, date] = k.split('|');
      findings.push({ check: 'same-day-fills', plate, date, detail: `${list.length} fills on the same day`, amount: sum(list, r => r.total) });
    }
  });

  // 4. More liters than the tank holds.
  const tank = new Map(vehicles.map(v => [String(v.plate).toUpperCase().replace(/\s+/g, ''), Number(v.tankLiters) || 0]));
  vehicleRows.forEach(r => {
    const cap = tank.get(r.plate);
    if (cap > 0 && litersOf(r) > cap * (1 + o.tankMargin)) {
      findings.push({ check: 'over-tank', plate: r.plate, date: day(r), detail: `${litersOf(r).toFixed(1)} L in a ${cap} L tank`, amount: r.total });
    }
  });

  // 5. Stations charging well above the state average for the same fuel.
  const avg = averagePrices(rows);
  const stations = new Map();
  confirmed.forEach(r => {
    const g = fuelGroup(r.fuel), a = avg.get(`${r.stationState}|${g}`), l = litersOf(r);
    if (!a || !l || g === 'other' || r.total / l <= a * (1 + o.priceAbove)) return;
    const k = `${r.station}|${r.stationState}|${g}`;
    const s = stations.get(k) || { station: r.station, state: r.stationState, fuel: g, average: a, liters: 0, total: 0, fills: 0 };
    s.liters += l; s.total += r.total; s.fills += 1;
    stations.set(k, s);
  });
  stations.forEach(s => {
    const price = s.total / s.liters;
    findings.push({
      check: 'station-price', station: s.station,
      detail: `${s.fuel} at ${price.toFixed(2)}/L vs ${s.state} average ${s.average.toFixed(2)}/L (+${Math.round((price / s.average - 1) * 100)}%, ${s.fills} fills)`,
      amount: s.total - s.liters * s.average
    });
  });

  return findings;
}

// Denied transactions grouped by reason, most frequent first.
function deniedReasons(rows) {
  const counts = new Map();
  rows.filter(r => r.status === 'denied').forEach(r => {
    const reason = r.denyReason || 'NOT INFORMED';
    counts.set(reason, (counts.get(reason) || 0) + 1);
  });
  return [...counts].map(([reason, count]) => ({ reason, count })).sort((a, b) => b.count - a.count);
}

module.exports = { summarize, kmPerLiterByVehicle, averagePrices, findAnomalies, deniedReasons, DEFAULTS, normalize };
