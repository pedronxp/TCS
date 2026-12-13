import type { SubscriptionContextValue, UsageItem } from '../context/SubscriptionContext';

/**
 * Interruptor único de cobrança, vindo do servidor (`billing_settings.cobranca_ativa`).
 * Ausente (servidor antigo ou cache antigo) conta como DESLIGADO.
 * Religar: docs/roteiro/COBRANCA-DESATIVADA.md
 */
export function isBillingActive(context: Pick<SubscriptionContextValue, 'billing_active'> | null | undefined): boolean {
  return context?.billing_active === true;
}

export function needsSubscriptionConfirmation(
  subscription: SubscriptionContextValue['subscription'] | undefined,
  now = Date.now(),
): boolean {
  if (subscription?.status !== 'active' || subscription.renewal_required === false || !subscription.period_end) return false;
  const periodEnd = Date.parse(subscription.period_end);
  return Number.isFinite(periodEnd) && periodEnd <= now;
}

/**
 * `context === null` significa "ainda não sei" (carregando, offline sem cache ou
 * falha na RPC), não "negado". O cliente não bloqueia nesse caso: quem decide é o
 * servidor (triggers e RPCs) no momento de gravar.
 */
export function subscriptionAllowsCreation(context: SubscriptionContextValue | null, now = Date.now()): boolean {
  if (!context) return true;
  if (!context.enforced || !isBillingActive(context)) return true;
  const subscription = context.subscription;
  if (!subscription || !['trial', 'active', 'grace'].includes(subscription.status)) return false;
  if (subscription.status === 'active' && subscription.renewal_required === false) return true;
  const deadline = subscription.status === 'grace' ? subscription.grace_ends_at : subscription.period_end;
  return !deadline || (Number.isFinite(Date.parse(deadline)) && Date.parse(deadline) > now);
}

/**
 * `unknown`: o contexto ainda não foi carregado (abrindo, offline sem cache,
 * falha da consulta). Não é uma negativa do plano.
 */
export function featureStatus(context: SubscriptionContextValue | null, code: string): 'unknown' | 'allowed' | 'denied' {
  if (!context) return 'unknown';
  if (!context.enforced) return 'allowed';
  // Sem cobrança, status e prazo não contam; só o que o plano (se houver) inclui.
  const allowed = !isBillingActive(context)
    ? !context.subscription || context.features[code] === true
    : subscriptionAllowsCreation(context) && context.features[code] === true;
  return allowed ? 'allowed' : 'denied';
}

/** Só bloqueia o que é sabidamente negado; o servidor continua valendo. */
export function featureIsAvailable(context: SubscriptionContextValue | null, code: string): boolean {
  return featureStatus(context, code) !== 'denied';
}

export function usagePercent(item: Pick<UsageItem, 'consumed' | 'limit'>): number | null {
  if (item.limit === null) return null;
  if (item.limit === 0) return item.consumed > 0 ? 100 : 0;
  return Math.min(100, Math.round(item.consumed * 100 / item.limit));
}

export function canConsume(item: Pick<UsageItem, 'consumed' | 'limit'>, amount = 1): boolean {
  return amount > 0 && (item.limit === null || item.consumed + amount <= item.limit);
}

/** Papéis reais de `organization_members.role`. */
export type OrganizationMemberRole = 'master' | 'admin' | 'supervisor' | 'agent';

export function canCoordinateOrganization(role: string | null | undefined): boolean {
  return role === 'master' || role === 'admin' || role === 'supervisor';
}

export function canManageOrganization(role: OrganizationMemberRole | null, action: 'invite_agent' | 'invite_supervisor' | 'end_session'): boolean {
  if (role === 'master' || role === 'admin') return true;
  return role === 'supervisor' && action !== 'invite_supervisor';
}
