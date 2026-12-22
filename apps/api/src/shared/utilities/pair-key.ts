/** Sorted "a:b": the same key for a pair of users in either order. */
export function pairKey(a: string, b: string): string {
  return a < b ? `${a}:${b}` : `${b}:${a}`;
}
