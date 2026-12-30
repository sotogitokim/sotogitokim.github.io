// Keep only list responses in this tab. Visiting a month never extends its TTL.
export function monthCache<T>() {
  const entries = new Map<
    string,
    {
      rows: T;
      expires: number;
      timer: ReturnType<typeof setTimeout>;
    }
  >();

  function drop(month: string) {
    clearTimeout(entries.get(month)?.timer);
    entries.delete(month);
  }

  return {
    get(month: string) {
      const entry = entries.get(month);
      if (!entry) return;
      // Background tabs may delay timers past the intended expiration.
      if (entry.expires <= Date.now()) {
        drop(month);
        return;
      }
      entries.delete(month);
      entries.set(month, entry);
      return entry.rows;
    },
    set(month: string, rows: T) {
      drop(month);
      if (entries.size >= 3) drop(entries.keys().next().value!);
      const timer = setTimeout(() => drop(month), 60_000);
      entries.set(month, { rows, timer, expires: Date.now() + 60_000 });
    },
    update(month: string, rows: T) {
      const entry = entries.get(month);
      if (entry) entry.rows = rows;
    },
    forEach(visit: (data: T, month: string) => void) {
      for (const [month, entry] of entries) visit(entry.rows, month);
    },
    drop,
    clear() {
      for (const month of entries.keys()) drop(month);
    },
  };
}
