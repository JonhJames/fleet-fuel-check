'use strict';
// Turns the rows of a fleet fuel card export (one object per row, keyed by column header)
// into clean transaction objects. Built for Brazilian exports (Pluxee Frota and similar):
// dates like "18/10/2026 07:45:12", numbers like "1.234,56", headers in Portuguese.
// Privacy by default: the driver's name is never read, and only the last 4 card digits are kept.

const { normalize, toNumber, toDateTime } = require('./util');

// Each field accepts several header spellings. Pass options.columns to add or replace them.
const DEFAULT_COLUMNS = {
  occurredAt: ['Data/hora lançamento', 'Data/hora transação', 'Data/hora', 'Data'],
  plate: ['Placa'],
  card: ['Cartão', 'Número do cartão'],
  costCenter: ['Centro de custo'],
  station: ['Credenciado / nome fantasia', 'Credenciado', 'Estabelecimento', 'Posto'],
  status: ['Situação', 'Status'],
  fuel: ['Combustível', 'Produto'],
  unitPrice: ['Valor unitário', 'Preço unitário'],
  total: ['Valor total', 'Valor'],
  liters: ['Quantidade', 'Litros'],
  odometer: ['KM', 'Hodômetro'],
  kmDriven: ['KM Rodado', 'KM rodado'],
  vehicleType: ['Tipo', 'Tipo de veículo'],
  vehicleModel: ['Modelo'],
  stationCity: ['Cidade'],
  stationState: ['Uf', 'UF', 'Estado'],
  denyReason: ['Desc. resposta', 'Descrição resposta', 'Motivo']
};
const REQUIRED = ['occurredAt', 'plate', 'status', 'fuel', 'total'];

const DEFAULT_STATUS = {
  'TRANSACAO CONFIRMADA': 'confirmed', CONFIRMADA: 'confirmed', APROVADA: 'confirmed',
  'TRANSACAO NEGADA': 'denied', NEGADA: 'denied',
  'TRANSACAO CANCELADA': 'canceled', CANCELADA: 'canceled'
};

// Readings above these limits are almost always a mistyped odometer: the row is kept,
// but it is left out of consumption averages and reported in `review`.
const DEFAULT_LIMITS = { maxKmDriven: 1500, maxKmPerLiter: 30 };

function parseTransactions(records, options = {}) {
  const list = Array.isArray(records) ? records : [];
  const columns = { ...DEFAULT_COLUMNS, ...(options.columns || {}) };
  const statusMap = { ...DEFAULT_STATUS, ...(options.statuses || {}) };
  const limits = { ...DEFAULT_LIMITS, ...(options.limits || {}) };

  const headers = new Map();
  list.slice(0, 50).forEach(r => Object.keys(r || {}).forEach(k => { if (!headers.has(normalize(k))) headers.set(normalize(k), k); }));
  const keyOf = field => (columns[field] || []).map(n => headers.get(normalize(n))).find(k => k != null);
  const keys = Object.fromEntries(Object.keys(columns).map(f => [f, keyOf(f)]));

  const missing = REQUIRED.filter(f => keys[f] == null);
  if (missing.length) {
    return { ok: false, error: `Missing columns: ${missing.map(f => columns[f][0]).join(', ')}.` };
  }

  const get = (record, field) => (keys[field] == null ? null : record[keys[field]]);
  const text = (record, field, max = 120) => {
    const v = String(get(record, field) ?? '').trim();
    return v && v !== '-' ? v.slice(0, max).toUpperCase() : null;
  };

  const rows = [];
  const problems = [];
  const review = [];
  list.forEach((record, index) => {
    const line = index + 2; // line 1 is the header in the spreadsheet
    if (!record || Object.values(record).every(v => v == null || String(v).trim() === '')) return;
    const occurredAt = toDateTime(get(record, 'occurredAt'));
    const status = statusMap[normalize(get(record, 'status'))];
    const total = toNumber(get(record, 'total'));
    const plate = String(get(record, 'plate') ?? '').trim().toUpperCase().replace(/\s+/g, '');
    const problem = !occurredAt ? 'invalid date' : !status ? 'unknown status' : !plate ? 'no plate' : total == null || total < 0 ? 'invalid amount' : '';
    if (problem) { problems.push({ line, problem }); return; }

    const unitPrice = toNumber(get(record, 'unitPrice'));
    let liters = toNumber(get(record, 'liters'));
    if (!(liters > 0)) liters = unitPrice > 0 ? total / unitPrice : null;
    const state = text(record, 'stationState', 2);
    const row = {
      occurredAt,
      plate,
      cardLast4: String(get(record, 'card') ?? '').replace(/\D/g, '').slice(-4) || null,
      costCenter: text(record, 'costCenter', 80),
      station: text(record, 'station') || 'UNKNOWN STATION',
      stationCity: text(record, 'stationCity', 80),
      stationState: state && /^[A-Z]{2}$/.test(state) ? state : null,
      status,
      fuel: text(record, 'fuel', 60) || 'UNKNOWN',
      unitPrice,
      total,
      liters,
      odometer: toNumber(get(record, 'odometer')),
      kmDriven: toNumber(get(record, 'kmDriven')),
      vehicleType: text(record, 'vehicleType', 40),
      vehicleModel: text(record, 'vehicleModel'),
      denyReason: status === 'denied' ? text(record, 'denyReason', 200) : null
    };
    if (status === 'confirmed') {
      const reason = suspiciousOdometer(row, limits);
      if (reason) review.push({ line, plate, reason });
    }
    rows.push(row);
  });

  if (!rows.length) return { ok: false, error: problems.length ? `Line ${problems[0].line}: ${problems[0].problem}.` : 'No transactions found.', problems };
  const days = rows.map(r => r.occurredAt.slice(0, 10)).sort();
  return { ok: true, rows, problems, review, periodStart: days[0], periodEnd: days[days.length - 1] };
}

// Empty string when the reading looks possible; otherwise a short reason.
function suspiciousOdometer(row, limits = DEFAULT_LIMITS) {
  if (row.kmDriven == null || !(row.kmDriven > 0)) return '';
  if (row.kmDriven >= limits.maxKmDriven) return `${row.kmDriven} km since last fill`;
  if (row.liters > 0 && row.kmDriven / row.liters >= limits.maxKmPerLiter) return `${(row.kmDriven / row.liters).toFixed(1)} km/l`;
  return '';
}

module.exports = { parseTransactions, suspiciousOdometer, DEFAULT_COLUMNS, DEFAULT_STATUS, DEFAULT_LIMITS };
