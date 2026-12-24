'use strict';

// Uppercase, no accents, single spaces: "Situação " → "SITUACAO".
const normalize = value => String(value ?? '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/\s+/g, ' ').trim().toUpperCase();

// Accepts numbers, "1.234,56", "R$ 6,49" and "6.49".
function toNumber(value) {
  if (typeof value === 'number') return Number.isFinite(value) ? value : null;
  const text = String(value ?? '').trim().replace(/R\$|\s/g, '');
  if (!text || text === '-') return null;
  const n = Number(text.includes(',') ? text.replace(/\./g, '').replace(',', '.') : text);
  return Number.isFinite(n) ? n : null;
}

const pad = n => String(n).padStart(2, '0');

// "18/10/2026 07:45:12", "18/10/26", a JS Date or an Excel serial date → "2026-10-18T07:45:12".
// Returns null for anything that is not a real calendar date.
function toDateTime(value) {
  if (value instanceof Date && !Number.isNaN(value.getTime())) {
    return `${value.getFullYear()}-${pad(value.getMonth() + 1)}-${pad(value.getDate())}T${pad(value.getHours())}:${pad(value.getMinutes())}:${pad(value.getSeconds())}`;
  }
  if (typeof value === 'number' && value > 20000 && value < 80000) {
    return new Date(Math.round((value - 25569) * 86400000)).toISOString().slice(0, 19);
  }
  const text = String(value ?? '').trim();
  const iso = text.match(/^(\d{4})-(\d{2})-(\d{2})(?:[T ](\d{2}):(\d{2})(?::(\d{2}))?)?$/);
  const br = text.match(/^(\d{1,2})\/(\d{1,2})\/(\d{2}|\d{4})(?:\s+(\d{1,2}):(\d{2})(?::(\d{2}))?)?$/);
  let y, m, d, hh = '0', mi = '0', ss = '0';
  if (iso) [, y, m, d, hh = '0', mi = '0', ss = '0'] = iso;
  else if (br) { [, d, m, y, hh = '0', mi = '0', ss = '0'] = br; if (y.length === 2) y = `20${y}`; }
  else return null;
  const check = new Date(Number(y), Number(m) - 1, Number(d));
  if (check.getFullYear() !== Number(y) || check.getMonth() !== Number(m) - 1 || check.getDate() !== Number(d)) return null;
  if (Number(hh) > 23 || Number(mi) > 59 || Number(ss) > 59) return null;
  return `${y}-${pad(m)}-${pad(d)}T${pad(hh)}:${pad(mi)}:${pad(ss)}`;
}

// "DIESEL S10 COMUM" → "diesel"; "GASOLINA ADITIVADA" → "gasoline"; "ETANOL" → "ethanol".
function fuelGroup(fuel) {
  const f = normalize(fuel);
  if (f.includes('DIESEL')) return 'diesel';
  if (f.includes('GASOLINA') || f.includes('GASOLINE')) return 'gasoline';
  if (f.includes('ETANOL') || f.includes('ALCOOL') || f.includes('ETHANOL')) return 'ethanol';
  if (f.includes('GNV') || f.includes('CNG')) return 'cng';
  return 'other';
}

const sum = (list, fn) => list.reduce((acc, item) => acc + fn(item), 0);
const day = row => row.occurredAt.slice(0, 10);

module.exports = { normalize, toNumber, toDateTime, fuelGroup, sum, day };
