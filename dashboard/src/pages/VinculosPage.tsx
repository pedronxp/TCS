import { useState } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { AccessDialog, AssignDialog, KeyDialog, LinkDialog, NativeSelect, type PendingAction } from '@/components/accountLinks/dialogs';
import { PageHeader } from '@/components/domain/PageHeader';
import { DataTable, EmptyState, ErrorState, LoadingState } from '@/components/ui/AsyncState';
import { Badge } from '@/components/ui/Badge';
import { Button } from '@/components/ui/Button';
import { HighRiskDialog } from '@/components/ui/HighRiskDialog';
import { Input } from '@/components/ui/Input';
import { TableCell, TableRow } from '@/components/ui/Table';
import { useAuth } from '@/contexts/AuthContext';
import {
  ACCOUNT_LINKS_KEY,
  SITUATIONS,
  SITUATION_LABEL,
  accountLinkRpc,
  duplicateAccountIds,
  useAccountLinksOverview,
  type AccountSituation,
  type LinkAccount,
  type MemberOrphans,
} from '@/hooks/useAccountLinks';

type AccessAction = 'block' | 'unblock' | 'archive' | 'archive_test';
type Editing = { kind: 'link' | 'assign' | 'access'; account: LinkAccount } | null;

function lastUse(account: LinkAccount) {
  const latest = [account.last_sign_in_at, account.last_inspection_at]
    .filter((value): value is string => Boolean(value))
    .sort()
    .pop();
  return latest ? new Date(latest).toLocaleDateString('pt-BR') : 'Nunca';
}

export function VinculosPage() {
  const { can } = useAuth();
  const canWrite = can('customer.write');
  const canGrantPlan = can('commercial.write');
  const canPromote = can('staff.manage');
  const queryClient = useQueryClient();
  const overview = useAccountLinksOverview();
  const [situation, setSituation] = useState<'' | AccountSituation>('');
  const [city, setCity] = useState('');
  const [search, setSearch] = useState('');
  const [onlyDuplicates, setOnlyDuplicates] = useState(false);
  const [editing, setEditing] = useState<Editing>(null);
  const [pending, setPending] = useState<PendingAction | null>(null);
  const [key, setKey] = useState<string | null>(null);

  const accounts = overview.data?.accounts ?? [];
  const organizations = overview.data?.organizations ?? [];
  const memberOrphans = overview.data?.member_orphans ?? [];
  const cities = [...new Set(accounts.flatMap((account) => account.cities.map((item) => item.city)))]
    .sort((a, b) => a.localeCompare(b, 'pt-BR'));
  const duplicates = duplicateAccountIds(accounts);
  const term = search.trim().toLocaleLowerCase('pt-BR');
  const visible = accounts.filter((account) =>
    (!situation || account.situation === situation)
    && (!onlyDuplicates || duplicates.has(account.user_id))
    && (!city || account.cities.some((item) => item.city === city))
    && (!term || `${account.name} ${account.email ?? ''}`.toLocaleLowerCase('pt-BR').includes(term)));
  const orphanTotal = accounts.reduce((sum, account) => sum + account.orphan_count, 0);

  function review(action: PendingAction) {
    setEditing(null);
    setPending(action);
  }

  function reviewBackfill(row: MemberOrphans, scope: 'all' | 'city') {
    const count = scope === 'all' ? row.total : row.same_city;
    const only = scope === 'city' ? ` (só as de ${row.municipality ?? 'sua cidade'})` : '';
    review({
      title: 'Confirmar correção em lote',
      summary: `${count} vistoria(s) de membros ativos passam a pertencer a ${row.organization_name}${only}.`,
      confirmLabel: 'Corrigir vistorias',
      run: async (reason) => {
        await accountLinkRpc('internal_backfill_member_inspections', {
          p_organization_id: row.organization_id,
          p_scope: scope,
          p_reason: reason,
          p_operation_id: crypto.randomUUID(),
        });
      },
    });
  }

  function reviewAccess(account: LinkAccount, action: AccessAction) {
    const [title, summary] = {
      block: ['Bloquear conta', `${account.name} perde o acesso e as sessões abertas são encerradas. Nada é apagado.`],
      archive: ['Arquivar conta', `${account.name} sai da lista de pendências, perde o acesso e as sessões são encerradas. Nada é apagado.`],
      archive_test: [
        'Arquivar como teste',
        `${account.name} é arquivada como conta de teste. ${account.inspection_count} vistoria(s) saem de qualquer organização e dos relatórios. “Liberar” desfaz.`,
      ],
      unblock: [
        'Liberar conta',
        account.test_inspection_count > 0
          ? `${account.name} volta a poder entrar e ${account.test_inspection_count} vistoria(s) de teste voltam como antes.`
          : `${account.name} volta a poder entrar no sistema (conta aprovada).`,
      ],
    }[action];
    review({
      title,
      summary,
      confirmLabel: title,
      run: async (reason) => {
        await accountLinkRpc('internal_set_account_access', {
          p_user_id: account.user_id,
          p_action: action,
          p_reason: reason,
          p_operation_id: crypto.randomUUID(),
        });
      },
    });
  }

  function reviewPromotion(account: LinkAccount) {
    review({
      title: 'Promover a programador',
      summary: `${account.name} (${account.email ?? 'sem e-mail'}) passa a ser equipe interna, papel programador, com acesso ao console interno.`,
      confirmLabel: 'Promover',
      run: async (reason) => {
        await accountLinkRpc('manage_internal_staff', {
          p_user_id: account.user_id,
          p_role: 'developer',
          p_status: 'active',
          p_reason: reason,
          p_operation_id: crypto.randomUUID(),
        });
      },
    });
  }

  return (
    <section className="space-y-6">
      <PageHeader
        eyebrow="Administração"
        title="Vínculos"
        description="Toda conta precisa de um vínculo: organização, acesso individual concedido ou equipe interna."
      />

      {overview.isLoading && <LoadingState label="Carregando contas…" />}
      {overview.error && <ErrorState error={overview.error} onRetry={() => void overview.refetch()} />}

      {overview.data && (
        <>
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4" role="group" aria-label="Contadores">
            {SITUATIONS.map((value) => (
              <Button
                key={value}
                type="button"
                variant={situation === value ? 'default' : 'outline'}
                className="h-auto flex-col items-start gap-1 p-4"
                aria-pressed={situation === value}
                onClick={() => setSituation(situation === value ? '' : value)}
              >
                <span className="text-2xl font-bold">{accounts.filter((account) => account.situation === value).length}</span>
                <span className="text-xs">{SITUATION_LABEL[value]}</span>
              </Button>
            ))}
            <div className="rounded-lg border p-4">
              <p className="text-2xl font-bold">{orphanTotal}</p>
              <p className="text-xs">Vistorias sem organização</p>
            </div>
          </div>

          {memberOrphans.length > 0 && (
            <div className="space-y-3">
              <h2 className="text-lg font-semibold">Vistorias sem organização de membros ativos</h2>
              <DataTable headers={['Organização', 'Contas', 'Na cidade', 'No total', 'Ações']}>
                {memberOrphans.map((row) => (
                  <TableRow key={row.organization_id}>
                    <TableCell className="font-medium">{row.organization_name}</TableCell>
                    <TableCell>{row.accounts}</TableCell>
                    <TableCell>{row.same_city}</TableCell>
                    <TableCell>{row.total}</TableCell>
                    <TableCell>
                      {canWrite && (
                        <div className="flex flex-wrap gap-2">
                          <Button type="button" size="sm" variant="outline" disabled={row.same_city === 0} onClick={() => reviewBackfill(row, 'city')}>
                            Corrigir as da cidade
                          </Button>
                          <Button type="button" size="sm" variant="outline" onClick={() => reviewBackfill(row, 'all')}>
                            Corrigir todas
                          </Button>
                        </div>
                      )}
                    </TableCell>
                  </TableRow>
                ))}
              </DataTable>
            </div>
          )}

          <div className="grid gap-3 sm:grid-cols-4">
            <Input aria-label="Buscar por nome ou e-mail" placeholder="Buscar por nome ou e-mail" value={search} onChange={(event) => setSearch(event.target.value)} />
            <NativeSelect aria-label="Filtrar por situação" value={situation} onChange={(event) => setSituation(event.target.value as '' | AccountSituation)}>
              <option value="">Todas as situações</option>
              {SITUATIONS.map((value) => <option key={value} value={value}>{SITUATION_LABEL[value]}</option>)}
            </NativeSelect>
            <NativeSelect aria-label="Filtrar por cidade" value={city} onChange={(event) => setCity(event.target.value)}>
              <option value="">Todas as cidades</option>
              {cities.map((item) => <option key={item} value={item}>{item}</option>)}
            </NativeSelect>
            <Button
              type="button"
              variant={onlyDuplicates ? 'default' : 'outline'}
              aria-pressed={onlyDuplicates}
              onClick={() => setOnlyDuplicates((value) => !value)}
            >
              Possíveis duplicatas ({duplicates.size})
            </Button>
          </div>

          {visible.length === 0 ? (
            <EmptyState title="Nenhuma conta" description="Nenhuma conta corresponde aos filtros." />
          ) : (
            <DataTable headers={['Conta', 'Situação', 'Vínculo', 'Vistorias', 'Último uso', 'Ações']} minWidth={1040}>
              {visible.map((account) => (
                <TableRow key={account.user_id}>
                  <TableCell>
                    <p className="font-medium">{account.name}</p>
                    <p className="text-xs text-muted-foreground">{account.email}</p>
                    {duplicates.has(account.user_id) && <Badge variant="outline" className="mt-1">Possível duplicata</Badge>}
                  </TableCell>
                  <TableCell><Badge variant="outline">{SITUATION_LABEL[account.situation]}</Badge></TableCell>
                  <TableCell className="text-sm">
                    {account.organization_name ?? account.staff_role ?? account.plan_name ?? '—'}
                  </TableCell>
                  <TableCell className="text-sm">
                    <p>{account.inspection_count} ({account.orphan_count} sem organização)</p>
                    {account.test_inspection_count > 0 && <p>{account.test_inspection_count} de teste</p>}
                    <p className="text-xs text-muted-foreground">
                      {account.cities.map((item) => `${item.city}: ${item.total}`).join(' · ')}
                    </p>
                  </TableCell>
                  <TableCell className="text-sm">{lastUse(account)}</TableCell>
                  <TableCell>
                    <AccountActions
                      account={account}
                      canWrite={canWrite}
                      canGrant={canGrantPlan || canWrite}
                      canPromote={canPromote}
                      onPromote={() => reviewPromotion(account)}
                      onEdit={(kind) => setEditing({ kind, account })}
                      onAccess={(action) => reviewAccess(account, action)}
                    />
                  </TableCell>
                </TableRow>
              ))}
            </DataTable>
          )}
        </>
      )}

      {editing?.kind === 'link' && (
        <LinkDialog account={editing.account} organizations={organizations} onClose={() => setEditing(null)} onReview={review} />
      )}
      {editing?.kind === 'assign' && (
        <AssignDialog account={editing.account} organizations={organizations} onClose={() => setEditing(null)} onReview={review} />
      )}
      {editing?.kind === 'access' && (
        <AccessDialog
          account={editing.account}
          canGrantPlan={canGrantPlan}
          canCreateKey={canWrite}
          onClose={() => setEditing(null)}
          onReview={review}
          onKey={setKey}
        />
      )}
      {key && <KeyDialog token={key} onClose={() => setKey(null)} />}

      <HighRiskDialog
        open={pending !== null}
        title={pending?.title ?? ''}
        description={pending?.summary ?? ''}
        confirmLabel={pending?.confirmLabel ?? 'Confirmar'}
        onClose={() => setPending(null)}
        onConfirm={async (reason) => {
          if (!pending) return;
          await pending.run(reason);
          await queryClient.invalidateQueries({ queryKey: ACCOUNT_LINKS_KEY });
        }}
      />
    </section>
  );
}

function AccountActions({ account, canWrite, canGrant, canPromote, onEdit, onPromote, onAccess }: {
  account: LinkAccount;
  canWrite: boolean;
  canGrant: boolean;
  canPromote: boolean;
  onEdit: (kind: 'link' | 'assign' | 'access') => void;
  onPromote: () => void;
  onAccess: (action: AccessAction) => void;
}) {
  const action = (label: string, onClick: () => void) => (
    <Button type="button" size="sm" variant="outline" aria-label={`${label}: ${account.name}`} onClick={onClick}>
      {label}
    </Button>
  );

  // Equipe interna é um vínculo válido: só as vistorias dela podem ser atribuídas.
  if (account.situation === 'internal') {
    return canWrite && account.orphan_count > 0
      ? action('Atribuir vistorias', () => onEdit('assign'))
      : <span className="text-xs text-muted-foreground">—</span>;
  }

  // Cinco destinos: organização, acesso individual, equipe interna, teste/arquivada e bloqueada.
  const { situation } = account;
  const flagged = situation === 'blocked' || situation === 'archived' || situation === 'test';
  const linkable = account.has_profile && !flagged && situation !== 'member';
  const approved = linkable && situation !== 'unapproved';
  return (
    <div className="flex flex-wrap gap-2">
      {canWrite && linkable && action('Vincular', () => onEdit('link'))}
      {canGrant && linkable && action(situation === 'individual_expired' ? 'Renovar acesso' : 'Conceder acesso', () => onEdit('access'))}
      {canPromote && approved && action('Promover', onPromote)}
      {canWrite && (flagged || situation === 'unapproved') && action('Liberar', () => onAccess('unblock'))}
      {canWrite && !flagged && action('Bloquear', () => onAccess('block'))}
      {canWrite && situation !== 'archived' && situation !== 'test' && action('Arquivar', () => onAccess('archive'))}
      {canWrite && situation !== 'test' && action('Arquivar como teste', () => onAccess('archive_test'))}
    </div>
  );
}
