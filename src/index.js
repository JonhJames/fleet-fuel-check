'use strict';
const { parseTransactions, suspiciousOdometer } = require('./parse');
const { summarize, kmPerLiterByVehicle, averagePrices, findAnomalies, deniedReasons } = require('./checks');
const { parseCsv } = require('./csv');
const { toNumber, toDateTime, fuelGroup, normalize } = require('./util');

module.exports = {
  parseTransactions, suspiciousOdometer,
  summarize, kmPerLiterByVehicle, averagePrices, findAnomalies, deniedReasons,
  parseCsv, toNumber, toDateTime, fuelGroup, normalize
};
