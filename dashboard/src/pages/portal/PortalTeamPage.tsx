import { useMemo, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { ChevronRight, Search, UserRoundPlus, X } from 'lucide-react';
import { Link } from 'react-router-dom';
import { PageHeader } from '@/components/domain/PageHeader';
import { PortalAvatar, PortalListCard, PortalListEmpty, PortalSegmented } from '@/components/portal/PortalKit';
import { Badge, type BadgeProps } from '@/components/ui/Badge';
import { Button } from '@/components/ui/Button';
import { Inspector, InspectorField, InspectorSection } from '@/components/ui/Inspector';
import { Input } from '@/components/ui/Input';
import { usePortalAuth } from '@/contexts/PortalAuthContext';
import { fetchPortalWorkspace, portalRestrictionMessage } from '@/lib/portal';
import { cn } from '@/lib/utils';
import { useAsyncTimeout } from '@/pages/portal/useAsyncTimeout';
import { countAgentInspections, startOfDay } from '@/pages/portal/portalHomeData';

type StatusFilter = 'active' | 'invited' | 'suspended' | 'removed' | 'all';

const statusFilters: ReadonlyArray<{ value: StatusFilter; label: string }> = [
  { value: 'active', label: 'Ativos' },
  { value: 'invited', label: 'Convidados' },
  { value: 'suspended', label: 'Suspensos' },
  { value: 'removed', label: 'Removidos' },
  { value: 'all', label: 'Todos' },
];

const emptyCopy: Record<StatusFilter, string> = {
  active: 'Ninguém ativo com estes filtros.',
  invited: 'Convites aceitos aparecem aqui até a pessoa entrar pela primeira vez.',
  suspended: 'Pessoas suspensas aparecem aqui, com o registro na auditoria.',
  removed: 'Pessoas removidas aparecem aqui, com o registro na auditoria.',
  all: 'Nenhuma pessoa corresponde aos filtros.',
};

export function PortalTeamPage() {
  const { access, can } = usePortalAuth();
  const [search, setSearch] = useState('');
  const [role, setRole] = useState('all');
  const [status, setStatus] = useState<StatusFilter>('active');
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const query = useQuery({
    queryKey: ['portal', 'workspace', 'equipe', access?.userId, access?.accountKind, access?.organizationId ?? null],
    queryFn: () => fetchPortalWorkspace('equipe'),
  });
  const mayManage = can('team.manage') && Boolean(access?.creationAllowed);
  const mayInvite = can('invite.agent') || can('invite.manage');
  const all = useMemo(() => query.data?.items ?? [], [query.data?.items]);
  const counts = useMemo(() => all.reduce<Record<string, number>>((acc, item) => {
    const key = String(item.status);
    acc[key] = (acc[key] ?? 0) + 1;
    return acc;
  }, {}), [all]);
  const items = useMemo(() => {
    const term = search.trim().toLocaleLowerCase('pt-BR');
    return all.filter((item) => {
      if (role !== 'all' && String(item.subtitle) !== role) return false;
      if (status !== 'all' && String(item.status) !== status) return false;
      return !term || [item.title, roleLabel(String(item.subtitle)), statusLabel(String(item.status))].some((value) => String(value ?? '').toLocaleLowerCase('pt-BR').includes(term));
    });
  }, [all, role, search, status]);
  const timedOut = useAsyncTimeout(query.isLoading);
  const failed = query.isError || (query.isLoading && timedOut);
  const selected = items.find((item) => String(item.id) === selectedId) ?? null;
  const filtered = search.trim() !== '' || role !== 'all';
  const selectedUserId = selected && typeof selected.user_id === 'string' && selected.user_id ? selected.user_id : null;
  // Vistorias da pessoa em 30 dias: contagem exata em `vistorias` pela RLS do portal; sem ela, o campo some.
  const selectedCountQuery = useQuery({
    queryKey: ['portal', 'member-inspections-30d', access?.userId, access?.organizationId ?? null, selectedUserId],
    queryFn: () => countAgentInspections(selectedUserId ?? '', startOfDay(new Date(), -29)),
    enabled: can('inspection.read') && Boolean(selectedUserId),
  });
  const selectedCount = typeof selectedCountQuery.data === 'number' ? selectedCountQuery.data : null;
  const description = query.data
    ? `${access?.organizationName ? `${access.organizationName} · ` : ''}${all.length} ${all.length === 1 ? 'pessoa' : 'pessoas'}, ${counts.active ?? 0} ${(counts.active ?? 0) === 1 ? 'ativa' : 'ativas'}`
    : 'Pessoas da organização, papéis e situação de acesso.';

  function actionLabel(item: Record<string, unknown>) {
    return mayManage && String(item.user_id) !== access?.userId ? 'Gerenciar' : 'Visualizar';
  }

  return (
    <div className="page-stack mx-auto max-w-[1180px]">
      <PageHeader
        title="Equipe"
        description={description}
        actions={mayInvite ? (
          <Button asChild>
            <Link to="/portal/municipal/convites"><UserRoundPlus aria-hidden="true" />Convidar pessoa</Link>
          </Button>
        ) : undefined}
      />
      {can('team.manage') && !access?.creationAllowed && <p className="rounded-lg border border-warning/30 bg-warning-soft p-3 text-sm" role="status">Gestão em consulta: {portalRestrictionMessage(access?.restrictionCause ?? null)}</p>}

      <div className="flex flex-col gap-2 lg:flex-row lg:items-center">
        <PortalSegmented
          label="Situação"
          value={status}
          onChange={(value) => { setStatus(value); setSelectedId(null); }}
          options={statusFilters.map((option) => ({ ...option, count: option.value === 'all' ? all.length : counts[option.value] ?? 0 }))}
          className="w-full lg:max-w-[600px]"
        />
        <span className="hidden flex-1 lg:block" />
        <div className="flex gap-2">
          <label className="relative min-w-0 flex-1 lg:w-56 lg:flex-none">
            <span className="sr-only">Buscar pessoa</span>
            <Search className="pointer-events-none absolute left-2.5 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" aria-hidden="true" />
            <Input className="h-9 pl-8 pr-9 max-sm:h-11" value={search} onChange={(event) => setSearch(event.target.value)} placeholder="Buscar pessoa" />
            {search && <Button type="button" variant="ghost" size="icon" onClick={() => setSearch('')} className="absolute right-1 top-1/2 h-8 w-8 -translate-y-1/2" aria-label="Limpar busca"><X className="h-4 w-4" /></Button>}
          </label>
          <label className="shrink-0">
            <span className="sr-only">Filtrar por papel</span>
            <select className="h-9 rounded-lg border border-border bg-card px-2.5 text-sm max-sm:h-11" value={role} onChange={(event) => setRole(event.target.value)}>
              <option value="all">Todos os papéis</option>
              <option value="master">Master</option>
              <option value="admin">Administrador</option>
              <option value="supervisor">Supervisor</option>
              <option value="agent">Agente</option>
            </select>
          </label>
        </div>
      </div>

      <div className="flex flex-col gap-4 xl:flex-row xl:items-start">
        <PortalListCard
          className="min-w-0 flex-1"
          footer={query.data && !failed ? `${items.length} ${items.length === 1 ? 'pessoa' : 'pessoas'} nesta lista` : undefined}
        >
          <div role="table" aria-label="Pessoas da organização">
            <div role="row" className="hidden h-[34px] items-center gap-4 border-b border-border px-4 text-xs font-semibold text-muted-foreground sm:flex">
              <span role="columnheader" className="min-w-0 flex-1">Pessoa</span>
              <span role="columnheader" className="w-32 shrink-0">Papel</span>
              <span role="columnheader" className="w-28 shrink-0">Situação</span>
              <span role="columnheader" className="w-28 shrink-0 text-right"><span className="sr-only">Ação</span></span>
            </div>
            {items.map((item) => {
              const id = String(item.id);
              const name = String(item.title);
              const isSelf = String(item.user_id) === access?.userId;
              return (
                <div
                  role="row"
                  key={id}
                  onClick={() => setSelectedId(id === selectedId ? null : id)}
                  className={cn('flex min-h-12 cursor-pointer flex-wrap items-center gap-x-4 gap-y-1 border-b border-border px-4 py-1.5 text-sm transition-colors last:border-b-0 hover:bg-muted/60 sm:flex-nowrap', id === selectedId && 'bg-muted')}
                >
                  <span role="cell" className="flex min-w-0 flex-1 items-center gap-3">
                    <PortalAvatar name={name} size={32} />
                    <span className="min-w-0">
                      <button
                        type="button"
                        onClick={(event) => { event.stopPropagation(); setSelectedId(id === selectedId ? null : id); }}
                        aria-pressed={id === selectedId}
                        aria-label={`Ver resumo de ${name}`}
                        className="block max-w-full truncate rounded text-left font-medium outline-none focus-visible:ring-2 focus-visible:ring-ring"
                      >
                        {name}
                      </button>
                      <span className="block text-[13px] text-muted-foreground sm:hidden">{roleLabel(String(item.subtitle))} · {statusLabel(String(item.status))}{isSelf ? ' · seu acesso' : ''}</span>
                      {isSelf && <span className="hidden text-[13px] text-muted-foreground sm:block">Seu acesso</span>}
                    </span>
                  </span>
                  <span role="cell" className="w-32 shrink-0 truncate text-muted-foreground max-sm:hidden">{roleLabel(String(item.subtitle))}</span>
                  <span role="cell" className="w-28 shrink-0 max-sm:hidden"><Badge variant={statusVariant(String(item.status))}>{statusLabel(String(item.status))}</Badge></span>
                  <span role="cell" className="shrink-0 text-right sm:w-28">
                    <Button asChild variant="ghost" size="sm" className="text-primary" onClick={(event) => event.stopPropagation()}>
                      <Link to={`/portal/municipal/equipe/${id}`}>{actionLabel(item)}<ChevronRight aria-hidden="true" /></Link>
                    </Button>
                  </span>
                </div>
              );
            })}
          </div>
          {query.isLoading && !timedOut && <p className="px-4 py-10 text-center text-sm text-muted-foreground" role="status">Carregando equipe…</p>}
          {failed && (
            <div className="space-y-3 px-4 py-10 text-center text-sm" role="alert">
              <p className="font-semibold text-destructive">Não foi possível carregar a equipe.</p>
              <Button variant="outline" size="sm" onClick={() => void query.refetch()}>Tentar novamente</Button>
            </div>
          )}
          {query.data && !failed && items.length === 0 && (
              <PortalListEmpty
                title={filtered ? 'Nenhuma pessoa encontrada' : 'Ninguém nesta situação'}
                description={filtered ? 'Revise a busca ou o papel escolhido.' : emptyCopy[status]}
              />
          )}
        </PortalListCard>

        {selected && (
          <Inspector
            title="Resumo da pessoa"
            onClose={() => setSelectedId(null)}
            footer={(
              <Button asChild size="sm">
                <Link to={`/portal/municipal/equipe/${String(selected.id)}`}>Abrir perfil completo</Link>
              </Button>
            )}
          >
            <div className="flex flex-col items-center px-4 py-5 text-center">
              <PortalAvatar name={String(selected.title)} size={56} />
              <p className="mt-3 text-[17px] font-semibold leading-[22px]">{String(selected.title)}</p>
              <p className="mt-0.5 text-[13px] text-muted-foreground">{roleLabel(String(selected.subtitle))}</p>
              <Badge className="mt-2" variant={statusVariant(String(selected.status))}>{statusLabel(String(selected.status))}</Badge>
            </div>
            <InspectorSection title="Acesso">
              <dl className="space-y-2">
                <InspectorField label="Papel">{roleLabel(String(selected.subtitle))}</InspectorField>
                <InspectorField label="Situação">{statusLabel(String(selected.status))}</InspectorField>
              </dl>
            </InspectorSection>
            {selectedCount !== null && (
              <InspectorSection title="Atividade">
                <dl className="space-y-2">
                  <InspectorField label="Vistorias (30 d)">{selectedCount.toLocaleString('pt-BR')}</InspectorField>
                </dl>
              </InspectorSection>
            )}
            <InspectorSection>
              <p className="text-[13px] leading-5 text-muted-foreground">Papel, situação e permissões são alterados no perfil completo, com justificativa registrada na auditoria.</p>
            </InspectorSection>
          </Inspector>
        )}
      </div>
    </div>
  );
}

function statusVariant(value: string): BadgeProps['variant'] {
  return ({ active: 'success', invited: 'info', suspended: 'warning', removed: 'destructive' } as Record<string, BadgeProps['variant']>)[value] ?? 'secondary';
}

export function roleLabel(value: string) { return ({ master: 'Master', admin: 'Administrador', supervisor: 'Supervisor', agent: 'Agente' } as Record<string, string>)[value] ?? value; }
export function statusLabel(value: string) { return ({ active: 'Ativo', suspended: 'Suspenso', removed: 'Removido', invited: 'Convidado' } as Record<string, string>)[value] ?? value; }
