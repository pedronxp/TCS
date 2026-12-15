import { useMemo, useState, type FormEvent } from 'react';
import { Link } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { Check, Copy, UserRoundPlus } from 'lucide-react';
import { PageHeader } from '@/components/domain/PageHeader';
import { PortalListCard, PortalListEmpty, PortalSegmented, PortalStat } from '@/components/portal/PortalKit';
import { Badge, type BadgeProps } from '@/components/ui/Badge';
import { Button } from '@/components/ui/Button';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/Dialog';
import { Input } from '@/components/ui/Input';
import { usePortalAuth } from '@/contexts/PortalAuthContext';
import { fetchPortalWorkspace, portalHome, portalRestrictionMessage } from '@/lib/portal';
import { supabase } from '@/lib/supabase';
import { useAsyncTimeout } from '@/pages/portal/useAsyncTimeout';

type InviteFilter = 'pending' | 'accepted' | 'closed' | 'all';

const inviteRoleLabels: Record<string, string> = { agent: 'Agente', supervisor: 'Supervisor', admin: 'Administrador', master: 'Master' };
const inviteStatusLabels: Record<string, string> = { pending: 'Ativo', accepted: 'Aceito', expired: 'Expirado', revoked: 'Revogado', canceled: 'Revogado', cancelled: 'Revogado' };
const inviteStatusVariant: Record<string, BadgeProps['variant']> = { pending: 'info', accepted: 'success', expired: 'secondary', revoked: 'secondary', canceled: 'secondary', cancelled: 'secondary' };

function inviteGroup(status: string): Exclude<InviteFilter, 'all'> {
  if (status === 'pending') return 'pending';
  if (status === 'accepted') return 'accepted';
  return 'closed';
}

export function PortalInvitesPage() {
  const { access, can } = usePortalAuth();
  const query = useQuery({
    queryKey: ['portal', 'workspace', 'convites', access?.userId, access?.accountKind, access?.organizationId ?? null, access?.role ?? null],
    queryFn: () => fetchPortalWorkspace('convites'),
    enabled: Boolean(access),
  });
  const timedOut = useAsyncTimeout(query.isLoading);
  const [filter, setFilter] = useState<InviteFilter>('pending');
  const [dialogOpen, setDialogOpen] = useState(false);
  const [email, setEmail] = useState('');
  const [role, setRole] = useState('agent');
  const [submitting, setSubmitting] = useState(false);
  const [inviteUrl, setInviteUrl] = useState<string | null>(null);
  const [statusMessage, setStatusMessage] = useState<string | null>(null);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const allowedRoles = access?.role === 'master'
    ? ['agent', 'supervisor', 'admin']
    : access?.role === 'admin'
      ? ['agent', 'supervisor']
      : ['agent'];
  const mayInvite = can('invite.manage') || can('invite.agent');
  const subscriptionBlocksCreation = access ? !access.creationAllowed : false;
  const root = portalHome(access?.accountKind ?? 'individual');
  const all = useMemo(() => query.data?.items ?? [], [query.data?.items]);
  const counts = useMemo(() => all.reduce<Record<string, number>>((acc, item) => {
    const key = inviteGroup(String(item.status));
    acc[key] = (acc[key] ?? 0) + 1;
    return acc;
  }, {}), [all]);
  const items = filter === 'all' ? all : all.filter((item) => inviteGroup(String(item.status)) === filter);
  const failed = query.isError || (query.isLoading && timedOut);
  const place = access?.organizationName ?? 'sua organização';
  const seatLimit = typeof access?.limits.users === 'number' ? access.limits.users : null;
  const seatsUsed = typeof access?.usage.users === 'number' ? access.usage.users : null;

  function openDialog() {
    setInviteUrl(null);
    setStatusMessage(null);
    setErrorMessage(null);
    setDialogOpen(true);
  }

  async function submit(event: FormEvent) {
    event.preventDefault();
    if (!mayInvite) {
      setErrorMessage('Seu papel não permite criar convites.');
      return;
    }
    setSubmitting(true);
    setStatusMessage(null);
    setErrorMessage(null);
    setInviteUrl(null);
    const { data, error } = await supabase.rpc('portal_create_organization_invite', {
      p_email: email,
      p_role: role,
      p_expires_in_hours: 72,
    });
    setSubmitting(false);
    const result = data as { allowed?: boolean; token?: string; reason?: string } | null;
    if (error || !result?.allowed || !result.token) {
      setErrorMessage(result?.reason === 'limit_reached' ? 'O limite de pessoas do plano foi atingido.' : 'Não foi possível criar o convite. Revise o e-mail e tente novamente.');
      return;
    }
    setInviteUrl(`${window.location.origin}/convite/${result.token}`);
    setEmail('');
    void query.refetch();
  }

  async function copy() {
    if (!inviteUrl) return;
    await navigator.clipboard.writeText(inviteUrl);
    setStatusMessage('Link copiado. Compartilhe somente com o e-mail informado.');
  }

  return (
    <div className="page-stack mx-auto max-w-[1120px]">
      <PageHeader
        title="Convites"
        description={`Cada convite vale para uma pessoa e um papel em ${place}.`}
        actions={mayInvite ? (
          <Button
            onClick={openDialog}
            disabled={subscriptionBlocksCreation}
            title={subscriptionBlocksCreation ? portalRestrictionMessage(access?.restrictionCause ?? null) : undefined}
          >
            <UserRoundPlus aria-hidden="true" />Novo convite
          </Button>
        ) : undefined}
      />
      {subscriptionBlocksCreation && mayInvite && (
        <p className="rounded-lg border border-warning/30 bg-warning-soft p-3 text-sm text-foreground" role="status">
          O convite fica em consulta: {portalRestrictionMessage(access?.restrictionCause ?? null)}{' '}
          {access?.billingActive && <Link to={`${root}/assinatura`} className="font-semibold underline underline-offset-2 outline-none focus-visible:ring-2 focus-visible:ring-ring">Ver assinatura</Link>}
        </p>
      )}
      {!mayInvite && <p className="rounded-lg border border-border bg-card p-3 text-sm text-muted-foreground" role="status">Seu papel pode consultar o histórico, mas não emitir convites.</p>}

      {query.data && !failed && (
        <section aria-label="Resumo dos convites" className={seatLimit !== null ? 'grid grid-cols-2 gap-3 sm:grid-cols-3' : 'grid grid-cols-2 gap-3'}>
          <PortalStat label="Convites ativos" value={counts.pending ?? 0} detail="Expiram sozinhos em 72 horas" />
          <PortalStat label="Aceitos" value={counts.accepted ?? 0} detail="Pessoas que já entraram na equipe" />
          {seatLimit !== null && <PortalStat label="Vagas do plano" value={`${seatsUsed ?? 0} de ${seatLimit}`} detail="Pessoas na equipe" />}
        </section>
      )}

      <PortalSegmented
        label="Situação do convite"
        value={filter}
        onChange={setFilter}
        className="w-full sm:max-w-[520px]"
        options={[
          { value: 'pending', label: 'Ativos', count: counts.pending ?? 0 },
          { value: 'accepted', label: 'Aceitos', count: counts.accepted ?? 0 },
          { value: 'closed', label: 'Encerrados', count: counts.closed ?? 0 },
          { value: 'all', label: 'Todos', count: all.length },
        ]}
      />

      <PortalListCard footer="A pessoa abre o link recebido, entra com o e-mail convidado e passa a fazer parte da equipe.">
        {items.length > 0 && (
          <div role="table" aria-label="Convites">
            <div role="row" className="hidden h-[34px] items-center gap-4 border-b border-border px-4 text-xs font-semibold text-muted-foreground sm:flex">
              <span role="columnheader" className="min-w-0 flex-1">Destinatário</span>
              <span role="columnheader" className="w-48 shrink-0">Papel</span>
              <span role="columnheader" className="w-28 shrink-0">Situação</span>
            </div>
            {items.map((item) => {
              const status = String(item.status);
              const subtitle = String(item.subtitle ?? '');
              return (
                <div role="row" key={String(item.id)} className="flex min-h-12 flex-wrap items-center gap-x-4 gap-y-1 border-b border-border px-4 py-2 text-sm last:border-b-0 sm:flex-nowrap">
                  <span role="cell" className="min-w-0 basis-full break-all font-medium sm:flex-1 sm:basis-0">{String(item.title)}</span>
                  <span role="cell" className="text-muted-foreground sm:w-48 sm:shrink-0">{inviteRoleLabels[subtitle] ?? subtitle}</span>
                  <span role="cell" className="sm:w-28 sm:shrink-0"><Badge variant={inviteStatusVariant[status] ?? 'secondary'}>{inviteStatusLabels[status] ?? status}</Badge></span>
                </div>
              );
            })}
          </div>
        )}
        {query.isLoading && !timedOut && <p className="px-4 py-10 text-center text-sm text-muted-foreground" role="status">Carregando convites…</p>}
        {failed && (
          <div className="space-y-3 px-4 py-10 text-center text-sm" role="alert">
            <p className="font-semibold text-destructive">Não foi possível carregar os convites.</p>
            <Button variant="outline" size="sm" onClick={() => void query.refetch()}>Tentar novamente</Button>
          </div>
        )}
        {query.data && !failed && items.length === 0 && (
          <PortalListEmpty
            title={all.length === 0 ? 'Nenhum convite emitido' : 'Nenhum convite aqui'}
            description={all.length === 0 ? 'Convide quem vai fazer vistorias, revisar ou administrar a equipe.' : 'Convites aceitos, expirados e revogados ficam guardados para a auditoria.'}
          />
        )}
      </PortalListCard>

      <Dialog open={dialogOpen} onOpenChange={setDialogOpen}>
        <DialogContent className="max-w-md">
          <DialogHeader>
            <DialogTitle>Novo convite</DialogTitle>
            <DialogDescription>O link vale por 72 horas e só funciona com o e-mail informado.</DialogDescription>
          </DialogHeader>
          {inviteUrl ? (
            <div className="grid gap-3" role="status">
              <p className="flex items-center gap-2 rounded-lg border border-success/25 bg-success-soft p-3 text-sm font-semibold text-foreground"><Check className="h-4 w-4" aria-hidden="true" />Convite criado</p>
              <Button variant="outline" onClick={() => void copy()}><Copy aria-hidden="true" />Copiar link seguro</Button>
              {statusMessage && <p className="text-sm text-muted-foreground">{statusMessage}</p>}
              <DialogFooter>
                <Button type="button" variant="outline" onClick={() => setInviteUrl(null)}>Convidar outra pessoa</Button>
                <Button type="button" onClick={() => setDialogOpen(false)}>Concluir</Button>
              </DialogFooter>
            </div>
          ) : (
            <form className="grid gap-4" onSubmit={submit}>
              <label className="block text-sm font-medium">E-mail<Input className="mt-1.5" type="email" value={email} onChange={(event) => setEmail(event.target.value)} autoComplete="off" required /></label>
              <div>
                <p className="mb-1.5 text-sm font-medium">Papel</p>
                <PortalSegmented<string> label="Papel" value={role} onChange={setRole} options={allowedRoles.map((value) => ({ value, label: inviteRoleLabels[value] ?? value }))} />
                {access?.role !== 'master' && <p className="mt-1.5 text-[13px] text-muted-foreground">Administração só pode ser convidada pela conta master do município.</p>}
              </div>
              {errorMessage && <p className="rounded-lg border border-destructive/30 bg-destructive-soft p-3 text-sm text-destructive" role="alert">{errorMessage}</p>}
              <DialogFooter>
                <Button type="button" variant="outline" onClick={() => setDialogOpen(false)}>Cancelar</Button>
                <Button type="submit" disabled={submitting}>{submitting ? 'Criando…' : 'Criar convite'}</Button>
              </DialogFooter>
            </form>
          )}
        </DialogContent>
      </Dialog>
    </div>
  );
}
