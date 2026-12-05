const LAST_BACKUP_KEY = 'comiket-oshinagaki:lastBackupAt';

export type PersistenceStatus = 'persisted' | 'not-persisted' | 'unsupported';

export async function requestPersistentStorage(): Promise<PersistenceStatus> {
  if (typeof navigator === 'undefined' || !navigator.storage?.persist) {
    return 'unsupported';
  }
  try {
    const already = navigator.storage.persisted ? await navigator.storage.persisted() : false;
    if (already) return 'persisted';
    const granted = await navigator.storage.persist();
    return granted ? 'persisted' : 'not-persisted';
  } catch {
    return 'unsupported';
  }
}

export async function getPersistenceStatus(): Promise<PersistenceStatus> {
  if (typeof navigator === 'undefined' || !navigator.storage?.persisted) {
    return 'unsupported';
  }
  try {
    const persisted = await navigator.storage.persisted();
    return persisted ? 'persisted' : 'not-persisted';
  } catch {
    return 'unsupported';
  }
}

export function getLastBackupAt(): number | null {
  try {
    const raw = localStorage.getItem(LAST_BACKUP_KEY);
    if (!raw) return null;
    const num = Number(raw);
    return Number.isFinite(num) && num > 0 ? num : null;
  } catch {
    return null;
  }
}

export function recordBackupNow(): number {
  const now = Date.now();
  try {
    localStorage.setItem(LAST_BACKUP_KEY, String(now));
  } catch {
    // ignore storage errors
  }
  return now;
}

export function isStandalonePwa(): boolean {
  if (typeof window === 'undefined') return false;
  const nav = window.navigator as Navigator & { standalone?: boolean };
  return (
    window.matchMedia?.('(display-mode: standalone)').matches === true ||
    nav.standalone === true
  );
}
