/** Cancelled contracts retain their historical number, but no longer reserve it. */
export function firstAvailableSaleNumber(numbers: readonly number[]): number {
  const used = new Set(numbers.filter((n) => Number.isInteger(n) && n > 0));
  let candidate = 1;
  while (used.has(candidate)) candidate += 1;
  return candidate;
}