export interface Trip {
  readonly from: string | null;
  readonly to: string;
}

const same = (a: Trip, b: Trip): boolean => a.from === b.from && a.to === b.to;

/** Puts a trip first, drops an earlier copy of it, and keeps the newest few. */
export function addRecent(list: readonly Trip[], trip: Trip, max = 4): Trip[] {
  return [trip, ...list.filter((t) => !same(t, trip))].slice(0, max);
}

/** Reads the saved list, ignoring anything that is not the shape we wrote. */
export function parseRecent(raw: string | null): Trip[] {
  if (raw === null) return [];
  try {
    const data: unknown = JSON.parse(raw);
    if (!Array.isArray(data)) return [];
    return data.flatMap((item: unknown): Trip[] => {
      if (typeof item !== 'object' || item === null) return [];
      const { from, to } = item as Record<string, unknown>;
      if (typeof to !== 'string' || to === '') return [];
      return [{ from: typeof from === 'string' ? from : null, to }];
    });
  } catch {
    return [];
  }
}
