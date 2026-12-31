import assert from "node:assert/strict";
import { test } from "node:test";

import { formatRouteDistance, formatRouteDuration } from "../lib/routing";

test("formatRouteDuration : minutes, heures et valeurs invalides", () => {
  assert.equal(formatRouteDuration(0), "—");
  assert.equal(formatRouteDuration(-5), "—");
  assert.equal(formatRouteDuration(Number.NaN), "—");
  assert.equal(formatRouteDuration(30), "1 min");
  assert.equal(formatRouteDuration(90), "2 min");
  assert.equal(formatRouteDuration(3600), "1 h");
  assert.equal(formatRouteDuration(5400), "1 h 30");
});

test("formatRouteDistance : mètres, virgule décimale et arrondi", () => {
  assert.equal(formatRouteDistance(0), "0 m");
  assert.equal(formatRouteDistance(500), "500 m");
  assert.equal(formatRouteDistance(1400), "1,4 km");
  assert.equal(formatRouteDistance(12_600), "13 km");
  assert.equal(formatRouteDistance(-100), "0 m");
});
