const CACHE_PREFIX = 'unimove_cache_v2_';
const LAST_UPDATED_KEY = 'unimove_last_updated_v2_iso';

export function writeOfflineCache<T>(key: string, data: T): string {
  const now = new Date().toISOString();
  try {
    localStorage.setItem(`${CACHE_PREFIX}${key}`, JSON.stringify(data));
    localStorage.setItem(LAST_UPDATED_KEY, now);
  } catch {
    // Ignore quota errors cleanly
  }
  return now;
}

export function readOfflineCache<T>(key: string): T | null {
  try {
    const raw = localStorage.getItem(`${CACHE_PREFIX}${key}`);
    return raw ? (JSON.parse(raw) as T) : null;
  } catch {
    return null;
  }
}

export function getLastCacheTimestamp(): string | null {
  try {
    return localStorage.getItem(LAST_UPDATED_KEY);
  } catch {
    return null;
  }
}

export function clearOfflineCache(): void {
  try {
    const toRemove: string[] = [];
    for (let i = 0; i < localStorage.length; i += 1) {
      const k = localStorage.key(i);
      if (k && (k.startsWith(CACHE_PREFIX) || k === LAST_UPDATED_KEY)) {
        toRemove.push(k);
      }
    }
    toRemove.forEach((k) => localStorage.removeItem(k));
  } catch {
    // Ignore storage access errors
  }
}
