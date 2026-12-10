import { formatCustomerFullName } from "@/lib/format-customer-name";
import { providerFailure, AiServiceError } from "./ai-service-errors.server";

export type PassportOcrInput = {
  front: string;
  back?: string | null;
};

export type PassportOcrResult = {
  first_name: string | null;
  last_name: string | null;
  middle_name: string | null;
  fullname: string | null;
  birth_date: string | null;
  gender: string | null;
  nationality: string | null;
  passport_series: string | null;
  passport_number: string | null;
  personal_id: string | null;
  passport_issued_by: string | null;
  passport_issued_date: string | null;
  passport_expiry_date: string | null;
  issuing_authority: string | null;
  address: string | null;
  inn: string | null;
  raw?: string;
  raw_ocr_text?: string;
  raw_ocr_response?: string;
  debug?: PassportOcrDebug;
};

type PassportOcrDebug = {
  provider: string;
  model: string;
  stage: "configuration" | "upload" | "vision_ocr" | "text_extraction" | "image_extraction" | "parsing" | "completed";
  reason?: string;
  status?: number;
  log_id?: string | null;
  run_id?: string | null;
  raw_response?: string;
  raw_text?: string;
  image_mime_types?: string[];
};

function asDataUrl(s: string): string {
  return s.startsWith("data:") ? s : `data:image/jpeg;base64,${s}`;
}

const RETRYABLE_STATUSES = new Set([500, 502, 503, 504]);
const OCR_ERROR_MESSAGE = "Passport could not be recognized. Please take a clearer photo.";
// Gemini reads ID documents reliably and does not refuse personal documents,
// so it is the primary OCR model; the OpenAI model stays as a second opinion.
const FLASH_MODEL = "google/gemini-3.8-flash";
const PRO_MODEL = "google/gemini-3.8-flash";
const FALLBACK_MODEL = "google/gemini-3.8-flash";

// Моделҳои муосири Google Gemini барои OCR (2026)
// gemini-3.8-flash ва gemini-3.5-flash моделҳои расмии Google буда, дар 1-2 сония бо сифати баланд хониш мекунанд
const GEMINI_CANDIDATE_MODELS = [
  "gemini-3.8-flash",
  "gemini-3.5-flash",
  "gemini-3.6-flash",
  "gemini-3.1-flash-lite",
  "gemini-3.0-flash",
  "gemini-2.5-flash",
];

let rememberedWorkingModel: string | null = null;
const INVALID_MODELS = new Set<string>([
  "gemini-1.5-flash",
  "gemini-1.5-pro",
  "gemini-1.5-flash-latest",
  "gemini-2.0-flash",
  "gemini-2.0-flash-lite",
  "gemini-2.0-flash-thinking-exp",
]);

function getGeminiCandidateModels(): string[] {
  const custom = process.env.GEMINI_OCR_MODEL?.trim();
  const list: string[] = [];
  if (custom && !INVALID_MODELS.has(custom)) {
    list.push(custom);
  }
  if (rememberedWorkingModel && !INVALID_MODELS.has(rememberedWorkingModel) && !list.includes(rememberedWorkingModel)) {
    list.push(rememberedWorkingModel);
  }
  for (const m of GEMINI_CANDIDATE_MODELS) {
    if (!INVALID_MODELS.has(m) && !list.includes(m)) list.push(m);
  }
  return list.length > 0 ? list : ["gemini-3.8-flash"];
}

type OcrProvider = {
  name: string;
  url: string;
  headers: Record<string, string>;
  flash: string;
  pro: string;
  fallback: string;
  candidateModels?: string[];
};

export function resolveOcrProvider(): OcrProvider | null {
  const forced = process.env.AI_PROVIDER?.trim().toLowerCase();
  const geminiKey = process.env.GEMINI_API_KEY?.trim() || process.env.GOOGLE_API_KEY?.trim();
  const openaiKey = process.env.OPENAI_API_KEY?.trim();
  const lovableKey = process.env.LOVABLE_API_KEY?.trim() || process.env.LOVABLE_AI_GATEWAY_KEY?.trim();

  // 1. Агар калиди Gemini бошад ва OpenAI маҷбур нашуда бошад
  if (geminiKey && (forced === "gemini" || forced === "google" || (forced !== "openai" && (!openaiKey || forced === "gemini")))) {
    const candidates = getGeminiCandidateModels();
    const primary = candidates[0];
    const fallback = candidates[1] || candidates[0];
    return {
      name: "Google Gemini",
      url: "https://generativelanguage.googleapis.com/v1beta/openai/chat/completions",
      headers: { Authorization: `Bearer ${geminiKey}` },
      flash: primary,
      pro: primary,
      fallback,
      candidateModels: candidates,
    };
  }

  // 2. OpenAI
  if (openaiKey && (!forced || forced === "openai")) {
    return {
      name: "OpenAI",
      url: "https://api.openai.com/v1/chat/completions",
      headers: { Authorization: `Bearer ${openaiKey}` },
      flash: process.env.OPENAI_OCR_MODEL?.trim() || "gpt-4o-mini",
      pro: process.env.OPENAI_OCR_MODEL_PRO?.trim() || "gpt-4o",
      fallback: process.env.OPENAI_OCR_MODEL_PRO?.trim() || "gpt-4o",
    };
  }

  // 3. Fallback Gemini
  if (geminiKey && forced !== "openai") {
    const candidates = getGeminiCandidateModels();
    const primary = candidates[0];
    const fallback = candidates[1] || candidates[0];
    return {
      name: "Google Gemini",
      url: "https://generativelanguage.googleapis.com/v1beta/openai/chat/completions",
      headers: { Authorization: `Bearer ${geminiKey}` },
      flash: primary,
      pro: primary,
      fallback,
      candidateModels: candidates,
    };
  }

  // 4. Lovable AI Gateway
  if (lovableKey && (!forced || forced === "lovable")) {
    return {
      name: "Lovable AI Gateway",
      url: "https://ai.gateway.lovable.dev/v1/chat/completions",
      headers: {
        Authorization: `Bearer ${lovableKey}`,
        "Lovable-API-Key": lovableKey,
      },
      flash: FLASH_MODEL,
      pro: PRO_MODEL,
      fallback: FALLBACK_MODEL,
    };
  }

  // 4. Fallback Gemini
  if (geminiKey) {
    const candidates = getGeminiCandidateModels();
    const primary = candidates[0];
    const fallback = candidates[1] || candidates[0];
    return {
      name: "Google Gemini",
      url: "https://generativelanguage.googleapis.com/v1beta/openai/chat/completions",
      headers: { Authorization: `Bearer ${geminiKey}` },
      flash: primary,
      pro: primary,
      fallback,
      candidateModels: candidates,
    };
  }
  // Варианти сеюм: проксии AI дар хостинги Lovable (барои VPS бе калид).
  const proxy = resolveAiProxy();
  if (proxy) {
    return {
      name: "Lovable AI Proxy",
      url: proxy.url,
      headers: { "X-AI-Proxy-Secret": proxy.secret },
      flash: FLASH_MODEL,
      pro: PRO_MODEL,
      fallback: FALLBACK_MODEL,
    };
  }
  return null;
}

/** Проксии AI барои серверҳои беруна (VPS), ки калиди Lovable надоранд. */
export function resolveAiProxy(): { url: string; secret: string } | null {
  const url = process.env.AI_PROXY_URL?.trim();
  const secret = process.env.AI_PROXY_SECRET?.trim();
  if (!url || !secret) return null;
  return { url, secret };
}

export function assertPassportOcrConfigured() {
  if (!resolveOcrProvider()) {
    throw toDebugError({
      provider: "Lovable AI Gateway",
      model: FLASH_MODEL,
      stage: "configuration",
      reason: "No OCR provider configured. Separately hosted servers do not receive Cloud secrets automatically.",
    }, "Сканери паспорт танзим нашудааст. Калиди OpenAI-ро дар танзимоти махфии сервер сабт кунед.");
  }
}

const SUPPORTED_IMAGE_MIME_TYPES = new Set(["image/jpeg", "image/png", "image/webp", "image/gif"]);

/** Қоидаҳои махсуси майдонҳо — рақами паспорт, ИНН/РМА ва «Кӣ додаст». */
const FIELD_RULES_TJ =
  "ҚОИДАҲОИ МАЙДОНҲО ДАР ШИНОСНОМАИ ТОҶИКИСТОН: " +
  "0) Шиносномаи шаҳрванди Ҷумҳурии Тоҷикистон (Identity Card) ва Паспорти хориҷӣ (Паспорт). Маълумотҳоро дар кириллӣ гир. " +
  "НОМ / Name = first_name (масалан РАҲМАТУЛЛО); НАСАБ / Surname = last_name (масалан ШОЙМАРДОНЗОДА); НОМИ ПАДАР / Father's name = middle_name (масалан АВАЗХОН). " +
  "fullname бояд маҳз last_name + ' ' + first_name + ' ' + middle_name бошад. Ҳарфҳои тоҷикиро дуруст хон (Ҳ, Ҷ, Ӣ, Ӯ, Ғ, Қ). " +
  "1) passport_series ва passport_number: дар корти шиносномаи тоҷикӣ 'Рақами шиноснома / Document No.' чун 'A03274451' чоп мешавад — ҳарфи 'A'-ро ба passport_series ва '03274451'-ро ба passport_number гузор (ё серия 'A' ва рақам 'A03274451'). " +
  "2) inn: РМА / Tax Payer ID number (ё ИНН/TIN) дар тарафи қафои корт (BACK) чоп мешавад ва ДАҚИҚ 9 рақам аст (масалан 196136969). Ҳатман онро ба майдони inn гузор. " +
  "3) personal_id: 'Рақами ягонаи миллӣ / National ID No.' (14 рақам, масалан 3500105993337). " +
  "4) issuing_authority ва passport_issued_by: 'Мақоми шиносномадиҳанда / Issuing Authority' (масалан 'ШВКД ДАР НОҲИЯИ ВОСЕЪ'). " +
  "5) address: дар тарафи қафои корт сатри 'Нишонӣ / Address' (масалан 'ВИЛОЯТИ ХАТЛОН, ВОСЕЪ...'). " +
  "6) birth_date, passport_issued_date, passport_expiry_date: формати YYYY-MM-DD. " +
  "7) gender: М / M (мард) ё Ч / F (зан). ";


/** Diagnostic keys that can carry what was read from a passport; the log keeps only whether they were present. */
const PRIVATE_LOG_KEY = /raw|text|preview|response|passport|inn|name|address|birth|personal|gender|nationality|authority|issued|expiry/i;

function passportOcrLog(message: string, details?: Record<string, unknown>) {
  const safe: Record<string, unknown> = {};
  for (const [key, value] of Object.entries(details ?? {})) {
    if (!PRIVATE_LOG_KEY.test(key) || typeof value === "number" || typeof value === "boolean") safe[key] = value;
    else safe[`has_${key}`] = value != null && value !== "";
  }
  console.info("[passport-ocr]", message, safe);
}

function stringifyForDebug(value: unknown): string {
  if (typeof value === "string") return value.slice(0, 8000);
  try {
    return JSON.stringify(value).slice(0, 8000);
  } catch {
    return String(value).slice(0, 8000);
  }
}

function nullableString(value: unknown): string | null {
  if (typeof value !== "string") return null;
  const trimmed = value.trim();
  return trimmed.length ? trimmed : null;
}

function toDebugError(debug: PassportOcrDebug, message = OCR_ERROR_MESSAGE): Error {
  return new Error(`OCR_DEBUG:${JSON.stringify({ message, debug })}`);
}

function imageInfo(value: string) {
  const match = value.match(/^data:([^;,]+);base64,(.*)$/s);
  if (!match) {
    return { dataUrl: `data:image/jpeg;base64,${value}`, mime: "image/jpeg", chars: value.length };
  }
  return { dataUrl: value, mime: match[1].toLowerCase(), chars: match[2].length };
}

function normalizeDate(value: unknown): string | null {
  const text = nullableString(value);
  if (!text) return null;
  const iso = text.match(/^(\d{4})-(\d{2})-(\d{2})$/);
  if (iso) return text;
  const dotted = text.match(/^(\d{1,2})[./-](\d{1,2})[./-](\d{4})$/);
  if (!dotted) return text;
  const day = dotted[1].padStart(2, "0");
  const month = dotted[2].padStart(2, "0");
  return `${dotted[3]}-${month}-${day}`;
}

const CYR_TO_LAT: Record<string, string> = {
  А: "A", В: "B", Е: "E", К: "K", М: "M", Н: "H", О: "O", Р: "P", С: "C", Т: "T", У: "Y", Х: "X",
};

function latinizeCode(text: string): string {
  return text
    .toUpperCase()
    .split("")
    .map((ch) => CYR_TO_LAT[ch] ?? ch)
    .join("");
}

function normalizePassportSeries(value: unknown): string | null {
  const text = nullableString(value);
  if (!text) return null;
  return latinizeCode(text).replace(/[^A-Z]/g, "") || null;
}

/** Паспорти тоҷикӣ: A01234567 — ҳарфи серия + рақамҳо. Ҳарфро нигоҳ медорем. */
function normalizePassportNumber(value: unknown): string | null {
  const text = nullableString(value);
  if (!text) return null;
  return latinizeCode(text).replace(/[^A-Z0-9]/g, "") || null;
}

function normalizeDigits(value: unknown): string | null {
  const text = nullableString(value);
  if (!text) return null;
  return text.replace(/\D/g, "") || null;
}

function normalizeOcrDigits(value: unknown): string | null {
  const text = nullableString(value);
  if (!text) return null;
  const digits = text
    .replace(/[ОOОQ]/gi, "0")
    .replace(/[ІIӀIl|]/g, "1")
    .replace(/[ЗZ]/gi, "2")
    .replace(/[ББ]/g, "6")
    .replace(/[ВB]/g, "8")
    .replace(/[СS]/g, "5")
    .replace(/\D/g, "");
  return digits || null;
}

/** РМА/ИНН-и Тоҷикистон аз 9 рақам иборат аст. */
function normalizeInn(value: unknown): string | null {
  const digits = normalizeOcrDigits(value);
  if (!digits) return null;
  if (digits.length === 9) return digits;
  const embedded = digits.match(/(?:^|\D)(\d{9})(?:\D|$)/)?.[1];
  return embedded ?? null;
}

function findInnInText(text: string): string | null {
  const labels = /(?:Р\s*[МM]\s*[АA]|P\s*M\s*A|Tax\s*Payer\s*ID|И\s*[НH]\s*[НH]|INN|TIN|Рақами\s+(?:мушаххаси\s+)?андоз[^\n:]*)/gi;
  for (const match of text.matchAll(labels)) {
    const start = (match.index ?? 0) + match[0].length;
    const nearby = text.slice(start, start + 90);
    const candidate = nearby.match(/(?:[0-9ОOОQІIӀIl|ЗZБВBСS][\s.:/\-]*){9}/)?.[0];
    const inn = normalizeInn(candidate);
    if (inn) return inn;
  }
  return null;
}

function findAuthorityInText(text: string): string | null {
  const m = text.match(
    /(?:Мақоми\s+шиносномадиҳанда|Мақоми\s+додашуда|Кӣ\s+додаст|Ки\s+додаст|Кем\s+выдан|Issuing\s+Authority|Authority|Issued\s+by)\s*[:\-]?\s*([^\n]{3,120})/i,
  );
  return m ? compactLine(m[1]) : null;
}


function compactLine(value: string) {
  return value.replace(/\s+/g, " ").trim();
}

function extractJsonObject(text: string): any {
  try {
    return JSON.parse(text);
  } catch {
    const match = text.match(/\{[\s\S]*\}/);
    if (!match) return {};
    try { return JSON.parse(match[0]); } catch { return {}; }
  }
}

function parseMrzDate(value: string, kind: "birth" | "expiry"): string | null {
  const match = value.match(/^(\d{2})(\d{2})(\d{2})$/);
  if (!match) return null;
  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);
  if (month < 1 || month > 12 || day < 1 || day > 31) return null;
  const currentYear = new Date().getFullYear() % 100;
  const century = kind === "birth" && year > currentYear ? 1900 : 2000;
  return `${century + year}-${String(month).padStart(2, "0")}-${String(day).padStart(2, "0")}`;
}

function parseMrzFallback(rawText: string): Partial<PassportOcrResult> {
  const lines = rawText
    .split(/\r?\n/)
    .map((line) => line.replace(/\s/g, "").toUpperCase())
    .filter((line) => line.includes("<") && line.length >= 20);
  const result: Partial<PassportOcrResult> = {};
  const nameLine = lines.find((line) => /^[A-Z0-9<]{1,2}[A-Z]{3}/.test(line) && line.includes("<<"));
  if (nameLine) {
    const withoutPrefix = nameLine.replace(/^[A-Z0-9<]{1,2}[A-Z]{3}/, "");
    const [last, rest = ""] = withoutPrefix.split("<<");
    const firstParts = rest.split("<").filter(Boolean);
    result.last_name = compactLine(last.replace(/</g, " ")) || null;
    result.first_name = compactLine(firstParts[0] ?? "") || null;
    result.middle_name = compactLine(firstParts.slice(1).join(" ")) || null;
  }
  const dataLine = lines.find((line) => /\d{6}[0-9A-Z<]\d{6}/.test(line));
  if (dataLine) {
    const passportMatch = dataLine.match(/^([A-Z0-9<]{6,12})/);
    const dateMatch = dataLine.match(/(\d{6})[0-9A-Z<]([MF<])([0-9]{6})/);
    if (passportMatch) result.passport_number = normalizePassportNumber(passportMatch[1]);
    if (dateMatch) {
      result.birth_date = parseMrzDate(dateMatch[1], "birth");
      result.gender = dateMatch[2] === "<" ? null : dateMatch[2];
      result.passport_expiry_date = parseMrzDate(dateMatch[3], "expiry");
    }
  }
  const fullname = [result.last_name, result.first_name, result.middle_name].filter(Boolean).join(" ");
  if (fullname) result.fullname = fullname;
  return result;
}

function parsePassportText(text: string): PassportOcrResult {
  const parsed: any = extractJsonObject(text);
  const rawText = [
    parsed.raw_ocr_text,
    parsed.visible_text,
    parsed.ocr_text,
    parsed.raw_text,
    parsed.text,
    typeof text === "string" ? text : "",
  ].filter((v) => typeof v === "string").join("\n");
  const mrz = parseMrzFallback(rawText);

  const inn =
    normalizeInn(
      parsed.inn ?? parsed.taxpayer_id ?? parsed.tax_id ?? parsed.tin ?? parsed.rma ?? parsed.pma ?? parsed.rma_number,
    ) ?? findInnInText(rawText);
  const issuingAuthority =
    nullableString(parsed.issuing_authority) ??
    nullableString(parsed.passport_issued_by) ??
    nullableString(parsed.issued_by) ??
    nullableString(parsed.authority) ??
    findAuthorityInText(rawText);
  const firstName = nullableString(parsed.first_name) ?? mrz.first_name ?? null;
  const lastName = nullableString(parsed.last_name) ?? mrz.last_name ?? null;
  const middleName = nullableString(parsed.middle_name) ?? mrz.middle_name ?? null;
  const mergedName = [lastName, firstName, middleName].filter(Boolean).join(" ");
  const fullname = nullableString(parsed.fullname) ?? mrz.fullname ?? (mergedName || null);

  let series = normalizePassportSeries(parsed.passport_series);
  let number = normalizePassportNumber(parsed.passport_number) ?? mrz.passport_number ?? null;
  // "A01234567" → серия A, рақам 01234567 (агар серия алоҳида набошад)
  if (number) {
    const split = number.match(/^([A-Z]{1,2})(\d{6,9})$/);
    if (split) {
      if (!series) series = split[1];
      if (series === split[1]) number = split[2];
    }
  }

  return {
    first_name: firstName ? formatCustomerFullName(firstName) : null,
    last_name: lastName ? formatCustomerFullName(lastName) : null,
    middle_name: middleName ? formatCustomerFullName(middleName) : null,
    fullname: fullname ? formatCustomerFullName(fullname) : null,
    birth_date: normalizeDate(parsed.birth_date) ?? mrz.birth_date ?? null,
    gender: nullableString(parsed.gender) ?? mrz.gender ?? null,
    nationality: nullableString(parsed.nationality),
    passport_series: series,
    passport_number: number,
    personal_id: normalizeDigits(parsed.personal_id ?? parsed.national_id ?? parsed.national_id_no ?? parsed.pin ?? parsed.jshshr ?? parsed.pinfl),
    passport_issued_by: issuingAuthority,
    passport_issued_date: normalizeDate(parsed.passport_issued_date),
    passport_expiry_date: normalizeDate(parsed.passport_expiry_date) ?? mrz.passport_expiry_date ?? null,
    issuing_authority: issuingAuthority,
    address: nullableString(parsed.address),
    inn,
  };
}


async function postPassportOcr(provider: OcrProvider, body: unknown, attempt: number, stage: PassportOcrDebug["stage"]) {
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 16_000);
  try {
    const started = Date.now();
    const res = await fetch(provider.url, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Accept: "application/json",
        ...provider.headers,
      },
      body: JSON.stringify(body),
      signal: controller.signal,
    });
    passportOcrLog("gateway response", {
      stage,
      attempt,
      status: res.status,
      duration_ms: Date.now() - started,
      log_id: res.headers.get("X-Lovable-AIG-Log-ID"),
      run_id: res.headers.get("X-Lovable-AIG-Run-ID"),
    });
    return res;
  } catch (error) {
    const name = error instanceof Error ? error.name : "unknown";
    passportOcrLog("gateway request failed", { stage, attempt, name, message: error instanceof Error ? error.message : String(error) });
    throw error;
  } finally {
    clearTimeout(timeout);
  }
}

function retryDelayMs(response: Response, attempt: number) {
  const retryAfter = response.headers.get("Retry-After");
  if (retryAfter) {
    const seconds = Number(retryAfter);
    if (Number.isFinite(seconds) && seconds >= 0) return Math.min(seconds * 1000, 10_000);
  }
  return Math.min(750 * 2 ** (attempt - 1) + Math.floor(Math.random() * 250), 10_000);
}

function wait(ms: number) {
  return new Promise<void>((resolve) => setTimeout(resolve, ms));
}

async function callGatewayJson(provider: OcrProvider, body: unknown, stage: PassportOcrDebug["stage"], imageMimes: string[]) {
  let lastDebug: PassportOcrDebug | null = null;
  const initialModel = (body as any)?.model ?? provider.flash;
  const candidates = provider.candidateModels && provider.candidateModels.length > 0
    ? Array.from(new Set([initialModel, ...provider.candidateModels]))
    : [initialModel];

  for (let candidateIdx = 0; candidateIdx < candidates.length; candidateIdx += 1) {
    const currentModel = candidates[candidateIdx];
    if (body && typeof body === "object") {
      (body as any).model = currentModel;
    }

    for (let attempt = 1; attempt <= 2; attempt += 1) {
      let res: Response;
      try {
        res = await postPassportOcr(provider, body, attempt, stage);
      } catch (error) {
        lastDebug = {
          provider: provider.name,
          model: currentModel,
          stage,
          reason: error instanceof Error ? error.message : String(error),
          image_mime_types: imageMimes,
        };
        if (attempt === 1) continue;
        throw toDebugError(lastDebug);
      }

      if (res.status === 429 || res.status === 402) throw await providerFailure(res);

      const text = await res.text().catch((error) => {
        lastDebug = {
          provider: provider.name,
          model: currentModel,
          stage,
          status: res.status,
          reason: error instanceof Error ? error.message : String(error),
          log_id: res.headers.get("X-Lovable-AIG-Log-ID"),
          run_id: res.headers.get("X-Lovable-AIG-Run-ID"),
          image_mime_types: imageMimes,
        };
        return "";
      });

      let json: any = null;
      try { json = text ? JSON.parse(text) : null; } catch { json = null; }
      const debug: PassportOcrDebug = {
        provider: provider.name,
        model: currentModel,
        stage,
        status: res.status,
        log_id: res.headers.get("X-Lovable-AIG-Log-ID"),
        run_id: res.headers.get("X-Lovable-AIG-Run-ID"),
        raw_response: stringifyForDebug(json ?? text.slice(0, 4000)),
        image_mime_types: imageMimes,
      };

      if (res.ok) {
        const refusal = json?.choices?.[0]?.message?.refusal;
        const content = messageContentText(json);
        if (typeof refusal === "string" && refusal.trim()) {
          throw toDebugError({ ...debug, reason: refusal.trim() });
        }
        if (!content.trim()) {
          throw toDebugError({ ...debug, reason: "AI returned an empty OCR result" });
        }
        // Таъин кардани модели комёбшуда барои қадамҳои оянда
        if (provider.candidateModels && provider.candidateModels.length > 0) {
          rememberedWorkingModel = currentModel;
          provider.flash = currentModel;
          provider.pro = currentModel;
          provider.fallback = currentModel;
        }
        return { json, text, debug };
      }

      const errorText = typeof json?.error?.message === "string" ? json.error.message : text.slice(0, 500);
      lastDebug = { ...debug, reason: errorText || `HTTP ${res.status}` };
      passportOcrLog("gateway error", {
        stage,
        attempt,
        status: res.status,
        model: currentModel,
        reason: lastDebug.reason,
        retrying: attempt === 1 && RETRYABLE_STATUSES.has(res.status),
        log_id: debug.log_id,
        run_id: debug.run_id,
      });

      // Агар модел дастрас набошад (404, "not found", "no longer available", "deprecated")
      const isUnavailable =
        res.status === 404 ||
        (errorText && (
          errorText.toLowerCase().includes("not found") ||
          errorText.toLowerCase().includes("no longer available") ||
          errorText.toLowerCase().includes("is no longer available") ||
          errorText.toLowerCase().includes("deprecated") ||
          errorText.toLowerCase().includes("unsupported")
        ));

      if (isUnavailable) {
        INVALID_MODELS.add(currentModel);
        // Агар Google дар паёми хатогӣ модели ҷойгузинро пешниҳод кунад (масалан: "Please update your code to use models/gemini-3.8-flash")
        const suggestedMatch = errorText.match(/models\/([a-zA-Z0-9.-]+)/);
        if (suggestedMatch && suggestedMatch[1]) {
          const suggestedModel = suggestedMatch[1];
          if (!INVALID_MODELS.has(suggestedModel) && !candidates.includes(suggestedModel)) {
            passportOcrLog("auto-discovered replacement model from provider error", {
              suggestedModel,
            });
            candidates.splice(candidateIdx + 1, 0, suggestedModel);
          }
        }
        if (candidateIdx < candidates.length - 1) {
          passportOcrLog("model unavailable, falling back to next candidate", {
            failedModel: currentModel,
            nextModel: candidates[candidateIdx + 1],
            reason: lastDebug.reason,
          });
          break;
        }
      }

      if (res.status === 402) throw toDebugError({ ...lastDebug, reason: "AI credits exhausted" }, "AI кредитҳо тамом шуданд. Лутфан кредитҳоро пур кунед.");
      if (attempt === 1 && RETRYABLE_STATUSES.has(res.status)) {
        await wait(retryDelayMs(res, attempt));
        continue;
      }
      throw toDebugError(lastDebug);
    }
  }
  throw toDebugError(lastDebug ?? { provider: provider.name, model: provider.flash, stage, reason: "unknown_gateway_failure", image_mime_types: imageMimes });
}

function messageContentText(gatewayJson: any): string {
  const content = gatewayJson?.choices?.[0]?.message?.content;
  if (typeof content === "string") return content;
  if (Array.isArray(content)) {
    return content.map((part) => typeof part?.text === "string" ? part.text : "").join("\n");
  }
  return "";
}

function flattenText(value: unknown): string {
  if (typeof value === "string") return value;
  if (Array.isArray(value)) return value.map(flattenText).filter(Boolean).join("\n");
  if (value && typeof value === "object") {
    return Object.values(value as Record<string, unknown>).map(flattenText).filter(Boolean).join("\n");
  }
  return "";
}

function visibleTextFromOcrPayload(payload: any): string {
  const root = extractJsonObject(messageContentText(payload));
  const visible = [root.visible_text, root.raw_text, root.ocr_text, root.text, root.mrz_lines, root.lines, root.blocks]
    .map(flattenText)
    .filter((v) => v.trim().length)
    .join("\n");
  return visible.trim() || messageContentText(payload);
}


function hasExtractedFields(parsed: PassportOcrResult) {
  return Boolean(parsed.fullname || parsed.first_name || parsed.last_name || parsed.passport_number || parsed.personal_id || parsed.birth_date);
}

export async function extractPassportFromImages(data: PassportOcrInput): Promise<PassportOcrResult> {


  const provider = resolveOcrProvider();
  if (!provider) {
    throw toDebugError({
      provider: "Lovable AI Gateway",
      model: FLASH_MODEL,
      stage: "configuration",
      reason: "No OCR provider configured. Separately hosted servers do not receive Cloud secrets automatically.",
    }, "Сканери паспорт танзим нашудааст. Калиди OpenAI-ро дар танзимоти махфии сервер сабт кунед.");
  }


  const frontImage = imageInfo(data.front);
  const backImage = data.back ? imageInfo(data.back) : null;
  const imageMimes = [frontImage.mime, backImage?.mime].filter((v): v is string => Boolean(v));
  const unsupportedMime = imageMimes.find((mime) => !SUPPORTED_IMAGE_MIME_TYPES.has(mime));
  if (unsupportedMime) {
    const debug: PassportOcrDebug = {
      provider: provider.name,
      model: provider.flash,
      stage: "upload",
      reason: `Unsupported image MIME type: ${unsupportedMime}`,
      image_mime_types: imageMimes,
    };
    passportOcrLog("unsupported image format", debug);
    throw toDebugError(debug);
  }

  const imageCount = backImage ? 2 : 1;
  passportOcrLog("started", {
    image_count: imageCount,
    image_mime_types: imageMimes,
    front_chars: frontImage.chars,
    back_chars: backImage?.chars ?? 0,
  });

  const ocrParts: any[] = [
    {
      type: "text",
      text:
        "Read the passport/ID image and extract all fields as JSON: " +
        "first_name,last_name,middle_name,fullname,birth_date,gender,nationality,passport_series,passport_number,personal_id,passport_issued_by,passport_issued_date,passport_expiry_date,issuing_authority,address,inn,visible_text. " +
        "The key inn is the 9-digit tax ID printed as РМА/PMA/ИНН/TIN. " +
        "Dates YYYY-MM-DD. Null if missing or uncertain. Do not invent. Treat front and back as ONE document. " +
        "IMPORTANT: return first_name, last_name, middle_name and fullname in Tajik Cyrillic letter-by-letter as printed in the Cyrillic zone (never from MRZ, never re-transliterate). Distinguish Tajik letters correctly (Ӯ, Ҷ, Ҳ, Қ, Ғ, Ӣ). " +
        "Also include visible_text containing all readable text and MRZ lines from the document. " +
        FIELD_RULES_TJ,
    },
    { type: "image_url", image_url: { url: frontImage.dataUrl } },
  ];
  if (backImage) {
    ocrParts.push({ type: "image_url", image_url: { url: backImage.dataUrl } });
  }

  const ocrBody = {
    model: provider.flash,
    messages: [
      {
        role: "system",
        content: "You are a precise passport OCR engine. Return only valid JSON. Do not invent missing text.",
      },
      { role: "user", content: ocrParts },
    ],
    response_format: { type: "json_object" },
  };

  const buildDirectBody = (visibleText?: string, model?: string) => ({
    model: model ?? provider.pro,
    messages: [
      {
        role: "system",
        content:
          "You are a precise passport OCR engine. Extract each value only from its printed label and physical location. " +
          "Never shift values between adjacent rows. Return only valid JSON.",
      },
      {
        role: "user",
        content: [
          {
            type: "text",
            text:
              "Read the passport/ID image itself and extract fields as JSON: first_name,last_name,middle_name,fullname,birth_date,gender,nationality,passport_series,passport_number,personal_id,passport_issued_by,passport_issued_date,passport_expiry_date,issuing_authority,address,inn. The key inn is the field printed as РМА/PMA/ИНН/TIN. " +
              "Dates YYYY-MM-DD. Null if missing or uncertain. Do not invent. Treat the front and back as pages of ONE document and never move a value into a neighboring field. " +
              "IMPORTANT: return first_name, last_name, middle_name and fullname in Tajik Cyrillic. Tajik passports print the name twice — in Cyrillic and in Latin: ALWAYS copy the Cyrillic printed version letter-by-letter exactly as shown in the visual zone (never from MRZ, never re-transliterate). Distinguish Tajik letters correctly (Ӯ, Ҷ, Ҳ, Қ, Ғ, Ӣ). Only if no Cyrillic version exists, transliterate from Latin. " +
              FIELD_RULES_TJ +
              (visibleText ? "\nA preliminary OCR transcript follows. It may contain errors and has lost layout. Use it only to verify characters; the image and printed labels are authoritative:\n" + visibleText : ""),
          },
          { type: "image_url", image_url: { url: frontImage.dataUrl } },
          ...(backImage ? [{ type: "image_url", image_url: { url: backImage.dataUrl } }] : []),
        ],
      },
    ],
    response_format: { type: "json_object" },
  });

  const ocr = await callGatewayJson(provider, ocrBody, "vision_ocr", imageMimes);
  const rawOcrText = visibleTextFromOcrPayload(ocr.json);
  passportOcrLog("raw OCR response", {
    log_id: ocr.debug.log_id,
    run_id: ocr.debug.run_id,
    raw_text_chars: rawOcrText.length,
    raw_text_preview: rawOcrText.slice(0, 700),
  });

  // Fast Single-Pass: агар дар қадами аввал маълумотҳо хонда шуда бошанд (ҳолати муқаррарӣ, ~2-3 сония):
  const firstPassContent = messageContentText(ocr.json) || "{}";
  let parsed = parsePassportText(JSON.stringify({ ...extractJsonObject(firstPassContent), raw_ocr_text: rawOcrText }));

  if (hasExtractedFields(parsed)) {
    parsed.raw_ocr_response = stringifyForDebug({ vision_ocr: ocr.debug.raw_response });
    parsed.debug = { ...ocr.debug, stage: "completed", raw_text: rawOcrText };
    parsed.raw = firstPassContent;
    parsed.raw_ocr_text = rawOcrText;
    passportOcrLog("completed via fast single-pass extraction in first attempt", {
      model: ocr.debug.model,
      has_fullname: !!parsed.fullname,
      passport_number: parsed.passport_number,
      inn: parsed.inn,
    });
    return parsed;
  }

  // No usable OCR text (stage failed or returned nothing) → read the image directly,
  // first with the primary model, then with the second-opinion model.
  if (!rawOcrText.trim()) {
    const models = provider.pro === provider.fallback ? [provider.pro] : [provider.pro, provider.fallback];
    let lastDirect: { json: any; text: string; debug: PassportOcrDebug } | null = null;
    for (const model of models) {
      let direct: { json: any; text: string; debug: PassportOcrDebug };
      try {
        direct = await callGatewayJson(provider, buildDirectBody(undefined, model), "image_extraction", imageMimes);
      } catch (error) {
        if (error instanceof AiServiceError) throw error;
        passportOcrLog("direct extraction failed", { model, reason: error instanceof Error ? error.message.slice(0, 300) : String(error) });
        if (model === models[models.length - 1]) throw error;
        continue;
      }
      lastDirect = direct;
      const parsedDirect = parsePassportText(JSON.stringify(extractJsonObject(messageContentText(direct.json))));
      if (hasExtractedFields(parsedDirect)) {
        parsedDirect.raw_ocr_response = stringifyForDebug({ image_extraction: direct.debug.raw_response });
        parsedDirect.debug = { ...direct.debug, stage: "completed", model };
        passportOcrLog("completed via direct image extraction", { model, has_fullname: !!parsedDirect.fullname });
        return parsedDirect;
      }
      passportOcrLog("direct extraction returned no fields", { model });
    }
    throw toDebugError(
      { ...(lastDirect?.debug ?? { provider: provider.name, model: provider.pro, stage: "image_extraction" as const }), stage: "parsing", reason: "No text detected in image", image_mime_types: imageMimes },
      OCR_ERROR_MESSAGE,
    );
  }


  // Layout is essential for passports: extract from the images with the accurate
  // model. The preliminary transcript only helps verify ambiguous characters.
  const extracted = await callGatewayJson(provider, buildDirectBody(rawOcrText), "image_extraction", imageMimes);
  const extractionText = messageContentText(extracted.json) || "{}";
  parsed = parsePassportText(JSON.stringify({ ...extractJsonObject(extractionText), raw_ocr_text: rawOcrText }));


  if (!hasExtractedFields(parsed)) {
    passportOcrLog("text extraction found OCR text but no fields; escalating to image extraction", {
      ocr_log_id: ocr?.debug.log_id,
      extraction_log_id: extracted.debug.log_id,
      raw_text_preview: rawOcrText.slice(0, 700),
    });
    const direct = await callGatewayJson(provider, buildDirectBody(rawOcrText, provider.fallback), "image_extraction", imageMimes);
    parsed = parsePassportText(JSON.stringify({ ...extractJsonObject(messageContentText(direct.json)), raw_ocr_text: rawOcrText }));
    parsed.raw_ocr_response = stringifyForDebug({ vision_ocr: ocr?.debug.raw_response, text_extraction: extracted.debug.raw_response, image_extraction: direct.debug.raw_response });
    parsed.debug = { ...direct.debug, stage: hasExtractedFields(parsed) ? "completed" : "parsing", raw_text: rawOcrText };
  } else {
    parsed.raw_ocr_response = stringifyForDebug({ vision_ocr: ocr?.debug.raw_response, text_extraction: extracted.debug.raw_response });
    parsed.debug = { ...extracted.debug, stage: "completed", raw_text: rawOcrText };
  }

  parsed.raw = extractionText;
  parsed.raw_ocr_text = rawOcrText;

  if (!hasExtractedFields(parsed)) {
    const reason = rawOcrText.length > 0
      ? "OCR detected text, but no passport fields could be extracted. The image may not be a passport/ID or the passport fields are outside the frame."
      : "No text detected in image";
    const debug: PassportOcrDebug = {
      provider: provider.name,
      model: provider.pro,
      stage: "parsing",
      reason,
      raw_response: parsed.raw_ocr_response,
      raw_text: rawOcrText,
      image_mime_types: imageMimes,
    };
    passportOcrLog("extraction failed with raw OCR available", debug);
    throw toDebugError(debug);
  }

  passportOcrLog("completed", {
    has_fullname: !!parsed.fullname,
    has_passport_number: !!parsed.passport_number,
    has_personal_id: !!parsed.personal_id,
    has_inn: !!parsed.inn,
    raw_text_chars: rawOcrText.length,
  });

  return parsed;
}
