import type { ReactNode } from 'react';
import { Card, CardContent } from '@/components/ui/Card';
import { useBillingActive } from '@/hooks/useBillingActive';

/** Substitui telas de fatura/comprovante enquanto a cobrança está desligada. */
export function BillingDisabled() {
  return (
    <Card>
      <CardContent className="p-6" role="status">
        <h1 className="text-xl font-semibold">Cobrança desativada</h1>
        <p className="mt-2 max-w-[60ch] text-sm leading-6 text-muted-foreground">
          Faturas, comprovantes e checkout estão desligados. Nenhuma fatura é gerada e nenhum
          acesso é bloqueado por assinatura. Os dados já registrados foram preservados.
        </p>
      </CardContent>
    </Card>
  );
}

export function BillingGate({ children }: { children: ReactNode }) {
  return useBillingActive() ? <>{children}</> : <BillingDisabled />;
}
