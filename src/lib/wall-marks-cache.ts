import type { QueryClient } from '@tanstack/react-query';
import { applyWallMarks, type MarkRequest, type WallMarks } from './wall-marks';

/**
 * Writes a saved mark into the loaded copies of the block card and the construction page.
 * Loaded data is kept across a page reload for a minute, so without this a reload shows the marks as they were before the save.
 */
export function rememberMarks(client: QueryClient, request: MarkRequest, date: string) {
  const apply = (marks: WallMarks | null | undefined) => applyWallMarks(marks ?? null, request.add, request.remove, date);
  client.setQueriesData<{ marks: WallMarks | null } | null>({ queryKey: ['block-card', request.blockId] }, old => old ? { ...old, marks: apply(old.marks) } : old);
  client.setQueriesData<{ marks: Record<string, WallMarks> | null }>({ queryKey: ['construction-site'] }, old => old?.marks ? { ...old, marks: { ...old.marks, [request.blockId]: apply(old.marks[request.blockId]) } } : old);
}
