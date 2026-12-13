// components/ui/useReducedMotion.ts
// Respeita "Reduzir movimento" do sistema. Quando ativo, componentes não escalam nem deslizam.
import { useEffect, useState } from 'react';
import { AccessibilityInfo } from 'react-native';

export function useReducedMotion(): boolean {
  const [reduced, setReduced] = useState(false);

  useEffect(() => {
    let mounted = true;
    const query = AccessibilityInfo.isReduceMotionEnabled?.();
    if (query && typeof query.then === 'function') {
      query.then((value) => { if (mounted) setReduced(Boolean(value)); }).catch(() => undefined);
    }
    const sub = AccessibilityInfo.addEventListener?.('reduceMotionChanged', (value: boolean) => {
      if (mounted) setReduced(Boolean(value));
    });
    return () => {
      mounted = false;
      sub?.remove?.();
    };
  }, []);

  return reduced;
}
