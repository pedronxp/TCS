import type { ReactNode } from 'react';
import { Archive, Info, Layers, ShieldCheck, type LucideIcon } from 'lucide-react';
import { PageHeader } from '@/components/domain/PageHeader';
import { Card, CardContent } from '@/components/ui/Card';
import { useBillingActive } from '@/hooks/useBillingActive';

const NOTES: Array<{ icon: LucideIcon; title: string; text: string }> = [
  { icon: Layers, title: 'Planos e limites continuam', text: 'O plano de cada cliente segue valendo para recursos e limites de uso.' },
  { icon: Archive, title: 'Histórico preservado', text: 'Faturas, comprovantes e assinaturas antigas ficam guardados, sem efeito.' },
  { icon: ShieldCheck, title: 'Religar é decisão do proprietário', text: 'Antes de religar, revise as contas marcadas como vencidas ou suspensas.' },
];

/** Substitui telas de fatura/assinatura enquanto a cobrança está desligada (prancha Web-Console-Faturas). */
export function BillingDisabled({ title = 'Faturas' }: { title?: string }) {
  return (
    <div className="page-stack mx-auto w-full max-w-[1000px]">
      <PageHeader title={title} />
      <div role="status" className="flex items-start gap-3 rounded-lg border border-border bg-card p-4">
        <Info className="mt-0.5 h-5 w-5 shrink-0 text-primary" aria-hidden="true" />
        <div>
          <h2 className="text-sm font-semibold">Cobrança desativada</h2>
          <p className="mt-1 max-w-[70ch] text-sm leading-6 text-muted-foreground">
            Faturas, comprovantes e checkout estão desligados. Nenhuma fatura é gerada e nenhum
            acesso é bloqueado por assinatura. Os dados já registrados foram preservados.
          </p>
        </div>
      </div>
      <div className="grid gap-3 md:grid-cols-3">
        {NOTES.map(({ icon: Icon, title: noteTitle, text }) => (
          <Card key={noteTitle} className="shadow-none">
            <CardContent className="p-5">
              <span className="grid h-9 w-9 place-items-center rounded-lg bg-primary/10 text-primary"><Icon className="h-[18px] w-[18px]" aria-hidden="true" /></span>
              <h3 className="mt-3 text-sm font-semibold">{noteTitle}</h3>
              <p className="mt-1 text-sm text-muted-foreground">{text}</p>
            </CardContent>
          </Card>
        ))}
      </div>
    </div>
  );
}

export function BillingGate({ children, title }: { children: ReactNode; title?: string }) {
  return useBillingActive() ? <>{children}</> : <BillingDisabled title={title} />;
}
