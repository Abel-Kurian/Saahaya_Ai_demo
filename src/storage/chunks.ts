/**
 * Saves each collection under its own key and writes only the ones that changed. Android limits a single
 * stored value to about 2 MB, so long collections are split up as well.
 */
export interface KeyValueStore {
  getItem(key: string): Promise<string | null>;
  setItem(key: string, value: string): Promise<void>;
  removeItem(key: string): Promise<void>;
}

const CHUNK = 250_000;

export class ChunkedStore<T extends object> {
  private saved: Partial<T> = {};
  private counts: Record<string, number> = {};

  constructor(private kv: KeyValueStore, private prefix: string, private fields: (keyof T & string)[]) {}

  async load(): Promise<T | null> {
    const raw = await this.kv.getItem(`${this.prefix}:index`);
    if (!raw) return null;
    this.counts = JSON.parse(raw) as Record<string, number>;
    const out: Partial<T> = {};
    for (const field of this.fields) {
      const count = this.counts[field];
      if (!count) continue;
      const parts = await Promise.all(Array.from({ length: count }, (_, i) => this.kv.getItem(`${this.prefix}:${field}:${i}`)));
      if (parts.some((p) => p === null)) throw new Error(`Saved data is incomplete: ${field}`);
      out[field] = JSON.parse(parts.join('')) as T[typeof field];
    }
    this.saved = { ...out };
    return out as T;
  }

  /** Collections are replaced, never edited in place, so a changed reference means changed contents. */
  async save(data: T): Promise<number> {
    let written = 0;
    const counts = { ...this.counts };
    for (const field of this.fields) {
      if (this.saved[field] === data[field] && counts[field]) continue;
      const text = JSON.stringify(data[field] ?? null);
      const count = Math.ceil(text.length / CHUNK);
      for (let i = 0; i < count; i++) await this.kv.setItem(`${this.prefix}:${field}:${i}`, text.slice(i * CHUNK, (i + 1) * CHUNK));
      for (let i = count; i < (counts[field] ?? 0); i++) await this.kv.removeItem(`${this.prefix}:${field}:${i}`);
      counts[field] = count;
      this.saved[field] = data[field];
      written++;
    }
    if (written > 0) await this.kv.setItem(`${this.prefix}:index`, JSON.stringify(counts));
    this.counts = counts;
    return written;
  }

  async clear(): Promise<void> {
    for (const [field, count] of Object.entries(this.counts)) {
      for (let i = 0; i < count; i++) await this.kv.removeItem(`${this.prefix}:${field}:${i}`);
    }
    await this.kv.removeItem(`${this.prefix}:index`);
    this.saved = {};
    this.counts = {};
  }
}
