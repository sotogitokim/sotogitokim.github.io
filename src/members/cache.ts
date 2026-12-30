// One tab only. Reads do not extend freshness, even for an in-flight promise.
export function createCache<T>(limit: number, ttl: number) {
  const entries = new Map<string, { value: Promise<T>; expires: number }>();
  function get(key: string, load: () => Promise<T>) {
    const existing = entries.get(key);
    entries.delete(key);
    if (existing && existing.expires > Date.now()) {
      entries.set(key, existing);
      return existing.value;
    }
    const value = load();
    entries.set(key, { value, expires: Date.now() + ttl });
    if (entries.size > limit) entries.delete(entries.keys().next().value!);
    value.catch(() => {
      if (entries.get(key)?.value === value) entries.delete(key);
    });
    return value;
  }
  return { get, clear: () => entries.clear() };
}

export type ImageLink = { serial_number: string; image: string };
// Coalesce failures from adjacent lazy-loaded cards into a bounded request.
export function imageBatch(
  fetchLinks: (serials: string[]) => Promise<ImageLink[]>,
) {
  const pending = new Map<string, Promise<string | undefined>>();
  const batch = new Map<string, (url?: string) => void>();
  async function flush() {
    const group = Array.from(batch.entries()).slice(0, 100);
    for (const [id] of group) batch.delete(id);
    if (batch.size) setTimeout(flush, 60);
    const links = await fetchLinks(group.map(([id]) => id)).catch(() => []);
    for (const [id, resolve] of group) {
      pending.delete(id);
      resolve(links.find((item) => item.serial_number === id)?.image);
    }
  }
  return (id: string) => {
    const existing = pending.get(id);
    if (existing) return existing;
    const value = new Promise<string | undefined>((resolve) => {
      if (!batch.size) setTimeout(flush, 60);
      batch.set(id, resolve);
    });
    pending.set(id, value);
    return value;
  };
}
