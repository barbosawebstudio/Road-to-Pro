type Entry<T> = { owner: string; value: T; expires: number };
export class ProposalCache<T> {
  private entries = new Map<string, Entry<T>>();
  put(id: string, owner: string, value: T) {
    const now = Date.now();
    for (const [key, entry] of this.entries) if (entry.expires <= now) this.entries.delete(key);
    const owned = [...this.entries].filter(([, entry]) => entry.owner === owner);
    if (owned.length >= 12) this.entries.delete(owned[0][0]);
    if (this.entries.size >= 300) throw new Error('PREVIEW_CAPACITY');
    this.entries.set(id, { owner, value, expires: now + 30 * 60_000 });
  }
  get(id: string, owner: string) {
    const entry = this.entries.get(id);
    if (!entry || entry.owner !== owner || entry.expires <= Date.now()) throw new Error('Preview unavailable. Generate it again.');
    return entry.value;
  }
  delete(id: string) { this.entries.delete(id); }
}
