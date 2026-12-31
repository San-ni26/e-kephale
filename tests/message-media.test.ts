import assert from "node:assert/strict";
import { test } from "node:test";

import {
  audioExtensionForMimeType,
  detectMessageMedia,
  normalizeMediaMimeType,
} from "../lib/message-media";

const JPEG = Buffer.from([0xff, 0xd8, 0xff, 0xe0, 0x00, 0x10]);
const PNG = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0x00]);
const WEBP = Buffer.concat([
  Buffer.from("RIFF"),
  Buffer.from([0x24, 0x00, 0x00, 0x00]),
  Buffer.from("WEBP"),
]);
const MP4 = Buffer.concat([
  Buffer.from([0x00, 0x00, 0x00, 0x18]),
  Buffer.from("ftypisom"),
  Buffer.from([0x00, 0x00, 0x02, 0x00]),
]);
const WEBM = Buffer.from([0x1a, 0x45, 0xdf, 0xa3, 0x01, 0x02, 0x03]);
const OGG = Buffer.concat([Buffer.from("OggS"), Buffer.from([0x00, 0x02])]);
const WAV = Buffer.concat([
  Buffer.from("RIFF"),
  Buffer.from([0x24, 0x00, 0x00, 0x00]),
  Buffer.from("WAVEfmt "),
]);
const MP3_ID3 = Buffer.concat([Buffer.from("ID3"), Buffer.from([0x04, 0x00])]);
const MP3_SYNC = Buffer.from([0xff, 0xfb, 0x90, 0x00]);

test("normalizeMediaMimeType : retire les paramètres de codec", () => {
  assert.equal(normalizeMediaMimeType("audio/webm;codecs=opus"), "audio/webm");
  assert.equal(normalizeMediaMimeType("  VIDEO/MP4 "), "video/mp4");
});

test("detectMessageMedia : photos JPEG, PNG et WebP", () => {
  assert.equal(detectMessageMedia(JPEG, "image/jpeg")?.kind, "IMAGE");
  assert.equal(detectMessageMedia(PNG, "image/png")?.extension, "png");
  assert.equal(detectMessageMedia(WEBP, "image/webp")?.mimeType, "image/webp");
});

test("detectMessageMedia : vidéos MP4, MOV et WebM", () => {
  assert.equal(detectMessageMedia(MP4, "video/mp4")?.kind, "VIDEO");
  assert.equal(detectMessageMedia(MP4, "video/quicktime")?.extension, "mov");
  assert.equal(detectMessageMedia(WEBM, "video/webm")?.extension, "webm");
});

test("detectMessageMedia : notes vocales WebM, OGG, MP4, WAV et MP3", () => {
  assert.equal(
    detectMessageMedia(WEBM, "audio/webm;codecs=opus")?.kind,
    "AUDIO",
  );
  assert.equal(detectMessageMedia(OGG, "audio/ogg")?.extension, "ogg");
  assert.equal(detectMessageMedia(MP4, "audio/mp4")?.extension, "m4a");
  assert.equal(detectMessageMedia(WAV, "audio/wav")?.extension, "wav");
  assert.equal(detectMessageMedia(MP3_ID3, "audio/mpeg")?.extension, "mp3");
  assert.equal(detectMessageMedia(MP3_SYNC, "audio/mpeg")?.extension, "mp3");
});

test("detectMessageMedia : rejette faux fichiers, types inconnus et vides", () => {
  assert.equal(detectMessageMedia(Buffer.from("bonjour"), "image/jpeg"), null);
  assert.equal(detectMessageMedia(PNG, "image/jpeg"), null);
  assert.equal(detectMessageMedia(JPEG, "application/pdf"), null);
  assert.equal(detectMessageMedia(Buffer.alloc(0), "image/png"), null);
  assert.equal(detectMessageMedia(JPEG, "video/mp4"), null);
});

test("audioExtensionForMimeType : extension cohérente", () => {
  assert.equal(audioExtensionForMimeType("audio/webm;codecs=opus"), "webm");
  assert.equal(audioExtensionForMimeType("audio/mp4"), "m4a");
  assert.equal(audioExtensionForMimeType("inconnu"), "webm");
});
