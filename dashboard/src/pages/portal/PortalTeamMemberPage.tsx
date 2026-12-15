import { useEffect, useState, type FormEvent } from 'react';
import { useToolbarCrumb } from '@/components/layout/Toolbar';
import { useQuery } from '@tanstack/react-query';
import { ArrowLeft, Mail } from 'lucide-react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { PortalAvatar, PortalSegmented } from '@/components/portal/PortalKit';
import { Badge } from '@/components/ui/Badge';
import { Button } from '@/components/ui/Button';
import { Card, CardContent } from '@/components/ui/Card';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/Dialog';
import { Input } from '@/components/ui/Input';
import { usePortalAuth } from '@/contexts/PortalAuthContext';
import { fetchPortalWorkspace, portalRestrictionMessage } from '@/lib/portal';
import { supabase } from '@/lib/supabase';
import { roleLabel, statusLabel } from '@/pages/portal/PortalTeamPage';
import { useAsyncTimeout } from '@/pages/portal/useAsyncTimeout';
import { RiskTag } from '@/pages/portal/PortalParts';
import { countAgentInspections, fetchHomeInspections, startOfDay } from '@/pages/portal/portalHomeData';
import { formularioLabel, officialProtocol, shortDate } from '@/pages/portal/portalPresentation';

type MemberRole = 'agent' | 'supervisor' | 'admin';
type MemberStatus = 'active' | 'suspended' | 'removed';

export function PortalTeamMemberPage() {
  const { memberId } = useParams();
  const navigate = useNavigate();
  const { access, can } = usePortalAuth();
  const query = useQuery({ queryKey: ['portal', 'workspace', 'equipe', access?.organizationId], queryFn: () => fetchPortalWorkspace('equipe') });
  const timedOut = useAsyncTimeout(query.isLoading);
  const member = query.data?.items.find((item) => String(item.id) === memberId);
  const isSelf = Boolean(member) && String(member?.user_id) === access?.userId;
  const mayManage = can('team.manage') && Boolean(access?.creationAllowed) && Boolean(member) && !isSelf;
  const [role, setRole] = useState('agent');
  const [status, setStatus] = useState('active');
  const roleOptions: MemberRole[] = access?.role === 'master' ? ['agent', 'supervisor', 'admin'] : ['agent', 'supervisor'];
  const statusOptions: MemberStatus[] = ['active', 'suspended', 'removed'];
  // Valor atual fora das opções aparece como está, e só se envia o que foi escolhido.
  const invalidChoice = !(roleOptions as string[]).includes(role) || !(statusOptions as string[]).includes(status);
  const [reason, setReason] = useState('');
  const [confirmation, setConfirmation] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [deactivateOpen, setDeactivateOpen] = useState(false);
  const [deactivateReason, setDeactivateReason] = useState('');
  const [deactivateConfirmation, setDeactivateConfirmation] = useState('');
  const [deactivateError, setDeactivateError] = useState<string | null>(null);
  const memberUserId = typeof member?.user_id === 'string' && member.user_id ? member.user_id : null;
  const showActivity = can('inspection.read') && Boolean(memberUserId);
  // Atividade da pessoa: leitura direta de `vistorias` pela RLS do portal (só o que o seu papel já vê).
  const activityQuery = useQuery({
    queryKey: ['portal', 'member-activity', access?.userId, access?.organizationId ?? null, memberUserId],
    queryFn: async () => {
      const since = startOfDay(new Date(), -29);
      const [last30, recent] = await Promise.all([
        countAgentInspections(memberUserId ?? '', since),
        fetchHomeInspections({ agentUid: memberUserId ?? '', limit: 4 }),
      ]);
      return { last30, recent: recent.items };
    },
    enabled: showActivity,
  });
  const activity = activityQuery.data && typeof activityQuery.data === 'object' && 'last30' in activityQuery.data ? activityQuery.data : null;
  const currentRole = String(member?.subtitle ?? 'agent');
  const currentStatus = String(member?.status ?? 'active');
  const name = member ? String(member.title) : 'Pessoa da equipe';
  useToolbarCrumb(member ? name : null);
  const firstName = name.split(/\s+/)[0];

  useEffect(() => { if (member) { setRole(String(member.subtitle ?? 'agent')); setStatus(String(member.status ?? 'active')); } }, [member]);

  async function update(nextRole: string, nextStatus: string, nextReason: string, nextConfirmation: string) {
    if (!member || !mayManage) return false;
    setSubmitting(true); setError(null); setMessage(null);
    const result = await supabase.rpc('portal_update_organization_member', { p_member_id: String(member.id), p_role: nextRole, p_status: nextStatus, p_reason: nextReason, p_confirmation: nextConfirmation });
    setSubmitting(false);
    if (result.error) return false;
    setMessage('Membro atualizado. A alteração foi enviada à Caixa de mensagens e registrada na auditoria.');
    void query.refetch();
    return true;
  }

  async function submit(event: FormEvent) {
    event.preventDefault();
    const ok = await update(role, status, reason, confirmation);
    if (!ok) { setError('A alteração não foi concluída. Revise a justificativa, a confirmação e as regras de coordenação.'); return; }
    setReason(''); setConfirmation('');
  }

  async function deactivate(event: FormEvent) {
    event.preventDefault();
    setDeactivateError(null);
    const ok = await update(currentRole, 'suspended', deactivateReason, deactivateConfirmation);
    if (!ok) { setDeactivateError('O acesso não foi desativado. Revise a justificativa e a confirmação e tente novamente.'); return; }
    setDeactivateOpen(false); setDeactivateReason(''); setDeactivateConfirmation('');
  }

  return (
    <div className="page-stack mx-auto max-w-[920px]">
      <Link to="/portal/municipal/equipe" className="inline-flex w-fit items-center gap-1 rounded text-[13px] font-semibold text-primary outline-none focus-visible:ring-2 focus-visible:ring-ring sm:hidden"><ArrowLeft className="h-4 w-4" aria-hidden="true" />Equipe</Link>
      {query.isLoading && !timedOut && <Card><CardContent className="p-6 text-sm text-muted-foreground" role="status">Carregando pessoa…</CardContent></Card>}
      {(query.isError || (query.isLoading && timedOut)) && <Card><CardContent className="space-y-3 p-6 text-sm" role="alert"><p className="font-semibold text-destructive">Não foi possível carregar a equipe.</p><Button variant="outline" size="sm" onClick={() => void query.refetch()}>Tentar novamente</Button></CardContent></Card>}
      {!query.isLoading && !query.isError && !member && (
        <Card><CardContent className="p-8 text-center">
          <h1 className="text-[17px] font-semibold">Pessoa não encontrada nesta organização</h1>
          <p className="mt-1 text-sm text-muted-foreground">Ela pode ter sido removida ou pertencer a outro município.</p>
          <Button asChild variant="outline" size="sm" className="mt-4"><Link to="/portal/municipal/equipe">Voltar para a equipe</Link></Button>
        </CardContent></Card>
      )}
      {member && <>
        <header className="flex flex-col gap-4 rounded-xl border border-border bg-card p-5 sm:flex-row sm:items-center">
          <PortalAvatar name={name} size={64} />
          <div className="min-w-0 flex-1">
            <h1 className="truncate text-[28px] font-bold leading-[34px] tracking-[-0.01em]">{name}</h1>
            <p className="mt-0.5 text-[15px] text-muted-foreground">{roleLabel(currentRole)}</p>
            <div className="mt-2 flex flex-wrap gap-1.5">
              <Badge variant={currentStatus === 'active' ? 'success' : currentStatus === 'removed' ? 'destructive' : 'warning'}>{statusLabel(currentStatus)}</Badge>
              {isSelf && <Badge variant="secondary">Seu acesso</Badge>}
            </div>
          </div>
          <Button asChild variant="secondary" className="shrink-0">
            <Link to="/portal/municipal/mensagens"><Mail aria-hidden="true" />Enviar mensagem</Link>
          </Button>
        </header>

        {message && <p className="rounded-lg border border-success/25 bg-success-soft p-3 text-sm" role="status">{message}</p>}
        {error && <p className="rounded-lg border border-destructive/30 bg-destructive-soft p-3 text-sm text-destructive" role="alert">{error}</p>}

        {showActivity && activity && (
          <section aria-labelledby="member-activity" className="overflow-hidden rounded-xl border border-border bg-card">
            <div className="flex flex-wrap items-start justify-between gap-3 px-5 pb-2 pt-4">
              <div>
                <h2 id="member-activity" className="text-[17px] font-semibold leading-[22px]">Vistorias recentes</h2>
                <p className="mt-0.5 text-[13px] text-muted-foreground">
                  {activity.last30.toLocaleString('pt-BR')} {activity.last30 === 1 ? 'vistoria' : 'vistorias'} em 30 dias · as quatro últimas enviadas
                </p>
              </div>
            </div>
            {activity.recent.length === 0 ? (
              <p className="border-t border-border px-5 py-6 text-center text-sm text-muted-foreground">Nenhuma vistoria desta pessoa no seu escopo.</p>
            ) : (
              <ul className="divide-y divide-border border-t border-border">
                {activity.recent.map((inspection) => (
                  <li key={inspection.id}>
                    <Link
                      to={`/portal/municipal/vistorias/${encodeURIComponent(inspection.id)}`}
                      className="flex min-h-12 items-center gap-3 px-5 py-2.5 text-sm transition-colors hover:bg-muted/60 focus-visible:bg-muted focus-visible:outline-none"
                    >
                      <RiskTag risk={inspection.risk} showLabel={false} />
                      <span className="min-w-0 flex-1">
                        <span className="block truncate font-semibold">{inspection.address ?? officialProtocol(inspection.protocol)}</span>
                        <span className="block truncate text-[13px] text-muted-foreground">
                          {[officialProtocol(inspection.protocol), inspection.neighborhood, inspection.formularioId ? formularioLabel(inspection.formularioId) : null].filter(Boolean).join(' · ')}
                        </span>
                      </span>
                      <span className="shrink-0 text-xs tabular-nums text-muted-foreground">{shortDate(inspection.occurredAt) ?? '—'}</span>
                    </Link>
                  </li>
                ))}
              </ul>
            )}
          </section>
        )}

        <section aria-labelledby="member-access" className="rounded-xl border border-border bg-card">
          <div className="border-b border-border px-5 py-3.5">
            <h2 id="member-access" className="text-[17px] font-semibold leading-[22px]">Papel e situação</h2>
            <p className="mt-0.5 text-[13px] text-muted-foreground">As permissões seguem o papel escolhido e são conferidas no servidor a cada sessão.</p>
          </div>
          <div className="p-5">
            {!access?.creationAllowed && <p className="mb-4 rounded-lg border border-warning/30 bg-warning-soft p-3 text-sm">Gestão em consulta: {portalRestrictionMessage(access?.restrictionCause ?? null)}</p>}
            {!mayManage ? (
              <>
              <dl className="grid gap-3 text-sm sm:grid-cols-2">
                <div><dt className="text-[13px] text-muted-foreground">Papel</dt><dd className="mt-0.5 font-semibold">{roleLabel(currentRole)}</dd></div>
                <div><dt className="text-[13px] text-muted-foreground">Situação</dt><dd className="mt-0.5 font-semibold">{statusLabel(currentStatus)}</dd></div>
              </dl>
              <p className="mt-3 text-sm text-muted-foreground">{isSelf ? 'Você não altera o próprio acesso. Peça a outra pessoa da administração.' : 'Você pode consultar este perfil. Alterações exigem permissão de gestão e assinatura regular.'}</p>
              </>
            ) : (
              <form className="grid gap-5" onSubmit={submit}>
                <div className="grid gap-4 md:grid-cols-2">
                  <div>
                    <p className="mb-1.5 text-sm font-medium">Papel</p>
                    <PortalSegmented<string> label="Papel" value={role} onChange={setRole} options={roleOptions.map((value) => ({ value, label: roleLabel(value) }))} />
                    {!(roleOptions as string[]).includes(role) && <p className="mt-1.5 text-[13px] text-muted-foreground">Papel atual: {roleLabel(role)}. Só a conta master do município altera este papel.</p>}
                  </div>
                  <div>
                    <p className="mb-1.5 text-sm font-medium">Situação</p>
                    <PortalSegmented<string> label="Situação" value={status} onChange={setStatus} options={statusOptions.map((value) => ({ value, label: statusLabel(value) }))} />
                    {!(statusOptions as string[]).includes(status) && <p className="mt-1.5 text-[13px] text-muted-foreground">Situação atual: {statusLabel(status)}.</p>}
                  </div>
                </div>
                <label className="text-sm font-medium">Justificativa<textarea className="mt-1.5 min-h-20 w-full rounded-lg border border-input bg-card p-3 text-sm" value={reason} onChange={(event) => setReason(event.target.value)} minLength={10} required placeholder="Explique por que o acesso será alterado" /></label>
                <label className="text-sm font-medium">Confirmação<Input className="mt-1.5" value={confirmation} onChange={(event) => setConfirmation(event.target.value)} placeholder="Digite CONFIRMAR" autoComplete="off" required /></label>
                <p className="text-[13px] text-muted-foreground">Alterações pedem justificativa e ficam na auditoria. A pessoa recebe um aviso na Caixa de mensagens.</p>
                <div className="flex flex-wrap gap-2">
                  <Button disabled={submitting || invalidChoice || confirmation !== 'CONFIRMAR' || reason.trim().length < 10}>{submitting ? 'Salvando…' : 'Aplicar alteração'}</Button>
                  <Button type="button" variant="outline" onClick={() => navigate('/portal/municipal/equipe')}>Cancelar</Button>
                </div>
              </form>
            )}
          </div>
        </section>

        {mayManage && currentStatus === 'active' && (
          <section aria-labelledby="member-deactivate" className="flex flex-col gap-3 rounded-xl border border-border bg-card p-5 sm:flex-row sm:items-center">
            <div className="min-w-0 flex-1">
              <h2 id="member-deactivate" className="text-[17px] font-semibold leading-[22px]">Desativar acesso</h2>
              <p className="mt-0.5 text-[13px] text-muted-foreground">{firstName} deixa de entrar no app e no portal. As vistorias feitas continuam no histórico.</p>
            </div>
            <Button type="button" variant="outline" className="shrink-0 text-destructive" onClick={() => { setDeactivateError(null); setDeactivateOpen(true); }}>Desativar acesso…</Button>
          </section>
        )}

        <Dialog open={deactivateOpen} onOpenChange={setDeactivateOpen}>
          <DialogContent className="max-w-md">
            <DialogHeader>
              <DialogTitle>Desativar o acesso de {name}?</DialogTitle>
              <DialogDescription>{firstName} deixa de entrar no app e no portal. A situação passa a Suspenso e pode ser revertida aqui depois.</DialogDescription>
            </DialogHeader>
            <form className="grid gap-4" onSubmit={deactivate}>
              <label className="text-sm font-medium">Justificativa da desativação<textarea className="mt-1.5 min-h-20 w-full rounded-lg border border-input bg-card p-3 text-sm" value={deactivateReason} onChange={(event) => setDeactivateReason(event.target.value)} minLength={10} required /></label>
              <label className="text-sm font-medium">Digite CONFIRMAR em maiúsculas<Input className="mt-1.5" value={deactivateConfirmation} onChange={(event) => setDeactivateConfirmation(event.target.value)} autoComplete="off" required /></label>
              {deactivateError && <p className="rounded-lg border border-destructive/30 bg-destructive-soft p-3 text-sm text-destructive" role="alert">{deactivateError}</p>}
              <DialogFooter>
                <Button type="button" variant="outline" onClick={() => setDeactivateOpen(false)}>Cancelar</Button>
                <Button type="submit" variant="destructive" disabled={submitting || deactivateConfirmation !== 'CONFIRMAR' || deactivateReason.trim().length < 10}>{submitting ? 'Desativando…' : 'Desativar acesso'}</Button>
              </DialogFooter>
            </form>
          </DialogContent>
        </Dialog>
      </>}
    </div>
  );
}
