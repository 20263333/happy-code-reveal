import { readFileSync } from "node:fs";
import PizZip from "pizzip";
import { test } from "node:test";
import assert from "node:assert/strict";
import { checkTemplateDocx } from "./template-check";
import { TEMPLATE_KINDS, TEMPLATE_SLOTS } from "../contract-template-kinds";

function withText(text: string): Uint8Array {
  const zip = new PizZip(readFileSync("public/contract-templates/receipt.docx"));
  const xml = zip.files["word/document.xml"]!.asText();
  zip.file("word/document.xml", xml.replace(/<w:t(?: [^>]*)?>[^<]*<\/w:t>/, `<w:t xml:space="preserve">${text}</w:t>`));
  return zip.generate({ type: "uint8array" });
}

for (const kind of TEMPLATE_KINDS) {
  test(`built-in ${kind} template opens in the editor and can be saved`, () => {
    assert.deepEqual(checkTemplateDocx(readFileSync(`public${TEMPLATE_SLOTS[kind].sample}`)), { ok: true });
  });
}

test("a template with complete tags may be saved", () => {
  assert.deepEqual(checkTemplateDocx(withText("Мизоҷ: {{client_full_name}}")), { ok: true });
});

test("a template with a tag left open is refused, so contracts keep filling", () => {
  const result = checkTemplateDocx(withText("Мизоҷ: {{client_full_name"));
  assert.equal(result.ok, false);
});

test("a file that is not a Word document is refused", () => {
  assert.equal(checkTemplateDocx(new TextEncoder().encode("not a docx")).ok, false);
});
