import assert from "node:assert/strict";
import { test } from "node:test";

import { reelPosterUrl } from "../lib/reel-posters";
import {
  normalizeThumbnailWidth,
  parseThumbnailWidth,
  thumbnailUrl,
} from "../lib/thumbnails";

test("parseThumbnailWidth : accepte uniquement les largeurs canoniques", () => {
  assert.equal(parseThumbnailWidth("320"), 320);
  assert.equal(parseThumbnailWidth("1280"), 1280);
  assert.equal(parseThumbnailWidth("100"), null);
  assert.equal(parseThumbnailWidth("999999"), null);
  assert.equal(parseThumbnailWidth("abc"), null);
  assert.equal(parseThumbnailWidth(null), null);
});

test("normalizeThumbnailWidth : arrondit vers la largeur canonique supérieure", () => {
  assert.equal(normalizeThumbnailWidth(120), 160);
  assert.equal(normalizeThumbnailWidth(320), 320);
  assert.equal(normalizeThumbnailWidth(500), 640);
  assert.equal(normalizeThumbnailWidth(5000), 1280);
});

test("thumbnailUrl : ajoute w aux routes d'images privées uniquement", () => {
  assert.equal(
    thumbnailUrl("/api/products/p1/images/0?v=abc", 300),
    "/api/products/p1/images/0?v=abc&w=320",
  );
  assert.equal(
    thumbnailUrl("/api/users/u1/avatar?v=abc", 100),
    "/api/users/u1/avatar?v=abc&w=160",
  );
  assert.equal(
    thumbnailUrl("/api/messages/m1/media?poster=1", 500),
    "/api/messages/m1/media?poster=1&w=640",
  );
  assert.equal(
    thumbnailUrl("/reels/sample-1.jpg", 320),
    "/reels/sample-1.jpg",
  );
  assert.equal(thumbnailUrl("blob:http://localhost/abc", 320), "blob:http://localhost/abc");
  assert.equal(thumbnailUrl(null, 320), null);
});

test("thumbnailUrl : ne duplique pas un paramètre w existant", () => {
  assert.equal(
    thumbnailUrl("/api/businesses/b1/images/cover?v=abc&w=640", 160),
    "/api/businesses/b1/images/cover?v=abc&w=640",
  );
});

test("reelPosterUrl : poster privé prioritaire puis convention statique", () => {
  assert.equal(
    reelPosterUrl({ id: "r1", posterKey: "reels/u/poster.jpg" }),
    "/api/reels/r1/poster",
  );
  assert.equal(
    reelPosterUrl({ id: "r2", posterKey: null, videoUrl: "/reels/sample-1.mp4" }),
    "/reels/sample-1.jpg",
  );
  assert.equal(
    reelPosterUrl({ id: "r3", posterKey: null, videoUrl: null }),
    null,
  );
});
