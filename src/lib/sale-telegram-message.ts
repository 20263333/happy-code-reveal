import { mortgageAllocationTotals, MortgageAllocation } from "./mortgage-telegram";

export type SoldMessage = {
  fullname: string; phone?: string | null; manager?: string | null; block: string;
  floor?: number | string | null; apartment: string; area: number; date: string;
  fullPrice: number; paid: number; pricePerM2: number; months: number;
  allocations: MortgageAllocation[];
};

const esc = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
const number = (v: number) => new Intl.NumberFormat("ru-RU", { maximumFractionDigits: 2 }).format(v);

export function buildSoldTelegramMessage(d: SoldMessage) {
  const totals = mortgageAllocationTotals(d.paid > 0 ? d.paid : d.fullPrice, d.allocations || []);
  const when = new Date(d.date);
  const parts = new Intl.DateTimeFormat("en-GB", { timeZone: "Asia/Dushanbe", day: "2-digit", month: "numeric", year: "numeric" }).formatToParts(when);
  const part = (type: Intl.DateTimeFormatPartTypes) => parts.find((p) => p.type === type)?.value ?? "";
  const months = ["январи", "феврали", "марти", "апрели", "майи", "июни", "июли", "августи", "сентябри", "октябри", "ноябри", "декабри"];
  const date = `${part("day")} ${months[Number(part("month")) - 1]} ${part("year")}`;
  const time = new Intl.DateTimeFormat("ru-RU", { timeZone: "Asia/Dushanbe", hour: "2-digit", minute: "2-digit", hour12: false }).format(when);
  const share = (label: string, row: { percent: number; amount: number }) => `▪️ ${label} — ${number(row.percent)}%\n💵 ${number(row.amount)} сомонӣ`;
  const divider = "━━━━━━━━━━━━━━";
  const area = new Intl.NumberFormat("ru-RU", { minimumFractionDigits: 1, maximumFractionDigits: 2 }).format(d.area);
  const remaining = Math.max(0, d.fullPrice - d.paid);
  const paidPercent = d.fullPrice > 0 ? Math.min(100, Math.round((d.paid / d.fullPrice) * 100)) : 0;

  return [
    "<b>🎉 ФУРӮШ БО МУВАФФАҚИЯТ БАСТА ШУД!</b>", "",
    `👤 Муштарӣ: ${esc(d.fullname)}`,
    `📞 Телефон: ${esc(d.phone?.split(",")[0]?.trim() || "—")}`,
    `👨‍💻 Менеджер: ${esc(d.manager || "—")}`, divider, "",
    "<b>🏢 МАЪЛУМОТИ ХОНА</b>",
    `▪️ Блок: ${esc(d.block)}`, `▪️ Ошёна: ${esc(String(d.floor ?? "—"))}`,
    `▪️ Хона №: ${esc(d.apartment)}`, `▪️ Масоҳат: ${area} м²`, divider, "",
    "<b>📅 САНАИ БАСТАНИ ШАРТНОМА</b>", `${date} | ${time}`, divider, "",
    "<b>💵 МАЪЛУМОТИ МОЛИЯВӢ</b>",
    `💰 Арзиши умумӣ: ${number(d.fullPrice)} сомонӣ`,
    `✅ Пардохтшуда: ${number(d.paid)} сомонӣ (${paidPercent}%)`,
    `📊 Бақияи қарз: ${number(remaining)} сомонӣ`,
    `📈 Нархи 1 м²: ${number(d.pricePerM2)} сомонӣ / м²`,
    d.months > 0 ? `⏳ Муҳлати пардохт: ${d.months} моҳ` : "⏳ 100% пешпардохт", "", divider, "",
    ...(d.allocations && d.allocations.length > 0 ? [
      "<b>📈 ТАҚСИМОТИ МАБЛАҒ</b>", "",
      share("Ҳиссаи лоиҳа", totals.project), "", share("Ҳиссаи фурӯш", totals.sales), "",
      share("Ҳиссаи сохтмон", totals.construction), "",
      "🏦 Ба хазинаи сохтмон", `💵 ${number(totals.treasury)} сомонӣ`, "", divider, "",
    ] : []),
    "🎊 Шартнома ба қайд гирифта шуд!", "Барори кор ва муваффақият ба дастаи мо! 🤝",
  ].join("\n");
}
