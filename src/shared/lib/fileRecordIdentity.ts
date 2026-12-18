type RecordWithId = { id: string };

/** The transport sends plain immutable JSON records. Include unknown revision/owner fields, not just ID. */
export function sameFileRecord(left: RecordWithId, right: RecordWithId | undefined): boolean {
  if (!right || left.id !== right.id) return false;
  let budget = 256;
  function equal(a: unknown, b: unknown, depth: number): boolean {
    if (--budget < 0 || depth > 8) return false;
    if (Object.is(a, b)) return true;
    if (!a || !b || typeof a !== 'object' || typeof b !== 'object') return false;
    const proto = Object.getPrototypeOf(a);
    if (
      proto !== Object.getPrototypeOf(b) ||
      (proto !== Object.prototype && proto !== null && proto !== Array.prototype)
    ) {
      return false;
    }
    if (Array.isArray(a) && Array.isArray(b) && a.length !== b.length) return false;
    const aa = a as Record<string, unknown>;
    const bb = b as Record<string, unknown>;
    const keys = Object.keys(aa);
    return (
      keys.length <= budget &&
      keys.length === Object.keys(bb).length &&
      keys.every((key) => Object.hasOwn(bb, key) && equal(aa[key], bb[key], depth + 1))
    );
  }
  return equal(left, right, 0);
}

/** Refuse ambiguity even if one of two records sharing an ID would have matched. */
export function hasEquivalentFileRecord(rows: readonly RecordWithId[], file: RecordWithId): boolean {
  const matches = rows.filter((entry) => entry.id === file.id);
  return matches.length === 1 && sameFileRecord(file, matches[0]);
}
