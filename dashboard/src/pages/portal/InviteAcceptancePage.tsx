import { useEffect, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { AlertCircle, Building2, CalendarX2, CheckCircle2, LoaderCircle } from 'lucide-react';
import { Button } from '@/components/ui/Button';
import { Checkbox } from '@/components/ui/Checkbox';
import { EntryCard, EntryFacts, EntryFrame, EntryHeading, EntryLoading, EntryStateIcon } from '@/pages/portal/EntryFrame';
import { usePortalAuth } from '@/contexts/PortalAuthContext';
import { supabase } from '@/lib/supabase';

type InvitePreview = {
  organization_name?: string;
  email_hint?: string;
  role?: string;
  expires_at?: string;
  status?: string;
};

type InviteState =
  | { kind: 'loading' }
  | { kind: 'ready'; preview: InvitePreview }
  | { kind: 'accepting'; preview: InvitePreview }
  | { kind: 'invalid' }
  | { kind: 'expired' }
  | { kind: 'used' }
  | { kind: 'revoked' }
  | { kind: 'error'; preview: InvitePreview; message: string }
  | { kind: 'success'; preview: InvitePreview; accessRefreshFailed: boolean; importedInspections: number };

type PortalRpc = (
  name: string,
  args: Record<string, unknown>,
) => PromiseLike<{ data: unknown; error: { message: string } | null }>;

const stateCopy = {
  invalid: {
    title: 'Convite inválido',
    text: 'O endereço não identifica um convite disponível. Confira o link recebido ou solicite um novo ao administrador.',
  },
  expired: {
    title: 'Convite expirado',
    text: 'O prazo deste convite terminou. Solicite um novo ao administrador da organização.',
  },
  used: {
    title: 'Convite já utilizado',
    text: 'Este vínculo já foi concluído ou encerrado e não pode ser aceito novamente.',
  },
  revoked: {
    title: 'Convite revogado',
    text: 'Este convite foi encerrado pelo administrador da organização. Solicite um novo convite para continuar.',
  },
} as const;

export function InviteAcceptancePage() {
  const { token } = useParams();
  const { session, refreshAccess, signOut } = usePortalAuth();
  const navigate = useNavigate();
  const [state, setState] = useState<InviteState>({ kind: 'loading' });
  const [history, setHistory] = useState<{ count: number; firstAt: string | null; lastAt: string | null } | null>(null);
  const [historyLoading, setHistoryLoading] = useState(false);
  const [historyChecked, setHistoryChecked] = useState(false);
  const [importHistory, setImportHistory] = useState(false);
  const [signingOut, setSigningOut] = useState(false);

  useEffect(() => {
    let active = true;
    if (!token) {
      setState({ kind: 'invalid' });
      return () => { active = false; };
    }
    setState({ kind: 'loading' });
    const portalRpc = supabase.rpc.bind(supabase) as unknown as PortalRpc;
    void portalRpc('portal_get_invite_preview', { p_token: token }).then(({ data, error }) => {
      if (!active) return;
      if (error || !data || typeof data !== 'object' || Array.isArray(data)) {
        setState({ kind: 'invalid' });
        return;
      }
      const preview = data as InvitePreview;
      if (preview.status === 'expired') setState({ kind: 'expired' });
      else if (preview.status === 'accepted' || preview.status === 'already_used') setState({ kind: 'used' });
      else if (preview.status === 'revoked') setState({ kind: 'revoked' });
      else if (preview.status !== 'pending') setState({ kind: 'invalid' });
      else setState({ kind: 'ready', preview });
    });
    return () => { active = false; };
  }, [token]);

  useEffect(() => {
    if (!session || !['ready', 'error'].includes(state.kind) || historyChecked || historyLoading) return;
    setHistoryLoading(true);
    setHistoryChecked(true);
    const portalRpc = supabase.rpc.bind(supabase) as unknown as PortalRpc;
    void portalRpc('preview_individual_inspection_import', { p_user_id: null }).then(({ data, error }) => {
      setHistoryLoading(false);
      if (error || !data || typeof data !== 'object' || Array.isArray(data)) return;
      const value = data as { count?: number; first_at?: string; last_at?: string };
      setHistory({ count: Number(value.count ?? 0), firstAt: value.first_at ?? null, lastAt: value.last_at ?? null });
    });
  }, [historyChecked, historyLoading, session, state.kind]);

  async function accept(preview: InvitePreview) {
    if (!token) return;
    setState({ kind: 'accepting', preview });
    const portalRpc = supabase.rpc.bind(supabase) as unknown as PortalRpc;
    try {
      const { data, error } = await portalRpc('portal_accept_organization_invite_with_history', {
        p_token: token,
        p_import_individual_inspections: importHistory,
      });
      if (error) {
        setState({
          kind: 'error',
          preview,
          message: error.message.includes('email_mismatch')
            ? 'Entre com o mesmo e-mail verificado que recebeu o convite.'
            : 'Não foi possível aceitar este convite. Tente novamente.',
        });
        return;
      }
      const result = data && typeof data === 'object' && !Array.isArray(data)
        ? data as { accepted?: boolean; reason?: string; imported_inspections?: number }
        : null;
      if (result?.accepted !== true) {
        if (result?.reason === 'expired') setState({ kind: 'expired' });
        else if (result?.reason === 'already_used') setState({ kind: 'used' });
        else if (result?.reason === 'invalid') setState({ kind: 'invalid' });
        else setState({ kind: 'error', preview, message: acceptanceFailureMessage(result?.reason) });
        return;
      }
      let accessRefreshFailed = false;
      try {
        await refreshAccess();
      } catch {
        accessRefreshFailed = true;
      }
      setState({ kind: 'success', preview, accessRefreshFailed, importedInspections: Number(result.imported_inspections ?? 0) });
    } catch {
      setState({ kind: 'error', preview, message: 'Não foi possível aceitar este convite. Tente novamente.' });
    }
  }

  const preview = 'preview' in state ? state.preview : null;
  const isWorking = state.kind === 'accepting';
  const primary = 'h-11 w-full rounded-[10px] text-[15px] font-semibold';
  const returnPath = `/entrar?returnTo=${encodeURIComponent(`/convite/${token}`)}`;

  async function switchEmail() {
    setSigningOut(true);
    try {
      await signOut();
      navigate(returnPath, { replace: true });
    } catch {
      setSigningOut(false);
    }
  }

  return (
    <EntryFrame width={500}>
      <EntryCard aria-live="polite">
        {state.kind === 'loading' && <EntryLoading label="Validando convite seguro…" hint="Conferindo o convite no servidor antes de mostrar os dados." />}

        {(state.kind === 'invalid' || state.kind === 'expired' || state.kind === 'used' || state.kind === 'revoked') && (
          <section className="text-center" role="status">
            <EntryStateIcon icon={state.kind === 'expired' ? CalendarX2 : AlertCircle} tone="neutral" />
            <h1 className="text-2xl font-bold leading-[30px]">{stateCopy[state.kind].title}</h1>
            <p className="mt-1.5 text-sm leading-5 text-muted-foreground">{stateCopy[state.kind].text}</p>
            <Button asChild className={`mt-5 ${primary}`}><Link to="/">Voltar ao site</Link></Button>
          </section>
        )}

        {state.kind === 'error' && (
          <section className="text-center">
            <EntryStateIcon icon={AlertCircle} tone="danger" />
            <h1 className="text-2xl font-bold leading-[30px]">Convite não aceito</h1>
            <p className="mt-1.5 text-sm leading-5 text-muted-foreground" role="alert">{state.message}</p>
            <Button className={`mt-5 ${primary}`} onClick={() => void accept(state.preview)}>Tentar de novo</Button>
          </section>
        )}

        {state.kind === 'success' && (
          <section className="text-center" role="status">
            <EntryStateIcon icon={CheckCircle2} tone="success" />
            <h1 className="text-2xl font-bold leading-[30px]">Convite aceito</h1>
            <p className="mt-1.5 text-sm leading-5 text-muted-foreground">
              Seu vínculo com {state.preview.organization_name || 'a organização'} como {formatInviteRole(state.preview.role)} foi confirmado pelo servidor.
            </p>
            {state.importedInspections > 0 && <p className="mt-2 text-sm font-medium">{state.importedInspections} {state.importedInspections === 1 ? 'vistoria individual também foi importada' : 'vistorias individuais também foram importadas'}, sem alterar autoria ou protocolo.</p>}
            {state.accessRefreshFailed && (
              <div className="mt-4 rounded-xl border border-warning/30 bg-warning-soft p-3 text-left text-sm text-foreground" role="alert">
                <p className="font-semibold">O vínculo foi confirmado, mas este navegador ainda não atualizou o acesso.</p>
                <p className="mt-1 leading-5">Recarregue o portal para consultar o novo vínculo municipal.</p>
              </div>
            )}
            {state.accessRefreshFailed ? (
              <Button asChild className={`mt-5 ${primary}`}><a href="/portal/municipal">Recarregar e abrir portal municipal</a></Button>
            ) : (
              <Button className={`mt-5 ${primary}`} onClick={() => navigate('/portal/municipal', { replace: true })}>Abrir portal municipal</Button>
            )}
          </section>
        )}

        {preview && (state.kind === 'ready' || state.kind === 'accepting') && (
          <>
            <div className="mb-[18px] flex items-center gap-3">
              <span className="grid h-11 w-11 shrink-0 place-items-center rounded-[11px] bg-primary text-primary-foreground" aria-hidden="true"><Building2 className="h-5 w-5" /></span>
              <span className="min-w-0">
                <span className="block text-xs font-semibold text-muted-foreground">Acesso municipal</span>
                <span className="block break-words text-[17px] font-semibold leading-[22px]">{preview.organization_name || 'Organização não informada'}</span>
              </span>
            </div>
            <EntryHeading align="left" title="Confirme o convite antes de entrar" description="O vínculo só é criado depois da validação do convite e do e-mail com que você entrou." />
            <div className="mt-5">
              <EntryFacts rows={[
                { label: 'Papel no portal', value: formatInviteRole(preview.role) },
                { label: 'E-mail destinatário', value: preview.email_hint || 'Não informado' },
                ...(preview.expires_at ? [{ label: 'Válido até', value: formatInviteDate(preview.expires_at) }] : []),
              ]} />
            </div>
            {session && (
              <section className="mt-[18px] rounded-xl border border-border/70 p-3.5 text-left" aria-label="Histórico feito sem organização">
                <p className="text-[13px] font-semibold">Histórico feito sem organização</p>
                {historyLoading ? (
                  <p className="mt-2 text-xs text-muted-foreground">Consultando suas vistorias…</p>
                ) : history?.count ? (
                  <label className="mt-2 flex min-h-11 cursor-pointer items-start gap-3 text-sm">
                    <Checkbox className="mt-1" checked={importHistory} onCheckedChange={(checked) => setImportHistory(checked === true)} />
                    <span>
                      <strong className="font-semibold">Trazer {history.count} vistoria{history.count === 1 ? '' : 's'} para esta organização</strong>
                      <span className="mt-1 block text-xs leading-5 text-muted-foreground">Período: {formatHistoryDate(history.firstAt)} a {formatHistoryDate(history.lastAt)}. Autoria e protocolos serão preservados.</span>
                    </span>
                  </label>
                ) : (
                  <p className="mt-2 text-xs text-muted-foreground">Nenhuma vistoria individual disponível para importar.</p>
                )}
              </section>
            )}
            <div className="mt-5">
              {!session ? (
                <Button asChild className={primary}><Link to={returnPath}>Entrar com o e-mail do convite</Link></Button>
              ) : (
                <Button className={primary} onClick={() => void accept(preview)} disabled={isWorking}>
                  {isWorking ? <><LoaderCircle className="h-4 w-4 animate-spin motion-reduce:animate-none" aria-hidden="true" />Confirmando vínculo…</> : 'Aceitar convite e criar vínculo'}
                </Button>
              )}
              {session && (
                <div className="mt-2 text-center">
                  <button type="button" className="inline-flex min-h-11 items-center rounded-md px-2 text-sm font-semibold text-primary hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:opacity-50 lg:min-h-9" disabled={isWorking || signingOut} onClick={() => void switchEmail()}>
                    {signingOut ? 'Saindo…' : 'Entrar com outro e-mail'}
                  </button>
                </div>
              )}
              <p className="mt-2 text-center text-xs leading-5 text-muted-foreground">Nenhum acesso é criado antes da confirmação do servidor.</p>
            </div>
          </>
        )}
      </EntryCard>
    </EntryFrame>
  );
}

function formatHistoryDate(value: string | null) {
  if (!value) return 'não informado';
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? 'não informado' : new Intl.DateTimeFormat('pt-BR', { dateStyle: 'short' }).format(date);
}

function formatInviteRole(role?: string) {
  if (role === 'coordinator') return 'Coordenador';
  if (role === 'supervisor') return 'Supervisor';
  if (role === 'agent') return 'Agente';
  return role || 'Não informado';
}

function formatInviteDate(value: string) {
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return 'Data não informada';
  return new Intl.DateTimeFormat('pt-BR', { dateStyle: 'short', timeStyle: 'short', timeZone: 'America/Sao_Paulo' }).format(date).replace(', ', ' às ');
}

function acceptanceFailureMessage(reason?: string) {
  if (reason === 'membership_conflict') return 'Esta conta já possui outro vínculo municipal ativo.';
  if (reason === 'subscription_inactive') return 'A organização precisa regularizar o acesso antes de adicionar integrantes.';
  if (reason === 'limit_reached') return 'A organização atingiu o limite de integrantes do plano atual.';
  return 'Não foi possível aceitar este convite. Tente novamente ou solicite apoio ao administrador.';
}
