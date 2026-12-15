import type { ReactNode } from 'react';
import { PageHeader } from '@/components/domain/PageHeader';
import { Card } from '@/components/ui/Card';
import { Sym, type IconComponent } from '@/components/icons/TcsSymbols';
import { useBillingActive } from '@/hooks/useBillingActive';

const NOTES: Array<{ icon: IconComponent; tile: string; title: string; text: string }> = [
  { icon: Sym.layers, tile: 'bg-tile-purple', title: 'Planos e limites continuam', text: 'O plano de cada cliente segue valendo para recursos e limites de uso.' },
  { icon: Sym.archive, tile: 'bg-tile-gray', title: 'Histórico preservado', text: 'Faturas, comprovantes e assinaturas antigas ficam guardados, sem efeito.' },
  { icon: Sym.lock, tile: 'bg-foreground/85', title: 'Religar é decisão do proprietário', text: 'Antes de religar, revise as contas marcadas como vencidas ou suspensas.' },
];

/** Substitui telas de fatura/assinatura enquanto a cobrança está desligada (pranchas Web-Console-Assinaturas e Faturas). */
export function BillingDisabled({ title = 'Faturas' }: { title?: string }) {
  return (
    <div className="page-stack">
      <PageHeader title={title} />
      <Card role="status" className="max-w-[720px] p-6">
        <div className="flex items-start gap-4">
          <span className="grid h-11 w-11 shrink-0 place-items-center rounded-[10px] bg-tile-gray text-white dark:text-black" aria-hidden="true">
            <Sym.card className="!size-6" strokeWidth={1.9} />
          </span>
          <div>
            <h2 className="text-[20px] font-semibold leading-[25px]">Cobrança desativada</h2>
            <p className="mt-1.5 max-w-[440px] text-sm leading-[21px] text-muted-foreground">
              Faturas, comprovantes e checkout estão desligados. Nenhuma fatura é gerada e nenhum
              acesso é bloqueado por assinatura. Os dados já registrados foram preservados.
            </p>
          </div>
        </div>
        <ul className="mt-5 border-t border-hairline">
          {NOTES.map(({ icon: Icon, tile, title: noteTitle, text }) => (
            <li key={noteTitle} className="flex items-start gap-3 border-b border-hairline py-3 last:border-b-0 last:pb-0">
              <span className={`mt-0.5 grid h-7 w-7 shrink-0 place-items-center rounded-[7px] text-white dark:text-black ${tile}`} aria-hidden="true">
                <Icon className="!size-4" strokeWidth={2} />
              </span>
              <div>
                <h3 className="text-sm font-semibold leading-5">{noteTitle}</h3>
                <p className="text-[13px] leading-[18px] text-muted-foreground">{text}</p>
              </div>
            </li>
          ))}
        </ul>
      </Card>
    </div>
  );
}

export function BillingGate({ children, title }: { children: ReactNode; title?: string }) {
  return useBillingActive() ? <>{children}</> : <BillingDisabled title={title} />;
}
