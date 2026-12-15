import { useMemo, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { CheckCircle2, KeyRound, Lock, Plus, Search, ShieldCheck, SlidersHorizontal, SquareTerminal } from 'lucide-react';
import { ConsoleKpi, ConsoleKpiGrid, ConsoleSectionHeader, ConsoleStatus } from '@/components/console/ConsoleKpi';
import { ConsoleSegmented } from '@/components/console/ConsoleSegmented';
import { PageHeader } from '@/components/domain/PageHeader';
import { AsyncBoundary } from '@/components/states/AsyncBoundary';
import { Button } from '@/components/ui/Button';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/Dialog';
import { Input } from '@/components/ui/Input';
import { Inspector, InspectorField, InspectorSection } from '@/components/ui/Inspector';
import { Label } from '@/components/ui/Label';
import { HighRiskDialog } from '@/components/ui/HighRiskDialog';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/Select';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/Table';
import { useAuth } from '@/contexts/AuthContext';
import { useAdministrativeMutation } from '@/hooks/useAdministrativeMutation';
import { supabase } from '@/lib/supabase';
import { cn } from '@/lib/utils';
import type { InternalPermission } from '@/types/internal';

interface Draft {
  userId: string;
  role: string;
  status: string;
}

interface StaffRow {
  user_id: string;
  role: string;
  status: string;
  display_name: string | null;
  created_at: string;
  updated_at: string;
}

type PermissionEffect = 'grant' | 'revoke';

interface PermissionDraft {
  userId: string;
  displayName: string | null;
  role: string;
  overrides: Partial<Record<InternalPermission, PermissionEffect>>;
}

const permissionGroups: ReadonlyArray<{ label: string; permissions: ReadonlyArray<readonly [InternalPermission, string]> }> = [
  { label: 'Console e clientes', permissions: [
    ['console.read', 'Acesso ao console'], ['dashboard.executive.read', 'Visão executiva'], ['dashboard.technical.read', 'Visão técnica'],
    ['customer.read', 'Consultar clientes'], ['customer.sensitive.read', 'Ver dados sensíveis'], ['customer.sensitive.request', 'Solicitar dados sensíveis'], ['customer.write', 'Editar clientes'],
  ] },
  { label: 'Operação e negócio', permissions: [
    ['commercial.read', 'Consultar comercial'], ['commercial.write', 'Alterar planos e assinaturas'], ['support.read', 'Consultar suporte'], ['support.write', 'Responder suporte'],
    ['session.read', 'Consultar sessões'], ['session.terminate', 'Encerrar sessões'], ['protocol.read', 'Consultar protocolos'], ['protocol.rotate', 'Rotacionar protocolos'],
    ['communication.manage', 'Gerenciar comunicados'], ['whatsapp.read', 'Consultar WhatsApp'], ['whatsapp.recover', 'Recuperar WhatsApp'], ['whatsapp.manage', 'Administrar WhatsApp'],
  ] },
  { label: 'Governança e segurança', permissions: [
    ['staff.read', 'Consultar equipe interna'], ['staff.manage', 'Gerenciar equipe interna'], ['audit.read', 'Consultar auditoria'],
    ['account.approve', 'Aprovar contas'], ['account.lock', 'Bloquear contas'], ['account.recover_invite', 'Recuperar convite de conta'],
    ['token.manage', 'Gerenciar tokens'], ['notification.manage', 'Enviar avisos'],
    ['ia.read', 'Consultar módulo de IA'], ['ia.manage', 'Gerenciar IA e agente WhatsApp'],
  ] },
  { label: 'Técnico', permissions: [
    ['technical.read', 'Consultar dados técnicos'], ['technical.write', 'Alterar configurações técnicas'], ['build.request', 'Solicitar build'], ['build.approve', 'Aprovar build'],
    ['configuration.prepare', 'Preparar configuração'], ['configuration.publish', 'Publicar configuração'],
  ] },
  { label: 'Aplicativo mobile', permissions: [
    ['mobile.inspection.manage', 'Vistorias próprias'], ['mobile.map.read', 'Mapa das próprias vistorias'],
  ] },
];

const permissionDescriptions: Partial<Record<InternalPermission, string>> = {
  'customer.sensitive.read': 'Exibe documentos, contatos e outros dados protegidos dos clientes.',
  'customer.write': 'Permite alterar cadastro, vínculo e configuração de clientes.',
  'commercial.write': 'Permite alterar planos, assinaturas e condições comerciais.',
  'session.terminate': 'Permite encerrar sessões ativas de outros usuários.',
  'communication.manage': 'Libera criação e gestão de comunicados das organizações.',
  'whatsapp.read': 'Exibe o estado do serviço e dos números, sem permitir mudanças.',
  'whatsapp.recover': 'Libera ações de reconexão e recuperação de sessões.',
  'whatsapp.manage': 'Libera vínculo, remoção e administração completa dos números.',
  'staff.manage': 'Permite alterar papéis e exceções de acesso da equipe interna.',
  'audit.read': 'Exibe a trilha de ações administrativas e eventos de segurança.',
  'account.lock': 'Permite bloquear contas e revogar sessões ativas.',
  'configuration.publish': 'Permite publicar configurações para uso em produção.',
  'mobile.inspection.manage': 'Permite criar, consultar e sincronizar somente vistorias vinculadas à própria conta, fora de organizações.',
  'mobile.map.read': 'Exibe no mapa somente as coordenadas e vistorias vinculadas à própria conta, fora de organizações.',
  'ia.read': 'Exibe o painel de IA: status das chaves, uso, sessões do agente e logs, sem permitir mudanças.',
  'ia.manage': 'Permite cadastrar chaves de IA, configurar o agente WhatsApp, liberar funcionalidades por organização/usuário e revogar sessões.',
};

const roleLabels: Record<string, string> = { owner: 'Owner', developer: 'Developer', support: 'Suporte', auditor: 'Auditor' };
const statusLabels: Record<string, string> = { active: 'Ativo', suspended: 'Suspenso', removed: 'Removido' };
const permissionLabels = new Map<string, string>(permissionGroups.flatMap((group) => group.permissions.map(([permission, label]) => [permission, label] as const)));
const roleFilters = [
  { value: 'all', label: 'Todos' },
  { value: 'owner', label: 'Owner' },
  { value: 'developer', label: 'Developer' },
  { value: 'support', label: 'Suporte' },
  { value: 'auditor', label: 'Auditor' },
] as const;
type RoleFilter = (typeof roleFilters)[number]['value'];
type QuickAction = 'suspend' | 'reactivate';

export function StaffPage() {
  const [draft, setDraft] = useState<Draft | null>(null);
  const [confirming, setConfirming] = useState(false);
  const [quickAction, setQuickAction] = useState<QuickAction | null>(null);
  const [permissionDraft, setPermissionDraft] = useState<PermissionDraft | null>(null);
  const [confirmingPermissions, setConfirmingPermissions] = useState(false);
  const [memberSearch, setMemberSearch] = useState('');
  const [memberRole, setMemberRole] = useState<RoleFilter>('all');
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const { user, profile, can } = useAuth();
  const canManage = can('staff.manage');
  const query = useQuery({
    queryKey: ['internal-staff', user?.id, profile?.role],
    queryFn: async () => {
      const { data, error } = await supabase
        .from('internal_staff')
        .select('user_id,role,status,display_name,created_at,updated_at')
        .order('created_at');
      if (error) throw error;
      return data satisfies StaffRow[];
    },
  });
  const mutation = useAdministrativeMutation<{ draft: Draft; reason: string }, unknown>({
    mutationFn: async (input, operationId) => {
      const { data, error } = await supabase.rpc('manage_internal_staff', {
        p_user_id: input.draft.userId,
        p_role: input.draft.role,
        p_status: input.draft.status,
        p_reason: input.reason,
        p_operation_id: operationId,
      });
      if (error) throw error;
      return data;
    },
    invalidate: [['internal-staff'], ['audit-timeline']],
  });
  const permissionOverrides = useQuery({
    queryKey: ['internal-staff-permission-overrides', user?.id, profile?.role],
    queryFn: async () => {
      const { data, error } = await (supabase.rpc as (fn: string, args?: Record<string, never>) => PromiseLike<{
        data: Array<{ staff_user_id: string; permission: InternalPermission; effect: PermissionEffect }> | null;
        error: { message: string } | null;
      }>)('list_internal_staff_permission_overrides');
      if (error) throw error;
      return data ?? [];
    },
    enabled: canManage,
  });
  const permissionMutation = useAdministrativeMutation<{ draft: PermissionDraft; reason: string }, unknown>({
    mutationFn: async (input, operationId) => {
      const entries = Object.entries(input.draft.overrides) as Array<[InternalPermission, PermissionEffect]>;
      const { data, error } = await (supabase.rpc as (fn: string, args: Record<string, unknown>) => PromiseLike<{ data: unknown; error: { message: string } | null }>)('manage_internal_staff_permissions', {
        p_user_id: input.draft.userId,
        p_grants: entries.filter(([, effect]) => effect === 'grant').map(([permission]) => permission),
        p_revokes: entries.filter(([, effect]) => effect === 'revoke').map(([permission]) => permission),
        p_reason: input.reason,
        p_operation_id: operationId,
      });
      if (error) throw error;
      return data;
    },
    invalidate: [['internal-staff-permission-overrides'], ['audit-timeline']],
  });

  const rows = useMemo(() => query.data ?? [], [query.data]);
  const filteredRows = useMemo(() => {
    const search = memberSearch.trim().toLocaleLowerCase('pt-BR');
    return rows.filter((member) => (!search || `${member.display_name ?? ''} ${member.user_id}`.toLocaleLowerCase('pt-BR').includes(search))
      && (memberRole === 'all' || member.role === memberRole));
  }, [memberRole, memberSearch, rows]);
  const stats = useMemo(() => staffStats(rows), [rows]);
  const ownerNames = rows.filter((row) => row.role === 'owner').map((row) => row.display_name).filter(Boolean).join(', ');
  const selected = rows.find((row) => row.user_id === selectedId) ?? null;
  const selectedOverrides = (permissionOverrides.data ?? []).filter((item) => item.staff_user_id === selected?.user_id);

  function openNewMember() {
    setDraft({ userId: '', role: 'developer', status: 'active' });
    setQuickAction(null);
    setConfirming(false);
  }

  function openQuickAction(member: StaffRow, action: QuickAction) {
    setDraft({ userId: member.user_id, role: member.role, status: action === 'suspend' ? 'suspended' : 'active' });
    setQuickAction(action);
    setConfirming(true);
  }

  function closeConfirmation() {
    setConfirming(false);
    if (quickAction) {
      setQuickAction(null);
      setDraft(null);
    }
  }

  // Sem as exceções atuais o diálogo abriria vazio e salvar apagaria todas.
  function openPermissions(member: StaffRow) {
    if (!permissionOverrides.isSuccess) return;
    const overrides = Object.fromEntries(
      (permissionOverrides.data ?? [])
        .filter((item) => item.staff_user_id === member.user_id)
        .map((item) => [item.permission, item.effect]),
    ) as PermissionDraft['overrides'];
    setPermissionDraft({ userId: member.user_id, displayName: member.display_name, role: member.role, overrides });
    setConfirmingPermissions(false);
  }

  const selectedName = selected?.display_name || 'Sem nome cadastrado';

  return (
    <section className="page-stack">
      {permissionOverrides.isError && (
        <p role="alert" className="rounded-lg border border-destructive/20 bg-destructive-soft px-3 py-2 text-sm text-foreground">
          Não foi possível carregar as permissões individuais. A edição fica bloqueada até recarregar.
        </p>
      )}

      <form
        id="staff-create-form"
        className="hidden"
        onSubmit={(event) => {
          event.preventDefault();
          openNewMember();
        }}
      />

      <PageHeader
        title="Pessoas e acessos"
        description="Equipe interna TCS · papéis, permissões e estado de acesso"
        actions={canManage ? (
          <Button className="sm:hidden" onClick={openNewMember}>
            <Plus />
            Adicionar membro
          </Button>
        ) : undefined}
      />

      <AsyncBoundary
        loading={query.isLoading}
        error={query.error}
        onRetry={() => void query.refetch()}
        empty={Boolean(query.data && !query.data.length)}
        emptyTitle="Sem equipe interna"
        emptyDescription="Nenhum perfil interno foi cadastrado."
      >
        <ConsoleKpiGrid label="Resumo da equipe">
          <ConsoleKpi label="Ativos" value={stats.active} hint="Com acesso ao console" icon={CheckCircle2} tone="success" />
          <ConsoleKpi label="Owners" value={stats.owner} hint={ownerNames || 'Sem nome cadastrado'} icon={KeyRound} tone="info" />
          <ConsoleKpi label="Developers" value={stats.developer} hint="Podem solicitar build" icon={SquareTerminal} tone="info" />
          <ConsoleKpi label="Suspensos" value={stats.suspended + stats.removed} hint="Sem acesso até revisão" icon={Lock} tone="danger" />
        </ConsoleKpiGrid>

        <div className="flex flex-col items-start gap-5 xl:flex-row">
          <div className="w-full min-w-0 flex-1 space-y-3">
            <ConsoleSectionHeader title="Diretório">
              <label className="relative sm:w-60">
                <span className="sr-only">Buscar por nome ou ID</span>
                <Search className="pointer-events-none absolute left-2.5 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" aria-hidden="true" />
                <Input className="h-9 pl-8" value={memberSearch} onChange={(event) => setMemberSearch(event.target.value)} placeholder="Buscar por nome ou ID" />
              </label>
              <ConsoleSegmented label="Filtrar por papel" value={memberRole} options={roleFilters} onChange={setMemberRole} />
            </ConsoleSectionHeader>

            <div className="overflow-hidden rounded-lg border border-border bg-card">
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead className="h-[34px] pl-4">Pessoa</TableHead>
                    <TableHead className="hidden h-[34px] whitespace-nowrap sm:table-cell">Papel</TableHead>
                    <TableHead className="h-[34px]">Situação</TableHead>
                    <TableHead className="hidden h-[34px] pr-4 text-right md:table-cell">Desde</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {filteredRows.map((member) => (
                    <TableRow
                      key={member.user_id}
                      data-state={member.user_id === selectedId ? 'selected' : undefined}
                      className="cursor-pointer data-[state=selected]:bg-accent"
                      onClick={() => setSelectedId(member.user_id)}
                    >
                      <TableCell className="w-full max-w-0 py-2 pl-4">
                        <div className="flex min-w-0 items-center gap-2.5">
                          <span aria-hidden="true" className={cn('grid h-8 w-8 shrink-0 place-items-center rounded-full text-[13px] font-semibold', member.role === 'owner' ? 'bg-primary text-primary-foreground' : 'bg-info-soft text-info')}>
                            {initials(member.display_name)}
                          </span>
                          <div className="min-w-0">
                            <button
                              type="button"
                              className="block max-w-full truncate text-left font-medium outline-none hover:underline focus-visible:underline"
                              aria-pressed={member.user_id === selectedId}
                              onClick={(event) => { event.stopPropagation(); setSelectedId(member.user_id); }}
                            >
                              {member.display_name || 'Sem nome cadastrado'}
                            </button>
                            <p className="truncate text-[13px] text-muted-foreground">
                              <span className="sm:hidden">{roleLabels[member.role] ?? member.role}</span>
                              <span className="hidden sm:inline">Atualizado em {formatDate(member.updated_at)}</span>
                            </p>
                          </div>
                        </div>
                      </TableCell>
                      <TableCell className="hidden whitespace-nowrap py-2 sm:table-cell">{roleLabels[member.role] ?? member.role}</TableCell>
                      <TableCell className="py-2 pr-4 md:pr-2"><ConsoleStatus tone={statusTone(member.status)}>{statusLabels[member.status] ?? member.status}</ConsoleStatus></TableCell>
                      <TableCell className="hidden whitespace-nowrap py-2 pr-4 text-right tabular-nums md:table-cell">{formatDate(member.created_at)}</TableCell>
                    </TableRow>
                  ))}
                  {filteredRows.length === 0 && (
                    <TableRow>
                      <TableCell colSpan={4} className="py-8 text-center text-muted-foreground">Nenhuma pessoa corresponde aos filtros.</TableCell>
                    </TableRow>
                  )}
                </TableBody>
              </Table>
              <p className="border-t border-border px-4 py-2.5 text-[13px] text-muted-foreground">
                {filteredRows.length} de {rows.length} {rows.length === 1 ? 'pessoa' : 'pessoas'} · mudanças em Owner ou Developer são de alto risco: exigem a sua senha e justificativa auditada.
              </p>
            </div>
          </div>

          {selected && (
            <Inspector
              title="Gerenciar membro"
              onClose={() => setSelectedId(null)}
              footer={canManage ? (
                <>
                  <Button size="sm" variant="outline" onClick={() => { setDraft({ userId: selected.user_id, role: selected.role, status: selected.status }); setQuickAction(null); setConfirming(false); }}>
                    Alterar papel
                  </Button>
                  <Button size="sm" variant="outline" disabled={!permissionOverrides.isSuccess} onClick={() => openPermissions(selected)}>
                    Permissões
                  </Button>
                  {selected.status === 'active' ? (
                    <Button size="sm" variant="outline" className="text-destructive hover:text-destructive" onClick={() => openQuickAction(selected, 'suspend')}>
                      Suspender acesso
                    </Button>
                  ) : (
                    <Button size="sm" variant="outline" onClick={() => openQuickAction(selected, 'reactivate')}>
                      Reativar acesso
                    </Button>
                  )}
                </>
              ) : undefined}
            >
              <InspectorSection>
                <div className="flex items-center gap-3">
                  <span aria-hidden="true" className={cn('grid h-[52px] w-[52px] shrink-0 place-items-center rounded-full text-lg font-semibold', selected.role === 'owner' ? 'bg-primary text-primary-foreground' : 'bg-info-soft text-info')}>
                    {initials(selected.display_name)}
                  </span>
                  <div className="min-w-0">
                    <p className="truncate text-[17px] font-semibold">{selectedName}</p>
                  </div>
                </div>
              </InspectorSection>
              <InspectorSection>
                <dl className="space-y-2">
                  <InspectorField label="Situação"><ConsoleStatus tone={statusTone(selected.status)}>{statusLabels[selected.status] ?? selected.status}</ConsoleStatus></InspectorField>
                  <InspectorField label="Papel base">{roleLabels[selected.role] ?? selected.role}</InspectorField>
                  <InspectorField label="Desde">{formatDate(selected.created_at)}</InspectorField>
                  <InspectorField label="Atualizado">{formatDate(selected.updated_at)}</InspectorField>
                </dl>
              </InspectorSection>
              {canManage && (
                <InspectorSection title="Concessões individuais">
                  {permissionOverrides.isSuccess ? (
                    selectedOverrides.length ? (
                      <ul className="space-y-1.5 text-sm">
                        {selectedOverrides.map((item) => (
                          <li key={item.permission} className="flex items-baseline justify-between gap-3">
                            <span className="min-w-0 truncate">{permissionLabels.get(item.permission) ?? item.permission}</span>
                            <span className="shrink-0 text-[13px] text-muted-foreground">{item.effect === 'grant' ? 'Concedida' : 'Retirada'}</span>
                          </li>
                        ))}
                      </ul>
                    ) : (
                      <p className="text-sm text-muted-foreground">Herda apenas o papel base.</p>
                    )
                  ) : (
                    <p className="text-sm text-muted-foreground">Carregando concessões…</p>
                  )}
                </InspectorSection>
              )}
            </Inspector>
          )}
        </div>
      </AsyncBoundary>

      <StaffDraftDialog
        draft={draft}
        open={Boolean(draft && !confirming)}
        onChange={setDraft}
        onClose={() => setDraft(null)}
        onContinue={() => setConfirming(true)}
      />
      {draft && (
        <HighRiskDialog
          open={confirming}
          title={quickAction === 'suspend' ? 'Suspender acesso?' : quickAction === 'reactivate' ? 'Reativar acesso?' : 'Confirmar alteração de acesso'}
          description={quickAction === 'suspend'
            ? `${selectedName} perde o acesso ao console agora. Dá para reativar depois. A mudança exige a sua senha e fica registrada na auditoria.`
            : quickAction === 'reactivate'
              ? `${selectedName} volta a ter acesso ao console com o papel ${roleLabels[draft.role] ?? draft.role}. A mudança exige a sua senha e fica registrada na auditoria.`
              : 'A alteração exige a sua senha e será registrada na auditoria com estado anterior e posterior, horário e justificativa.'}
          confirmLabel={quickAction === 'suspend' ? 'Suspender' : quickAction === 'reactivate' ? 'Reativar' : 'Salvar membro'}
          onClose={closeConfirmation}
          onConfirm={async (reason) => {
            const result = await mutation.mutateAsync({ draft, reason });
            if (!result.ok) throw new Error(result.error);
            setConfirming(false);
            setQuickAction(null);
            setDraft(null);
          }}
        />
      )}
      <StaffPermissionDialog
        draft={permissionDraft}
        open={Boolean(permissionDraft && !confirmingPermissions)}
        onChange={setPermissionDraft}
        onClose={() => setPermissionDraft(null)}
        onContinue={() => setConfirmingPermissions(true)}
      />
      {permissionDraft && (
        <HighRiskDialog
          open={confirmingPermissions}
          title="Confirmar alteração de permissões"
          description="As permissões efetivas serão recalculadas no servidor. A mudança exige a sua senha, justificativa e registro de auditoria."
          confirmLabel="Salvar permissões"
          onClose={() => setConfirmingPermissions(false)}
          onConfirm={async (reason) => {
            const result = await permissionMutation.mutateAsync({ draft: permissionDraft, reason });
            if (!result.ok) throw new Error(result.error);
            setConfirmingPermissions(false);
            setPermissionDraft(null);
          }}
        />
      )}
    </section>
  );
}

function statusTone(status: string): 'green' | 'red' | 'gray' {
  if (status === 'active') return 'green';
  if (status === 'suspended') return 'red';
  return 'gray';
}

function StaffPermissionDialog({
  draft,
  open,
  onChange,
  onClose,
  onContinue,
}: {
  draft: PermissionDraft | null;
  open: boolean;
  onChange: (draft: PermissionDraft) => void;
  onClose: () => void;
  onContinue: () => void;
}) {
  const [search, setSearch] = useState('');
  const [groupFilter, setGroupFilter] = useState('all');
  if (!draft) return null;
  const currentDraft = draft;
  const normalizedSearch = search.trim().toLocaleLowerCase('pt-BR');
  const visibleGroups = permissionGroups.map((group) => ({
    ...group,
    permissions: group.permissions.filter(([permission, label]) => (!normalizedSearch || `${permission} ${label} ${permissionDescriptions[permission] ?? ''}`.toLocaleLowerCase('pt-BR').includes(normalizedSearch))),
  })).filter((group) => (groupFilter === 'all' || group.label === groupFilter) && group.permissions.length > 0);
  const grants = Object.values(currentDraft.overrides).filter((effect) => effect === 'grant').length;
  const revokes = Object.values(currentDraft.overrides).filter((effect) => effect === 'revoke').length;
  function setEffect(permission: InternalPermission, value: string) {
    const overrides = { ...currentDraft.overrides };
    if (value === 'inherit') delete overrides[permission];
    else overrides[permission] = value as PermissionEffect;
    onChange({ ...currentDraft, overrides });
  }
  return (
    <Dialog open={open} onOpenChange={(nextOpen) => !nextOpen && onClose()}>
      <DialogContent className="max-h-[92vh] max-w-3xl overflow-y-auto">
        <DialogHeader>
          <DialogTitle>Permissões de {currentDraft.displayName || 'membro interno'}</DialogTitle>
          <DialogDescription>
            O papel {currentDraft.role} continua sendo a base. As opções abaixo criam apenas exceções individuais, com auditoria.
          </DialogDescription>
        </DialogHeader>
        <div className="grid gap-3 sm:grid-cols-3">
          <div className="rounded-xl border bg-secondary/25 p-3"><p className="text-xs text-muted-foreground">Papel base</p><p className="mt-1 text-sm font-semibold capitalize">{currentDraft.role}</p></div>
          <div className="rounded-xl border bg-success-soft p-3"><p className="text-xs text-muted-foreground">Concessões individuais</p><p className="mt-1 text-lg font-semibold">{grants}</p></div>
          <div className="rounded-xl border bg-destructive-soft p-3"><p className="text-xs text-muted-foreground">Bloqueios individuais</p><p className="mt-1 text-lg font-semibold">{revokes}</p></div>
        </div>
        <div className="mt-4 rounded-xl border bg-secondary/20 p-3 text-xs leading-5 text-muted-foreground"><SlidersHorizontal className="mr-2 inline h-4 w-4 text-primary" />Ativar um módulo para a organização define o que ela pode usar. Uma permissão individual define quem, dentro desse escopo, pode visualizar ou administrar o recurso.</div>
        <div className="mt-4 grid gap-2 sm:grid-cols-[minmax(0,1fr)_220px]">
          <label className="relative"><span className="sr-only">Filtrar permissões</span><Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" /><Input className="pl-9" value={search} onChange={(event) => setSearch(event.target.value)} placeholder="Buscar permissão ou impacto" /></label>
          <Select value={groupFilter} onValueChange={setGroupFilter}><SelectTrigger aria-label="Filtrar por grupo"><SelectValue /></SelectTrigger><SelectContent><SelectItem value="all">Todos os grupos</SelectItem>{permissionGroups.map((group) => <SelectItem key={group.label} value={group.label}>{group.label}</SelectItem>)}</SelectContent></Select>
        </div>
        <div className="mt-6 space-y-6">
          {visibleGroups.map((group) => (
            <section key={group.label} className="space-y-3">
              <h3 className="text-sm font-semibold">{group.label}</h3>
              <div className="divide-y rounded-lg border">
                {group.permissions.map(([permission, label]) => (
                  <div key={permission} className="grid gap-3 p-3 sm:grid-cols-[minmax(0,1fr)_180px] sm:items-center">
                    <div>
                      <p className="text-sm font-medium">{label}</p>
                      <p className="mt-1 text-xs leading-5 text-muted-foreground">{permissionDescriptions[permission] ?? 'Controla o acesso a esta ação dentro do console interno.'}</p>
                      <p className="mt-0.5 font-mono text-[11px] text-muted-foreground">{permission}</p>
                    </div>
                    <Select value={currentDraft.overrides[permission] ?? 'inherit'} onValueChange={(value) => setEffect(permission, value)}>
                      <SelectTrigger aria-label={`Estado de ${label}`}><SelectValue /></SelectTrigger>
                      <SelectContent>
                        <SelectItem value="inherit">Herdar papel</SelectItem>
                        <SelectItem value="grant">Conceder</SelectItem>
                        <SelectItem value="revoke">Remover</SelectItem>
                      </SelectContent>
                    </Select>
                  </div>
                ))}
              </div>
            </section>
          ))}
          {visibleGroups.length === 0 && <div className="rounded-xl border border-dashed p-6 text-center text-sm text-muted-foreground">Nenhuma permissão corresponde ao filtro.</div>}
        </div>
        <DialogFooter>
          <Button variant="outline" onClick={onClose}>Cancelar</Button>
          <Button onClick={onContinue}><ShieldCheck />Revisar alteração</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

function StaffDraftDialog({
  draft,
  open,
  onChange,
  onClose,
  onContinue,
}: {
  draft: Draft | null;
  open: boolean;
  onChange: (draft: Draft) => void;
  onClose: () => void;
  onContinue: () => void;
}) {
  if (!draft) return null;
  const valid = /^[0-9a-f-]{36}$/i.test(draft.userId);
  return (
    <Dialog open={open} onOpenChange={(nextOpen) => !nextOpen && onClose()}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Gerenciar membro</DialogTitle>
          <DialogDescription>
            Vincule um usuário autenticado a um papel interno e defina o estado de acesso.
          </DialogDescription>
        </DialogHeader>
        <div className="space-y-4">
          <div className="space-y-2">
            <Label htmlFor="staff-user-id">User ID do Supabase Auth</Label>
            <Input
              id="staff-user-id"
              value={draft.userId}
              onChange={(event) => onChange({ ...draft, userId: event.target.value })}
              className="font-mono text-xs"
            />
          </div>
          <div className="space-y-2">
            <Label htmlFor="staff-role">Papel</Label>
            <select
              id="staff-role"
              value={draft.role}
              onChange={(event) => onChange({ ...draft, role: event.target.value })}
              className="h-11 w-full rounded-lg border bg-background px-3 text-sm"
            >
              <option value="owner">Owner</option>
              <option value="developer">Developer</option>
              <option value="support">Suporte</option>
              <option value="auditor">Auditor</option>
            </select>
          </div>
          <div className="space-y-2">
            <Label htmlFor="staff-status">Status</Label>
            <select
              id="staff-status"
              value={draft.status}
              onChange={(event) => onChange({ ...draft, status: event.target.value })}
              className="h-11 w-full rounded-lg border bg-background px-3 text-sm"
            >
              <option value="active">Ativo</option>
              <option value="suspended">Suspenso</option>
              <option value="removed">Removido</option>
            </select>
          </div>
        </div>
        <DialogFooter>
          <Button variant="outline" onClick={onClose}>Cancelar</Button>
          <Button disabled={!valid} onClick={onContinue}>
            <ShieldCheck />
            Continuar
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

function staffStats(rows: StaffRow[]) {
  return {
    total: rows.length,
    owner: rows.filter((row) => row.role === 'owner').length,
    developer: rows.filter((row) => row.role === 'developer').length,
    active: rows.filter((row) => row.status === 'active').length,
    suspended: rows.filter((row) => row.status === 'suspended').length,
    removed: rows.filter((row) => row.status === 'removed').length,
  };
}

function initials(value: string | null) {
  return value
    ?.split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((part) => part[0])
    .join('')
    .toUpperCase() || '—';
}

function formatDate(value: string) {
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? '—' : date.toLocaleDateString('pt-BR', { day: '2-digit', month: 'short', year: 'numeric' });
}
