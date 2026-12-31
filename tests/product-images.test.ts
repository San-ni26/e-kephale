import assert from "node:assert/strict";
import { test } from "node:test";

import {
  MAX_PRODUCT_IMAGE_BYTES,
  MAX_PRODUCT_IMAGES,
  detectProductImageMime,
  imageContentTypeForKey,
  productImageUrl,
  productImageUrls,
  toProductView,
} from "../lib/product-images";

test("constantes d'upload", () => {
  assert.equal(MAX_PRODUCT_IMAGES, 4);
  assert.equal(MAX_PRODUCT_IMAGE_BYTES, 5 * 1024 * 1024);
});

test("detectProductImageMime : signatures JPEG, PNG et WebP", () => {
  assert.equal(detectProductImageMime(Buffer.from([0xff, 0xd8, 0xff, 0x00])), "image/jpeg");
  assert.equal(
    detectProductImageMime(
      Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0x00]),
    ),
    "image/png",
  );
  assert.equal(
    detectProductImageMime(Buffer.from("RIFF\x00\x00\x00\x00WEBP", "latin1")),
    "image/webp",
  );
});

test("detectProductImageMime : rejette les faux fichiers et les buffers courts", () => {
  assert.equal(detectProductImageMime(Buffer.from("<svg></svg>")), null);
  assert.equal(detectProductImageMime(Buffer.from("GIF89a")), null);
  assert.equal(detectProductImageMime(Buffer.from([0xff, 0xd8])), null);
  assert.equal(detectProductImageMime(Buffer.alloc(0)), null);
});

test("imageContentTypeForKey : extension connue ou type binaire", () => {
  assert.equal(imageContentTypeForKey("products/u/photo.JPEG"), "image/jpeg");
  assert.equal(imageContentTypeForKey("products/u/photo.png"), "image/png");
  assert.equal(imageContentTypeForKey("products/u/photo.webp"), "image/webp");
  assert.equal(imageContentTypeForKey("products/u/photo.bin"), "application/octet-stream");
});

test("productImageUrl : URL versionnée par la fin de la clé", () => {
  const url = productImageUrl("p1", "products/u/abc-123.jpeg", 0);
  assert.equal(url, "/api/products/p1/images/0?v=abc123jpeg");
});

test("productImageUrls : conserve l'ordre des visuels", () => {
  const urls = productImageUrls({
    id: "p1",
    imageKeys: ["products/u/aaaaaaaaaa-1.jpeg", "products/u/bbbbbbbbbb-2.png"],
  });
  assert.equal(urls.length, 2);
  assert.ok(urls[0]!.includes("/images/0?"));
  assert.ok(urls[1]!.includes("/images/1?"));
});

test("toProductView : sérialise les dates et expose imageUrls sans imageKeys", () => {
  const createdAt = new Date("2026-01-01T00:00:00.000Z");
  const updatedAt = new Date("2026-01-02T00:00:00.000Z");
  const view = toProductView({
    id: "p1",
    businessId: "b1",
    name: "Attiéké",
    description: null,
    category: null,
    price: 1500,
    isAvailable: true,
    imageKeys: ["products/u/abc-123.jpeg"],
    createdAt,
    updatedAt,
  });
  assert.equal(view.createdAt, "2026-01-01T00:00:00.000Z");
  assert.equal(view.updatedAt, "2026-01-02T00:00:00.000Z");
  assert.equal(view.imageUrls.length, 1);
  assert.equal("imageKeys" in view, false);
  assert.equal(view.price, 1500);
});
