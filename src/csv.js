'use strict';
// Minimal CSV reader for the command line: handles quotes, ";" or "," separators and a BOM.
// For .xlsx files, read them with a library such as SheetJS and pass the row objects
// to parseTransactions() instead.

function parseCsv(text, separator) {
  const src = String(text).replace(/^\uFEFF/, '');
  const firstLine = src.split(/\r?\n/, 1)[0];
  const sep = separator || ((firstLine.match(/;/g) || []).length >= (firstLine.match(/,/g) || []).length ? ';' : ',');
  const table = [];
  let row = [], field = '', quoted = false;
  for (let i = 0; i < src.length; i++) {
    const c = src[i];
    if (quoted) {
      if (c === '"' && src[i + 1] === '"') { field += '"'; i++; }
      else if (c === '"') quoted = false;
      else field += c;
    } else if (c === '"') quoted = true;
    else if (c === sep) { row.push(field); field = ''; }
    else if (c === '\n' || c === '\r') {
      if (c === '\r' && src[i + 1] === '\n') i++;
      row.push(field); table.push(row); row = []; field = '';
    } else field += c;
  }
  if (field !== '' || row.length) { row.push(field); table.push(row); }
  const [header = [], ...lines] = table.filter(r => r.some(v => v.trim() !== ''));
  return lines.map(values => Object.fromEntries(header.map((h, i) => [h.trim(), values[i] ?? ''])));
}

module.exports = { parseCsv };
