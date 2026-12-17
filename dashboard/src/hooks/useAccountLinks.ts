import { useQuery } from '@tanstack/react-query';
import { supabase } from '@/lib/supabase';

export type AccountSituation =
  | 'unlinked'
  | 'individual_active'
  | 'individual_expired'
  | 'unapproved'
  | 'internal'
  | 'test'
  | 'member'
  | 'archived'
  | 'blocked';

export const SITUATION_LABEL: Record<AccountSituation, string> = {
  unlinked: 'Sem vínculo',
  individual_active: 'Individual com plano ativo',
  individual_expired: 'Individual com plano vencido',
  unapproved: 'Não aprovada',
  internal: 'Equipe interna',
  test: 'Teste',
  member: 'Em organização',
  archived: 'Arquivada',
  blocked: 'Bloqueada',
};

/** Pílulas sempre com texto; a cor só reforça. */
export const SITUATION_TONE: Record<AccountSituation, string> = {
  unlinked: 'bg-warning-soft text-warning-soft-foreground',
  individual_active: 'bg-accent text-accent-foreground',
  individual_expired: 'bg-fill/[0.12] text-muted-foreground',
  unapproved: 'bg-destructive-soft text-destructive-ink',
  internal: 'bg-accent text-accent-foreground',
  test: 'bg-fill/[0.12] text-muted-foreground',
  member: 'bg-fill/[0.12] text-muted-foreground',
  archived: 'bg-fill/[0.12] text-muted-foreground',
  blocked: 'bg-destructive-soft text-destructive-ink',
};

export const SITUATIONS = Object.keys(SITUATION_LABEL) as AccountSituation[];
/** Os seis contadores do topo. */
export const COUNTED_SITUATIONS = SITUATIONS.slice(0, 6);
/** Já resolvidas: só aparecem quando a pessoa filtra por elas. */
export const FILTER_ONLY: AccountSituation[] = ['member', 'archived', 'blocked'];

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
  duplicate_ids: string[];
  cities: AccountCity[];
}

export interface MemberOrphans {
  user_id: string;
  name: string;
  organization_id: string;
  organization_name: string;
  municipality: string | null;
  total: number;
  same_city: number;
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
  aal2_required: 'A confirmação da senha expirou. Digite a senha de novo.',
  account_links_not_allowed: 'Seu papel não dá acesso aos vínculos de contas.',
  account_links_write_not_allowed: 'Sua conta pode ver, mas não alterar vínculos.',
  membership_conflict: 'Esta conta já pertence a outra organização. Faça a transferência pelo detalhe do cliente.',
  internal_staff_cannot_be_linked: 'Conta da equipe interna não entra como membro. Use "Atribuir vistorias".',
  internal_staff_protected: 'Contas da equipe interna não podem ser bloqueadas, arquivadas nem excluídas aqui.',
  account_profile_required: 'A conta não concluiu o cadastro (sem perfil) e não pode ser vinculada.',
  account_flagged: 'A conta está bloqueada, arquivada ou marcada como teste. Libere antes de vincular.',
  staff_management_not_allowed: 'Somente o proprietário promove contas à equipe interna.',
  inspection_selection_changed: 'As vistorias mudaram desde a prévia. Atualize a lista e selecione de novo.',
  member_selection_changed: 'A lista de membros mudou. Feche e selecione de novo.',
  reason_required: 'Informe um motivo com pelo menos 8 caracteres.',
  commercial_write_not_allowed: 'Seu papel não permite conceder planos.',
  individual_plan_not_published: 'Publique o plano individual antes de gerar chaves.',
  account_delete_not_allowed: 'Somente o proprietário exclui contas.',
  cannot_delete_own_account: 'Você não pode excluir a própria conta.',
  account_not_found: 'Esta conta não existe mais. Atualize a lista.',
  account_has_linked_records: 'Esta conta tem documentos, protocolos ou atendimentos no nome dela e não pode ser apagada. Use Bloquear acesso.',
  token_management_not_allowed: 'Somente o proprietário gera chaves de acesso.',
};

export function accountLinkError(error: unknown) {
  const source = (error ?? {}) as { message?: string; code?: string };
  const pendingMigration = source.code === 'PGRST202' || source.code === '42883';
  const message = source.message ?? '';
  const key = Object.keys(MESSAGES).find((item) => message.includes(item));
  const text = pendingMigration
    ? 'Esta função ainda não existe no banco: há migration pendente de aplicação.'
    : key ? MESSAGES[key] : message || 'Operação não concluída.';
  return Object.assign(new Error(text), { code: source.code });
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

export function useAccountLinksOverview({ enabled = true, staleTime = 0 } = {}) {
  return useQuery({
    queryKey: ACCOUNT_LINKS_KEY,
    queryFn: () => accountLinkRpc<AccountLinksOverview>('internal_account_links_overview'),
    enabled,
    staleTime,
    retry: false,
  });
}
