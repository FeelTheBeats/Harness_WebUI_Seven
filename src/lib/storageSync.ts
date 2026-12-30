// Cross-window localStorage sync helper. The `storage` event fires only in
// other documents, so writers never receive their own notifications.

export function onStorageKey(
  keys: string | string[],
  handler: (key: string, newValue: string | null) => void,
): () => void {
  if (typeof window === 'undefined') return () => undefined;
  const keySet = new Set(Array.isArray(keys) ? keys : [keys]);
  const onStorage = (event: StorageEvent): void => {
    if (event.key === null || !keySet.has(event.key)) return;
    handler(event.key, event.newValue);
  };
  window.addEventListener('storage', onStorage);
  return () => window.removeEventListener('storage', onStorage);
}
