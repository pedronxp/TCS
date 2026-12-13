# Cobrança desativada (decisão de 12/12/2026)

Há **um interruptor**: `public.billing_settings.cobranca_ativa` (default `false`), lido por
`public.billing_is_active()`. Migration: `supabase/migrations/20261212100000_billing_master_switch.sql`.

Nada foi apagado: tabelas, RPCs, telas, bucket `comprovantes` e a integração Mercado Pago continuam.

## O que o interruptor desligado faz

| Onde | Efeito |
|---|---|
| `billing_daily_engine()` (cron 06h e botão do console) | não gera fatura, não marca vencida, não suspende, não avisa |
| `expire_overdue_trials()` | não expira nada |
| ciclos individuais (`reconcile_individual_subscription_cycles`) | não expira nem move para carência/atraso |
| `consume_subscription_usage` | assinatura vencida/suspensa/ausente não bloqueia a gravação |
| contextos (`get_subscription_context`, `get_portal_access_context`, `get_customer_entry_context`) | informam `billing_active=false`; portal perde `billing.*` e o bloqueio por assinatura |
| App | sem faturas, banner, anexo de comprovante, preço/renovação; nenhuma rota bloqueada |
| Portal | sem menu/rota de assinatura, selo de status, renovação e retorno de checkout |
| Console | sem menu Faturas (a rota mostra "Cobrança desativada"), export de faturas, "Recebido este mês", renovações e atrasos na home; sem valores em R$ em Planos, Assinaturas e Analytics |
| Site público (`/planos`) | planos pelo que incluem, sem valores; chamada para solicitar acesso |

O site público é anônimo: para os preços voltarem nele ao religar, aplique também
`supabase/migrations/20261213120000_billing_is_active_public.sql`.

Os clientes (app e web) tratam o campo ausente como **desligado**, então a decisão vale mesmo antes
de a migration ser aplicada no que depende só da tela. O bloqueio **no servidor** só some depois de aplicá-la.

Limites e recursos do **plano** (`subscription_settings.entitlement_enforcement_enabled`) são outra
coisa e não foram alterados. Com essa flag ligada, aceitar convite ainda exige assinatura vigente.
Recomendado enquanto a cobrança está desligada:

```sql
SELECT entitlement_enforcement_enabled FROM public.subscription_settings;  -- esperado: false
```

## Status já gravados

A migration não altera dados. Quem o motor já marcou continua marcado (só deixa de bloquear).
Antes de religar, veja e decida caso a caso:

```sql
SELECT id, organization_id, user_id, status, current_period_end, trial_ends_at, grace_ends_at
FROM public.subscriptions WHERE status IN ('suspended','past_due','expired','grace');
SELECT id, display_name, status FROM public.organizations WHERE status = 'suspended';
SELECT status, count(*), min(vencimento), max(vencimento) FROM public.billing_invoices GROUP BY status;
```

Se não revisar, religar o interruptor faz o motor suspender na hora o que estiver vencido.

## Antes de religar

Corrigir o motor (item **S8** do roteiro): org suspensa reativada fica sem cobrança; `billing_day`
nunca gravado; comprovante em análise congela o vencimento; disputa trial × motor; cancelamento
agendado nunca aplicado; datas em UTC. Revisar também **W6/W10** (telas de faturas e limites).

## Como religar

```sql
UPDATE public.billing_settings SET cobranca_ativa = true WHERE singleton;
SELECT public.billing_is_active();  -- true
```

Para desligar de novo, `false`. Não é preciso publicar app nem site.

Atenção: uma migration futura com `CREATE OR REPLACE FUNCTION public.billing_daily_engine()` (ou de
qualquer função da tabela acima) **remove o gate**. A implementação real passou a viver em
`private.billing_daily_engine_when_active()` (e equivalentes `private.*`); edite essas.
