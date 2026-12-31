import assert from "node:assert/strict";
import { test } from "node:test";

import {
  computeAutomaticDeliveryFee,
  formatFcfa,
  formatKm,
  haversineKm,
} from "../lib/geo";

test("haversineKm : distance nulle pour un même point", () => {
  const point = { latitude: 12.6392, longitude: -8.0029 };
  assert.equal(haversineKm(point, point), 0);
});

test("haversineKm : ~1,1 km pour 0,01° de latitude à Bamako", () => {
  const a = { latitude: 12.6392, longitude: -8.0029 };
  const b = { latitude: 12.6492, longitude: -8.0029 };
  const distance = haversineKm(a, b);
  assert.ok(distance > 1.0 && distance < 1.2, `distance inattendue : ${distance}`);
});

test("computeAutomaticDeliveryFee : base + km, arrondi au multiple de 25 FCFA", () => {
  const pricing = { deliveryBaseFee: 500, deliveryFeePerKm: 200 };
  assert.equal(computeAutomaticDeliveryFee(pricing, 0), 500);
  assert.equal(computeAutomaticDeliveryFee(pricing, 1.4), 775);
  assert.equal(computeAutomaticDeliveryFee(pricing, 2.5), 1000);
});

test("computeAutomaticDeliveryFee : distance négative ramenée à zéro", () => {
  const pricing = { deliveryBaseFee: 500, deliveryFeePerKm: 200 };
  assert.equal(computeAutomaticDeliveryFee(pricing, -3), 500);
});

test("formatFcfa : montant formaté en FCFA", () => {
  const formatted = formatFcfa(3500).replace(/[\u202f\u00a0]/g, " ");
  assert.equal(formatted, "3 500 FCFA");
});

test("formatKm : une décimale sous 10 km, arrondi au-dessus", () => {
  assert.equal(formatKm(1.4), "1,4 km");
  assert.equal(formatKm(0), "0,0 km");
  assert.equal(formatKm(12.6), "13 km");
});
