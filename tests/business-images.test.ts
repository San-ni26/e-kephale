import assert from "node:assert/strict";
import { test } from "node:test";

import {
  BUSINESS_IMAGE_KINDS,
  MAX_BUSINESS_IMAGE_BYTES,
  businessImageKeyForKind,
  businessImageUrl,
  businessImageUrls,
  isBusinessImageKind,
} from "../lib/business-images";

test("constantes des visuels de boutique", () => {
  assert.equal(MAX_BUSINESS_IMAGE_BYTES, 5 * 1024 * 1024);
  assert.deepEqual([...BUSINESS_IMAGE_KINDS], ["profile", "cover"]);
});

test("isBusinessImageKind : accepte profile/cover et rejette le reste", () => {
  assert.equal(isBusinessImageKind("profile"), true);
  assert.equal(isBusinessImageKind("cover"), true);
  assert.equal(isBusinessImageKind("avatar"), false);
  assert.equal(isBusinessImageKind("../profile"), false);
});

test("businessImageUrl : URL versionnée par la fin de la clé", () => {
  const url = businessImageUrl(
    "b1",
    "profile",
    "businesses/b1/profile/abc-123.jpeg",
  );
  assert.equal(url, "/api/businesses/b1/images/profile?v=abc123jpeg");
  assert.equal(
    businessImageUrl("b1", "cover", "x.jpeg"),
    "/api/businesses/b1/images/cover?v=xjpeg",
  );
});

test("businessImageUrls : renvoie null quand le visuel est absent", () => {
  assert.deepEqual(businessImageUrls({ id: "b1" }), {
    profileImageUrl: null,
    coverImageUrl: null,
  });
  const urls = businessImageUrls({
    id: "b1",
    profileImageKey: "businesses/b1/profile/aaaaaaaaaa-1.png",
    coverImageKey: "businesses/b1/cover/bbbbbbbbbb-2.jpeg",
  });
  assert.equal(urls.profileImageUrl?.includes("/images/profile?"), true);
  assert.equal(urls.coverImageUrl?.includes("/images/cover?"), true);
});

test("businessImageKeyForKind : sélectionne la clé correspondante", () => {
  const business = {
    profileImageKey: "profile-key",
    coverImageKey: "cover-key",
  };
  assert.equal(businessImageKeyForKind(business, "profile"), "profile-key");
  assert.equal(businessImageKeyForKind(business, "cover"), "cover-key");
  assert.equal(
    businessImageKeyForKind(
      { profileImageKey: null, coverImageKey: null },
      "cover",
    ),
    null,
  );
});
