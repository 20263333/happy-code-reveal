import { formatCustomerFullName } from "@/lib/format-customer-name";
import { amountToTajikWords, numberToTajikWordsOnly } from "@/lib/num-to-words";

export const CONTRACT_TAGS = [
  ["contract_number", "Рақами шартнома"],
  ["contract_date", "Санаи бастани шартнома"],
  ["client_full_name", "Ному насаби пурраи муштарӣ"],
  ["client_birth_year", "Соли таваллуди муштарӣ"],
  ["client_birth_date", "Санаи пурраи таваллуди муштарӣ (рр.мм.сссс)"],
  ["usd_rate", "Қурби доллар дар шартнома (сомонӣ)"],
  ["client_tin", "РМА-и муштарӣ"],
  ["passport_series", "Силсила ва рақами шиноснома"],
  ["passport_authority", "Мақомоте, ки шиноснома додааст"],
  ["Issue_date", "Санаи дода шудани шиноснома"],
  ["client_address", "Суроғаи истиқомати муштарӣ"],
  ["client_phone", "Рақами телефони муштарӣ"],
  ["apt_number", "Рақами хона (квартира)"],
  ["floor_number", "Ошёнаи ҷойгиршавии хона"],
  ["rooms_number", "Шумораи ҳуҷраҳои хона"],
  ["area", "Масоҳати умумии хона (м²)"],
  ["price_per_sqm_tjs", "Нархи 1 м² бо сомонӣ (рақам)"],
  ["price_per_sqm_tjs_words", "Нархи 1 м² бо сомонӣ (бо ҳарф)"],
  ["price_per_sqm_usd", "Нархи 1 м² бо доллар (рақам)"],
  ["price_per_sqm_usd_words", "Нархи 1 м² бо доллар (бо ҳарф)"],
  ["price_per_sqm_usd_integer", "Нархи 1 м² бо доллар бе тин/сент (адади бутун, масалан 1 000)"],
  ["price_per_sqm_usd_words_only", "Нархи 1 м² бо доллар танҳо бо ҳарф (бе калимаи «доллар»)"],
  ["total_price", "Арзиши умумии хона бо сомонӣ (рақам)"],
  ["total_price_words", "Арзиши умумии хона бо сомонӣ (бо ҳарф)"],
  ["price_usd", "Арзиши умумии хона бо доллар (рақам)"],
  ["price_usd_integer", "Арзиши умумии хона бо доллар бе тин/сент (адади бутун, масалан 80 000)"],
  ["price_usd_words_us_dollars", "Арзиши умумии хона бо доллар (бо ҳарф)"],
  ["price_usd_words_only", "Арзиши умумии хона бо доллар танҳо бо ҳарф (бе калимаи «доллар»)"],
  ["block", "Блоки хона — А, Б, В ва ғайра"],
  ["entrance_number", "Рақами даромадгоҳ — 1, 2, 3 ва ғайра"],
  ["block_entrance", "Блок ва даромадгоҳ якҷоя — масалан, А-1 ё Б-2"],
  ["amount_numeric", "Маблағи умумии шартнома бо рақам (сомонӣ, масалан 880 000,00)"],
  ["amount", "Маблағи умумии шартнома бо рақам (синоним)"],
] as const;

export const BLOCK_TAGS = [
  ["block", "Блоки хона — А, Б, В ва ғайра"],
  ["entrance_number", "Рақами даромадгоҳ — 1, 2, 3 ва ғайра"],
  ["block_entrance", "Блок ва даромадгоҳ якҷоя — масалан, А-1 ё Б-2"],
  ["project_name", "Номи лоиҳа / маҷмаа (ЖК)"],
  ["block_name", "Номи пурраи блок"],
] as const;

export const RECEIPT_TAGS = [
  ["receipt_number", "Рақами чек"],
  ["receipt_date", "Санаи пардохт"],
  ["amount", "Маблағи ҳамин пардохт"],
  ["amount_numeric", "Маблағи ҳамин пардохт бо рақам (масалан, 5 000,00)"],
  ["amount_words", "Маблағи ҳамин пардохт бо ҳарф"],
  ["advance_payment_price_words", "Маблағи ҳамин пардохт бо ҳарф (синоним)"],
  ["payment_method", "Тарзи пардохт (нақд / бенақд)"],
  ["bank_name", "Номи бонк"],
  ["block", "Блоки хона — А, Б, В ва ғ."],
  ["entrance_number", "Рақами даромадгоҳ — 1, 2, 3 ва ғ."],
  ["block_entrance", "Блок ва даромадгоҳ якҷоя — А-1, Б-2"],
  ["contract_number", "Рақами шартнома"],
  ["client_full_name", "Ному насаби муштарӣ"],
  ["apt_number", "Рақами квартира"],
] as const;

export const EXPENSE_RECEIPT_TAGS = [
  ["expense_number", "Рақами чеки хароҷот"],
  ["expense_date", "Санаи хароҷот"],
  ["project_name", "Номи лоиҳа"],
  ["category", "Категорияи хароҷот"],
  ["description", "Тавсифи хароҷот"],
  ["recipient", "Қабулкунанда / Сарчашма"],
  ["payment_method", "Тарзи пардохт (нақд / бенақд)"],
  ["bank_name", "Номи бонк"],
  ["amount", "Маблағи хароҷот"],
  ["amount_numeric", "Маблағи хароҷот бо рақам (масалан, 1 500,00)"],
  ["amount_words", "Маблағи хароҷот бо ҳарф"],
  ["company_name", "Номи ширкат"],
  ["company_director", "Роҳбари ширкат"],
  ["company_tin", "РМА-и ширкат"],
] as const;

const fmt = (value: number) => new Intl.NumberFormat("ru-RU", { minimumFractionDigits: 2, maximumFractionDigits: 2 }).format(value);
const fmtInt = (value: number) => new Intl.NumberFormat("ru-RU", { maximumFractionDigits: 0 }).format(Math.round(value));

/**
 * Parses block letter and entrance number from various naming patterns:
 * "Блоки А даромадгохи 2" -> { block: "А", entrance_number: "2", block_entrance: "А-2" }
 * "Блок Б" -> { block: "Б", entrance_number: "", block_entrance: "Б" }
 * "А-1" -> { block: "А", entrance_number: "1", block_entrance: "А-1" }
 */
export function parseBlockAndEntrance(name: string): { block: string; entrance_number: string; block_entrance: string } {
  const str = (name || "").trim();
  if (!str) return { block: "", entrance_number: "", block_entrance: "" };

  const shortPattern = str.match(/^([А-ЯA-Z0-9]+)[\s\-_/]+(\d+)$/i);
  if (shortPattern) {
    const block = shortPattern[1].trim();
    const entrance = shortPattern[2].trim();
    return { block, entrance_number: entrance, block_entrance: `${block}-${entrance}` };
  }

  let entrance = "";
  const entranceMatch = str.match(/(?:даромадго[хҳ]и?|подъезд[а-я]*|под|д|п)[\s.:#-]*(\d+)/i)
    || str.match(/[-,/]\s*(\d+)\s*$/);
  if (entranceMatch) {
    entrance = entranceMatch[1].trim();
  }

  let block = "";
  const blockWordMatch = str.match(/(?:блок[а-я]*|корпус[а-я]*)[\s.:#-]*([А-ЯA-Z0-9]+)/i);
  if (blockWordMatch) {
    block = blockWordMatch[1].trim();
  } else {
    const tokenMatch = str.match(/(?:^|\s)([А-ЯA-Z0-9])(?:\s|$|[-_,])/i);
    if (tokenMatch) {
      block = tokenMatch[1].trim();
    } else {
      block = str.replace(/(?:даромадго[хҳ]и?|подъезд[а-я]*)[\s.:#-]*\d+/gi, "").trim();
    }
  }

  let blockEntrance = "";
  if (block && entrance) {
    blockEntrance = `${block}-${entrance}`;
  } else if (block) {
    blockEntrance = block;
  } else if (entrance) {
    blockEntrance = `Д-${entrance}`;
  } else {
    blockEntrance = str;
  }

  return { block, entrance_number: entrance, block_entrance: blockEntrance };
}

export type ContractTagSource = {
  contract_number: string;
  contract_date: string;
  client_full_name: string;
  client_birth_year: string;
  client_birth_date?: string;
  client_tin: string;
  passport_series: string;
  passport_authority: string;
  passport_issue_date: string;
  client_address: string;
  client_phone: string;
  apt_number: string;
  floor_number: string;
  rooms_number: string;
  area: string;
  total_price: number;
  usd_rate: number;
  sale_price_per_m2: number;
  block?: string;
  entrance_number?: string;
  block_entrance?: string;
  project_name?: string;
  block_name?: string;
};

/** Return only the stored apartment room count as a numeric string for Word placeholders. */
export function apartmentRoomsNumber(
  apartment: Record<string, unknown> | null | undefined,
  fallbackArea?: number | string | null
): string {
  const value = apartment?.rooms ?? apartment?.rooms_number ?? apartment?.rooms_count;
  if (value != null && String(value).trim() !== "") {
    const parsed = typeof value === "number" ? value : Number(String(value).trim());
    if (Number.isInteger(parsed) && parsed > 0) return String(parsed);
    const match = String(value).match(/\d+/);
    if (match) {
      const num = parseInt(match[0], 10);
      if (num > 0) return String(num);
    }
  }

  // Fallback: агар дар сабти хона сутуни rooms холӣ (NULL) бошад,
  // аз рӯи масоҳати воқеии хона (area) муайян карда мешавад.
  const rawArea = fallbackArea ?? apartment?.area;
  if (rawArea != null && String(rawArea).trim() !== "") {
    const numArea = typeof rawArea === "number" ? rawArea : parseFloat(String(rawArea).replace(",", "."));
    if (!Number.isNaN(numArea) && numArea > 0) {
      if (numArea >= 140) return "4";
      if (numArea >= 105) return "3";
      if (numArea >= 75) return "2";
      return "1";
    }
  }

  return "1";
}

/** The sale snapshot, not today's edited apartment area, determines prices in issued documents. */
export function buildContractTags(ctx: ContractTagSource): Record<string, string> {
  const roomsNum = apartmentRoomsNumber({ rooms: ctx.rooms_number }, ctx.area);
  const price = ctx.sale_price_per_m2;
  const usdPrice = ctx.usd_rate > 0 ? price / ctx.usd_rate : 0;
  const usdTotal = ctx.usd_rate > 0 ? ctx.total_price / ctx.usd_rate : 0;

  const parsed = parseBlockAndEntrance(ctx.block_name || ctx.block || "");
  const block = ctx.block || parsed.block;
  const entrance = ctx.entrance_number || parsed.entrance_number;
  const blockEntrance = ctx.block_entrance || (block && entrance ? `${block}-${entrance}` : (block || entrance || parsed.block_entrance));
  const rawNum = String(ctx.contract_number || "").trim() || (ctx.apt_number ? String(ctx.apt_number) : "1");

  return {
    contract_number: rawNum,
    sale_number: rawNum,
    contract_no: rawNum,
    contract_num: rawNum,
    shartnoma_number: rawNum,
    shartnoma_no: rawNum,
    number: rawNum,
    contract_date: ctx.contract_date,
    client_full_name: formatCustomerFullName(ctx.client_full_name),
    customer_full_name: formatCustomerFullName(ctx.client_full_name),
    client_name: formatCustomerFullName(ctx.client_full_name),
    customer_name: formatCustomerFullName(ctx.client_full_name),
    client_birth_year: ctx.client_birth_year,
    client_birth_date: (ctx as any).client_birth_date || ctx.client_birth_year || "",
    usd_rate: String(ctx.usd_rate || ""),
    client_tin: ctx.client_tin,
    passport_series: ctx.passport_series,
    passport_authority: ctx.passport_authority,
    Issue_date: ctx.passport_issue_date,
    issue_date: ctx.passport_issue_date,
    passport_issue_date: ctx.passport_issue_date,
    client_address: ctx.client_address,
    client_phone: ctx.client_phone,
    apt_number: ctx.apt_number,
    floor_number: ctx.floor_number,
    rooms_number: roomsNum,
    rooms: roomsNum,
    rooms_count: roomsNum,
    room_count: roomsNum,
    room_number: roomsNum,
    shumorai_hujraho: roomsNum,
    hujraho: roomsNum,
    hujra: roomsNum,
    area: ctx.area,
    price_per_sqm_tjs: fmt(price),
    price_per_sqm_tjs_words: amountToTajikWords(price),
    price_per_sqm_usd: fmt(usdPrice),
    price_per_sqm_usd_words: amountToTajikWords(usdPrice, "usd"),
    price_per_sqm_usd_integer: fmtInt(usdPrice),
    price_per_sqm_usd_int: fmtInt(usdPrice),
    price_per_sqm_usd_words_only: numberToTajikWordsOnly(usdPrice),
    total_price: fmt(ctx.total_price),
    total_price_words: amountToTajikWords(ctx.total_price),
    amount: fmt(ctx.total_price),
    amount_numeric: fmt(ctx.total_price),
    amount_numeric_integer: fmtInt(ctx.total_price),
    amount_numeric_int: fmtInt(ctx.total_price),
    amount_int: fmtInt(ctx.total_price),
    price_usd: fmt(usdTotal),
    price_usd_integer: fmtInt(usdTotal),
    price_usd_int: fmtInt(usdTotal),
    price_usd_words: amountToTajikWords(usdTotal, "usd"),
    price_usd_words_us_dollars: amountToTajikWords(usdTotal, "usd"),
    price_usd_words_only: numberToTajikWordsOnly(usdTotal),
    block: block,
    entrance_number: entrance,
    block_entrance: blockEntrance,
    project_name: ctx.project_name || "",
    block_name: ctx.block_name || "",
  };
}

export function buildReceiptTags(
  contract: Record<string, string>,
  data: { receipt_number: string; receipt_date: string; amount: number; payment_method?: string; bank_name?: string },
  legacyTemplate = false
): Record<string, string> & { amount: string; amount_words: string; receipt_number: string; receipt_date: string; advance_payment_price_words: string } {
  const amountFormatted = fmt(data.amount);
  const amountWords = amountToTajikWords(data.amount);
  return {
    ...contract,
    receipt_number: data.receipt_number,
    receipt_date: data.receipt_date,
    amount: amountFormatted,
    amount_numeric: amountFormatted,
    amount_numeric_integer: fmtInt(data.amount),
    amount_numeric_int: fmtInt(data.amount),
    amount_int: fmtInt(data.amount),
    amount_words: amountWords,
    advance_payment_price_words: amountWords,
    payment_method: data.payment_method || "",
    bank_name: data.bank_name || "",
    ...(legacyTemplate ? { total_price: amountFormatted } : {}),
  };
}

export function buildExpenseReceiptTags(data: {
  expense_number?: string;
  expense_date?: string;
  project_name?: string;
  category?: string;
  description?: string;
  amount: number;
  recipient?: string;
  payment_method?: string;
  bank_name?: string;
  company_name?: string;
  company_director?: string;
  company_tin?: string;
}): Record<string, string> {
  const amt = fmt(data.amount);
  const amtWords = amountToTajikWords(data.amount);
  return {
    expense_number: data.expense_number || "",
    expense_date: data.expense_date || "",
    project_name: data.project_name || "",
    category: data.category || "",
    description: data.description || "",
    amount: amt,
    amount_numeric: amt,
    amount_numeric_integer: fmtInt(data.amount),
    amount_numeric_int: fmtInt(data.amount),
    amount_int: fmtInt(data.amount),
    amount_words: amtWords,
    recipient: data.recipient || "",
    paid_to: data.recipient || "",
    payment_method: data.payment_method || "",
    bank_name: data.bank_name || "",
    payment_bank: data.bank_name || "",
    company_name: data.company_name || "",
    company_director: data.company_director || "",
    company_tin: data.company_tin || "",
  };
}

/** Replaces double-brace tags before legacy single-brace placeholders are processed. */
export function fillDocumentTags(text: string, tags: Record<string, string>): string {
  return text.replace(/\{\{\s*([A-Za-z_][A-Za-z0-9_]*)\s*\}\}/g, (match, key: string) => tags[key] ?? match);
}

export function contractTagsFromRecords(sale: Record<string, any>, customer: Record<string, any>, apartment: Record<string, any>, usdRate: number) {
  const date = (value: unknown) => value ? new Date(String(value)).toLocaleDateString("ru-RU") : "";
  const area = Number(sale['area_snapshot'] ?? apartment['area'] ?? 0);
  const total = Number(sale['full_price'] ?? 0);
  const rawBlockName = String(apartment['block_name'] ?? apartment['project']?.name ?? sale['project']?.name ?? "");
  const parsed = parseBlockAndEntrance(rawBlockName);

  return buildContractTags({
    contract_number: String(sale['sale_number'] ?? "").trim() || String(apartment['apartment_number'] ?? "1"),
    contract_date: date(sale['created_at']),
    client_full_name: formatCustomerFullName(String(customer['fullname'] ?? "")),
    client_birth_year: customer['birth_date'] ? String(new Date(customer['birth_date']).getFullYear()) : "",
    client_birth_date: date(customer['birth_date']) || (customer['birth_date'] ? String(new Date(customer['birth_date']).getFullYear()) : ""),
    client_tin: String(customer['inn'] ?? ""),
    passport_series: [customer['passport_series'], customer['passport_number']].filter(Boolean).join(" "),
    passport_authority: String(customer['passport_issued_by'] ?? ""),
    passport_issue_date: date(customer['passport_issued_date']),
    client_address: String(customer['address'] ?? ""),
    client_phone: String(customer['phone'] ?? ""),
    apt_number: String(apartment['apartment_number'] ?? ""),
    floor_number: String(apartment['floor']?.floor_number ?? apartment['floor_number'] ?? ""),
    rooms_number: apartmentRoomsNumber(apartment, area),
    area: String(area),
    total_price: total,
    usd_rate: usdRate,
    sale_price_per_m2: Number(sale['sale_price_per_m2'] ?? (area > 0 ? total / area : 0)),
    block: parsed.block,
    entrance_number: parsed.entrance_number,
    block_entrance: parsed.block_entrance,
    block_name: rawBlockName,
  });
}
