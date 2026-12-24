# fleet-fuel-check

Small, dependency-free JavaScript library and CLI that reads **fleet fuel card exports** and flags the transactions worth a second look.

Many Brazilian companies pay for fuel with fleet cards (Pluxee Frota and similar). The provider's portal lets you export the transactions as a spreadsheet, but there is often no public API, and the export alone doesn't tell you which vehicle is burning too much fuel or which station is overcharging. This project turns that export into clean data and a short list of anomalies.

It came out of an internal dashboard for a construction company, where it is used every week to review fleet spending. This repository contains only the generic logic, rewritten without any company data.

## What it checks

| Check | What it means |
|---|---|
| `odometer` | A reading that can't be true (e.g. 19,000 km since the last fill). It is left out of averages so it can't hide real problems. |
| `low-km-per-liter` | A vehicle's average consumption is below a threshold (default 5 km/l, after at least 3 valid fills). |
| `same-day-fills` | The same vehicle was filled two or more times on the same day. |
| `over-tank` | More liters than the tank holds (needs a vehicle list with tank capacity). |
| `station-price` | A station charged more than 10% above the average price for the same fuel in the same state. |

It also gives totals (spend, liters, price per liter by fuel type) and groups denied transactions by reason.

## Privacy by default

The driver's name is never read, and only the last 4 digits of the card number are kept. Nothing is sent anywhere: everything runs locally.

## Quick start

Requires Node.js 18 or newer. No dependencies.

```sh
git clone <this repository>
cd fleet-fuel-check
node bin/fleet-fuel-check.js examples/transactions.csv
```

Output for the included (fictitious) example:

```
Period: 2026-03-02 to 2026-03-09
Transactions: 12 (10 confirmed, 2 denied, 0 canceled)
Spent: 2720.35 for 441.0 L (6.17/L), 4 vehicles
Skipped lines: 14 (invalid date)

Anomalies: 4
- [odometer] CCC3C33 on 2026-03-06: Implausible reading: 19499 km since last fill
- [low-km-per-liter] BBB2B22: 3.9 km/l over 4 fills
- [same-day-fills] BBB2B22 on 2026-03-04: 2 fills on the same day
- [station-price] POSTO EXEMPLO C: gasoline at 7.40/L vs SP average 6.60/L (+12%, 2 fills)
```

Add `--json` to get the full report as JSON.

## Using it as a library

```js
const fs = require('node:fs');
const { parseCsv, parseTransactions, summarize, findAnomalies } = require('fleet-fuel-check');

const parsed = parseTransactions(parseCsv(fs.readFileSync('transactions.csv', 'utf8')));
if (!parsed.ok) throw new Error(parsed.error);

console.log(summarize(parsed.rows));
console.log(findAnomalies(parsed.rows, { lowKmPerLiter: 6 }, [{ plate: 'AAA1A11', tankLiters: 50 }]));
```

For `.xlsx` files, read the sheet with a library such as [SheetJS](https://sheetjs.com) (`XLSX.utils.sheet_to_json`) and pass the row objects to `parseTransactions()`. It also runs in the browser: the code has no Node-only dependencies outside the CLI.

### Different column names

The default headers follow the Portuguese export (`Data/hora lançamento`, `Placa`, `Situação`, `Combustível`, `Valor total`...). Each field accepts several spellings, and you can pass your own:

```js
parseTransactions(records, {
  columns: { occurredAt: ['When'], plate: ['Car'], status: ['State'], fuel: ['Product'], total: ['Amount'] },
  statuses: { CONFIRMED: 'confirmed', REJECTED: 'denied' }
});
```

### Options for `findAnomalies`

| Option | Default | Meaning |
|---|---|---|
| `lowKmPerLiter` | `5` | Flag vehicles averaging below this. |
| `minFillsForKmPerLiter` | `3` | Valid fills needed before km/l is judged. |
| `maxKmDriven` | `1500` | Km since last fill above this is treated as a typo. |
| `maxKmPerLiter` | `30` | Km/l above this is treated as a typo. |
| `priceAbove` | `0.10` | Station price margin over the state average. |
| `tankMargin` | `0.05` | Tolerance over the tank capacity. |
| `sameDayFills` | `2` | Fills per vehicle per day that trigger a flag. |
| `isEquipment` | none | Function that marks cards used by machines (generators, excavators), so they are left out of vehicle checks. |

## Tests

```sh
npm test
```

All test data is fictitious.

## License

MIT
