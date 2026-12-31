import assert from "node:assert/strict";
import { test } from "node:test";

import {
  ACTIVE_ORDER_STATUSES,
  ORDER_STATUS_BADGE_CLASSES,
  ORDER_STATUS_DESCRIPTIONS,
  ORDER_STATUS_LABELS,
  ORDER_STATUS_TONES,
  TRACKING_ORDER_STATUSES,
  deliveryMapMode,
  isActiveOrderStatus,
  isTrackingOrderStatus,
} from "../lib/order-status";
import type { OrderStatus } from "../lib/types";

const ALL_STATUSES: OrderStatus[] = [
  "PENDING",
  "ACCEPTED",
  "AT_BUSINESS",
  "IN_TRANSIT",
  "ARRIVED",
  "DELIVERED",
  "COMPLETED",
  "CANCELLED",
];

test("tous les statuts ont un libellé, une description, une tonalité et une classe", () => {
  for (const status of ALL_STATUSES) {
    assert.ok(ORDER_STATUS_LABELS[status]);
    assert.ok(ORDER_STATUS_DESCRIPTIONS[status]);
    assert.ok(ORDER_STATUS_TONES[status]);
    assert.ok(ORDER_STATUS_BADGE_CLASSES[ORDER_STATUS_TONES[status]]);
  }
});

test("isActiveOrderStatus : statuts actifs jusqu'à DELIVERED", () => {
  for (const status of ACTIVE_ORDER_STATUSES) {
    assert.equal(isActiveOrderStatus(status), true);
  }
  assert.equal(isActiveOrderStatus("COMPLETED"), false);
  assert.equal(isActiveOrderStatus("CANCELLED"), false);
});

test("isTrackingOrderStatus : suivi live uniquement pendant le trajet", () => {
  assert.deepEqual(TRACKING_ORDER_STATUSES, [
    "ACCEPTED",
    "AT_BUSINESS",
    "IN_TRANSIT",
    "ARRIVED",
  ]);
  assert.equal(isTrackingOrderStatus("PENDING"), false);
  assert.equal(isTrackingOrderStatus("AT_BUSINESS"), true);
  assert.equal(isTrackingOrderStatus("DELIVERED"), false);
  assert.equal(isTrackingOrderStatus("COMPLETED"), false);
});

test("deliveryMapMode : boutique d'abord, puis client", () => {
  assert.equal(deliveryMapMode("PENDING"), "overview");
  assert.equal(deliveryMapMode("ACCEPTED"), "to-business");
  assert.equal(deliveryMapMode("AT_BUSINESS"), "to-business");
  assert.equal(deliveryMapMode("IN_TRANSIT"), "to-customer");
  assert.equal(deliveryMapMode("ARRIVED"), "to-customer");
  assert.equal(deliveryMapMode("DELIVERED"), "to-customer");
  assert.equal(deliveryMapMode("COMPLETED"), "to-customer");
  assert.equal(deliveryMapMode("CANCELLED"), "overview");
});
