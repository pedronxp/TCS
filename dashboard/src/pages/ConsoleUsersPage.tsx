import { useState } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { Ban, KeyRound, Trash2, Unlock } from 'lucide-react';
import { DeleteAccountDialog } from '@/components/accountLinks/DeleteAccountDialog';
import { NativeSelect, StatusSheet } from '@/components/accountLinks/sheets';
import { ChangeClientPasswordDialog } from '@/components/domain/ChangeClientPasswordDialog';
import { PageHeader } from '@/components/domain/PageHeader';
import { ActionMenu, type ActionMenuItem } from '@/components/ui/ActionMenu';
import { AsyncBoundary } from '@/components/states/AsyncBoundary';
import { DataTable, EmptyState } from '@/components/ui/AsyncState';
import { Button } from '@/components/ui/Button';
import { Input } from '@/components/ui/Input';
import { PersonAvatar } from '@/components/ui/PersonAvatar';
import { TableCell, TableRow } from '@/components/ui/Table';
import { useAuth } from '@/contexts/AuthContext';
import {
  ACCOUNT_LINKS_KEY,
  SITUATIONS,
  SITUATION_LABEL,
  SITUATION_TONE,
  useAccountLinksOverview,
  type AccountSituation,
  type LinkAccount,
} from '@/hooks/useAccountLinks';

type Action = 'password' | 'block' | 'unblock' | 'delete';

const shortDate = (value: string | null) => (value ? new Date(value).toLocaleDateString('pt-BR') : 'Nunca');
const BLOCKED: AccountSituation[] = ['blocked', 'archived', 'test', 'unapproved'];

/** Todas as contas do sistema, com as ações de acesso num lugar só. */
export function ConsoleUsersPage() {
  const { can, profile, user } = useAuth();
  const client = useQueryClient();
  const overview = useAccountLinksOverview();
  const [search, setSearch] = useState('');
  const [situation, setSituation] = useState<'' | AccountSituation>('');
  const [action, setAction] = useState<{ kind: Action; account: LinkAccount } | null>(null);

  const term = search.trim().toLocaleLowerCase('pt-BR');
  const accounts = [...(overview.data?.accounts ?? [])].sort((a, b) => a.name.localeCompare(b.name, 'pt-BR'));
  const visible = accounts.filter((account) => (!situation || account.situation === situation)
    && (!term || `${account.name} ${account.email ?? ''} ${account.organization_name ?? ''}`.toLocaleLowerCase('pt-BR').includes(term)));
  const close = () => setAction(null);

  /** O servidor troca a senha dentro do cliente da pessoa: a organização dela ou a própria conta. */
  function customerId(account: LinkAccount) {
    if (account.situation === 'internal' || !account.has_profile) return null;
    if (!account.organization_name) return `user:${account.user_id}`;
    const matches = (overview.data?.organizations ?? []).filter((item) => item.name === account.organization_name);
    return matches.length === 1 ? `organization:${matches[0].id}` : null;
  }

  function actions(account: LinkAccount): ActionMenuItem[] {
    if (account.user_id === user?.id || account.situation === 'internal') return [];
    const items: ActionMenuItem[] = [];
    const open = (kind: Action) => () => setAction({ kind, account });
    if (can('customer.write')) {
      if (customerId(account)) items.push({ label: 'Trocar senha', icon: KeyRound, onSelect: open('password') });
      items.push(BLOCKED.includes(account.situation)
        ? { label: 'Liberar acesso', icon: Unlock, onSelect: open('unblock') }
        : { label: 'Bloquear acesso', icon: Ban, onSelect: open('block') });
    }
    if (profile?.role === 'owner') items.push({ type: 'separator' }, { label: 'Excluir usuário', icon: Trash2, destructive: true, onSelect: open('delete') });
    return items;
  }

  return (
    <section className="space-y-4">
      <PageHeader title="Usuários" description="Todas as contas do sistema. Use o menu ⋯ para trocar a senha, bloquear ou excluir." />

      <div className="flex flex-wrap items-center gap-2.5">
        <Input aria-label="Buscar usuário" placeholder="Nome, e-mail ou organização" value={search} onChange={(event) => setSearch(event.target.value)} className="w-full border-0 bg-fill/[0.12] sm:w-[280px]" />
        <NativeSelect aria-label="Filtrar por situação" value={situation} onChange={(event) => setSituation(event.target.value as '' | AccountSituation)} className="w-auto min-w-[180px] max-sm:w-full">
          <option value="">Todas as situações</option>
          {SITUATIONS.map((value) => <option key={value} value={value}>{SITUATION_LABEL[value]}</option>)}
        </NativeSelect>
        <p className="ml-auto text-[13px] text-muted-foreground" aria-live="polite">{visible.length} {visible.length === 1 ? 'conta' : 'contas'}</p>
      </div>

      <AsyncBoundary loading={overview.isLoading} error={overview.error} onRetry={() => void overview.refetch()}>
        {visible.length === 0 ? (
          <EmptyState title="Nenhum usuário encontrado" description="Ajuste a busca ou a situação." action={<Button type="button" variant="outline" onClick={() => { setSearch(''); setSituation(''); }}>Limpar filtros</Button>} />
        ) : (
          <DataTable headers={['Usuário', 'Vínculo', 'Situação', { label: 'Vistorias', align: 'right' }, 'Último acesso', '']} minWidth={820}>
            {visible.map((account) => {
              const items = actions(account);
              return (
                <TableRow key={account.user_id}>
                  <TableCell>
                    <div className="flex items-center gap-2.5">
                      <PersonAvatar name={account.name} />
                      <div className="min-w-0">
                        <p className="truncate font-medium">{account.name}</p>
                        <p className="truncate text-[13px] leading-[17px] text-muted-foreground">{account.email ?? 'sem e-mail'}</p>
                      </div>
                    </div>
                  </TableCell>
                  <TableCell>{account.organization_name ?? account.plan_name ?? (account.situation === 'internal' ? 'Equipe interna' : '—')}</TableCell>
                  <TableCell>
                    <span className={`inline-flex min-h-[22px] items-center rounded-[6px] px-2 text-[13px] font-semibold ${SITUATION_TONE[account.situation]}`}>{SITUATION_LABEL[account.situation]}</span>
                  </TableCell>
                  <TableCell className="text-right tabular-nums">{account.inspection_count}</TableCell>
                  <TableCell>{shortDate(account.last_sign_in_at)}</TableCell>
                  <TableCell className="text-right">{items.length > 0 && <ActionMenu label={`Ações de ${account.name}`} items={items} />}</TableCell>
                </TableRow>
              );
            })}
          </DataTable>
        )}
      </AsyncBoundary>

      {action?.kind === 'password' && (
        <ChangeClientPasswordDialog open customerId={customerId(action.account) ?? ''} person={{ userId: action.account.user_id, name: action.account.name, email: action.account.email }} onClose={close} />
      )}
      {(action?.kind === 'block' || action?.kind === 'unblock') && (
        <StatusSheet account={action.account} initial={action.kind} onClose={close} onDone={() => client.invalidateQueries({ queryKey: ACCOUNT_LINKS_KEY })} />
      )}
      <DeleteAccountDialog account={action?.kind === 'delete' ? action.account : null} onClose={close} />
    </section>
  );
}
