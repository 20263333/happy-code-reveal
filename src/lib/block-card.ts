import { buildScene, type Block3D } from "./monitoring-3d-model";
import { trackedStatus, type ElementRecord } from "./construction-detail";

export type ElementState = "done" | "work" | "ahead";
export type ElementKind = "columns" | "cores" | "beams" | "stairs" | "plate" | "walls";
/** One separately tracked part of a floor; `id` is "block|floor:part", the same one the picture uses. */
export type BlockElement = { id: string; label: string; state: ElementState };
export type FloorElements = { floor: number; groups: Record<ElementKind, BlockElement[]> };
export const ELEMENT_KINDS: Record<"frame" | "walls", ElementKind[]> = {
  frame: ["columns", "cores", "beams", "stairs", "plate"],
  walls: ["walls"],
};
const PREFIX: Record<ElementKind, string> = {
  columns: "К",
  cores: "Д",
  beams: "Р",
  stairs: "Л",
  plate: "П",
  walls: "С",
};

/** Every column, core wall, floor plate and wall of a block, floor by floor (bottom first), from the model the picture is drawn from. */
export function floorElements(block: Block3D, records: ElementRecord[] = []): FloorElements[] {
  const floors: FloorElements[] = Array.from({ length: Math.max(0, block.floors) }, (_, floor) => ({
    floor,
    groups: { columns: [], cores: [], beams: [], stairs: [], plate: [], walls: [] },
  }));
  const saved = new Map(records.map((row) => [`${block.id}|${row.element_key}`, row]));
  const scene = buildScene([block]);
  const put = (id: string, kind: ElementKind, state: ElementState) => {
    const group = floors[Number(id.slice(id.indexOf("|") + 1).split(":")[0])]?.groups[kind];
    if (group)
      group.push({
        id,
        label: kind === "plate" ? PREFIX.plate : `${PREFIX[kind]}-${group.length + 1}`,
        state,
      });
  };
  for (const part of scene.frameParts) {
    // A column is square on plan; anything longer is a stiffening wall.
    const kind: ElementKind = part.id.endsWith(":p")
      ? "plate"
      : part.box[3] === part.box[5]
        ? "columns"
        : "cores";
    put(part.id, kind, part.done ? "done" : "ahead");
  }
  const walls = new Map<string, ElementState>();
  for (const [list, state] of [
    [scene.walls, "done"],
    [scene.wallWork, "work"],
    [scene.wallAhead, "ahead"],
  ] as const)
    for (const wall of list) if (wall.id && !walls.has(wall.id)) walls.set(wall.id, state);
  const order = (id: string) => Number(id.slice(id.lastIndexOf(":") + 1));
  for (const [id, state] of Array.from(walls).sort((a, b) => order(a[0]) - order(b[0])))
    put(id, "walls", state);
  const seen = new Set<string>();
  for (const floor of floors)
    for (const group of Object.values(floor.groups))
      for (const item of group) {
        seen.add(item.id);
        const row = saved.get(item.id);
        if (row) {
          item.label = row.label;
          item.state = trackedStatus(row, block.marks) ?? item.state;
        }
      }
  for (const [id, row] of saved)
    if (!seen.has(id)) {
      const group = floors[row.level]?.groups[row.kind];
      if (group) group.push({ id, label: row.label, state: row.status ?? "ahead" });
    }
  return floors;
}

/** Share of finished elements of the given kinds on one floor, in percent; null when the floor has none. */
export function floorShare(floor: FloorElements, kinds: ElementKind[]): number | null {
  const items = kinds.flatMap((kind) => floor.groups[kind]);
  return items.length
    ? Math.round((items.filter((item) => item.state === "done").length / items.length) * 1000) / 10
    : null;
}

/** Expense categories that pay people rather than buy materials. */
export const LABOUR_CATEGORIES = new Set(["salary", "masters", "subcontract"]);
export type CardExpense = { category: string; amount: number; floor_id: string | null };
export type CardPayment = { total_amount: number; paid_amount: number };
/** Money of one block: recorded expenses split into materials and labour, by category and by floor, and what brigades earned and received. */
export function blockMoney(expenses: CardExpense[], payments: CardPayment[]) {
  const categories = new Map<string, number>();
  const floors = new Map<string | null, number>();
  let total = 0,
    labour = 0;
  for (const row of expenses) {
    const amount = Number(row.amount) || 0;
    total += amount;
    if (LABOUR_CATEGORIES.has(row.category)) labour += amount;
    categories.set(row.category, (categories.get(row.category) ?? 0) + amount);
    floors.set(row.floor_id, (floors.get(row.floor_id) ?? 0) + amount);
  }
  const accrued = payments.reduce((sum, row) => sum + (Number(row.total_amount) || 0), 0);
  const paid = payments.reduce((sum, row) => sum + (Number(row.paid_amount) || 0), 0);
  return {
    total,
    labour,
    materials: total - labour,
    accrued,
    paid,
    debt: Math.max(0, accrued - paid),
    categories: Array.from(categories, ([category, amount]) => ({ category, amount })).sort(
      (a, b) => b.amount - a.amount,
    ),
    floors,
  };
}

export type StagePlan = { id: string; budget: number | null };
export type StageSpend = { stage_id: string | null; amount: number };
/** Plan, recorded spending and what is left for every stage of a block; spending without a stage stays a line of its own and is never spread over stages. */
export function stageMoney(
  stages: { id: string; name: string; progress: number }[],
  plans: StagePlan[],
  expenses: StageSpend[],
) {
  const spent = new Map<string, number>();
  let unassigned = 0;
  const known = new Set(stages.map((stage) => stage.id));
  for (const row of expenses) {
    const amount = Number(row.amount) || 0;
    if (row.stage_id && known.has(row.stage_id))
      spent.set(row.stage_id, (spent.get(row.stage_id) ?? 0) + amount);
    else unassigned += amount;
  }
  const plan = new Map(plans.map((row) => [row.id, row.budget == null ? null : Number(row.budget)]));
  return {
    rows: stages.map((stage) => {
      const planned = plan.get(stage.id) ?? null,
        used = spent.get(stage.id) ?? 0;
      return {
        id: stage.id,
        name: stage.name,
        progress: stage.progress,
        plan: planned,
        spent: used,
        left: planned == null ? null : planned - used,
      };
    }),
    unassigned,
  };
}
