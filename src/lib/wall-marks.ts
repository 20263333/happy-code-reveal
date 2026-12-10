/**
 * Parts of one block marked as built by hand, each to the day it was marked (floors and parts counted from 0):
 * "floor:wall" is a wall, "floor:mN" a piece of the poured frame (a column or a core wall) and "floor:p" the floor plate.
 */
export type WallMarks = Record<string, string>;
export type MarkRequest = { blockId: string; add: string[]; remove: string[] };

const WALL = /^\d{1,3}:\d{1,4}$/;
const FRAME = /^\d{1,3}:(m\d{1,4}|p)$/;
export const MARK_KEY = /^\d{1,3}:(\d{1,4}|m\d{1,4}|p)$/;
const KEY = MARK_KEY;
export const isWallKey = (key: string) => WALL.test(key);
export const isFrameKey = (key: string) => FRAME.test(key);
/** Whether the poured frame of a block is marked by hand: any frame mark replaces the frame percent. */
export const frameByHand = (marks: WallMarks | null | undefined) => !!marks && Object.keys(marks).some(isFrameKey);
/** Whether the walls are marked by hand: marks without a single frame piece, or with at least one wall. */
export const wallsByHand = (marks: WallMarks | null | undefined) => !!marks && (Object.keys(marks).some(isWallKey) || !frameByHand(marks));

/** Reads saved marks; anything that is not a list of marks means the block is not marked by hand. */
export function cleanWallMarks(value: unknown): WallMarks | null {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return null;
  const out: WallMarks = {};
  for (const [key, date] of Object.entries(value)) if (KEY.test(key) && typeof date === 'string' && /^\d{4}-\d{2}-\d{2}/.test(date)) out[key] = date.slice(0, 10);
  return out;
}

/** Marks and unmarks walls; a wall already marked keeps the day it was first marked. */
export function applyWallMarks(current: WallMarks | null, add: string[], remove: string[], date: string): WallMarks {
  const next: WallMarks = { ...(current ?? {}) };
  for (const key of add) if (KEY.test(key) && !next[key]) next[key] = date;
  for (const key of remove) delete next[key];
  return next;
}

/** Marks as they stood at the end of a month (YYYY-MM). */
export function wallMarksAt(marks: WallMarks, month: string): WallMarks {
  return Object.fromEntries(Object.entries(marks).filter(([, date]) => date.slice(0, 7) <= month));
}
