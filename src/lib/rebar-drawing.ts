import type { RebarLine } from './construction-detail';
export type DrawingBar = RebarLine & { source: string };
/** Only explicit diameter, cut length with units and count are accepted; bare table numbers are never guessed. */
export function drawingBars(text: string): DrawingBar[] {
  const rows: DrawingBar[] = [];
  const pattern = /(?:[Øø⌀Фф]|диаметр\s*[:=]?)\s*(\d+(?:[.,]\d+)?)\s*(?:мм|mm)?\s*(?:[×xх*]|[,;:]?\s*(?:L|длина)\s*[:=]?)\s*(\d+(?:[.,]\d+)?)\s*(мм|mm|м|m)\s*(?:[×xх*]|[,;:]?\s*(?:n|кол(?:ичество|\-во)?|qty)\s*[:=]?)\s*(\d+)\s*(?:шт\.?|pcs)?/gi;
  for (const match of text.matchAll(pattern)) {
    const diameter = Number(match[1]?.replace(',', '.'));
    const length = Number(match[2]?.replace(',', '.')) / (/^(мм|mm)$/i.test(match[3] ?? '') ? 1000 : 1);
    const count = Number(match[4]);
    if (diameter < 2 || diameter > 80 || length <= 0 || length > 100 || count <= 0 || count > 1_000_000 || ![diameter, length, count].every(Number.isFinite)) continue;
    rows.push({ diameter, length, count, source: match[0].trim() });
    if (rows.length >= 500) break;
  }
  return rows;
}
