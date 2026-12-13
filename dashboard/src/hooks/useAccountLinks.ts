import { useQuery } from '@tanstack/react-query';
import { supabase } from '@/lib/supabase';

export type AccountSituation =
  | 'unlinked'
  | 'individual_active'
  | 'individual_expired'
  | 'unapproved'
  | 'member'
  | 'internal'
  | 'blocked'
  | 'archived'
  | 'test';

export const SITUATION_LABEL: Record<AccountSituation, string> = {
  unlinked: 'Sem vínculo',
  individual_active: 'Individual com plano ativo',
  individual_expired: 'Individual com plano vencido',
  unapproved: 'Não aprovada',
  member: 'Em organização',
  internal: 'Equipe interna',
  blocked: 'Bloqueada',
  archived: 'Arquivada',
  test: 'Conta de teste',
};

export const SITUATIONS = Object.keys(SITUATION_LABEL) as AccountSituation[];

export interface AccountCity {
  city: string;
  total: number;
  orphan: number;
}

export interface LinkAccount {
  user_id: string;
  email: string | null;
  name: string;
  has_profile: boolean;
  situation: AccountSituation;
  staff_role: string | null;
  organization_name: string | null;
  member_role: string | null;
  subscription_id: string | null;
  subscription_status: string | null;
  ends_at: string | null;
  plan_name: string | null;
  last_sign_in_at: string | null;
  last_inspection_at: string | null;
  inspection_count: number;
  orphan_count: number;
  test_inspection_count: number;
  cities: AccountCity[];
}

export interface MemberOrphans {
  organization_id: string;
  organization_name: string;
  municipality: string | null;
  total: number;
  same_city: number;
  accounts: number;
}

export interface LinkOrganization {
  id: string;
  name: string;
  municipality: string | null;
}

export interface AccountLinksOverview {
  accounts: LinkAccount[];
  member_orphans: MemberOrphans[];
  organizations: LinkOrganization[];
}

export interface OrphanInspection {
  id: string;
  city: string;
  inspected_at: string | null;
  address: string | null;
  protocol: string | null;
}

export interface LinkPreview {
  total: number;
  same_city: number;
  first_at: string | null;
  last_at: string | null;
  organization_city: string | null;
}

export const ACCOUNT_LINKS_KEY = ['internal-account-links'] as const;

const MESSAGES: Record<string, string> = {
  aal2_required: 'Confirme sua senha novamente para concluir a ação.',
  account_links_not_allowed: 'Seu papel não dá acesso aos vínculos de contas.',
  account_links_write_not_allowed: 'Seu papel permite consultar, mas não alterar vínculos.',
  membership_conflict: 'Esta conta já pertence a outra organização. Faça a transferência pelo detalhe do cliente.',
  internal_staff_cannot_be_linked: 'Conta da equipe interna não entra como membro. Use "Atribuir vistorias".',
  internal_staff_protected: 'Contas da equipe interna não podem ser bloqueadas nem arquivadas aqui.',
  account_profile_required: 'A conta não concluiu o cadastro (sem perfil) e não pode ser vinculada.',
  account_flagged: 'A conta está bloqueada, arquivada ou marcada como teste. Libere antes de vincular.',
  staff_management_not_allowed: 'Somente o proprietário promove contas à equipe interna.',
  inspection_selection_changed: 'As vistorias mudaram desde a prévia. Atualize a lista e selecione de novo.',
  reason_required: 'Informe uma justificativa com pelo menos 8 caracteres.',
  commercial_write_not_allowed: 'Seu papel não permite conceder planos.',
  individual_plan_not_published: 'Publique o plano individual antes de gerar chaves.',
  token_management_not_allowed: 'Somente o proprietário gera chaves de acesso.',
};

export function accountLinkError(error: unknown) {
  const source = (error ?? {}) as { message?: string; code?: string };
  if (source.code === 'PGRST202' || source.code === '42883') {
    return new Error('Esta função ainda não existe no banco: há migration pendente de aplicação.');
  }
  const message = source.message ?? '';
  const key = Object.keys(MESSAGES).find((item) => message.includes(item));
  return new Error(key ? MESSAGES[key] : message || 'Operação não concluída.');
}

/** Mesmo nome em mais de uma conta, ignorando acentos, caixa e "(…)" no fim. */
export function duplicateAccountIds(accounts: LinkAccount[]) {
  const groups = new Map<string, string[]>();
  for (const account of accounts) {
    const key = account.name
      .normalize('NFD').replace(/\p{Diacritic}/gu, '')
      .replace(/\([^)]*\)/g, ' ').replace(/\s+/g, ' ').trim().toLowerCase();
    if (!key || key === 'conta sem nome') continue;
    groups.set(key, [...(groups.get(key) ?? []), account.user_id]);
  }
  return new Set([...groups.values()].filter((ids) => ids.length > 1).flat());
}

/** RPCs ainda fora dos tipos gerados. O `bind` preserva o `this` do cliente. */
export async function accountLinkRpc<T>(name: string, args?: Record<string, unknown>): Promise<T> {
  const rpc = supabase.rpc.bind(supabase) as unknown as (
    fn: string,
    params?: Record<string, unknown>,
  ) => PromiseLike<{ data: unknown; error: unknown }>;
  const { data, error } = await rpc(name, args);
  if (error) throw accountLinkError(error);
  return data as T;
}

export function useAccountLinksOverview() {
  return useQuery({
    queryKey: ACCOUNT_LINKS_KEY,
    queryFn: () => accountLinkRpc<AccountLinksOverview>('internal_account_links_overview'),
    retry: false,
  });
}
