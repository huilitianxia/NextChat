// sessionStorage belongs to this tab. A browser that blocks it still uses
// the existing IndexedDB store; losing this extra copy must never block send.
export function readTabRecord(key: string) {
  try {
    return window.sessionStorage.getItem(key) ?? undefined;
  } catch {
    return undefined;
  }
}

export function saveTabRecord(key: string, value: string | null) {
  try {
    if (value === null) window.sessionStorage.removeItem(key);
    else window.sessionStorage.setItem(key, value);
    return true;
  } catch {
    // A stale tab copy would otherwise mask the newer IndexedDB value.
    try {
      window.sessionStorage.removeItem(key);
    } catch {
      /* unavailable */
    }
    return false;
  }
}

export function clearTabRecords(owns: (key: string) => boolean) {
  try {
    const tab = window.sessionStorage;
    for (let i = tab.length - 1; i >= 0; i--) {
      const key = tab.key(i);
      if (key && owns(key)) tab.removeItem(key);
    }
  } catch {
    /* The persistent store is cleaned independently. */
  }
}
