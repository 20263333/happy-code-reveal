import { readFileSync } from "node:fs";
import PizZip from "pizzip";
import Docxtemplater from "docxtemplater";
import { test } from "node:test";
import assert from "node:assert/strict";
import { apartmentRoomsNumber, buildContractTags, buildReceiptTags, buildExpenseReceiptTags, parseBlockAndEntrance, contractTagsFromRecords, fillDocumentTags, type ContractTagSource } from "./template-tags";

const ctx: ContractTagSource = { contract_number: "42", contract_date: "28.11.2026", client_full_name: "Муштарии Санҷишӣ", client_birth_year: "1990", client_tin: "123456789", passport_series: "A 12345", passport_authority: "ШВКД", passport_issue_date: "01.01.2020", client_address: "Душанбе", client_phone: "+992900000001", apt_number: "12", floor_number: "0", rooms_number: "3", area: "80", total_price: 880000, usd_rate: 11, sale_price_per_m2: 11000 };
const tags = buildContractTags(ctx);
const expected = { contract_number: "42", contract_date: "28.11.2026", client_full_name: "Муштарии Санҷишӣ", client_birth_year: "1990", client_tin: "123456789", passport_series: "A 12345", passport_authority: "ШВКД", Issue_date: "01.01.2020", client_address: "Душанбе", client_phone: "+992900000001", apt_number: "12", floor_number: "0", rooms_number: "3", area: "80", price_per_sqm_tjs: "11 000,00", price_per_sqm_tjs_words: "Ёздаҳ ҳазор сомонӣ 00 дирам", price_per_sqm_usd: "1 000,00", price_per_sqm_usd_words: "Ҳазор доллар 00 сент", total_price: "880 000,00", total_price_words: "Ҳаштсаду ҳаштод ҳазор сомонӣ 00 дирам", price_usd: "80 000,00", price_usd_integer: "80 000", price_usd_words_us_dollars: "Ҳаштод ҳазор доллар 00 сент", price_usd_words_only: "Ҳаштод ҳазор", price_per_sqm_usd_integer: "1 000", price_per_sqm_usd_words_only: "Ҳазор" };
for (const [key, value] of Object.entries(expected)) test(`requested tag ${key} resolves its concrete document value`, () => assert.equal(tags[key], value));
test("receipt payment amount stays distinct from apartment total price", () => {
  const receipt = buildReceiptTags(tags, { receipt_number: "7", receipt_date: "28.11.2026", amount: 5000 });
  assert.equal(receipt.amount, "5 000,00"); assert.equal(receipt['total_price'], "880 000,00");
  assert.equal(receipt.amount_words, "Панҷ ҳазор сомонӣ 00 дирам");
});
test("amount_numeric resolves the right numeric amount for contracts, receipts, and expenses", () => {
  const contractAmount = buildContractTags(ctx);
  assert.equal(contractAmount.amount_numeric, "880 000,00");
  assert.equal(contractAmount.amount, "880 000,00");
  assert.equal(contractAmount.amount_numeric_integer, "880 000");

  const receiptAmount = buildReceiptTags(tags, { receipt_number: "7", receipt_date: "28.11.2026", amount: 5000 });
  assert.equal(receiptAmount.amount_numeric, "5 000,00");
  assert.equal(receiptAmount.amount, "5 000,00");

  const expenseAmount = buildExpenseReceiptTags({ amount: 1500 });
  assert.equal(expenseAmount.amount_numeric, "1 500,00");
  assert.equal(expenseAmount.amount, "1 500,00");
});

test("HTML double-brace tags are filled before legacy single-brace aliases", () => {
  assert.equal(fillDocumentTags("{{Issue_date}} {{rooms_number}} {client}", tags), "01.01.2020 3 {client}");
});
test("bundled legacy receipt still prints the payment, not the whole sale", () => {
  const receipt = buildReceiptTags(tags, { receipt_number: "7", receipt_date: "28.11.2026", amount: 5000 }, true);
  assert.equal(receipt['total_price'], "5 000,00");
  assert.equal(receipt.amount, "5 000,00");
});
test("editing today's area cannot change the stored sale area and price in document tags", () => {
  const output = contractTagsFromRecords({ full_price: 880000, area_snapshot: 80, sale_price_per_m2: 11000 }, {}, { area: 90, rooms: 3 }, 11);
  assert.equal(output['area'], "80"); assert.equal(output['price_per_sqm_tjs'], "11 000,00");
});

test("parses block letter and entrance number from various naming styles", () => {
  const p1 = parseBlockAndEntrance("Блоки А даромадгохи 2");
  assert.equal(p1.block, "А");
  assert.equal(p1.entrance_number, "2");
  assert.equal(p1.block_entrance, "А-2");

  const p2 = parseBlockAndEntrance("Блоки А даромадгохи 1");
  assert.equal(p2.block, "А");
  assert.equal(p2.entrance_number, "1");
  assert.equal(p2.block_entrance, "А-1");

  const p3 = parseBlockAndEntrance("Блок Б");
  assert.equal(p3.block, "Б");
  assert.equal(p3.entrance_number, "");
  assert.equal(p3.block_entrance, "Б");

  const p4 = parseBlockAndEntrance("А-1");
  assert.equal(p4.block, "А");
  assert.equal(p4.entrance_number, "1");
  assert.equal(p4.block_entrance, "А-1");

  const tagsWithBlock = buildContractTags({
    ...ctx,
    block: "А",
    entrance_number: "2",
  });
  assert.equal(tagsWithBlock.block, "А");
  assert.equal(tagsWithBlock.entrance_number, "2");
  assert.equal(tagsWithBlock.block_entrance, "А-2");
});

test("buildExpenseReceiptTags formats expense amounts and fields", () => {
  const expenseTags = buildExpenseReceiptTags({
    expense_number: "EXP-101",
    expense_date: "29.11.2026",
    amount: 1500,
    category: "Семент",
    description: "Хариди 30 халта семент",
    recipient: "Ширкати Семент",
    payment_method: "Бенақд",
    bank_name: "Алиф",
  });
  assert.equal(expenseTags.expense_number, "EXP-101");
  assert.equal(expenseTags.amount, "1 500,00");
  assert.equal(expenseTags.amount_words, "Ҳазору панҷсад сомонӣ 00 дирам");
  assert.equal(expenseTags.payment_method, "Бенақд");
  assert.equal(expenseTags.bank_name, "Алиф");
});

test("resolves client_birth_date and usd_rate in contract tags", () => {
  const customCtx = {
    ...ctx,
    client_birth_date: "15.04.1988",
    usd_rate: 9.30,
  };
  const t = buildContractTags(customCtx as any);
  assert.equal(t.client_birth_date, "15.04.1988");
  assert.equal(t.usd_rate, "9.3");
});


import { numberToTajikWordsOnly } from "@/lib/num-to-words";
import { formatCustomerFullName } from "@/lib/format-customer-name";

test("mandatory 7 number-to-words rules from user specification", () => {
  const tests: [number, string][] = [
    [100, "Сад"],
    [101, "Яксаду як"],
    [117, "Яксаду ҳабдаҳ"],
    [125, "Яксаду бисту панҷ"],
    [200, "Дусад"],
    [1100, "Ҳазору сад"],
    [56117, "Панҷоҳу шаш ҳазору яксаду ҳабдаҳ"],
  ];
  for (const [n, exp] of tests) {
    assert.equal(numberToTajikWordsOnly(n), exp);
  }
});

test("customer full name formatting to Title Case", () => {
  assert.equal(
    formatCustomerFullName("ШОЙМАРДОНЗОДА РАҲМАТУЛЛО АВАЗХОН"),
    "Шоймардонзода Раҳматулло Авазхон"
  );
  assert.equal(
    formatCustomerFullName("муштарии санҷишӣ"),
    "Муштарии Санҷишӣ"
  );
});


test("YUSUF BUNYODKOR rooms_number uses the selected apartment's stored room count as digits only", () => {
  for (const [rooms, expected] of [[1, "1"], [2, "2"], [4, "4"]] as const) {
    const output = contractTagsFromRecords(
      { full_price: 521885, area_snapshot: 50, sale_price_per_m2: 10437.7 },
      {},
      { apartment_number: "30", rooms, area: 50 },
      9.3,
    );
    assert.equal(output.rooms_number, expected);
    assert.equal(output.rooms, expected);
    assert.equal(output.rooms_count, expected);
    assert.equal(output.shumorai_hujraho, expected);
    assert.equal(fillDocumentTags("{{rooms_number}} ҳуҷра", output), `${expected} ҳуҷра`);
    assert.equal(fillDocumentTags("{{rooms}} ҳуҷра", output), `${expected} ҳуҷра`);
  }
  assert.equal(apartmentRoomsNumber({ rooms: null, rooms_number: 2 }), "2");
  assert.equal(apartmentRoomsNumber({ rooms: "2" }), "2");
  assert.equal(apartmentRoomsNumber({ rooms: "2 ҳуҷра" }), "2");
  // Fallbacks based on area when rooms in database is NULL
  assert.equal(apartmentRoomsNumber({ rooms: null, area: 50.48 }), "1");
  assert.equal(apartmentRoomsNumber({ rooms: null, area: 82.51 }), "2");
  assert.equal(apartmentRoomsNumber({ rooms: null, area: 110 }), "3");
  assert.equal(apartmentRoomsNumber({ rooms: null, area: 150 }), "4");
  assert.equal(apartmentRoomsNumber({ rooms: null, area: null }), "1");
});

test("YUSUF BUNYODKOR full-payment DOCX renders rooms_number as digits and keeps the existing word", () => {
  const tags = contractTagsFromRecords(
    { sale_number: "TEST-ROOMS", full_price: 521885, area_snapshot: 50, sale_price_per_m2: 10437.7, created_at: "2026-12-01" },
    { fullname: "Муштарии Санҷишӣ" },
    { apartment_number: "30", rooms: 2, area: 50 },
    9.3,
  );
  const zip = new PizZip(readFileSync("public/contract-templates/yusuf-100-clean.docx"));
  const doc = new Docxtemplater(zip, { delimiters: { start: "{{", end: "}}" }, paragraphLoop: true, linebreaks: true, nullGetter: () => "" });
  doc.render(tags);
  const xml = doc.getZip().file("word/document.xml")!.asText();
  const visibleText = xml.replace(/<[^>]+>/g, "").replace(/&amp;/g, "&").replace(/&lt;/g, "<").replace(/&gt;/g, ">");
  assert.equal(xml.includes("{{rooms_number}}"), false);
  assert.match(visibleText, /иборат аз 2 ҳуҷра/);
  assert.doesNotMatch(visibleText, /2 ҳуҷра ҳуҷра/);
});

test("YUSUF BUNYODKOR rooms_number never renders empty even if rooms in DB is null (e.g. apartment 30 with area 50.48m2)", () => {
  // Simulates apartment 30 from the database before rooms was populated
  const tagsApt30 = contractTagsFromRecords(
    { sale_number: "30", full_price: 521885, area_snapshot: 50.48, sale_price_per_m2: 10338.45, created_at: "2026-12-01" },
    { fullname: "Шоймардонзода Раҳматулло Авазхон" },
    { apartment_number: "30", rooms: null, area: 50.48 },
    9.3,
  );
  assert.equal(tagsApt30.rooms_number, "1");
  assert.equal(tagsApt30.rooms, "1");
  assert.equal(fillDocumentTags("№{{apt_number}} иборат аз {{rooms_number}} ҳуҷра ҳаҷми {{area}} м²", tagsApt30), "№30 иборат аз 1 ҳуҷра ҳаҷми 50.48 м²");

  // Also test 2-room apartment with null rooms
  const tagsApt2Rooms = contractTagsFromRecords(
    { sale_number: "31", full_price: 760000, area_snapshot: 82.51, created_at: "2026-12-01" },
    { fullname: "Муштарӣ" },
    { apartment_number: "31", rooms: null, area: 82.51 },
    9.3,
  );
  assert.equal(tagsApt2Rooms.rooms_number, "2");
  assert.equal(tagsApt2Rooms.rooms, "2");

  // Render on actual DOCX template
  const zip = new PizZip(readFileSync("public/contract-templates/yusuf-100-clean.docx"));
  const doc = new Docxtemplater(zip, { delimiters: { start: "{{" , end: "}}" }, paragraphLoop: true, linebreaks: true, nullGetter: () => "" });
  doc.render(tagsApt30);
  const xml = doc.getZip().file("word/document.xml")!.asText();
  const visibleText = xml.replace(/<[^>]+>/g, "").replace(/&amp;/g, "&").replace(/&lt;/g, "<").replace(/&gt;/g, ">");
  assert.match(visibleText, /иборат аз 1 ҳуҷра/);
  assert.doesNotMatch(visibleText, /иборат аз \s+ҳуҷра/);
});
