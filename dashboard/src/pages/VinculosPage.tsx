import { useState } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { Link } from 'react-router-dom';
import { AccountPanel, type Destination } from '@/components/accountLinks/AccountPanel';
import { AccessSheet, AssignSheet, BackfillSheet, LinkSheet, NativeSelect, PromoteSheet, StatusSheet } from '@/components/accountLinks/sheets';
import { PageHeader } from '@/components/domain/PageHeader';
import { DataTable, EmptyState } from '@/components/ui/AsyncState';
import { Button } from '@/components/ui/Button';
import { Checkbox } from '@/components/ui/Checkbox';
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from '@/components/ui/Dialog';
import { Input } from '@/components/ui/Input';
import { PersonAvatar } from '@/components/ui/PersonAvatar';
import { Sym, type IconComponent } from '@/components/icons/TcsSymbols';
import { cn } from '@/lib/utils';
import { Skeleton } from '@/components/ui/Skeleton';
import { TableCell, TableRow } from '@/components/ui/Table';
import { useAuth } from '@/contexts/AuthContext';
import {
  ACCOUNT_LINKS_KEY,
  COUNTED_SITUATIONS,
  FILTER_ONLY,
  SITUATIONS,
  SITUATION_LABEL,
  SITUATION_TONE,
  useAccountLinksOverview,
  type AccountSituation,
  type LinkAccount,
  type MemberOrphans,
} from '@/hooks/useAccountLinks';

function lastUse(account: LinkAccount) {
  const latest = [account.last_sign_in_at, account.last_inspection_at]
    .filter((value): value is string => Boolean(value))
    .sort()
    .pop();
  if (!latest) return 'Nunca';
  const date = new Date(latest);
  const now = new Date();
  const time = date.toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' });
  if (date.toDateString() === now.toDateString()) return `Hoje, ${time}`;
  if (date.getFullYear() === now.getFullYear()) return `${date.toLocaleDateString('pt-BR', { day: '2-digit', month: '2-digit' })}, ${time}`;
  return date.toLocaleDateString('pt-BR');
}

/** Rótulos curtos dos contadores (prancha); o filtro e a tabela usam o nome completo. */
const COUNTER_LABEL: Partial<Record<AccountSituation, string>> = {
  individual_active: 'Individual ativo',
  individual_expired: 'Individual vencido',
};

const SITUATION_ICON: Record<string, { icon: IconComponent; tone: string }> = {
  unlinked: { icon: Sym.person, tone: 'text-tile-orange' },
  individual_active: { icon: Sym.person_badge, tone: 'text-tile-blue' },
  individual_expired: { icon: Sym.clock, tone: 'text-muted-foreground' },
  unapproved: { icon: Sym.lock, tone: 'text-tile-red' },
  internal: { icon: Sym.shield, tone: 'text-tile-blue' },
  test: { icon: Sym.flag, tone: 'text-muted-foreground' },
};

const inScope = (account: LinkAccount) => !FILTER_ONLY.includes(account.situation);

export function VinculosPage() {
  const { can, profile } = useAuth();
  // O servidor só deixa o proprietário gerar chaves individuais.
  const canCreateKey = profile?.role === 'owner';
  const permissions = {
    write: can('customer.write'),
    grant: can('commercial.write') || canCreateKey,
    promote: can('staff.manage'),
  };
  const queryClient = useQueryClient();
  const overview = useAccountLinksOverview();
  const [situation, setSituation] = useState<'' | AccountSituation>('');
  const [city, setCity] = useState('');
  const [search, setSearch] = useState('');
  const [onlyDuplicates, setOnlyDuplicates] = useState(false);
  const [openId, setOpenId] = useState<string | null>(null);
  const [action, setAction] = useState<{ destination: Destination; account: LinkAccount } | null>(null);
  const [key, setKey] = useState<string | null>(null);

  const accounts = overview.data?.accounts ?? [];
  const organizations = overview.data?.organizations ?? [];
  const memberOrphans = overview.data?.member_orphans ?? [];
  const duplicated = accounts.filter((account) => account.duplicate_ids.length > 0);
  const scope = accounts.filter(inScope);
  const cities = [...new Set(scope.flatMap((account) => account.cities.map((item) => item.city)))]
    .sort((a, b) => a.localeCompare(b, 'pt-BR'));
  const term = search.trim().toLocaleLowerCase('pt-BR');
  const visible = (onlyDuplicates ? duplicated : accounts).filter((account) =>
    (onlyDuplicates || (situation ? account.situation === situation : inScope(account)))
    && (!city || account.cities.some((item) => item.city === city))
    && (!term || `${account.name} ${account.email ?? ''}`.toLocaleLowerCase('pt-BR').includes(term)));
  const filtered = Boolean(situation || city || term || onlyDuplicates);
  const open = accounts.find((account) => account.user_id === openId) ?? null;

  const refresh = () => queryClient.invalidateQueries({ queryKey: ACCOUNT_LINKS_KEY });
  const clearFilters = () => { setSituation(''); setCity(''); setSearch(''); setOnlyDuplicates(false); };
  const close = () => setAction(null);

  function select(destination: Destination) {
    if (!open) return;
    setAction({ destination, account: open });
    setOpenId(null);
  }

  const updatedAt = overview.dataUpdatedAt
    ? ` · atualizado às ${new Date(overview.dataUpdatedAt).toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' })}`
    : '';

  return (
    <section className="space-y-4">
      <PageHeader
        title="Vínculos"
        description={`Contas e vistorias fora de uma organização. Escolha o destino de cada uma; toda mudança pede senha e fica na auditoria${updatedAt}.`}
        actions={permissions.write || can('audit.read') ? <Button asChild variant="secondary"><Link to="/app/auditoria">Ver auditoria de vínculos</Link></Button> : undefined}
      />

      {overview.isLoading && (
        <div role="status" aria-label="Carregando contas" className="space-y-3">
          <div className="grid gap-3 sm:grid-cols-3 xl:grid-cols-6">
            {Array.from({ length: 6 }, (_, index) => <Skeleton key={index} className="h-20" />)}
          </div>
          {Array.from({ length: 8 }, (_, index) => <Skeleton key={index} className="h-10" />)}
        </div>
      )}

      {overview.error && (
        <div role="alert" className="rounded-lg border border-border bg-card p-6 text-center">
          <p className="font-semibold">Não foi possível carregar as contas</p>
          <p className="mt-1 text-sm text-muted-foreground">
            {overview.error.message}
            {(overview.error as Error & { code?: string }).code ? ` (${(overview.error as Error & { code?: string }).code})` : ''}
          </p>
          <Button type="button" variant="secondary" className="mt-4" onClick={() => void overview.refetch()}>Tentar de novo</Button>
        </div>
      )}

      {overview.data && (
        <>
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 xl:grid-cols-6" role="group" aria-label="Contadores">
            {COUNTED_SITUATIONS.map((value) => {
              const meta = SITUATION_ICON[value];
              const Icon = meta?.icon;
              return (
                <button
                  key={value}
                  type="button"
                  className={cn(
                    'flex min-h-[86px] flex-col items-start rounded-lg bg-card p-4 text-left shadow-card outline-none transition-shadow hover:shadow-[0_0_0_0.5px_rgba(0,0,0,0.06),0_4px_12px_rgba(0,0,0,0.06)] focus-visible:ring-2 focus-visible:ring-ring',
                    situation === value && 'ring-2 ring-primary',
                  )}
                  aria-pressed={situation === value}
                  onClick={() => { setOnlyDuplicates(false); setSituation(situation === value ? '' : value); }}
                >
                  <span className={cn('flex items-center gap-1.5 text-[13px] font-semibold leading-[18px]', meta?.tone ?? 'text-muted-foreground')}>
                    {Icon && <Icon className="!size-4 shrink-0" strokeWidth={2} aria-hidden="true" />}
                    {COUNTER_LABEL[value] ?? SITUATION_LABEL[value]}
                  </span>
                  <span className="mt-auto pt-1.5 font-rounded text-[28px] font-bold leading-[34px] tabular-nums">{accounts.filter((account) => account.situation === value).length}</span>
                </button>
              );
            })}
          </div>

          {duplicated.length > 0 && (
            <div className="flex flex-wrap items-center justify-between gap-3 rounded-lg bg-warning-soft px-4 py-3 text-sm text-foreground">
              <p className="flex items-start gap-2.5">
                <Sym.warn className="mt-px !size-[18px] shrink-0 text-tile-orange" strokeWidth={2} aria-hidden="true" />
                <span>
                  <strong className="font-semibold">Possíveis duplicatas.</strong>{' '}
                  {[...new Set(duplicated.map((account) => account.name))].slice(0, 3).map((name) => `${name} (${duplicated.filter((account) => account.name === name).length} ${duplicated.filter((account) => account.name === name).length === 1 ? 'conta' : 'contas'})`).join(', ')}
                  {' '}— confira antes de vincular.
                </span>
              </p>
              <Button type="button" size="sm" variant="secondary" aria-pressed={onlyDuplicates} onClick={() => setOnlyDuplicates((value) => !value)}>
                {onlyDuplicates ? 'Ver todas' : 'Ver só estas'}
              </Button>
            </div>
          )}

          <div className="flex flex-wrap items-center gap-2.5">
            <div className="relative w-full sm:w-[240px]">
              <Sym.search className="pointer-events-none absolute left-[9px] top-1/2 !size-[15px] -translate-y-1/2 text-muted-foreground" strokeWidth={2} aria-hidden="true" />
              <Input aria-label="Buscar por nome ou e-mail" placeholder="Nome ou e-mail" value={search} onChange={(event) => setSearch(event.target.value)} className="border-0 bg-fill/[0.12] pl-[30px]" />
            </div>
            <NativeSelect aria-label="Filtrar por cidade" value={city} onChange={(event) => setCity(event.target.value)} className="w-auto min-w-[180px] max-sm:w-full">
              <option value="">Todas as cidades</option>
              {cities.map((item) => (
                <option key={item} value={item}>{item} ({scope.filter((account) => account.cities.some((entry) => entry.city === item)).length})</option>
              ))}
            </NativeSelect>
            <NativeSelect aria-label="Filtrar por situação" value={situation} onChange={(event) => { setOnlyDuplicates(false); setSituation(event.target.value as '' | AccountSituation); }} className="w-auto min-w-[180px] max-sm:w-full">
              <option value="">Para distribuir</option>
              {SITUATIONS.map((value) => <option key={value} value={value}>{SITUATION_LABEL[value]}</option>)}
            </NativeSelect>
            <p className="ml-auto text-[13px] text-muted-foreground" aria-live="polite">{visible.length} {visible.length === 1 ? 'conta' : 'contas'}</p>
          </div>

          {visible.length === 0 ? (
            filtered
              ? <EmptyState title="Nenhuma conta com esses filtros" description="Ajuste a busca, a cidade ou a situação." action={<Button type="button" variant="outline" onClick={clearFilters}>Limpar filtros</Button>} />
              : <EmptyState title={memberOrphans.length === 0 ? 'Tudo distribuído' : 'Nenhuma conta para distribuir'} description={memberOrphans.length === 0 ? 'Todas as contas têm destino e nenhuma vistoria de membro ativo está fora da organização.' : 'Todas as contas estão em uma organização ou já têm destino.'} />
          ) : (
            <DataTable headers={['Conta', 'Cidade', 'Situação', { label: 'Vistorias sem org.', align: 'right' }, 'Última atividade', '']} minWidth={880}>
              {visible.map((account) => (
                <TableRow key={account.user_id} className="cursor-pointer" onClick={() => setOpenId(account.user_id)}>
                  <TableCell>
                    <div className="flex items-center gap-2.5">
                      <PersonAvatar name={account.name} />
                      <div className="min-w-0">
                        <p className="truncate font-medium">
                          {account.name}
                          {account.duplicate_ids.length > 0 && (
                            <span className="text-xs font-semibold text-tile-orange"><span aria-hidden="true"> · </span><span>Possível duplicada</span></span>
                          )}
                        </p>
                        <p className="truncate text-[13px] leading-[17px] text-muted-foreground">{account.email}</p>
                      </div>
                    </div>
                  </TableCell>
                  <TableCell>
                    {account.cities[0]?.city ?? 'Sem cidade'}{account.cities.length > 1 ? ` +${account.cities.length - 1}` : ''}
                  </TableCell>
                  <TableCell>
                    <span className={`inline-flex min-h-[22px] items-center rounded-[6px] px-2 text-[13px] font-semibold ${SITUATION_TONE[account.situation]}`}>{SITUATION_LABEL[account.situation]}</span>
                  </TableCell>
                  <TableCell className="text-right font-semibold tabular-nums">{account.orphan_count > 0 ? account.orphan_count : '—'}</TableCell>
                  <TableCell>{lastUse(account)}</TableCell>
                  <TableCell className="text-right">
                    <Button type="button" size="sm" variant="tinted" aria-label={`Distribuir conta de ${account.name}`} onClick={(event) => { event.stopPropagation(); setOpenId(account.user_id); }}>
                      Distribuir
                    </Button>
                  </TableCell>
                </TableRow>
              ))}
            </DataTable>
          )}

          <MemberOrphansCard rows={memberOrphans} canWrite={permissions.write} onDone={refresh} />
        </>
      )}

      {open && (
        <AccountPanel account={open} accounts={accounts} permissions={permissions} onClose={() => setOpenId(null)} onSelect={select} onOpen={setOpenId} />
      )}
      {action?.destination === 'link' && <LinkSheet account={action.account} organizations={organizations} onClose={close} onDone={refresh} />}
      {action?.destination === 'assign' && <AssignSheet account={action.account} organizations={organizations} onClose={close} onDone={refresh} />}
      {action?.destination === 'access' && (
        <AccessSheet account={action.account} canGrantPlan={can('commercial.write')} canCreateKey={canCreateKey} onClose={close} onDone={refresh} onKey={setKey} />
      )}
      {action?.destination === 'promote' && <PromoteSheet account={action.account} onClose={close} onDone={refresh} />}
      {(action?.destination === 'block' || action?.destination === 'unblock' || action?.destination === 'retire') && (
        <StatusSheet account={action.account} initial={action.destination === 'retire' ? 'archive_test' : action.destination} onClose={close} onDone={refresh} />
      )}
      {key && (
        <Dialog open onOpenChange={(next) => { if (!next) setKey(null); }}>
          <DialogContent className="max-w-md">
            <DialogHeader className="pr-8 text-left">
              <DialogTitle>Chave gerada</DialogTitle>
              <DialogDescription>Ela aparece só agora. Copie e entregue à pessoa.</DialogDescription>
            </DialogHeader>
            <p className="mt-4 break-all rounded-lg border bg-muted/40 p-3 font-mono text-sm">{key}</p>
            <Button type="button" className="mt-4 w-full" onClick={() => setKey(null)}>Já copiei</Button>
          </DialogContent>
        </Dialog>
      )}
    </section>
  );
}

function MemberOrphansCard({ rows, canWrite, onDone }: {
  rows: MemberOrphans[];
  canWrite: boolean;
  onDone: () => Promise<unknown>;
}) {
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [confirming, setConfirming] = useState<MemberOrphans[] | null>(null);
  const [fixed, setFixed] = useState(false);
  const chosen = rows.filter((row) => selected.has(row.user_id));
  const total = chosen.reduce((sum, row) => sum + row.total, 0);
  const allSelected = rows.length > 0 && chosen.length === rows.length;

  const toggle = (ids: string[], checked: boolean) => setSelected((current) => {
    const next = new Set(current);
    ids.forEach((id) => (checked ? next.add(id) : next.delete(id)));
    return next;
  });

  return (
    <>
      {rows.length === 0 ? (
        fixed && <p role="status" className="rounded-lg bg-card p-4 text-sm shadow-card">Tudo certo: nenhuma vistoria solta de membros ativos.</p>
      ) : (
        <div className="space-y-3 rounded-lg bg-card p-5 shadow-card">
          <h2 className="text-[17px] font-semibold leading-[22px]">Vistorias sem organização de membros ativos</h2>
          <div className="flex flex-wrap items-center justify-between gap-3">
            <label className="flex items-center gap-2 text-sm font-medium">
              <Checkbox disabled={!canWrite} checked={allSelected} onCheckedChange={(checked) => toggle(rows.map((row) => row.user_id), checked === true)} />
              Selecionar todas
            </label>
            <p className="text-sm text-muted-foreground">
              {rows.reduce((sum, row) => sum + row.total, 0)} vistorias de {rows.length} {rows.length === 1 ? 'pessoa' : 'pessoas'}
            </p>
          </div>
          <ul className="space-y-1">
            {rows.map((row) => (
              <li key={row.user_id}>
                <label className="flex items-center gap-2 rounded-md px-1 py-1 text-sm">
                  <Checkbox disabled={!canWrite} checked={selected.has(row.user_id)} onCheckedChange={(checked) => toggle([row.user_id], checked === true)} />
                  <span className="font-medium">{row.name}</span>
                  <span className="text-muted-foreground">{row.organization_name}</span>
                  <span className="ml-auto tabular-nums">{row.total}</span>
                </label>
              </li>
            ))}
          </ul>
          <Button type="button" disabled={!canWrite || chosen.length === 0} onClick={() => setConfirming(chosen)}>
            Corrigir {total} vistorias
          </Button>
        </div>
      )}
      {confirming && (
        <BackfillSheet
          rows={confirming}
          onClose={() => setConfirming(null)}
          onDone={async () => { setFixed(true); setSelected(new Set()); await onDone(); }}
        />
      )}
    </>
  );
}
