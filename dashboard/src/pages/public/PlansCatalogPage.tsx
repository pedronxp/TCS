import { useState } from 'react';
import { Check } from 'lucide-react';
import { Link } from 'react-router-dom';
import { Button } from '@/components/ui/Button';
import {
  formatPublicPlanPrice,
  getPublicPlansForAudience,
  type PublicPlan,
  type PublicPlanAudience,
} from '@/config/publicPlans';
import { useBillingActive } from '@/hooks/useBillingActive';
import { cn } from '@/lib/utils';

const audiences: Array<{ id: PublicPlanAudience; label: string; title: string }> = [
  { id: 'individual', label: 'Individual', title: 'Para quem realiza e entrega as próprias vistorias' },
  { id: 'municipal', label: 'Municipal', title: 'Para prefeituras que coordenam agentes e território' },
];

const REQUEST_EMAIL = 'comercial@tcs.app';

// Recursos comuns a todos os planos do público (o que o sistema entrega hoje).
const sharedRows: Record<PublicPlanAudience, string[]> = {
  individual: ['Vistoria offline com GPS e fotos', 'Risco R1–R4 e conduta recomendada', 'Laudo em PDF e ciência por link', 'Mapa das próprias vistorias'],
  municipal: ['Vistoria offline, risco R1–R4 e laudo', 'Mapa, agenda e relatórios municipais', 'Equipe, convites e papéis'],
};

const faq = [
  { question: 'Quanto custa?', answer: 'Neste momento não há cobrança pelo site. Escolha o plano pelo que ele inclui e fale com a equipe TCS, que libera o acesso.' },
  { question: 'Como recebo o acesso?', answer: 'Envie a solicitação. A equipe TCS confere os dados e libera a conta ou o token de vínculo da sua equipe.' },
  { question: 'O aplicativo funciona sem internet?', answer: 'Funciona. A vistoria inteira, com fotos e GPS, é feita sem sinal. Os dados ficam no aparelho e são enviados quando a conexão volta.' },
  { question: 'Como a prefeitura começa a usar?', answer: 'Pelo botão Falar com a equipe. A equipe TCS combina a implantação e envia o token de vínculo para os agentes.' },
];

export function PlansCatalogPage() {
  // Desligado (ou ainda carregando): nenhum valor nem botão de pagamento.
  const billingActive = useBillingActive();
  const [audienceId, setAudienceId] = useState<PublicPlanAudience>('individual');
  const audience = audiences.find((item) => item.id === audienceId) ?? audiences[0];
  const plans = getPublicPlansForAudience(audience.id);

  return (
    <div className="mx-auto max-w-[1200px] px-4 pb-16 pt-12 sm:px-8 sm:pt-14 lg:px-12">
      <header className="text-center">
        <h1 className="text-[34px] font-bold leading-[40px] tracking-[-0.01em] sm:text-5xl sm:leading-[54px]">Escolha o plano da sua operação.</h1>
        <p className="mx-auto mt-4 max-w-[640px] text-[17px] leading-[25px] text-muted-foreground sm:text-[19px] sm:leading-[27px]">
          {billingActive
            ? 'Profissionais criam a conta individual pelo site. Prefeituras comparam agentes, vistorias e armazenamento.'
            : 'Compare o que cada plano inclui. Não há cobrança nem pagamento pelo site: a equipe TCS libera o acesso.'}
        </p>
        <div className="mx-auto mt-8 w-full max-w-[320px]" role="radiogroup" aria-label="Tipo de plano">
          <div className="grid grid-cols-2 gap-0.5 rounded-[9px] bg-secondary p-0.5">
            {audiences.map((item) => (
              <button
                key={item.id}
                type="button"
                role="radio"
                aria-checked={audienceId === item.id}
                onClick={() => setAudienceId(item.id)}
                className={cn('min-h-9 rounded-[7px] text-[13px] font-semibold outline-none transition-colors focus-visible:ring-2 focus-visible:ring-ring motion-reduce:transition-none max-lg:min-h-11', audienceId === item.id ? 'bg-card text-foreground shadow-sm' : 'text-muted-foreground hover:text-foreground')}
              >
                {item.label}
              </button>
            ))}
          </div>
        </div>
      </header>

      <section id={audience.id} className="mt-10" aria-labelledby="planos-titulo">
        <h2 id="planos-titulo" className="sr-only">{audience.title}</h2>
        <div className={cn('grid grid-cols-1 gap-5', plans.length === 2 ? 'mx-auto max-w-[820px] md:grid-cols-2' : 'md:grid-cols-2 xl:grid-cols-3')}>
          {plans.map((plan) => <PlanCard key={plan.id} plan={plan} billingActive={billingActive} />)}
        </div>
      </section>

      <section className="mt-16" aria-labelledby="comparar-titulo">
        <h2 id="comparar-titulo" className="text-center text-[28px] font-bold leading-[34px] sm:text-[34px] sm:leading-10">Compare os recursos</h2>
        <CompareTable audience={audience.id} plans={plans} />
        <p className="mt-3 text-center text-[13px] text-muted-foreground">
          {audience.id === 'municipal' ? 'Limites por mês. O Municipal Completo é ajustado com a equipe TCS para operações maiores.' : 'Limites por mês.'}
        </p>
      </section>

      {billingActive && (
        <section className="mx-auto mt-12 max-w-[820px] rounded-[18px] border border-border/70 bg-card p-6" aria-label="Como os valores anuais são calculados">
          <h2 className="text-[17px] font-semibold">Mensal ou anual, sem surpresas</h2>
          <p className="mt-2 text-sm leading-6 text-muted-foreground">
            O plano anual equivale a 10 mensalidades. Para prefeituras no plano Municipal Completo, os valores-base podem ser customizados de acordo com as diretrizes do contrato.
          </p>
        </section>
      )}

      {!billingActive && (
        <section className="mx-auto mt-16 max-w-[820px]" aria-labelledby="faq-titulo">
          <h2 id="faq-titulo" className="text-center text-[28px] font-bold leading-[34px] sm:text-[34px] sm:leading-10">Perguntas frequentes</h2>
          <div className="mt-8 overflow-hidden rounded-[18px] border border-border/70 bg-card">
            {faq.map((item, index) => (
              <details key={item.question} className={cn('group', index > 0 && 'border-t border-border/70')}>
                <summary className="flex min-h-12 cursor-pointer list-none items-center justify-between gap-3 px-5 py-3 text-[15px] font-semibold outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring [&::-webkit-details-marker]:hidden">
                  {item.question}
                  <span className="text-muted-foreground transition-transform group-open:rotate-45 motion-reduce:transition-none" aria-hidden="true">+</span>
                </summary>
                <p className="px-5 pb-4 text-sm leading-6 text-muted-foreground">{item.answer}</p>
              </details>
            ))}
          </div>
        </section>
      )}
    </div>
  );
}

function planBadge(plan: PublicPlan) {
  if (plan.contractualBase) return 'Sob medida';
  if (plan.highlighted) return 'Recomendado';
  return null;
}

function PlanCard({ plan, billingActive }: { plan: PublicPlan; billingActive: boolean }) {
  const isMunicipal = plan.audience === 'municipal';
  const badge = billingActive ? null : planBadge(plan);
  return (
    <article className={cn('flex flex-col rounded-[18px] border bg-card p-6 text-card-foreground', plan.highlighted ? 'border-primary ring-1 ring-primary' : 'border-border/70')}>
      <div className="flex min-h-6 flex-wrap items-start justify-between gap-x-3 gap-y-1">
        <h3 className="text-[21px] font-semibold leading-[26px]">{plan.name}</h3>
        {badge && <span className="shrink-0 rounded-md bg-primary/10 px-2 py-0.5 text-xs font-semibold text-primary">{badge}</span>}
      </div>
      <p className="mt-1.5 text-sm leading-5 text-muted-foreground">{plan.description}</p>

      {billingActive ? (
        <div className="mt-5 border-t border-border/70 pt-4">
          {plan.contractualBase && <p className="mb-1 text-xs font-semibold text-muted-foreground">Valor-base</p>}
          <p className="flex flex-wrap items-baseline gap-x-2">
            <span className="text-[28px] font-bold leading-8 tabular-nums">{formatPublicPlanPrice(plan.monthlyPriceCents)}</span>
            <span className="text-xs text-muted-foreground">/ mês</span>
          </p>
          <p className="mt-1 text-xs text-muted-foreground">{formatPublicPlanPrice(plan.annualPriceCents)} no plano anual</p>
        </div>
      ) : (
        <div className="mt-5">
          <p className="text-[28px] font-bold leading-8 tabular-nums">{plan.limits[0]}</p>
          <p className="mt-1 text-xs text-muted-foreground">Sem cobrança pelo site</p>
        </div>
      )}

      <ul className="mt-5 flex-1 space-y-2.5" aria-label={`Limites do ${plan.name}`}>
        {[...plan.limits, ...(billingActive ? [] : ['Acesso liberado pela equipe TCS'])].map((limit) => (
          <li key={limit} className="flex items-start gap-2.5 text-sm">
            <Check className="mt-0.5 h-4 w-4 shrink-0 text-success" aria-hidden="true" />
            <span>{limit}</span>
          </li>
        ))}
      </ul>

      <div className="mt-6">
        {!billingActive ? (
          <Button asChild variant={plan.highlighted ? 'default' : 'secondary'} className={cn('h-11 w-full rounded-[10px] text-[15px] font-semibold', !plan.highlighted && 'bg-primary/10 text-primary hover:bg-primary/15')}>
            <a
              aria-label={`${isMunicipal ? 'Falar com a equipe sobre o' : 'Solicitar acesso ao'} ${plan.name}`}
              href={`mailto:${REQUEST_EMAIL}?subject=${encodeURIComponent(`${isMunicipal ? 'Falar com a equipe' : 'Solicitar acesso'} — ${plan.name}`)}`}
            >
              {isMunicipal ? 'Falar com a equipe' : 'Solicitar acesso'}
            </a>
          </Button>
        ) : isMunicipal ? (
          <Button asChild variant={plan.highlighted ? 'default' : 'outline'} className="h-11 w-full rounded-[10px] text-[15px] font-semibold">
            <a href={`mailto:${REQUEST_EMAIL}?subject=${encodeURIComponent(`Solicitar proposta — ${plan.name}`)}`}>Solicitar proposta do {plan.name}</a>
          </Button>
        ) : (
          <Button asChild variant={plan.highlighted ? 'default' : 'outline'} className="h-11 w-full rounded-[10px] text-[15px] font-semibold">
            <Link to="/criar-conta">Continuar para criar conta</Link>
          </Button>
        )}
      </div>
    </article>
  );
}

function limitValue(plan: PublicPlan, pattern: RegExp, strip: RegExp) {
  const found = plan.limits.find((limit) => pattern.test(limit));
  return found ? found.replace(strip, '').trim() : '—';
}

function CompareTable({ audience, plans }: { audience: PublicPlanAudience; plans: readonly PublicPlan[] }) {
  const numericRows: Array<{ label: string; values: string[] }> = [
    ...(audience === 'municipal' ? [{ label: 'Agentes', values: plans.map((plan) => limitValue(plan, /agentes/i, / agentes$/i)) }] : []),
    { label: 'Vistorias por mês', values: plans.map((plan) => limitValue(plan, /vistorias por mês/i, / vistorias por mês$/i)) },
    { label: 'Armazenamento', values: plans.map((plan) => limitValue(plan, /armazenamento/i, / de armazenamento$/i)) },
    ...(audience === 'individual' ? [{ label: 'Suporte', values: plans.map((plan) => { const value = limitValue(plan, /^Suporte/i, /^Suporte (por )?/i); return value.charAt(0).toUpperCase() + value.slice(1); }) }] : []),
  ];
  return (
    <div className="relative mt-8 overflow-x-auto rounded-[18px] border border-border/70 bg-card outline-none focus-visible:ring-2 focus-visible:ring-ring" tabIndex={0} role="region" aria-label="Tabela de comparação dos planos">
      <table className="w-full min-w-[520px] text-left text-sm">
        <caption className="sr-only">Recursos dos planos {audience === 'municipal' ? 'municipais' : 'individuais'}</caption>
        <thead>
          <tr className="border-b border-border/70">
            <th scope="col" className="px-5 py-3 text-[13px] font-semibold text-muted-foreground">Recurso</th>
            {plans.map((plan) => <th key={plan.id} scope="col" className="px-5 py-3 text-[13px] font-semibold">{plan.name}</th>)}
          </tr>
        </thead>
        <tbody>
          {numericRows.map((row) => (
            <tr key={row.label} className="border-b border-border/70 last:border-0">
              <th scope="row" className="px-5 py-3 font-normal text-muted-foreground">{row.label}</th>
              {row.values.map((value, index) => <td key={plans[index].id} className="px-5 py-3 font-medium tabular-nums">{value}</td>)}
            </tr>
          ))}
          {sharedRows[audience].map((label) => (
            <tr key={label} className="border-b border-border/70 last:border-0">
              <th scope="row" className="px-5 py-3 font-normal text-muted-foreground">{label}</th>
              {plans.map((plan) => <td key={plan.id} className="px-5 py-3"><Check className="h-4 w-4 text-success" aria-hidden="true" /><span className="sr-only">Incluído</span></td>)}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

