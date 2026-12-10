import { test } from "node:test";
import assert from "node:assert/strict";
import { checkedPhoto, MAX_PHOTO_BYTES } from "./image-bytes";

const b64 = (head: number[], size = 200) => Buffer.from(Uint8Array.from([...head, ...new Array(Math.max(0, size - head.length)).fill(1)])).toString("base64");

test("a stored photo's type is read from its bytes, not from the caller's label", () => {
  assert.equal(checkedPhoto(`data:image/png;base64,${b64([0xff, 0xd8, 0xff, 0xe0])}`).mime, "image/jpeg");
  assert.equal(checkedPhoto(b64([0x89, 0x50, 0x4e, 0x47])).ext, "png");
});

test("bytes that are not a photo are refused", () => {
  assert.throws(() => checkedPhoto(`data:image/jpeg;base64,${b64([0x3c, 0x73, 0x63, 0x72])}`));
});

test("a photo over the size limit is refused", () => {
  assert.throws(() => checkedPhoto(b64([0xff, 0xd8, 0xff], MAX_PHOTO_BYTES + 10)));
});
