import { z } from "zod";
import { MARK_KEY } from "./wall-marks";

export const DETAIL_KINDS = ["columns", "cores", "beams", "stairs", "plate", "walls"] as const;
export type DetailKind = (typeof DETAIL_KINDS)[number];
export const KIND_NAMES: Record<DetailKind, string> = {
  columns: "Колонны",
  cores: "Диафрагмы жёсткости",
  beams: "Ригели",
  stairs: "Лестницы и площадки",
  plate: "Перекрытие",
  walls: "Стены",
};
export const detailKey = z
  .string()
  .max(60)
  .regex(/^\d{1,3}:(\d{1,4}|m\d{1,4}|p|x[a-zA-Z0-9_-]{1,50})$/);
const quantity = z.number().finite().min(0).max(1_000_000).nullable();
export const elementInput = z
  .object({
    project_id: z.string().uuid(),
    element_key: detailKey,
    level: z.number().int().min(0).max(999),
    kind: z.enum(DETAIL_KINDS),
    label: z.string().trim().min(1).max(100),
    axes: z.string().trim().max(100),
    concrete: quantity,
    rebar: quantity,
    status: z.enum(["ahead", "work", "done"]).nullable(),
    note: z.string().trim().max(2000),
  })
  .refine(
    (row) => Number(row.element_key.split(":")[0]) === row.level,
    "Қисм ба ошёнаи дигар тааллуқ дорад",
  );
export type ElementRecord = z.infer<typeof elementInput>;
export type LevelRecord = { project_id: string; level: number; label: string; locked: boolean };
export type DeliveryRecord = {
  id: string;
  project_id: string;
  level: number | null;
  material: string;
  quantity: number;
  delivery_date: string;
  document: string;
  supplier: string;
  note: string;
  unit_price: number;
  post_to_warehouse: boolean;
  warehouse_receipt_id: string | null;
};
export type RateRecord = {
  project_id: string;
  level: number;
  concrete_rate: number;
  rebar_rate: number;
  labour_rate: number;
  brigade: string;
};
export type PayoutRecord = {
  id: string;
  project_id: string;
  level: number;
  amount: number;
  payment_date: string;
  note: string;
  post_to_cash: boolean;
  expense_id: string | null;
  cash_operation_id: string | null;
};
export type Volume = { value: number | null; missing: number };
export function sumVolume(
  rows: Pick<ElementRecord, "concrete" | "rebar">[],
  key: "concrete" | "rebar",
): Volume {
  let value = 0,
    missing = 0;
  for (const row of rows) {
    if (row[key] == null) missing++;
    else value += Number(row[key]);
  }
  return {
    value: rows.length && missing < rows.length ? Math.round(value * 1000) / 1000 : null,
    missing,
  };
}
export function volumeReadiness(rows: ElementRecord[]) {
  const total = sumVolume(rows, "concrete");
  if (
    total.missing ||
    total.value == null ||
    total.value <= 0 ||
    rows.some((row) => row.status == null)
  )
    return null;
  return (
    Math.round(
      (rows
        .filter((row) => row.status === "done")
        .reduce((sum, row) => sum + Number(row.concrete ?? 0), 0) /
        total.value) *
        1000,
    ) / 10
  );
}
export function deviation(expected: number | null, actual: number | null) {
  if (expected == null || actual == null) return null;
  return {
    quantity: actual - expected,
    percent: expected > 0 ? ((actual - expected) / expected) * 100 : null,
  };
}
export function delivered(
  rows: DeliveryRecord[],
  level: number,
  material: "concrete" | "rebar",
): number | null {
  const found = rows.filter((row) => row.level === level && row.material === material);
  return found.length ? found.reduce((sum, row) => sum + Number(row.quantity), 0) : null;
}
export function floorAccrual(
  rows: ElementRecord[],
  rate: RateRecord | undefined,
  payouts: PayoutRecord[],
  level: number,
) {
  const done = sumVolume(
    rows.filter((row) => row.level === level && row.status === "done"),
    "concrete",
  );
  const missing =
    rows.filter((row) => row.level === level && row.status === "done").length === 0
      ? 0
      : done.missing;
  const accrued = !rate || missing ? null : (done.value ?? 0) * Number(rate.labour_rate);
  const paid = payouts
    .filter((row) => row.level === level)
    .reduce((sum, row) => sum + Number(row.amount), 0);
  return { accrued, paid, balance: accrued == null ? null : accrued - paid };
}
export function trackedStatus(
  row: ElementRecord,
  marks: Record<string, string> | null | undefined,
) {
  if (!MARK_KEY.test(row.element_key)) return row.status;
  if (marks?.[row.element_key]) return "done" as const;
  return row.status === "done" ? ("ahead" as const) : row.status;
}
/** Text-bearing drawing PDFs only; found marks are reviewed before being saved. */
export function drawingLabels(text: string): string[] {
  return Array.from(
    new Set(
      text
        .match(/(?:КМ?|ДЖ?|Р|Б|ЛМ|ПМ?|СТМ)[-–]\s*\d+[а-яa-z]?/gi)
        ?.map((value) => value.replace(/\s/g, "").replace("–", "-")) ?? [],
    ),
  ).slice(0, 500);
}

export type RebarLine = { diameter: number; length: number; count: number };
/** Weight of straight bars in tonnes: a steel bar weighs 0.006165 × d² kg per metre (d in mm). */
export function rebarTonnes(lines: RebarLine[]): number {
  const kg = lines.reduce(
    (sum, line) =>
      line.diameter > 0 && line.length > 0 && line.count > 0
        ? sum + 0.006165 * line.diameter * line.diameter * line.length * line.count
        : sum,
    0,
  );
  return Math.round(kg) / 1000;
}
