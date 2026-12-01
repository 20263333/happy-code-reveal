export type MortgageAllocation = { percent: number | string; amount: number | string; note?: string | null };

export function mortgageAllocationTotals(amount: number, rows: MortgageAllocation[]) {
  const groups = { project: { percent: 0, amount: 0 }, sales: { percent: 0, amount: 0 }, construction: { percent: 0, amount: 0 } };
  for (const row of rows) {
    const percent = Number(row.percent);
    const kind = /сохтмон|строит|construction/i.test(row.note ?? "") || percent === 19
      ? "construction" : /фурӯш|фуруш|продаж|sales/i.test(row.note ?? "") || percent === 30 ? "sales" : "project";
    if (percent > 0) groups[kind].percent = percent;
    groups[kind].amount += Number(row.amount);
  }
  const distributed = rows.reduce((sum, row) => sum + Number(row.amount), 0);
  return { ...groups, treasury: Math.round(Math.max(0, amount - distributed) * 100) / 100 };
}

export function isMortgagePayment(status: string, months: number, note?: string | null) {
  return status === "confirmed" && months > 0 && !/(первый взнос|первоначальный|аванс|first.?payment|down.?payment)/i.test(note ?? "");
}

export type MortgageMessage = {
  fullname: string; phone?: string | null; manager?: string | null; project: string; block: string;
  apartment: string; floor?: number | string | null; area: number; fullPrice: number; paid: number; amount: number; pricePerM2: number;
  months: number; date: string; allocations: MortgageAllocation[];
};
const esc = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
const number = (v: number) => new Intl.NumberFormat("ru-RU", { maximumFractionDigits: 2 }).format(v);

export function buildMortgageTelegramMessage(d: MortgageMessage) {
  const totals = mortgageAllocationTotals(d.amount, d.allocations);
  const when = new Date(d.date);
  const parts = new Intl.DateTimeFormat("en-GB", { timeZone: "Asia/Dushanbe", day: "2-digit", month: "numeric", year: "numeric" }).formatToParts(when);
  const part = (type: Intl.DateTimeFormatPartTypes) => parts.find((p) => p.type === type)?.value ?? "";
  const months = ["январи", "феврали", "марти", "апрели", "майи", "июни", "июли", "августи", "сентябри", "октябри", "ноябри", "декабри"];
  const date = `${part("day")} ${months[Number(part("month")) - 1]} ${part("year")}`;
  const time = new Intl.DateTimeFormat("ru-RU", { timeZone: "Asia/Dushanbe", hour: "2-digit", minute: "2-digit", hour12: false }).format(when);
  const share = (label: string, row: { percent: number; amount: number }) => `▪️ ${label} — ${number(row.percent)}%\n💵 ${number(row.amount)} сомонӣ`;
  const divider = "━━━━━━━━━━━━━━";
  const area = new Intl.NumberFormat("ru-RU", { minimumFractionDigits: 1, maximumFractionDigits: 2 }).format(d.area);
  return [
    "<b>🎉 ИПОТЕКА БО МУВАФФАҚИЯТ СУПОРИДА ШУД!</b>", "",
    `👤 Муштарӣ: ${esc(d.fullname)}`,
    `📞 Телефон: ${esc(d.phone?.split(",")[0]?.trim() || "—")}`,
    `👨‍💻 Менеджер: ${esc(d.manager || "—")}`, divider, "",
    "<b>🏢 МАЪЛУМОТИ ХОНА</b>",
    `▪️ Блок: ${esc(d.block)}`, `▪️ Ошёна: ${esc(String(d.floor ?? "—"))}`,
    `▪️ Хона №: ${esc(d.apartment)}`, `▪️ Масоҳат: ${area} м²`, divider, "",
    "<b>📅 САНАИ СУПОРИДАНИ ИПОТЕКА</b>", `${date} | ${time}`, divider, "",
    "<b>💵 МАЪЛУМОТИ МОЛИЯВӢ</b>",
    `✅ Маблағи пардохтшуда: ${number(d.amount)} сомонӣ`,
    `💰 Бақияи қарз: ${number(Math.max(0, d.fullPrice - d.paid))} сомонӣ`,
    `📊 Муҳлати ипотека: ${d.months} моҳ`, "", divider, "",
    "<b>📈 ТАҚСИМОТИ МАБЛАҒ</b>", "",
    share("Ҳиссаи лоиҳа", totals.project), "", share("Ҳиссаи фурӯш", totals.sales), "",
    share("Ҳиссаи сохтмон", totals.construction), "",
    "🏦 Ба хазинаи сохтмон", `💵 350$ = ${number(totals.treasury)} сомонӣ`, "", divider, "",
    "🎊 Ипотека ба қайд гирифта шуд!", "Барори кор ва муваффақият ба дастаи мо! 🤝",
  ].join("\n");
}
