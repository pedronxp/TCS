import { useEffect, useState } from 'react';

/** Menu lateral escondido ou aberto, lembrado neste navegador. */
export function useSidebarCollapsed(storageKey: string) {
  const [collapsed, setCollapsed] = useState(() => {
    try { return localStorage.getItem(storageKey) === 'true'; } catch { return false; }
  });
  useEffect(() => {
    try { localStorage.setItem(storageKey, String(collapsed)); } catch { /* sem armazenamento: vale só nesta visita */ }
  }, [storageKey, collapsed]);
  return [collapsed, setCollapsed] as const;
}
