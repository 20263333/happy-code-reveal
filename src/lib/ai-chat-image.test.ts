import { test } from "node:test";
import assert from "node:assert/strict";
import {
  chatSendSchema,
  chatImageSchema,
  encodeChatContent,
  decodeChatContent,
  imageChatMessage,
  CHAT_IMAGE_BYTES,
} from "./ai-chat-image";
const photo = {
  name: "problem.png",
  url:
    "data:image/png;base64," +
    Buffer.from([137, 80, 78, 71, 13, 10, 26, 10, ...new Array(100).fill(0)]).toString("base64"),
};
test("a photo-only request is accepted while an empty request is not", () => {
  assert.equal(chatSendSchema.parse({ text: "", images: [photo] }).images.length, 1);
  assert.throws(() => chatSendSchema.parse({ text: "  " }));
});
test("one photo survives private history encoding and legacy text stays unchanged", () => {
  assert.deepEqual(decodeChatContent(encodeChatContent("Ислоҳ кун", [photo])), {
    text: "Ислоҳ кун",
    images: [photo],
  });
  assert.deepEqual(decodeChatContent("Салом"), { text: "Салом", images: [] });
});
test("the model receives real image content rather than only a filename", () => {
  const msg = imageChatMessage(encodeChatContent("Мушкил чист?", [photo]));
  assert.deepEqual(msg.content, [
    { type: "text", text: "Мушкил чист?" },
    { type: "image_url", image_url: { url: photo.url, detail: "high" } },
  ]);
  assert.equal(
    imageChatMessage(encodeChatContent("Мушкил чист?", [photo]), false).content,
    "Мушкил чист?",
  );
});
test("multiple photos, external URLs, spoofed files and oversized payloads are refused", () => {
  assert.throws(() => chatSendSchema.parse({ text: "", images: [photo, photo] }));
  assert.throws(() => chatImageSchema.parse({ ...photo, url: "https://example.com/private.png" }));
  assert.throws(() =>
    chatImageSchema.parse({
      ...photo,
      url: "data:image/png;base64," + Buffer.from("not a photo".repeat(20)).toString("base64"),
    }),
  );
  assert.throws(() =>
    chatImageSchema.parse({
      ...photo,
      url: "data:image/png;base64," + Buffer.alloc(CHAT_IMAGE_BYTES + 1).toString("base64"),
    }),
  );
});
