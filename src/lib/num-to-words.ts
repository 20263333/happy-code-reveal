// Tajik number-to-words for currency (сомонӣ + дирам)
const ONES = ["", "як", "ду", "се", "чор", "панҷ", "шаш", "ҳафт", "ҳашт", "нӯҳ"];
const TEENS = ["даҳ", "ёздаҳ", "дувоздаҳ", "сездаҳ", "чордаҳ", "понздаҳ", "шонздаҳ", "ҳабдаҳ", "ҳаждаҳ", "нуздаҳ"];
const TENS = ["", "", "бист", "сӣ", "чил", "панҷоҳ", "шаст", "ҳафтод", "ҳаштод", "навад"];
const TENS_WITH_U = ["", "", "бисту", "сию", "чилу", "панҷоҳу", "шасту", "ҳафтоду", "ҳаштоду", "наваду"];
const HUNDREDS = ["", "сад", "дусад", "сесад", "чорсад", "панҷсад", "шашсад", "ҳафтсад", "ҳаштсад", "нӯҳсад"];

function under100(n: number): string {
  if (n <= 0) return "";
  if (n < 10) return ONES[n];
  if (n < 20) return TEENS[n - 10];
  const t = Math.floor(n / 10);
  const o = n % 10;
  if (o === 0) return TENS[t];
  return `${TENS_WITH_U[t]} ${ONES[o]}`;
}

function under1000(n: number): string {
  if (n <= 0) return "";
  const h = Math.floor(n / 100);
  const rest = n % 100;
  if (h === 0) {
    return under100(rest);
  }
  if (h === 1) {
    if (rest === 0) return "сад";
    return `яксаду ${under100(rest)}`;
  }
  const hWord = HUNDREDS[h];
  if (rest === 0) return hWord;
  return `${hWord}у ${under100(rest)}`;
}

export function intToTajikWords(n: number): string {
  if (n === 0) return "нол";
  const abs = Math.abs(Math.floor(n));
  
  const billions = Math.floor(abs / 1_000_000_000) % 1000;
  const millions = Math.floor(abs / 1_000_000) % 1000;
  const thousands = Math.floor(abs / 1000) % 1000;
  const units = abs % 1000;

  const remAfterBillions = abs % 1_000_000_000;
  const remAfterMillions = abs % 1_000_000;
  const remAfterThousands = abs % 1000;

  const parts: string[] = [];

  if (billions > 0) {
    const w = billions === 1 ? "як" : under1000(billions);
    const grp = remAfterBillions > 0 ? "миллиарду" : "миллиард";
    parts.push(`${w} ${grp}`);
  }

  if (millions > 0) {
    const w = millions === 1 ? "як" : under1000(millions);
    const grp = remAfterMillions > 0 ? "миллиону" : "миллион";
    parts.push(`${w} ${grp}`);
  }

  if (thousands > 0) {
    const grp = remAfterThousands > 0 ? "ҳазору" : "ҳазор";
    if (thousands === 1) {
      parts.push(grp);
    } else {
      const w = under1000(thousands);
      parts.push(`${w} ${grp}`);
    }
  }

  if (units > 0) {
    parts.push(under1000(units));
  }

  const res = parts.join(" ").trim();
  if (!res) return "нол";
  return res;
}

/** Format money amount as Tajik words with currency: сомонӣ/дирам or доллар/сент */
export function amountToTajikWords(amount: number, currency: "somoni" | "usd" = "somoni"): string {
  const neg = amount < 0;
  const abs = Math.abs(amount);
  const whole = Math.floor(abs);
  const frac = Math.round((abs - whole) * 100);
  const words = intToTajikWords(whole);
  const dd = String(frac).padStart(2, "0");
  const cap = words.charAt(0).toUpperCase() + words.slice(1);
  const [main, sub] = currency === "usd" ? ["доллар", "сент"] : ["сомонӣ", "дирам"];
  return `${neg ? "минус " : ""}${cap} ${main} ${dd} ${sub}`;
}

/** Format money amount as Tajik words without currency (words only, capitalized) */
export function numberToTajikWordsOnly(amount: number): string {
  const neg = amount < 0;
  const abs = Math.abs(amount);
  const whole = Math.round(abs);
  const words = intToTajikWords(whole);
  if (!words) return "";
  const cap = words.charAt(0).toUpperCase() + words.slice(1);
  return `${neg ? "минус " : ""}${cap}`;
}
